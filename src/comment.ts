import type { ReproResult } from './run.js';
import type { RunOutcome } from './verify.js';

function startUrlFromSpec(spec: string): string | undefined {
  const match = /page\.goto\('((?:\\.|[^'])*)'\)/.exec(spec);
  if (!match?.[1]) return undefined;
  return match[1].replace(/\\(['\\])/g, '$1');
}

function plainSteps(result: ReproResult): string[] {
  const steps: string[] = [];
  const first = result.steps[0];
  if (first?.type === 'goto') {
    steps.push(first.description);
  } else {
    const startUrl = startUrlFromSpec(result.spec);
    if (startUrl) steps.push(`Open ${startUrl}`);
  }
  for (const step of result.steps) {
    if (step === first && first?.type === 'goto') continue;
    steps.push(step.description);
  }
  return steps;
}

function runStatus(run: RunOutcome): string {
  switch (run.kind) {
    case 'assertion':
      return 'failed on the final assertion';
    case 'passed':
      return 'passed';
    case 'broken':
      return 'failed on a broken selector or assertion';
    case 'earlier':
      return 'failed before the final assertion';
    default:
      return 'failed';
  }
}

function runLines(result: ReproResult): string[] {
  const runs = result.verification?.runs ?? [];
  const lines = runs.map((run, index) => {
    const duration = typeof run.durationMs === 'number' ? ` (${(run.durationMs / 1000).toFixed(2)}s)` : '';
    return `- Run ${index + 1}: ${runStatus(run)}${duration}`;
  });
  if (result.fixedBuild) {
    lines.push(`- passes on the fixed build: ${result.fixedBuild.passes ? 'yes' : 'no'}`);
  }
  return lines;
}

function modelNames(result: ReproResult): string {
  const names = (result.stats.models ?? []).map((entry) => entry.model).filter(Boolean);
  if (names.length > 0) return [...new Set(names)].join(', ');
  return result.stats.model || 'unknown';
}

function footer(result: ReproResult): string {
  return `Reproduced by ProvenBug in ${result.stats.seconds.toFixed(1)}s using ${modelNames(result)} via Fireworks Nexus`;
}

export function formatComment(result: ReproResult): string {
  if (result.verdict === 'not_reproduced') {
    const tried = result.tried?.length
      ? result.tried.map((entry) => `- ${entry}`).join('\n')
      : '- Explored the page and attempted the reported flow';
    const missing = result.missing?.trim() || 'The report did not provide enough detail to reproduce the issue.';
    return `### ProvenBug: could not reproduce

Thanks for the report. I followed it in a real browser, but the page behaved correctly, so I could not confirm this bug automatically.

**What I tried**
${tried}

**What would help**
It would help a lot if you could share a bit more detail: ${missing}

---

${footer(result)}`;
  }

  const header = result.verdict === 'proven' ? '### ProvenBug: reproduced' : '### ProvenBug: reproduction unproven';
  const steps = plainSteps(result);
  const numbered = steps.length > 0 ? steps.map((step, index) => `${index + 1}. ${step}`).join('\n') : 'No steps recorded.';
  const runs = runLines(result);
  const spec = result.spec.trim();
  return `${header}

**Expected:** ${result.expected}

**Actual:** ${result.actual}

### Steps to reproduce
${numbered}

<details open>
<summary>Generated Playwright test</summary>

\`\`\`ts
${spec}
\`\`\`

</details>

### Verification
${runs.length > 0 ? runs.join('\n') : '- No verification runs recorded.'}

Run it with \`npx playwright test repro.spec.ts\`.

---

${footer(result)}`;
}
