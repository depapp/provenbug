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

export interface AgentState {
  messages: ChatMessage[];
  records: LlmCallRecord[];
  steps: number;
  actionNumber: number;
  attempted: string[];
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
      state: AgentState;
    }
  | {
      reproduced: false;
      tried: string[];
      missing: string;
      records: LlmCallRecord[];
      steps: number;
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
        'Start a fresh browser context (clean cookies and localStorage) at the start URL. Action numbering restarts at #1 and earlier actions can no longer be selected in conclude_reproduced. Use reset before a second attempt instead of piling state up.',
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
  return `You are ProvenBug, a browser agent that reproduces bug reports by driving a real Chromium page and producing a Playwright test that fails while the bug exists.

Target URL: ${url}

Workflow:
1. The harness has already opened the Target URL in the browser; the initial navigation is not an action. Inspect the page with snapshot or read. Every snapshot starts with the current URL (including hash) and title, then a short diff summary, then numbered elements with stable refs. Element lines show states (checked, selected, disabled, expanded, pressed, aria-current, focused), short meaningful classes and link hrefs. Changed text is marked "(text changed)". Use inspect(ref) only when the snapshot does not show what you need (outerHTML, attributes or computed styles).
2. Use click, fill, select, press and read to reproduce the reported bug. Each action result starts with its recorded Action # number, a diff summary and a fresh snapshot; do not call snapshot again immediately after an action. Only use goto when you need to reload or navigate within the same origin; goto accepts only http(s) URLs on the same origin as the Target URL. press targets the focused element when there is one.
3. Follow the report faithfully and check the observable state (URL, selected states, classes, text, visibility). If an action hides or removes the element you need to observe, arrange the setup so that element stays visible in the buggy state (for example leave another item in the list). If you have already observed the bug with minimal recorded steps, conclude immediately instead of resetting. If your first attempt fails or the page state gets polluted, call reset() to get a fresh browser context at the Target URL before a second attempt instead of piling state up. Action numbering restarts after reset and earlier actions can no longer be selected. If you see the correct behaviour and have tried at most two reasonable variations, call conclude_not_reproduced with the distinct things you tried and what information is missing. Do not keep exploring once you have confirmed the behaviour is correct.
4. If the bug occurs, call conclude_reproduced. Pass steps as the ordered list of recorded Action # numbers to keep: only the minimal actions that reach the buggy state, never exploratory actions such as changing a value and changing it back. expected describes the correct behaviour, actual describes what happened. assertion must be ONE awaited web-first Playwright line:
await expect(page.getByTestId('cart-total')).toContainText('$0.00')
Allowed matchers: toHaveText, toContainText, toHaveValue, toBeVisible, toBeHidden, toHaveCount, toBeChecked, toBeEnabled, toBeDisabled, toHaveClass, toHaveAttribute, toHaveCSS, toBeFocused, toBeEmpty, their not.<matcher> forms, and toHaveURL on page only (await expect(page).toHaveURL(...)). Locate the element by something that stays the same (a test id, label or unique role/name) and assert the thing that should change; the locator must resolve to exactly one element in the buggy state, so avoid loose locators like page.getByText('$0.00') that can match several elements. Do not use expect(await locator.textContent()) or unawaited expect(...). Do not include a semicolon, markdown fences, or explanation in assertion.
5. Only conclude reproduced after observing the buggy result. Before concluding, check that the selected steps alone from a clean start leave the asserted locator present and visible in the buggy state; include any setup needed for that. You have at most ${maxSteps} steps; when few steps remain you must conclude.`;
}

function repairPrompt(repair: RepairInfo): string {
  return `Your previous reproduction attempt did not verify. Continue from the same browser session and conversation.
Previous assertion:
${repair.assertion}

Previous generated test:
${repair.spec}

Verification error:
${repair.error}

Repair the reproduction so the generated test replays from a clean start and fails only on the final assertion line. If the page state is polluted or you need to rebuild the reproduction, call reset() first to get a fresh browser context at the Target URL; action numbering restarts after reset and earlier actions can no longer be selected. Then rebuild the minimal reproduction and call conclude_reproduced with only the minimal recorded action numbers in steps and a valid awaited web-first assertion (or conclude_not_reproduced if it is not actually reproducible).`;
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
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('Argument "steps" must be a non-empty array of recorded action numbers');
  }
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
  final?: AgentResult;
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
    attempted: [],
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
          await browser.reset();
          state.actionNumber = 0;
          description = 'Reset to a fresh browser context at the start URL';
          attempted.push(description);
          observation = formatActionObservation(
            `Reset: fresh browser context at ${url}. Action numbering restarted; earlier actions can no longer be selected.`,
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
            state,
          };
          break;
        }
        default:
          throw new Error(`Unknown tool "${tool}"`);
      }
      return { args, observation, description, actionNumber: stepActionNumber, final };
    } catch (error) {
      return {
        args,
        observation: `Error: ${error instanceof Error ? error.message : String(error)}`,
        description,
        actionNumber: stepActionNumber,
      };
    }
  };

  const concludeToolNames = new Set(['conclude_reproduced', 'conclude_not_reproduced']);
  const concludeTools = TOOLS.filter((tool) => concludeToolNames.has(tool.function.name));

  while (state.steps < maxSteps) {
    compressOldSnapshots(messages);
    const { message, record } = await llm.chat(messages, TOOLS);
    records.push(record);
    const toolCalls = message.tool_calls ?? [];
    messages.push({
      role: 'assistant',
      content: message.content ?? '',
      tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
    });

    if (toolCalls.length === 0) {
      return fallback('The model returned no tool calls.');
    }

    for (const call of toolCalls) {
      if (state.steps >= maxSteps) {
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: 'Error: step budget exhausted; this action was not executed. You must conclude now.',
        });
        continue;
      }
      state.steps++;
      const processed = await processCall(call, record);
      let observation = processed.observation;
      if (!processed.final) {
        const remaining = maxSteps - state.steps;
        if (remaining <= 3) {
          const budget =
            remaining > 0
              ? `Step budget: ${remaining} step${remaining === 1 ? '' : 's'} left. You must call conclude_reproduced or conclude_not_reproduced now.`
              : 'Step budget exhausted. You must call conclude_reproduced or conclude_not_reproduced now.';
          observation = `${observation}\n\n${budget}`;
        }
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: observation });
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
      if (processed.final) return processed.final;
    }
  }

  let forcedMessage: AssistantMessage;
  let forcedRecord: LlmCallRecord;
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
  for (const call of forcedCalls) {
    if (!concludeToolNames.has(call.function.name)) {
      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: 'Error: only conclude_reproduced or conclude_not_reproduced are allowed now.',
      });
      continue;
    }
    const processed = await processCall(call, forcedRecord);
    messages.push({ role: 'tool', tool_call_id: call.id, content: processed.observation });
    if (processed.final) return processed.final;
  }

  return fallback(`The agent used all ${maxSteps} steps without concluding.`);
}
