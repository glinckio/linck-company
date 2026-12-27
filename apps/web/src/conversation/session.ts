import type { CallAction, CallProposal, TurnAnswer, TurnBody } from '../runner/runner-api.ts';
import type {
  ConversationState,
  EmployeeConversationProfile,
  SpeechToText,
  SttMode,
  TextToSpeech,
} from './types.ts';

/**
 * One call with one employee (ADR-0020): turns, listening, speaking, interruptions and the
 * end. UI-free and profile-agnostic, so any employee reuses it. Every turn has an id; an
 * answer that arrives after an interruption or the end of the call is dropped.
 */
export interface SessionDeps {
  profile: EmployeeConversationProfile;
  /** The Agent Gateway: one turn on the runner. */
  ask(body: TurnBody, signal: AbortSignal): Promise<TurnAnswer>;
  /** What the agent should know right now (agenda, tasks…). */
  context(): string;
  stt: SpeechToText | null;
  tts: TextToSpeech | null;
  now?: () => number;
  /** The director already allowed the browser's online recognition (remembered). */
  remoteAllowed?: boolean;
  /** Mic opens on its own between turns (default). `false` = push to talk. */
  handsFree?: boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

export type ProposalStatus = 'pending' | 'done' | 'dismissed';

export interface CallMessage {
  id: string;
  from: 'director' | 'agent';
  text: string;
  proposals: Array<{ proposal: CallProposal; status: ProposalStatus; error: string | null }>;
  /** Already done by the agent on the runner (ADR-0021); `undone` after Desfazer. */
  actions: Array<{ action: CallAction; undone: boolean; error: string | null }>;
}

export interface TurnTiming {
  /** Director stopped talking (or sent text) → answer arrived. */
  agentMs: number;
  /** Answer arrived → voice started (null: not spoken). */
  voiceMs: number | null;
}

export interface SessionSnapshot {
  state: ConversationState;
  messages: readonly CallMessage[];
  /** Live transcript while listening. */
  interim: string;
  error: string | null;
  notice: string | null;
  sttMode: SttMode | 'checking';
  /** The director allowed the browser's remote recognition service. */
  remoteAllowed: boolean;
  micBlocked: boolean;
  /** Hands-free: the mic listens on its own between turns unless the director mutes it. */
  micMuted: boolean;
  voiceOff: boolean;
  /** Increments on every spoken word: a hint for the mouth. */
  wordTick: number;
  lastTiming: TurnTiming | null;
  ended: boolean;
}

const HISTORY_TURNS = 12;
const HISTORY_TEXT = 1500;
const INTERRUPTED_MS = 700;
/** Pause before the mic opens again after she stops talking (the room's echo dies down). */
const RELISTEN_MS = 300;

export class ConversationSession {
  private readonly deps: SessionDeps;
  private snap: SessionSnapshot;
  private readonly listeners = new Set<() => void>();
  private turnSeq = 0;
  private msgSeq = 0;
  private currentTurn: string | null = null;
  private inflight: AbortController | null = null;
  private timers = new Set<unknown>();
  private turnStartedAt = 0;
  private readonly levelListeners = new Set<(level: number) => void>();
  private answeredAt = 0;

  constructor(deps: SessionDeps) {
    this.deps = deps;
    this.snap = {
      state: 'idle',
      messages: [],
      interim: '',
      error: null,
      notice: null,
      sttMode: deps.stt ? 'checking' : 'unavailable',
      remoteAllowed: deps.remoteAllowed === true,
      micBlocked: false,
      micMuted: false,
      voiceOff: !deps.tts?.available(),
      wordTick: 0,
      lastTiming: null,
      ended: false,
    };
    if (deps.stt) {
      void deps.stt.mode(deps.profile.voice.language).then(
        (mode) => this.set({ sttMode: mode }),
        () => this.set({ sttMode: 'unavailable' }),
      );
    }
  }

  // --- store plumbing (useSyncExternalStore) --------------------------------------------------

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): SessionSnapshot => this.snap;

  /** Voice loudness, many times a second: kept out of the snapshot (no React render per frame). */
  onLevel = (fn: (level: number) => void): (() => void) => {
    this.levelListeners.add(fn);
    return () => this.levelListeners.delete(fn);
  };

  private set(patch: Partial<SessionSnapshot>): void {
    if (this.snap.ended && patch.ended !== true) return;
    const before = this.snap;
    this.snap = { ...this.snap, ...patch };
    for (const l of this.listeners) l();
    // Hands-free: whenever the call goes quiet (or the mic becomes usable), listen again.
    const quiet = (st: ConversationState) => st === 'idle' || st === 'error';
    if (
      (quiet(this.snap.state) && !quiet(before.state)) ||
      before.sttMode !== this.snap.sttMode ||
      (!before.remoteAllowed && this.snap.remoteAllowed) ||
      (before.micMuted && !this.snap.micMuted)
    ) {
      this.later(() => this.autoListen(), RELISTEN_MS);
    }
  }

