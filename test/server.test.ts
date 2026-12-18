import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ActionRecord } from '../src/browser.js';
import { GitHubRateLimitError, type IssueDetails } from '../src/github.js';
import type { ProgressEvent, ReproResult } from '../src/run.js';
import type { RunOutcome, VerifyResult } from '../src/verify.js';
import { createProvenBugServer, resolveListenHost, type Runner, type RunnerInput } from '../src/server.js';

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG_DATA_URL = `data:image/png;base64,${PNG_BASE64}`;
const PNG_BYTES = Buffer.from(PNG_BASE64, 'base64');

const SPEC = [
  "import { test, expect } from '@playwright/test';",
  '',
  "test('reproduces the reported bug', async ({ page }) => {",
  "  await page.getByRole('button', { name: 'Add Widget to cart' }).click()",
  "  await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')",
  '});',
  '',
].join('\n');

function makeRunOutcome(overrides: Partial<RunOutcome> = {}): RunOutcome {
  return { failed: true, kind: 'assertion', line: 7, message: 'Expected $0.00', durationMs: 2210, ...overrides };
}

function makeResult(): ReproResult {
  return {
    verdict: 'proven',
    steps: [
      {
        type: 'goto',
        url: 'http://127.0.0.1:4173',
        description: 'Navigate to http://127.0.0.1:4173',
      },
      {
        type: 'click',
        target: [{ method: 'getByRole', args: ['button', { name: 'Add Widget to cart' }] }],
        description: 'Click "Add Widget to cart"',
      },
    ],
    spec: SPEC,
    screenshot: PNG_DATA_URL,
    expected: 'Total drops back to $0.00',
    actual: 'Total stays $5.00',
    stats: {
      turns: 5,
      actions: 2,
      seconds: 12.5,
      agent: { turns: 5, actions: 2, seconds: 6.5 },
      verification: { runs: 4, seconds: 6.0 },
      promptTokens: 1000,
      completionTokens: 200,
      tokens: 1200,
      cost: 0.004,
      model: 'fake-model',
      models: [{ model: 'fake-model', calls: 5 }],
      llmCalls: 5,
    },
    trace: [],
    verification: {
      proven: true,
      runs: [
        makeRunOutcome(),
        makeRunOutcome({ durationMs: 2280 }),
        makeRunOutcome({ durationMs: 2199 }),
      ],
    },
    fixedBuild: { url: 'http://127.0.0.1:4174', passes: true },
  };
}

interface FakeRunner {
  runner: Runner;
  inputs: RunnerInput[];
  release: () => void;
  completion: Promise<void>;
}

function makeFakeRunner(options: { gateAfterStart?: boolean; throwError?: boolean; emitVerdict?: boolean } = {}): FakeRunner {
  const inputs: RunnerInput[] = [];
  let releaseGate: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    releaseGate = resolve;
  });
  let signalCompletion: () => void = () => {};
  const completion = new Promise<void>((resolve) => {
    signalCompletion = resolve;
  });
  const runner: Runner = async (input) => {
    inputs.push(input);
    try {
      if (options.throwError) throw new Error('LLM request failed (500): boom');
      await input.onEvent({ type: 'start', url: input.url, report: input.report });
      await input.onEvent({
        type: 'step',
        step: 1,
        actionNumber: 1,
        description: 'Click "Add Widget to cart"',
        tool: 'click',
        args: { ref: 'e4' },
        observation: 'Action #1: Clicked e4',
        model: 'fake-model',
        ms: 120,
        screenshot: PNG_DATA_URL,
      });
      if (options.gateAfterStart) await gate;
      await input.onEvent({ type: 'spec', spec: SPEC });
      await input.onEvent({
        type: 'verify',
        attempt: 1,
        result: { proven: true, runs: [makeRunOutcome(), makeRunOutcome(), makeRunOutcome()] } satisfies VerifyResult,
      });
      await input.onEvent({ type: 'fixed', passes: true, seconds: 1.23 });
      const result = makeResult();
      if (options.emitVerdict !== false) {
        await input.onEvent({ type: 'verdict', result });
      }
      return result;
    } finally {
      signalCompletion();
    }
  };
  return { runner, inputs, release: () => releaseGate?.(), completion };
}

interface SseStream {
  events: ProgressEvent[];
  pump(until?: (events: ProgressEvent[]) => boolean, timeoutMs?: number): Promise<{ events: ProgressEvent[]; ended: boolean }>;
}

