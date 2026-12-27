import { type FloorId, PROJECT_FLOOR_IDS } from '@empresa/core';
import { create } from 'zustand';
import { type RunnerGitHubAccount, readGitHubAccount } from '../runner/runner-api.ts';
import { runnerAuth, useRunnerStore } from '../runner/runner-store.ts';
import { floorVault } from '../vault/vault.ts';
import { FLOORS } from '../world3d/floors.ts';
import { type GitHubRepo, looksLikeToken, readAccount } from './github.ts';

export type GitHubStatus = 'disconnected' | 'connecting' | 'connected' | 'syncing' | 'error';

/** What the UI sees. The token itself never leaves the floor's vault. */
export interface GitHubConnection {
  status: GitHubStatus;
  login: string | null;
  repos: GitHubRepo[];
  lastSync: number | null;
  error: string | null;
  /** 'runner': read with the token in the runner's .env (no token in the browser). */
  via: 'runner' | 'token' | null;
}

type Saved = {
  login: string;
  repos: GitHubRepo[];
  lastSync: number | null;
  via?: 'runner' | 'token';
};

const TOKEN = 'github.token';
const ACCOUNT = 'github.account';

const empty = (): GitHubConnection => ({
  status: 'disconnected',
  login: null,
  repos: [],
  lastSync: null,
  error: null,
  via: null,
});

function load(): Record<FloorId, GitHubConnection> {
  const out = {} as Record<FloorId, GitHubConnection>;
  for (const f of FLOORS) {
    const vault = floorVault(f.id);
    const saved = vault.get<Saved>(ACCOUNT);
    const via = saved?.via === 'runner' ? 'runner' : vault.get<string>(TOKEN) ? 'token' : null;
    out[f.id] = saved && via ? { ...empty(), ...saved, via, status: 'connected' } : empty();
  }
  return out;
}

/** One GitHub account per floor: personal/freelance on floor 1, work on floor 2. */
export const useGitHubStore = create<Record<FloorId, GitHubConnection>>(() => load());

function patch(floorId: FloorId, change: Partial<GitHubConnection>) {
  useGitHubStore.setState(
    (s) => ({ [floorId]: { ...s[floorId], ...change } }) as Record<FloorId, GitHubConnection>,
  );
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Erro desconhecido.');

async function refresh(floorId: FloorId, token: string): Promise<void> {
  const account = await readAccount(token);
  const vault = floorVault(floorId);
  const lastSync = Date.now();
  vault.set(TOKEN, token);
  vault.set(ACCOUNT, {
    login: account.login,
    repos: account.repos,
    lastSync,
    via: 'token',
  } satisfies Saved);
  patch(floorId, {
    via: 'token',
    status: 'connected',
    login: account.login,
    repos: account.repos,
    lastSync,
    error: null,
  });
}

/** Validates the token against GitHub and, if it works, stores it in that floor's vault. */
export async function connectGitHub(floorId: FloorId, token: string): Promise<boolean> {
  const clean = token.trim();
  if (!looksLikeToken(clean)) {
    patch(floorId, { status: 'error', error: 'Isso não parece um token do GitHub.' });
    return false;
  }
  patch(floorId, { status: 'connecting', error: null });
  try {
    await refresh(floorId, clean);
    return true;
  } catch (e) {
    patch(floorId, { ...empty(), status: 'error', error: message(e) });
    return false;
  }
}

/** Runner repo → the browser's shape (the runner may omit ids and links). */
export function fromRunner(repos: RunnerGitHubAccount['repos']): GitHubRepo[] {
  if (!Array.isArray(repos)) throw new Error('resposta inesperada do runner');
  return repos.map((r, i) => ({
    id: r.id ?? -(i + 1),
    fullName: r.fullName,
    description: (r.description ?? '').slice(0, 200),
    private: r.private,
    url:
      r.url && /^https:\/\/github\.com\/\S+$/.test(r.url)
        ? r.url
        : `https://github.com/${r.fullName}`,
    defaultBranch: r.defaultBranch ?? 'main',
    pushedAt: r.pushedAt,
    language: r.language,
  }));
}

/**
 * Reads the floor's account through the runner, which keeps the token in its .env. On
 * success any token once pasted in this browser is forgotten: it is not needed any more.
 * Returns false when the runner is not connected or has no token for the floor.
 */
export async function syncGitHubFromRunner(floorId: FloorId): Promise<boolean> {
  const auth = runnerAuth();
  if (!auth) return false;
  const before = useGitHubStore.getState()[floorId];
  patch(floorId, { status: 'syncing', error: null });
  try {
    const account = await readGitHubAccount(auth.url, auth.token, floorId);
    const vault = floorVault(floorId);
    const lastSync = Date.now();
    const repos = fromRunner(account.repos);
    vault.remove(TOKEN);
    vault.set(ACCOUNT, { login: account.login, repos, lastSync, via: 'runner' } satisfies Saved);
    patch(floorId, {
      status: 'connected',
      via: 'runner',
      login: account.login,
      repos,
      lastSync,
      error: null,
    });
    return true;
  } catch (e) {
    // No token for this floor in the runner's .env: keep whatever the floor had.
    if (/sem token/.test(message(e))) patch(floorId, before);
    else {
      patch(floorId, {
        status: before.login ? 'connected' : 'error',
        error: `Runner: ${message(e)}`,
      });
    }
    return false;
  }
}

export async function syncGitHub(floorId: FloorId): Promise<void> {
  if (runnerAuth() && (await syncGitHubFromRunner(floorId))) return;
  const token = floorVault(floorId).get<string>(TOKEN);
  if (!token) return;
  patch(floorId, { status: 'syncing', error: null });
  try {
    await refresh(floorId, token);
  } catch (e) {
    patch(floorId, { status: 'error', error: message(e) });
  }
}

/** With the runner connected, the project floors' GitHub comes from it (on load and on connect). */
let lastRunner: string | null = null;
export function followRunnerGitHub(): () => void {
  const run = (url: string | null) => {
    if (!url || url === lastRunner) return;
    lastRunner = url;
    for (const f of PROJECT_FLOOR_IDS) void syncGitHubFromRunner(f);
  };
  run(useRunnerStore.getState().url);
  return useRunnerStore.subscribe((s) => run(s.url));
}

/** Forgets the token and the cached repository list of that floor only. */
export function disconnectGitHub(floorId: FloorId): void {
  const vault = floorVault(floorId);
  vault.remove(TOKEN);
  vault.remove(ACCOUNT);
  patch(floorId, empty());
}
