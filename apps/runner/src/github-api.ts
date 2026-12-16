import { redact } from './git.ts';

/**
 * Opening the team's pull request (ADR-0014, stage 3). Behind an interface so tests use a
 * fake host. The floor's token is used here, server side, never by the agent process.
 */
export interface PullRequestHost {
  defaultBranch(repository: string, token: string): Promise<string>;
  /** Opens the PR, or returns the one already open for this branch. */
  open(
    repository: string,
    token: string,
    pr: { title: string; head: string; base: string; body: string },
  ): Promise<{ url: string; number: number }>;
}

export class GitHubError extends Error {}

export class GitHubPullRequests implements PullRequestHost {
  private readonly apiUrl: string;

  constructor(apiUrl: string) {
    this.apiUrl = apiUrl;
  }

  private async call(
    token: string,
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<{ status: number; json: unknown }> {
    let res: Response;
    try {
      res = await fetch(`${this.apiUrl}${path}`, {
        method: init.method ?? 'GET',
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          'user-agent': 'empresa-virtual-runner',
          ...(init.body ? { 'content-type': 'application/json' } : {}),
        },
        ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      });
    } catch (e) {
      throw new GitHubError(redact(`GitHub fora do ar: ${String(e)}`, token));
    }
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }

  async defaultBranch(repository: string, token: string): Promise<string> {
    const { status, json } = await this.call(token, `/repos/${repository}`);
    const branch = (json as { default_branch?: unknown } | null)?.default_branch;
    if (status !== 200 || typeof branch !== 'string') {
      throw new GitHubError(`não consegui ler o repositório ${repository} (HTTP ${status})`);
    }
    return branch;
  }

  async open(
    repository: string,
    token: string,
    pr: { title: string; head: string; base: string; body: string },
  ): Promise<{ url: string; number: number }> {
    const created = await this.call(token, `/repos/${repository}/pulls`, {
      method: 'POST',
      body: { ...pr, maintainer_can_modify: true },
    });
    const read = (j: unknown) => j as { html_url?: string; number?: number } | null;
    if (created.status === 201 && read(created.json)?.html_url) {
      const j = read(created.json);
      return { url: j?.html_url ?? '', number: j?.number ?? 0 };
    }
    if (created.status === 422) {
      // Already open for this branch (a rerun): reuse it.
      const owner = repository.split('/')[0];
      const list = await this.call(
        token,
        `/repos/${repository}/pulls?state=open&head=${encodeURIComponent(`${owner}:${pr.head}`)}`,
      );
      const first = Array.isArray(list.json) ? read(list.json[0]) : null;
      if (first?.html_url) return { url: first.html_url, number: first.number ?? 0 };
    }
    const message = (created.json as { message?: unknown } | null)?.message;
    throw new GitHubError(
      redact(
        `o GitHub recusou o pull request (HTTP ${created.status}${typeof message === 'string' ? `: ${message}` : ''})`,
        token,
      ),
    );
  }
}
