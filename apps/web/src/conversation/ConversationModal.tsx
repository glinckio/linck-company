import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSimStore } from '../bridge/sim-store.ts';
import { useUiStore } from '../bridge/ui-store.ts';
import { loadFinance, localToday } from '../runner/finance.ts';
import { fetchSpeech, RunnerError, sendTurn, type TurnBody } from '../runner/runner-api.ts';
import { runnerAuth, useRunnerStore } from '../runner/runner-store.ts';
import { btn, btnPrimary, input } from '../ui/shared/ui.tsx';
import { ROLE_LABEL } from '../ui/theme/labels.ts';
import {
  canUndo,
  confirmAction,
  describeAction,
  needsConfirm,
  settleAction,
  undoAction,
  undoLabel,
  undoneLabel,
} from './actions.ts';
import { CallAvatar } from './CallAvatar.tsx';
import { buildCallContext, buildClockContext, buildTeamContext } from './context.ts';
import { ElevenLabsTextToSpeech } from './eleven-voice.ts';
import { conversationProfileFor } from './profiles.ts';
import { applyProposal, describeProposal } from './proposals.ts';
import { type CallMessage, ConversationSession, type SessionSnapshot } from './session.ts';
import { BrowserSpeechToText, BrowserTextToSpeech, DEFAULT_PAUSE_MS } from './speech.ts';
import type { ConversationState, EmployeeConversationProfile } from './types.ts';

const STATE_TEXT: Record<ConversationState, string> = {
  idle: 'Pronta para ouvir',
  listening: 'Ouvindo…',
  thinking: 'Pensando…',
  speaking: 'Falando',
  interrupted: 'Interrompida',
  error: 'Erro',
};
const STATE_DOT: Record<ConversationState, string> = {
  idle: 'bg-ok',
  listening: 'bg-accent animate-pulse',
  thinking: 'bg-accent-2 animate-pulse',
  speaking: 'bg-accent',
  interrupted: 'bg-warn',
  error: 'bg-danger',
};

const seconds = (ms: number) =>
  `${(ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s`;

/** The Agent Gateway on the browser side: the runner, or a clear error. */
async function ask(body: TurnBody, signal: AbortSignal) {
  const auth = runnerAuth();
  if (!auth) {
    throw new RunnerError(
      'Runner dos agentes não conectado. Conecte no inspetor do Marcos (Financeiro) e tente de novo.',
    );
  }
  const answer = await sendTurn(auth.url, auth.token, { ...body, today: localToday() }, signal);
  // A late answer (interrupted or hung up) must not act: the session drops it unread.
  if (signal.aborted) return answer;
  const actions = await Promise.all(
    (answer.actions ?? []).map((x) => settleAction(x, body.employeeId)),
  );
  // The accountant already changed the book: the Finance window shows it at once.
  if (
    actions.some(
      (x) =>
        x.kind.startsWith('entry_') ||
        x.kind.startsWith('recurring_') ||
        /^(expected|usual|note)_/.test(x.kind) ||
        x.kind === 'balance_set',
    )
  ) {
    void loadFinance();
  }
  return { ...answer, actions };
}

/**
 * Voice call with an employee (ADR-0020). Looks like a video call; the character is drawn
 * in the browser. Closing it hangs up: microphone, voice, request and timers stop.
 */