function openSse(response: Response): SseStream {
  if (!response.body) throw new Error('no SSE body');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const events: ProgressEvent[] = [];
  let ended = false;

  const pump = async (
    until?: (events: ProgressEvent[]) => boolean,
    timeoutMs = 5000,
  ): Promise<{ events: ProgressEvent[]; ended: boolean }> => {
    const deadline = Date.now() + timeoutMs;
    while (!ended) {
      if (until && until(events)) break;
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      const timeout = new Promise<'timeout'>((resolve) => {
        setTimeout(() => resolve('timeout'), remaining);
      });
      const chunk = await Promise.race([reader.read(), timeout]);
      if (chunk === 'timeout') break;
      if (chunk.done) {
        ended = true;
        break;
      }
      buffer += decoder.decode(chunk.value, { stream: true });
      let frameEnd: number;
      while ((frameEnd = buffer.indexOf('\n\n')) >= 0) {
        const frame = buffer.slice(0, frameEnd);
        buffer = buffer.slice(frameEnd + 2);
        const dataLine = frame.split('\n').find((line) => line.startsWith('data: '));
        if (dataLine) events.push(JSON.parse(dataLine.slice(6)) as ProgressEvent);
      }
    }
    return { events, ended };
  };

  return { events, pump };
}

let server: http.Server;
let baseUrl: string;

beforeAll(async () => {
  server = createProvenBugServer();
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});

async function postRun(body: unknown, contentType = 'application/json'): Promise<Response> {
  const init: RequestInit =
    typeof body === 'string'
      ? { method: 'POST', headers: { 'Content-Type': contentType }, body }
      : { method: 'POST', headers: { 'Content-Type': contentType }, body: JSON.stringify(body) };
  return fetch(`${baseUrl}/api/runs`, init);
}

