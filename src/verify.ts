import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import {
  applyAssertion,
  buildLocator,
  parseAction,
  parseAssertion,
  serializeTarget,
  type ParsedAssertion,
  type StructuredAction,
} from './assertion.js';

export type FailureKind = 'assertion' | 'broken' | 'earlier' | 'passed' | 'other';

export interface RunOutcome {
  failed: boolean;
  kind: FailureKind;
  line: number | null;
  message: string;
  durationMs?: number;
}

export interface VerifyResult {
  proven: boolean;
  runs: RunOutcome[];
  error?: string;
}

export interface PlaywrightError {
  message?: string;
  stack?: string;
  location?: { file?: string; line?: number; column?: number };
}

export interface PlaywrightTestResult {
  status: string;
  duration?: number;
  error?: PlaywrightError;
  errors?: PlaywrightError[];
}

export interface VerifyOptions {
  runs?: number;
  cwd?: string;
  timeoutMs?: number;
  onRun?: (outcome: RunOutcome, runNumber: number, total: number) => void | Promise<void>;
}

export function stripAnsi(value: string): string {
  return value.replace(/\u001b\[[0-9;]*m/g, '');
}

export function isBrokenError(message: string): boolean {
  const text = stripAnsi(message);
  if (/strict mode violation/i.test(text)) return true;
  if (/element\(s\) not found/i.test(text)) return true;
  if (/Timeout \d+ms waiting for\b/.test(text)) return true;
  return false;
}

export function isMatcherMismatch(message: string): boolean {
  const text = stripAnsi(message);
  if (isBrokenError(text)) return false;
  return /\bExpected\b/.test(text) && /\bReceived\b/.test(text);
}

export function findAssertionLine(spec: string, assertion?: string): number {
  const lines = spec.split('\n');
  if (assertion) {
    const target = assertion.trim().replace(/;+$/, '');
    const index = lines.findIndex((line) => line.trim().replace(/;+$/, '') === target);
    if (index >= 0) return index + 1;
  }
  for (let index = lines.length - 1; index >= 0; index--) {
    if (/^\s*(?:await\s+)?expect\(/.test(lines[index] ?? '')) return index + 1;
  }
  return lines.length;
}

export function extractErrorLine(error: PlaywrightError, specFile: string): number | null {
  if (typeof error.location?.line === 'number' && error.location.line > 0) {
    return error.location.line;
  }
  const specBase = path.basename(specFile);
  const sources = [error.stack ?? '', error.message ?? ''];
  for (const source of sources) {
    for (const line of source.split('\n')) {
      if (!line.includes(specBase)) continue;
      const match = line.match(/:(\d+)(?::\d+)?/);
      if (match?.[1]) {
        const lineNumber = Number(match[1]);
        if (Number.isFinite(lineNumber)) return lineNumber;
      }
    }
  }
  return null;
}

export function classifyRunResult(
  result: PlaywrightTestResult,
  specFile: string,
  assertionLine: number,
): RunOutcome {
  const duration = typeof result.duration === 'number' ? { durationMs: result.duration } : {};
  if (result.status === 'passed') {
    return { failed: false, kind: 'passed', line: null, message: '', ...duration };
  }
  const errors = [...(result.errors ?? []), ...(result.error ? [result.error] : [])];
  const message = errors[0]?.message ?? '';
  const failed = result.status === 'failed' || result.status === 'timedOut';
  if (!failed) {
    return { failed: false, kind: 'other', line: null, message, ...duration };
  }

  const lines = errors
    .map((error) => extractErrorLine(error, specFile))
    .filter((line): line is number => line !== null);
  const assertionError = lines.find((line) => line === assertionLine);

  if (isBrokenError(message) || errors.some((error) => isBrokenError(error.message ?? ''))) {
    return { failed: true, kind: 'broken', line: assertionError ?? lines[0] ?? null, message, ...duration };
  }

  if (assertionError !== undefined) {
    if (isMatcherMismatch(message)) {
      return { failed: true, kind: 'assertion', line: assertionError, message, ...duration };
    }
    return { failed: true, kind: 'other', line: assertionError, message, ...duration };
  }
  const earlier = lines.find((line) => line < assertionLine);
  if (earlier !== undefined) {
    return { failed: true, kind: 'earlier', line: earlier, message, ...duration };
  }
  if (lines.length > 0) {
    return { failed: true, kind: 'other', line: lines[0] ?? null, message, ...duration };
  }
  if (isMatcherMismatch(message) && /^\s*(Error:\s*)?expect\(/m.test(stripAnsi(message))) {
    return { failed: true, kind: 'assertion', line: null, message, ...duration };
  }
  return { failed: true, kind: 'other', line: null, message, ...duration };
}

interface CommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runCommand(command: string, args: string[], cwd: string, timeoutMs: number): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(null);
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (error) => {
      stderr += `\n${error.message}`;
      finish(null);
    });
    child.on('close', (code) => finish(code));
  });
}

