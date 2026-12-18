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
      return '[e1] button "Add Widget to cart"';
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
    expect(result.tried).toEqual(['click e1', 'click e2']);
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

});
