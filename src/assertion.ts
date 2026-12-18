import type { Locator, Page } from 'playwright';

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

const ALLOWED_LOCATOR_METHODS = new Set([
  'getByRole',
  'getByText',
  'getByLabel',
  'getByPlaceholder',
  'getByTestId',
  'getByAltText',
  'getByTitle',
  'locator',
  'filter',
  'first',
  'last',
  'nth',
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

const FORBIDDEN_OBJECT_KEYS = new Set(['has', 'hasNot', '__proto__']);

export type AssertionPrimitive = string | number | boolean | RegExp;
export type AssertionObject = { [key: string]: AssertionPrimitive };
export type AssertionValue = AssertionPrimitive | AssertionObject;

export interface LocatorCall {
  method: string;
  args: AssertionValue[];
}

export interface StructuredAssertion {
  target: 'page' | LocatorCall[];
  negated: boolean;
  matcher: string;
  args: AssertionValue[];
}

export type StructuredAction =
  | { type: 'goto'; url: string }
  | { type: 'click'; target: LocatorCall[] }
  | { type: 'fill'; target: LocatorCall[]; text: string }
  | { type: 'select'; target: LocatorCall[]; value: string }
  | { type: 'press'; key: string; target?: LocatorCall[] };

export interface ParsedAssertion extends StructuredAssertion {
  assertion: string;
}

export type AssertionValidation =
  | { ok: true; assertion: string }
  | { ok: false; error: string };

export type AssertionParse =
  | ({ ok: true } & ParsedAssertion)
  | { ok: false; error: string };

export type ActionParse =
  | { ok: true; action: StructuredAction }
  | { ok: false; error: string };

function fail(error: string): AssertionParse {
  return { ok: false, error };
}

export function serializeString(value: string): string {
  return `'${value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')}'`;
}

export function serializeValue(value: AssertionValue): string {
  if (typeof value === 'string') return serializeString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof RegExp) return value.toString();
  const entries = Object.entries(value);
  if (entries.length === 0) return '{}';
  const fields = entries.map(([key, fieldValue]) => {
    const name = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : serializeString(key);
    return `${name}: ${serializeValue(fieldValue)}`;
  });
  return `{ ${fields.join(', ')} }`;
}

export function serializeTarget(target: 'page' | LocatorCall[]): string {
  if (target === 'page') return 'page';
  return `page${target
    .map((call) => `.${call.method}(${call.args.map(serializeValue).join(', ')})`)
    .join('')}`;
}

export function serializeAssertion(assertion: StructuredAssertion): string {
  const not = assertion.negated ? '.not' : '';
  const args = assertion.args.map(serializeValue).join(', ');
  return `await expect(${serializeTarget(assertion.target)})${not}.${assertion.matcher}(${args})`;
}

export function serializeAction(action: StructuredAction): string {
  switch (action.type) {
    case 'goto':
      return `await page.goto(${serializeString(action.url)})`;
    case 'click':
      return `await ${serializeTarget(action.target)}.click()`;
    case 'fill':
      return `await ${serializeTarget(action.target)}.fill(${serializeString(action.text)})`;
    case 'select':
      return `await ${serializeTarget(action.target)}.selectOption(${serializeString(action.value)})`;
    case 'press':
      if (action.target) return `await ${serializeTarget(action.target)}.press(${serializeString(action.key)})`;
      return `await page.keyboard.press(${serializeString(action.key)})`;
  }
}

class AssertionParser {
  private index = 0;

  constructor(private readonly input: string) {}

  private eof(): boolean {
    return this.index >= this.input.length;
  }

  private peek(offset = 0): string {
    return this.input[this.index + offset] ?? '';
  }

  private skipWhitespace(): void {
    while (!this.eof() && /\s/.test(this.input[this.index]!)) this.index++;
  }

  private isIdentifierStart(char: string): boolean {
    return /[A-Za-z_$]/.test(char);
  }

  private isIdentifierPart(char: string): boolean {
    return /[A-Za-z0-9_$]/.test(char);
  }

  private keywordAtCurrent(word: string): boolean {
    if (!this.input.startsWith(word, this.index)) return false;
    const next = this.input[this.index + word.length] ?? '';
    return next === '' || !this.isIdentifierPart(next);
  }

  consumeKeyword(word: string, error: string): void {
    this.skipWhitespace();
    if (!this.keywordAtCurrent(word)) throw new Error(error);
    this.index += word.length;
  }

  consumeChar(char: string): void {
    this.skipWhitespace();
    if (this.peek() !== char) {
      throw new Error(`expected "${char}" in assertion`);
    }
    this.index++;
  }

  readIdentifier(): string {
    this.skipWhitespace();
    const match = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(this.input.slice(this.index));
    if (!match?.[0]) throw new Error('expected an identifier in assertion');
    this.index += match[0].length;
    return match[0];
  }

  atEnd(): boolean {
    this.skipWhitespace();
    return this.eof();
  }

  private parseString(): string {
    const quote = this.peek();
    this.index++;
    let result = '';
    while (!this.eof()) {
      const char = this.input[this.index++]!;
      if (char === quote) return result;
      if (char === '\n' || char === '\r') throw new Error('string literals must be single-line');
      if (char !== '\\') {
        result += char;
        continue;
      }
      if (this.eof()) throw new Error('unterminated string literal');
      const escaped = this.input[this.index++]!;
      switch (escaped) {
        case 'n':
          result += '\n';
          break;
        case 'r':
          result += '\r';
          break;
        case 't':
          result += '\t';
          break;
        case 'b':
          result += '\b';
          break;
        case 'f':
          result += '\f';
          break;
        case 'v':
          result += '\v';
          break;
        case '0':
          result += '\0';
          break;
        case 'u': {
          if (this.peek() === '{') {
            const close = this.input.indexOf('}', this.index + 1);
            if (close < 0) throw new Error('unterminated unicode escape');
            const hex = this.input.slice(this.index + 1, close);
            if (!/^[0-9a-fA-F]+$/.test(hex)) throw new Error('invalid unicode escape');
            const codePoint = Number.parseInt(hex, 16);
            if (codePoint > 0x10ffff) throw new Error('invalid unicode escape');
            result += String.fromCodePoint(codePoint);
            this.index = close + 1;
          } else {
            const hex = this.input.slice(this.index, this.index + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error('invalid unicode escape');
            result += String.fromCharCode(Number.parseInt(hex, 16));
            this.index += 4;
          }
          break;
        }
        case 'x': {
          const hex = this.input.slice(this.index, this.index + 2);
          if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw new Error('invalid hex escape');
          result += String.fromCharCode(Number.parseInt(hex, 16));
          this.index += 2;
          break;
        }
        case '\n':
        case '\r':
          throw new Error('string literals must be single-line');
        default:
          result += escaped;
      }
    }
    throw new Error('unterminated string literal');
  }

  private parseRegex(): RegExp {
    this.index++;
    let pattern = '';
    let inClass = false;
    while (!this.eof()) {
      const char = this.input[this.index++]!;
      if (char === '\n' || char === '\r') throw new Error('regex literals must be single-line');
      if (char === '\\') {
        if (this.eof()) throw new Error('unterminated regex literal');
        const next = this.input[this.index++]!;
        if (next === '\n' || next === '\r') throw new Error('regex literals must be single-line');
        pattern += `\\${next}`;
        continue;
      }
      if (char === '[') {
        inClass = true;
        pattern += char;
        continue;
      }
      if (char === ']') {
        inClass = false;
        pattern += char;
        continue;
      }
      if (char === '/' && !inClass) {
        let flags = '';
        while (!this.eof() && /[A-Za-z]/.test(this.peek())) {
          flags += this.input[this.index++]!;
        }
        if (!/^[dgimsuvy]*$/.test(flags)) throw new Error('invalid regex flags');
        try {
          return new RegExp(pattern, flags);
        } catch {
          throw new Error('invalid regex literal');
        }
      }
      pattern += char;
    }
    throw new Error('unterminated regex literal');
  }

  private parseNumber(): number {
    const rest = this.input.slice(this.index);
    const match = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest);
    if (!match?.[0]) throw new Error('invalid number literal');
    const text = match[0];
    const next = rest[text.length] ?? '';
    if (this.isIdentifierPart(next) || next === '.' || next === '$') {
      throw new Error('invalid number literal');
    }
    const value = Number(text);
    if (!Number.isFinite(value)) throw new Error('number literal must be finite');
    this.index += text.length;
    return value;
  }

  private parseObject(): AssertionObject {
    this.index++;
    const result: AssertionObject = {};
    this.skipWhitespace();
    if (this.peek() === '}') {
      this.index++;
      return result;
    }
    while (true) {
      this.skipWhitespace();
      let key: string;
      const char = this.peek();
      if (char === "'" || char === '"') {
        key = this.parseString();
      } else if (this.isIdentifierStart(char)) {
        key = this.readIdentifier();
      } else {
        throw new Error('object keys must be identifiers or string literals');
      }
      if (FORBIDDEN_OBJECT_KEYS.has(key)) {
        throw new Error(`object key "${key}" is not allowed in assertions`);
      }
      this.consumeChar(':');
      result[key] = this.parseValue(false) as AssertionPrimitive;
      this.skipWhitespace();
      const separator = this.peek();
      if (separator === ',') {
        this.index++;
        this.skipWhitespace();
        if (this.peek() === '}') throw new Error('trailing commas are not allowed in object literals');
        continue;
      }
      if (separator === '}') {
        this.index++;
        return result;
      }
      throw new Error('expected "," or "}" in object literal');
    }
  }

  private parseValue(allowObject: boolean): AssertionValue {
    this.skipWhitespace();
    const char = this.peek();
    if (!char) throw new Error('unexpected end of assertion argument');
    if (char === "'" || char === '"') return this.parseString();
    if (char === '`') throw new Error('template literals are not allowed in assertions');
    if (char === '/') return this.parseRegex();
    if (char === '{') {
      if (!allowObject) throw new Error('nested object literals are not allowed in assertions');
      return this.parseObject();
    }
    if (char === '-' || char === '.' || /[0-9]/.test(char)) return this.parseNumber();
    if (char === 't' || char === 'f') {
      const identifier = this.readIdentifier();
      if (identifier === 'true') return true;
      if (identifier === 'false') return false;
      throw new Error(`unsupported identifier "${identifier}" in assertion argument`);
    }
    if (this.isIdentifierStart(char)) {
      const identifier = this.readIdentifier();
      throw new Error(`unsupported identifier "${identifier}" in assertion argument`);
    }
    if (char === '[') throw new Error('array literals are not allowed in assertions');
    throw new Error(
      `unsupported argument expression at "${this.input.slice(this.index, this.index + 20)}": ` +
        'only string, number, boolean, regex and flat object literals are allowed',
    );
  }

  parseArguments(): AssertionValue[] {
    const args: AssertionValue[] = [];
    this.skipWhitespace();
    if (this.peek() === ')') {
      this.index++;
      return args;
    }
    while (true) {
      args.push(this.parseValue(true));
      this.skipWhitespace();
      const char = this.peek();
      if (char === ',') {
        this.index++;
        this.skipWhitespace();
        if (this.peek() === ')') throw new Error('trailing commas are not allowed in argument lists');
        continue;
      }
      if (char === ')') {
        this.index++;
        return args;
      }
      throw new Error('expected "," or ")" after assertion argument');
    }
  }

  private parseLocatorMethod(method: string): LocatorCall {
    if (!ALLOWED_LOCATOR_METHODS.has(method)) {
      if (VALUE_EXTRACTORS.includes(method)) {
        throw new Error(`do not extract values with ${method}(); use a web-first assertion on the locator instead`);
      }
      throw new Error(
        `locator method "${method}" is not allowed; allowed methods are ${[...ALLOWED_LOCATOR_METHODS].join(', ')}`,
      );
    }
    this.consumeChar('(');
    const args = this.parseArguments();
    return { method, args };
  }

  parseTarget(): 'page' | LocatorCall[] {
    this.skipWhitespace();
    if (this.keywordAtCurrent('await')) {
      throw new Error('do not await inside expect(...); await the assertion itself (web-first assertions only)');
    }
    const identifier = this.readIdentifier();
    if (identifier !== 'page') {
      throw new Error(
        `assertion must target page or a locator chain from page, found "${identifier}"; use a web-first assertion on the locator`,
      );
    }
    this.skipWhitespace();
    if (this.peek() !== '.') return 'page';
    const chain: LocatorCall[] = [];
    while (this.peek() === '.') {
      this.index++;
      const method = this.readIdentifier();
      chain.push(this.parseLocatorMethod(method));
      this.skipWhitespace();
    }
    return chain;
  }

  parseActionAfterPage(): StructuredAction {
    this.skipWhitespace();
    if (this.peek() !== '.') throw new Error('action must call a method on page');
    this.index++;
    const first = this.readIdentifier();
    if (first === 'goto') {
      this.consumeChar('(');
      const args = this.parseArguments();
      this.ensureActionEnd();
      if (args.length !== 1 || typeof args[0] !== 'string') {
        throw new Error('page.goto expects a single string URL');
      }
      return { type: 'goto', url: args[0] };
    }
    if (first === 'keyboard') {
      this.consumeChar('.');
      const method = this.readIdentifier();
      if (method !== 'press') throw new Error(`page.keyboard.${method} is not allowed; only press is supported`);
      this.consumeChar('(');
      const args = this.parseArguments();
      this.ensureActionEnd();
      if (args.length !== 1 || typeof args[0] !== 'string') {
        throw new Error('page.keyboard.press expects a single string key');
      }
      return { type: 'press', key: args[0] };
    }
    const target: LocatorCall[] = [this.parseLocatorMethod(first)];
    while (true) {
      this.skipWhitespace();
      if (this.peek() !== '.') break;
      this.index++;
      const method = this.readIdentifier();
      if (ALLOWED_LOCATOR_METHODS.has(method)) {
        target.push(this.parseLocatorMethod(method));
        continue;
      }
      this.consumeChar('(');
      const args = this.parseArguments();
      this.ensureActionEnd();
      if (method === 'click') {
        if (args.length !== 0) throw new Error('click expects no arguments');
        return { type: 'click', target };
      }
      if (method === 'fill') {
        if (args.length !== 1 || typeof args[0] !== 'string') {
          throw new Error('fill expects a single string argument');
        }
        return { type: 'fill', target, text: args[0] };
      }
      if (method === 'selectOption') {
        if (args.length !== 1 || typeof args[0] !== 'string') {
          throw new Error('selectOption expects a single string argument');
        }
        return { type: 'select', target, value: args[0] };
      }
      if (method === 'press') {
        if (args.length !== 1 || typeof args[0] !== 'string') {
          throw new Error('press expects a single string argument');
        }
        return { type: 'press', target, key: args[0] };
      }
      throw new Error(`unsupported action method "${method}"`);
    }
    throw new Error('action is missing a method call');
  }

  private ensureActionEnd(): void {
    if (!this.atEnd()) throw new Error('action must contain only one statement');
  }
}

export function parseAssertion(raw: string): AssertionParse {
  const assertion = raw.trim().replace(/;+$/, '').trim();
  if (!assertion) return fail('assertion must not be empty');
  if (assertion.includes('\n') || assertion.includes('\r')) {
    return fail('assertion must be a single line');
  }
  try {
    const parser = new AssertionParser(assertion);
    parser.consumeKeyword(
      'await',
      'assertion must be awaited: use "await expect(<locator>).<matcher>(...)" (web-first assertions only)',
    );
    parser.consumeKeyword('expect', 'assertion must be awaited: use "await expect(<locator>).<matcher>(...)" (web-first assertions only)');
    parser.consumeChar('(');
    const target = parser.parseTarget();
    parser.consumeChar(')');
    parser.consumeChar('.');
    let negated = false;
    let matcher = parser.readIdentifier();
    if (matcher === 'not') {
      negated = true;
      parser.consumeChar('.');
      matcher = parser.readIdentifier();
    }
    if (!WEB_FIRST_MATCHERS.has(matcher)) {
      throw new Error(
        `matcher "${matcher}" is not allowed; use a web-first assertion (${[...WEB_FIRST_MATCHERS].join(', ')})`,
      );
    }
    parser.consumeChar('(');
    const args = parser.parseArguments();
    if (!parser.atEnd()) throw new Error('assertion must contain only one expect(...) matcher call');

    if (matcher === 'toHaveURL') {
      if (target !== 'page') {
        throw new Error('toHaveURL must be asserted on page: await expect(page).toHaveURL(...)');
      }
    } else {
      if (target === 'page') {
        throw new Error('assertion must target a locator from page, e.g. page.getByTestId(...) or page.locator(...)');
      }
      if (
        (matcher === 'toHaveText' || matcher === 'toContainText' || matcher === 'toHaveValue') &&
        target.some((call) => call.method === 'getByText' && typeof call.args[0] === 'string')
      ) {
        throw new Error(
          `do not locate the element with a getByText string literal when asserting its ${matcher}; ` +
            'the locator must stay stable when the text changes. Use getByTestId, getByLabel, getByRole or a stable regex/attribute locator instead',
        );
      }
    }

    const structured: StructuredAssertion = { target, negated, matcher, args };
    return { ok: true, assertion: serializeAssertion(structured), ...structured };
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

export function parseAction(raw: string): ActionParse {
  const code = raw.trim().replace(/;+$/, '').trim();
  if (!code) return { ok: false, error: 'action must not be empty' };
  if (code.includes('\n') || code.includes('\r')) {
    return { ok: false, error: 'action must be a single line' };
  }
  try {
    const parser = new AssertionParser(code);
    parser.consumeKeyword('await', 'action must be awaited');
    parser.consumeKeyword('page', 'action must start with page');
    return { ok: true, action: parser.parseActionAfterPage() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export function validateAssertion(raw: string): AssertionValidation {
  const parsed = parseAssertion(raw);
  if (!parsed.ok) return parsed;
  return { ok: true, assertion: parsed.assertion };
}

export function buildLocator(page: Page, target: 'page'): Page;
export function buildLocator(page: Page, target: LocatorCall[]): Locator;
export function buildLocator(page: Page, target: 'page' | LocatorCall[]): Page | Locator;
export function buildLocator(page: Page, target: 'page' | LocatorCall[]): Page | Locator {
  if (target === 'page') return page;
  let current: Page | Locator = page;
  for (const call of target) {
    if (!ALLOWED_LOCATOR_METHODS.has(call.method)) {
      throw new Error(`Locator method "${call.method}" is not allowed`);
    }
    const receiver = current as unknown as Record<string, (...args: AssertionValue[]) => unknown>;
    const fn = receiver[call.method];
    if (typeof fn !== 'function') {
      throw new Error(`Locator method "${call.method}" is not available`);
    }
    current = fn.apply(current, call.args) as Page | Locator;
  }
  return current;
}

export type ExpectLike = (actual: unknown) => unknown;

export async function applyAssertion(
  page: Page,
  parsed: StructuredAssertion,
  expectFn: ExpectLike,
): Promise<void> {
  const actual = buildLocator(page, parsed.target);
  const expectTarget = expectFn(actual) as Record<string, unknown> & { not?: Record<string, unknown> };
  const matchers = parsed.negated ? expectTarget.not : expectTarget;
  if (!matchers) throw new Error('Negated assertion is not available');
  const matcher = matchers[parsed.matcher];
  if (typeof matcher !== 'function') {
    throw new Error(`Matcher "${parsed.matcher}" is not available`);
  }
  await (matcher as (...args: unknown[]) => Promise<void>).apply(matchers, parsed.args);
}
