import { describe, expect, it } from 'vitest';
import { runAgent, type AgentBrowser } from '../src/agent.js';
import type { ChatMessage, ChatOptions, ChatResult, Llm, ToolCall, ToolDef } from '../src/llm.js';

function toolCall(name: string, args: Record<string, unknown>, id = `call-${name}`): ToolCall {
  return {
    id,
    type: 'function',
    function: { name, arguments: JSON.stringify(args) },
  };
}

function response(calls: ToolCall[], content = ''): ChatResult {
  return {
    message: { role: 'assistant', content, tool_calls: calls },
    record: {
      model: 'fake-model',
      promptTokens: 10,
      completionTokens: 5,
      totalTokens: 15,
      cost: 0.001,
      latencyMs: 2,
    },
  };
}

class FakeLlm implements Llm {
  readonly seen: ChatMessage[][] = [];
  readonly toolDefs: ToolDef[][] = [];
  readonly optionsSeen: Array<ChatOptions | undefined> = [];
  private index = 0;

  constructor(private readonly responses: ChatResult[]) {}

  async chat(messages: ChatMessage[], tools: ToolDef[], options?: ChatOptions): Promise<ChatResult> {
    this.seen.push([...messages]);
    this.toolDefs.push(tools);
    this.optionsSeen.push(options);
    const next = this.responses[this.index++];
    if (!next) throw new Error('FakeLlm ran out of responses');
    return next;
  }
}

function fakeBrowser(calls: string[]): AgentBrowser {
  return {
    async goto(url) {
      calls.push(`goto ${url}`);
    },
    async snapshot() {
      calls.push('snapshot');
      return 'URL: http://127.0.0.1:4173/\nTitle: Test\nDiff: no visible changes\n[e1] button "Add Widget to cart"';
    },
    async click(ref) {
      calls.push(`click ${ref}`);
    },
    async fill(ref, text) {
      calls.push(`fill ${ref} ${text}`);
    },
    async select(ref, value) {
      calls.push(`select ${ref} ${value}`);
    },
    async press(key) {
      calls.push(`press ${key}`);
    },
    async inspect(ref) {
      calls.push(`inspect ${ref}`);
      return 'Element [e1] <button>\nAttributes: class="primary"\nClasses: primary\nComputed styles: display=inline-block; visibility=visible; color=rgb(0, 0, 0); text-decoration=none\nouterHTML:\n<button class="primary">Add Widget to cart</button>';
    },
    async reset() {
      calls.push('reset');
    },
    async read() {
      calls.push('read');
      return 'Total: $5.00';
    },
  };
}