export function ConversationModal({ employeeId }: { employeeId: string }) {
  const employee = useSimStore((s) => s.employees.find((e) => e.id === employeeId));
  const departments = useSimStore((s) => s.departments);
  const close = () => useUiStore.getState().openModal(null);
  const outfit = departments.find((d) => d.id === employee?.departmentId)?.color ?? '#3b4a6b';
  // The profile is fixed for the whole call (the look does not change mid-call).
  const [profile] = useState(() => (employee ? conversationProfileFor(employee, outfit) : null));
  const [session, setSession] = useState<ConversationSession | null>(null);

  useEffect(() => {
    if (!profile) return;
    const s = new ConversationSession({
      profile,
      remoteAllowed: remoteRecognitionAllowed(),
      ask: (body, signal) => ask(body, signal),
      context: () => {
        const v = useSimStore.getState();
        if (profile.context === 'clock') return buildClockContext(v);
        if (profile.context === 'team') {
          const { positions, ...rest } = v;
          return buildTeamContext({
            ...rest,
            roleLabel: (r) => ROLE_LABEL[r as keyof typeof ROLE_LABEL] ?? r,
            // The recruiter also knows her open positions.
            ...(profile.profileId === 'recruiter'
              ? { positions: positions.filter((p) => p.recruiterId === employeeId) }
              : {}),
          });
        }
        return buildCallContext({
          directorName: v.directorName,
          startDate: v.startDate,
          minute: v.minute,
          agenda: v.agenda,
          meetings: v.meetings,
          directorTasks: v.directorTasks,
        });
      },
      stt: new BrowserSpeechToText({ pauseMs: savedPause }),
      tts: new ElevenLabsTextToSpeech({
        fetchAudio: (text, signal) => {
          const auth = runnerAuth();
          if (!auth)
            return Promise.reject(
              Object.assign(new Error('runner não conectado'), { status: 503 }),
            );
          return fetchSpeech(auth.url, auth.token, { profileId: profile.profileId, text }, signal);
        },
        fallback: new BrowserTextToSpeech(),
      }),
    });
    setSession(s);
    return () => s.end();
  }, [profile, employeeId]);

  if (!profile) {
    return (
      <Shell onClose={close} title="Conversa">
        <p className="p-6 text-sm text-ink-soft">Esta pessoa não atende chamadas ainda.</p>
      </Shell>
    );
  }
  return (
    <Shell onClose={close} title={`Conversa com ${profile.displayName}`}>
      {session && <Call session={session} profile={profile} onEnd={close} />}
    </Shell>
  );
}

function Shell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-night/80 p-2 backdrop-blur-sm sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="call-modal"
        className="glass panel-in flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl"
      >
        {children}
      </div>
    </div>
  );
}

