import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeRunnerUrl } from './runner-api.ts';
import { connectRunner, disconnectRunner, refreshLedger, useRunnerStore } from './runner-store.ts';

const TOKEN = 'r'.repeat(40);
const LEDGER = {
  since: '2026-11-16T00:00:00Z',
  until: '2026-12-16T00:00:00Z',
  estimate: true,
  currency: 'USD',
  totals: {
    runs: 2,
    runsWithoutUsage: 0,
    inputTokens: 10,
    outputTokens: 5,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    costUsd: 0.5,
  },
  byFloor: [],
  byAgent: [],
  byDay: [],
  byModel: [],
};

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

describe('runner address', () => {
  it('accepts https anywhere and http only on localhost', () => {
    expect(normalizeRunnerUrl(' https://runner.exemplo.com/ ')).toBe('https://runner.exemplo.com');
    expect(normalizeRunnerUrl('http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787');
    expect(normalizeRunnerUrl('http://runner.exemplo.com')).toBeNull();
    expect(normalizeRunnerUrl('https://x.com/?token=abc')).toBeNull();
    expect(normalizeRunnerUrl('nada')).toBeNull();
  });
});

describe('runner connection', () => {
  const calls: { url: string; auth: string | null }[] = [];
  let storage: MemoryStorage;

  beforeEach(() => {
    calls.length = 0;
    storage = new MemoryStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string> | undefined)?.authorization ?? null;
      calls.push({ url, auth });
      if (url.endsWith('/health')) return Response.json({ ok: true, engine: 'fake', running: 0 });
      if (auth !== `Bearer ${TOKEN}`) return new Response('{}', { status: 401 });
      return Response.json(LEDGER);
    });
    disconnectRunner();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('connects, keeps the token in the floor-1 vault only, and reads the books', async () => {
    expect(await connectRunner('http://127.0.0.1:8787/', TOKEN)).toBe(true);
    const s = useRunnerStore.getState();
    expect(s.status).toBe('connected');
    expect(s.ledger?.totals.costUsd).toBe(0.5);
    // Health is public; the ledger carries the token in a header, never in the URL.
    expect(calls[0]).toEqual({ url: 'http://127.0.0.1:8787/health', auth: null });
    expect(calls[1]?.url).toMatch(/\/ledger\?days=30&tzOffset=-?\d+$/);
    expect(calls.every((c) => !c.url.includes(TOKEN))).toBe(true);
    expect(JSON.stringify(s)).not.toContain(TOKEN);
    expect(storage.getItem('empresa-virtual/vault/floor.1/runner.connection')).toContain(TOKEN);
    expect(storage.getItem('empresa-virtual/vault/floor.2/runner.connection')).toBeNull();

    await refreshLedger(7);
    expect(calls.at(-1)?.url).toContain('days=7');
    expect(useRunnerStore.getState().days).toBe(7);

    disconnectRunner();
    expect(useRunnerStore.getState().status).toBe('disconnected');
    expect(storage.getItem('empresa-virtual/vault/floor.1/runner.connection')).toBeNull();
  });

  it('refuses a wrong token, a short token and an unsafe address without saving', async () => {
    expect(await connectRunner('http://127.0.0.1:8787', 'x'.repeat(40))).toBe(false);
    expect(useRunnerStore.getState().error).toBe('Token do runner recusado.');
    expect(await connectRunner('http://127.0.0.1:8787', 'curto')).toBe(false);
    expect(await connectRunner('http://runner.exemplo.com', TOKEN)).toBe(false);
    expect(useRunnerStore.getState().error).toContain('https');
    expect(storage.getItem('empresa-virtual/vault/floor.1/runner.connection')).toBeNull();
  });
});