describe('runAgent', () => {
  it('drives browser tools, shows action numbers, and returns a reproduced conclusion', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('snapshot', {})]),
      response([toolCall('click', { ref: 'e1' })]),
      response([
        toolCall('conclude_reproduced', {
          steps: [1],
          expected: 'Cart total is $0.00',
          actual: 'Cart total stays $5.00',
          assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
        }),
      ]),
    ]);
    const stepEvents: Array<{ step: number; tool: string; observation: string }> = [];

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Removing the item leaves the total unchanged',
      onStep: (event) => {
        stepEvents.push({ step: event.step, tool: event.tool, observation: event.observation });
      },
    });

    expect(result.reproduced).toBe(true);
    if (!result.reproduced) throw new Error('expected reproduced');
    expect(result.expected).toBe('Cart total is $0.00');
    expect(result.assertion).toContain("getByTestId('cart-total')");
    expect(result.selectedSteps).toEqual([1]);
    expect(result.steps).toBe(3);
    expect(result.records).toHaveLength(3);
    expect(calls).toEqual(['snapshot', 'click e1', 'snapshot']);
    expect(stepEvents.map((event) => `${event.step}:${event.tool}`)).toEqual([
      '1:snapshot',
      '2:click',
      '3:conclude_reproduced',
    ]);
    expect(stepEvents[1]?.observation).toContain('Action #1: Clicked e1');
    expect(llm.toolDefs[0]?.map((tool) => tool.function.name)).toContain('conclude_not_reproduced');
    expect(llm.toolDefs[0]?.find((tool) => tool.function.name === 'conclude_reproduced')?.function.description).toContain(
      'minimal recorded action numbers',
    );
    expect(llm.toolDefs[0]?.find((tool) => tool.function.name === 'conclude_reproduced')?.function.description).toContain(
      'resolve to exactly one element',
    );
    const systemMessage = llm.seen[0]?.[0];
    expect(systemMessage?.role).toBe('system');
    expect(systemMessage?.content).toContain('resolve to exactly one element');
    expect(systemMessage?.content).toContain("page.getByTestId('cart-total')");
  });

  it('emits human step descriptions with the model and latency that produced them', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('goto', { url: 'http://127.0.0.1:4173' })]),
      response([toolCall('click', { ref: 'e1' })]),
      response([toolCall('snapshot', {})]),
      response([
        toolCall('conclude_reproduced', {
          steps: [1, 2],
          expected: 'Total is $0.00',
          actual: 'Total is $5.00',
          assertion: "await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')",
        }),
      ]),
    ]);
    const events: Array<Record<string, unknown>> = [];
    const browser = fakeBrowser(calls);
    const seenActions: Array<{ actionNumber: number; description: string }> = [];
    const recordingBrowser = {
      ...browser,
      lastAction: () =>
        seenActions.length > 0 ? { actionNumber: seenActions.length, description: seenActions[seenActions.length - 1]!.description } : undefined,
      async goto(url: string) {
        seenActions.push({ actionNumber: 1, description: `Navigate to ${url}` });
        return browser.goto(url);
      },
      async click(ref: string) {
        seenActions.push({ actionNumber: 2, description: 'Click "Add Widget to cart"' });
        return browser.click(ref);
      },
    };

    const result = await runAgent({
      llm,
      browser: recordingBrowser,
      url: 'http://127.0.0.1:4173',
      report: 'Removing the item leaves the total unchanged',
      onStep: (event) => {
        events.push({ ...event });
      },
    });

    expect(result.reproduced).toBe(true);
    expect(events.map((event) => `${event.step}:${event.tool}:${event.actionNumber ?? '-'}`)).toEqual([
      '1:goto:1',
      '2:click:2',
      '3:snapshot:-',
      '4:conclude_reproduced:-',
    ]);
    expect(events[0]?.description).toBe('Navigate to http://127.0.0.1:4173');
    expect(events[1]?.description).toBe('Click "Add Widget to cart"');
    expect(events[2]?.description).toBe('Inspect the page snapshot');
    expect(events[3]?.description).toBe('Conclude: reproduced');
    for (const event of events) {
      expect(event.model).toBe('fake-model');
      expect(typeof event.ms).toBe('number');
    }
  });

  it('rejects an unawaited or value-extracting assertion and feeds the reason back', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e1' })]),
      response([
        toolCall('conclude_reproduced', {
          steps: [1],
          expected: 'Total is $50.00',
          actual: 'Total is $5.00',
          assertion: "expect(page.getByText('Discount: $0.50')).toBeVisible()",
        }),
      ]),
      response([
        toolCall('conclude_reproduced', {
          steps: [1],
          expected: 'Total is $50.00',
          actual: 'Total is $5.00',
          assertion: "await expect(await page.getByTestId('cart-total').textContent()).toContain('$50.00')",
        }),
      ]),
      response([
        toolCall('conclude_reproduced', {
          steps: [1],
          expected: 'Total is $50.00',
          actual: 'Total is $5.00',
          assertion: "await expect(page.getByTestId('cart-total')).toContainText('$50.00')",
        }),
      ]),
    ]);

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Quantity 10 shows $5.00',
    });

    expect(result.reproduced).toBe(true);
    const secondRequest = llm.seen[2]!;
    const firstError = secondRequest[secondRequest.length - 1];
    expect(firstError?.role).toBe('tool');
    expect(firstError?.content).toContain('awaited');
    const thirdRequest = llm.seen[3]!;
    const secondError = thirdRequest[thirdRequest.length - 1];
    expect(secondError?.content).toContain('web-first');
  });


  it('allows an empty steps list when the bug is visible right after page load', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([
        toolCall('conclude_reproduced', {
          steps: [],
          expected: 'Total is $0.00',
          actual: 'Total is $5.00',
          assertion: "await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')",
        }),
      ]),
    ]);

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'The total is wrong as soon as the page loads',
    });

    expect(result.reproduced).toBe(true);
    if (!result.reproduced) throw new Error('expected reproduced');
    expect(result.selectedSteps).toEqual([]);
  });

  it('rejects action numbers that were not recorded', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e1' })]),
      response([
        toolCall('conclude_reproduced', {
          steps: [2],
          expected: 'Total is $0.00',
          actual: 'Total is $5.00',
          assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
        }),
      ]),
      response([
        toolCall('conclude_reproduced', {
          steps: [1],
          expected: 'Total is $0.00',
          actual: 'Total is $5.00',
          assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
        }),
      ]),
    ]);

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Removing the item leaves the total unchanged',
    });

    expect(result.reproduced).toBe(true);
    const secondRequest = llm.seen[2]!;
    const feedback = secondRequest[secondRequest.length - 1];
    expect(feedback?.content).toContain('Action #2 was not recorded');
  });

  it('returns a not-reproduced conclusion with tried and missing details', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([
        toolCall('conclude_not_reproduced', {
          tried: ['Added Gadget and applied NOTREAL'],
          missing: 'No evidence that an invalid coupon applies a discount',
        }),
      ]),
    ]);

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Invalid coupon applies discount',
    });

    expect(result.reproduced).toBe(false);
    if (result.reproduced) throw new Error('expected not reproduced');
    expect(result.tried).toEqual(['Added Gadget and applied NOTREAL']);
    expect(result.missing).toContain('invalid coupon');
    expect(result.steps).toBe(1);
  });

  it('warns the model when three or fewer steps remain', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e1' })]),
      response([
        toolCall('conclude_not_reproduced', {
          tried: ['Clicked'],
          missing: 'Nothing happened',
        }),
      ]),
    ]);
    const observations: string[] = [];

    await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Never concludes',
      maxSteps: 4,
      onStep: (event) => {
        observations.push(event.observation);
      },
    });

    expect(observations[0]).toContain('Step budget: 3 steps left');
    expect(observations[0]).toContain('must call conclude_reproduced or conclude_not_reproduced now');
  });

  it('forces a final conclusion call restricted to conclude tools at the step limit', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e1' }, 'a')]),
      response([toolCall('click', { ref: 'e2' }, 'b')]),
      response([
        toolCall('conclude_not_reproduced', {
          tried: ['Clicked twice'],
          missing: 'The reported bug did not occur',
        }),
      ]),
    ]);

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Never concludes',
      maxSteps: 2,
    });

    expect(result.reproduced).toBe(false);
    expect(llm.toolDefs[2]?.map((tool) => tool.function.name).sort()).toEqual([
      'conclude_not_reproduced',
      'conclude_reproduced',
    ]);
    expect(llm.optionsSeen[2]?.toolChoice).toBe('required');
  });

  it('returns not_reproduced with what was tried when the step budget runs out', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e1' }, 'a')]),
      response([toolCall('click', { ref: 'e2' }, 'b')]),
    ]);

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Never concludes',
      maxSteps: 2,
    });

    expect(result.reproduced).toBe(false);
    if (result.reproduced) throw new Error('expected not reproduced');
    expect(result.tried).toEqual(['Click e1', 'Click e2']);
    expect(result.missing).toContain('2 steps');
    expect(result.steps).toBe(2);
  });
  it('rejects goto URLs that are not http(s) on the start origin without recording an action', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('goto', { url: 'view-source:http://127.0.0.1:4173' }, 'a')]),
      response([toolCall('goto', { url: 'http://127.0.0.1:4174/' }, 'b')]),
      response([toolCall('click', { ref: 'e1' }, 'c')]),
      response([
        toolCall(
          'conclude_reproduced',
          {
            steps: [1],
            expected: 'Total is $0.00',
            actual: 'Total is $5.00',
            assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
          },
          'd',
        ),
      ]),
    ]);
    const events: Array<{ actionNumber?: number; observation: string }> = [];

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Removing the item leaves the total unchanged',
      onStep: (event) => {
        events.push({ actionNumber: event.actionNumber, observation: event.observation });
      },
    });

    expect(result.reproduced).toBe(true);
    expect(calls).toEqual(['click e1', 'snapshot']);
    expect(events[0]?.actionNumber).toBeUndefined();
    expect(events[0]?.observation).toContain('http(s)');
    expect(events[1]?.actionNumber).toBeUndefined();
    expect(events[1]?.observation).toContain('same origin');
    expect(events[2]?.actionNumber).toBe(1);
    expect(events[2]?.observation).toContain('Action #1: Clicked e1');
  });

  it('continues the same conversation and action numbering during repair', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e1' }, 'a')]),
      response([
        toolCall(
          'conclude_reproduced',
          {
            steps: [1],
            expected: 'Total is $0.00',
            actual: 'Total is $5.00',
            assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
          },
          'b',
        ),
      ]),
      response([toolCall('click', { ref: 'e2' }, 'c')]),
      response([
        toolCall(
          'conclude_reproduced',
          {
            steps: [1, 2],
            expected: 'Total is $0.00',
            actual: 'Total is $5.00',
            assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
          },
          'd',
        ),
      ]),
    ]);
    const browser = fakeBrowser(calls);

    const first = await runAgent({
      llm,
      browser,
      url: 'http://127.0.0.1:4173',
      report: 'Removing the item leaves the total unchanged',
    });
    expect(first.reproduced).toBe(true);

    const repairEvents: Array<{ step: number; actionNumber?: number; phase?: string; repair?: boolean }> = [];
    const second = await runAgent({
      llm,
      browser,
      url: 'http://127.0.0.1:4173',
      report: 'Removing the item leaves the total unchanged',
      state: first.state,
      phase: 'repair',
      repair: {
        assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
        spec: "test('x', async () => {})",
        error: 'Verification failed: broken selector',
      },
      onStep: (event) => {
        repairEvents.push({
          step: event.step,
          actionNumber: event.actionNumber,
          phase: event.phase,
          repair: event.repair,
        });
      },
    });

    expect(second.reproduced).toBe(true);
    if (!second.reproduced) throw new Error('expected reproduced');
    expect(second.selectedSteps).toEqual([1, 2]);
    expect(second.steps).toBe(4);
    expect(second.records).toHaveLength(4);
    expect(repairEvents).toEqual([
      { step: 3, actionNumber: 2, phase: 'repair', repair: true },
      { step: 4, actionNumber: undefined, phase: 'repair', repair: true },
    ]);
    const repairRequest = llm.seen[2]!;
    expect(repairRequest[0]?.role).toBe('system');
    expect(repairRequest.some((message) => message.role === 'tool' && message.content.includes('Conclusion recorded'))).toBe(true);
    expect(repairRequest[repairRequest.length - 1]?.content).toContain('Verification failed: broken selector');
  });


  it('allows empty strings for fill text and select value', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([
        toolCall('fill', { ref: 'e1', text: '' }, 'a'),
        toolCall('select', { ref: 'e2', value: '' }, 'b'),
      ]),
      response([
        toolCall(
          'conclude_reproduced',
          {
            steps: [1, 2],
            expected: 'The fields are cleared',
            actual: 'The fields keep their old values',
            assertion: "await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')",
          },
          'c',
        ),
      ]),
    ]);

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Clearing the fields does not work',
    });

    expect(result.reproduced).toBe(true);
    if (!result.reproduced) throw new Error('expected reproduced');
    expect(result.selectedSteps).toEqual([1, 2]);
    expect(calls).toEqual(['fill e1 ', 'snapshot', 'select e2 ', 'snapshot']);
  });

  it('inspects an element without recording an action', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('inspect', { ref: 'e1' })]),
      response([
        toolCall('conclude_not_reproduced', {
          tried: ['Inspected the button'],
          missing: 'Nothing happened',
        }),
      ]),
    ]);
    const events: Array<{ tool: string; actionNumber?: number; observation: string }> = [];

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Button looks wrong',
      onStep: (event) => {
        events.push({ tool: event.tool, actionNumber: event.actionNumber, observation: event.observation });
      },
    });

    expect(result.reproduced).toBe(false);
    expect(calls).toEqual(['inspect e1']);
    expect(events[0]?.tool).toBe('inspect');
    expect(events[0]?.actionNumber).toBeUndefined();
    expect(events[0]?.observation).toContain('outerHTML');
    expect(events[0]?.observation).toContain('display=inline-block');
  });

  it('restarts action numbering after reset and rejects earlier action numbers', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e1' }, 'a'), toolCall('click', { ref: 'e-missing' }, 'b')]),
      response([toolCall('reset', {}, 'c')]),
      response([toolCall('click', { ref: 'e2' }, 'd')]),
      response([
        toolCall(
          'conclude_reproduced',
          {
            steps: [2],
            expected: 'Total is $0.00',
            actual: 'Total is $5.00',
            assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
          },
          'e',
        ),
      ]),
      response([
        toolCall(
          'conclude_reproduced',
          {
            steps: [1],
            expected: 'Total is $0.00',
            actual: 'Total is $5.00',
            assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
          },
          'f',
        ),
      ]),
    ]);
    const browser = fakeBrowser(calls);
    const failingBrowser: AgentBrowser = {
      ...browser,
      async click(ref: string) {
        if (ref === 'e-missing') throw new Error('Unknown ref "e-missing"');
        return browser.click(ref);
      },
    };
    const events: Array<{ actionNumber?: number; observation: string }> = [];

    const result = await runAgent({
      llm,
      browser: failingBrowser,
      url: 'http://127.0.0.1:4173',
      report: 'Removing the item leaves the total unchanged',
      onStep: (event) => {
        events.push({ actionNumber: event.actionNumber, observation: event.observation });
      },
    });

    expect(result.reproduced).toBe(true);
    if (!result.reproduced) throw new Error('expected reproduced');
    expect(result.selectedSteps).toEqual([1]);
    expect(calls).toEqual(['click e1', 'snapshot', 'reset', 'snapshot', 'click e2', 'snapshot']);
    expect(events.map((event) => event.actionNumber)).toEqual([1, undefined, undefined, 1, undefined, undefined]);
    expect(events[2]?.observation).toContain('Action numbering restarted');
    expect(events[4]?.observation).toContain('valid action numbers are 1..1');
  });

  it('refuses reset when no action has failed in reproduce', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e1' }, 'a')]),
      response([toolCall('reset', {}, 'b')]),
      response([
        toolCall('conclude_not_reproduced', {
          tried: ['Clicked once'],
          missing: 'Page behaved correctly',
        }, 'c'),
      ]),
    ]);
    const events: Array<{ observation: string }> = [];

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'No reset without failure',
      onStep: (event) => {
        events.push({ observation: event.observation });
      },
    });

    expect(result.reproduced).toBe(false);
    expect(calls.filter((entry) => entry === 'reset')).toHaveLength(0);
    expect(events[1]?.observation).toContain('Do not reset: no action has failed');
  });

  it('keeps only the latest snapshot in full and compresses older tool results to their diff summary', async () => {
    const calls: string[] = [];
    let snapshots = 0;
    const browser: AgentBrowser = {
      ...fakeBrowser(calls),
      async snapshot() {
        snapshots++;
        return `URL: http://127.0.0.1:4173/#/step-${snapshots}\nTitle: Test\nDiff: snapshot ${snapshots}\n[e1] button "Add Widget to cart"`;
      },
    };
    const llm = new FakeLlm([
      response([toolCall('snapshot', {}, 'a')]),
      response([toolCall('click', { ref: 'e1' }, 'b')]),
      response([
        toolCall(
          'conclude_reproduced',
          {
            steps: [1],
            expected: 'Total is $0.00',
            actual: 'Total is $5.00',
            assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
          },
          'c',
        ),
      ]),
    ]);

    const result = await runAgent({
      llm,
      browser,
      url: 'http://127.0.0.1:4173',
      report: 'Removing the item leaves the total unchanged',
    });
    expect(result.reproduced).toBe(true);

    const request = llm.seen[2]!;
    const toolMessages = request.filter((message) => message.role === 'tool');
    expect(toolMessages).toHaveLength(2);
    expect(toolMessages[0]?.content).toBe('Diff: snapshot 1');
    expect(toolMessages[0]?.content).not.toContain('URL:');
    expect(toolMessages[0]?.content).not.toContain('[e1]');
    expect(toolMessages[1]?.content).toContain('Action #1: Clicked e1');
    expect(toolMessages[1]?.content).toContain('URL: http://127.0.0.1:4173/#/step-2');
    expect(toolMessages[1]?.content).toContain('[e1] button "Add Widget to cart"');
  });

  it('lists distinct attempted actions instead of an essay when the step budget runs out', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e1' }, 'a')]),
      response([toolCall('click', { ref: 'e1' }, 'b')]),
      response([
        toolCall('conclude_not_reproduced', {
          tried: ['A very long essay describing every detail of the failed investigation'],
          missing: 'Still not sure',
        }),
      ]),
    ]);

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Never concludes',
      maxSteps: 2,
    });

    expect(result.reproduced).toBe(false);
    if (result.reproduced) throw new Error('expected not reproduced');
    expect(result.tried).toEqual(['Click e1']);
  });

  it('executes multiple tool calls from one assistant turn in order and records a per-turn trace', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([
        toolCall('fill', { ref: 'e1', text: 'Task one' }, 'a'),
        toolCall('press', { key: 'Enter' }, 'b'),
        toolCall('click', { ref: 'e2' }, 'c'),
      ]),
      response([
        toolCall(
          'conclude_reproduced',
          {
            steps: [1, 2, 3],
            expected: 'Total is $0.00',
            actual: 'Total is $5.00',
            assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
          },
          'd',
        ),
      ]),
    ]);
    const events: Array<{ step: number; tool: string; actionNumber?: number }> = [];

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Batch obvious actions',
      onStep: (event) => {
        events.push({ step: event.step, tool: event.tool, actionNumber: event.actionNumber });
      },
    });

    expect(result.reproduced).toBe(true);
    expect(result.steps).toBe(2);
    expect(result.actions).toBe(3);
    expect(result.records).toHaveLength(2);
    expect(calls).toEqual(['fill e1 Task one', 'snapshot', 'press Enter', 'snapshot', 'click e2', 'snapshot']);
    expect(events).toEqual([
      { step: 1, tool: 'fill', actionNumber: 1 },
      { step: 1, tool: 'press', actionNumber: 2 },
      { step: 1, tool: 'click', actionNumber: 3 },
      { step: 2, tool: 'conclude_reproduced', actionNumber: undefined },
    ]);
    expect(result.trace).toHaveLength(2);
    expect(result.trace[0]).toMatchObject({
      turn: 1,
      phase: 'reproduce',
      model: 'fake-model',
      llmMs: 2,
      tokens: { prompt: 10, completion: 5, total: 15 },
    });
    expect(typeof result.trace[0]?.ms).toBe('number');
    expect(result.trace[0]?.calls.map((call) => call.name)).toEqual(['fill', 'press', 'click']);
    expect(result.trace[0]?.calls[0]?.args).toEqual({ ref: 'e1', text: 'Task one' });
    expect(result.trace[0]?.calls[0]?.ok).toBe(true);
    expect(result.trace[0]?.calls[0]?.result).toContain('Action #1');
    expect(result.trace[1]?.calls[0]?.name).toBe('conclude_reproduced');
    expect(result.trace[1]?.calls[0]?.result).toContain('Conclusion recorded');
  });

  it('stops at the first failing call in a turn and reports which calls ran', async () => {
    const calls: string[] = [];
    const base = fakeBrowser(calls);
    const browser: AgentBrowser = {
      ...base,
      async click(ref: string) {
        if (ref === 'e-missing') throw new Error('Unknown ref "e-missing"');
        return base.click(ref);
      },
    };
    const llm = new FakeLlm([
      response([
        toolCall('click', { ref: 'e1' }, 'a'),
        toolCall('click', { ref: 'e-missing' }, 'b'),
        toolCall('click', { ref: 'e2' }, 'c'),
      ]),
      response([
        toolCall('conclude_not_reproduced', {
          tried: ['Clicked once'],
          missing: 'Could not continue',
        }, 'd'),
      ]),
    ]);
    const observations: string[] = [];

    const result = await runAgent({
      llm,
      browser,
      url: 'http://127.0.0.1:4173',
      report: 'Stop on first failure',
      onStep: (event) => {
        observations.push(event.observation);
      },
    });

    expect(result.reproduced).toBe(false);
    expect(result.steps).toBe(2);
    expect(result.actions).toBe(1);
    expect(calls).toEqual(['click e1', 'snapshot']);
    const secondRequest = llm.seen[1]!;
    const toolMessages = secondRequest.filter((message) => message.role === 'tool');
    expect(toolMessages).toHaveLength(3);
    expect(toolMessages[1]?.content).toContain('Error: Unknown ref "e-missing"');
    expect(toolMessages[1]?.content).toContain('Call 2 of 3 failed; 1 earlier call ran.');
    expect(toolMessages[2]?.content).toBe(
      'Skipped: call 3 of 3 was not executed because call 2 (click) failed.',
    );
    expect(observations.some((text) => text.includes('Call 2 of 3 failed'))).toBe(true);
    expect(result.trace[0]?.calls).toHaveLength(3);
    expect(result.trace[0]?.calls[1]).toMatchObject({ name: 'click', ok: false });
    expect(result.trace[0]?.calls[2]).toMatchObject({ name: 'click', ok: false });
    expect(result.trace[0]?.calls[2]?.result).toContain('Skipped');
  });

  it('counts the step budget in LLM turns rather than browser actions', async () => {
    const calls: string[] = [];
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e1' }, 'a'), toolCall('click', { ref: 'e2' }, 'b')]),
      response([toolCall('click', { ref: 'e3' }, 'c'), toolCall('click', { ref: 'e4' }, 'd')]),
      response([
        toolCall('conclude_not_reproduced', {
          tried: ['Clicked four times'],
          missing: 'No bug appeared',
        }, 'e'),
      ]),
    ]);

    const result = await runAgent({
      llm,
      browser: fakeBrowser(calls),
      url: 'http://127.0.0.1:4173',
      report: 'Turn budget',
      maxSteps: 2,
    });

    expect(result.reproduced).toBe(false);
    expect(result.steps).toBe(2);
    expect(result.actions).toBe(4);
    expect(llm.seen).toHaveLength(3);
    expect(llm.optionsSeen[2]?.toolChoice).toBe('required');
    expect(calls.filter((entry) => entry.startsWith('click'))).toHaveLength(4);
    expect(result.trace).toHaveLength(3);
  });

  it('rejects a second reset in the same reproduce attempt and keeps the first reset working', async () => {
    const calls: string[] = [];
    const base = fakeBrowser(calls);
    const browser: AgentBrowser = {
      ...base,
      async click(ref: string) {
        if (ref === 'e-missing') throw new Error('Unknown ref "e-missing"');
        return base.click(ref);
      },
    };
    const llm = new FakeLlm([
      response([toolCall('click', { ref: 'e-missing' }, 'a')]),
      response([toolCall('reset', {}, 'b')]),
      response([toolCall('reset', {}, 'c')]),
      response([
        toolCall('conclude_not_reproduced', {
          tried: ['Reset once'],
          missing: 'Still correct',
        }, 'd'),
      ]),
    ]);
    const events: Array<{ observation: string }> = [];

    const result = await runAgent({
      llm,
      browser,
      url: 'http://127.0.0.1:4173',
      report: 'Reset guard',
      onStep: (event) => {
        events.push({ observation: event.observation });
      },
    });

    expect(result.reproduced).toBe(false);
    expect(calls.filter((entry) => entry === 'reset')).toHaveLength(1);
    expect(events[2]?.observation).toContain('You already used reset once');
    expect(result.trace[2]?.calls[0]).toMatchObject({ name: 'reset', ok: false });
  });
});
