import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { FAKE_COST_USD, FAKE_USAGE, FakeEngine } from '../src/engine/fake.ts';
import { createRunnerServer } from '../src/http.ts';
import { RunManager } from '../src/manager.ts';
import { RunStore } from '../src/store.ts';
import type { Run, StoredEvent } from '../src/types.ts';
import { API_TOKEN, baseRequest, fakeGitHub, testConfig } from './helpers.ts';

const closers: (() => void)[] = [];
afterEach(() => {
  for (const c of closers.splice(0)) c();
});

async function start(engine = new FakeEngine({ commit: true, delayMs: 100 })) {
  const gh = fakeGitHub();
  const config = testConfig(gh);
  const store = new RunStore(config.dataDir);
  await store.load();
  const manager = new RunManager(config, store, engine);
  const server = createRunnerServer(config, store, manager, engine.name);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  closers.push(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = (path: string, init: RequestInit = {}, token: string | null = API_TOKEN) =>
    fetch(`${base}${path}`, {
      ...init,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        'content-type': 'application/json',
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  return { call, manager, base };
}

describe('runner HTTP API', () => {
  it('health is public and reveals no secrets', async () => {
    const { call } = await start();
    const res = await call('/health', {}, null);
    expect(res.status).toBe(200);
    const body = JSON.stringify(await res.json());
    expect(body).toContain('"ok":true');
    expect(body).not.toContain('ghp_');
  });

  it('everything else needs the bearer token', async () => {
    const { call } = await start();
    expect((await call('/runs', {}, null)).status).toBe(401);
    expect((await call('/runs', {}, 'wrong-token')).status).toBe(401);
    expect((await call('/runs')).status).toBe(200);
  });

  it('validates the request', async () => {
    const { call } = await start();
    const res = await call('/runs', {
      method: 'POST',
      body: JSON.stringify({ ...baseRequest, allowedTools: ['Bash(git push *)'] }),
    });
    expect(res.status).toBe(400);
    const bad = await call('/runs', { method: 'POST', body: '{not json' });
    expect(bad.status).toBe(400);
  });

  it('creates a run, streams its events (SSE) and lists it', async () => {
    const { call } = await start();
    const res = await call('/runs', {
      method: 'POST',
      body: JSON.stringify({ ...baseRequest, push: true }),
    });
    expect(res.status).toBe(202);
    const { run } = (await res.json()) as { run: Run };

    const stream = await call(`/runs/${run.id}/events`, {
      headers: { accept: 'text/event-stream' },
    });
    expect(stream.headers.get('content-type')).toContain('text/event-stream');
    const text = await stream.text(); // ends when the run reaches a final status
    const events = text
      .split('\n')
      .filter((l) => l.startsWith('data: '))
      .map((l) => JSON.parse(l.slice(6)) as StoredEvent);
    expect(events[0]?.event).toEqual({ kind: 'status', status: 'QUEUED' });
    expect(events.at(-1)?.event).toEqual({ kind: 'status', status: 'SUCCEEDED' });

    const one = (await (await call(`/runs/${run.id}`)).json()) as { run: Run };
    expect(one.run.result?.pushedBranch).toBe(run.branch);
    const after = (await (await call(`/runs/${run.id}/events?after=2`)).json()) as {
      events: StoredEvent[];
    };
    expect(after.events.every((e) => e.seq > 2)).toBe(true);
    const list = (await (await call('/runs')).json()) as { runs: Run[] };
    expect(list.runs.map((r) => r.id)).toContain(run.id);
  });

  it('cancels through the API', async () => {
    const { call, manager } = await start(new FakeEngine({ delayMs: 10_000 }));
    const { run } = (await (
      await call('/runs', { method: 'POST', body: JSON.stringify(baseRequest) })
    ).json()) as { run: Run };
    await new Promise((r) => setTimeout(r, 300));
    expect((await call(`/runs/${run.id}/cancel`, { method: 'POST' })).status).toBe(200);
    expect((await manager.settled(run.id))?.status).toBe('CANCELLED');
  });

  it('answers CORS only for allowed origins', async () => {
    const { base } = await start();
    const ok = await fetch(`${base}/runs`, {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:5173' },
    });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    const no = await fetch(`${base}/runs`, {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example' },
    });
    expect(no.status).toBe(403);
    expect(no.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('404s unknown runs', async () => {
    const { call } = await start();
    expect((await call('/runs/run_nope')).status).toBe(404);
  });

  it('serves the ledger with what finished runs spent', async () => {
    const { call, manager } = await start(new FakeEngine({ commit: true }));
    expect((await call('/ledger', {}, null)).status).toBe(401);
    const res = await call('/runs', { method: 'POST', body: JSON.stringify(baseRequest) });
    const { run } = (await res.json()) as { run: Run };
    await manager.settled(run.id);
    const ledger = await (await call('/ledger?days=7&tzOffset=-180')).json();
    expect(ledger).toMatchObject({
      estimate: true,
      currency: 'USD',
      totals: { runs: 1, inputTokens: FAKE_USAGE.inputTokens, costUsd: FAKE_COST_USD },
      byFloor: [{ floorId: 'floor.1', runs: 1 }],
      byAgent: [{ employeeId: baseRequest.employeeId, agentName: baseRequest.agentName }],
      byModel: [{ model: 'fake-model' }],
    });
  });
});
