import { describe, expect, it, vi } from 'vitest';
import type { TurnAnswer, TurnBody } from '../runner/runner-api.ts';
import { ConversationSession, type SessionDeps } from './session.ts';
import type {
  EmployeeConversationProfile,
  SpeechToText,
  SttHandlers,
  TextToSpeech,
  TtsHandlers,
} from './types.ts';

const profile: EmployeeConversationProfile = {
  profileId: 'receptionist',
  employeeId: 'emp_1',
  displayName: 'Danielly Laise',
  role: 'EXECUTIVE_ASSISTANT',
  look: { body: 'BODY_B', skinTone: 1, hairStyle: 'LONG', hairColor: '#2a211c' },
  outfit: '#a855f7',
  backgroundId: 'reception',
  voice: { language: 'pt-BR' },
};

class FakeStt implements SpeechToText {
  handlers: SttHandlers | null = null;
  started = 0;
  aborted = 0;
  private readonly m: 'local' | 'remote' | 'unavailable';
  constructor(m: 'local' | 'remote' | 'unavailable' = 'local') {
    this.m = m;
  }
  mode = async () => this.m;
  start(_lang: string, h: SttHandlers) {
    this.started += 1;
    this.handlers = h;
  }
  stop() {
    this.handlers?.onEnd();
  }
  abort() {
    this.aborted += 1;
    this.handlers = null;
  }
}