  /** Opens the mic when nothing else is happening and the director has not muted it. */
  private autoListen(): void {
    const s = this.snap;
    if (this.deps.handsFree === false) return;
    if (s.ended || s.micMuted || (s.state !== 'idle' && s.state !== 'error')) return;
    this.listen();
  }

  /** Mute (the mic stops; what was being heard is dropped) or unmute (listens again). */
  setMuted(muted: boolean): void {
    if (muted === this.snap.micMuted) return;
    if (muted && this.snap.state === 'listening') {
      this.deps.stt?.abort();
      this.set({ micMuted: true, state: 'idle', interim: '' });
      return;
    }
    this.set({ micMuted: muted, ...(muted ? {} : { notice: null }) });
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private later(fn: () => void, ms: number): void {
    const set = this.deps.setTimer ?? ((f: () => void, t: number) => setTimeout(f, t));
    const id = set(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
  }

  // --- director actions -----------------------------------------------------------------------

  /** Lets the browser send audio to its own recognition service (asked once per call). */
  allowRemoteRecognition(): void {
    this.set({ remoteAllowed: true, notice: null });
  }

  /** Starts listening (interrupts the character if she is talking). Called on its own between turns. */
  listen(): void {
    const { stt } = this.deps;
    const s = this.snap;
    if (s.ended || !stt || s.micBlocked || s.sttMode === 'unavailable') return;
    if (s.sttMode === 'remote' && !s.remoteAllowed) return;
    if (s.state === 'listening' || s.state === 'thinking') return;
    this.deps.tts?.prime?.();
    // MVP: never listen while she talks (she would hear herself).
    if (s.state === 'speaking') this.deps.tts?.cancel();
    // Notices stay: the mic reopens on its own and would wipe them before they are read.
    this.set({ state: 'listening', interim: '', error: null });
    stt.start(this.deps.profile.voice.language, {
      onInterim: (text) => this.set({ interim: text }),
      onFinal: (text) => {
        this.set({ interim: '' });
        this.send(text);
      },
      onError: (kind, detail) => {
        if (kind === 'denied') {
          this.set({
            micBlocked: true,
            notice: 'Microfone bloqueado. Use o campo de texto ou libere o microfone no navegador.',
          });
        } else if (kind === 'no-speech') {
          // Silence is normal with the mic always on: it simply listens again.
        } else if (kind === 'no-mic') {
          this.set({ micBlocked: true, notice: 'Nenhum microfone encontrado. Use o texto.' });
        } else if (kind === 'network') {
          // Muted, so it does not retry in a loop; unmuting tries again.
          this.set({
            micMuted: true,
            notice:
              'O reconhecimento de voz deste navegador precisa de internet. Microfone mutado.',
          });
        } else {
          this.set({
            micMuted: true,
            notice: `${detail ? `Reconhecimento falhou: ${detail}` : 'Reconhecimento falhou.'} Microfone mutado.`,
          });
        }
      },
      onEnd: () => {
        if (this.snap.state === 'listening') this.set({ state: 'idle', interim: '' });
      },
    });
  }

  /** Stops listening; what was heard is sent. */
  stopListening(): void {
    if (this.snap.state === 'listening') this.deps.stt?.stop();
  }

  /** A turn from the microphone or the text field. */
  send(raw: string): void {
    const text = raw.replace(/\s+/g, ' ').trim().slice(0, 2000);
    if (!text || this.snap.ended) return;
    this.deps.tts?.prime?.();
    this.cancelTurn();
    this.deps.tts?.cancel();
    if (this.snap.state === 'listening') this.deps.stt?.abort();
    const history = this.history();
    const turnId = `t_${++this.turnSeq}_${this.now().toString(36)}`;
    this.currentTurn = turnId;
    const ac = new AbortController();
    this.inflight = ac;
    this.turnStartedAt = this.now();
    this.set({
      state: 'thinking',
      interim: '',
      error: null,
      notice: null,
      messages: [...this.snap.messages, this.message('director', text)],
    });
    const p = this.deps.profile;
    this.deps
      .ask(
        {
          profileId: p.profileId,
          employeeId: p.employeeId,
          agentName: p.displayName,
          turnId,
          text,
          history,
          context: this.deps.context(),
        },
        ac.signal,
      )
      .then(
        (answer) => this.onAnswer(turnId, answer),
        (e: unknown) => {
          if (turnId !== this.currentTurn || ac.signal.aborted) return;
          this.currentTurn = null;
          this.inflight = null;
          this.set({
            state: 'error',
            error: e instanceof Error ? e.message : 'Falha ao falar com o agente.',
          });
        },
      );
  }

  private onAnswer(turnId: string, answer: TurnAnswer): void {
    // Late answer (interrupted, replaced or hung up): dropped.
    if (turnId !== this.currentTurn || this.snap.ended || answer.turnId !== turnId) return;
    this.currentTurn = null;
    this.inflight = null;
    this.answeredAt = this.now();
    const msg = this.message('agent', answer.reply || 'Deixei um pedido para você confirmar.');
    msg.actions = (answer.actions ?? []).map((action) => ({ action, undone: false, error: null }));
    msg.proposals = answer.proposals.map((proposal) => ({
      proposal,
      status: 'pending' as const,
      error: null,
    }));
    const timing: TurnTiming = { agentMs: this.answeredAt - this.turnStartedAt, voiceMs: null };
    this.set({ messages: [...this.snap.messages, msg], lastTiming: timing });
    const { tts } = this.deps;
    if (!answer.reply || !tts || this.snap.voiceOff) {
      this.set({ state: 'idle' });
      return;
    }
    // Speaking only starts when the voice really starts: until then she still "thinks".
    tts.speak(answer.reply, this.deps.profile.voice, {
      onStart: () => {
        if (this.snap.state !== 'thinking') return;
        this.set({
          state: 'speaking',
          lastTiming: { ...timing, voiceMs: this.now() - this.answeredAt },
        });
      },
      onBoundary: () => {
        if (this.snap.state === 'speaking') this.set({ wordTick: this.snap.wordTick + 1 });
      },
      onEnd: () => {
        if (this.snap.state === 'speaking' || this.snap.state === 'thinking') {
          this.set({ state: 'idle' });
        }
      },
      onError: (message) => {
        if (this.snap.state !== 'speaking' && this.snap.state !== 'thinking') return;
        this.set({ state: 'idle', notice: `${message} A resposta ficou na legenda.` });
      },
      onLevel: (level) => {
        if (this.snap.state !== 'speaking') return;
        for (const l of this.levelListeners) l(level);
      },
      onNotice: (message) => {
        if (!this.snap.ended) this.set({ notice: message });
      },
    });
  }

  /** Stops her talking and drops the answer being prepared. */
  interrupt(): void {
    const s = this.snap.state;
    if (s !== 'speaking' && s !== 'thinking') return;
    this.cancelTurn();
    this.deps.tts?.cancel();
    this.set({ state: 'interrupted' });
    this.later(() => {
      if (this.snap.state === 'interrupted') this.set({ state: 'idle' });
    }, INTERRUPTED_MS);
  }

  /** Voice output on/off (captions stay). */
  setVoiceOff(off: boolean): void {
    if (off && this.snap.state === 'speaking') {
      this.deps.tts?.cancel();
      this.set({ state: 'idle' });
    }
    this.set({ voiceOff: off || !this.deps.tts?.available() });
  }

  /** Updates one action card: undone, an error, or the action itself (after "Confirmar"). */
  setAction(
    messageId: string,
    index: number,
    patch: { action?: CallAction; undone?: boolean; error?: string | null },
  ) {
    this.set({
      messages: this.snap.messages.map((m) =>
        m.id !== messageId
          ? m
          : {
              ...m,
              actions: m.actions.map((a, i) => (i === index ? { ...a, ...patch } : a)),
            },
      ),
    });
  }

  setProposal(messageId: string, index: number, status: ProposalStatus, error: string | null) {
    this.set({
      messages: this.snap.messages.map((m) =>
        m.id !== messageId
          ? m
          : {
              ...m,
              proposals: m.proposals.map((p, i) => (i === index ? { ...p, status, error } : p)),
            },
      ),
    });
  }

  dismissError(): void {
    if (this.snap.state === 'error') this.set({ state: 'idle', error: null });
  }

  /** Hangs up: microphone, voice, request and timers stop; nothing else gets in. */
  end(): void {
    if (this.snap.ended) return;
    this.cancelTurn();
    this.deps.stt?.abort();
    this.deps.tts?.cancel();
    this.deps.tts?.dispose?.();
    const clear = this.deps.clearTimer ?? ((id: unknown) => clearTimeout(id as number));
    for (const t of this.timers) clear(t);
    this.timers.clear();
    this.set({ state: 'idle', interim: '', ended: true });
    this.listeners.clear();
    this.levelListeners.clear();
  }

  // --- helpers --------------------------------------------------------------------------------

  private cancelTurn(): void {
    this.currentTurn = null;
    this.inflight?.abort();
    this.inflight = null;
  }

  private message(from: CallMessage['from'], text: string): CallMessage {
    return { id: `m${++this.msgSeq}`, from, text, proposals: [], actions: [] };
  }

  private history(): TurnBody['history'] {
    return this.snap.messages.slice(-HISTORY_TURNS).map((m) => ({
      from: m.from,
      text: m.text.length > HISTORY_TEXT ? `${m.text.slice(0, HISTORY_TEXT - 1)}…` : m.text,
    }));
  }
}
