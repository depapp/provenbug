import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatComment } from './comment.js';
import {
  GitHubRateLimitError,
  checkPostPermission,
  fetchGitHubIssue,
  parseIssueRef,
  postGitHubComment,
  type IssueDetails,
  type PostingPermission,
} from './github.js';
import { LlmClient, loadDotEnv, type Llm } from './llm.js';
import { runRepro, type ProgressEvent, type ReproResult } from './run.js';

export interface RunnerInput {
  url: string;
  report: string;
  fixedUrl?: string;
  onEvent: (event: ProgressEvent) => void | Promise<void>;
}

export type Runner = (input: RunnerInput) => Promise<ReproResult>;

export interface ServerOptions {
  runner?: Runner;
  createLlm?: () => Llm;
  webDir?: string;
  issueFetcher?: (ref: string) => Promise<IssueDetails>;
  commentPoster?: (
    issue: { owner: string; repo: string; number: number },
    body: string,
  ) => Promise<{ htmlUrl?: string }>;
  postAllow?: string;
  githubToken?: string;
  host?: string;
  model?: string;
}

interface RunState {
  id: string;
  title?: string;
  url: string;
  report: string;
  fixedUrl?: string;
  issue?: IssueDetails;
  post?: PostingPermission;
  events: ProgressEvent[];
  subscribers: Set<http.ServerResponse>;
  screenshot?: string;
  result?: ReproResult;
  error?: string;
  done: boolean;
  createdAt: number;
  finishedAt?: number;
}

type RunStatus = 'running' | 'proven' | 'not_reproduced' | 'unproven';

interface RunSummary {
  id: string;
  title: string;
  url: string;
  issue?: string;
  issueRef?: string;
  status: RunStatus;
  verdict: 'proven' | 'not_reproduced' | 'unproven' | null;
  startedAt: string;
  seconds: number;
  tokens: number;
  cost: number;
  models: string[];
  calls: number;
}

const STATIC_FILES: Record<string, { file: string; type: string }> = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/styles.css': { file: 'styles.css', type: 'text/css; charset=utf-8' },
  '/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' },
  '/fonts/geist-sans-400.woff2': { file: 'fonts/geist-sans-400.woff2', type: 'font/woff2' },
  '/fonts/geist-sans-500.woff2': { file: 'fonts/geist-sans-500.woff2', type: 'font/woff2' },
  '/fonts/geist-sans-600.woff2': { file: 'fonts/geist-sans-600.woff2', type: 'font/woff2' },
  '/fonts/geist-mono-400.woff2': { file: 'fonts/geist-mono-400.woff2', type: 'font/woff2' },
  '/fonts/geist-mono-500.woff2': { file: 'fonts/geist-mono-500.woff2', type: 'font/woff2' },
  '/fonts/geist-mono-600.woff2': { file: 'fonts/geist-mono-600.woff2', type: 'font/woff2' },
  '/fonts/Geist-LICENSE.txt': { file: 'fonts/Geist-LICENSE.txt', type: 'text/plain; charset=utf-8' },
  '/fonts/Geist-Mono-LICENSE.txt': { file: 'fonts/Geist-Mono-LICENSE.txt', type: 'text/plain; charset=utf-8' },
};

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_FINISHED_RUNS = 20;

export function resolveListenHost(env: NodeJS.ProcessEnv = process.env): string {
  const host = env.HOST?.trim();
  return host ? host : '127.0.0.1';
}

function normalizeConfiguredHost(host: string): string {
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes(':') && !trimmed.startsWith('[')) return `[${trimmed}]`;
  return trimmed;
}

function isWildcardHost(host: string): boolean {
  const trimmed = host.trim().toLowerCase();
  const unbracketed = trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;
  return unbracketed === '0.0.0.0' || unbracketed === '::';
}

function parseAllowedHosts(value: string): string[] {
  return value
    .split(',')
    .map((entry) => normalizeConfiguredHost(entry))
    .filter((entry) => entry.length > 0);
}

function hostnameFromHostHeader(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']');
    return end > 0 ? trimmed.slice(0, end + 1) : null;
  }
  const colon = trimmed.indexOf(':');
  return colon >= 0 ? trimmed.slice(0, colon) : trimmed;
}

function sendJson(response: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  response.end(payload);
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function readBody(request: http.IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(tooLarge ? null : Buffer.concat(chunks).toString('utf8')));
    request.on('error', () => resolve(null));
  });
}

