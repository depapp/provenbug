import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatComment } from './comment.js';
import { checkPostPermission, fetchGitHubIssue, parseIssueRef, postGitHubComment } from './github.js';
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

function usage(): string {
  return 'Usage: provenbug repro --url <url> (--report <text> | --issue <owner/repo#n | github.com issue URL>) [--post] [--out dir] [--fixed-url <url>]';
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
  if (issue && !parseIssueRef(issue)) {
    throw new Error(`--issue must look like owner/repo#123 or a github.com issue URL\n${usage()}`);
  }
  return { url, report, issue, post, out, fixedUrl };
}

function formatStats(result: ReproResult): string {
  const { stats } = result;
  const cost = stats.cost === 0 ? '$0.00' : `$${stats.cost.toFixed(4)}`;
  const models = stats.models.length
    ? stats.models.map((entry) => `${entry.model} (${entry.calls} call${entry.calls === 1 ? '' : 's'})`).join(', ')
    : 'unknown';
  return [
    `- Turns: ${stats.turns} (${stats.actions} browser actions)`,
    `- Seconds: ${stats.agent.seconds} agent, ${stats.verification.seconds} verification`,
    `- Tokens: ${stats.tokens} (${stats.promptTokens} prompt, ${stats.completionTokens} completion)`,
    `- Cost: ${cost}`,
    `- Models: ${models}`,
  ].join('\n');
}

async function postComment(issue: string, result: ReproResult): Promise<void> {
  const parsed = parseIssueRef(issue);
  if (!parsed) throw new Error(`Invalid issue reference: ${issue}`);
  const permission = checkPostPermission(parsed);
  if (!permission.allowed) throw new Error(permission.reason);
  const posted = await postGitHubComment(parsed, formatComment(result));
  if (posted.htmlUrl) console.log(`Posted comment: ${posted.htmlUrl}`);
}

export async function writeArtifacts(dir: string, result: ReproResult): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  if (result.spec) {
    await writeFile(path.join(dir, 'repro.spec.ts'), result.spec, 'utf8');
  } else {
    await rm(path.join(dir, 'repro.spec.ts'), { force: true });
  }
  const prefix = 'data:image/png;base64,';
  if (result.screenshot.startsWith(prefix)) {
    await writeFile(path.join(dir, 'screenshot.png'), Buffer.from(result.screenshot.slice(prefix.length), 'base64'));
  } else {
    await rm(path.join(dir, 'screenshot.png'), { force: true });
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

export async function main(): Promise<void> {
  loadDotEnv();
  const args = parseArgs(process.argv.slice(2));
  const issue = args.issue ? await fetchGitHubIssue(args.issue) : undefined;
  const report = args.report ?? issue!.report;
  const llm = new LlmClient();
  const result = await runRepro({ url: args.url, report, llm, fixedUrl: args.fixedUrl });
  if (args.out) await writeArtifacts(args.out, result);
  if (args.post && args.issue) await postComment(args.issue, result);
  printResult(result, args.out);
}

const isMain =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