function collectResults(value: unknown, output: PlaywrightTestResult[]): void {
  if (!value || typeof value !== 'object') return;
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.results)) {
    for (const result of record.results) {
      if (result && typeof result === 'object') output.push(result as PlaywrightTestResult);
    }
  }
  if (Array.isArray(record.tests)) {
    for (const test of record.tests) collectResults(test, output);
  }
  if (Array.isArray(record.specs)) {
    for (const spec of record.specs) collectResults(spec, output);
  }
  if (Array.isArray(record.suites)) {
    for (const suite of record.suites) collectResults(suite, output);
  }
}

function outcomesFromReport(
  reportText: string,
  specFile: string,
  assertionLine: number,
  fallbackMessage: string,
): RunOutcome[] {
  const failure = (message: string): RunOutcome[] => [
    { failed: true, kind: 'other', line: null, message },
  ];
  let report: unknown;
  try {
    report = JSON.parse(reportText);
  } catch {
    return failure(fallbackMessage || 'Playwright produced no JSON report');
  }
  const results: PlaywrightTestResult[] = [];
  collectResults(report, results);
  if (results.length === 0) {
    return failure(fallbackMessage || 'Playwright reported no test results');
  }
  return results.map((result) => classifyRunResult(result, specFile, assertionLine));
}

function describeOutcome(outcome: RunOutcome, runNumber: number): string {
  const detail = outcome.message ? `: ${stripAnsi(outcome.message).split('\n')[0]}` : '';
  if (outcome.kind === 'passed') return `run ${runNumber}: passed`;
  if (outcome.kind === 'assertion') return `run ${runNumber}: failed on the final assertion${detail}`;
  if (outcome.kind === 'broken') {
    return `run ${runNumber}: broken assertion or selector (strict mode violation, element not found, or locator timeout)${detail}`;
  }
  if (outcome.kind === 'earlier') {
    return `run ${runNumber}: failed before the final assertion${outcome.line ? ` (line ${outcome.line})` : ''}${detail}`;
  }
  return `run ${runNumber}: failed without a final-assertion match${detail}`;
}