function ssePayload(event: ProgressEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

function sanitizeFinishedState(state: RunState): void {
  const events: ProgressEvent[] = [];
  for (const event of state.events) {
    if (event.type === 'screenshot') continue;
    if (event.type === 'step') {
      if (event.screenshot !== undefined) {
        const { screenshot: _screenshot, ...rest } = event;
        events.push(rest);
      } else {
        events.push(event);
      }
    } else if (event.type === 'verdict') {
      events.push({ ...event, result: { ...event.result, screenshot: '' } });
    } else {
      events.push(event);
    }
  }
  state.events = events;
  if (state.result) state.result = { ...state.result, screenshot: '' };
}

function runTitle(state: RunState): string {
  if (state.title) return state.title;
  if (state.issue?.title) return state.issue.title;
  const first = state.report.split('\n').map((line) => line.trim()).find((line) => line.length > 0);
  const title = first || 'Bug report';
  return title.length > 90 ? `${title.slice(0, 87)}…` : title;
}

function runStatus(state: RunState): RunStatus {
  if (state.result) return state.result.verdict;
  return state.done ? 'unproven' : 'running';
}

function summarizeRun(state: RunState): RunSummary {
  const status = runStatus(state);
  const stats = state.result?.stats;
  const end = state.finishedAt ?? Date.now();
  const seconds = stats
    ? stats.seconds
    : Math.max(0, Number(((end - state.createdAt) / 1000).toFixed(2)));
  const issueRef = state.issue ? `${state.issue.owner}/${state.issue.repo}#${state.issue.number}` : undefined;
  return {
    id: state.id,
    title: runTitle(state),
    url: state.url,
    issue: issueRef,
    issueRef,
    status,
    verdict: state.result?.verdict ?? null,
    startedAt: new Date(state.createdAt).toISOString(),
    seconds,
    tokens: stats?.tokens ?? 0,
    cost: stats?.cost ?? 0,
    models: stats?.models.map((entry) => entry.model) ?? [],
    calls: stats?.llmCalls ?? 0,
  };
}

export function createProvenBugServer(options: ServerOptions = {}): http.Server {
  const webDir = options.webDir ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
  const runs = new Map<string, RunState>();
  const finishedRuns: string[] = [];
  const runner: Runner =
    options.runner ??
    ((input) => {
      const llm = options.createLlm ? options.createLlm() : new LlmClient();
      return runRepro({
        url: input.url,
        report: input.report,
        fixedUrl: input.fixedUrl,
        llm,
        onEvent: input.onEvent,
      });
    });
  const allowedHostnames = new Set(['localhost', '127.0.0.1', '[::1]']);
  const rawHost = options.host ?? process.env.HOST ?? '';
  const configuredHost = normalizeConfiguredHost(rawHost);
  if (configuredHost) allowedHostnames.add(configuredHost);
  const extraAllowedHosts = parseAllowedHosts(process.env.PROVENBUG_ALLOWED_HOSTS ?? '');
  for (const host of extraAllowedHosts) allowedHostnames.add(host);
  if (isWildcardHost(rawHost) && extraAllowedHosts.length === 0) {
    console.log(
      'HOST is a wildcard address; only loopback names are accepted until PROVENBUG_ALLOWED_HOSTS lists comma-separated hostnames or IPs to allow.',
    );
  }
  const postAllow = options.postAllow ?? process.env.PROVENBUG_POST_ALLOW ?? '';
  const model = (options.model ?? process.env.PROVENBUG_MODEL?.trim()) || 'auto';
  const postAllowList = postAllow
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  const githubToken = options.githubToken ?? process.env.GITHUB_TOKEN;
  const issueFetcher =
    options.issueFetcher ?? ((ref: string) => fetchGitHubIssue(ref, { token: githubToken }));
  const commentPoster =
    options.commentPoster ??
    ((issue: { owner: string; repo: string; number: number }, body: string) =>
      postGitHubComment(issue, body, { token: githubToken }));
  const permissionFor = (issue: { owner: string; repo: string }): PostingPermission =>
    checkPostPermission(issue, { allowList: postAllow, token: githubToken });

  const broadcast = (state: RunState, event: ProgressEvent): void => {
    const payload = ssePayload(event);
    for (const subscriber of state.subscribers) {
      try {
        subscriber.write(payload);
      } catch {
        state.subscribers.delete(subscriber);
      }
    }
  };

  const executeRun = async (state: RunState): Promise<void> => {
    let sawVerdict = false;
    const emit = (rawEvent: ProgressEvent): void => {
      const event: ProgressEvent = {
        ...rawEvent,
        at: typeof rawEvent.at === 'number' ? rawEvent.at : Date.now(),
      };
      if (event.type === 'start' && state.issue) {
        event.issue = state.issue;
        event.post = state.post;
      }
      if (event.type === 'verdict' && !event.result.comment) {
        event.result.comment = formatComment(event.result);
      }
      state.events.push(event);
      if (event.type === 'verdict') {
        sawVerdict = true;
        state.result = event.result;
        if (event.result.screenshot) state.screenshot = event.result.screenshot;
      } else if ((event.type === 'step' || event.type === 'screenshot') && event.screenshot) {
        state.screenshot = event.screenshot;
      }
      broadcast(state, event);
    };
    try {
      const result = await runner({
        url: state.url,
        report: state.report,
        fixedUrl: state.fixedUrl,
        onEvent: emit,
      });
      if (!sawVerdict) {
        state.result = result;
        if (result.screenshot) state.screenshot = result.screenshot;
        emit({ type: 'verdict', result });
      }
    } catch (error) {
      state.error = error instanceof Error ? error.message : String(error);
      emit({ type: 'error', message: state.error });
    } finally {
      state.done = true;
      state.finishedAt = Date.now();
      sanitizeFinishedState(state);
      finishedRuns.push(state.id);
      while (finishedRuns.length > MAX_FINISHED_RUNS) {
        const oldId = finishedRuns.shift();
        if (oldId) {
          const oldState = runs.get(oldId);
          if (oldState?.done) runs.delete(oldId);
        }
      }
      for (const subscriber of state.subscribers) subscriber.end();
      state.subscribers.clear();
    }
  };

  const handleIssue = async (request: http.IncomingMessage, response: http.ServerResponse, ref: string): Promise<void> => {
    if (!ref.trim()) {
      sendJson(response, 400, { error: 'Query parameter "ref" is required' });
      return;
    }
    const parsedRef = parseIssueRef(ref);
    if (!parsedRef) {
      sendJson(response, 400, { error: 'Issue reference must look like owner/repo#123 or a github.com issue URL' });
      return;
    }
    try {
      const issue = await issueFetcher(parsedRef.canonical);
      sendJson(response, 200, { ...issue, issue, post: permissionFor(issue) });
    } catch (error) {
      if (error instanceof GitHubRateLimitError) {
        sendJson(response, 429, { error: error.message });
      } else {
        sendJson(response, 502, { error: error instanceof Error ? error.message : String(error) });
      }
    }
  };

  const handlePost = async (
    request: http.IncomingMessage,
    response: http.ServerResponse,
    id: string,
  ): Promise<void> => {
    request.resume();
    const state = runs.get(id);
    if (!state) {
      sendJson(response, 404, { error: 'Run not found' });
      return;
    }
    if (!state.result) {
      sendJson(response, 409, { error: 'Run is not finished yet' });
      return;
    }
    if (!state.issue) {
      sendJson(response, 400, { error: 'This run is not linked to a GitHub issue' });
      return;
    }
    const permission = permissionFor(state.issue);
    if (!permission.allowed) {
      sendJson(response, 403, { error: permission.reason ?? 'Posting is disabled for this repository' });
      return;
    }
    const comment = state.result.comment ?? formatComment(state.result);
    try {
      const posted = await commentPoster(state.issue, comment);
      sendJson(response, 200, { htmlUrl: posted.htmlUrl, comment });
    } catch (error) {
      if (error instanceof GitHubRateLimitError) {
        sendJson(response, 429, { error: error.message });
      } else {
        sendJson(response, 502, { error: error instanceof Error ? error.message : String(error) });
      }
    }
  };

  const handleCreate = async (request: http.IncomingMessage, response: http.ServerResponse): Promise<void> => {
    const contentType = String(request.headers['content-type'] ?? '')
      .split(';')[0]!
      .trim()
      .toLowerCase();
    if (contentType !== 'application/json') {
      request.resume();
      sendJson(response, 415, { error: 'Content-Type must be application/json' });
      return;
    }
    const body = await readBody(request);
    if (body === null) {
      sendJson(response, 413, { error: 'Request body is too large or unreadable' });
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      sendJson(response, 400, { error: 'Request body must be valid JSON' });
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      sendJson(response, 400, { error: 'Request body must be a JSON object' });
      return;
    }
    const record = parsed as Record<string, unknown>;
    const url = typeof record.url === 'string' ? record.url.trim() : '';
    const rawIssue = record.issue;
    let report = typeof record.report === 'string' ? record.report.trim() : '';
    const rawFixed = record.fixedUrl;
    const rawTitle = record.title;
    if (!url || !isHttpUrl(url)) {
      sendJson(response, 400, { error: 'Field "url" must be an http(s) URL' });
      return;
    }
    let title: string | undefined;
    if (rawTitle !== undefined && rawTitle !== null && rawTitle !== '') {
      if (typeof rawTitle !== 'string') {
        sendJson(response, 400, { error: 'Field "title" must be a string' });
        return;
      }
      title = rawTitle.trim().slice(0, 160) || undefined;
    }
    let fixedUrl: string | undefined;
    if (rawFixed !== undefined && rawFixed !== null && rawFixed !== '') {
      if (typeof rawFixed !== 'string' || !isHttpUrl(rawFixed.trim())) {
        sendJson(response, 400, { error: 'Field "fixedUrl" must be an http(s) URL when provided' });
        return;
      }
      fixedUrl = rawFixed.trim();
    }

    let issue: IssueDetails | undefined;
    if (rawIssue !== undefined && rawIssue !== null && rawIssue !== '') {
      if (typeof rawIssue !== 'string') {
        sendJson(response, 400, { error: 'Field "issue" must be an issue reference string' });
        return;
      }
      const parsedRef = parseIssueRef(rawIssue);
      if (!parsedRef) {
        sendJson(response, 400, {
          error: 'Field "issue" must look like owner/repo#123 or a github.com issue URL',
        });
        return;
      }
      try {
        issue = await issueFetcher(parsedRef.canonical);
      } catch (error) {
        if (error instanceof GitHubRateLimitError) {
          sendJson(response, 429, { error: error.message });
        } else {
          sendJson(response, 502, { error: error instanceof Error ? error.message : String(error) });
        }
        return;
      }
      report = issue.report;
    } else if (!report) {
      sendJson(response, 400, { error: 'Provide either "report" text or an "issue" reference' });
      return;
    }

    let id = `run_${randomUUID().slice(0, 8)}`;
    while (runs.has(id)) id = `run_${randomUUID().slice(0, 8)}`;
    const state: RunState = {
      id,
      title,
      url,
      report,
      fixedUrl,
      issue,
      post: issue ? permissionFor(issue) : undefined,
      events: [],
      subscribers: new Set(),
      done: false,
      createdAt: Date.now(),
    };
    runs.set(id, state);
    sendJson(response, 201, { id });
    void executeRun(state);
  };

  const handleEvents = (
    request: http.IncomingMessage,
    response: http.ServerResponse,
    id: string,
  ): void => {
    const state = runs.get(id);
    if (!state) {
      sendJson(response, 404, { error: 'Run not found' });
      return;
    }
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    for (const event of state.events) {
      response.write(ssePayload(event));
    }
    if (state.done) {
      response.end();
      return;
    }
    state.subscribers.add(response);
    request.on('close', () => {
      state.subscribers.delete(response);
    });
  };

  const handleScreenshot = (response: http.ServerResponse, id: string): void => {
    const state = runs.get(id);
    if (!state) {
      sendJson(response, 404, { error: 'Run not found' });
      return;
    }
    if (!state.screenshot) {
      sendJson(response, 404, { error: 'No screenshot yet' });
      return;
    }
    const match = /^data:image\/png;base64,(.*)$/s.exec(state.screenshot);
    if (!match?.[1]) {
      sendJson(response, 500, { error: 'Screenshot is not a PNG data URL' });
      return;
    }
    const buffer = Buffer.from(match[1], 'base64');
    response.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': buffer.length,
      'Cache-Control': 'no-store',
    });
    response.end(buffer);
  };

  const handleStatic = async (response: http.ServerResponse, file: string, type: string): Promise<void> => {
    try {
      const content = await readFile(path.join(webDir, file));
      response.writeHead(200, {
        'Content-Type': type,
        'Content-Length': content.length,
        'Cache-Control': 'no-cache',
      });
      response.end(content);
    } catch {
      sendJson(response, 404, { error: 'Not found' });
    }
  };

  return http.createServer((request, response) => {
    void (async () => {
      try {
        const url = new URL(request.url ?? '/', 'http://localhost');
        const pathname = url.pathname;
        const method = request.method ?? 'GET';
        const rawHost = typeof request.headers.host === 'string' ? request.headers.host : '';
        const hostname = hostnameFromHostHeader(rawHost);
        if (!hostname || !allowedHostnames.has(hostname)) {
          request.resume();
          sendJson(response, 403, { error: 'Host is not allowed' });
          return;
        }
        if (method === 'POST' && request.headers.origin !== undefined) {
          let originHost: string | null = null;
          try {
            originHost = new URL(String(request.headers.origin)).host.toLowerCase();
          } catch {
            originHost = null;
          }
          if (!originHost || originHost !== rawHost.trim().toLowerCase()) {
            request.resume();
            sendJson(response, 403, { error: 'Origin is not allowed' });
            return;
          }
        }

        if (pathname === '/api/issue') {
          if (method !== 'GET') {
            sendJson(response, 405, { error: 'Method not allowed' });
            return;
          }
          await handleIssue(request, response, url.searchParams.get('ref') ?? '');
          return;
        }

        if (pathname === '/api/config') {
          if (method !== 'GET') {
            sendJson(response, 405, { error: 'Method not allowed' });
            return;
          }
          sendJson(response, 200, { model, postAllow: postAllowList });
          return;
        }

        if (pathname === '/api/runs') {
          if (method === 'GET') {
            const summaries = [...runs.values()]
              .sort((left, right) => right.createdAt - left.createdAt)
              .map(summarizeRun);
            sendJson(response, 200, { runs: summaries });
            return;
          }
          if (method !== 'POST') {
            sendJson(response, 405, { error: 'Method not allowed' });
            return;
          }
          await handleCreate(request, response);
          return;
        }

        const runMatch = /^\/api\/runs\/([^/]+)$/.exec(pathname);
        if (runMatch) {
          if (method !== 'GET') {
            sendJson(response, 405, { error: 'Method not allowed' });
            return;
          }
          const state = runs.get(decodeURIComponent(runMatch[1]!));
          if (!state) {
            sendJson(response, 404, { error: 'Run not found' });
            return;
          }
          sendJson(response, 200, {
            ...summarizeRun(state),
            report: state.report,
            fixedUrl: state.fixedUrl,
            post: state.post,
            error: state.error,
          });
          return;
        }

        const postMatch = /^\/api\/runs\/([^/]+)\/post$/.exec(pathname);
        if (postMatch) {
          if (method !== 'POST') {
            sendJson(response, 405, { error: 'Method not allowed' });
            return;
          }
          await handlePost(request, response, decodeURIComponent(postMatch[1]!));
          return;
        }

        const eventsMatch = /^\/api\/runs\/([^/]+)\/events$/.exec(pathname);
        if (eventsMatch) {
          if (method !== 'GET') {
            sendJson(response, 405, { error: 'Method not allowed' });
            return;
          }
          handleEvents(request, response, decodeURIComponent(eventsMatch[1]!));
          return;
        }

        const screenshotMatch = /^\/api\/runs\/([^/]+)\/screenshot\.png$/.exec(pathname);
        if (screenshotMatch) {
          if (method !== 'GET') {
            sendJson(response, 405, { error: 'Method not allowed' });
            return;
          }
          handleScreenshot(response, decodeURIComponent(screenshotMatch[1]!));
          return;
        }

        const staticEntry = STATIC_FILES[pathname];
        if (staticEntry) {
          if (method !== 'GET' && method !== 'HEAD') {
            sendJson(response, 405, { error: 'Method not allowed' });
            return;
          }
          await handleStatic(response, staticEntry.file, staticEntry.type);
          return;
        }

        sendJson(response, 404, { error: 'Not found' });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!response.headersSent) sendJson(response, 500, { error: message });
        else response.end();
      }
    })();
  });
}

const isMain =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  loadDotEnv();
  const port = Number(process.env.PORT) || 4180;
  const host = resolveListenHost();
  const server = createProvenBugServer({ host });
  const displayHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  server.listen(port, host, () => {
    console.log(`ProvenBug web UI listening on http://${displayHost}:${port}`);
  });
}
