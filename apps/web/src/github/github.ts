/**
 * Minimal read-only GitHub REST client for fine-grained personal access tokens (ADR-0011).
 * The REST API accepts CORS requests, so the browser calls it directly; no backend.
 */

const API = 'https://api.github.com';
/** Pages of 100 repositories (enough for a personal or work account). */
const MAX_PAGES = 3;

export interface GitHubRepo {
  id: number;
  fullName: string;
  description: string;
  private: boolean;
  url: string;
  defaultBranch: string;
  /** ISO timestamp of the last push (null for empty repos). */
  pushedAt: string | null;
  language: string | null;
}

export interface GitHubAccount {
  login: string;
  name: string | null;
  repos: GitHubRepo[];
}

export class GitHubError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
  }
}

/** Fine-grained (github_pat_…) or classic (ghp_…) token, without spaces. */
export function looksLikeToken(token: string): boolean {
  return /^(github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,})$/.test(token.trim());
}

async function get(path: string, token: string, fetcher: typeof fetch): Promise<unknown> {
  const res = await fetcher(`${API}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (res.status === 401) throw new GitHubError(401, 'Token inválido ou expirado.');
  if (res.status === 403) {
    throw new GitHubError(403, 'Acesso negado (limite de uso ou token sem permissão de leitura).');
  }
  if (!res.ok) throw new GitHubError(res.status, `GitHub respondeu ${res.status}.`);
  return res.json();
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Keeps only http(s) GitHub links. */
function safeUrl(v: unknown): string {
  const s = str(v);
  return s && /^https:\/\/github\.com\/\S+$/.test(s) ? s : 'https://github.com';
}

export function toRepo(raw: Record<string, unknown>): GitHubRepo | null {
  const fullName = str(raw.full_name);
  if (typeof raw.id !== 'number' || !fullName) return null;
  return {
    id: raw.id,
    fullName,
    description: (str(raw.description) ?? '').slice(0, 200),
    private: raw.private === true,
    url: safeUrl(raw.html_url),
    defaultBranch: str(raw.default_branch) ?? 'main',
    pushedAt: str(raw.pushed_at),
    language: str(raw.language),
  };
}

/** Reads the account behind a token and the repositories it can see (most recent first). */
export async function readAccount(
  token: string,
  fetcher: typeof fetch = fetch,
): Promise<GitHubAccount> {
  const user = (await get('/user', token, fetcher)) as Record<string, unknown>;
  const login = str(user.login);
  if (!login) throw new GitHubError(0, 'Resposta inesperada do GitHub.');
  const repos: GitHubRepo[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = (await get(
      `/user/repos?per_page=100&sort=pushed&page=${page}`,
      token,
      fetcher,
    )) as unknown;
    if (!Array.isArray(batch)) break;
    for (const r of batch) {
      const repo = typeof r === 'object' && r ? toRepo(r as Record<string, unknown>) : null;
      if (repo) repos.push(repo);
    }
    if (batch.length < 100) break;
  }
  return { login, name: str(user.name), repos };
}
