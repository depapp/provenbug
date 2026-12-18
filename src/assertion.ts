const WEB_FIRST_MATCHERS = new Set([
  'toHaveText',
  'toContainText',
  'toHaveValue',
  'toBeVisible',
  'toBeHidden',
  'toHaveCount',
  'toBeChecked',
  'toBeEnabled',
  'toBeDisabled',
  'toHaveClass',
  'toHaveAttribute',
  'toHaveCSS',
  'toBeFocused',
  'toBeEmpty',
  'toHaveURL',
]);

const VALUE_EXTRACTORS = [
  'textContent',
  'innerText',
  'inputValue',
  'getAttribute',
  'count',
  'url',
  'title',
  'evaluate',
  'allTextContents',
];

export type AssertionValidation =
  | { ok: true; assertion: string }
  | { ok: false; error: string };

export type AssertionParse =
  | {
      ok: true;
      assertion: string;
      matcher: string;
      negated: boolean;
      target: string;
    }
  | { ok: false; error: string };

function fail(error: string): AssertionParse {
  return { ok: false, error };
}

function skipRegex(input: string, startIndex: number): number {
  let inClass = false;
  let escaped = false;
  for (let index = startIndex + 1; index < input.length; index++) {
    const char = input[index]!;
    if (escaped) {
      escaped = false;
    } else if (char === '\\') {
      escaped = true;
    } else if (char === '[') {
      inClass = true;
    } else if (char === ']') {
      inClass = false;
    } else if (char === '/' && !inClass) {
      let end = index + 1;
      while (end < input.length && /[A-Za-z]/.test(input[end]!)) end++;
      return end;
    } else if (char === '\n' || char === '\r') {
      return -1;
    }
  }
  return -1;
}

function findClosingParen(input: string, openIndex: number): number {
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let index = openIndex; index < input.length; index++) {
    const char = input[index]!;
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      continue;
    }
    if (char === '/') {
      const next = skipRegex(input, index);
      if (next < 0) return -1;
      index = next - 1;
      continue;
    }
    if (char === '(') depth++;
    if (char === ')') {
      depth--;
      if (depth === 0) return index;
      if (depth < 0) return -1;
    }
  }
  return -1;
}

export function parseAssertion(raw: string): AssertionParse {
  const assertion = raw.trim().replace(/;+$/, '').trim();
  if (!assertion) return fail('assertion must not be empty');
  if (assertion.includes('\n') || assertion.includes('\r')) {
    return fail('assertion must be a single line');
  }

  const prefix = /^await\s+expect\s*\(/.exec(assertion);
  if (!prefix) {
    return fail('assertion must be awaited: use "await expect(<locator>).<matcher>(...)" (web-first assertions only)');
  }
  const openIndex = prefix.index + prefix[0].lastIndexOf('(');
  const closeIndex = findClosingParen(assertion, openIndex);
  if (closeIndex < 0) return fail('assertion has unbalanced parentheses in expect(...)');
  const target = assertion.slice(openIndex + 1, closeIndex).trim();
  if (!target) return fail('expect(...) must target a Playwright locator or page');

  const rest = assertion.slice(closeIndex + 1).trim();
  const matcherMatch = /^\.\s*(?:(not)\s*\.\s*)?([A-Za-z][A-Za-z0-9]*)\s*\(/.exec(rest);
  if (!matcherMatch?.[2]) {
    return fail('assertion must call a web-first matcher directly after expect(...), e.g. await expect(locator).toHaveText(...)');
  }
  const negated = Boolean(matcherMatch[1]);
  const matcher = matcherMatch[2];
  if (!WEB_FIRST_MATCHERS.has(matcher)) {
    return fail(
      `matcher "${matcher}" is not allowed; use a web-first assertion (${[...WEB_FIRST_MATCHERS].join(', ')})`,
    );
  }

  const matcherOpenIndex = assertion.indexOf('(', closeIndex + 1);
  const matcherCloseIndex = findClosingParen(assertion, matcherOpenIndex);
  if (matcherCloseIndex < 0) return fail(`assertion has unbalanced parentheses in ${matcher}(...)`);
  const trailing = assertion.slice(matcherCloseIndex + 1).trim();
  if (trailing) return fail('assertion must contain only one expect(...) matcher call');

  if (matcher === 'toHaveURL') {
    if (target !== 'page') {
      return fail('toHaveURL must be asserted on page: await expect(page).toHaveURL(...)');
    }
  } else {
    if (!target.startsWith('page.')) {
      return fail('assertion must target a locator from page, e.g. page.getByTestId(...) or page.locator(...)');
    }
    if (/\bawait\b/.test(target)) {
      return fail('do not await inside expect(...); await the assertion itself');
    }
    if (
      (matcher === 'toHaveText' || matcher === 'toContainText' || matcher === 'toHaveValue') &&
      /\.getByText\(\s*(['"`])/.test(target)
    ) {
      return fail(
        `do not locate the element with a getByText string literal when asserting its ${matcher}; ` +
          'the locator must stay stable when the text changes. Use getByTestId, getByLabel, getByRole or a stable regex/attribute locator instead',
      );
    }
    for (const extractor of VALUE_EXTRACTORS) {
      if (new RegExp(`\\.${extractor}\\s*\\(`).test(target)) {
        return fail(
          `do not extract values with ${extractor}(); use a web-first assertion on the locator instead`,
        );
      }
    }
  }

  return { ok: true, assertion, matcher, negated, target };
}

export function validateAssertion(raw: string): AssertionValidation {
  const parsed = parseAssertion(raw);
  if (!parsed.ok) return parsed;
  return { ok: true, assertion: parsed.assertion };
}
