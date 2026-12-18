import { parseAssertion } from './assertion.js';
import { jsString, type ActionRecord } from './browser.js';

export interface GenerateSpecOptions {
  steps: ActionRecord[];
  assertion: string;
  url?: string;
  startUrl?: string;
  title?: string;
}

function testTitle(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' ');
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
    if (!first || first.type !== 'goto') {
      throw new Error('generateSpec requires a start URL');
    }
    const match = /page\.goto\('((?:\\.|[^'])*)'\)/.exec(first.code);
    if (!first.url && !match?.[1]) {
      throw new Error('generateSpec requires a start URL');
    }
    startUrl = first.url ?? match![1]!.replace(/\\(['\\])/g, '$1');
    steps = steps.slice(1);
  }
  const lines = [
    "import { test, expect } from '@playwright/test';",
    '',
    `test('${title}', async ({ page }) => {`,
    `  await page.goto(${jsString(startUrl)})`,
    ...steps.map((step) => `  ${step.code}`),
    `  ${assertion}`,
    '});',
    '',
  ];
  return lines.join('\n');
}

export function rewriteSpecOrigin(spec: string, fromUrl: string, toUrl: string): string {
  const fromOrigin = new URL(fromUrl).origin;
  const toOrigin = new URL(toUrl).origin;
  const escapedFromUrl = fromUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactUrl = new RegExp(`${escapedFromUrl}(?=['"\`])`, 'g');
  const withFixedUrl = spec.replace(exactUrl, () => toUrl);
  return withFixedUrl.split(fromOrigin).join(toOrigin);
}
