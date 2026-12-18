import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseAction } from '../src/assertion.js';
import { BrowserSession, type ActionRecord } from '../src/browser.js';
import type { ChatMessage, ChatResult, Llm, ToolCall, ToolDef } from '../src/llm.js';
import { runRepro, type ProgressEvent } from '../src/run.js';
import { generateSpec, rewriteSpecOrigin } from '../src/testgen.js';
import { replaySpec, verifySpec } from '../src/verify.js';

const repoRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = 4173;
const fixedPort = 4174;
const baseUrl = `http://127.0.0.1:${port}`;
const fixedUrl = `http://127.0.0.1:${fixedPort}`;

function refFor(snapshot: string, text: string): string {
  const lines = snapshot.split('\n');
  const line = lines.find((entry) => entry.startsWith('[') && entry.includes(text));
  if (!line) throw new Error(`No snapshot element line containing ${text}:\n${snapshot}`);
  const match = line.match(/^\[(e\d+)\]/);
  if (!match?.[1]) throw new Error(`No ref on line: ${line}`);
  return match[1];
}

async function waitForServer(url: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // keep waiting
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Demo shop did not start at ${url}`);
}

function step(type: ActionRecord['type'], code: string): ActionRecord {
  const parsed = parseAction(code);
  if (!parsed.ok) throw new Error(`Invalid test step ${code}: ${parsed.error}`);
  if (parsed.action.type !== type) throw new Error(`Expected step type ${type}, got ${parsed.action.type}`);
  return { ...parsed.action, description: code } as ActionRecord;
}

function toolCall(name: string, args: Record<string, unknown>, id = `call-${name}`): ToolCall {
  return { id, type: 'function', function: { name, arguments: JSON.stringify(args) } };
}

class ScriptedLlm implements Llm {
  readonly seen: ChatMessage[][] = [];
  private index = 0;

  constructor(private readonly script: (index: number, messages: ChatMessage[]) => ToolCall) {}

  async chat(messages: ChatMessage[], _tools: ToolDef[]): Promise<ChatResult> {
    this.seen.push([...messages]);
    const call = this.script(this.index++, messages);
    return {
      message: { role: 'assistant', content: '', tool_calls: [call] },
      record: {
        model: 'scripted-model',
        promptTokens: 10,
        completionTokens: 5,
        totalTokens: 15,
        cost: 0.001,
        latencyMs: 1,
      },
    };
  }
}

function lastToolText(messages: ChatMessage[]): string {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (message?.role === 'tool') return message.content;
  }
  return '';
}

describe('demo shop integration', () => {
  let server: ChildProcess;
  let fixedServer: ChildProcess;

  beforeAll(async () => {
    server = spawn(process.execPath, ['demo/shop/server.js'], {
      cwd: repoRoot,
      env: { ...process.env, PORT: String(port) },
      stdio: 'ignore',
    });
    fixedServer = spawn(process.execPath, ['demo/shop/server.js'], {
      cwd: repoRoot,
      env: { ...process.env, PORT: String(fixedPort), FIXED: '1' },
      stdio: 'ignore',
    });
    await Promise.all([waitForServer(baseUrl), waitForServer(fixedUrl)]);
  });

  afterAll(() => {
    server.kill('SIGTERM');
    fixedServer.kill('SIGTERM');
  });

  it('reproduces the three demo bugs through the browser layer', async () => {
    const session = await BrowserSession.launch();
    try {
      await session.goto(baseUrl);
      let snapshot = await session.snapshot();
      await session.click(refFor(snapshot, 'Add Widget to cart'));
      expect(await session.read()).toContain('Total: $5.00');

      snapshot = await session.snapshot();
      await session.click(refFor(snapshot, 'Remove Widget from cart'));
      snapshot = await session.snapshot();
      expect(snapshot).not.toContain('Remove Widget from cart');
      expect(await session.read()).toContain('Total: $5.00');

      await session.goto(baseUrl);
      snapshot = await session.snapshot();
      await session.click(refFor(snapshot, 'Add Widget to cart'));
      snapshot = await session.snapshot();
      await session.fill(refFor(snapshot, 'textbox "Coupon code"'), 'SAVE10');
      snapshot = await session.snapshot();
      await session.click(refFor(snapshot, 'Apply coupon'));
      expect(await session.read()).toContain('Total: $4.50');
      snapshot = await session.snapshot();
      await session.click(refFor(snapshot, 'Apply coupon'));
      expect(await session.read()).toContain('Total: $4.00');

      await session.goto(baseUrl);
      snapshot = await session.snapshot();
      await session.click(refFor(snapshot, 'Add Widget to cart'));
      snapshot = await session.snapshot();
      await session.fill(refFor(snapshot, 'textbox "Quantity for Widget"'), '10');
      const text = await session.read();
      expect(text).toContain('Total: $5.00');
      expect(text).not.toContain('$50.00');
      expect(
        session.steps.some(
          (step) =>
            step.type === 'fill' &&
            JSON.stringify(step.target).includes('Quantity for Widget'),
        ),
      ).toBe(true);
    } finally {
      await session.close();
    }
  });

  it('rejects the strict-mode false proof: getByText Total locator fails before and after the fix', async () => {
    const steps = [
      step('goto', `await page.goto('${baseUrl}')`),
      step('click', "await page.getByRole('button', { name: 'Add Widget to cart' }).click()"),
      step('click', "await page.getByRole('button', { name: 'Remove Widget from cart' }).click()"),
    ];
    const assertion = "await expect(page.getByText('Total: $0.00')).toBeVisible()";
    const spec = generateSpec({ steps, assertion });

    const replay = await replaySpec(spec, assertion);
    expect(replay.ok).toBe(false);
    expect(replay.error).toContain('resolved to 0 elements');
    expect(replay.error).toContain('exactly one element');
    expect(replay.error).toContain("await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')");

    const buggy = await verifySpec(spec, assertion, { runs: 1 });
    expect(buggy.proven).toBe(false);
    expect(buggy.runs[0]?.kind).toBe('broken');
    expect(buggy.runs[0]?.message).toContain('element(s) not found');

    const fixedSpec = rewriteSpecOrigin(spec, baseUrl, fixedUrl);
    const fixed = await verifySpec(fixedSpec, assertion, { runs: 1 });
    expect(fixed.proven).toBe(false);
    expect(fixed.runs[0]?.kind).toBe('broken');
    expect(fixed.runs[0]?.message).toContain('strict mode violation');
  });

  it('replays a well-located assertion from a clean start and verifies three runs in one batch', async () => {
    const steps = [
      step('goto', `await page.goto('${baseUrl}')`),
      step('click', "await page.getByRole('button', { name: 'Add Widget to cart' }).click()"),
      step('click', "await page.getByRole('button', { name: 'Remove Widget from cart' }).click()"),
    ];
    const assertion = "await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')";
    const spec = generateSpec({ steps, assertion });

    const replay = await replaySpec(spec, assertion);
    expect(replay.ok).toBe(true);
    expect(replay.outcome.kind).toBe('assertion');
    expect(replay.outcome.durationMs).toBeGreaterThan(0);

    const started = Date.now();
    const verification = await verifySpec(spec, assertion);
    const elapsed = Date.now() - started;
    expect(verification.proven).toBe(true);
    expect(verification.runs).toHaveLength(3);
    for (const run of verification.runs) {
      expect(run.kind).toBe('assertion');
      expect(run.durationMs).toBeGreaterThan(0);
    }
    expect(elapsed).toBeLessThan(10_000);

    const fixedSpec = rewriteSpecOrigin(spec, baseUrl, fixedUrl);
    const fixed = await verifySpec(fixedSpec, assertion, { runs: 1 });
    expect(fixed.runs[0]?.kind).toBe('passed');
  });

  it('applies the rewritten absolute URL assertion when replaying a spec for another origin', async () => {
    const makeRedirectServer = (targetPath: string): http.Server =>
      http.createServer((request, response) => {
        if (request.url === '/start') {
          response.writeHead(302, { Location: targetPath });
          response.end();
          return;
        }
        if (request.url === targetPath) {
          response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          response.end('<!doctype html><title>Done</title>');
          return;
        }
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Not found');
      });
    const buggyServer = makeRedirectServer('/wrong');
    const fixedServer = makeRedirectServer('/done');
    await new Promise<void>((resolve) => buggyServer.listen(0, '127.0.0.1', resolve));
    await new Promise<void>((resolve) => fixedServer.listen(0, '127.0.0.1', resolve));
    const buggyOrigin = `http://127.0.0.1:${(buggyServer.address() as { port: number }).port}`;
    const fixedOrigin = `http://127.0.0.1:${(fixedServer.address() as { port: number }).port}`;
    try {
      const assertion = `await expect(page).toHaveURL('${buggyOrigin}/done')`;
      const spec = generateSpec({ url: `${buggyOrigin}/start`, steps: [], assertion });
      const buggyReplay = await replaySpec(spec, assertion);
      expect(buggyReplay.ok).toBe(true);
      expect(buggyReplay.outcome.kind).toBe('assertion');

      const fixedSpec = rewriteSpecOrigin(spec, buggyOrigin, fixedOrigin);
      const fixedReplay = await replaySpec(fixedSpec, assertion);
      expect(fixedReplay.outcome.failed).toBe(false);
      expect(fixedReplay.outcome.kind).toBe('passed');
    } finally {
      buggyServer.closeAllConnections?.();
      fixedServer.closeAllConnections?.();
      await Promise.all([
        new Promise<void>((resolve) => buggyServer.close(() => resolve())),
        new Promise<void>((resolve) => fixedServer.close(() => resolve())),
      ]);
    }
  });

  it('classifies minimal specs on the assertion against buggy and passes them against fixed', async () => {
    const specs = [
      {
        name: 'removing an item updates the total',
        steps: [
          step('goto', `await page.goto('${baseUrl}')`),
          step('click', "await page.getByRole('button', { name: 'Add Widget to cart' }).click()"),
          step('click', "await page.getByRole('button', { name: 'Remove Widget from cart' }).click()"),
        ],
        assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
      },
      {
        name: 'SAVE10 is only applied once',
        steps: [
          step('goto', `await page.goto('${baseUrl}')`),
          step('click', "await page.getByRole('button', { name: 'Add Widget to cart' }).click()"),
          step('fill', "await page.getByLabel('Coupon code').fill('SAVE10')"),
          step('click', "await page.getByRole('button', { name: 'Apply coupon' }).click()"),
          step('click', "await page.getByRole('button', { name: 'Apply coupon' }).click()"),
        ],
        assertion: "await expect(page.getByTestId('cart-total')).toContainText('$4.50')",
      },
      {
        name: 'quantity above 9 computes the line total',
        steps: [
          step('goto', `await page.goto('${baseUrl}')`),
          step('click', "await page.getByRole('button', { name: 'Add Widget to cart' }).click()"),
          step('fill', "await page.getByLabel('Quantity for Widget').fill('10')"),
        ],
        assertion: "await expect(page.getByTestId('cart-total')).toContainText('$50.00')",
      },
    ];
    for (const entry of specs) {
      const spec = generateSpec({ steps: entry.steps, assertion: entry.assertion });
      const buggy = await verifySpec(spec, entry.assertion, { runs: 1 });
      expect(buggy.runs[0]?.kind, `${entry.name} on buggy shop`).toBe('assertion');
      expect(buggy.runs[0]?.failed, `${entry.name} fails on buggy shop`).toBe(true);

      const fixedSpec = rewriteSpecOrigin(spec, baseUrl, fixedUrl);
      const fixed = await verifySpec(fixedSpec, entry.assertion, { runs: 1 });
      expect(fixed.runs[0]?.kind, `${entry.name} on fixed shop`).toBe('passed');
      expect(fixed.runs[0]?.failed, `${entry.name} passes on fixed shop`).toBe(false);
    }
  });


  it('runs verification from a consumer cwd that has no Playwright installed', async () => {
    const steps = [
      step('goto', `await page.goto('${baseUrl}')`),
      step('click', "await page.getByRole('button', { name: 'Add Widget to cart' }).click()"),
      step('click', "await page.getByRole('button', { name: 'Remove Widget from cart' }).click()"),
    ];
    const assertion = "await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')";
    const spec = generateSpec({ steps, assertion });
    const consumerCwd = await mkdtemp(path.join(os.tmpdir(), 'provenbug-consumer-'));
    try {
      const verification = await verifySpec(spec, assertion, { runs: 1, cwd: consumerCwd });
      expect(verification.proven).toBe(true);
      expect(verification.runs[0]?.kind).toBe('assertion');
    } finally {
      await rm(consumerCwd, { recursive: true, force: true });
    }
  });

  it('replays hostile locator names and fill text as plain strings without executing them', async () => {
    const hostileName = "x'}); process.exit(1); ({a:'\\`";
    const hostileText = "line1\nline2 \\ back`tick x'}); process.exit(1); ({a:'";
    const html = `<!doctype html><title>Hostile</title>
<label for="note">Note</label>
<textarea id="note"></textarea>
<button id="apply">Apply</button>
<p id="out">idle</p>
<script>
const hostileName = ${JSON.stringify(hostileName)};
const expected = ${JSON.stringify(hostileText)};
const button = document.getElementById('apply');
button.setAttribute('aria-label', hostileName);
button.addEventListener('click', () => {
  document.getElementById('out').textContent = document.getElementById('note').value === expected ? 'exact' : 'wrong';
});
</script>`;
    const server = http.createServer((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(html);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no address');
    const url = `http://127.0.0.1:${address.port}`;
    try {
      const session = await BrowserSession.launch();
      try {
        await session.open(url);
        const snapshot = await session.snapshot();
        const noteRef = refFor(snapshot, 'textbox "Note"');
        const buttonRef = refFor(snapshot, 'button');
        await session.fill(noteRef, hostileText);
        await session.click(buttonRef);
        expect(session.steps).toHaveLength(2);
        const assertion = "await expect(page.locator('#out')).toHaveText('wrong')";
        const spec = generateSpec({ url, steps: session.steps, assertion });
        expect(spec.split('\n').every((line) => line.length < 400)).toBe(true);
        expect(spec).toContain('\\nline2');
        const replay = await replaySpec(spec, assertion);
        expect(replay.ok).toBe(true);
        expect(replay.outcome.kind).toBe('assertion');
        expect(replay.outcome.message).toContain('exact');
      } finally {
        await session.close();
      }
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('does not execute injected assertion code during replay', async () => {
    const assertion =
      "await expect(page.getByTestId('x')).toHaveText((globalThis.__pwned = true, 'x'))";
    const spec = [
      "import { test, expect } from '@playwright/test';",
      '',
      "test('injection', async ({ page }) => {",
      `  ${assertion}`,
      '});',
      '',
    ].join('\n');
    const replay = await replaySpec(spec, assertion);
    expect(replay.ok).toBe(false);
    expect(replay.error).toContain('Invalid assertion');
    expect((globalThis as { __pwned?: boolean }).__pwned).toBeUndefined();
  });

  it('replays the exact spec in a fresh context at about:blank and fails quickly without navigation', async () => {
    const assertion = "await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')";
    const spec = [
      "import { test, expect } from '@playwright/test';",
      '',
      "test('missing navigation', async ({ page }) => {",
      "  await page.getByRole('button', { name: 'Add Widget to cart' }).click()",
      `  ${assertion}`,
      '});',
      '',
    ].join('\n');
    const started = Date.now();
    const replay = await replaySpec(spec, assertion);
    const elapsed = Date.now() - started;
    expect(replay.ok).toBe(false);
    expect(replay.outcome.kind).not.toBe('assertion');
    expect(replay.outcome.line).toBe(4);
    expect(elapsed).toBeLessThan(8000);
  });

  it('continues the same browser session and conversation during repair and labels repair steps', async () => {
    const llm = new ScriptedLlm((index, messages) => {
      const text = lastToolText(messages);
      switch (index) {
        case 0:
          return toolCall('snapshot', {});
        case 1:
          return toolCall('click', { ref: refFor(text, 'Add Widget to cart') });
        case 2:
          return toolCall('click', { ref: refFor(text, 'Remove Widget from cart') });
        case 3:
          return toolCall('conclude_reproduced', {
            steps: [1, 2],
            expected: 'Total is $0.00',
            actual: 'Total is $5.00',
            assertion: "await expect(page.getByTestId('cart-total')).toHaveText('Total: $5.00')",
          });
        case 4:
          return toolCall('snapshot', {});
        case 5:
          return toolCall('click', { ref: refFor(text, 'Add Widget to cart') });
        default:
          return toolCall('conclude_not_reproduced', {
            tried: ['Retried in the same browser session'],
            missing: 'Still investigating',
          });
      }
    });
    const events: ProgressEvent[] = [];
    const result = await runRepro({
      url: baseUrl,
      report: 'Removing the item leaves the total unchanged',
      llm,
      onEvent: (event) => {
        events.push(event);
      },
    });

    expect(result.verdict).toBe('not_reproduced');
    expect(result.steps).toHaveLength(3);
    expect(result.trace.length).toBeGreaterThan(0);
    expect(result.stats.turns).toBe(result.stats.llmCalls);
    expect(result.stats.actions).toBe(result.stats.agent.actions);
    expect(result.trace[0]?.tokens.total).toBeGreaterThan(0);
    expect(typeof result.trace[0]?.ms).toBe('number');
    const specEvent = events.find((event) => event.type === 'spec') as
      | Extract<ProgressEvent, { type: 'spec' }>
      | undefined;
    expect(specEvent?.expected).toBe('Total is $0.00');
    expect(specEvent?.actual).toBe('Total is $5.00');
    const phases = events
      .filter((event): event is Extract<ProgressEvent, { type: 'phase' }> => event.type === 'phase')
      .map((event) => event.phase);
    expect(phases).toContain('reproducing');
    expect(phases).toContain('replaying');
    const repairSteps = events.filter(
      (event): event is Extract<ProgressEvent, { type: 'step' }> => event.type === 'step' && event.repair === true,
    );
    expect(repairSteps.length).toBeGreaterThan(0);
    expect(repairSteps.every((event) => event.phase === 'repair')).toBe(true);
    expect(repairSteps.map((event) => event.step)).toEqual([5, 6, 7]);
    expect(repairSteps.find((event) => event.actionNumber !== undefined)?.actionNumber).toBe(3);
    const repairRequest = llm.seen[4]!;
    expect(repairRequest.some((message) => message.role === 'tool' && message.content.includes('Conclusion recorded'))).toBe(true);
    expect(repairRequest[repairRequest.length - 1]?.content).toContain('Verification error');
  });


  it('repairs once when the test also fails on the fixed build', async () => {
    const llm = new ScriptedLlm((index, messages) => {
      const text = lastToolText(messages);
      switch (index) {
        case 0:
          return toolCall('snapshot', {});
        case 1:
          return toolCall('click', { ref: refFor(text, 'Add Widget to cart') });
        case 2:
          return toolCall('click', { ref: refFor(text, 'Remove Widget from cart') });
        case 3:
          return toolCall('conclude_reproduced', {
            steps: [1, 2],
            expected: 'Total is $0.00',
            actual: 'Total is $5.00',
            assertion: "await expect(page.getByTestId('cart-total')).toHaveText('Total: $99.00')",
          });
        case 4:
          return toolCall('conclude_reproduced', {
            steps: [1, 2],
            expected: 'Total is $0.00',
            actual: 'Total is $5.00',
            assertion: "await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')",
          });
        default:
          throw new Error('unexpected turn');
      }
    });
    const result = await runRepro({
      url: baseUrl,
      fixedUrl,
      report: 'Removing the item leaves the total unchanged',
      llm,
    });

    expect(result.verdict).toBe('proven');
    expect(result.fixedBuild?.passes).toBe(true);
    expect(result.spec).toContain("toHaveText('Total: $0.00')");
    expect(result.stats.turns).toBe(5);
    expect(result.trace).toHaveLength(5);
    const repairRequest = llm.seen[4]!;
    expect(repairRequest[repairRequest.length - 1]?.content).toContain('fixed build');
  });
});