describe('server routes', () => {
  it('starts a run, streams typed events live, and replays them from the start for late subscribers', async () => {
    const fake = makeFakeRunner({ gateAfterStart: true });
    const runServer = createProvenBugServer({ runner: fake.runner });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const address = runServer.address();
    const url = `http://127.0.0.1:${(address as { port: number }).port}`;

    try {
      const created = await postRunFor(url, {
        url: 'http://127.0.0.1:4173',
        report: 'Removing the item leaves the total',
        fixedUrl: 'http://127.0.0.1:4174',
      });
      expect(created.status).toBe(201);
      const { id } = (await created.json()) as { id: string };
      expect(id).toBeTruthy();

      // A form error must be visible: no CORS headers on any response.
      for (const headerName of Object.keys(created.headers)) {
        expect(headerName.toLowerCase().startsWith('access-control-')).toBe(false);
      }

      const liveResponse = await fetch(`${url}/api/runs/${id}/events`);
      expect(liveResponse.headers.get('content-type')).toContain('text/event-stream');
      const liveStream = openSse(liveResponse);
      const live = await liveStream.pump((events) => events.length >= 2);
      expect(live.events.map((event) => event.type)).toEqual(['start', 'step']);
      const step = live.events[1] as Extract<ProgressEvent, { type: 'step' }>;
      expect(step.description).toBe('Click "Add Widget to cart"');
      expect(step.model).toBe('fake-model');
      expect(step.ms).toBe(120);
      expect(step.actionNumber).toBe(1);
      expect(step.screenshot).toBe(PNG_DATA_URL);

      // A late subscriber connects mid-run and still sees the events from the start.
      const lateResponse = await fetch(`${url}/api/runs/${id}/events`);
      const late = await openSse(lateResponse).pump((events) => events.length >= 2);
      expect(late.events.map((event) => event.type)).toEqual(['start', 'step']);

      // The screenshot endpoint serves the latest screenshot.
      const shot = await fetch(`${url}/api/runs/${id}/screenshot.png`);
      expect(shot.status).toBe(200);
      expect(shot.headers.get('content-type')).toBe('image/png');
      expect(Buffer.from(await shot.arrayBuffer()).equals(PNG_BYTES)).toBe(true);

      fake.release();
      const finished = await liveStream.pump();
      expect(finished.ended).toBe(true);
      expect(finished.events.map((event) => event.type)).toEqual([
        'start',
        'step',
        'spec',
        'verify',
        'fixed',
        'verdict',
      ]);
      const verdict = finished.events[5] as Extract<ProgressEvent, { type: 'verdict' }>;
      expect(verdict.result.verdict).toBe('proven');
      expect(verdict.result.spec).toBe(SPEC);
      const verify = finished.events[3] as Extract<ProgressEvent, { type: 'verify' }>;
      expect(verify.result.runs).toHaveLength(3);
      for (const run of verify.result.runs) {
        expect(run.kind).toBe('assertion');
        expect(run.durationMs).toBeGreaterThan(0);
      }

      // The runner received the request body as JSON.
      expect(fake.inputs).toHaveLength(1);
      expect(fake.inputs[0]?.url).toBe('http://127.0.0.1:4173');
      expect(fake.inputs[0]?.report).toBe('Removing the item leaves the total');
      expect(fake.inputs[0]?.fixedUrl).toBe('http://127.0.0.1:4174');
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
    }
  });

  it('replays the whole event stream for a subscriber that connects after the run finished', async () => {
    const fake = makeFakeRunner();
    const runServer = createProvenBugServer({ runner: fake.runner });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(runServer.address() as { port: number }).port}`;
    try {
      const created = await postRunFor(url, { url: 'http://127.0.0.1:4173', report: 'bug' });
      const { id } = (await created.json()) as { id: string };
      await fake.completion;
      const response = await fetch(`${url}/api/runs/${id}/events`);
      const { events, ended } = await openSse(response).pump();
      expect(ended).toBe(true);
      expect(events.map((event) => event.type)).toEqual([
        'start',
        'step',
        'spec',
        'verify',
        'fixed',
        'verdict',
      ]);
      const shot = await fetch(`${url}/api/runs/${id}/screenshot.png`);
      expect(shot.status).toBe(200);
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
    }
  });

  it('emits a verdict event from the returned result when the runner does not emit one', async () => {
    const fake = makeFakeRunner({ emitVerdict: false });
    const runServer = createProvenBugServer({ runner: fake.runner });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(runServer.address() as { port: number }).port}`;
    try {
      const created = await postRunFor(url, { url: 'http://127.0.0.1:4173', report: 'bug' });
      const { id } = (await created.json()) as { id: string };
      await fake.completion;
      const { events } = await openSse(await fetch(`${url}/api/runs/${id}/events`)).pump();
      expect(events.map((event) => event.type)).toContain('verdict');
      const verdict = events[events.length - 1] as Extract<ProgressEvent, { type: 'verdict' }>;
      expect(verdict.result.verdict).toBe('proven');
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
    }
  });

  it('emits an error event and ends the stream when the runner throws', async () => {
    const fake = makeFakeRunner({ throwError: true });
    const runServer = createProvenBugServer({ runner: fake.runner });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(runServer.address() as { port: number }).port}`;
    try {
      const created = await postRunFor(url, { url: 'http://127.0.0.1:4173', report: 'bug' });
      expect(created.status).toBe(201);
      const { id } = (await created.json()) as { id: string };
      const { events, ended } = await openSse(await fetch(`${url}/api/runs/${id}/events`)).pump();
      expect(ended).toBe(true);
      const errorEvent = events.find((event) => event.type === 'error') as
        | Extract<ProgressEvent, { type: 'error' }>
        | undefined;
      expect(errorEvent?.message).toContain('LLM request failed');
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
    }
  });

  it('validates the JSON request body', async () => {
    const cases: Array<{ body: unknown; contentType?: string; status: number }> = [
      { body: 'not json', status: 400 },
      { body: '"a string"', status: 400 },
      { body: { report: 'no url' }, status: 400 },
      { body: { url: 'notaurl', report: 'bug' }, status: 400 },
      { body: { url: 'ftp://x', report: 'bug' }, status: 400 },
      { body: { url: 'http://127.0.0.1:4173', report: '' }, status: 400 },
      { body: { url: 'http://127.0.0.1:4173', report: 'bug', fixedUrl: 'nope' }, status: 400 },
      { body: { url: 'http://127.0.0.1:4173', report: 'bug' }, status: 201 },
      { body: { url: 'http://127.0.0.1:4173', report: 'bug', fixedUrl: '' }, status: 201 },
    ];
    for (const entry of cases) {
      const response = await postRun(entry.body, entry.contentType);
      expect(response.status, JSON.stringify(entry.body)).toBe(entry.status);
      if (entry.status !== 201) {
        const body = (await response.json()) as { error: string };
        expect(body.error).toBeTruthy();
      }
    }

    const plainText = await postRun('{ "url": "http://x" }', 'text/plain');
    expect(plainText.status).toBe(415);
  });

  it('returns 404 for unknown runs and paths and 405 for wrong methods', async () => {
    const notFoundRun = await fetch(`${baseUrl}/api/runs/does-not-exist/events`);
    expect(notFoundRun.status).toBe(404);
    const notFoundShot = await fetch(`${baseUrl}/api/runs/does-not-exist/screenshot.png`);
    expect(notFoundShot.status).toBe(404);
    const notFoundShotEarly = await fetch(`${baseUrl}/api/runs/does-not-exist/screenshot.png`);
    expect(notFoundShotEarly.status).toBe(404);

    const wrongMethod = await fetch(`${baseUrl}/api/runs`, { method: 'PUT' });
    expect(wrongMethod.status).toBe(405);
    const wrongConfig = await fetch(`${baseUrl}/api/config`, { method: 'POST' });
    expect(wrongConfig.status).toBe(405);
    const wrongEvents = await fetch(`${baseUrl}/api/runs/some-id/events`, { method: 'POST' });
    expect(wrongEvents.status).toBe(405);
    const missingRun = await fetch(`${baseUrl}/api/runs/does-not-exist`);
    expect(missingRun.status).toBe(404);

    const unknownPath = await fetch(`${baseUrl}/api/nope`);
    expect(unknownPath.status).toBe(404);
  });

  it('streams phase progress and expected/actual conclusion details', async () => {
    const runner: Runner = async (input) => {
      await input.onEvent({ type: 'start', url: input.url, report: input.report });
      await input.onEvent({ type: 'phase', phase: 'reproducing' });
      await input.onEvent({ type: 'spec', spec: SPEC, expected: 'Total drops to $0.00', actual: 'Total stays $5.00' });
      await input.onEvent({ type: 'phase', phase: 'replaying' });
      await input.onEvent({ type: 'phase', phase: 'verifying', run: 1, total: 3 });
      return makeResult();
    };
    const runServer = createProvenBugServer({ runner });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(runServer.address() as { port: number }).port}`;
    try {
      const created = await postRunFor(url, { url: 'http://127.0.0.1:4173', report: 'bug' });
      const { id } = (await created.json()) as { id: string };
      const { events, ended } = await openSse(await fetch(`${url}/api/runs/${id}/events`)).pump();
      expect(ended).toBe(true);
      expect(events.map((event) => event.type)).toEqual([
        'start',
        'phase',
        'spec',
        'phase',
        'phase',
        'verdict',
      ]);
      const spec = events[2] as Extract<ProgressEvent, { type: 'spec' }>;
      expect(spec.expected).toBe('Total drops to $0.00');
      expect(spec.actual).toBe('Total stays $5.00');
      const verifying = events[4] as Extract<ProgressEvent, { type: 'phase' }>;
      expect(verifying).toMatchObject({ type: 'phase', phase: 'verifying', run: 1, total: 3 });
      for (const event of events) {
        expect(typeof event.at).toBe('number');
      }
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
    }
  });

  it('serves the web UI static files and fonts', async () => {
    const index = await fetch(`${baseUrl}/`);
    expect(index.status).toBe(200);
    expect(index.headers.get('content-type')).toContain('text/html');
    const html = await index.text();
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('id="view"');
    expect(html).toContain('id="sidebar"');
    expect(html).toContain('id="collapse-sidebar"');
    expect(html).toContain('id="dark-toggle"');
    expect(html).toContain('id="mobile-dark-toggle"');
    expect(html).toContain('id="model-name"');
    expect(html).toContain('Fireworks Nexus');
    expect(html).toContain('class="mobile-nav"');

    const css = await fetch(`${baseUrl}/styles.css`);
    expect(css.status).toBe(200);
    expect(css.headers.get('content-type')).toContain('text/css');
    const cssText = await css.text();
    expect(cssText).toContain(':root');
    expect(cssText).toContain('[hidden]');
    expect(cssText).toContain('display: none !important');
    expect(cssText).toContain('@font-face');
    expect(cssText).toContain('--background: #fff');
    expect(cssText).toContain("[data-theme='dark']");
    expect(cssText).toContain('--ring');
    expect(cssText).toContain('prefers-reduced-motion');
    expect(cssText).toContain('.trace-bar');
    expect(cssText).toContain('max-width: 767px');

    const js = await fetch(`${baseUrl}/app.js`);
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toContain('text/javascript');
    const jsText = await js.text();
    expect(jsText).toContain('PRESETS');
    expect(jsText).toContain('Real issues');
    expect(jsText).toContain('Demo shop');
    expect(jsText).toContain('/api/issue?ref=');
    expect(jsText).toContain('/post');
    expect(jsText).toContain('renderMarkdown');
    expect(jsText).toContain('new EventSource(');
    expect(jsText).toContain('applyDetailEvent');
    expect(jsText).toContain('data-action="proof-tab"');
    expect(jsText).toContain('localStorage');

    for (const font of [
      '/fonts/geist-sans-400.woff2',
      '/fonts/geist-sans-500.woff2',
      '/fonts/geist-sans-600.woff2',
      '/fonts/geist-mono-400.woff2',
      '/fonts/geist-mono-500.woff2',
      '/fonts/geist-mono-600.woff2',
    ]) {
      const response = await fetch(`${baseUrl}${font}`);
      expect(response.status, font).toBe(200);
      expect(response.headers.get('content-type')).toBe('font/woff2');
      expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    }
    const license = await fetch(`${baseUrl}/fonts/Geist-LICENSE.txt`);
    expect(license.status).toBe(200);
    expect(await license.text()).toContain('SIL Open Font License');
  });

  it('serves config without keys and lists retained run summaries', async () => {
    const previousModel = process.env.PROVENBUG_MODEL;
    process.env.PROVENBUG_MODEL = 'test-model';
    const fake = makeFakeRunner();
    const runServer = createProvenBugServer({
      runner: fake.runner,
      postAllow: 'tastejs/todomvc, demo/shop',
      githubToken: 'secret-token',
    });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(runServer.address() as { port: number }).port}`;
    try {
      const configResponse = await fetch(`${url}/api/config`);
      expect(configResponse.status).toBe(200);
      const configText = await configResponse.text();
      expect(configText).not.toContain('secret-token');
      const config = JSON.parse(configText) as { model: string; postAllow: string[] };
      expect(config.model).toBe('test-model');
      expect(config.postAllow).toEqual(['tastejs/todomvc', 'demo/shop']);

      const empty = await fetch(`${url}/api/runs`);
      expect(empty.status).toBe(200);
      expect(await empty.json()).toEqual({ runs: [] });

      const created = await postRunFor(url, {
        url: 'http://127.0.0.1:4173',
        report: 'Coupon applied twice\n\nMore detail',
        fixedUrl: 'http://127.0.0.1:4174',
        title: 'Coupon applied twice',
      });
      expect(created.status).toBe(201);
      const { id } = (await created.json()) as { id: string };
      expect(id).toMatch(/^run_[0-9a-f]{8}$/);
      await fake.completion;

      const listResponse = await fetch(`${url}/api/runs`);
      const list = (await listResponse.json()) as { runs: Array<Record<string, unknown>> };
      expect(list.runs).toHaveLength(1);
      expect(list.runs[0]).toMatchObject({
        id,
        title: 'Coupon applied twice',
        url: 'http://127.0.0.1:4173',
        status: 'proven',
        tokens: 1200,
        cost: 0.004,
      });
      expect(typeof list.runs[0]?.startedAt).toBe('string');
      expect(typeof list.runs[0]?.seconds).toBe('number');

      const detailResponse = await fetch(`${url}/api/runs/${id}`);
      expect(detailResponse.status).toBe(200);
      const detail = (await detailResponse.json()) as Record<string, unknown>;
      expect(detail).toMatchObject({
        id,
        title: 'Coupon applied twice',
        report: 'Coupon applied twice\n\nMore detail',
        fixedUrl: 'http://127.0.0.1:4174',
      });

      const badTitle = await postRunFor(url, {
        url: 'http://127.0.0.1:4173',
        report: 'bug',
        title: 123,
      });
      expect(badTitle.status).toBe(400);
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
      if (previousModel === undefined) delete process.env.PROVENBUG_MODEL;
      else process.env.PROVENBUG_MODEL = previousModel;
    }
  });
});


function rawRequest(
  base: string,
  pathname: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<{ status: number; body: string }> {
  const url = new URL(base);
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: pathname,
        method: options.method ?? 'GET',
        headers: options.headers,
      },
      (response) => {
        let body = '';
        response.on('data', (chunk) => {
          body += String(chunk);
        });
        response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
      },
    );
    request.on('error', reject);
    if (options.body) request.write(options.body);
    request.end();
  });
}

describe('server security', () => {
  it('binds to 127.0.0.1 by default and lets HOST override it', () => {
    expect(resolveListenHost({})).toBe('127.0.0.1');
    expect(resolveListenHost({ HOST: '0.0.0.0' })).toBe('0.0.0.0');
  });

  it('rejects requests with a non-local Host header', async () => {
    const fake = makeFakeRunner();
    const runServer = createProvenBugServer({ runner: fake.runner });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const port = (runServer.address() as { port: number }).port;
    const url = `http://127.0.0.1:${port}`;
    try {
      const evil = await rawRequest(url, '/', { headers: { Host: 'evil.example' } });
      expect(evil.status).toBe(403);
      const localhost = await rawRequest(url, '/', { headers: { Host: `localhost:${port}` } });
      expect(localhost.status).toBe(200);
      const ipv6 = await rawRequest(url, '/', { headers: { Host: `[::1]:${port}` } });
      expect(ipv6.status).toBe(200);

      const custom = createProvenBugServer({ runner: fake.runner, host: 'myhost.local' });
      await new Promise<void>((resolve) => custom.listen(0, '127.0.0.1', resolve));
      const customPort = (custom.address() as { port: number }).port;
      try {
        const allowed = await rawRequest(`http://127.0.0.1:${customPort}`, '/', {
          headers: { Host: `myhost.local:${customPort}` },
        });
        expect(allowed.status).toBe(200);
        const rejected = await rawRequest(`http://127.0.0.1:${customPort}`, '/', {
          headers: { Host: `evil.example:${customPort}` },
        });
        expect(rejected.status).toBe(403);
      } finally {
        custom.closeAllConnections?.();
        await new Promise<void>((resolve) => custom.close(() => resolve()));
      }
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
    }
  });


  it('allows extra Host and Origin names from PROVENBUG_ALLOWED_HOSTS', async () => {
    const previous = process.env.PROVENBUG_ALLOWED_HOSTS;
    process.env.PROVENBUG_ALLOWED_HOSTS = '192.168.1.50, shop.internal';
    const fake = makeFakeRunner();
    const runServer = createProvenBugServer({ runner: fake.runner, host: '0.0.0.0' });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const port = (runServer.address() as { port: number }).port;
    const url = `http://127.0.0.1:${port}`;
    const body = JSON.stringify({ url: 'http://127.0.0.1:4173', report: 'bug' });
    try {
      for (const host of ['192.168.1.50', 'shop.internal']) {
        const page = await rawRequest(url, '/', { headers: { Host: `${host}:${port}` } });
        expect(page.status).toBe(200);
        const post = await rawRequest(url, '/api/runs', {
          method: 'POST',
          headers: {
            Host: `${host}:${port}`,
            Origin: `http://${host}:${port}`,
            'Content-Type': 'application/json',
          },
          body,
        });
        expect(post.status).toBe(201);
      }
      const evil = await rawRequest(url, '/', { headers: { Host: `evil.example:${port}` } });
      expect(evil.status).toBe(403);
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
      if (previous === undefined) delete process.env.PROVENBUG_ALLOWED_HOSTS;
      else process.env.PROVENBUG_ALLOWED_HOSTS = previous;
    }
  });

  it('logs a startup hint when HOST is a wildcard address and PROVENBUG_ALLOWED_HOSTS is unset', () => {
    const previous = process.env.PROVENBUG_ALLOWED_HOSTS;
    delete process.env.PROVENBUG_ALLOWED_HOSTS;
    const logs: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    });
    try {
      createProvenBugServer({ host: '0.0.0.0' });
      expect(logs).toHaveLength(1);
      expect(logs[0]).toContain('PROVENBUG_ALLOWED_HOSTS');
      expect(logs[0]).toContain('loopback');

      logs.length = 0;
      createProvenBugServer({ host: '127.0.0.1' });
      expect(logs).toHaveLength(0);

      process.env.PROVENBUG_ALLOWED_HOSTS = 'shop.internal';
      createProvenBugServer({ host: '0.0.0.0' });
      expect(logs).toHaveLength(0);
    } finally {
      spy.mockRestore();
      if (previous === undefined) delete process.env.PROVENBUG_ALLOWED_HOSTS;
      else process.env.PROVENBUG_ALLOWED_HOSTS = previous;
    }
  });

  it('keeps only the latest screenshot and non-screenshot events after a run finishes', async () => {
    const firstScreenshot = `data:image/png;base64,${Buffer.from('first').toString('base64')}`;
    const secondScreenshot = `data:image/png;base64,${Buffer.from('second').toString('base64')}`;
    let finishRun: () => void = () => {};
    const finished = new Promise<void>((resolve) => {
      finishRun = resolve;
    });
    const runner: Runner = async (input) => {
      await input.onEvent({ type: 'start', url: input.url, report: input.report });
      await input.onEvent({
        type: 'step',
        step: 1,
        actionNumber: 1,
        description: 'one',
        tool: 'click',
        args: {},
        observation: '',
        model: 'fake-model',
        ms: 1,
        screenshot: firstScreenshot,
      });
      await input.onEvent({ type: 'screenshot', screenshot: secondScreenshot });
      const result = { ...makeResult(), screenshot: secondScreenshot };
      await input.onEvent({ type: 'verdict', result });
      finishRun();
      return result;
    };
    const runServer = createProvenBugServer({ runner });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(runServer.address() as { port: number }).port}`;
    try {
      const created = await postRunFor(url, { url: 'http://127.0.0.1:4173', report: 'bug' });
      const { id } = (await created.json()) as { id: string };
      await finished;
      await new Promise((resolve) => setTimeout(resolve, 10));
      const { events, ended } = await openSse(await fetch(`${url}/api/runs/${id}/events`)).pump();
      expect(ended).toBe(true);
      expect(events.map((event) => event.type)).toEqual(['start', 'step', 'verdict']);
      expect(JSON.stringify(events)).not.toContain('data:image/png');
      const shot = await fetch(`${url}/api/runs/${id}/screenshot.png`);
      expect(shot.status).toBe(200);
      expect(Buffer.from(await shot.arrayBuffer()).toString()).toBe('second');
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
    }
  });

  it('evicts finished runs beyond the most recent 20', async () => {
    const runner: Runner = async (input) => {
      await input.onEvent({ type: 'start', url: input.url, report: input.report });
      const result = makeResult();
      await input.onEvent({ type: 'verdict', result });
      return result;
    };
    const runServer = createProvenBugServer({ runner });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(runServer.address() as { port: number }).port}`;
    const ids: string[] = [];
    try {
      for (let index = 0; index < 21; index++) {
        const created = await postRunFor(url, {
          url: 'http://127.0.0.1:4173',
          report: `bug ${index}`,
        });
        expect(created.status).toBe(201);
        const { id } = (await created.json()) as { id: string };
        ids.push(id);
        const { ended } = await openSse(await fetch(`${url}/api/runs/${id}/events`)).pump();
        expect(ended).toBe(true);
      }
      const first = await fetch(`${url}/api/runs/${ids[0]}/events`);
      expect(first.status).toBe(404);
      const second = await fetch(`${url}/api/runs/${ids[1]}/events`);
      expect(second.status).toBe(200);
      await second.text();
      const last = await fetch(`${url}/api/runs/${ids[20]}/events`);
      expect(last.status).toBe(200);
      await last.text();
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
    }
  });

  it('requires a matching Origin header on POST routes', async () => {
    const fake = makeFakeRunner();
    const runServer = createProvenBugServer({ runner: fake.runner });
    await new Promise<void>((resolve) => runServer.listen(0, '127.0.0.1', resolve));
    const port = (runServer.address() as { port: number }).port;
    const url = `http://127.0.0.1:${port}`;
    const body = JSON.stringify({ url: 'http://127.0.0.1:4173', report: 'bug' });
    try {
      const badOrigin = await rawRequest(url, '/api/runs', {
        method: 'POST',
        headers: {
          Host: `127.0.0.1:${port}`,
          Origin: 'http://evil.example',
          'Content-Type': 'application/json',
        },
        body,
      });
      expect(badOrigin.status).toBe(403);
      const goodOrigin = await rawRequest(url, '/api/runs', {
        method: 'POST',
        headers: {
          Host: `127.0.0.1:${port}`,
          Origin: `http://127.0.0.1:${port}`,
          'Content-Type': 'application/json',
        },
        body,
      });
      expect(goodOrigin.status).toBe(201);
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
    }
  });
});