async function executeSpecRuns(
  spec: string,
  assertion: string,
  runCount: number,
  options: VerifyOptions,
): Promise<RunOutcome[]> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const assertionLine = findAssertionLine(spec, assertion);
  const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const scratchRoot = path.join(packageRoot, '.scratch');
  await mkdir(scratchRoot, { recursive: true });
  const dir = await mkdtemp(path.join(scratchRoot, 'verify-'));
  const specFile = path.join(dir, 'repro.spec.ts');
  const configFile = path.join(dir, 'playwright.config.mjs');
  const reportFile = path.join(dir, 'report.json');
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');

  const config = `export default {
  testDir: '.',
  testMatch: 'repro.spec.ts',
  timeout: 15000,
  expect: { timeout: 1500 },
  retries: 0,
  reporter: [['json', { outputFile: 'report.json' }]],
  use: { headless: true, actionTimeout: 3000, navigationTimeout: 10000 },
};
`;

  try {
    await writeFile(specFile, spec, 'utf8');
    await writeFile(configFile, config, 'utf8');
    const args = [cli, 'test', '--config', configFile];
    if (runCount > 1) {
      args.push(`--repeat-each=${runCount}`, `--workers=${runCount}`);
    }
    const command = await runCommand(process.execPath, args, dir, timeoutMs);
    let reportText = '';
    if (existsSync(reportFile)) {
      reportText = await readFile(reportFile, 'utf8');
    }
    const fallback = [command.stderr, command.stdout].filter(Boolean).join('\n').trim();
    return outcomesFromReport(reportText, specFile, assertionLine, fallback);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function verifySpec(
  spec: string,
  assertion: string,
  options: VerifyOptions = {},
): Promise<VerifyResult> {
  const runCount = options.runs ?? 3;
  const runs = await executeSpecRuns(spec, assertion, runCount, { ...options, onRun: undefined });
  if (options.onRun) {
    for (let index = 0; index < runs.length; index++) {
      await options.onRun(runs[index]!, index + 1, runCount);
    }
  }

  const proven = runs.length === runCount && runs.every((run) => run.failed && run.kind === 'assertion');
  if (proven) return { proven: true, runs };
  const error = `Verification did not prove the bug:\n${runs.map((run, index) => `- ${describeOutcome(run, index + 1)}`).join('\n')}`;
  return { proven: false, runs, error };
}

export interface ReplayResult {
  ok: boolean;
  outcome: RunOutcome;
  error?: string;
}

function locatorCountFromMessage(message: string): number | null {
  const text = stripAnsi(message);
  const resolved = /resolved to (\d+) elements?/.exec(text);
  if (resolved?.[1]) {
    const count = Number(resolved[1]);
    return Number.isFinite(count) ? count : null;
  }
  if (/element\(s\) not found/.test(text)) return 0;
  return null;
}

interface SpecStatement {
  code: string;
  line: number;
}

export interface ReplayOptions extends VerifyOptions {
  browser?: Browser;
  onScreenshot?: (screenshot: string) => void | Promise<void>;
}

function extractSpecStatements(spec: string): SpecStatement[] {
  const lines = spec.split('\n');
  const testLine = lines.findIndex((line) => /^\s*test\s*\(/.test(line));
  const start = testLine >= 0 ? testLine + 1 : 0;
  const statements: SpecStatement[] = [];
  for (let index = start; index < lines.length; index++) {
    const trimmed = lines[index]!.trim();
    if (/^\}\)\s*;?$/.test(trimmed)) break;
    if (!trimmed || trimmed.startsWith('//')) continue;
    if (/^(import|test)\b/.test(trimmed)) continue;
    statements.push({ code: trimmed, line: index + 1 });
  }
  return statements;
}

async function applyAction(page: Page, action: StructuredAction): Promise<void> {
  switch (action.type) {
    case 'goto':
      await page.goto(action.url);
      return;
    case 'click':
      await buildLocator(page, action.target).click();
      return;
    case 'fill':
      await buildLocator(page, action.target).fill(action.text);
      return;
    case 'select':
      await buildLocator(page, action.target).selectOption(action.value);
      return;
    case 'press':
      if (action.target) await buildLocator(page, action.target).press(action.key);
      else await page.keyboard.press(action.key);
      return;
  }
}

