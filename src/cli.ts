import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { LlmClient, loadDotEnv } from './llm.js';
import { runRepro, type ReproResult } from './run.js';

interface CliArgs {
  url: string;
  report?: string;
  issue?: string;
  post: boolean;
  out?: string;
  fixedUrl?: string;
}

const ISSUE_PATTERN = /^([\w.-]+)\/([\w.-]+)#(\d+)$/;

function usage(): string {
  return 'Usage: provenbug repro --url <url> (--report <text> | --issue <owner/repo#n>) [--post] [--out dir] [--fixed-url <url>]';
}

function parseArgs(argv: string[]): CliArgs {
  const [command, ...rest] = argv;
  if (command !== 'repro') throw new Error(usage());

  let url = '';
  let report: string | undefined;
  let issue: string | undefined;
  let post = false;
  let out: string | undefined;
  let fixedUrl: string | undefined;

  for (let index = 0; index < rest.length; index++) {
    const token = rest[index]!;
    const eqIndex = token.indexOf('=');
    const flag = eqIndex >= 0 ? token.slice(0, eqIndex) : token;
    const inlineValue = eqIndex >= 0 ? token.slice(eqIndex + 1) : undefined;
    const takeValue = (): string => {
      if (inlineValue !== undefined) return inlineValue;
      const value = rest[++index];
      if (value === undefined) throw new Error(`Missing value for ${flag}\n${usage()}`);
      return value;
    };

    switch (flag) {
      case '--url':
        url = takeValue();
        break;
      case '--report':
        report = takeValue();
        break;
      case '--issue':
        issue = takeValue();
        break;
      case '--out':
        out = takeValue();
        break;
      case '--fixed-url':
        fixedUrl = takeValue();
        break;
      case '--post':
        if (inlineValue !== undefined) throw new Error(`--post does not take a value\n${usage()}`);
        post = true;
        break;
      default:
        throw new Error(`Unknown option ${token}\n${usage()}`);
    }
  }

  if (!url) throw new Error(`--url is required\n${usage()}`);
  if ((report === undefined) === (issue === undefined)) {
    throw new Error(`Provide exactly one of --report or --issue\n${usage()}`);
  }
  if (post && !issue) throw new Error(`--post requires --issue\n${usage()}`);
  if (issue && !ISSUE_PATTERN.test(issue)) {
    throw new Error(`--issue must look like owner/repo#123\n${usage()}`);
  }
  return { url, report, issue, post, out, fixedUrl };
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'provenbug',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

function parseIssueRef(issue: string): { owner: string; repo: string; number: string } {
  const match = issue.match(ISSUE_PATTERN);
  if (!match) throw new Error(`Invalid issue reference: ${issue}`);
  return { owner: match[1]!, repo: match[2]!, number: match[3]! };
}

async function fetchIssue(issue: string): Promise<string> {
  const { owner, repo, number } = parseIssueRef(issue);
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/issues/${number}`, {
    headers: githubHeaders(),
  });
  if (!response.ok) {
    throw new Error(`GitHub API error (${response.status}): ${await response.text()}`);
  }
  const data = (await response.json()) as { title?: string; body?: string | null };
  const report = [data.title, data.body].filter((part): part is string => Boolean(part && part.trim())).join('\n\n');
  if (!report) throw new Error(`Issue ${issue} has no title or body to use as a bug report`);
  return report;
}

function formatStats(result: ReproResult): string {
  const { stats } = result;
  const cost = stats.cost === 0 ? '$0.00' : `$${stats.cost.toFixed(4)}`;
  const models = stats.models.length
    ? stats.models.map((entry) => `${entry.model} (${entry.calls} call${entry.calls === 1 ? '' : 's'})`).join(', ')
    : 'unknown';
  return [
    `- Steps: ${stats.agent.steps} agent, ${stats.verification.steps} verification`,
    `- Seconds: ${stats.agent.seconds} agent, ${stats.verification.seconds} verification`,
    `- Tokens: ${stats.tokens} (${stats.promptTokens} prompt, ${stats.completionTokens} completion)`,
    `- Cost: ${cost}`,
    `- Models: ${models}`,
  ].join('\n');
}

function formatComment(result: ReproResult): string {
  if (result.verdict === 'not_reproduced') {
    const tried = result.tried?.length ? result.tried.map((entry) => `- ${entry}`).join('\n') : '- Explored the page and attempted the reported flow';
    return `## ProvenBug: not reproduced

I could not reproduce this bug from the report.

### What I tried
${tried}

### Missing information
${result.missing ?? 'The report did not provide enough detail to reproduce the issue.'}`;
  }

  const heading = result.verdict === 'proven' ? 'proven' : 'unproven';
  const steps = result.steps.length > 0
    ? result.steps.map((step, index) => `${index + 1}. \`${step.code}\``).join('\n')
    : 'No recorded steps.';
  const verification = result.verification
    ? result.verification.runs
        .map((run, index) => `- Run ${index + 1}: ${run.kind}${run.line ? ` (line ${run.line})` : ''}`)
        .join('\n')
    : '';

  return `## ProvenBug: ${heading}

**Expected:** ${result.expected}

**Actual:** ${result.actual}

### Steps
${steps}

### Generated test
\`\`\`ts
${result.spec.trim()}
\`\`\`

### Verification
${verification}${result.fixedBuild ? `\n\n### Fixed build\npasses on fixed build: ${result.fixedBuild.passes ? 'yes' : 'no'}` : ''}

### Stats
${formatStats(result)}`;
}

async function postComment(issue: string, result: ReproResult): Promise<void> {
  const { owner, repo, number } = parseIssueRef(issue);
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/issues/${number}/comments`, {
    method: 'POST',
    headers: { ...githubHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: formatComment(result) }),
  });
  if (!response.ok) {
    throw new Error(`GitHub API error (${response.status}): ${await response.text()}`);
  }
  const data = (await response.json()) as { html_url?: string };
  if (data.html_url) console.log(`Posted comment: ${data.html_url}`);
}

async function writeArtifacts(dir: string, result: ReproResult): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  if (result.spec) {
    await writeFile(path.join(dir, 'repro.spec.ts'), result.spec, 'utf8');
  }
  const prefix = 'data:image/png;base64,';
  if (result.screenshot.startsWith(prefix)) {
    await writeFile(path.join(dir, 'screenshot.png'), Buffer.from(result.screenshot.slice(prefix.length), 'base64'));
  }
}

function printResult(result: ReproResult, out?: string): void {
  console.log(`Verdict: ${result.verdict}`);
  if (result.expected) console.log(`Expected: ${result.expected}`);
  if (result.actual) console.log(`Actual: ${result.actual}`);
  if (result.missing) console.log(`Missing: ${result.missing}`);
  if (result.fixedBuild) {
    console.log(`passes on fixed build: ${result.fixedBuild.passes ? 'yes' : 'no'}`);
  }
  if (result.spec) {
    console.log('');
    console.log(result.spec.trim());
  }
  console.log('');
  console.log(formatStats(result));
  if (out) console.log(`Artifacts written to ${out}`);
}

async function main(): Promise<void> {
  loadDotEnv();
  const args = parseArgs(process.argv.slice(2));
  const report = args.report ?? (await fetchIssue(args.issue!));
  const llm = new LlmClient();
  const result = await runRepro({ url: args.url, report, llm, fixedUrl: args.fixedUrl });
  if (args.out) await writeArtifacts(args.out, result);
  if (args.post && args.issue) await postComment(args.issue, result);
  printResult(result, args.out);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
