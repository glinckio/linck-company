import { describe, expect, it } from 'vitest';
import { GitHubError, looksLikeToken, readAccount, toRepo } from './github.ts';

const TOKEN = `github_pat_${'a'.repeat(30)}`;

function fakeFetch(routes: Record<string, { status?: number; body: unknown }>) {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: init?.headers as Record<string, string> });
    const path = url.replace('https://api.github.com', '');
    const route = routes[path];
    if (!route) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(route.body), { status: route.status ?? 200 });
  }) as typeof fetch;
  return { fetcher, calls };
}

const repo = (id: number, name: string) => ({
  id,
  full_name: name,
  description: 'desc',
  private: true,
  html_url: `https://github.com/${name}`,
  default_branch: 'main',
  pushed_at: '2026-12-01T10:00:00Z',
  language: 'TypeScript',
});

describe('GitHub client', () => {
  it('recognizes fine-grained and classic tokens only', () => {
    expect(looksLikeToken(TOKEN)).toBe(true);
    expect(looksLikeToken(`ghp_${'b'.repeat(36)}`)).toBe(true);
    expect(looksLikeToken('senha123')).toBe(false);
    expect(looksLikeToken(`github_pat_${'a'.repeat(30)} extra`)).toBe(false);
  });

  it('reads the account and its repositories with a bearer token', async () => {
    const { fetcher, calls } = fakeFetch({
      '/user': { body: { login: 'gabriel', name: 'Gabriel' } },
      '/user/repos?per_page=100&sort=pushed&page=1': {
        body: [repo(1, 'gabriel/freela-site'), repo(2, 'gabriel/app')],
      },
    });
    const account = await readAccount(TOKEN, fetcher);
    expect(account.login).toBe('gabriel');
    expect(account.repos.map((r) => r.fullName)).toEqual(['gabriel/freela-site', 'gabriel/app']);
    expect(calls[0]?.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(calls[0]?.headers['X-GitHub-Api-Version']).toBe('2022-11-28');
    expect(calls).toHaveLength(2); // a short page ends the listing
  });

  it('reports an invalid token', async () => {
    const { fetcher } = fakeFetch({ '/user': { status: 401, body: {} } });
    await expect(readAccount(TOKEN, fetcher)).rejects.toBeInstanceOf(GitHubError);
  });

  it('drops malformed repositories and non-GitHub links', () => {
    expect(toRepo({ full_name: 'x' })).toBeNull();
    const r = toRepo({ ...repo(3, 'a/b'), html_url: 'javascript:alert(1)' });
    expect(r?.url).toBe('https://github.com');
  });
});