class FakeTts implements TextToSpeech {
  handlers: TtsHandlers | null = null;
  spoken: string[] = [];
  cancels = 0;
  available = () => true;
  speak(text: string, _v: unknown, h: TtsHandlers) {
    this.spoken.push(text);
    this.handlers = h;
  }
  cancel() {
    this.cancels += 1;
    this.handlers = null;
  }
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

function setup(over: Partial<SessionDeps> = {}) {
  const calls: Array<{
    body: TurnBody;
    signal: AbortSignal;
    d: ReturnType<typeof deferred<TurnAnswer>>;
  }> = [];
  const stt = new FakeStt();
  const tts = new FakeTts();
  const session = new ConversationSession({
    profile,
    ask: (body, signal) => {
      const d = deferred<TurnAnswer>();
      calls.push({ body, signal, d });
      return d.promise;
    },
    context: () => 'Agenda: nada',
    stt,
    tts,
    handsFree: false,
    ...over,
  });
  const answer = (i: number, reply: string, proposals: TurnAnswer['proposals'] = []) =>
    calls[i]?.d.resolve({
      turnId: calls[i].body.turnId,
      runId: `run_${i}`,
      reply,
      proposals,
      ms: 10,
    });
  return { session, calls, stt, tts, answer };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('ConversationSession (ADR-0020)', () => {
  it('keeps what the agent already did, and marks an undo (ADR-0021)', async () => {
    const { session, calls } = setup();
    session.send('Gastei 50 no mercado');
    const entry = {
      id: 'ent_1',
      date: '2026-12-21',
      kind: 'EXPENSE' as const,
      amountCents: 5000,
      category: 'Mercado',
      description: '',
      recurringId: null,
      createdAt: 'x',
    };
    calls[0]?.d.resolve({
      turnId: calls[0].body.turnId,
      runId: 'run_0',
      reply: 'Anotei.',
      proposals: [],
      actions: [
        { kind: 'entry_added', entry },
        { kind: 'rejected', reason: 'valor inválido' },
      ],
      ms: 10,
    });
    await flush();
    const msg = session.getSnapshot().messages.at(-1);
    expect(msg?.actions.map((a) => a.action.kind)).toEqual(['entry_added', 'rejected']);
    session.setAction(msg?.id ?? '', 0, { undone: true, error: null });
    expect(session.getSnapshot().messages.at(-1)?.actions[0]?.undone).toBe(true);
    // A runner from before actions: none.
    session.send('Oi');
    calls[1]?.d.resolve({
      turnId: calls[1].body.turnId,
      runId: 'r',
      reply: 'Oi.',
      proposals: [],
      ms: 1,
    });
    await flush();
    expect(session.getSnapshot().messages.at(-1)?.actions).toEqual([]);
  });

  it('runs a text turn: thinking → speaking → idle, with history and context', async () => {
    const { session, calls, tts, answer } = setup();
    session.send('  Oi   Danielly ');
    expect(session.getSnapshot().state).toBe('thinking');
    expect(calls[0]?.body).toMatchObject({
      profileId: 'receptionist',
      employeeId: 'emp_1',
      text: 'Oi Danielly',
      history: [],
      context: 'Agenda: nada',
    });
    answer(0, 'Oi! Tudo bem?');
    await flush();
    // Still "thinking" until the voice really starts.
    expect(session.getSnapshot().state).toBe('thinking');
    tts.handlers?.onStart();
    expect(session.getSnapshot().state).toBe('speaking');
    tts.handlers?.onBoundary();
    expect(session.getSnapshot().wordTick).toBe(1);
    tts.handlers?.onEnd();
    expect(session.getSnapshot().state).toBe('idle');
    expect(session.getSnapshot().lastTiming?.voiceMs).not.toBeNull();

    session.send('E amanhã?');
    expect(calls[1]?.body.history).toEqual([
      { from: 'director', text: 'Oi Danielly' },
      { from: 'agent', text: 'Oi! Tudo bem?' },
    ]);
    expect(calls[1]?.body.turnId).not.toBe(calls[0]?.body.turnId);
  });

  it('sends one turn per final transcript and never listens while speaking', async () => {
    const { session, calls, stt, tts, answer } = setup();
    await flush();
    session.listen();
    expect(session.getSnapshot().state).toBe('listening');
    stt.handlers?.onInterim('o que');
    expect(session.getSnapshot().interim).toBe('o que');
    stt.handlers?.onFinal('O que tenho hoje?');
    stt.handlers?.onEnd();
    expect(calls).toHaveLength(1);
    expect(session.getSnapshot().state).toBe('thinking');
    answer(0, 'Nada marcado.');
    await flush();
    tts.handlers?.onStart();
    // Pressing the mic while she talks stops her first.
    session.listen();
    expect(tts.cancels).toBeGreaterThan(0);
    expect(session.getSnapshot().state).toBe('listening');
    expect(stt.started).toBe(2);
  });

  it('drops a late answer after an interruption and cancels the request', async () => {
    vi.useFakeTimers();
    const { session, calls, tts, answer } = setup();
    session.send('Pergunta longa');
    session.interrupt();
    expect(calls[0]?.signal.aborted).toBe(true);
    expect(session.getSnapshot().state).toBe('interrupted');
    answer(0, 'Resposta atrasada');
    await vi.runAllTimersAsync();
    expect(session.getSnapshot().state).toBe('idle');
    expect(session.getSnapshot().messages.map((m) => m.text)).toEqual(['Pergunta longa']);
    expect(tts.spoken).toEqual([]);
    vi.useRealTimers();
  });

  it('a new turn replaces the one in flight', async () => {
    const { session, calls, answer } = setup({ tts: null });
    session.send('Primeira');
    session.send('Segunda');
    expect(calls[0]?.signal.aborted).toBe(true);
    answer(0, 'velha');
    answer(1, 'nova');
    await flush();
    expect(session.getSnapshot().messages.map((m) => m.text)).toEqual([
      'Primeira',
      'Segunda',
      'nova',
    ]);
    expect(session.getSnapshot().state).toBe('idle');
  });

  it('ending stops microphone, voice, request and timers; nothing gets in later', async () => {
    const { session, calls, stt, tts, answer } = setup();
    await flush();
    session.listen();
    session.send('Oi');
    session.end();
    expect(calls[0]?.signal.aborted).toBe(true);
    expect(stt.aborted).toBeGreaterThan(0);
    expect(tts.cancels).toBeGreaterThan(0);
    answer(0, 'tarde demais');
    await flush();
    const s = session.getSnapshot();
    expect(s.ended).toBe(true);
    expect(s.messages.map((m) => m.text)).toEqual(['Oi']);
    session.send('depois');
    expect(calls).toHaveLength(1);
  });

  it('shows agent errors and keeps the text fallback working', async () => {
    const { session, calls } = setup();
    session.send('Oi');
    calls[0]?.d.reject(new Error('Runner fora do ar'));
    await flush();
    expect(session.getSnapshot()).toMatchObject({ state: 'error', error: 'Runner fora do ar' });
    session.dismissError();
    session.send('De novo');
    expect(calls).toHaveLength(2);
  });

  it('falls back to captions when the voice fails', async () => {
    const { session, tts, answer } = setup();
    session.send('Oi');
    answer(0, 'Olá');
    await flush();
    tts.handlers?.onError('Nenhuma voz em português neste dispositivo.');
    expect(session.getSnapshot()).toMatchObject({
      state: 'idle',
      notice: 'Nenhuma voz em português neste dispositivo. A resposta ficou na legenda.',
    });
    expect(session.getSnapshot().messages.at(-1)?.text).toBe('Olá');
  });

  it('blocks the mic when denied and asks before remote recognition', async () => {
    const denied = setup();
    await flush();
    denied.session.listen();
    denied.stt.handlers?.onError('denied');
    denied.stt.handlers?.onEnd();
    expect(denied.session.getSnapshot().micBlocked).toBe(true);
    denied.session.listen();
    expect(denied.stt.started).toBe(1);

    const remote = setup({ stt: new FakeStt('remote') });
    await flush();
    const stt = (remote.session as unknown as { deps: { stt: FakeStt } }).deps.stt;
    remote.session.listen();
    expect(stt.started).toBe(0);
    remote.session.allowRemoteRecognition();
    remote.session.listen();
    expect(stt.started).toBe(1);

    const none = setup({ stt: new FakeStt('unavailable') });
    await flush();
    expect(none.session.getSnapshot().sttMode).toBe('unavailable');
  });

  it('keeps proposals pending until the director decides', async () => {
    const { session, answer } = setup({ tts: null });
    session.send('Marca dentista');
    answer(0, 'Deixei pronto.', [
      { kind: 'event', title: 'Dentista', date: '2026-12-21', time: '15:00', durationMinutes: 60 },
    ]);
    await flush();
    const msg = session.getSnapshot().messages.at(-1);
    expect(msg?.proposals[0]?.status).toBe('pending');
    session.setProposal(msg?.id ?? '', 0, 'done', null);
    expect(session.getSnapshot().messages.at(-1)?.proposals[0]?.status).toBe('done');
  });

  it('hands-free: listens on its own between turns, pauses while she talks, and mutes', async () => {
    const timers: Array<() => void> = [];
    const runTimers = () => {
      for (const t of timers.splice(0)) t();
    };
    const { session, stt, tts, answer } = setup({
      handsFree: true,
      setTimer: (fn) => {
        timers.push(fn);
        return timers.length;
      },
    });
    await flush(); // sttMode resolves → the mic opens by itself
    runTimers();
    expect(session.getSnapshot().state).toBe('listening');
    expect(stt.started).toBe(1);

    // Silence: no notice, it simply listens again.
    stt.handlers?.onError('no-speech');
    stt.handlers?.onEnd();
    runTimers();
    expect(session.getSnapshot().notice).toBeNull();
    expect(stt.started).toBe(2);

    // A sentence → thinking → speaking: the mic stays off until she is done.
    stt.handlers?.onFinal('Bom dia');
    expect(session.getSnapshot().state).toBe('thinking');
    answer(0, 'Bom dia, Gabriel.');
    await flush();
    tts.handlers?.onStart();
    runTimers();
    expect(session.getSnapshot().state).toBe('speaking');
    expect(stt.started).toBe(2);
    tts.handlers?.onEnd();
    runTimers();
    expect(session.getSnapshot().state).toBe('listening');
    expect(stt.started).toBe(3);

    // Mute drops what was being heard and stays quiet; unmute listens again.
    session.setMuted(true);
    runTimers();
    expect(session.getSnapshot()).toMatchObject({ state: 'idle', micMuted: true });
    expect(stt.aborted).toBeGreaterThan(0);
    expect(stt.started).toBe(3);
    session.setMuted(false);
    runTimers();
    expect(session.getSnapshot().state).toBe('listening');
    expect(stt.started).toBe(4);

    // A broken recognizer mutes the mic instead of retrying in a loop.
    stt.handlers?.onError('network');
    stt.handlers?.onEnd();
    runTimers();
    expect(session.getSnapshot().micMuted).toBe(true);
    expect(stt.started).toBe(4);
  });

  it('remembers the remote recognition consent', async () => {
    const stt = new FakeStt('remote');
    const timers: Array<() => void> = [];
    const { session } = setup({
      stt,
      handsFree: true,
      remoteAllowed: true,
      setTimer: (fn) => timers.push(fn),
    });
    await flush();
    for (const t of timers.splice(0)) t();
    expect(session.getSnapshot().state).toBe('listening');
  });
});
