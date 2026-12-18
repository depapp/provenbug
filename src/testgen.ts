import {
  parseAction,
  parseAssertion,
  serializeAction,
  serializeAssertion,
  serializeString,
} from './assertion.js';
import type { ActionRecord } from './browser.js';

export interface GenerateSpecOptions {
  steps: ActionRecord[];
  assertion: string;
  url?: string;
  startUrl?: string;
  title?: string;
}

function testTitle(value: string): string {
  return serializeString(value.replace(/\r?\n/g, ' '));
}

export function generateSpec(options: GenerateSpecOptions): string {
  const title = testTitle(options.title ?? 'reproduces the reported bug');
  const parsedAssertion = parseAssertion(options.assertion);
  if (!parsedAssertion.ok) throw new Error(`Invalid assertion: ${parsedAssertion.error}`);
  const assertion = parsedAssertion.assertion;
  let startUrl = options.startUrl ?? options.url;
  let steps = options.steps;
  if (!startUrl) {
    const first = steps[0];
    if (!first || first.type !== 'goto' || !first.url) {
      throw new Error('generateSpec requires a start URL');
    }
    startUrl = first.url;
    steps = steps.slice(1);
  }
  const lines = [
    "import { test, expect } from '@playwright/test';",
    '',
    `test(${title}, async ({ page }) => {`,
    `  await page.goto(${serializeString(startUrl)})`,
    ...steps.map((step) => `  ${serializeAction(step)}`),
    `  ${assertion}`,
    '});',
    '',
  ];
  return lines.join('\n');
}

function rewriteOriginUrl(
  url: string,
  fromUrl: string,
  toUrl: string,
  fromOrigin: string,
  toOrigin: string,
): string {
  if (url === fromUrl) return toUrl;
  if (url === fromOrigin) return toOrigin;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (parsed.origin !== fromOrigin) return url;
  return `${toOrigin}${parsed.pathname}${parsed.search}${parsed.hash}`;
}

function rewriteLine(
  line: string,
  fromUrl: string,
  toUrl: string,
  fromOrigin: string,
  toOrigin: string,
): string {
  const trimmed = line.trim();
  if (!trimmed) return line;
  const indent = line.slice(0, line.length - line.trimStart().length);
  const suffix = trimmed.endsWith(';') ? ';' : '';

  const actionParse = parseAction(trimmed);
  if (actionParse.ok) {
    if (actionParse.action.type !== 'goto') return line;
    const url = rewriteOriginUrl(actionParse.action.url, fromUrl, toUrl, fromOrigin, toOrigin);
    if (url === actionParse.action.url) return line;
    return `${indent}${serializeAction({ ...actionParse.action, url })}${suffix}`;
  }

  const assertionParse = parseAssertion(trimmed);
  if (
    !assertionParse.ok ||
    assertionParse.target !== 'page' ||
    assertionParse.matcher !== 'toHaveURL'
  ) {
    return line;
  }
  const first = assertionParse.args[0];
  if (typeof first !== 'string') return line;
  const url = rewriteOriginUrl(first, fromUrl, toUrl, fromOrigin, toOrigin);
  if (url === first) return line;
  const args = [...assertionParse.args];
  args[0] = url;
  const assertion = serializeAssertion({
    target: assertionParse.target,
    negated: assertionParse.negated,
    matcher: assertionParse.matcher,
    args,
  });
  return `${indent}${assertion}${suffix}`;
}

export function rewriteSpecOrigin(spec: string, fromUrl: string, toUrl: string): string {
  const fromOrigin = new URL(fromUrl).origin;
  const toOrigin = new URL(toUrl).origin;
  return spec
    .split('\n')
    .map((line) => rewriteLine(line, fromUrl, toUrl, fromOrigin, toOrigin))
    .join('\n');
}
