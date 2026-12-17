import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeEngine } from '../src/engine/fake.ts';
import { RunManager } from '../src/manager.ts';
import { parseAgenda } from '../src/meeting/assistant.ts';
import { LiveInsights, parseAssist } from '../src/meeting/live.ts';
import { MeetingManager } from '../src/meeting/manager.ts';
import { minutesFiles, parseMinutes } from '../src/meeting/minutes.ts';
import { ElevenLabsTokens } from '../src/meeting/stt.ts';
import { validateCalendar, validateMeeting, validateSegments } from '../src/meeting/validate.ts';
import { RunStore } from '../src/store.ts';
import { fakeGitHub, testConfig } from './helpers.ts';

const lead = {
  floorId: 'floor.1',
  kind: 'LEAD',
  title: 'Padaria do Zé',
  scheduledAt: '2026-12-18T14:00:00-03:00',
  durationMinutes: 45,
  clientName: 'Seu Zé',
  objective: 'Fechar o site da padaria',
  context: 'Indicação do primo.\nQuer pedidos pelo WhatsApp.',
  agenda: ['Prazo', 'Preço'],
};

describe('meeting validation (ADR-0019)', () => {
  it('needs a client for leads and a project for project meetings', () => {
    expect(validateMeeting(lead)).toMatchObject({
      ok: true,
      value: {
        kind: 'LEAD',
        clientName: 'Seu Zé',
        projectId: null,
        repository: null,
        scheduledAt: '2026-12-18T14:00:00-03:00',
        durationMinutes: 45,
      },
    });
    expect(validateMeeting({ ...lead, clientName: '' })).toEqual({
      ok: false,
      error: 'campo inválido: clientName',
    });
    const project = { ...lead, kind: 'PROJECT', clientName: null };
    expect(validateMeeting(project).ok).toBe(false);
    expect(
      validateMeeting({
        ...project,
        projectId: 'prj_1',
        projectName: 'loja',
        repository: 'acme/loja',
      }),
    ).toMatchObject({ ok: true, value: { projectName: 'loja', repository: 'acme/loja' } });
    expect(
      validateMeeting({ ...project, projectId: 'p', projectName: 'x', repository: '../x' }).ok,
    ).toBe(false);
    expect(validateMeeting({ ...lead, kind: 'X' }).ok).toBe(false);
    expect(validateMeeting({ ...lead, scheduledAt: 'amanhã' })).toEqual({
      ok: false,
      error: 'campo inválido: scheduledAt',
    });
    expect(validateMeeting({ ...lead, durationMinutes: 5 }).ok).toBe(false);
    const { durationMinutes: _, ...noDuration } = lead;
    expect(validateMeeting(noDuration)).toMatchObject({ ok: true, value: { durationMinutes: 60 } });
    expect(
      validateCalendar({ source: 'GOOGLE', eventId: 'abc', link: 'https://calendar.google.com/x' }),
    ).toEqual({
      ok: true,
      value: { source: 'GOOGLE', eventId: 'abc', link: 'https://calendar.google.com/x' },
    });
    expect(validateCalendar({ source: 'GOOGLE', link: 'javascript:alert(1)' }).ok).toBe(false);
    expect(validateMeeting({ ...lead, title: 'a\nb' }).ok).toBe(false);
    expect(validateMeeting({ ...lead, agenda: Array(21).fill('x') }).ok).toBe(false);
  });

  it('cleans transcript lines and drops empty ones', () => {
    expect(
      validateSegments({
        segments: [
          {
            speaker: 'CLIENT',
            label: 'Cliente 2',
            text: '  Quero   pedidos\n online ',
            atMs: 1200,
          },
          { speaker: 'ME', text: '   ', atMs: 1500 },
        ],
      }),
    ).toEqual({
      ok: true,
      value: [{ speaker: 'CLIENT', label: 'Cliente 2', text: 'Quero pedidos online', atMs: 1200 }],
    });
    expect(validateSegments({ segments: [] }).ok).toBe(false);
    expect(validateSegments({ segments: [{ speaker: 'BOT', text: 'x', atMs: 0 }] }).ok).toBe(false);
    expect(validateSegments({ segments: [{ speaker: 'ME', text: 'x', atMs: -1 }] }).ok).toBe(false);
  });
});

