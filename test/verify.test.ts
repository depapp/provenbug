import { describe, expect, it } from 'vitest';
import {
  classifyRunResult,
  extractErrorLine,
  findAssertionLine,
  isBrokenError,
  isMatcherMismatch,
  type PlaywrightTestResult,
} from '../src/verify.js';

const specFile = '/repo/.scratch/verify-abc/repro.spec.ts';

function failure(overrides: Partial<PlaywrightTestResult> = {}): PlaywrightTestResult {
  return { status: 'failed', ...overrides };
}

const matcherMismatchMessage =
  'Error: \u001b[2mexpect(\u001b[22m\u001b[31mlocator\u001b[39m\u001b[2m).\u001b[22mtoContainText\u001b[2m(\u001b[22m\u001b[32mexpected\u001b[39m\u001b[2m)\u001b[22m failed\n\n' +
  "Locator: getByTestId('cart-total')\nExpected substring: \"$0.00\"\nReceived string:    \"Total: $5.00\"\nTimeout: 2000ms";

const strictModeMessage =
  'Error: expect(locator).toBeVisible() failed\n\n' +
  "Locator: getByText('Total: $0.00')\nExpected: visible\n" +
  "Error: strict mode violation: getByText('Total: $0.00') resolved to 2 elements:\n" +
  '    1) <p data-testid="cart-subtotal">Subtotal: $0.00</p>\n' +
  '    2) <p class="total" data-testid="cart-total">Total: $0.00</p>';

const notFoundMessage =
  'Error: expect(locator).toBeVisible() failed\n\n' +
  "Locator: getByText('Total: $0.00')\nExpected: visible\nTimeout: 2000ms\nError: element(s) not found\n\n" +
  "Call log:\n  - waiting for getByText('Total: $0.00')";

describe('findAssertionLine', () => {
  it('finds the assertion line in the generated spec', () => {
    const spec = [
      "import { test, expect } from '@playwright/test';",
      '',
      "test('x', async ({ page }) => {",
      "  await page.goto('http://localhost');",
      "  expect(await page.title()).toBe('Shop');",
      '});',
      '',
    ].join('\n');
    expect(findAssertionLine(spec, "expect(await page.title()).toBe('Shop')")).toBe(5);
  });

  it('falls back to the last expect line', () => {
    const spec = "test('x', async ({ page }) => {\n  expect(1).toBe(1)\n});";
    expect(findAssertionLine(spec)).toBe(2);
  });
});

describe('extractErrorLine', () => {
  it('prefers structured location', () => {
    expect(extractErrorLine({ location: { line: 12 } }, specFile)).toBe(12);
  });

  it('parses the spec location from the stack', () => {
    expect(
      extractErrorLine(
        { stack: `Error: boom\n    at ${specFile}:7:9\n    at Runner.run (internal.js:1:1)` },
        specFile,
      ),
    ).toBe(7);
  });

  it('returns null without a location', () => {
    expect(extractErrorLine({ message: 'boom', stack: 'Error: boom' }, specFile)).toBeNull();
  });
});

describe('error shape helpers', () => {
  it('recognises broken selectors and matcher mismatches', () => {
    expect(isBrokenError(strictModeMessage)).toBe(true);
    expect(isBrokenError(notFoundMessage)).toBe(true);
    expect(isBrokenError('locator.click: Timeout 30000ms waiting for locator(\'button\')')).toBe(true);
    expect(isBrokenError(matcherMismatchMessage)).toBe(false);

    expect(isMatcherMismatch(matcherMismatchMessage)).toBe(true);
    expect(isMatcherMismatch(strictModeMessage)).toBe(false);
    expect(isMatcherMismatch(notFoundMessage)).toBe(false);
    expect(isMatcherMismatch('Error: something else')).toBe(false);
  });
});

describe('classifyRunResult', () => {
  it('classifies a passing run', () => {
    expect(classifyRunResult({ status: 'passed' }, specFile, 8)).toEqual({
      failed: false,
      kind: 'passed',
      line: null,
      message: '',
    });
  });

  it('keeps the duration from the report', () => {
    const outcome = classifyRunResult({ status: 'passed', duration: 1234 }, specFile, 8);
    expect(outcome.durationMs).toBe(1234);
  });

  it('classifies a matcher mismatch on the final assertion line', () => {
    const outcome = classifyRunResult(
      failure({ errors: [{ message: matcherMismatchMessage, location: { line: 8 } }] }),
      specFile,
      8,
    );
    expect(outcome.failed).toBe(true);
    expect(outcome.kind).toBe('assertion');
    expect(outcome.line).toBe(8);
  });

  it('classifies a strict-mode violation on the assertion line as broken, not proven', () => {
    const outcome = classifyRunResult(
      failure({ errors: [{ message: strictModeMessage, location: { line: 8 } }] }),
      specFile,
      8,
    );
    expect(outcome.failed).toBe(true);
    expect(outcome.kind).toBe('broken');
  });

  it('classifies element-not-found on the assertion line as broken, not proven', () => {
    const outcome = classifyRunResult(
      failure({ errors: [{ message: notFoundMessage, location: { line: 8 } }] }),
      specFile,
      8,
    );
    expect(outcome.failed).toBe(true);
    expect(outcome.kind).toBe('broken');
  });

  it('classifies a locator timeout on the assertion line as broken, not proven', () => {
    const outcome = classifyRunResult(
      failure({
        errors: [
          {
            message: "locator.click: Timeout 30000ms waiting for locator('button') to be visible",
            location: { line: 8 },
          },
        ],
      }),
      specFile,
      8,
    );
    expect(outcome.kind).toBe('broken');
  });

  it('classifies a failure on an earlier step as earlier, not proven', () => {
    const outcome = classifyRunResult(
      failure({
        errors: [
          {
            message: "locator.click: Timeout 30000ms waiting for locator('button')",
            location: { line: 5 },
          },
        ],
      }),
      specFile,
      8,
    );
    expect(outcome.failed).toBe(true);
    expect(outcome.kind).toBe('broken');
    expect(outcome.line).toBe(5);

    const other = classifyRunResult(
      failure({ errors: [{ message: 'boom', location: { line: 5 } }] }),
      specFile,
      8,
    );
    expect(other.kind).toBe('earlier');
    expect(other.line).toBe(5);
  });

  it('reads the line from an error stack', () => {
    const outcome = classifyRunResult(
      failure({
        errors: [
          {
            message: matcherMismatchMessage,
            stack: `Error: expect(locator).toContainText(expected)\n    at ${specFile}:8:3`,
          },
        ],
      }),
      specFile,
      8,
    );
    expect(outcome.kind).toBe('assertion');
  });

  it('classifies a matcher error without location by message', () => {
    const outcome = classifyRunResult(
      failure({ errors: [{ message: matcherMismatchMessage }] }),
      specFile,
      8,
    );
    expect(outcome.kind).toBe('assertion');
  });

  it('classifies an assertion-line error that is not a matcher mismatch as other', () => {
    const outcome = classifyRunResult(
      failure({ errors: [{ message: 'Test timeout of 15000ms exceeded', location: { line: 8 } }] }),
      specFile,
      8,
    );
    expect(outcome.kind).toBe('other');
  });

  it('classifies an unknown failure without a line as other', () => {
    const outcome = classifyRunResult(
      failure({ errors: [{ message: 'Cannot find module' }] }),
      specFile,
      8,
    );
    expect(outcome.failed).toBe(true);
    expect(outcome.kind).toBe('other');
  });
});
