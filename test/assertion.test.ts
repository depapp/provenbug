import { describe, expect, it } from 'vitest';
import { validateAssertion } from '../src/assertion.js';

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
