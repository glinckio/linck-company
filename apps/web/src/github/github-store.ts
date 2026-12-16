import type { FloorId } from '@empresa/core';
import { create } from 'zustand';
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
}

type Saved = { login: string; repos: GitHubRepo[]; lastSync: number | null };

const TOKEN = 'github.token';
const ACCOUNT = 'github.account';

const empty = (): GitHubConnection => ({
  status: 'disconnected',
  login: null,
  repos: [],
  lastSync: null,
  error: null,
});

function load(): Record<FloorId, GitHubConnection> {
  const out = {} as Record<FloorId, GitHubConnection>;
  for (const f of FLOORS) {
    const vault = floorVault(f.id);
    const saved = vault.get<Saved>(ACCOUNT);
    out[f.id] =
      saved && vault.get<string>(TOKEN) ? { ...empty(), ...saved, status: 'connected' } : empty();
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
  vault.set(ACCOUNT, { login: account.login, repos: account.repos, lastSync } satisfies Saved);
  patch(floorId, {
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

export async function syncGitHub(floorId: FloorId): Promise<void> {
  const token = floorVault(floorId).get<string>(TOKEN);
  if (!token) return;
  patch(floorId, { status: 'syncing', error: null });
  try {
    await refresh(floorId, token);
  } catch (e) {
    patch(floorId, { status: 'error', error: message(e) });
  }
}

/** Forgets the token and the cached repository list of that floor only. */
export function disconnectGitHub(floorId: FloorId): void {
  const vault = floorVault(floorId);
  vault.remove(TOKEN);
  vault.remove(ACCOUNT);
  patch(floorId, empty());
}
