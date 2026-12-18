export interface ParsedIssueRef {
  owner: string;
  repo: string;
  number: number;
  canonical: string;
}

export interface IssueDetails {
  owner: string;
  repo: string;
  number: number;
  ref: string;
  title: string;
  body: string;
  report: string;
  authorLogin: string;
  authorAvatarUrl: string;
  createdAt: string;
  labels: string[];
  state: string;
  htmlUrl: string;
}

export interface PostingPermission {
  allowed: boolean;
  reason?: string;
}

export class GitHubRateLimitError extends Error {}

const OWNER_REPO_NUMBER = /^([\w.-]+)\/([\w.-]+)#(\d+)$/;
const GITHUB_URL = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)\/?(?:[?#].*)?$/i;

export function parseIssueRef(input: string): ParsedIssueRef | null {
  const value = input.trim();
  const match = OWNER_REPO_NUMBER.exec(value) ?? GITHUB_URL.exec(value);
  if (!match) return null;
  const owner = match[1]!;
  const repo = match[2]!;
  const number = Number(match[3]!);
  if (!Number.isInteger(number) || number <= 0) return null;
  return { owner, repo, number, canonical: `${owner}/${repo}#${number}` };
}

export function githubHeaders(token = process.env.GITHUB_TOKEN): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'provenbug',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function rateLimitMessage(response: Response, bodyText: string): string | null {
  const remaining = response.headers.get('x-ratelimit-remaining');
  const retryAfter = response.headers.get('retry-after');
  const lower = bodyText.toLowerCase();
  const rateLimited =
    (response.status === 403 || response.status === 429) &&
    (remaining === '0' || lower.includes('rate limit') || lower.includes('secondary rate'));
  if (!rateLimited) return null;
  const wait = retryAfter ? ` Try again in ${retryAfter} seconds, or` : '';
  return `GitHub API rate limit exceeded.${wait} set GITHUB_TOKEN to raise the limit.`;
}

export interface FetchIssueOptions {
  token?: string;
  fetchImpl?: typeof fetch;
}

export async function fetchGitHubIssue(ref: string, options: FetchIssueOptions = {}): Promise<IssueDetails> {
  const parsed = parseIssueRef(ref);
  if (!parsed) throw new Error(`Invalid issue reference: ${ref}`);
  const fetchImpl = options.fetchImpl ?? fetch;
  const token = options.token ?? process.env.GITHUB_TOKEN;
  const response = await fetchImpl(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/issues/${parsed.number}`,
    { headers: githubHeaders(token) },
  );
  if (!response.ok) {
    const text = await response.text();
    const limited = rateLimitMessage(response, text);
    if (limited) throw new GitHubRateLimitError(limited);
    throw new Error(`GitHub API error (${response.status}): ${text}`);
  }
  const data = (await response.json()) as {
    title?: string;
    body?: string | null;
    user?: { login?: string; avatar_url?: string } | null;
    created_at?: string;
    labels?: Array<{ name?: string } | string>;
    state?: string;
    html_url?: string;
  };
  const title = data.title?.trim() ?? '';
  const body = data.body ?? '';
  const report = [title, body].filter((part) => part.trim()).join('\n\n');
  if (!report) throw new Error(`Issue ${parsed.canonical} has no title or body to use as a bug report`);
  return {
    owner: parsed.owner,
    repo: parsed.repo,
    number: parsed.number,
    ref: parsed.canonical,
    title,
    body,
    report,
    authorLogin: data.user?.login ?? 'unknown',
    authorAvatarUrl: data.user?.avatar_url ?? '',
    createdAt: data.created_at ?? '',
    labels: (data.labels ?? [])
      .map((label) => (typeof label === 'string' ? label : label.name ?? ''))
      .filter(Boolean),
    state: data.state ?? 'open',
    htmlUrl: data.html_url ?? `https://github.com/${parsed.owner}/${parsed.repo}/issues/${parsed.number}`,
  };
}

export function parseAllowList(value = process.env.PROVENBUG_POST_ALLOW ?? ''): Set<string> {
  return new Set(
    value
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );
}

export interface PostPermissionOptions {
  allowList?: string;
  token?: string;
}

export function checkPostPermission(
  repo: { owner: string; repo: string },
  options: PostPermissionOptions = {},
): PostingPermission {
  const key = `${repo.owner}/${repo.repo}`.toLowerCase();
  const allowList = parseAllowList(options.allowList);
  if (!allowList.has(key)) {
    return {
      allowed: false,
      reason: `Posting to ${repo.owner}/${repo.repo} is disabled: add ${repo.owner}/${repo.repo} to PROVENBUG_POST_ALLOW to allow comments.`,
    };
  }
  const token = options.token ?? process.env.GITHUB_TOKEN;
  if (!token) {
    return { allowed: false, reason: 'Posting requires GITHUB_TOKEN to be set.' };
  }
  return { allowed: true };
}

export interface PostCommentOptions {
  token?: string;
  fetchImpl?: typeof fetch;
}

export async function postGitHubComment(
  ref: string | { owner: string; repo: string; number: number },
  body: string,
  options: PostCommentOptions = {},
): Promise<{ htmlUrl?: string }> {
  const parsed = typeof ref === 'string' ? parseIssueRef(ref) : ref;
  if (!parsed) throw new Error(`Invalid issue reference: ${String(ref)}`);
  const fetchImpl = options.fetchImpl ?? fetch;
  const token = options.token ?? process.env.GITHUB_TOKEN;
  if (!token) throw new Error('Posting requires GITHUB_TOKEN to be set.');
  const response = await fetchImpl(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/issues/${parsed.number}/comments`,
    {
      method: 'POST',
      headers: { ...githubHeaders(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    },
  );
  if (!response.ok) {
    const text = await response.text();
    const limited = rateLimitMessage(response, text);
    if (limited) throw new GitHubRateLimitError(limited);
    throw new Error(`GitHub API error (${response.status}): ${text}`);
  }
  const data = (await response.json()) as { html_url?: string };
  return { htmlUrl: data.html_url };
}