describe('meeting manager (ADR-0019)', () => {
  it('keeps the transcript only while live, in order, and survives a reload', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'meetings-'));
    const meetings = new MeetingManager(dir);
    await meetings.load();
    const checked = validateMeeting(lead);
    if (!checked.ok) throw new Error(checked.error);
    const m = await meetings.create(checked.value);
    expect(
      await meetings.addSegments(m.id, [{ speaker: 'ME', label: null, text: 'oi', atMs: 0 }]),
    ).toBe('BAD_STATE');
    expect(await meetings.start(m.id)).toMatchObject({ status: 'LIVE' });
    expect(await meetings.start(m.id)).toMatchObject({ status: 'LIVE' });
    // Two batches at once never interleave.
    const a = meetings.addSegments(m.id, [
      { speaker: 'ME', label: null, text: 'Bom dia', atMs: 100 },
      { speaker: 'CLIENT', label: null, text: 'Bom dia!', atMs: 900 },
    ]);
    const b = meetings.addSegments(m.id, [
      { speaker: 'ME', label: null, text: 'Vamos lá', atMs: 2000 },
    ]);
    expect(await Promise.all([a, b])).toEqual([{ count: 2 }, { count: 3 }]);
    expect(meetings.get(m.id, 2)?.segments.map((s) => [s.id, s.text])).toEqual([
      ['S3', 'Vamos lá'],
    ]);
    expect(meetings.list()[0]).toMatchObject({ id: m.id, segmentCount: 3 });
    expect(meetings.list()[0]).not.toHaveProperty('segments');
    expect(await meetings.end(m.id)).toMatchObject({ status: 'ENDED' });
    expect(await meetings.cancel(m.id)).toBe('BAD_STATE');
    expect(await meetings.start('mtg_nada')).toBe('NOT_FOUND');

    const again = new MeetingManager(dir);
    await again.load();
    expect(again.get(m.id)?.segments).toHaveLength(3);
  });
});

describe('ElevenLabs single-use tokens (ADR-0019)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks with the key from the server and hands only the token on', async () => {
    const calls: Array<{ url: string; key: string | null }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, key: new Headers(init.headers).get('xi-api-key') });
      return new Response(JSON.stringify({ token: 'tok_once' }), { status: 200 });
    });
    const stt = new ElevenLabsTokens('sk_test_key', 'https://el.test');
    expect(await stt.ticket()).toEqual({
      token: 'tok_once',
      url: 'wss://el.test/v1/speech-to-text/realtime',
      modelId: 'scribe_v3_live',
    });
    expect(calls).toEqual([
      { url: 'https://el.test/v1/single-use-token/realtime_scribe', key: 'sk_test_key' },
    ]);
  });

  it('explains a missing or refused key', async () => {
    await expect(new ElevenLabsTokens(null).ticket()).rejects.toThrow(
      'ELEVENLABS_API_KEY não configurada',
    );
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    await expect(new ElevenLabsTokens('k', 'https://el.test').ticket()).rejects.toThrow(
      'recusou a chave',
    );
  });
});

describe('agenda helper (ADR-0019)', () => {
  it('reads the last json list, else bullet lines', () => {
    expect(
      parseAgenda(
        'Pensei assim:\n```json\n["a"]\n```\nFinal:\n```json\n["Prazo", " Preço  e   forma "]\n```',
      ),
    ).toEqual(['Prazo', 'Preço e forma']);
    expect(parseAgenda('1. Entender a dor\n- Orçamento\ntexto solto')).toEqual([
      'Entender a dor',
      'Orçamento',
    ]);
    expect(parseAgenda('nada')).toEqual([]);
  });
});

