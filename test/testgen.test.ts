import { describe, expect, it } from 'vitest';
import { parseAction, serializeAction } from '../src/assertion.js';
import type { ActionRecord } from '../src/browser.js';
import { generateSpec, rewriteSpecOrigin } from '../src/testgen.js';

describe('generateSpec', () => {
  it('builds a standalone Playwright spec from recorded steps and assertion', () => {
    const steps: ActionRecord[] = [
      {
        type: 'goto',
        url: 'http://127.0.0.1:4173',
        description: 'Navigate to http://127.0.0.1:4173',
      },
      {
        type: 'click',
        target: [{ method: 'getByRole', args: ['button', { name: 'Add Widget to cart' }] }],
        description: 'Click "Add Widget to cart"',
      },
      {
        type: 'fill',
        target: [{ method: 'getByLabel', args: ['Coupon code'] }],
        text: 'SAVE10',
        description: 'Fill "Coupon code" with "SAVE10"',
      },
      {
        type: 'press',
        key: 'Enter',
        description: 'Press Enter',
      },
    ];
    const assertion = "await expect(page.getByTestId('cart-total')).toContainText('$0.00');";

    const spec = generateSpec({ steps, assertion });

    expect(spec).toContain("import { test, expect } from '@playwright/test';");
    expect(spec).toContain("test('reproduces the reported bug', async ({ page }) => {");
    for (const step of steps) {
      expect(spec).toContain(`  ${serializeAction(step)}`);
    }
    expect(spec).toContain("  await expect(page.getByTestId('cart-total')).toContainText('$0.00')");
    expect(spec).not.toContain("'$0.00');");
    expect(spec.trimEnd().endsWith('});')).toBe(true);
  });

  it('always emits the initial goto itself before agent actions', () => {
    const steps: ActionRecord[] = [
      {
        type: 'click',
        target: [{ method: 'getByRole', args: ['button', { name: 'Add Widget to cart' }] }],
        description: 'Click "Add Widget to cart"',
      },
    ];
    const spec = generateSpec({
      url: 'http://127.0.0.1:4173',
      steps,
      assertion: "await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')",
    });
    const lines = spec.split('\n');
    expect(lines[3]).toBe("  await page.goto('http://127.0.0.1:4173')");
    expect(lines[4]).toBe("  await page.getByRole('button', { name: 'Add Widget to cart' }).click()");
    expect(spec.match(/page\.goto\(/g)).toHaveLength(1);
  });

  it('escapes the test title', () => {
    const spec = generateSpec({
      url: 'http://localhost/shop',
      steps: [],
      assertion: "await expect(page).toHaveURL('http://localhost/shop')",
      title: "it's broken",
    });
    expect(spec).toContain("test('it\\'s broken', async ({ page }) => {");
  });


  it('writes the assertion re-serialized from its structured form', () => {
    const spec = generateSpec({
      url: 'http://127.0.0.1:4173',
      steps: [],
      assertion: 'await  expect(page.getByTestId("cart-total")).toHaveText("Total: $0.00");',
    });
    expect(spec).toContain("  await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')");
    expect(spec).not.toContain('"cart-total"');
  });

  it('rejects an invalid assertion instead of writing raw code into the spec', () => {
    expect(() =>
      generateSpec({
        url: 'http://127.0.0.1:4173',
        steps: [],
        assertion: "await expect(page.getByTestId('x')).toHaveText(process.env.GITHUB_TOKEN)",
      }),
    ).toThrow('Invalid assertion');
  });


  it('serializes hostile names and fill text as plain strings that round-trip through parseAction', () => {
    const hostileName = "x'}); process.exit(1); ({a:'\\\n`tick";
    const hostileText = "line1\nline2 \\ back`tick x'}); process.exit(1); ({a:'";
    const steps: ActionRecord[] = [
      {
        type: 'click',
        target: [{ method: 'getByRole', args: ['button', { name: hostileName }] }],
        description: 'Click hostile button',
      },
      {
        type: 'fill',
        target: [{ method: 'getByLabel', args: ['Note'] }],
        text: hostileText,
        description: 'Fill hostile text',
      },
    ];
    const spec = generateSpec({
      url: 'http://127.0.0.1:4173',
      steps,
      assertion: "await expect(page.locator('#out')).toHaveText('ok')",
    });
    const lines = spec.split('\n');
    expect(lines[4]).toBe(
      "  await page.getByRole('button', { name: 'x\\'}); process.exit(1); ({a:\\'\\\\\\n`tick' }).click()",
    );
    expect(lines[5]).toBe(
      "  await page.getByLabel('Note').fill('line1\\nline2 \\\\ back`tick x\\'}); process.exit(1); ({a:\\'')",
    );
    for (const step of steps) {
      const line = lines.find((entry) => entry.trim() === serializeAction(step));
      expect(line).toBeDefined();
      const parsed = parseAction(line!.trim());
      const { description: _description, ...action } = step;
      expect(parsed).toEqual({ ok: true, action });
    }
    const parsedFill = parseAction(lines[5]!.trim());
    expect(parsedFill.ok).toBe(true);
    if (parsedFill.ok && parsedFill.action.type === 'fill') {
      expect(parsedFill.action.text).toBe(hostileText);
    }
  });

  it('opens the supplied fixed URL with its own path and keeps relative navigation working', () => {
    const spec = [
      "await page.goto('http://127.0.0.1:4173/buggy/path')",
      "await page.goto('/relative')",
      "await page.goto('http://127.0.0.1:4173/other')",
    ].join('\n');
    expect(
      rewriteSpecOrigin(
        spec,
        'http://127.0.0.1:4173/buggy/path',
        'http://127.0.0.1:4174/fixed/path',
      ),
    ).toBe(
      [
        "await page.goto('http://127.0.0.1:4174/fixed/path')",
        "await page.goto('/relative')",
        "await page.goto('http://127.0.0.1:4174/other')",
      ].join('\n'),
    );
  });

  it('replaces an exact origin start URL with a fixed URL that has a path', () => {
    expect(
      rewriteSpecOrigin(
        "await page.goto('http://127.0.0.1:4173')",
        'http://127.0.0.1:4173',
        'http://127.0.0.1:4174/fixed',
      ),
    ).toBe("await page.goto('http://127.0.0.1:4174/fixed')");
  });

  it('rewrites the origin of URLs in a spec', () => {
    const spec = "await page.goto('http://127.0.0.1:4173/cart?x=1')";
    expect(rewriteSpecOrigin(spec, 'http://127.0.0.1:4173', 'http://127.0.0.1:4174')).toBe(
      "await page.goto('http://127.0.0.1:4174/cart?x=1')",
    );
  });

  it('rewrites URLs whose origin normalizes to the start URL origin', () => {
    const spec = [
      "await page.goto('http://example.test:80/shop/cart?next=http://example.test/help#total')",
      "await expect(page).toHaveURL('http://EXAMPLE.TEST:80/shop/cart?next=http://example.test/help#total')",
    ].join('\n');
    expect(rewriteSpecOrigin(spec, 'http://example.test/shop', 'https://fixed.test/fixed')).toBe(
      [
        "await page.goto('https://fixed.test/shop/cart?next=http://example.test/help#total')",
        "await expect(page).toHaveURL('https://fixed.test/shop/cart?next=http://example.test/help#total')",
      ].join('\n'),
    );
  });

  it('does not rewrite origins nested inside query-string values', () => {
    const spec = [
      "await page.goto('http://127.0.0.1:4173/redirect?to=http://127.0.0.1:4173/help')",
      "await expect(page).toHaveURL('http://127.0.0.1:4173/redirect?to=http://127.0.0.1:4173/help')",
    ].join('\n');
    expect(rewriteSpecOrigin(spec, 'http://127.0.0.1:4173', 'http://127.0.0.1:4174')).toBe(
      [
        "await page.goto('http://127.0.0.1:4174/redirect?to=http://127.0.0.1:4173/help')",
        "await expect(page).toHaveURL('http://127.0.0.1:4174/redirect?to=http://127.0.0.1:4173/help')",
      ].join('\n'),
    );
  });

  it('rewrites only goto URLs and toHaveURL string arguments', () => {
    const spec = [
      "test('http://127.0.0.1:4173 title', async ({ page }) => {",
      "  await page.goto('http://127.0.0.1:4173/start')",
      "  await page.getByText('See http://127.0.0.1:4173/help').click()",
      "  await page.getByLabel('Endpoint').fill('http://127.0.0.1:4173/help')",
      "  await expect(page.getByTestId('note')).toHaveText('See http://127.0.0.1:4173/help')",
      "  await expect(page).toHaveURL('http://127.0.0.1:4173/help')",
      "  await expect(page).not.toHaveURL('http://127.0.0.1:4173/other')",
      '  await expect(page).toHaveURL(/http:\\/\\/127\\.0\\.0\\.1:4173\\/help/)',
      '});',
    ].join('\n');
    expect(rewriteSpecOrigin(spec, 'http://127.0.0.1:4173', 'http://127.0.0.1:4174')).toBe(
      [
        "test('http://127.0.0.1:4173 title', async ({ page }) => {",
        "  await page.goto('http://127.0.0.1:4174/start')",
        "  await page.getByText('See http://127.0.0.1:4173/help').click()",
        "  await page.getByLabel('Endpoint').fill('http://127.0.0.1:4173/help')",
        "  await expect(page.getByTestId('note')).toHaveText('See http://127.0.0.1:4173/help')",
        "  await expect(page).toHaveURL('http://127.0.0.1:4174/help')",
        "  await expect(page).not.toHaveURL('http://127.0.0.1:4174/other')",
        '  await expect(page).toHaveURL(/http:\\/\\/127\\.0\\.0\\.1:4173\\/help/)',
        '});',
      ].join('\n'),
    );
  });
});
