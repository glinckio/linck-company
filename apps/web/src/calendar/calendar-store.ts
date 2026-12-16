import type { ExternalAgendaSource } from '@empresa/core';
import { create } from 'zustand';
import { simulationHost } from '../bridge/simulation-host.ts';
import { floorVault } from '../vault/vault.ts';
import { syncWindow, toAgendaEntries } from './convert.ts';
import { createGoogleProvider } from './google.ts';
import { createMicrosoftProvider } from './microsoft.ts';
import { type CalendarProvider, NeedsReconnect } from './types.ts';
import { simMinuteOf } from './wall-clock.ts';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'syncing' | 'error';

export interface Connection {
  status: ConnectionStatus;
  account: string | null;
  /** Real time (ms) of the last successful sync. */
  lastSync: number | null;
  error: string | null;
}

type Connections = Record<ExternalAgendaSource, Connection>;

/**
 * The agendas belong to the receptionist, who works on floor 1: personal Google and the
 * work Teams calendar both live in floor 1's vault (ADR-0011).
 */
const vault = floorVault('floor.1');
const VAULT_KEY = 'calendars';
/** Phase 4.1 kept the connections outside any vault. */
const LEGACY_KEY = 'empresa-virtual/calendars';
const AUTO_SYNC_MS = 15 * 60_000;

const env = import.meta.env;
export const PROVIDERS: Record<ExternalAgendaSource, CalendarProvider> = {
  GOOGLE: createGoogleProvider(env.VITE_GOOGLE_CLIENT_ID || undefined),
  MICROSOFT: createMicrosoftProvider(
    env.VITE_MS_CLIENT_ID || undefined,
    env.VITE_MS_TENANT || 'common',
  ),
};

const empty = (): Connection => ({
  status: 'disconnected',
  account: null,
  lastSync: null,
  error: null,
});

function load(): Connections {
  const base: Connections = { GOOGLE: empty(), MICROSOFT: empty() };
  try {
    type Saved = Partial<
      Record<ExternalAgendaSource, { account: string; lastSync: number | null }>
    >;
    let raw = vault.get<Saved>(VAULT_KEY);
    if (!raw && typeof localStorage !== 'undefined') {
      raw = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? 'null') as Saved | null;
      if (raw) vault.set(VAULT_KEY, raw);
      localStorage.removeItem(LEGACY_KEY);
    }
    raw ??= {};
    for (const source of ['GOOGLE', 'MICROSOFT'] as const) {
      const saved = raw[source];
      if (saved?.account) {
        base[source] = { ...empty(), status: 'connected', ...saved };
      }
    }
  } catch {
    // ignore corrupt preferences
  }
  return base;
}

/** Calendar connections (UI state; events themselves live in the simulation's agenda). */
export const useCalendarStore = create<Connections>(() => load());

function patch(source: ExternalAgendaSource, change: Partial<Connection>) {
  useCalendarStore.setState((s) => ({ [source]: { ...s[source], ...change } }) as Connections);
  const s = useCalendarStore.getState();
  const persisted: Partial<Record<ExternalAgendaSource, unknown>> = {};
  for (const k of ['GOOGLE', 'MICROSOFT'] as const) {
    if (s[k].account) persisted[k] = { account: s[k].account, lastSync: s[k].lastSync };
  }
  vault.set(VAULT_KEY, persisted);
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Erro desconhecido.');

export async function connectCalendar(source: ExternalAgendaSource): Promise<void> {
  patch(source, { status: 'connecting', error: null });
  try {
    const account = await PROVIDERS[source].connect();
    patch(source, { account });
    await syncCalendar(source, true);
  } catch (e) {
    patch(source, { status: 'error', error: message(e) });
  }
}

/** Reads the real calendar and mirrors it into the director's agenda. */
export async function syncCalendar(
  source: ExternalAgendaSource,
  interactive: boolean,
): Promise<void> {
  const conn = useCalendarStore.getState()[source];
  if (!conn.account) return;
  patch(source, { status: 'syncing', error: null });
  try {
    const { from, to } = syncWindow(new Date());
    const events = await PROVIDERS[source].fetchEvents(from, to, interactive);
    const { startDate } = simulationHost.engine.getState();
    const r = simulationHost.dispatch({
      type: 'SyncExternalAgenda',
      source,
      fromMinute: simMinuteOf(startDate, from),
      toMinute: simMinuteOf(startDate, to),
      items: toAgendaEntries(startDate, events),
    });
    if (!r.ok) throw new Error(`Agenda recusada (${r.error.code}).`);
    patch(source, { status: 'connected', lastSync: Date.now() });
  } catch (e) {
    patch(source, {
      status: e instanceof NeedsReconnect ? 'connected' : 'error',
      error: message(e),
    });
  }
}

export async function disconnectCalendar(source: ExternalAgendaSource): Promise<void> {
  await PROVIDERS[source].disconnect().catch(() => undefined);
  simulationHost.dispatch({ type: 'RemoveAgendaSource', source });
  patch(source, { ...empty() });
}

let autoSync: ReturnType<typeof setInterval> | null = null;
/** Background refresh of connected calendars (silent: never opens a popup). */
export function startCalendarAutoSync(): void {
  if (autoSync) return;
  const run = () => {
    for (const source of ['GOOGLE', 'MICROSOFT'] as const) {
      const c = useCalendarStore.getState()[source];
      if (c.account && c.status !== 'syncing' && c.status !== 'connecting') {
        void syncCalendar(source, false);
      }
    }
  };
  setTimeout(run, 3000);
  autoSync = setInterval(run, AUTO_SYNC_MS);
}
