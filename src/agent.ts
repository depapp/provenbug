import { validateAssertion } from './assertion.js';
import type { AssistantMessage, ChatMessage, Llm, LlmCallRecord, ToolCall, ToolDef } from './llm.js';

export interface AgentBrowser {
  goto(url: string): Promise<void>;
  snapshot(): Promise<string>;
  click(ref: string): Promise<void>;
  fill(ref: string, text: string): Promise<void>;
  select(ref: string, value: string): Promise<void>;
  press(key: string): Promise<void>;
  inspect(ref: string): Promise<string>;
  reset(): Promise<void>;
  read(): Promise<string>;
  lastAction?: () => { actionNumber: number; description: string } | undefined;
}

export interface AgentStepEvent {
  step: number;
  tool: string;
  args: Record<string, unknown>;
  observation: string;
  actionNumber?: number;
  description: string;
  model: string;
  ms: number;
  phase?: 'reproduce' | 'repair';
  repair?: boolean;
}

export interface TraceCall {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  result: string;
}

export interface TraceTurn {
  turn: number;
  phase: 'reproduce' | 'repair';
  model: string;
  ms: number;
  llmMs: number;
  tokens: { prompt: number; completion: number; total: number };
  calls: TraceCall[];
}

export interface AgentState {
  messages: ChatMessage[];
  records: LlmCallRecord[];
  steps: number;
  actionNumber: number;
  totalActions: number;
  resets: number;
  failedCalls: number;
  attempted: string[];
  trace: TraceTurn[];
}

export interface RepairInfo {
  assertion: string;
  spec: string;
  error: string;
}

export interface AgentOptions {
  llm: Llm;
  browser: AgentBrowser;
  url: string;
  report: string;
  maxSteps?: number;
  repair?: RepairInfo;
  state?: AgentState;
  phase?: 'reproduce' | 'repair';
  onStep?: (event: AgentStepEvent) => void | Promise<void>;
}

export type AgentResult =
  | {
      reproduced: true;
      expected: string;
      actual: string;
      assertion: string;
      selectedSteps: number[];
      records: LlmCallRecord[];
      steps: number;
      actions: number;
      trace: TraceTurn[];
      state: AgentState;
    }
  | {
      reproduced: false;
      tried: string[];
      missing: string;
      records: LlmCallRecord[];
      steps: number;
      actions: number;
      trace: TraceTurn[];
      state: AgentState;
    };