function Call({
  session,
  profile,
  onEnd,
}: {
  session: ConversationSession;
  profile: EmployeeConversationProfile;
  onEnd: () => void;
}) {
  const s = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const runnerConnected = useRunnerStore((r) => r.status === 'connected' || r.status === 'syncing');
  const [captions, setCaptions] = useState(true);
  const [text, setText] = useState('');
  const [pause, setPause] = useState(savedPause);
  const lastAgent = [...s.messages].reverse().find((m) => m.from === 'agent');
  const micReady =
    !s.micBlocked && (s.sttMode === 'local' || (s.sttMode === 'remote' && s.remoteAllowed));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    session.send(text);
    setText('');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* "Video". */}
        <div className="relative aspect-video w-full overflow-hidden bg-night">
          <CallAvatar
            profile={profile}
            state={s.state}
            wordTick={s.wordTick}
            subscribeLevel={session.onLevel}
          />
          <div className="absolute top-3 left-3 rounded-lg bg-night/70 px-2.5 py-1.5 backdrop-blur">
            <div className="text-sm font-semibold">{profile.displayName}</div>
            <div className="text-[11px] text-ink-soft">
              {ROLE_LABEL[profile.role as keyof typeof ROLE_LABEL] ?? profile.role}
            </div>
          </div>
          <div
            data-testid="call-state"
            data-state={s.state}
            aria-live="polite"
            className="absolute top-3 right-3 flex items-center gap-2 rounded-full bg-night/70 px-3 py-1 text-xs backdrop-blur"
          >
            <span className={`h-2 w-2 rounded-full ${STATE_DOT[s.state]}`} />
            {STATE_TEXT[s.state]}
          </div>
          {captions && (s.interim || (lastAgent && s.state === 'speaking')) && (
            <p
              data-testid="call-caption"
              className="absolute inset-x-6 bottom-4 mx-auto max-w-3xl rounded-lg bg-night/75 px-3 py-2 text-center text-sm leading-snug backdrop-blur"
            >
              {s.interim ? <span className="text-ink-soft">{s.interim}</span> : lastAgent?.text}
            </p>
          )}
        </div>

        {/* Notices. */}
        <div className="space-y-2 px-3 pt-3 empty:hidden">
          {!runnerConnected && (
            <p data-testid="call-no-runner" className="text-xs text-warn">
              Runner dos agentes não conectado: conecte no inspetor do Marcos (Financeiro) para a{' '}
              {profile.displayName.split(' ')[0]} responder.
            </p>
          )}
          {s.sttMode === 'remote' && !s.remoteAllowed && !s.micBlocked && (
            <div
              data-testid="call-remote-consent"
              className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs"
            >
              <span className="min-w-0 flex-1 text-ink-soft">
                Este navegador reconhece a fala num serviço online dele: o áudio sai deste
                dispositivo enquanto o microfone estiver ligado. Nada é gravado aqui.
              </span>
              <button
                type="button"
                className={btn}
                data-testid="call-allow-remote"
                onClick={() => {
                  rememberRemoteRecognition();
                  session.allowRemoteRecognition();
                }}
              >
                Permitir
              </button>
            </div>
          )}
          {s.sttMode === 'unavailable' && (
            <p className="text-xs text-ink-soft">
              Este navegador não reconhece fala. Converse pelo campo de texto.
            </p>
          )}
          {s.notice && (
            <p data-testid="call-notice" className="text-xs text-warn">
              {s.notice}
            </p>
          )}
          {s.error && (
            <p data-testid="call-error" className="flex items-center gap-2 text-xs text-danger">
              <span className="min-w-0 flex-1">{s.error}</span>
              <button type="button" className={btn} onClick={() => session.dismissError()}>
                OK
              </button>
            </p>
          )}
        </div>

        {/* Controls. */}
        <div className="flex flex-wrap items-center justify-center gap-2 px-3 py-3">
          <button
            type="button"
            data-testid="call-mic"
            aria-pressed={s.micMuted}
            disabled={!micReady && !s.micMuted}
            title={s.micMuted ? 'Ligar o microfone' : 'Mutar o microfone'}
            className={`rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-40 ${
              s.micMuted ? 'bg-danger/80 text-paper' : 'border border-line hover:bg-paper-2'
            }`}
            onClick={() => session.setMuted(!s.micMuted)}
          >
            {s.micMuted ? '🔇 Microfone mutado' : '🎤 Mutar'}
          </button>
          <button
            type="button"
            data-testid="call-done"
            disabled={s.state !== 'listening' || !s.interim}
            title="Envia o que você já falou, sem esperar a pausa"
            className={`${btnPrimary} py-2 disabled:opacity-40`}
            onClick={() => session.stopListening()}
          >
            Terminei de falar
          </button>
          <button
            type="button"
            data-testid="call-interrupt"
            disabled={s.state !== 'speaking' && s.state !== 'thinking'}
            className={`${btn} py-2 disabled:opacity-40`}
            onClick={() => session.interrupt()}
          >
            Interromper
          </button>
          <button
            type="button"
            data-testid="call-voice"
            aria-pressed={!s.voiceOff}
            className={`${btn} py-2`}
            onClick={() => session.setVoiceOff(!s.voiceOff)}
          >
            {s.voiceOff ? '🔇 Voz desligada' : '🔊 Voz ligada'}
          </button>
          <button
            type="button"
            data-testid="call-captions"
            aria-pressed={captions}
            className={`${btn} py-2`}
            onClick={() => setCaptions((c) => !c)}
          >
            {captions ? 'Legendas ligadas' : 'Legendas desligadas'}
          </button>
          <button
            type="button"
            data-testid="call-end"
            className="rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white hover:brightness-110"
            onClick={() => {
              session.end();
              onEnd();
            }}
          >
            Encerrar
          </button>
          <label className="flex items-center gap-1.5 text-xs text-ink-soft">
            Enviar depois de
            <select
              data-testid="call-pause"
              className="rounded-lg border border-line bg-paper px-2 py-1.5 text-ink"
              value={String(pause)}
              onChange={(e) => {
                const ms = e.target.value === 'null' ? null : Number(e.target.value);
                rememberPause(ms);
                setPause(ms);
              }}
            >
              {PAUSES.map(([ms, label]) => (
                <option key={label} value={String(ms)}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <form onSubmit={submit} className="flex gap-2 px-3 pb-3">
          <input
            data-testid="call-text"
            className={`${input} py-2 text-sm`}
            value={text}
            maxLength={2000}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Escreva para ${profile.displayName.split(' ')[0]}…`}
            aria-label="Mensagem por texto"
          />
          <button
            type="submit"
            data-testid="call-send"
            className={`${btnPrimary} py-2`}
            disabled={!text.trim()}
          >
            Enviar
          </button>
        </form>
      </div>

      {/* Transcript. */}
      {captions && <Transcript session={session} snap={s} profile={profile} />}
    </div>
  );
}

function Transcript({
  session,
  snap,
  profile,
}: {
  session: ConversationSession;
  snap: SessionSnapshot;
  profile: EmployeeConversationProfile;
}) {
  const end = useRef<HTMLDivElement>(null);
  const count = snap.messages.length;
  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView?.({ block: 'end' });
  }, [count]);
  return (
    <aside
      data-testid="call-transcript"
      aria-label="Transcrição da conversa"
      className="flex max-h-72 min-h-0 flex-col border-t border-line lg:max-h-none lg:w-80 lg:border-t-0 lg:border-l"
    >
      <h3 className="px-3 pt-3 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
        Transcrição (não é guardada)
      </h3>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-sm">
        {snap.messages.length === 0 && (
          <p className="text-xs text-ink-soft">
            Pode falar com calma: envio quando você fizer uma pausa ou clicar em “Terminei de
            falar”. Também dá para escrever. {profile.displayName.split(' ')[0]}{' '}
            {profile.intro ?? 'responde pelo que sabe; mudanças só com a sua confirmação.'}
          </p>
        )}
        {snap.messages.map((m) => (
          <Message
            key={m.id}
            m={m}
            session={session}
            name={profile.displayName.split(' ')[0] ?? ''}
          />
        ))}
        <div ref={end} />
      </div>
      {snap.lastTiming && (
        <p data-testid="call-timing" className="px-3 pb-2 text-[10px] text-ink-soft">
          Última resposta em {seconds(snap.lastTiming.agentMs)}
          {snap.lastTiming.voiceMs !== null && ` · voz em ${seconds(snap.lastTiming.voiceMs)}`}
        </p>
      )}
    </aside>
  );
}

function Message({
  m,
  session,
  name,
}: {
  m: CallMessage;
  session: ConversationSession;
  name: string;
}) {
  const startDate = useSimStore((s) => s.startDate);
  return (
    <div data-testid={`call-msg-${m.from}`} className={m.from === 'director' ? 'text-right' : ''}>
      <div className="text-[10px] text-ink-soft">{m.from === 'director' ? 'Você' : name}</div>
      <div
        className={`inline-block rounded-xl px-2.5 py-1.5 text-left ${
          m.from === 'director' ? 'bg-accent/15' : 'bg-paper-2'
        }`}
      >
        {m.text}
      </div>
      {m.proposals.map((p, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: proposals never reorder.
          key={i}
          data-testid="call-proposal"
          data-status={p.status}
          className="mt-1.5 rounded-lg border border-accent/40 p-2 text-xs"
        >
          <div>{describeProposal(p.proposal)}</div>
          {p.status === 'pending' ? (
            <div className="mt-1.5 flex gap-1.5">
              <button
                type="button"
                data-testid="call-proposal-confirm"
                className={btnPrimary}
                onClick={() => {
                  const error = applyProposal(p.proposal, startDate);
                  session.setProposal(m.id, i, error ? 'pending' : 'done', error);
                }}
              >
                Confirmar
              </button>
              <button
                type="button"
                className={btn}
                onClick={() => session.setProposal(m.id, i, 'dismissed', null)}
              >
                Descartar
              </button>
            </div>
          ) : (
            <div className="mt-1 text-ink-soft">
              {p.status === 'done' ? '✓ Feito' : 'Descartado'}
            </div>
          )}
          {p.error && <div className="mt-1 text-warn">{p.error}</div>}
        </div>
      ))}
      {m.actions.map((a, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: actions never reorder.
          key={i}
          data-testid="call-action"
          data-kind={a.action.kind}
          data-undone={a.undone}
          className={`mt-1.5 rounded-lg border p-2 text-xs ${
            a.action.kind === 'rejected' ? 'border-warn/50 text-warn' : 'border-ok/40'
          }`}
        >
          <div className={a.undone ? 'line-through opacity-60' : ''}>
            {describeAction(a.action)}
          </div>
          {needsConfirm(a.action) && (
            <ConfirmAction
              onConfirm={async () => {
                const done = await confirmAction(a.action);
                if (typeof done === 'string') session.setAction(m.id, i, { error: done });
                else session.setAction(m.id, i, { action: done, error: null });
              }}
            />
          )}
          {canUndo(a.action) &&
            (a.undone ? (
              <div className="mt-1 text-ink-soft">{undoneLabel(a.action)}</div>
            ) : (
              <button
                type="button"
                data-testid="call-action-undo"
                className={`${btn} mt-1.5`}
                onClick={() =>
                  void undoAction(a.action).then((error) =>
                    session.setAction(m.id, i, { undone: error === null, error }),
                  )
                }
              >
                {undoLabel(a.action)}
              </button>
            ))}
          {a.error && <div className="mt-1 text-warn">{a.error}</div>}
        </div>
      ))}
    </div>
  );
}

/** "Confirmar" of an action that waits for the director (new repository, plan). */
function ConfirmAction({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      data-testid="call-action-confirm"
      className={`${btnPrimary} mt-1.5`}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void onConfirm().finally(() => setBusy(false));
      }}
    >
      {busy ? 'Fazendo…' : 'Confirmar'}
    </button>
  );
}

const REMOTE_OK_KEY = 'empresa-virtual/call-remote-recognition';

/** The director allowed the browser's online recognition once: not asked again on every call. */
function remoteRecognitionAllowed(): boolean {
  try {
    return localStorage.getItem(REMOTE_OK_KEY) === 'yes';
  } catch {
    return false;
  }
}

function rememberRemoteRecognition(): void {
  try {
    localStorage.setItem(REMOTE_OK_KEY, 'yes');
  } catch {
    // private mode: asked again next call
  }
}

const PAUSE_KEY = 'empresa.call.pause';
/** Silence that sends what the director said; null = only the button sends. */
const PAUSES: ReadonlyArray<readonly [number | null, string]> = [
  [2000, '2 s de pausa'],
  [DEFAULT_PAUSE_MS, '3 s de pausa'],
  [5000, '5 s de pausa'],
  [8000, '8 s de pausa'],
  [null, 'clicar no botão'],
];

function savedPause(): number | null {
  try {
    const raw = localStorage.getItem(PAUSE_KEY);
    const hit = PAUSES.find(([ms]) => String(ms) === raw);
    return hit ? hit[0] : DEFAULT_PAUSE_MS;
  } catch {
    return DEFAULT_PAUSE_MS;
  }
}

function rememberPause(ms: number | null): void {
  try {
    localStorage.setItem(PAUSE_KEY, String(ms));
  } catch {
    // private mode: back to the default next call
  }
}
