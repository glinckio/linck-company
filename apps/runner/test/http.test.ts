import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FAKE_COST_USD, FAKE_USAGE, FakeEngine } from '../src/engine/fake.ts';
import { FinanceManager } from '../src/finance/manager.ts';
import { FlowManager } from '../src/flow/manager.ts';
import { FlowStore } from '../src/flow/store.ts';
import { GitHubError, GitHubPullRequests } from '../src/github-api.ts';
import { createRunnerServer } from '../src/http.ts';
import { RunManager } from '../src/manager.ts';
import { MeetingAssistant } from '../src/meeting/assistant.ts';
import { MeetingManager } from '../src/meeting/manager.ts';
import { ElevenLabsTokens } from '../src/meeting/stt.ts';
import { PlanManager } from '../src/plan/manager.ts';
import { PlanStore } from '../src/plan/store.ts';
import { RunStore } from '../src/store.ts';
import type { Run, StoredEvent } from '../src/types.ts';
import { API_TOKEN, baseRequest, fakeGitHub, flowRequest, testConfig } from './helpers.ts';

const closers: (() => void)[] = [];
afterEach(() => {
  for (const c of closers.splice(0)) c();
});

async function start(
  engine = new FakeEngine({ commit: true, delayMs: 100 }),
  env: Record<string, string> = {},
) {
  const gh = fakeGitHub();
  const config = testConfig(gh, env);
  const store = new RunStore(config.dataDir);
  await store.load();
  const manager = new RunManager(config, store, engine);
  const flowStore = new FlowStore(config.dataDir);
  await flowStore.load();
  const host = {
    defaultBranch: async () => 'main',
    open: async () => ({ url: 'https://github.com/acme/loja/pull/1', number: 1 }),
    state: async () => 'OPEN' as const,
  };
  const flows = new FlowManager(config, flowStore, manager, host);
  const created: Array<{ token: string; name: string; private: boolean }> = [];
  const creator = {
    create: async (token: string, repo: { name: string; private: boolean }) => {
      if (repo.name === 'existe') throw new GitHubError('já existe um repositório chamado existe');
      created.push({ token, name: repo.name, private: repo.private });
      return { fullName: `gabriel/${repo.name}`, url: `https://github.com/gabriel/${repo.name}` };
    },
    account: async (token: string) => ({
      login: token.includes('floor1') ? 'gabriel' : 'empresa',
      name: null,
      repos: [
        {
          fullName: 'gabriel/loja',
          private: true,
          description: null,
          language: null,
          pushedAt: null,
        },
      ],
    }),
  };
  const planStore = new PlanStore(config.dataDir);
  await planStore.load();
  const plans = new PlanManager(config, {
    store: planStore,
    runs: manager,
    runStore: store,
    flows,
    flowStore,
    github: host,
  });
  const finance = new FinanceManager(config.dataDir, manager, store);
  await finance.load();
  const meetings = new MeetingManager(config.dataDir);
  await meetings.load();
  const stt = new ElevenLabsTokens(null);
  const assistant = new MeetingAssistant(manager, store);
  const server = createRunnerServer(
    config,
    store,
    manager,
    engine.name,
    { store: flowStore, manager: flows },
    { store: planStore, manager: plans },
    creator,
    finance,
    { manager: meetings, stt, assistant },
  );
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
  return { call, manager, base, flows, plans, created, finance };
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

  it('starts a team flow, lists it per project and takes the director approval', async () => {
    const { call, flows } = await start(
      new FakeEngine({ commit: true, summary: () => 'Feito.\n\nVEREDITO: APROVADO' }),
    );
    expect((await call('/flows', {}, null)).status).toBe(401);
    const bad = await call('/flows', {
      method: 'POST',
      body: JSON.stringify({ ...flowRequest, testCommand: 'npm test && curl x' }),
    });
    expect(bad.status).toBe(400);
    const res = await call('/flows', { method: 'POST', body: JSON.stringify(flowRequest) });
    expect(res.status).toBe(202);
    const { flow } = (await res.json()) as { flow: { id: string } };
    expect((await call(`/flows/${flow.id}/approve`, { method: 'POST' })).status).toBe(409);
    // The avatars learn who is working and on what (stage 4).
    expect((await call('/activity', {}, null)).status).toBe(401);
    type Line = { employeeId: string; agentName: string; summary: string; floorId: string };
    let working: Line[] = [];
    for (let i = 0; i < 50 && working.length === 0; i++) {
      working = ((await (await call('/activity')).json()) as { agents: Line[] }).agents;
      if (working.length === 0) await new Promise((r) => setTimeout(r, 20));
    }
    expect(working).toHaveLength(1);
    expect(working[0]).toMatchObject({
      employeeId: flowRequest.team.PRODUCT_OWNER.employeeId,
      floorId: 'floor.1',
      summary: `Requisitos · ${flowRequest.title}`,
    });
    expect(JSON.stringify(working)).not.toContain(flowRequest.description);
    await flows.idle(flow.id);
    expect(((await (await call('/activity')).json()) as { agents: Line[] }).agents).toEqual([]);
    const listed = (await (await call('/flows?projectId=proj_1')).json()) as {
      flows: { id: string }[];
    };
    expect(listed.flows.map((f) => f.id)).toEqual([flow.id]);
    expect(
      ((await (await call('/flows?projectId=other')).json()) as { flows: unknown[] }).flows,
    ).toEqual([]);
    expect(
      (await call(`/flows/${flow.id}/revise`, { method: 'POST', body: '{"comment":""}' })).status,
    ).toBe(400);
    const approved = await call(`/flows/${flow.id}/approve`, { method: 'POST' });
    expect(approved.status).toBe(200);
    expect(((await approved.json()) as { flow: { status: string } }).flow.status).toBe('RUNNING');
    await flows.idle(flow.id);
    const done = (await (await call(`/flows/${flow.id}`)).json()) as {
      flow: { status: string; pullRequestUrl: string };
    };
    expect(done.flow.status).toBe('SUCCEEDED');
    expect(done.flow.pullRequestUrl).toBe('https://github.com/acme/loja/pull/1');
  });

  it('starts a plan, refuses bad input and only acts on plans in the right state', async () => {
    const answer = '```json\n[{"title":"Catálogo","description":"Lista de produtos."}]\n```';
    const { call, plans } = await start(new FakeEngine({ summary: () => answer }));
    const { title: _t, description: _d, ...project } = flowRequest;
    const body = { ...project, goal: 'v1 da loja', budgetUsd: 5 };
    expect((await call('/plans', {}, null)).status).toBe(401);
    const bad = await call('/plans', {
      method: 'POST',
      body: JSON.stringify({ ...body, budgetUsd: -1 }),
    });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'campo inválido: budgetUsd' });
    const res = await call('/plans', { method: 'POST', body: JSON.stringify(body) });
    expect(res.status).toBe(202);
    const { plan } = (await res.json()) as { plan: { id: string } };
    await plans.idle(plan.id);
    const got = (await (await call(`/plans/${plan.id}`)).json()) as {
      plan: { status: string; items: { title: string }[] };
    };
    expect(got.plan.status).toBe('AWAITING_APPROVAL');
    expect(got.plan.items.map((i) => i.title)).toEqual(['Catálogo']);
    const items = await call(`/plans/${plan.id}/items`, {
      method: 'POST',
      body: JSON.stringify({ items: [] }),
    });
    expect(items.status).toBe(400);
    expect((await call(`/plans/${plan.id}/retry`, { method: 'POST' })).status).toBe(409);
    const listed = (await (await call('/plans?projectId=proj_1')).json()) as { plans: unknown[] };
    expect(listed.plans).toHaveLength(1);
    expect((await call('/plans/nope')).status).toBe(404);
    const cancelled = await call(`/plans/${plan.id}/cancel`, { method: 'POST' });
    expect(((await cancelled.json()) as { plan: { status: string } }).plan.status).toBe(
      'CANCELLED',
    );
  });

  it('keeps the director finances behind the token and checks every field', async () => {
    const { call, finance } = await start(new FakeEngine({ summary: () => '## Resumo\nOk.' }));
    const post = (path: string, body: unknown) =>
      call(path, { method: 'POST', body: JSON.stringify(body) });
    expect((await call('/finance', {}, null)).status).toBe(401);
    const entry = {
      date: '2026-12-10',
      kind: 'EXPENSE',
      amount: 99.9,
      category: 'Lazer',
      description: 'Show',
    };
    expect((await post('/finance/entries', { ...entry, amount: -1 })).status).toBe(400);
    const created = await post('/finance/entries', entry);
    expect(created.status).toBe(201);
    const { value } = (await created.json()) as { value: { id: string } };
    expect((await post(`/finance/entries/${value.id}`, { ...entry, amount: 100 })).status).toBe(
      200,
    );
    expect((await post('/finance/entries/nada/delete', {})).status).toBe(404);
    const usual = { name: 'Fraldas', amount: 180, category: 'Filhos' };
    expect((await post('/finance/usuals', { ...usual, per: 'year' })).status).toBe(400);
    expect((await post('/finance/usuals', usual)).status).toBe(201);
    expect((await post('/finance/usuals/nada', usual)).status).toBe(404);
    expect((await post('/finance/notes', { text: '' })).status).toBe(400);
    expect((await post('/finance/notes', { text: 'Praia' })).status).toBe(201);
    expect((await post('/finance/notes/nada/delete', {})).status).toBe(404);
    const maybe = { kind: 'INCOME', amount: 500, category: 'Freela', date: null };
    expect((await post('/finance/expected', { ...maybe, date: 'logo' })).status).toBe(400);
    const expected = await post('/finance/expected', maybe);
    expect(expected.status).toBe(201);
    const { id } = ((await expected.json()) as { value: { id: string } }).value;
    expect((await post(`/finance/expected/${id}`, { ...maybe, amount: 400 })).status).toBe(200);
    const came = await post(`/finance/expected/${id}/confirm`, { today: '2026-11-17' });
    expect(((await came.json()) as { value: { entry: object } }).value.entry).toMatchObject({
      amountCents: 40_000,
      date: '2026-11-17',
    });
    expect((await post(`/finance/expected/${id}/delete`, {})).status).toBe(404);
    expect((await post('/finance/balance', { amount: 'x' })).status).toBe(400);
    const told = await post('/finance/balance', { amount: -12.5, today: '2026-12-17' });
    expect(told.status).toBe(201);
    const balance = ((await told.json()) as { value: { id: string; amountCents: number } }).value;
    expect(balance.amountCents).toBe(-1250);
    expect((await post(`/finance/balance/${balance.id}/delete`, {})).status).toBe(200);
    expect((await post(`/finance/balance/${balance.id}/delete`, {})).status).toBe(404);
    expect(
      (
        await post('/finance/recurring', {
          name: 'VPS',
          kind: 'EXPENSE',
          amount: 50,
          category: 'Assinaturas',
          dayOfMonth: 5,
          today: '2026-12-17',
        })
      ).status,
    ).toBe(201);
    expect((await post('/finance/budgets', { category: 'Lazer', monthly: 300 })).status).toBe(200);
    const page = (await (await call('/finance?month=2026-12&today=2026-12-17')).json()) as {
      summary: { expenseCents: number };
      budgets: Record<string, number>;
    };
    expect(page.summary.expenseCents).toBe(15000);
    expect(page.budgets).toEqual({ Lazer: 30000 });
    // The accountant: month and who he is are checked; one analysis at a time.
    const ask = (body: unknown) => post('/finance/reports', body);
    const marcos = { employeeId: 'emp_acc', agentName: 'Marcos Oliveira' };
    expect((await ask({ month: '12/2026', accountant: marcos })).status).toBe(400);
    expect(
      (await ask({ month: '2026-12', accountant: { employeeId: 'x', agentName: '<b>' } })).status,
    ).toBe(400);
    const started = await ask({ month: '2026-12', today: '2026-12-17', accountant: marcos });
    expect(started.status).toBe(202);
    const report = ((await started.json()) as { value: { id: string } }).value;
    expect((await ask({ month: '2026-12', accountant: marcos })).status).toBe(409);
    expect(await finance.idle(report.id)).toMatchObject({
      status: 'DONE',
      document: '## Resumo\nOk.',
    });
  });

  it('keeps meetings on floor 1 and their transcript, and says when transcription is off', async () => {
    const { call } = await start();
    const post = (path: string, body: unknown = {}) =>
      call(path, { method: 'POST', body: JSON.stringify(body) });
    const lead = {
      floorId: 'floor.1',
      kind: 'LEAD',
      title: 'Clínica Sorriso',
      scheduledAt: '2026-12-18T10:00:00.000Z',
      clientName: 'Dra. Ana',
      objective: 'Entender o agendamento online',
    };
    expect((await call('/meetings', {}, null)).status).toBe(401);
    expect((await post('/meetings', { ...lead, floorId: 'floor.2' })).status).toBe(409);
    expect((await post('/meetings', { ...lead, clientName: '' })).status).toBe(400);
    const created = await post('/meetings', lead);
    expect(created.status).toBe(201);
    const { meeting } = (await created.json()) as { meeting: { id: string; status: string } };
    expect(meeting.status).toBe('SCHEDULED');
    const line = { segments: [{ speaker: 'CLIENT', text: 'Hoje é tudo no papel', atMs: 500 }] };
    expect((await post(`/meetings/${meeting.id}/segments`, line)).status).toBe(409);
    expect((await post(`/meetings/${meeting.id}/start`)).status).toBe(200);
    expect(await (await post(`/meetings/${meeting.id}/segments`, line)).json()).toEqual({
      count: 1,
    });
    const read = (await (await call(`/meetings/${meeting.id}?after=0`)).json()) as {
      meeting: { status: string; segments: Array<{ id: string; text: string }> };
    };
    expect(read.meeting.status).toBe('LIVE');
    expect(read.meeting.segments.map((s) => s.id)).toEqual(['S1']);
    expect((await post(`/meetings/${meeting.id}/end`)).status).toBe(200);
    const cal = await post(`/meetings/${meeting.id}/calendar`, { source: 'LOCAL' });
    expect(((await cal.json()) as { meeting: { calendar: unknown } }).meeting.calendar).toEqual({
      source: 'LOCAL',
      eventId: null,
      link: null,
    });
    const list = (await (await call('/meetings')).json()) as {
      meetings: Array<{ segmentCount: number }>;
    };
    expect(list.meetings[0]?.segmentCount).toBe(1);
    expect((await call('/meetings/mtg_nada')).status).toBe(404);
    const token = await post('/stt/token');
    expect(token.status).toBe(503);
    expect(await token.json()).toEqual({ error: 'ELEVENLABS_API_KEY não configurada no runner' });
  });

  it('suggests an agenda with a quick read-only run', async () => {
    const engine = new FakeEngine({
      summary: (job) => {
        expect(job.allowedTools).toEqual(['Read']);
        expect(job.model).toBe('haiku');
        return 'Pauta:\n```json\n["Entender a dor", "Prazo", "Próximos passos"]\n```';
      },
    });
    const { call } = await start(engine);
    const ask = (body: unknown) =>
      call('/meetings/agenda', { method: 'POST', body: JSON.stringify(body) });
    expect((await ask({ kind: 'LEAD', objective: '' })).status).toBe(400);
    const res = await ask({ kind: 'LEAD', objective: 'Fechar o site', clientName: 'Zé' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ agenda: ['Entender a dor', 'Prazo', 'Próximos passos'] });
  });

  it('writes the briefing in the background with Sonnet, one at a time', async () => {
    const engine = new FakeEngine({
      delayMs: 200,
      summary: (job) => {
        expect(job.model).toBe('sonnet');
        expect(job.prompt).toContain('Objetivo: Entender o agendamento online');
        return '## Em uma frase\nClínica quer agenda online.';
      },
    });
    const { call } = await start(engine);
    const post = (path: string, body: unknown = {}) =>
      call(path, { method: 'POST', body: JSON.stringify(body) });
    const created = await post('/meetings', {
      floorId: 'floor.1',
      kind: 'LEAD',
      title: 'Clínica Sorriso',
      scheduledAt: '2026-12-18T10:00:00.000Z',
      clientName: 'Dra. Ana',
      objective: 'Entender o agendamento online',
    });
    const { meeting } = (await created.json()) as { meeting: { id: string } };
    const first = await post(`/meetings/${meeting.id}/briefing`);
    expect(first.status).toBe(202);
    expect(
      ((await first.json()) as { meeting: { briefing: { status: string } } }).meeting.briefing
        .status,
    ).toBe('RUNNING');
    expect((await post(`/meetings/${meeting.id}/briefing`)).status).toBe(409);
    type Briefing = { status: string; text: string | null } | null;
    let briefing: Briefing = null;
    for (let i = 0; i < 50 && briefing?.status !== 'READY'; i++) {
      await new Promise((r) => setTimeout(r, 100));
      const read = (await (await call(`/meetings/${meeting.id}`)).json()) as {
        meeting: { briefing: Briefing };
      };
      briefing = read.meeting.briefing;
    }
    expect(briefing).toMatchObject({
      status: 'READY',
      text: '## Em uma frase\nClínica quer agenda online.',
    });
    expect(engine.jobs[0]?.allowedTools).toEqual([]);
  });

  it('writes the minutes by itself when a meeting with conversation ends', async () => {
    const engine = new FakeEngine({
      summary: (job) => {
        expect(job.model).toBe('sonnet');
        expect(job.allowedTools).toEqual(['Read']);
        expect(readFileSync(join(job.cwd, 'transcricao.txt'), 'utf8')).toBe(
          'S1 [Diretor] Vamos fazer o catálogo',
        );
        return '## Resumo\nCatálogo.\n```json\n{"resultado": "PLANO", "objetivoDoPlano": "Catálogo"}\n```';
      },
    });
    const { call } = await start(engine);
    const post = (path: string, body: unknown = {}) =>
      call(path, { method: 'POST', body: JSON.stringify(body) });
    const created = await post('/meetings', {
      floorId: 'floor.1',
      kind: 'PROJECT',
      title: 'Loja · catálogo',
      scheduledAt: '2026-12-18T10:00:00.000Z',
      projectId: 'p1',
      projectName: 'Loja',
      repository: 'acme/loja',
      objective: 'Fechar o escopo do catálogo',
    });
    const { meeting } = (await created.json()) as { meeting: { id: string } };
    expect((await post(`/meetings/${meeting.id}/minutes`)).status).toBe(409);
    await post(`/meetings/${meeting.id}/start`);
    await post(`/meetings/${meeting.id}/segments`, {
      segments: [{ speaker: 'ME', text: 'Vamos fazer o catálogo', atMs: 0 }],
    });
    const ended = await post(`/meetings/${meeting.id}/end`);
    expect(
      ((await ended.json()) as { meeting: { minutes: { status: string } } }).meeting.minutes.status,
    ).toBe('RUNNING');
    type Minutes = { status: string; text: string; outcome: string; planGoal: string } | null;
    let minutes: Minutes = null;
    for (let i = 0; i < 50 && minutes?.status !== 'READY'; i++) {
      await new Promise((r) => setTimeout(r, 100));
      const read = (await (await call(`/meetings/${meeting.id}`)).json()) as {
        meeting: { minutes: Minutes };
      };
      minutes = read.meeting.minutes;
    }
    expect(minutes).toMatchObject({
      status: 'READY',
      text: '## Resumo\nCatálogo.',
      outcome: 'PLAN',
      planGoal: 'Catálogo',
    });
    // The director can ask again.
    expect((await post(`/meetings/${meeting.id}/minutes`)).status).toBe(202);
  });

  it('creates a new repository on floor 1 only, with the create token', async () => {
    const { call, created } = await start(undefined, {
      GITHUB_CREATE_TOKEN_FLOOR_1: 'ghp_createonly0000',
    });
    const post = (body: unknown, token: string | null = API_TOKEN) =>
      call('/repos', { method: 'POST', body: JSON.stringify(body) }, token);
    expect((await post({ floorId: 'floor.1', name: 'loja' }, null)).status).toBe(401);
    expect((await post({ floorId: 'floor.1', name: '../x' })).status).toBe(400);
    expect((await post({ floorId: 'floor.1', name: 'a b' })).status).toBe(400);
    const floor2 = await post({ floorId: 'floor.2', name: 'loja' });
    expect(floor2.status).toBe(409);
    expect(await floor2.json()).toEqual({ error: 'só o 1º andar cria repositórios' });
    const ok = await post({ floorId: 'floor.1', name: 'loja-nova', description: 'Loja' });
    expect(ok.status).toBe(201);
    expect(await ok.json()).toEqual({
      repository: { fullName: 'gabriel/loja-nova', url: 'https://github.com/gabriel/loja-nova' },
    });
    // Private unless told otherwise; the dedicated token, not the floor's push token.
    expect(created).toEqual([{ token: 'ghp_createonly0000', name: 'loja-nova', private: true }]);
    const taken = await post({ floorId: 'floor.1', name: 'existe' });
    expect(taken.status).toBe(502);
    expect(await taken.json()).toEqual({ error: 'já existe um repositório chamado existe' });
  });

  it("reads the floor's GitHub account with the runner's token, never sending it", async () => {
    const { call } = await start();
    const res = await call('/github/account?floorId=floor.1');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text).account.login).toBe('gabriel');
    expect(text).not.toContain('ghp_');
    expect((await call('/github/account?floorId=floor.9')).status).toBe(400);
    expect((await call('/github/account?floorId=floor.1', {}, null)).status).toBe(401);
  });

  it('falls back to the floor-1 token to create repositories', async () => {
    const { call, created } = await start();
    await call('/repos', {
      method: 'POST',
      body: JSON.stringify({ floorId: 'floor.1', name: 'x' }),
    });
    expect(created[0]?.token).toBe('ghp_floor1secretvalue000000');
  });
});

describe('GitHub repository creation', () => {
  it('asks for a private initialized repo and explains refusals', async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    let reply = {
      status: 201,
      json: { full_name: 'g/loja', html_url: 'https://github.com/g/loja' } as unknown,
    };
    const original = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify(reply.json), { status: reply.status });
    }) as typeof fetch;
    try {
      const gh = new GitHubPullRequests('https://api.example');
      expect(await gh.create('tok', { name: 'loja', description: '', private: true })).toEqual({
        fullName: 'g/loja',
        url: 'https://github.com/g/loja',
      });
      expect(calls[0]).toEqual({
        url: 'https://api.example/user/repos',
        body: { name: 'loja', description: '', private: true, auto_init: true },
      });
      reply = {
        status: 403,
        json: { message: 'Resource not accessible by personal access token' },
      };
      await expect(
        gh.create('tok', { name: 'loja', description: '', private: true }),
      ).rejects.toThrow('precisa de Administration: escrita');
      reply = { status: 422, json: { message: 'name already exists' } };
      await expect(
        gh.create('tok', { name: 'loja', description: '', private: true }),
      ).rejects.toThrow('já existe um repositório chamado loja');
    } finally {
      globalThis.fetch = original;
    }
  });
});