function postRunFor(base: string, body: unknown, contentType = 'application/json'): Promise<Response> {
  return fetch(`${base}/api/runs`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: JSON.stringify(body),
  });
}

const ISSUE: IssueDetails = {
  owner: 'tastejs',
  repo: 'todomvc',
  number: 1869,
  ref: 'tastejs/todomvc#1869',
  title: 'jQuery: filter resets',
  body: 'Clear completed resets the filter.',
  report: 'jQuery: filter resets\n\nClear completed resets the filter.',
  authorLogin: 'ugitch',
  authorAvatarUrl: 'https://avatars.githubusercontent.com/u/1640838?v=4',
  createdAt: '2018-03-27T10:49:54Z',
  labels: ['bug'],
  state: 'closed',
  htmlUrl: 'https://github.com/tastejs/todomvc/issues/1869',
};

describe('GitHub issue flow', () => {
  it('previews an issue with posting permission from GET /api/issue', async () => {
    const issueServer = createProvenBugServer({
      issueFetcher: async (ref) => {
        expect(ref).toBe('tastejs/todomvc#1869');
        return ISSUE;
      },
      postAllow: 'tastejs/todomvc',
      githubToken: 'secret',
    });
    await new Promise<void>((resolve) => issueServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(issueServer.address() as { port: number }).port}`;
    try {
      const response = await fetch(
        `${url}/api/issue?ref=${encodeURIComponent('https://github.com/tastejs/todomvc/issues/1869')}`,
      );
      expect(response.status).toBe(200);
      const data = (await response.json()) as { issue: IssueDetails; post: { allowed: boolean } };
      expect(data.issue).toEqual(ISSUE);
      expect(data.post).toEqual({ allowed: true });

      const denied = await fetch(`${url}/api/issue?ref=tastejs/todomvc%231869`);
      const deniedData = (await denied.json()) as { post: { allowed: boolean; reason: string } };
      expect(deniedData.post.allowed).toBe(true);

      const invalid = await fetch(`${url}/api/issue?ref=not-an-issue`);
      expect(invalid.status).toBe(400);
      const missing = await fetch(`${url}/api/issue`);
      expect(missing.status).toBe(400);
    } finally {
      issueServer.closeAllConnections?.();
      await new Promise<void>((resolve) => issueServer.close(() => resolve()));
    }
  });

  it('shows a clear rate limit error from GET /api/issue', async () => {
    const issueServer = createProvenBugServer({
      issueFetcher: async () => {
        throw new GitHubRateLimitError('GitHub API rate limit exceeded. set GITHUB_TOKEN to raise the limit.');
      },
    });
    await new Promise<void>((resolve) => issueServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(issueServer.address() as { port: number }).port}`;
    try {
      const response = await fetch(`${url}/api/issue?ref=tastejs/todomvc%231`);
      expect(response.status).toBe(429);
      const data = (await response.json()) as { error: string };
      expect(data.error).toContain('rate limit');
      expect(data.error).toContain('GITHUB_TOKEN');
    } finally {
      issueServer.closeAllConnections?.();
      await new Promise<void>((resolve) => issueServer.close(() => resolve()));
    }
  });

  it('runs from an issue reference, attaches the issue to the start event, and includes the comment markdown', async () => {
    const fake = makeFakeRunner();
    const issueServer = createProvenBugServer({
      runner: fake.runner,
      issueFetcher: async () => ISSUE,
      postAllow: '',
      githubToken: 'secret',
    });
    await new Promise<void>((resolve) => issueServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(issueServer.address() as { port: number }).port}`;
    try {
      const created = await postRunFor(url, {
        url: 'http://127.0.0.1:4273',
        issue: 'tastejs/todomvc#1869',
      });
      expect(created.status).toBe(201);
      const { id } = (await created.json()) as { id: string };
      await fake.completion;
      expect(fake.inputs[0]?.report).toBe(ISSUE.report);
      const { events } = await openSse(await fetch(`${url}/api/runs/${id}/events`)).pump();
      const start = events[0] as Extract<ProgressEvent, { type: 'start' }>;
      expect(start.issue).toEqual(ISSUE);
      expect(start.post).toMatchObject({ allowed: false });
      expect(start.post?.reason).toContain('PROVENBUG_POST_ALLOW');
      const verdict = events.find((event) => event.type === 'verdict') as
        | Extract<ProgressEvent, { type: 'verdict' }>
        | undefined;
      expect(verdict?.result.comment).toContain('### ProvenBug: reproduced');
      expect(verdict?.result.comment).toContain('npx playwright test repro.spec.ts');

      const refused = await fetch(`${url}/api/runs/${id}/post`, { method: 'POST' });
      expect(refused.status).toBe(403);
      const refusedBody = (await refused.json()) as { error: string };
      expect(refusedBody.error).toContain('PROVENBUG_POST_ALLOW');

      const badIssue = await postRunFor(url, { url: 'http://127.0.0.1:4273', issue: 'bad' });
      expect(badIssue.status).toBe(400);
    } finally {
      issueServer.closeAllConnections?.();
      await new Promise<void>((resolve) => issueServer.close(() => resolve()));
    }
  });

  it('posts the exact comment markdown when the repo is allow-listed', async () => {
    const fake = makeFakeRunner();
    const posted: Array<{ issue: { owner: string; repo: string; number: number }; body: string }> = [];
    const issueServer = createProvenBugServer({
      runner: fake.runner,
      issueFetcher: async () => ISSUE,
      postAllow: 'tastejs/todomvc',
      githubToken: 'secret',
      commentPoster: async (issue, body) => {
        posted.push({ issue, body });
        return { htmlUrl: 'https://github.com/tastejs/todomvc/issues/1869#issuecomment-1' };
      },
    });
    await new Promise<void>((resolve) => issueServer.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(issueServer.address() as { port: number }).port}`;
    try {
      const created = await postRunFor(url, {
        url: 'http://127.0.0.1:4273',
        issue: 'tastejs/todomvc#1869',
      });
      const { id } = (await created.json()) as { id: string };
      await fake.completion;
      const { events } = await openSse(await fetch(`${url}/api/runs/${id}/events`)).pump();
      const verdict = events.find((event) => event.type === 'verdict') as
        | Extract<ProgressEvent, { type: 'verdict' }>
        | undefined;
      const response = await fetch(`${url}/api/runs/${id}/post`, { method: 'POST' });
      expect(response.status).toBe(200);
      const data = (await response.json()) as { htmlUrl: string; comment: string };
      expect(data.htmlUrl).toBe('https://github.com/tastejs/todomvc/issues/1869#issuecomment-1');
      expect(posted).toHaveLength(1);
      expect(posted[0]?.issue).toMatchObject({ owner: 'tastejs', repo: 'todomvc', number: 1869 });
      expect(posted[0]?.body).toBe(verdict?.result.comment);
      expect(posted[0]?.body).toContain('Reproduced by ProvenBug in');

      const plain = await postRunFor(url, { url: 'http://127.0.0.1:4173', report: 'bug' });
      const plainId = ((await plain.json()) as { id: string }).id;
      const noIssue = await fetch(`${url}/api/runs/${plainId}/post`, { method: 'POST' });
      expect(noIssue.status).toBe(400);
    } finally {
      issueServer.closeAllConnections?.();
      await new Promise<void>((resolve) => issueServer.close(() => resolve()));
    }
  });
});