const TOOLS: ToolDef[] = [
  {
    type: 'function',
    function: {
      name: 'goto',
      description: 'Navigate the browser to a URL.',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'snapshot',
      description: 'Return a numbered list of visible elements with stable refs.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'click',
      description: 'Click the element with the given ref.',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' } },
        required: ['ref'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fill',
      description: 'Fill an input or textarea with the given ref and text.',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' }, text: { type: 'string' } },
        required: ['ref', 'text'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'select',
      description: 'Select an option in a select element with the given ref and value.',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' }, value: { type: 'string' } },
        required: ['ref', 'value'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'press',
      description: 'Press a keyboard key on the focused element (or the page if nothing is focused), e.g. Enter or Tab.',
      parameters: {
        type: 'object',
        properties: { key: { type: 'string' } },
        required: ['key'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'inspect',
      description:
        'Return details for the element with the given ref: truncated outerHTML, attributes, classes and computed display, visibility, color and text-decoration.',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' } },
        required: ['ref'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reset',
      description:
        'Start a fresh browser context (clean cookies and localStorage) at the start URL. Action numbering restarts at #1 and earlier actions can no longer be selected in conclude_reproduced. Use it at most once, only when state is polluted or an action failed, not to double-check correct behaviour.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read',
      description: 'Read the visible text content of the page.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'conclude_reproduced',
      description:
        "Finish when the reported bug has been reproduced. Pass steps with only the minimal recorded action numbers that lead to the buggy state. The assertion must locate the element by something that stays the same (a test id, label or unique role/name) and assert the thing that should change (its text or value). Its locator must resolve to exactly one element in the buggy state; a locator like page.getByText('Total: $0.00') can match several elements (e.g. Subtotal and Total) and will be rejected. Example: await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')",
      parameters: {
        type: 'object',
        properties: {
          steps: {
            type: 'array',
            items: { type: 'integer', minimum: 1 },
            description:
              'Ordered list of recorded action numbers to keep in the generated test (the Action # numbers from tool results). Include only the minimal steps that reach the buggy state; omit exploratory actions.',
          },
          expected: { type: 'string', description: 'The correct behaviour the report expects.' },
          actual: { type: 'string', description: 'The buggy behaviour that was observed.' },
          assertion: {
            type: 'string',
            description:
              "One awaited web-first Playwright assertion line: await expect(<locator>).<matcher>(...), where matcher is one of toHaveText, toContainText, toHaveValue, toBeVisible, toBeHidden, toHaveCount, toBeChecked, toBeEnabled, toBeDisabled, toHaveClass, toHaveAttribute, toHaveCSS, toBeFocused, toBeEmpty, or a not.<matcher> form, or await expect(page).toHaveURL(...). It must assert the EXPECTED behaviour so it fails while the bug exists. Example: await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
          },
        },
        required: ['steps', 'expected', 'actual', 'assertion'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'conclude_not_reproduced',
      description: 'Finish when the bug could not be reproduced or the report lacks information.',
      parameters: {
        type: 'object',
        properties: {
          tried: { type: 'array', items: { type: 'string' }, description: 'What you tried.' },
          missing: { type: 'string', description: 'What information or behaviour is missing.' },
        },
        required: ['tried', 'missing'],
        additionalProperties: false,
      },
    },
  },
];

function systemPrompt(url: string, maxSteps: number): string {
  return `You are ProvenBug. You reproduce a bug report in a real Chromium page and finish with one Playwright assertion that fails while the bug exists.

Target URL: ${url} (already open; the initial navigation is not an action)

## Goal
Follow the report and reach the buggy state. Then call conclude_reproduced with the minimal recorded action numbers and an assertion of the EXPECTED behaviour. If the page behaves correctly, stop early and call conclude_not_reproduced.

## What you see
- snapshot and read return the current URL, title, a diff of what changed, and numbered elements with stable refs and states (checked, selected, disabled, expanded, pressed, aria-current, focused, classes, href, value).
- Every action result includes its Action # and a fresh snapshot. Do not call snapshot immediately after an action, and never call snapshot twice in a row.
- The snapshot already shows classes, hrefs, states and changed text; do not use inspect/read to confirm what is already there. inspect(ref) is only for outerHTML, other attributes or computed styles.

## How to work
- One assistant message may contain several tool calls. They run in order and stop at the first error. Batch obvious sequences in ONE turn: adding three todos is fill, press Enter, fill, press Enter, fill, press Enter in a single message; filling a coupon and submitting is fill + click/press in one message.
- Follow the report faithfully. Only call reset() once if an action failed (or during repair); do not reset to try a variation or to double-check, because the harness replays your selected steps itself. Action numbering restarts after reset.
- goto only accepts http(s) URLs on the target origin.

## When to stop
- As soon as the snapshot diff shows the buggy state with minimal steps, call conclude_reproduced immediately. Do not inspect, read or snapshot again to confirm it, and never reset after you have already observed the bug.
- Before concluding, make sure the asserted locator exists in the buggy state after your selected steps. If an action hides or removes it (for example clearing the last todo hides the filter links), add setup such as leaving another item in the list so it stays visible. The harness replays your selected steps from a clean start itself, so you do not need to reset to verify them.
- If you follow the report and see correct behaviour, call conclude_not_reproduced on your next turn. Do not reset to double-check correct behaviour. At most two reasonable variations total, then conclude with what you tried and what information is missing.

## The assertion
Write ONE awaited web-first Playwright line asserting what SHOULD happen, so it fails while the bug exists. Locate the element by something stable (test id, label, unique role/name); the locator must resolve to exactly one element in the buggy state. Do not use getByText with literal expected text for text assertions, extractors such as textContent(), semicolons, fences or explanations.
Examples by case:
- Text: await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')
- Value: await expect(page.getByLabel('Quantity for Widget')).toHaveValue('10')
- State: await expect(page.getByRole('link', { name: 'Active' })).toHaveClass(/selected/)
- Checkbox: await expect(page.getByRole('listitem').filter({ hasText: 'todo2' }).getByRole('checkbox')).not.toBeChecked()
- Status text: await expect(page.getByRole('status')).toContainText('Invalid coupon code')
- Count: await expect(page.getByRole('listitem')).toHaveCount(0)
- URL: await expect(page).toHaveURL(/#\\/active$/)
Allowed matchers: toHaveText, toContainText, toHaveValue, toBeVisible, toBeHidden, toHaveCount, toBeChecked, toBeEnabled, toBeDisabled, toHaveClass, toHaveAttribute, toHaveCSS, toBeFocused, toBeEmpty, their not.<matcher> forms, and toHaveURL on page only.
You have at most ${maxSteps} turns; when three or fewer remain you must conclude.`;
}

function repairPrompt(repair: RepairInfo): string {
  return `Your previous reproduction attempt did not verify. Continue from the same browser session and conversation.
Previous assertion:
${repair.assertion}

Previous generated test:
${repair.spec}

Verification error:
${repair.error}

Repair the reproduction so the generated test replays from a clean start and fails only on the final assertion line, and make sure the assertion locator exists in the buggy state after the selected steps (keep an item visible if clearing would hide the element). If the page state is polluted or you need to rebuild, call reset() once; action numbering restarts. Then rebuild the minimal reproduction and call conclude_reproduced with only the minimal recorded action numbers and a valid awaited web-first assertion (or conclude_not_reproduced if it is not reproducible).`;
}

function userPrompt(report: string, repair?: RepairInfo): string {
  const base = `Bug report:\n${report}`;
  if (!repair) return base;
  return `${base}\n\n${repairPrompt(repair)}`;
}

function validateGotoUrl(target: string, startUrl: string): string {
  let start: URL;
  let resolved: URL;
  try {
    start = new URL(startUrl);
  } catch {
    throw new Error(`Invalid start URL "${startUrl}"`);
  }
  try {
    resolved = new URL(target, start);
  } catch {
    throw new Error(`Invalid URL "${target}"`);
  }
  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
    throw new Error(`goto only accepts http(s) URLs on the same origin as ${start.origin}; refused "${target}"`);
  }
  if (resolved.origin !== start.origin) {
    throw new Error(`goto only accepts URLs on the same origin as ${start.origin}; refused "${target}"`);
  }
  if (/^https?:\/\//i.test(target)) return target;
  return resolved.href;
}

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Tool arguments must be a JSON object');
  }
  return parsed as Record<string, unknown>;
}

function requireString(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Argument "${key}" must be a non-empty string`);
  }
  return value;
}

function normalizeTried(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
  }
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
}

function distinctAttempted(attempted: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of attempted) {
    const concise = entry.replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!concise || seen.has(concise)) continue;
    seen.add(concise);
    result.push(concise);
  }
  return result;
}

function formatActionObservation(actionLine: string, snapshot: string): string {
  const lines = snapshot.split('\n');
  const diffIndex = lines.findIndex((line) => line.startsWith('Diff: '));
  if (diffIndex < 0) return `${actionLine}\n\n${snapshot}`;
  const [diffLine] = lines.splice(diffIndex, 1);
  return `${actionLine}\n${diffLine}\n${lines.join('\n')}`;
}

function isSnapshotObservation(content: string): boolean {
  return /(^|\n)URL: /.test(content) && /\nDiff: /.test(content);
}

function compressOldSnapshots(messages: ChatMessage[]): void {
  const indexes: number[] = [];
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    if (message?.role === 'tool' && isSnapshotObservation(message.content)) indexes.push(index);
  }
  if (indexes.length <= 1) return;
  const latest = indexes[indexes.length - 1];
  for (const index of indexes) {
    if (index === latest) continue;
    const message = messages[index];
    if (!message || message.role !== 'tool') continue;
    const lines = message.content.split('\n');
    const diffLine = lines.find((line) => line.startsWith('Diff: '));
    if (!diffLine) continue;
    const first = lines[0] ?? '';
    const prefix = first.startsWith('Action #') || first.startsWith('Reset') ? `${first}\n` : '';
    message.content = `${prefix}${diffLine}`;
  }
}

function parseStepSelection(value: unknown, actionCount: number): number[] {
  if (!Array.isArray(value)) {
    throw new Error('Argument "steps" must be an array of recorded action numbers');
  }
  if (value.length === 0) return [];
  const selected: number[] = [];
  for (const entry of value) {
    if (typeof entry !== 'number' || !Number.isInteger(entry) || entry < 1) {
      throw new Error('Argument "steps" must contain positive integer action numbers');
    }
    if (entry > actionCount) {
      throw new Error(`Action #${entry} was not recorded; valid action numbers are 1..${actionCount}`);
    }
    if (selected.includes(entry)) {
      throw new Error(`Action #${entry} is listed more than once in steps`);
    }
    selected.push(entry);
  }
  return selected;
}

interface ProcessedCall {
  args: Record<string, unknown>;
  observation: string;
  description: string;
  actionNumber?: number;
  failed: boolean;
  final?: AgentResult;
}

function summarizeResult(content: string, max = 240): string {
  const compact = content.replace(/\s+/g, ' ').trim();
  if (compact.length <= max) return compact;
  return `${compact.slice(0, max - 1)}…`;
}


export async function runAgent(options: AgentOptions): Promise<AgentResult> {
  const { llm, browser, url, report, repair, onStep } = options;
  const maxSteps = options.maxSteps ?? 25;
  const phase = options.phase ?? (repair ? 'repair' : 'reproduce');
  const state: AgentState = options.state ?? {
    messages: [],
    records: [],
    steps: 0,
    actionNumber: 0,
    totalActions: 0,
    resets: 0,
    failedCalls: 0,
    attempted: [],
    trace: [],
  };
  const { messages, records, attempted } = state;
  if (!options.state) {
    messages.push({ role: 'system', content: systemPrompt(url, maxSteps) });
    messages.push({ role: 'user', content: userPrompt(report, repair) });
  } else if (repair) {
    messages.push({ role: 'user', content: repairPrompt(repair) });
  }

  const fallback = (missing: string): AgentResult => {
    const tried = distinctAttempted(attempted);
    return {
      reproduced: false,
      tried: tried.length > 0 ? tried : ['Explored the page without concluding'],
      missing,
      records,
      steps: state.steps,
      actions: state.totalActions,
      trace: state.trace,
      state,
    };
  };

  const processCall = async (call: ToolCall, record: LlmCallRecord): Promise<ProcessedCall> => {
    const tool = call.function.name;
    let args: Record<string, unknown>;
    try {
      args = parseArgs(call.function.arguments);
    } catch (error) {
      return {
        args: {},
        observation: `Error: ${error instanceof Error ? error.message : String(error)}`,
        description: `Call ${tool}`,
        failed: true,
      };
    }

    let description = `Call ${tool}`;
    let stepActionNumber: number | undefined;
    try {
      let observation: string;
      let final: AgentResult | undefined;
      switch (tool) {
        case 'goto': {
          const target = validateGotoUrl(requireString(args, 'url'), url);
          await browser.goto(target);
          state.actionNumber++;
          state.totalActions++;
          stepActionNumber = state.actionNumber;
          description = browser.lastAction?.()?.description ?? `Navigate to ${target}`;
          attempted.push(description);
          observation = formatActionObservation(
            `Action #${state.actionNumber}: Navigated to ${target}`,
            await browser.snapshot(),
          );
          break;
        }
        case 'snapshot':
          description = 'Inspect the page snapshot';
          observation = await browser.snapshot();
          break;
        case 'click': {
          const ref = requireString(args, 'ref');
          await browser.click(ref);
          state.actionNumber++;
          state.totalActions++;
          stepActionNumber = state.actionNumber;
          description = browser.lastAction?.()?.description ?? `Click ${ref}`;
          attempted.push(description);
          observation = formatActionObservation(
            `Action #${state.actionNumber}: Clicked ${ref}`,
            await browser.snapshot(),
          );
          break;
        }
        case 'fill': {
          const ref = requireString(args, 'ref');
          if (typeof args.text !== 'string') throw new Error('Argument "text" must be a string');
          const text = args.text;
          await browser.fill(ref, text);
          state.actionNumber++;
          state.totalActions++;
          stepActionNumber = state.actionNumber;
          description = browser.lastAction?.()?.description ?? `Fill ${ref} with "${text}"`;
          attempted.push(description);
          observation = formatActionObservation(
            `Action #${state.actionNumber}: Filled ${ref} with ${JSON.stringify(text)}`,
            await browser.snapshot(),
          );
          break;
        }
        case 'select': {
          const ref = requireString(args, 'ref');
          const value = requireString(args, 'value');
          await browser.select(ref, value);
          state.actionNumber++;
          state.totalActions++;
          stepActionNumber = state.actionNumber;
          description = browser.lastAction?.()?.description ?? `Select ${value} in ${ref}`;
          attempted.push(description);
          observation = formatActionObservation(
            `Action #${state.actionNumber}: Selected ${value} in ${ref}`,
            await browser.snapshot(),
          );
          break;
        }
        case 'press': {
          const key = requireString(args, 'key');
          await browser.press(key);
          state.actionNumber++;
          state.totalActions++;
          stepActionNumber = state.actionNumber;
          description = browser.lastAction?.()?.description ?? `Press ${key}`;
          attempted.push(description);
          observation = formatActionObservation(
            `Action #${state.actionNumber}: Pressed ${key}`,
            await browser.snapshot(),
          );
          break;
        }
        case 'inspect': {
          const ref = requireString(args, 'ref');
          description = `Inspect element ${ref}`;
          observation = await browser.inspect(ref);
          break;
        }
        case 'reset': {
          if (phase === 'reproduce' && state.failedCalls === 0) {
            throw new Error(
              'Do not reset: no action has failed. Continue in the current session; if the page behaves correctly, call conclude_not_reproduced now.',
            );
          }
          if (phase === 'reproduce' && state.resets >= 1) {
            throw new Error(
              'You already used reset once. Do not reset again; call conclude_not_reproduced with what you tried, or conclude_reproduced if you observed the bug.',
            );
          }
          await browser.reset();
          state.resets++;
          state.actionNumber = 0;
          description = 'Reset to a fresh browser context at the start URL';
          attempted.push(description);
          observation = formatActionObservation(
            `Reset: fresh browser context at ${url}. Action numbering restarted; earlier actions can no longer be selected. Try at most one alternative flow, then conclude.`,
            await browser.snapshot(),
          );
          break;
        }
        case 'read':
          description = 'Read the page text';
          observation = await browser.read();
          break;
        case 'conclude_reproduced': {
          description = 'Conclude: reproduced';
          const selectedSteps = parseStepSelection(args.steps, state.actionNumber);
          const expected = requireString(args, 'expected');
          const actual = requireString(args, 'actual');
          const validation = validateAssertion(requireString(args, 'assertion'));
          if (!validation.ok) {
            throw new Error(`Invalid assertion: ${validation.error}`);
          }
          observation = 'Conclusion recorded: reproduced';
          final = {
            reproduced: true,
            expected,
            actual,
            assertion: validation.assertion,
            selectedSteps,
            records,
            steps: state.steps,
            actions: state.totalActions,
            trace: state.trace,
            state,
          };
          break;
        }
        case 'conclude_not_reproduced': {
          description = 'Conclude: not reproduced';
          const tried = normalizeTried(args.tried);
          const missing = requireString(args, 'missing');
          const exhausted = state.steps >= maxSteps;
          const concise = distinctAttempted(attempted);
          observation = 'Conclusion recorded: not reproduced';
          final = {
            reproduced: false,
            tried: exhausted
              ? concise
              : tried.length > 0
                ? tried
                : concise,
            missing,
            records,
            steps: state.steps,
            actions: state.totalActions,
            trace: state.trace,
            state,
          };
          break;
        }
        default:
          throw new Error(`Unknown tool "${tool}"`);
      }
      return { args, observation, description, actionNumber: stepActionNumber, failed: false, final };
    } catch (error) {
      return {
        args,
        observation: `Error: ${error instanceof Error ? error.message : String(error)}`,
        description,
        actionNumber: stepActionNumber,
        failed: true,
      };
    }
  };

  const concludeToolNames = new Set(['conclude_reproduced', 'conclude_not_reproduced']);
  const concludeTools = TOOLS.filter((tool) => concludeToolNames.has(tool.function.name));

  const budgetNote = (remaining: number): string =>
    remaining > 0
      ? `Step budget: ${remaining} step${remaining === 1 ? '' : 's'} left. You must call conclude_reproduced or conclude_not_reproduced now.`
      : 'Step budget exhausted. You must call conclude_reproduced or conclude_not_reproduced now.';

  while (state.steps < maxSteps) {
    compressOldSnapshots(messages);
    const turn = state.steps + 1;
    const turnStarted = Date.now();
    const { message, record } = await llm.chat(messages, TOOLS);
    records.push(record);
    state.steps = turn;
    const toolCalls = message.tool_calls ?? [];
    messages.push({
      role: 'assistant',
      content: message.content ?? '',
      tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
    });

    const traceCalls: TraceCall[] = [];
    const finishTurn = (): void => {
      state.trace.push({
        turn,
        phase,
        model: record.model,
        ms: Date.now() - turnStarted,
        llmMs: record.latencyMs,
        tokens: {
          prompt: record.promptTokens,
          completion: record.completionTokens,
          total: record.totalTokens,
        },
        calls: traceCalls,
      });
    };

    if (toolCalls.length === 0) {
      finishTurn();
      return fallback('The model returned no tool calls.');
    }

    let failedCall: { name: string; index: number } | undefined;
    for (let index = 0; index < toolCalls.length; index++) {
      const call = toolCalls[index]!;
      if (failedCall) {
        const skipped = `Skipped: call ${index + 1} of ${toolCalls.length} was not executed because call ${failedCall.index + 1} (${failedCall.name}) failed.`;
        messages.push({ role: 'tool', tool_call_id: call.id, content: skipped });
        traceCalls.push({
          name: call.function.name,
          args: (() => {
            try {
              return parseArgs(call.function.arguments);
            } catch {
              return {};
            }
          })(),
          ok: false,
          result: skipped,
        });
        continue;
      }

      const processed = await processCall(call, record);
      let observation = processed.observation;
      if (processed.failed) {
        state.failedCalls++;
        failedCall = { name: call.function.name, index };
        const ran = index === 0 ? 'no earlier calls ran' : `${index} earlier call${index === 1 ? '' : 's'} ran`;
        observation = `${observation}\nCall ${index + 1} of ${toolCalls.length} failed; ${ran}.`;
      } else if (!processed.final) {
        if (processed.actionNumber !== undefined) {
          observation = `${observation}\nIf the diff above already shows the reported bug, call conclude_reproduced now with the minimal Action #s.`;
        }
        if (state.steps >= 8) {
          observation = `${observation}\nYou have used ${state.steps} turns. If the buggy behaviour is visible, conclude_reproduced now with the minimal Action #s; do not keep exploring.`;
        }
        const remaining = maxSteps - state.steps;
        if (remaining <= 3) observation = `${observation}\n\n${budgetNote(remaining)}`;
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: observation });
      traceCalls.push({
        name: call.function.name,
        args: processed.args,
        ok: !processed.failed,
        result: summarizeResult(observation),
      });
      if (onStep) {
        await onStep({
          step: state.steps,
          tool: call.function.name,
          args: processed.args,
          observation,
          actionNumber: processed.actionNumber,
          description: processed.description,
          model: record.model,
          ms: record.latencyMs,
          phase,
          repair: phase === 'repair',
        });
      }
      if (processed.final) {
        finishTurn();
        return processed.final;
      }
    }
    finishTurn();
  }

  let forcedMessage: AssistantMessage;
  let forcedRecord: LlmCallRecord;
  const forcedTurn = state.steps + 1;
  const forcedStarted = Date.now();
  try {
    compressOldSnapshots(messages);
    const forced = await llm.chat(messages, concludeTools, { toolChoice: 'required' });
    records.push(forced.record);
    forcedRecord = forced.record;
    forcedMessage = {
      role: 'assistant',
      content: forced.message.content ?? '',
      tool_calls: forced.message.tool_calls,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return fallback(`The agent used all ${maxSteps} steps without concluding (${reason}).`);
  }

  messages.push(forcedMessage);
  const forcedCalls = forcedMessage.tool_calls ?? [];
  const forcedTrace: TraceCall[] = [];
  let forcedFailed = false;
  for (let index = 0; index < forcedCalls.length; index++) {
    const call = forcedCalls[index]!;
    if (forcedFailed) {
      const skipped = `Skipped: call ${index + 1} of ${forcedCalls.length} was not executed because an earlier call failed.`;
      messages.push({ role: 'tool', tool_call_id: call.id, content: skipped });
      forcedTrace.push({
        name: call.function.name,
        args: (() => {
          try {
            return parseArgs(call.function.arguments);
          } catch {
            return {};
          }
        })(),
        ok: false,
        result: skipped,
      });
      continue;
    }
    if (!concludeToolNames.has(call.function.name)) {
      const message = 'Error: only conclude_reproduced or conclude_not_reproduced are allowed now.';
      messages.push({ role: 'tool', tool_call_id: call.id, content: message });
      forcedTrace.push({ name: call.function.name, args: {}, ok: false, result: message });
      forcedFailed = true;
      continue;
    }
    const processed = await processCall(call, forcedRecord);
    messages.push({ role: 'tool', tool_call_id: call.id, content: processed.observation });
    forcedTrace.push({
      name: call.function.name,
      args: processed.args,
      ok: !processed.failed,
      result: summarizeResult(processed.observation),
    });
    if (processed.failed) {
      state.failedCalls++;
      forcedFailed = true;
    }
    if (processed.final) {
      state.trace.push({
        turn: forcedTurn,
        phase,
        model: forcedRecord.model,
        ms: Date.now() - forcedStarted,
        llmMs: forcedRecord.latencyMs,
        tokens: {
          prompt: forcedRecord.promptTokens,
          completion: forcedRecord.completionTokens,
          total: forcedRecord.totalTokens,
        },
        calls: forcedTrace,
      });
      return processed.final;
    }
  }
  state.trace.push({
    turn: forcedTurn,
    phase,
    model: forcedRecord.model,
    ms: Date.now() - forcedStarted,
    llmMs: forcedRecord.latencyMs,
    tokens: {
      prompt: forcedRecord.promptTokens,
      completion: forcedRecord.completionTokens,
      total: forcedRecord.totalTokens,
    },
    calls: forcedTrace,
  });

  return fallback(`The agent used all ${maxSteps} steps without concluding.`);
}
