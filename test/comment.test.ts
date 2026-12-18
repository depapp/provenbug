import { describe, expect, it } from 'vitest';
import type { ActionRecord } from '../src/browser.js';
import { formatComment } from '../src/comment.js';
import type { ReproResult } from '../src/run.js';

function baseResult(overrides: Partial<ReproResult> = {}): ReproResult {
  const steps: ActionRecord[] = [
    {
      type: 'click',
      ref: 'e1',
      code: "await page.getByRole('button', { name: 'Add Widget to cart' }).click()",
      description: 'Click "Add Widget to cart"',
    },
    {
      type: 'click',
      ref: 'e2',
      code: "await page.getByRole('button', { name: 'Remove Widget from cart' }).click()",
      description: 'Click "Remove Widget from cart"',
    },
  ];
  return {
    verdict: 'proven',
    steps,
    spec: [
      "import { test, expect } from '@playwright/test';",
      '',
      "test('reproduces the reported bug', async ({ page }) => {",
      "  await page.goto('http://127.0.0.1:4173')",
      '  await page.getByRole(\'button\', { name: \'Add Widget to cart\' }).click()',
      '  await expect(page.getByTestId(\'cart-total\')).toHaveText(\'Total: $0.00\')',
      '});',
      '',
    ].join('\n'),
    screenshot: '',
    expected: 'The total drops to $0.00',
    actual: 'The total stays $5.00',
    stats: {
      turns: 4,
      actions: 2,
      seconds: 3.4,
      agent: { turns: 4, actions: 2, seconds: 2.1 },
      verification: { runs: 4, seconds: 1.3 },
      promptTokens: 100,
      completionTokens: 20,
      tokens: 120,
      cost: 0.001,
      model: 'fake-model',
      models: [{ model: 'fake-model', calls: 4 }],
      llmCalls: 4,
    },
    trace: [],
    verification: {
      proven: true,
      runs: [
        { failed: true, kind: 'assertion', line: 6, message: 'Expected', durationMs: 2100 },
        { failed: true, kind: 'assertion', line: 6, message: 'Expected', durationMs: 2200 },
        { failed: true, kind: 'assertion', line: 6, message: 'Expected', durationMs: 2300 },
      ],
    },
    fixedBuild: { url: 'http://127.0.0.1:4174', passes: true },
    ...overrides,
  };
}

describe('formatComment', () => {
  it('formats a proven reproduction as an issue comment', () => {
    const comment = formatComment(baseResult());

    expect(comment.split('\n')[0]).toBe('### ProvenBug: reproduced');
    expect(comment).toContain('**Expected:** The total drops to $0.00');
    expect(comment).toContain('**Actual:** The total stays $5.00');
    expect(comment).toContain('### Steps to reproduce');
    expect(comment).toContain('1. Open http://127.0.0.1:4173');
    expect(comment).toContain('2. Click "Add Widget to cart"');
    expect(comment).toContain('3. Click "Remove Widget from cart"');
    expect(comment).not.toContain('1. `await');
    expect(comment).toContain('<details open>');
    expect(comment).toContain('```ts\nimport { test, expect }');
    expect(comment).toContain('```');
    expect(comment).toContain('</details>');
    expect(comment).toContain('- Run 1: failed on the final assertion (2.10s)');
    expect(comment).toContain('- Run 2: failed on the final assertion (2.20s)');
    expect(comment).toContain('- Run 3: failed on the final assertion (2.30s)');
    expect(comment).toContain('- passes on the fixed build: yes');
    expect(comment).toContain('npx playwright test repro.spec.ts');
    expect(comment).toContain('Reproduced by ProvenBug in 3.4s using fake-model via Fireworks Nexus');
  });

  it('uses a goto step as the first plain-English step without duplicating it', () => {
    const result = baseResult({
      steps: [
        {
          type: 'goto',
          url: 'http://127.0.0.1:4173',
          code: "await page.goto('http://127.0.0.1:4173')",
          description: 'Navigate to http://127.0.0.1:4173',
        },
        {
          type: 'click',
          ref: 'e1',
          code: "await page.getByRole('button', { name: 'Add Widget to cart' }).click()",
          description: 'Click "Add Widget to cart"',
        },
      ],
    });
    const comment = formatComment(result);
    expect(comment).toContain('1. Navigate to http://127.0.0.1:4173');
    expect(comment).toContain('2. Click "Add Widget to cart"');
    expect(comment).not.toContain('Open http://127.0.0.1:4173');
  });

  it('phrases a not-reproduced comment politely with what was tried and what would help', () => {
    const comment = formatComment(
      baseResult({
        verdict: 'not_reproduced',
        spec: '',
        expected: '',
        actual: '',
        verification: undefined,
        fixedBuild: undefined,
        tried: ['Added a Gadget and applied NOTREAL', 'Tried lowercase notreal'],
        missing: 'the exact coupon code and browser version',
      }),
    );

    expect(comment.split('\n')[0]).toBe('### ProvenBug: could not reproduce');
    expect(comment).toContain('Thanks for the report.');
    expect(comment).toContain('**What I tried**');
    expect(comment).toContain('- Added a Gadget and applied NOTREAL');
    expect(comment).toContain('- Tried lowercase notreal');
    expect(comment).toContain('**What would help**');
    expect(comment).toContain('It would help a lot if you could share a bit more detail: the exact coupon code and browser version');
    expect(comment).not.toContain('<details open>');
    expect(comment).toContain('Reproduced by ProvenBug in 3.4s using fake-model via Fireworks Nexus');
  });
});
