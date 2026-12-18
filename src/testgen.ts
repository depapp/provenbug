import { parseAssertion, serializeAction, serializeString } from './assertion.js';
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

export function rewriteSpecOrigin(spec: string, fromUrl: string, toUrl: string): string {
  const fromOrigin = new URL(fromUrl).origin;
  const toOrigin = new URL(toUrl).origin;
  const escapedFromUrl = fromUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactUrl = new RegExp(`${escapedFromUrl}(?=['"\`])`, 'g');
  const withFixedUrl = spec.replace(exactUrl, () => toUrl);
  return withFixedUrl.split(fromOrigin).join(toOrigin);
}