describe('live helper (ADR-0019 part B)', () => {
  const answer = (o: unknown) => `Ok.\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\``;

  it('reads the json answer and drops what does not fit', () => {
    const out = parseAssist(
      answer({
        pendente: ['Prazo', '', 'Orçamento'],
        resolvidos: [{ id: 'I1', resolucao: 'Usa papel hoje' }, { id: 'X9' }],
        insights: [
          {
            tipo: 'pergunta',
            titulo: 'Quantos pedidos por dia?',
            texto: 'Dimensiona',
            falas: ['S2', 'bad'],
          },
          { tipo: 'alerta', titulo: 'Prazo apertado', texto: 'Natal' },
          { tipo: 'outro', titulo: 'Ignorar' },
        ],
      }),
      7,
    );
    expect(out).toEqual({
      cursor: 7,
      pending: ['Prazo', 'Orçamento'],
      resolved: [{ id: 'I1', resolution: 'Usa papel hoje' }],
      insights: [
        {
          kind: 'question',
          title: 'Quantos pedidos por dia?',
          body: 'Dimensiona',
          sourceIds: ['S2'],
        },
        { kind: 'alert', title: 'Prazo apertado', body: 'Natal', sourceIds: [] },
      ],
    });
    expect(parseAssist('não sei', 1)).toBeNull();
    expect(parseAssist('```json\n[1,2]\n```', 1)).toBeNull();
  });

  it('adds a few new insights, never repeats, resolves old ones and tracks the objective', async () => {
    const manager = new MeetingManager(mkdtempSync(join(tmpdir(), 'mtg-')));
    await manager.load();
    const m = await manager.create(validated());
    await manager.start(m.id);
    await manager.addSegments(m.id, [{ speaker: 'CLIENT', label: null, text: 'Oi', atMs: 0 }]);
    const taken = await manager.assistBusy(m.id);
    expect(taken).toEqual({ cursor: 1 });
    expect(await manager.assistBusy(m.id)).toBe('BAD_STATE');
    const ins = (title: string) => ({
      kind: 'question' as const,
      title,
      body: '',
      sourceIds: ['S1', 'S9'],
    });
    await manager.applyAssist(m.id, {
      cursor: 1,
      pending: ['Prazo'],
      resolved: [],
      insights: [ins('Um'), ins('Dois'), ins('Três'), ins('Quatro')],
    });
    let raw = manager.raw(m.id);
    expect(raw?.insights.map((i) => i.id)).toEqual(['I1', 'I2', 'I3']);
    expect(raw?.insights[0]?.sourceIds).toEqual(['S1']);
    expect(raw?.assist).toMatchObject({
      cursor: 1,
      pending: ['Prazo'],
      busy: false,
      objectiveReachedAt: null,
    });
    await manager.applyAssist(m.id, {
      cursor: 1,
      pending: [],
      resolved: [{ id: 'I2', resolution: 'Respondido' }],
      insights: [ins('um!'), ins('Cinco')],
    });
    raw = manager.raw(m.id);
    expect(raw?.insights.map((i) => i.title)).toEqual(['Um', 'Dois', 'Três', 'Cinco']);
    expect(raw?.insights[1]?.resolution).toBe('Respondido');
    expect(raw?.assist.objectiveReachedAt).not.toBeNull();
  });

  it('frees work cut short by a restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mtg-'));
    const first = new MeetingManager(dir);
    await first.load();
    const m = await first.create(validated());
    await first.start(m.id);
    await first.addSegments(m.id, [{ speaker: 'ME', label: null, text: 'Oi', atMs: 0 }]);
    await first.assistBusy(m.id);
    await first.briefingStarted(m.id);
    const again = new MeetingManager(dir);
    await again.load();
    expect(again.raw(m.id)?.assist.busy).toBe(false);
    expect(again.raw(m.id)?.briefing).toMatchObject({ status: 'FAILED' });
  });

  it('runs Haiku only with enough new talk or a pause, at most every 20 s', async () => {
    const gh = fakeGitHub();
    const config = testConfig(gh);
    const store = new RunStore(config.dataDir);
    await store.load();
    const engine = new FakeEngine({
      summary: () =>
        answer({
          pendente: ['Orçamento'],
          resolvidos: [],
          insights: [
            {
              tipo: 'alerta',
              titulo: 'Não prometa prazo',
              texto: 'Ainda sem escopo',
              falas: ['S1'],
            },
          ],
        }),
    });
    const runs = new RunManager(config, store, engine);
    const meetings = new MeetingManager(config.dataDir);
    await meetings.load();
    let now = Date.parse('2026-12-18T14:00:00Z');
    const live = new LiveInsights(meetings, runs, store, { now: () => now });
    const m = await meetings.create(validated());
    await meetings.start(m.id);
    const raw = () => meetings.raw(m.id) as NonNullable<ReturnType<typeof meetings.raw>>;
    expect(live.due(raw())).toBe(false); // nothing said yet
    await meetings.addSegments(m.id, [
      { speaker: 'CLIENT', label: null, text: 'Quero pedidos pelo WhatsApp', atMs: 0 },
    ]);
    now = Date.parse(raw().segments[0]?.receivedAt ?? '') + 1000;
    expect(live.due(raw())).toBe(false); // little text, no pause yet
    now += 8000;
    expect(live.due(raw())).toBe(true);
    await live.tick();
    expect(engine.jobs).toHaveLength(1);
    expect(engine.jobs[0]?.model).toBe('haiku');
    expect(engine.jobs[0]?.allowedTools).toEqual([]);
    expect(engine.jobs[0]?.prompt).toContain('*S1 [Seu Zé] Quero pedidos pelo WhatsApp');
    expect(raw().insights).toMatchObject([{ id: 'I1', kind: 'alert', title: 'Não prometa prazo' }]);
    expect(raw().assist).toMatchObject({ cursor: 1, pending: ['Orçamento'], busy: false });
    await meetings.addSegments(m.id, [
      { speaker: 'ME', label: null, text: 'x'.repeat(200), atMs: 1 },
    ]);
    now = Date.parse(raw().assist.lastRunAt ?? '') + 5000;
    expect(live.due(raw())).toBe(false); // too soon after the last run
    now += 20_000;
    expect(live.due(raw())).toBe(true);
  });
});

