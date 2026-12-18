import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ActionRecord } from '../src/browser.js';
import type { ProgressEvent, ReproResult } from '../src/run.js';
import type { RunOutcome, VerifyResult } from '../src/verify.js';
import { createProvenBugServer, type Runner, type RunnerInput } from '../src/server.js';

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
        code: "await page.goto('http://127.0.0.1:4173')",
        description: 'Navigate to http://127.0.0.1:4173',
      },
      {
        type: 'click',
        ref: 'e4',
        code: "await page.getByRole('button', { name: 'Add Widget to cart' }).click()",
        description: 'Click "Add Widget to cart"',
      },
    ],
    spec: SPEC,
    screenshot: PNG_DATA_URL,
    expected: 'Total drops back to $0.00',
    actual: 'Total stays $5.00',
    stats: {
      steps: 9,
      seconds: 12.5,
      agent: { steps: 5, seconds: 6.5 },
      verification: { steps: 4, seconds: 6.0 },
      promptTokens: 1000,
      completionTokens: 200,
      tokens: 1200,
      cost: 0.004,
      model: 'fake-model',
      models: [{ model: 'fake-model', calls: 5 }],
      llmCalls: 5,
    },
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

    const wrongMethod = await fetch(`${baseUrl}/api/runs`);
    expect(wrongMethod.status).toBe(405);
    const wrongEvents = await fetch(`${baseUrl}/api/runs/some-id/events`, { method: 'POST' });
    expect(wrongEvents.status).toBe(405);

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
      expect(verifying).toEqual({ type: 'phase', phase: 'verifying', run: 1, total: 3 });
    } finally {
      runServer.closeAllConnections?.();
      await new Promise<void>((resolve) => runServer.close(() => resolve()));
    }
  });

  it('serves the web UI static files', async () => {
    const index = await fetch(`${baseUrl}/`);
    expect(index.status).toBe(200);
    expect(index.headers.get('content-type')).toContain('text/html');
    const html = await index.text();
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('id="timer"');
    expect(html).toContain('id="phase"');
    expect(html).toContain('id="presets"');
    expect(html).toContain('screenshot-placeholder-mark');

    const css = await fetch(`${baseUrl}/styles.css`);
    expect(css.status).toBe(200);
    expect(css.headers.get('content-type')).toContain('text/css');
    expect(await css.text()).toContain(':root');

    const js = await fetch(`${baseUrl}/app.js`);
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toContain('text/javascript');
    const jsText = await js.text();
    expect(jsText).toContain('PRESETS');
    expect(jsText).toContain("case 'phase'");
    expect(jsText).toContain("badge.textContent = 'Repair'");
    expect(jsText).toContain('probe.onerror');
    expect(jsText).toContain('renderConclusion');
  });
});

function postRunFor(base: string, body: unknown, contentType = 'application/json'): Promise<Response> {
  return fetch(`${base}/api/runs`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: JSON.stringify(body),
  });
}
