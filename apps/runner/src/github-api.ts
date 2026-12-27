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
  /** Whether the director merged the PR (a plan's next step waits for it). */
  state(repository: string, token: string, number: number): Promise<PullRequestState>;
}

export type PullRequestState = 'OPEN' | 'MERGED' | 'CLOSED';

/** Creating a new project's repository (ADR-0017). The runner calls it; agents never do. */
export interface RepositoryCreator {
  create(
    token: string,
    repo: { name: string; description: string; private: boolean },
  ): Promise<{ fullName: string; url: string }>;
}

/** A repository the floor's token can see (ADR-0022: the project manager counts and names them). */
export interface RepositorySummary {
  fullName: string;
  private: boolean;
  description: string | null;
  language: string | null;
  pushedAt: string | null;
  id?: number;
  url?: string;
  defaultBranch?: string;
}

/** The account behind a floor's token, for the browser's Connections (no token leaves). */
export interface GitHubAccountInfo {
  login: string;
  name: string | null;
  repos: RepositorySummary[];
}

export interface AccountReader {
  account(token: string): Promise<GitHubAccountInfo>;
}

export interface RepositoryLister {
  list(token: string): Promise<RepositorySummary[]>;
}

export class GitHubError extends Error {}

const MAX_LIST_PAGES = 5;

export class GitHubPullRequests
  implements PullRequestHost, RepositoryCreator, RepositoryLister, AccountReader
{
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

  /** Repositories of the token's account, most recently pushed first (up to 500). */
  async list(token: string): Promise<RepositorySummary[]> {
    const out: RepositorySummary[] = [];
    for (let page = 1; page <= MAX_LIST_PAGES; page++) {
      const { status, json } = await this.call(
        token,
        `/user/repos?per_page=100&sort=pushed&page=${page}`,
      );
      if (status !== 200 || !Array.isArray(json)) {
        throw new GitHubError(`não consegui listar os repositórios (HTTP ${status})`);
      }
      for (const r of json as Array<Record<string, unknown>>) {
        if (typeof r.full_name !== 'string') continue;
        out.push({
          fullName: r.full_name,
          private: r.private === true,
          description: typeof r.description === 'string' ? r.description : null,
          language: typeof r.language === 'string' ? r.language : null,
          pushedAt: typeof r.pushed_at === 'string' ? r.pushed_at : null,
          ...(typeof r.id === 'number' ? { id: r.id } : {}),
          ...(typeof r.html_url === 'string' ? { url: r.html_url } : {}),
          ...(typeof r.default_branch === 'string' ? { defaultBranch: r.default_branch } : {}),
        });
      }
      if (json.length < 100) break;
    }
    return out;
  }

  async account(token: string): Promise<GitHubAccountInfo> {
    const { status, json } = await this.call(token, '/user');
    const u = json as { login?: unknown; name?: unknown } | null;
    if (status !== 200 || typeof u?.login !== 'string') {
      throw new GitHubError(`o GitHub recusou o token deste andar (HTTP ${status})`);
    }
    return {
      login: u.login,
      name: typeof u.name === 'string' ? u.name : null,
      repos: await this.list(token),
    };
  }

  async create(
    token: string,
    repo: { name: string; description: string; private: boolean },
  ): Promise<{ fullName: string; url: string }> {
    // auto_init: one commit on the default branch, so the team has a base to branch from.
    const { status, json } = await this.call(token, '/user/repos', {
      method: 'POST',
      body: { ...repo, auto_init: true },
    });
    const r = json as { full_name?: unknown; html_url?: unknown; message?: unknown } | null;
    if (status === 201 && typeof r?.full_name === 'string' && typeof r.html_url === 'string') {
      return { fullName: r.full_name, url: r.html_url };
    }
    if (status === 422) {
      throw new GitHubError(`já existe um repositório chamado ${repo.name} nesta conta`);
    }
    if (status === 401 || status === 403 || status === 404) {
      throw new GitHubError(
        'o token do 1º andar não pode criar repositórios (precisa de Administration: escrita em All repositories)',
      );
    }
    throw new GitHubError(
      redact(
        `o GitHub recusou criar o repositório (HTTP ${status}${typeof r?.message === 'string' ? `: ${r.message}` : ''})`,
        token,
      ),
    );
  }

  async state(repository: string, token: string, number: number): Promise<PullRequestState> {
    const { status, json } = await this.call(token, `/repos/${repository}/pulls/${number}`);
    const pr = json as { state?: unknown; merged?: unknown } | null;
    if (status !== 200 || !pr) {
      throw new GitHubError(`não consegui ler o PR #${number} (HTTP ${status})`);
    }
    if (pr.merged === true) return 'MERGED';
    return pr.state === 'closed' ? 'CLOSED' : 'OPEN';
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
