import { describe, expect, it } from 'vitest';
import { LlmClient } from '../src/llm.js';

describe('LlmClient retries', () => {
  it('resends a failed request with a fresh user value', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchImpl = (async (_url: unknown, init?: { body?: unknown }) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (bodies.length === 1) {
        throw new Error('This operation was aborted');
      }
      return new Response(
        JSON.stringify({ model: 'm', choices: [{ message: { role: 'assistant', content: 'ok' } }], usage: {} }),
        { status: 200 },
      );
    }) as typeof fetch;
    const client = new LlmClient({ apiKey: 'k', fetchImpl, retryDelayMs: 1 });

    await client.chat([{ role: 'user', content: 'hi' }], []);

    expect(bodies).toHaveLength(2);
    expect(bodies[0]!.user).toBeUndefined();
    expect(String(bodies[1]!.user)).toMatch(/^provenbug-retry-/);
  });
});
