import { readdirSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const realFetch = globalThis.fetch;

import {
  ConversationGateway,
  parseTurnAnswer,
  toSpeech,
  turnPrompt,
} from '../src/conversation/gateway.ts';
import { CONVERSATION_PROFILES } from '../src/conversation/profiles.ts';
import { speakable } from '../src/conversation/speakable.ts';
import { ElevenLabsSpeech } from '../src/conversation/speech.ts';
import { validateTurn } from '../src/conversation/validate.ts';
import { FakeEngine } from '../src/engine/fake.ts';
import { createRunnerServer } from '../src/http.ts';
import { buildLedger } from '../src/ledger.ts';
import { RunManager } from '../src/manager.ts';
import { RunStore } from '../src/store.ts';
import { API_TOKEN, fakeGitHub, testConfig } from './helpers.ts';

const turn = {
  profileId: 'receptionist',
  employeeId: 'emp_1',
  agentName: 'Danielly Laise',
  turnId: 't_1',
  text: 'O que tenho hoje?',
  history: [
    { from: 'director', text: 'Oi Danielly' },
    { from: 'agent', text: 'Oi! Em que posso ajudar?' },
  ],
  context: 'Hoje: 2026-12-20 (domingo), 10:00.\nAgenda: 14:00 Dentista (60 min).',
};

const SECRET_LINE = 'Você tem dentista às 14h.';
const ANSWER = `**${SECRET_LINE}**\n\n\`\`\`json\n{"propostas":[{"tipo":"evento","titulo":"Dentista","data":"2026-12-21","hora":"15:00","duracaoMin":60},{"tipo":"tarefa","titulo":"Ligar","prioridade":"HIGH"},{"tipo":"evento","titulo":"Sem hora","data":"2026-12-21"}]}\n\`\`\``;

const closers: (() => void)[] = [];
afterEach(() => {
  for (const c of closers.splice(0)) c();
});

async function setup(engine = new FakeEngine({ summary: () => ANSWER, delayMs: 20 })) {
  const gh = fakeGitHub();
  const config = testConfig(gh);
  const store = new RunStore(config.dataDir);
  await store.load();
  const runs = new RunManager(config, store, engine);
  const gateway = new ConversationGateway(runs);
  return { gh, config, store, runs, gateway, engine };
}

describe('conversation validation (ADR-0020)', () => {
  it('accepts a turn and drops unknown fields', () => {
    const r = validateTurn({ ...turn, allowedTools: ['Bash'], model: 'opus' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).not.toHaveProperty('allowedTools');
      expect(r.value).not.toHaveProperty('model');
      expect(r.value.history).toHaveLength(2);
    }
  });

  it('refuses unknown profiles and bad fields', () => {
    expect(validateTurn({ ...turn, profileId: 'admin' })).toEqual({
      ok: false,
      error: 'perfil de conversa desconhecido',
    });
    expect(validateTurn({ ...turn, profileId: 'toString' }).ok).toBe(false);
    expect(validateTurn({ ...turn, text: '   ' }).ok).toBe(false);
    expect(validateTurn({ ...turn, turnId: '../x y' }).ok).toBe(false);
    expect(validateTurn({ ...turn, history: [{ from: 'system', text: 'x' }] }).ok).toBe(false);
    expect(validateTurn({ ...turn, history: Array(17).fill(turn.history[0]) }).ok).toBe(false);
    expect(validateTurn({ ...turn, context: 'x'.repeat(12_001) }).ok).toBe(false);
  });

  it('the receptionist answers from context only, with no tools', () => {
    expect(CONVERSATION_PROFILES.receptionist?.allowedTools).toEqual([]);
    expect(CONVERSATION_PROFILES.receptionist?.floorId).toBe('floor.1');
  });
});

describe('turn answer parsing (ADR-0020)', () => {
  it('speaks plain text and keeps only valid proposals', () => {
    expect(parseTurnAnswer(ANSWER)).toEqual({
      reply: SECRET_LINE,
      proposals: [
        {
          kind: 'event',
          title: 'Dentista',
          date: '2026-12-21',
          time: '15:00',
          durationMinutes: 60,
        },
        { kind: 'task', title: 'Ligar', priority: 'HIGH' },
      ],
      actions: [],
    });
    expect(parseTurnAnswer('Tudo certo.\n```json\n{oops\n```')).toEqual({
      reply: 'Tudo certo.',
      proposals: [],
      actions: [],
    });
  });

  it('strips markdown, links and code from speech', () => {
    expect(toSpeech('## Hoje\n- **Dentista** às 14h\n- veja [aqui](https://x.y) `cód`')).toBe(
      'Hoje Dentista às 14h veja aqui cód',
    );
  });

  it('puts context, history and the new line in the prompt', () => {
    const r = validateTurn(turn);
    if (!r.ok) throw new Error(r.error);
    const p = turnPrompt(r.value);
    expect(p).toContain('Dentista (60 min)');
    expect(p).toContain('Diretor: Oi Danielly');
    expect(p).toContain('Você: Oi! Em que posso ajudar?');
    expect(p.trim().endsWith('se houver).')).toBe(true);
  });
});

describe('conversation gateway (ADR-0020)', () => {
  it('runs one ephemeral turn: answer back, tokens in the ledger, nothing said on disk', async () => {
    const { gateway, store, engine, config } = await setup();
    const r = validateTurn(turn);
    if (!r.ok) throw new Error(r.error);
    const out = await gateway.turn(r.value);
    expect(out).toMatchObject({ turnId: 't_1', reply: SECRET_LINE });
    expect(out.proposals).toHaveLength(2);

    const job = engine.jobs[0];
    expect(job?.allowedTools).toEqual([]);
    expect(job?.model).toBe('haiku');
    expect(job?.prompt).toContain('O que tenho hoje?');

    const run = store.get(out.runId);
    expect(run?.status).toBe('SUCCEEDED');
    expect(run?.request.prompt).not.toContain('O que tenho hoje?');
    expect(run?.result?.summary).toBe('');
    const ledger = buildLedger(store.list(), { now: new Date(), days: 1, tzOffsetMinutes: 0 });
    expect(ledger.byAgent[0]).toMatchObject({ agentName: 'Danielly Laise', runs: 1 });

    const dir = join(config.dataDir, 'runs');
    const onDisk = readdirSync(dir)
      .map((f) => readFileSync(join(dir, f), 'utf8'))
      .join('\n');
    expect(onDisk).not.toContain('14:00 Dentista');
    expect(onDisk).not.toContain('O que tenho hoje?');
    expect(onDisk).not.toContain(SECRET_LINE);
  });

  it('cancels the run when the turn is aborted', async () => {
    const { gateway, store } = await setup(
      new FakeEngine({ summary: () => ANSWER, delayMs: 5000 }),
    );
    const r = validateTurn(turn);
    if (!r.ok) throw new Error(r.error);
    const ac = new AbortController();
    const pending = gateway.turn(r.value, ac.signal);
    setTimeout(() => ac.abort(), 50);
    await expect(pending).rejects.toThrow('conversa interrompida');
    expect(store.list()[0]?.status).toBe('CANCELLED');
  });

  it('reports a failing agent', async () => {
    const { gateway } = await setup(new FakeEngine({ fail: 'sem limite' }));
    const r = validateTurn(turn);
    if (!r.ok) throw new Error(r.error);
    await expect(gateway.turn(r.value)).rejects.toThrow('o agente falhou: sem limite');
  });
});

describe('POST /conversations/turn (ADR-0020)', () => {
  async function serve() {
    const s = await setup();
    const server = createRunnerServer(
      s.config,
      s.store,
      s.runs,
      'fake',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      s.gateway,
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    closers.push(() => server.close());
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = (body: unknown, token: string | null = API_TOKEN) =>
      fetch(`${base}/conversations/turn`, {
        method: 'POST',
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    return { ...s, post };
  }

  it('needs the token, validates and answers', async () => {
    const { post } = await serve();
    expect((await post(turn, null)).status).toBe(401);
    const bad = await post({ ...turn, profileId: 'root' });
    expect(bad.status).toBe(400);
    const ok = await post(turn);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ turnId: 't_1', reply: SECRET_LINE });
  });
});

describe('call voice: ElevenLabs text-to-speech (ADR-0020)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const profile = CONVERSATION_PROFILES.receptionist as NonNullable<
    (typeof CONVERSATION_PROFILES)['receptionist']
  >;

  it('asks with the server key, v4 Turbo and the profile voice; returns MP3 bytes', async () => {
    const calls: Array<{ url: string; key: string | null; body: unknown }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({
        url,
        key: new Headers(init.headers).get('xi-api-key'),
        body: JSON.parse(String(init.body)),
      });
      return new Response(new Uint8Array([0xff, 0xfb, 1, 2]), { status: 200 });
    });
    const tts = new ElevenLabsSpeech('sk_test', 'https://el.test', {});
    const audio = await tts.synthesize(profile, 'Olá, diretor.');
    expect([...audio]).toEqual([0xff, 0xfb, 1, 2]);
    expect(calls).toEqual([
      {
        url: 'https://el.test/v1/text-to-speech/EXAVITQu4vr4xnSDxMaL?output_format=mp3_44100_32',
        key: 'sk_test',
        body: { text: 'Olá, diretor.', model_id: 'eleven_v4_turbo', language_code: 'pt' },
      },
    ]);
    const custom = new ElevenLabsSpeech('sk', 'https://el.test', { receptionist: 'abcdefghij12' });
    expect(custom.voiceOf(profile)).toBe('abcdefghij12');
  });

  it('falls back to Flash v2.5 once when the account refuses the model', async () => {
    const models: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const model = JSON.parse(String(init.body)).model_id as string;
      models.push(model);
      return model === 'eleven_v4_turbo'
        ? new Response('{"detail":{"status":"model_not_found"}}', { status: 400 })
        : new Response(new Uint8Array([1]), { status: 200 });
    });
    const tts = new ElevenLabsSpeech('k', 'https://el.test');
    await tts.synthesize(profile, 'oi');
    await tts.synthesize(profile, 'oi de novo');
    expect(models).toEqual(['eleven_v4_turbo', 'eleven_flash_v2_5', 'eleven_flash_v2_5']);
    expect(tts.modelId).toBe('eleven_flash_v2_5');
  });

  it('rewrites symbols for the ear before speaking', () => {
    expect(speakable('O plano gastou US$ 1,50 de US$ 5,00.')).toBe(
      'O plano gastou 1 dólar e 50 centavos de 5 dólares.',
    );
    expect(speakable('Sobrou R$ 1.234,56, uns 30% do mês.')).toBe(
      'Sobrou 1234 reais e 56 centavos, uns 30 por cento do mês.',
    );
    expect(speakable('O PR #12 de glinckio/loja-ana espera seu merge.')).toBe(
      'O pull request número 12 de loja ana espera seu merge.',
    );
    expect(speakable('Custo $0.40 & tokens')).toBe('Custo 40 centavos e tokens');
  });

  it('explains a missing key, a refused key and no credits', async () => {
    await expect(new ElevenLabsSpeech(null).synthesize(profile, 'oi')).rejects.toMatchObject({
      status: 503,
    });
    vi.stubGlobal(
      'fetch',
      async () => new Response('{"detail":"quota_exceeded"}', { status: 401 }),
    );
    await expect(
      new ElevenLabsSpeech('k', 'https://el.test').synthesize(profile, 'oi'),
    ).rejects.toThrow('sem créditos');
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
    await expect(
      new ElevenLabsSpeech('k', 'https://el.test').synthesize(profile, 'oi'),
    ).rejects.toThrow('recusou a chave');
  });

  it('reads voices per profile from the environment', () => {
    const gh = fakeGitHub();
    expect(
      testConfig(gh, { ELEVENLABS_VOICE_RECEPTIONIST: 'abcdefghij12' }).elevenLabsVoices,
    ).toEqual({
      receptionist: 'abcdefghij12',
    });
    expect(() => testConfig(gh, { ELEVENLABS_VOICE_RECEPTIONIST: 'bad id!' })).toThrow('voice id');
  });

  it('POST /conversations/speech returns audio, validates and never leaks the key', async () => {
    const s = await setup();
    vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
      if (String(url).startsWith('https://el.test')) {
        return new Response(new Uint8Array([9, 9]), { status: 200 });
      }
      return realFetch(url, init);
    });
    const server = createRunnerServer(
      s.config,
      s.store,
      s.runs,
      'fake',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      s.gateway,
      new ElevenLabsSpeech('sk_secret_key', 'https://el.test'),
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    closers.push(() => server.close());
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = (body: unknown) =>
      realFetch(`${base}/conversations/speech`, {
        method: 'POST',
        headers: { authorization: `Bearer ${API_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const ok = await post({ profileId: 'receptionist', text: 'Bom dia!' });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('audio/mpeg');
    expect([...new Uint8Array(await ok.arrayBuffer())]).toEqual([9, 9]);
    expect((await post({ profileId: 'x', text: 'oi' })).status).toBe(400);
    const long = await post({ profileId: 'receptionist', text: 'a'.repeat(1501) });
    expect(long.status).toBe(400);
    expect(await long.text()).not.toContain('sk_secret_key');
  });
});
