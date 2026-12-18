import { describe, expect, it } from 'vitest';
import { parseAction, parseAssertion, serializeAction, validateAssertion, type StructuredAction } from '../src/assertion.js';

describe('validateAssertion', () => {
  it('accepts awaited web-first locator assertions', () => {
    for (const assertion of [
      "await expect(page.getByTestId('cart-total')).toHaveText('Total: $0.00')",
      "await expect(page.getByText('Discount: $0.50')).toBeVisible()",
      "await expect(page.getByLabel('Quantity for Widget')).toHaveValue('10')",
      "await expect(page.locator('#coupon-message')).toContainText('Invalid coupon code')",
      "await expect(page.getByRole('button', { name: 'Apply coupon' })).toBeEnabled()",
      "await expect(page).toHaveURL('http://127.0.0.1:4173/')",
      "await expect(page.getByRole('link', { name: 'Completed' })).toHaveClass(/selected/)",
      "await expect(page.getByRole('link', { name: 'All' })).not.toHaveClass(/selected/)",
      "await expect(page.getByRole('checkbox')).toHaveAttribute('checked', '')",
      "await expect(page.getByTestId('cart-total')).toHaveCSS('color', 'rgb(0, 0, 0)')",
      "await expect(page.getByPlaceholder('What needs to be done?')).toBeFocused()",
      "await expect(page.getByTestId('cart-lines')).toBeEmpty()",
      "await expect(page.getByTestId('cart-total')).not.toContainText('$5.00')",
    ]) {
      const result = validateAssertion(assertion);
      expect(result.ok, assertion).toBe(true);
    }
  });

  it('strips trailing semicolons', () => {
    const result = validateAssertion("await expect(page.getByTestId('cart-total')).toContainText('$0.00');");
    expect(result).toEqual({
      ok: true,
      assertion: "await expect(page.getByTestId('cart-total')).toContainText('$0.00')",
    });
  });

  it('rejects unawaited assertions', () => {
    const result = validateAssertion("expect(page.getByText('Discount: $0.50')).toBeVisible()");
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected rejection');
    expect(result.error).toContain('awaited');
  });

  it('rejects value extraction inside expect', () => {
    const result = validateAssertion(
      "await expect(await page.getByTestId('cart-total').textContent()).toContain('$50.00')",
    );
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected rejection');
    expect(result.error).toContain('web-first');
  });

  it('rejects non web-first matchers', () => {
    const result = validateAssertion("await expect(page.getByTestId('cart-total')).toBe('$50.00')");
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected rejection');
    expect(result.error).toContain('matcher "toBe" is not allowed');
  });

  it('rejects getByText string locators for text assertions', () => {
    const result = validateAssertion(
      "await expect(page.getByText('Total: $5.00', { exact: true })).toHaveText('Total: $50.00')",
    );
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected rejection');
    expect(result.error).toContain('stable');
  });

  it('allows a stable getByText regex for text assertions', () => {
    const result = validateAssertion(
      "await expect(page.getByText(/^Total:/)).toHaveText('Total: $50.00')",
    );
    expect(result.ok).toBe(true);
  });

  it('accepts regex literals with parentheses and quotes in matcher arguments', () => {
    for (const assertion of [
      "await expect(page.getByTestId('cart-total')).toHaveText(/Total \\(USD\\)/)",
      "await expect(page.getByTestId('cart-total')).toHaveText(/\\(/)",
      "await expect(page.getByTestId('cart-total')).toHaveText(/['\"]/)",
    ]) {
      const result = validateAssertion(assertion);
      expect(result.ok, assertion).toBe(true);
    }
  });


  it('parses assertions into a structured form and re-serializes them', () => {
    const parsed = parseAssertion(
      "await expect(page.getByRole(\"button\", { name: \"Apply coupon\", exact: true }).nth(0)).not.toBeVisible();",
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('expected valid assertion');
    expect(parsed.target).toEqual([
      {
        method: 'getByRole',
        args: ['button', { name: 'Apply coupon', exact: true }],
      },
      { method: 'nth', args: [0] },
    ]);
    expect(parsed.negated).toBe(true);
    expect(parsed.matcher).toBe('toBeVisible');
    expect(parsed.args).toEqual([]);
    expect(parsed.assertion).toBe(
      "await expect(page.getByRole('button', { name: 'Apply coupon', exact: true }).nth(0)).not.toBeVisible()",
    );
  });

  it('rejects code injection attempts in assertions', () => {
    const attempts = [
      "await expect(page.getByTestId(process.env.GITHUB_TOKEN)).toHaveText('x')",
      "await expect(page.locator('x' + process.env.GITHUB_TOKEN)).toHaveText('x')",
      "await expect(page.locator(`${process.env.GITHUB_TOKEN}`)).toHaveText('x')",
      "await expect(page.locator('x').filter({ has: page.locator('y') })).toBeVisible()",
      "await expect(page.locator('x').filter({ hasNot: page.locator('y') })).toBeVisible()",
      "await expect(page.locator('x').filter({ hasText: process.env.GITHUB_TOKEN })).toBeVisible()",
      "await expect(page.locator('x')).toHaveText(process.env.GITHUB_TOKEN)",
      "await expect(page.locator('x')).toHaveText('a' + process.env.GITHUB_TOKEN)",
      "await expect(page.locator('x')).toHaveText(() => process.env.GITHUB_TOKEN)",
      "await expect(page.locator('x')).toHaveText({ a: { b: 'x' } })",
      "await expect(page.locator('x')).toHaveText([process.env.GITHUB_TOKEN])",
      "await expect(page.locator('x')).toHaveText({ ...process.env })",
      "await expect(page.locator('x').evaluate(() => process.env.GITHUB_TOKEN)).toBeVisible()",
      "await expect(page.locator('x').constructor.constructor('return process')()).toBeVisible()",
      "await expect(page.locator('x')).toHaveText((globalThis.__pwned = true, 'x'))",
    ];
    for (const attempt of attempts) {
      const result = validateAssertion(attempt);
      expect(result.ok, attempt).toBe(false);
    }
  });

  it('requires toHaveURL to target page', () => {
    const result = validateAssertion("await expect(page.locator('a')).toHaveURL('http://localhost')");
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected rejection');
    expect(result.error).toContain('toHaveURL must be asserted on page');
  });

  it('rejects multiline assertions', () => {
    const result = validateAssertion(
      "await expect(page.getByTestId('cart-total'))\n  .toContainText('$0.00')",
    );
    expect(result.ok).toBe(false);
  });
});

describe('actions', () => {
  it('round-trips hostile strings through serialization and parsing', () => {
    const name = "x'}); process.exit(1); ({a:'\\\n`tick";
    const text = "line1\nline2 \\ back`tick x'}); process.exit(1); ({a:'";
    const actions: StructuredAction[] = [
      { type: 'goto', url: 'http://127.0.0.1:4173/?q=1' },
      { type: 'click', target: [{ method: 'getByRole', args: ['button', { name }] }] },
      { type: 'fill', target: [{ method: 'getByLabel', args: ['Note'] }], text },
      { type: 'select', target: [{ method: 'getByLabel', args: ['Choice'] }], value: text },
      { type: 'press', target: [{ method: 'getByRole', args: ['textbox', { name: 'Note' }] }], key: 'Enter' },
      { type: 'press', key: 'Tab' },
    ];
    for (const action of actions) {
      const line = serializeAction(action);
      expect(line).not.toContain('\n');
      const parsed = parseAction(line);
      expect(parsed).toEqual({ ok: true, action });
    }
  });

  it('rejects code injection attempts in action statements', () => {
    const attempts = [
      "await page.locator(process.env.GITHUB_TOKEN).click()",
      "await page.locator('x' + process.env.GITHUB_TOKEN).click()",
      "await page.locator(`x`).click()",
      "await page.locator('x').evaluate(() => process.exit(1))",
      "await page.getByTestId('x').click((globalThis.__pwned = true))",
      'await page.goto(process.env.GITHUB_TOKEN)',
      "await page.keyboard.press('Enter' + process.env.GITHUB_TOKEN)",
      "await page.locator('x').constructor.constructor('return process')().exit(1)",
      "await page.getByTestId('x').fill({ a: process.env.GITHUB_TOKEN })",
    ];
    for (const attempt of attempts) {
      expect(parseAction(attempt).ok, attempt).toBe(false);
    }
  });
});