async function replayInProcess(
  spec: string,
  assertionLine: number,
  options: ReplayOptions,
  parsed: ParsedAssertion,
): Promise<RunOutcome> {
  const statements = extractSpecStatements(spec);
  let browser = options.browser;
  let launched = false;
  if (!browser) {
    browser = await chromium.launch({ headless: true });
    launched = true;
  }
  const started = Date.now();
  const capture = async (page: Page): Promise<void> => {
    if (!options.onScreenshot) return;
    try {
      const buffer = await page.screenshot({ type: 'png' });
      await options.onScreenshot(`data:image/png;base64,${buffer.toString('base64')}`);
    } catch {
      // screenshots are best effort
    }
  };
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript({ content: 'globalThis.__name = (fn) => fn;' });
    const page = await context.newPage();
    page.setDefaultTimeout(3000);
    page.setDefaultNavigationTimeout(10000);
    const configuredExpect = playwrightExpect.configure({ timeout: 1500 });
    let outcome: RunOutcome | undefined;
    let capturedAfterStatement = false;
    try {
      for (const statement of statements) {
        capturedAfterStatement = false;
        try {
          if (statement.line === assertionLine) {
            await applyAssertion(page, parsed, configuredExpect);
          } else {
            const action = parseAction(statement.code);
            if (!action.ok) throw new Error(`Invalid action: ${action.error}`);
            await applyAction(page, action.action);
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          outcome = classifyRunResult(
            {
              status: 'failed',
              errors: [{ message, location: { line: statement.line } }],
            },
            'repro.spec.ts',
            assertionLine,
          );
          break;
        }
        await capture(page);
        capturedAfterStatement = true;
      }
    } finally {
      if (!capturedAfterStatement) await capture(page);
      await context.close();
    }
    const durationMs = Date.now() - started;
    if (!outcome) {
      return { failed: false, kind: 'passed', line: null, message: '', durationMs };
    }
    return { ...outcome, durationMs };
  } finally {
    if (launched) await browser.close();
  }
}

function assertionAtLine(spec: string, line: number, fallback: string): string {
  const text = spec.split('\n')[line - 1]?.trim() ?? '';
  if (!/^(?:await\s+)?expect\(/.test(text)) return fallback;
  return text.replace(/;+$/, '');
}

export async function replaySpec(
  spec: string,
  assertion: string,
  options: ReplayOptions = {},
): Promise<ReplayResult> {
  const assertionLine = findAssertionLine(spec, assertion);
  const parsed = parseAssertion(assertionAtLine(spec, assertionLine, assertion));
  if (!parsed.ok) {
    const message = `Invalid assertion: ${parsed.error}`;
    return {
      ok: false,
      outcome: { failed: true, kind: 'other', line: assertionLine, message },
      error: `Replay from a clean start failed: ${message}`,
    };
  }
  const outcome = await replayInProcess(spec, assertionLine, options, parsed);

  if (
    outcome.failed &&
    outcome.kind === 'broken' &&
    outcome.line === assertionLine
  ) {
    const count = locatorCountFromMessage(outcome.message);
    if (count !== null) {
      const error =
        `The assertion locator ${serializeTarget(parsed.target)} resolved to ${count} element${count === 1 ? '' : 's'} in the buggy state, ` +
        `but it must resolve to exactly one element. Locate the element by something that stays the same ` +
        `(a test id, label or unique role/name), and assert the thing that should change. ` +
        `For example: await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00') ` +
        `instead of await expect(page.getByText('Total: $0.00')).toBeVisible().`;
      return { ok: false, outcome, error: `Replay from a clean start failed: ${error}` };
    }
  }

  if (outcome.failed && outcome.kind === 'assertion') {
    return { ok: true, outcome };
  }
  let reason: string;
  if (outcome.kind === 'passed') {
    reason = 'the assertion passed on a clean replay, so the selected steps do not reproduce the bug';
  } else if (outcome.kind === 'earlier' || (outcome.line !== null && outcome.line < assertionLine)) {
    reason = `replay failed before the final assertion${outcome.line ? ` (line ${outcome.line})` : ''}`;
  } else if (outcome.kind === 'broken') {
    reason = `replay hit a broken selector or assertion (strict mode violation, element not found, or locator timeout)`;
  } else {
    reason = `replay did not fail on the final assertion${outcome.message ? `: ${stripAnsi(outcome.message).split('\n')[0]}` : ''}`;
  }
  return { ok: false, outcome, error: `Replay from a clean start failed: ${reason}.` };
}