function validated() {
  const v = validateMeeting(lead);
  if (!v.ok) throw new Error(v.error);
  return v.value;
}

describe('minutes (ADR-0019 part C)', () => {
  it('splits the minutes from the decision', () => {
    const md = '## Resumo\nCombinamos o catálogo.';
    const plan = `${md}\n\`\`\`json\n{"resultado": "PLANO", "objetivoDoPlano": "Catálogo com busca"}\n\`\`\``;
    expect(parseMinutes(plan, 'PROJECT')).toEqual({
      text: md,
      outcome: 'PLAN',
      planGoal: 'Catálogo com busca',
    });
    expect(parseMinutes(plan, 'LEAD').outcome).toBe('PLAN');
    const proposal = `${md}\n\`\`\`json\n{"resultado": "PROPOSTA"}\n\`\`\``;
    expect(parseMinutes(proposal, 'LEAD')).toEqual({
      text: md,
      outcome: 'PROPOSAL',
      planGoal: null,
    });
    // A project meeting never ends in a proposal; a plan needs its objective.
    expect(parseMinutes(proposal, 'PROJECT').outcome).toBeNull();
    expect(
      parseMinutes(`${md}\n\`\`\`json\n{"resultado": "PLANO"}\n\`\`\``, 'LEAD').outcome,
    ).toBeNull();
    expect(parseMinutes(md, 'LEAD')).toEqual({ text: md, outcome: null, planGoal: null });
  });

  it('hands the transcript in a file, with who said each line', async () => {
    const manager = new MeetingManager(mkdtempSync(join(tmpdir(), 'mtg-')));
    await manager.load();
    const m = await manager.create(validated());
    expect(await manager.minutesStarted(m.id)).toBe('BAD_STATE'); // not ended
    await manager.start(m.id);
    await manager.addSegments(m.id, [
      { speaker: 'ME', label: null, text: 'Bom dia', atMs: 0 },
      { speaker: 'CLIENT', label: null, text: 'Quero o site', atMs: 1 },
    ]);
    await manager.end(m.id);
    const files = minutesFiles(manager.raw(m.id) as NonNullable<ReturnType<typeof manager.raw>>);
    expect(files['transcricao.txt']).toBe('S1 [Diretor] Bom dia\nS2 [Seu Zé] Quero o site');
    expect(JSON.parse(files['reuniao.json'] ?? '{}')).toMatchObject({
      tipo: 'cliente novo (possível projeto)',
      objetivo: 'Fechar o site da padaria',
    });
    expect(await manager.minutesStarted(m.id)).toMatchObject({ minutes: { status: 'RUNNING' } });
    expect(await manager.minutesStarted(m.id)).toBe('BAD_STATE'); // one at a time
  });
});
