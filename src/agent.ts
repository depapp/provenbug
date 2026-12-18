import { validateAssertion } from './assertion.js';
import type { AssistantMessage, ChatMessage, Llm, LlmCallRecord, ToolCall, ToolDef } from './llm.js';

export interface AgentBrowser {
  goto(url: string): Promise<void>;
  snapshot(): Promise<string>;
  click(ref: string): Promise<void>;
  fill(ref: string, text: string): Promise<void>;
  select(ref: string, value: string): Promise<void>;
  press(key: string): Promise<void>;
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
      description: 'Press a keyboard key on the page, e.g. Enter or Tab.',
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
              "One awaited web-first Playwright assertion line: await expect(<locator>).<matcher>(...), where matcher is one of toHaveText, toContainText, toHaveValue, toBeVisible, toBeHidden, toHaveCount, toBeChecked, toBeEnabled, toBeDisabled, or await expect(page).toHaveURL(...). It must assert the EXPECTED behaviour so it fails while the bug exists. Example: await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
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
1. The harness has already opened the Target URL in the browser; the initial navigation is not an action. Inspect the page with snapshot or read. Refs from snapshot are stable for the same element across snapshots.
2. Use click, fill, select, press and read to reproduce the reported bug. Each action result starts with its recorded Action # number and returns a fresh snapshot. Only use goto when you need to reload or navigate within the same origin; goto accepts only http(s) URLs on the same origin as the Target URL.
3. Follow the report faithfully. If you see the correct behaviour and have tried at most two reasonable variations, call conclude_not_reproduced with what you tried and what information is missing. Do not keep exploring once you have confirmed the behaviour is correct.
4. If the bug occurs, call conclude_reproduced. Pass steps as the ordered list of recorded Action # numbers to keep: only the minimal actions that reach the buggy state, never exploratory actions such as changing a value and changing it back. expected describes the correct behaviour, actual describes what happened. assertion must be ONE awaited web-first Playwright line:
await expect(page.getByTestId('cart-total')).toContainText('$0.00')
Allowed matchers: toHaveText, toContainText, toHaveValue, toBeVisible, toBeHidden, toHaveCount, toBeChecked, toBeEnabled, toBeDisabled, and toHaveURL on page only (await expect(page).toHaveURL(...)). Locate the element by something that stays the same (a test id, label or unique role/name) and assert the thing that should change; the locator must resolve to exactly one element in the buggy state, so avoid loose locators like page.getByText('$0.00') that can match several elements. Do not use expect(await locator.textContent()) or unawaited expect(...). Do not include a semicolon, markdown fences, or explanation in assertion.
5. Only conclude reproduced after observing the buggy result. You have at most ${maxSteps} steps; when few steps remain you must conclude.`;
}

function repairPrompt(repair: RepairInfo): string {
  return `Your previous reproduction attempt did not verify. Continue from the same browser session and conversation.
Previous assertion:
${repair.assertion}

Previous generated test:
${repair.spec}

Verification error:
${repair.error}

Repair the reproduction so the generated test replays from a clean start and fails only on the final assertion line. You may use the existing recorded actions or explore the page again, then call conclude_reproduced with only the minimal recorded action numbers in steps and a valid awaited web-first assertion (or conclude_not_reproduced if it is not actually reproducible).`;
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

  const fallback = (missing: string): AgentResult => ({
    reproduced: false,
    tried: attempted.length > 0 ? [...attempted] : ['Explored the page without concluding'],
    missing,
    records,
    steps: state.steps,
    state,
  });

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
          attempted.push(`goto ${target}`);
          description = browser.lastAction?.()?.description ?? `Navigate to ${target}`;
          observation = `Action #${state.actionNumber}: Navigated to ${target}\n\n${await browser.snapshot()}`;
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
          attempted.push(`click ${ref}`);
          description = browser.lastAction?.()?.description ?? `Click ${ref}`;
          observation = `Action #${state.actionNumber}: Clicked ${ref}\n\n${await browser.snapshot()}`;
          break;
        }
        case 'fill': {
          const ref = requireString(args, 'ref');
          if (typeof args.text !== 'string') throw new Error('Argument "text" must be a string');
          const text = args.text;
          await browser.fill(ref, text);
          state.actionNumber++;
          stepActionNumber = state.actionNumber;
          attempted.push(`fill ${ref} with ${JSON.stringify(text)}`);
          description = browser.lastAction?.()?.description ?? `Fill ${ref} with "${text}"`;
          observation = `Action #${state.actionNumber}: Filled ${ref} with ${JSON.stringify(text)}\n\n${await browser.snapshot()}`;
          break;
        }
        case 'select': {
          const ref = requireString(args, 'ref');
          const value = requireString(args, 'value');
          await browser.select(ref, value);
          state.actionNumber++;
          stepActionNumber = state.actionNumber;
          attempted.push(`select ${value} in ${ref}`);
          description = browser.lastAction?.()?.description ?? `Select ${value} in ${ref}`;
          observation = `Action #${state.actionNumber}: Selected ${value} in ${ref}\n\n${await browser.snapshot()}`;
          break;
        }
        case 'press': {
          const key = requireString(args, 'key');
          await browser.press(key);
          state.actionNumber++;
          stepActionNumber = state.actionNumber;
          attempted.push(`press ${key}`);
          description = browser.lastAction?.()?.description ?? `Press ${key}`;
          observation = `Action #${state.actionNumber}: Pressed ${key}\n\n${await browser.snapshot()}`;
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
          observation = 'Conclusion recorded: not reproduced';
          final = {
            reproduced: false,
            tried: tried.length > 0 ? tried : [...attempted],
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
