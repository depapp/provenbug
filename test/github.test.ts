import { describe, expect, it } from 'vitest';
import {
  GitHubRateLimitError,
  checkPostPermission,
  fetchGitHubIssue,
  parseAllowList,
  parseIssueRef,
  postGitHubComment,
} from '../src/github.js';

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

describe('parseIssueRef', () => {
  it('accepts owner/repo#number and github.com issue URLs', () => {
    expect(parseIssueRef('tastejs/todomvc#1869')).toEqual({
      owner: 'tastejs',
      repo: 'todomvc',
      number: 1869,
      canonical: 'tastejs/todomvc#1869',
    });
    expect(parseIssueRef('https://github.com/tastejs/todomvc/issues/1736')).toEqual({
      owner: 'tastejs',
      repo: 'todomvc',
      number: 1736,
      canonical: 'tastejs/todomvc#1736',
    });
    expect(parseIssueRef('https://github.com/tastejs/todomvc/issues/1736/')).toMatchObject({
      owner: 'tastejs',
      number: 1736,
    });
  });

  it('rejects malformed references', () => {
    expect(parseIssueRef('tastejs/todomvc')).toBeNull();
    expect(parseIssueRef('https://github.com/tastejs/todomvc/pull/1')).toBeNull();
    expect(parseIssueRef('tastejs/todomvc#0')).toBeNull();
  });
});

describe('fetchGitHubIssue', () => {
  it('fetches issue details and builds the report from title and body', async () => {
    const requests: Array<{ url: string; headers: HeadersInit | undefined }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), headers: init?.headers });
      return jsonResponse({
        title: 'jQuery: filter resets',
        body: 'Steps here',
        user: { login: 'ugitch', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
        created_at: '2018-03-27T10:49:54Z',
        labels: [{ name: 'bug' }, 'help wanted'],
        state: 'closed',
        html_url: 'https://github.com/tastejs/todomvc/issues/1869',
      });
    }) as typeof fetch;

    const issue = await fetchGitHubIssue('tastejs/todomvc#1869', { token: 'secret', fetchImpl });

    expect(requests[0]?.url).toBe('https://api.github.com/repos/tastejs/todomvc/issues/1869');
    expect((requests[0]?.headers as Record<string, string>).Authorization).toBe('Bearer secret');
    expect(issue).toMatchObject({
      owner: 'tastejs',
      repo: 'todomvc',
      number: 1869,
      ref: 'tastejs/todomvc#1869',
      title: 'jQuery: filter resets',
      body: 'Steps here',
      report: 'jQuery: filter resets\n\nSteps here',
      authorLogin: 'ugitch',
      authorAvatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4',
      createdAt: '2018-03-27T10:49:54Z',
      labels: ['bug', 'help wanted'],
      state: 'closed',
      htmlUrl: 'https://github.com/tastejs/todomvc/issues/1869',
    });
  });

  it('throws a clear error on GitHub rate limits', async () => {
    const fetchImpl = (async () =>
      jsonResponse(
        { message: 'API rate limit exceeded' },
        {
          status: 403,
          headers: { 'Content-Type': 'application/json', 'x-ratelimit-remaining': '0' },
        },
      )) as typeof fetch;
    try {
      await fetchGitHubIssue('tastejs/todomvc#1', { fetchImpl });
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(GitHubRateLimitError);
      expect((error as Error).message).toContain('rate limit');
      expect((error as Error).message).toContain('GITHUB_TOKEN');
    }
  });

  it('reports other GitHub API failures', async () => {
    const fetchImpl = (async () =>
      new Response('Not Found', { status: 404 })) as typeof fetch;
    await expect(fetchGitHubIssue('tastejs/todomvc#999999', { fetchImpl })).rejects.toThrow(
      'GitHub API error (404): Not Found',
    );
  });
});

describe('posting permissions', () => {
  it('parses a comma-separated allow list', () => {
    expect([...parseAllowList(' Tastejs/TodoMVC , demo/shop,, ')]).toEqual(['tastejs/todomvc', 'demo/shop']);
  });

  it('refuses unless the repo is allow-listed and a token is available', () => {
    expect(checkPostPermission({ owner: 'tastejs', repo: 'todomvc' }, { allowList: '', token: 't' })).toMatchObject({
      allowed: false,
    });
    const denied = checkPostPermission(
      { owner: 'tastejs', repo: 'todomvc' },
      { allowList: 'other/repo', token: 't' },
    );
    expect(denied.allowed).toBe(false);
    expect(denied.reason).toContain('PROVENBUG_POST_ALLOW');
    const noToken = checkPostPermission(
      { owner: 'tastejs', repo: 'todomvc' },
      { allowList: 'tastejs/todomvc', token: '' },
    );
    expect(noToken.allowed).toBe(false);
    expect(noToken.reason).toContain('GITHUB_TOKEN');
    expect(
      checkPostPermission({ owner: 'tastejs', repo: 'todomvc' }, { allowList: 'tastejs/todomvc', token: 't' }),
    ).toEqual({ allowed: true });
  });
});

describe('postGitHubComment', () => {
  it('posts the comment body to the issue comments endpoint', async () => {
    let captured: { url: string; init?: RequestInit } | undefined;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured = { url: String(input), init };
      return jsonResponse({ html_url: 'https://github.com/tastejs/todomvc/issues/1#issuecomment-9' }, { status: 201 });
    }) as typeof fetch;
    const posted = await postGitHubComment('tastejs/todomvc#1', '### ProvenBug: reproduced', {
      token: 'secret',
      fetchImpl,
    });
    expect(posted.htmlUrl).toBe('https://github.com/tastejs/todomvc/issues/1#issuecomment-9');
    expect(captured?.url).toBe('https://api.github.com/repos/tastejs/todomvc/issues/1/comments');
    expect(captured?.init?.method).toBe('POST');
    expect(JSON.parse(String(captured?.init?.body))).toEqual({ body: '### ProvenBug: reproduced' });
    expect((captured?.init?.headers as Record<string, string>).Authorization).toBe('Bearer secret');
  });

  it('refuses without a token', async () => {
    await expect(
      postGitHubComment('tastejs/todomvc#1', 'body', { token: '' }),
    ).rejects.toThrow('GITHUB_TOKEN');
  });
});
