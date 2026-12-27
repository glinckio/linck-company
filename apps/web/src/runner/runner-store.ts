import { create } from 'zustand';
import { floorVault } from '../vault/vault.ts';
import {
  type Ledger,
  normalizeRunnerUrl,
  RunnerError,
  readHealth,
  readLedger,
} from './runner-api.ts';

export type RunnerStatus = 'disconnected' | 'connecting' | 'connected' | 'syncing' | 'error';

/** What the UI sees. The token stays in the vault. */
export interface RunnerConnection {
  status: RunnerStatus;
  url: string | null;
  engine: string | null;
  days: number;
  ledger: Ledger | null;
  lastSync: number | null;
  error: string | null;
}

export const LEDGER_PERIODS = [7, 30, 90] as const;
/** Local runner by default; a published build points at its own (VITE_RUNNER_URL). */
export const DEFAULT_RUNNER_URL: string =
  (import.meta.env.VITE_RUNNER_URL as string | undefined) || 'http://127.0.0.1:8787';

// One runner serves both floors; its connection lives with the accountant, on floor 1.
const vault = () => floorVault('floor.1');
const KEY = 'runner.connection';
type Saved = { url: string; token: string };

function initial(): RunnerConnection {
  const saved = vault().get<Saved>(KEY);
  return {
    status: saved ? 'connected' : 'disconnected',
    url: saved?.url ?? null,
    engine: null,
    days: 30,
    ledger: null,
    lastSync: null,
    error: null,
  };
}

export const useRunnerStore = create<RunnerConnection>(() => initial());

const message = (e: unknown) =>
  e instanceof RunnerError ? e.message : 'Não consegui falar com o runner.';

/** Checks the runner, stores the address and token, then reads the books. */
export async function connectRunner(rawUrl: string, rawToken: string): Promise<boolean> {
  const url = normalizeRunnerUrl(rawUrl);
  const token = rawToken.trim();
  if (!url) {
    useRunnerStore.setState({
      status: 'error',
      error: 'Endereço inválido: use https://… (ou http:// só em localhost).',
    });
    return false;
  }
  if (token.length < 32) {
    useRunnerStore.setState({
      status: 'error',
      error: 'O token do runner tem pelo menos 32 caracteres.',
    });
    return false;
  }
  useRunnerStore.setState({ status: 'connecting', error: null });
  try {
    const health = await readHealth(url);
    const ledger = await readLedger(url, token, useRunnerStore.getState().days);
    vault().set(KEY, { url, token } satisfies Saved);
    useRunnerStore.setState({
      status: 'connected',
      url,
      engine: health.engine,
      ledger,
      lastSync: Date.now(),
      error: null,
    });
    return true;
  } catch (e) {
    useRunnerStore.setState({ status: 'error', error: message(e) });
    return false;
  }
}

/** Re-reads the books (optionally for another period). */
export async function refreshLedger(days = useRunnerStore.getState().days): Promise<void> {
  const saved = vault().get<Saved>(KEY);
  if (!saved) return;
  useRunnerStore.setState({ status: 'syncing', days, error: null });
  try {
    const ledger = await readLedger(saved.url, saved.token, days);
    useRunnerStore.setState({ status: 'connected', ledger, lastSync: Date.now() });
  } catch (e) {
    useRunnerStore.setState({ status: 'error', error: message(e) });
  }
}

export function disconnectRunner(): void {
  vault().remove(KEY);
  useRunnerStore.setState({ ...initial(), days: useRunnerStore.getState().days });
}

/** Address and token for calls made elsewhere in the app (team flows). Null when not connected. */
export function runnerAuth(): { url: string; token: string } | null {
  return vault().get<Saved>(KEY);
}
