import { useEffect, useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import {
  type ContentCycle,
  type ContentLimits,
  type ContentStepKind,
  type ContentView,
  type CycleAction,
  readMedia,
  type VoiceView,
} from '../../runner/content-api.ts';
import {
  actOnVideo,
  CONTENT_STEP,
  CYCLE_STATUS_LABEL,
  contentTeam,
  cycleTitle,
  openCycle,
  saveSettings,
  startVideo,
  useContentStore,
  WORKING,
} from '../../runner/content-store.ts';
import { runnerAuth, useRunnerStore } from '../../runner/runner-store.ts';
import { useContentPolling, when } from '../panels/ContentPanel.tsx';
import { Field, Modal } from '../shared/Modal.tsx';
import { btn, btnPrimary, input, SectionTitle } from '../shared/ui.tsx';
import { ROLE_LABEL } from '../theme/labels.ts';
import { ChannelSummary, ChannelTab, useChannel } from './StudioChannel.tsx';
import { UploadBox } from './StudioUpload.tsx';

const close = () => useUiStore.getState().openModal(null);
const card = 'rounded-xl border border-line bg-paper-2/40 p-3';

const TABS = [
  ['video', 'Vídeo atual'],
  ['channel', 'Canal'],
  ['schedule', 'Agenda e limites'],
  ['history', 'Histórico'],
] as const;
type Tab = (typeof TABS)[number][0];

/**
 * The channel's studio (ADR-0025): watch the video, decide on that exact version, and see who
 * is doing what. Nothing is published from here before the director approves.
 */
export function StudioModal() {
  const connected = useRunnerStore((s) => s.url !== null);
  const view = useContentStore((s) => s.view);
  const loadError = useContentStore((s) => s.error);
  const [tab, setTab] = useState<Tab>('video');
  useContentPolling();
  const open = openCycle(view);
  const sentIds = (view?.cycles ?? []).flatMap((c) => c.upload?.videoId ?? []);
  const online = connected && view?.publishing.connected === true;
  const channel = useChannel(online, sentIds);

  return (
    <Modal title="Estúdio · NaN Sentido" onClose={close} testId="studio-modal" width="w-[68rem]">
      {!connected ? (
        <p data-testid="studio-offline" className="text-xs text-ink-soft">
          Conecte o runner na Contabilidade (Marcos, 1º andar) para o estúdio funcionar.
        </p>
      ) : !view ? (
        <p className="text-xs text-ink-soft">{loadError ?? 'Abrindo o estúdio…'}</p>
      ) : (
        <>
          {online && <ChannelSummary channel={channel} onOpen={() => setTab('channel')} />}
          <div role="tablist" className="mb-3 flex gap-1">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                data-testid={`studio-tab-${id}`}
                className={tab === id ? btnPrimary : btn}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {loadError && <p className="mb-2 text-xs text-warn">{loadError}</p>}
          {tab === 'video' && <Waiting cycles={view.cycles} />}
          {tab === 'video' &&
            (open ? <CurrentVideo key={open.id} cycle={open} /> : <StartVideo view={view} />)}
          {tab === 'video' && view.voice && <VoiceBalance voice={view.voice} />}
          {tab === 'channel' && <ChannelTab publishing={view.publishing} channel={channel} />}
          {tab === 'schedule' && <Schedule view={view} />}
          {tab === 'history' && <History cycles={view.cycles} />}
        </>
      )}
    </Modal>
  );
}

/** Runs one action at a time and keeps its error on screen. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<string | null>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    const e = await work();
    setBusy(false);
    setError(e);
    return e === null;
  };
  return { busy, error, run };
}

/** Approved, sent and with an hour set: nothing to do but wait. */
function Waiting({ cycles }: { cycles: readonly ContentCycle[] }) {
  const list = cycles.filter((c) => c.status === 'SCHEDULED');
  if (list.length === 0) return null;
  return (
    <ul className="mb-3 space-y-2 text-xs">
      {list.map((c) => (
        <li
          key={c.id}
          data-testid="studio-scheduled"
          className={`${card} flex items-center gap-3 py-2`}
        >
          <CycleThumb cycle={c} className="h-16" />
          <span>
            <b className="block">{cycleTitle(c)}</b>
            <span className="text-ink-soft">
              O YouTube publica em {c.upload?.publishAt ? when(c.upload.publishAt) : '—'}. Para
              mudar ou desistir, use o YouTube Studio.
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function StartVideo({ view }: { view: ContentView }) {
  const employees = useSimStore((s) => s.employees);
  const [topic, setTopic] = useState('');
  const { busy, error, run } = useAction();
  const { team, missing } = contentTeam(employees);
  const { demo, unavailable } = view.producer;
  const blocked =
    unavailable ??
    (missing.length > 0
      ? `falta na equipe: ${missing.map((r) => ROLE_LABEL[r]).join(', ')}`
      : null);
  return (
    <section className={card}>
      <h3 className="text-sm font-semibold">Nenhum vídeo em andamento</h3>
      <p className="mt-1 text-xs text-ink-soft">
        A equipe faz um vídeo por vez e para na sua aprovação.
        {view.settings.nextAt && ` Próxima produção pela agenda: ${when(view.settings.nextAt)}.`}
      </p>
      {demo && <DemoNote />}
      <div className="mt-3 max-w-lg">
        <Field label="Assunto (opcional: em branco, a equipe escolhe)">
          <input
            data-testid="studio-topic"
            className={input}
            maxLength={300}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
        </Field>
      </div>
      {blocked && (
        <p data-testid="studio-unavailable" className="mt-2 text-xs text-warn">
          Não dá para começar: {blocked}.
        </p>
      )}
      {error && <p className="mt-2 text-xs text-warn">{error}</p>}
      <button
        type="button"
        data-testid="studio-start"
        className={`${btnPrimary} mt-3`}
        disabled={busy || blocked !== null}
        onClick={() => void run(() => startVideo(team, topic.trim()))}
      >
        {demo ? 'Começar ensaio' : 'Produzir um vídeo'}
      </button>
    </section>
  );
}

function DemoNote() {
  return (
    <p
      data-testid="studio-demo"
      className="mt-2 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-xs"
    >
      <b>Ensaio.</b> Serve para testar o estúdio: o vídeo sai sem a voz do canal, termina na sua
      aprovação e nunca é publicado.
    </p>
  );
}

function CurrentVideo({ cycle }: { cycle: ContentCycle }) {
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <CycleThumb cycle={cycle} testId="studio-thumbnail" className="h-24" />
        <h3 className="text-base font-bold">{cycleTitle(cycle)}</h3>
        <span
          data-testid="studio-status"
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            cycle.status === 'AWAITING_APPROVAL'
              ? 'bg-accent text-night'
              : 'border border-line text-ink-soft'
          }`}
        >
          {CYCLE_STATUS_LABEL[cycle.status]}
        </span>
        {cycle.video && (
          <span className="text-xs text-ink-soft">
            versão {cycle.video.version} · {Math.round(cycle.video.durationSeconds)} s
          </span>
        )}
      </div>
      {cycle.demo && <DemoNote />}
      {cycle.error && (
        <p data-testid="studio-error" className="mt-2 text-xs text-warn">
          Motivo: {cycle.error}
        </p>
      )}
      <div className="mt-3 grid gap-4 lg:grid-cols-[17rem_1fr_19rem]">
        <Preview cycle={cycle} />
        <div className="min-w-0 space-y-3">
          <Decision cycle={cycle} />
          <UploadBox cycle={cycle} />
          <Brief cycle={cycle} />
        </div>
        <div className="min-w-0 space-y-3">
          <Steps cycle={cycle} />
          <Resources cycle={cycle} />
        </div>
      </div>
    </>
  );
}

/** Downloads a file of the current version and hands back a local address. */
function useMedia(cycle: ContentCycle, which: 'video' | 'thumbnail') {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const version = cycle.video?.version ?? null;
  useEffect(() => {
    const auth = runnerAuth();
    if (version === null || !auth) return;
    const gone = new AbortController();
    let made: string | null = null;
    setFailed(false);
    readMedia(auth.url, auth.token, cycle.id, which, gone.signal)
      .then((blob) => {
        if (gone.signal.aborted) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => {
        if (!gone.signal.aborted) setFailed(true);
      });
    return () => {
      gone.abort();
      setUrl(null);
      if (made) URL.revokeObjectURL(made);
    };
  }, [cycle.id, version, which]);
  return { url, failed };
}

/** The thumbnail our team made for the current version. */
function CycleThumb({
  cycle,
  testId,
  className,
}: {
  cycle: ContentCycle;
  testId?: string;
  className: string;
}) {
  const { url } = useMedia(cycle, 'thumbnail');
  if (!url) return null;
  return (
    <img
      data-testid={testId}
      src={url}
      alt="Thumbnail do vídeo"
      className={`rounded-lg border border-line ${className}`}
    />
  );
}

function Preview({ cycle }: { cycle: ContentCycle }) {
  const video = useMedia(cycle, 'video');
  if (!cycle.video) {
    return (
      <div className="flex aspect-[9/16] items-center justify-center rounded-xl border border-dashed border-line p-4 text-center text-xs text-ink-soft">
        O vídeo aparece aqui depois da renderização.
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex aspect-[9/16] items-center justify-center overflow-hidden rounded-xl border border-line bg-black">
        {video.url ? (
          // biome-ignore lint/a11y/useMediaCaption: the videos carry burned-in captions.
          <video
            data-testid="studio-video"
            src={video.url}
            controls
            playsInline
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="text-xs text-ink-soft">
            {video.failed ? 'Não consegui baixar o vídeo.' : 'Baixando o vídeo…'}
          </span>
        )}
      </div>
    </div>
  );
}

const REDO: readonly ContentStepKind[] = [
  'TOPIC',
  'SCRIPT',
  'STORYBOARD',
  'PRODUCTION',
  'THUMBNAIL',
];

function Decision({ cycle }: { cycle: ContentCycle }) {
  const { busy, error, run } = useAction();
  const act = (action: CycleAction) => run(() => actOnVideo(cycle.id, action));
  const [panel, setPanel] = useState<'none' | 'revise' | 'reject' | 'cancel'>('none');
  const [text, setText] = useState('');
  const [from, setFrom] = useState<ContentStepKind>('SCRIPT');
  const [title, setTitle] = useState(cycle.video?.title ?? '');
  const [description, setDescription] = useState(cycle.video?.description ?? '');
  // A new version (or an edit saved elsewhere) replaces what was typed.
  useEffect(() => {
    setTitle(cycle.video?.title ?? '');
    setDescription(cycle.video?.description ?? '');
  }, [cycle.video?.title, cycle.video?.description]);

  const decidable = cycle.status === 'AWAITING_APPROVAL' || cycle.status === 'APPROVED';
  const onYouTube = cycle.status === 'UPLOADING' || cycle.status === 'UPLOADED';
  const working = WORKING.includes(cycle.status);
  const stopped = ['PAUSED', 'BLOCKED', 'FAILED'].includes(cycle.status);
  const edited =
    cycle.video !== null &&
    (title.trim() !== cycle.video.title || description.trim() !== cycle.video.description);
  const toggle = (p: typeof panel) => {
    setPanel((now) => (now === p ? 'none' : p));
    setText('');
  };
  const send = async (action: CycleAction) => {
    if (await act(action)) toggle('none');
  };

  return (
    <section className={card}>
      <SectionTitle>{onYouTube ? 'Texto do vídeo' : 'Sua decisão'}</SectionTitle>
      {cycle.video && (
        <div className="mb-3 space-y-2">
          <Field label={`Título (${title.length}/100)`}>
            <input
              data-testid="studio-title"
              className={input}
              maxLength={100}
              disabled={!decidable}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Descrição">
            <textarea
              data-testid="studio-description"
              className={`${input} h-24 resize-y`}
              maxLength={5000}
              disabled={!decidable}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          {edited && (
            <button
              type="button"
              data-testid="studio-save-text"
              className={btn}
              disabled={busy || !title.trim()}
              onClick={() => void act({ action: 'metadata', title, description })}
            >
              Salvar título e descrição
            </button>
          )}
        </div>
      )}
      {cycle.status === 'APPROVED' && (
        <p data-testid="studio-approved" className="mb-2 text-xs text-ok">
          Você aprovou esta versão. Ela está guardada; nada foi publicado.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {cycle.status === 'AWAITING_APPROVAL' && (
          <button
            type="button"
            data-testid="studio-approve"
            className={btnPrimary}
            disabled={busy || edited || !cycle.hash}
            title={edited ? 'Salve o título e a descrição antes' : undefined}
            onClick={() => cycle.hash && void act({ action: 'approve', hash: cycle.hash })}
          >
            Aprovar esta versão
          </button>
        )}
        {decidable && (
          <>
            <button
              type="button"
              data-testid="studio-revise"
              className={btn}
              onClick={() => toggle('revise')}
            >
              Pedir ajuste
            </button>
            <button
              type="button"
              data-testid="studio-reject"
              className={btn}
              onClick={() => toggle('reject')}
            >
              Rejeitar
            </button>
          </>
        )}
        {working && (
          <button
            type="button"
            data-testid="studio-pause"
            className={btn}
            disabled={busy}
            onClick={() => void act({ action: 'pause' })}
          >
            Pausar
          </button>
        )}
        {stopped && (
          <button
            type="button"
            data-testid="studio-resume"
            className={btnPrimary}
            disabled={busy}
            onClick={() => void act({ action: 'resume' })}
          >
            {cycle.status === 'BLOCKED' ? 'Liberar mais uma rodada' : 'Continuar'}
          </button>
        )}
        {(working || stopped) && (
          <button
            type="button"
            data-testid="studio-cancel"
            className={btn}
            onClick={() => toggle('cancel')}
          >
            Cancelar vídeo
          </button>
        )}
      </div>
      {error && (
        <p data-testid="studio-action-error" className="mt-2 text-xs text-warn">
          {error}
        </p>
      )}
      {panel === 'revise' && (
        <div className="mt-3 space-y-2">
          <Field label="O que mudar">
            <textarea
              data-testid="studio-comment"
              className={`${input} h-20 resize-y`}
              maxLength={5000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          <Field label="Refazer a partir de">
            <select
              data-testid="studio-from"
              className={input}
              value={from}
              onChange={(e) => setFrom(e.target.value as ContentStepKind)}
            >
              {REDO.map((k) => (
                <option key={k} value={k}>
                  {CONTENT_STEP[k].label}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            data-testid="studio-send-revise"
            className={btnPrimary}
            disabled={busy || !text.trim()}
            onClick={() => void send({ action: 'revise', comment: text.trim(), from })}
          >
            Enviar para a equipe
          </button>
        </div>
      )}
      {panel === 'reject' && (
        <div className="mt-3 space-y-2">
          <Field label="Motivo (opcional)">
            <input
              data-testid="studio-reason"
              className={input}
              maxLength={500}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          <button
            type="button"
            data-testid="studio-send-reject"
            className={btn}
            disabled={busy}
            onClick={() => void send({ action: 'reject', reason: text.trim() })}
          >
            Rejeitar e encerrar este vídeo
          </button>
        </div>
      )}
      {panel === 'cancel' && (
        <div className="mt-3 flex items-center gap-2 text-xs">
          <span>Encerrar este vídeo sem terminar?</span>
          <button
            type="button"
            data-testid="studio-send-cancel"
            className={btn}
            disabled={busy}
            onClick={() => void send({ action: 'cancel' })}
          >
            Sim, cancelar
          </button>
        </div>
      )}
    </section>
  );
}

function Brief({ cycle }: { cycle: ContentCycle }) {
  return (
    <section className={`${card} text-xs`}>
      <SectionTitle>Pauta</SectionTitle>
      {cycle.topic ? (
        <>
          <p className="font-semibold">{cycle.topic.title}</p>
          <p className="mt-1 text-ink-soft">{cycle.topic.reason}</p>
          {cycle.topic.references.length > 0 && (
            <ul className="mt-2 space-y-0.5">
              {cycle.topic.references.map((r) => (
                <li key={r.url}>
                  {/^https:\/\//.test(r.url) ? (
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-accent hover:underline"
                    >
                      {r.title}
                    </a>
                  ) : (
                    r.title
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="text-ink-soft">
          {cycle.requestedTopic ? `Você pediu: ${cycle.requestedTopic}` : 'Ainda não escolhida.'}
        </p>
      )}
      {cycle.script && (
        <details className="mt-3">
          <summary className="cursor-pointer text-ink-soft">Roteiro</summary>
          <p className="mt-1 whitespace-pre-wrap">{cycle.script}</p>
        </details>
      )}
      {cycle.qa && (
        <div data-testid="studio-qa" className="mt-3">
          <SectionTitle>Revisão técnica · {cycle.qa.passed ? 'passou' : 'reprovou'}</SectionTitle>
          <ul className="space-y-0.5">
            {cycle.qa.checks.map((c) => (
              <li key={c.name}>
                <span className={c.ok ? 'text-ok' : 'text-danger'}>{c.ok ? '✓' : '✗'}</span>{' '}
                <b>{c.name}</b>: {c.detail}
              </li>
            ))}
          </ul>
        </div>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer text-ink-soft">Registro ({cycle.log.length})</summary>
        <LogList log={cycle.log} />
      </details>
    </section>
  );
}

function LogList({ log }: { log: ContentCycle['log'] }) {
  return (
    <ul className="mt-1 space-y-0.5">
      {[...log].reverse().map((l) => (
        <li key={`${l.at}:${l.text}`}>
          <span className="text-ink-soft">{when(l.at)}</span> {l.text}
        </li>
      ))}
    </ul>
  );
}

const STEP_MARK = {
  DONE: { icon: '✓', className: 'text-ok' },
  RUNNING: { icon: '●', className: 'animate-pulse text-accent' },
  PENDING: { icon: '○', className: 'text-ink-soft' },
} as const;

function Steps({ cycle }: { cycle: ContentCycle }) {
  const employees = useSimStore((s) => s.employees);
  return (
    <section className={`${card} text-xs`}>
      <SectionTitle>Etapas</SectionTitle>
      <ol className="space-y-1.5">
        {cycle.steps.map((s) => {
          const { label, role } = CONTENT_STEP[s.kind];
          const who = employees.find((e) => e.agent && e.role === role)?.name;
          const mark = STEP_MARK[s.status];
          return (
            <li key={s.kind} data-testid={`studio-step-${s.kind}`} data-status={s.status}>
              <span className={`mr-1.5 ${mark.className}`}>{mark.icon}</span>
              <span className={s.status === 'PENDING' ? 'text-ink-soft' : 'font-semibold'}>
                {label}
              </span>
              <span className="text-ink-soft">
                {' '}
                · {who ?? ROLE_LABEL[role]}
                {s.attempts > 1 && ` · ${s.attempts}ª vez`}
              </span>
              {s.note && <span className="block pl-4 text-[11px] text-ink-soft">{s.note}</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const usd = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

const whole = (v: number) => Math.round(v).toLocaleString('pt-BR');
const money = (p: { amount: number; currency: string }) =>
  p.amount.toLocaleString('pt-BR', { style: 'currency', currency: p.currency });

/** ElevenLabs balance: how much is left, what a video costs, when to add credits. */
function VoiceBalance({ voice }: { voice: VoiceView }) {
  const { credits: c, perVideo } = voice;
  const used = c && c.limit > 0 ? Math.min(100, (c.used / c.limit) * 100) : 0;
  return (
    <section data-testid="studio-voice" className={`${card} mt-4 text-xs`}>
      <SectionTitle>Créditos da ElevenLabs</SectionTitle>
      {!voice.configured ? (
        <p className="text-ink-soft">O runner está sem a chave da ElevenLabs.</p>
      ) : !c ? (
        <p className="text-ink-soft">{voice.error ?? 'Consultando o saldo…'}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <span>
              <b data-testid="studio-voice-left" className="text-base tabular-nums">
                {whole(c.remaining)}
              </b>{' '}
              <span className="text-ink-soft">
                de {whole(c.limit)} restantes · plano {c.tier}
              </span>
            </span>
            <span data-testid="studio-voice-cost">
              Por vídeo: <b>{whole(perVideo.credits)}</b> créditos
              {perVideo.price && ` (${money(perVideo.price)} do plano)`}{' '}
              <span className="text-ink-soft">
                {perVideo.measured ? '· média real' : '· estimativa até o primeiro vídeo com voz'}
              </span>
            </span>
            <span data-testid="studio-voice-videos" className={voice.low ? 'text-warn' : ''}>
              Dá para <b>{voice.videosLeft}</b> vídeo{voice.videosLeft === 1 ? '' : 's'}
              {c.resetsAt && <span className="text-ink-soft"> · renova em {when(c.resetsAt)}</span>}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-2">
            <div
              className={`h-full ${voice.low ? 'bg-warn' : 'bg-accent'}`}
              style={{ width: `${used}%` }}
            />
          </div>
          <p className="mt-2 text-ink-soft">
            {voice.low && (
              <b className="text-warn">
                Hora de pôr créditos.
                {c.canExceed && ' O seu plano deixa passar do limite, pagando o excedente.'}{' '}
              </b>
            )}
            As conversas por voz da equipe e as reuniões usam o mesmo saldo.
            {voice.error && ` ${voice.error}: valor da última consulta.`}
          </p>
        </>
      )}
    </section>
  );
}

function Resources({ cycle }: { cycle: ContentCycle }) {
  const { usage: u, limits: l } = cycle;
  const rows: Array<[string, string]> = [
    ['Chamadas de IA', `${u.aiCalls} de ${l.aiCalls}`],
    [
      'Caracteres de voz',
      `${u.voiceChars.toLocaleString('pt-BR')} de ${l.voiceChars.toLocaleString('pt-BR')}`,
    ],
    ['Créditos ElevenLabs', whole(u.voiceCredits ?? 0)],
    ['IA (sua assinatura), estimado', `${usd(u.costUsd)} de ${usd(l.costUsd)}`],
    ['Tempo de trabalho', `${Math.ceil(u.workMs / 60_000)} de ${l.workMinutes} min`],
    ['Correções', `${u.corrections} de ${l.corrections}`],
  ];
  return (
    <section data-testid="studio-usage" className={`${card} text-xs`}>
      <SectionTitle>Recursos usados</SectionTitle>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
        {rows.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-ink-soft">{name}</dt>
            <dd className="text-right tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const LIMIT_FIELDS: Array<[keyof ContentLimits, string, number]> = [
  ['aiCalls', 'Chamadas de IA', 1],
  ['voiceChars', 'Caracteres de voz', 100],
  ['costUsd', 'IA, preço de API estimado (US$)', 0.5],
  ['workMinutes', 'Minutos de trabalho', 5],
  ['corrections', 'Correções automáticas', 1],
];

function Schedule({ view }: { view: ContentView }) {
  const { settings: s, producer } = view;
  const employees = useSimStore((st) => st.employees);
  const { busy, error, run } = useAction();
  const [days, setDays] = useState(String(s.intervalDays));
  const [time, setTime] = useState(s.time);
  const [publishTime, setPublishTime] = useState(s.publishTime ?? '18:00');
  const [limits, setLimits] = useState(
    () =>
      Object.fromEntries(LIMIT_FIELDS.map(([k]) => [k, String(s.limits[k])])) as Record<
        keyof ContentLimits,
        string
      >,
  );
  const { team, missing } = contentTeam(employees);
  const cannot = producer.demo
    ? 'o ensaio não entra na agenda'
    : (producer.unavailable ?? (missing.length > 0 ? 'a equipe está incompleta' : null));
  const save = () =>
    run(() =>
      saveSettings({
        intervalDays: Number(days),
        time,
        publishTime,
        limits: Object.fromEntries(
          LIMIT_FIELDS.map(([k]) => [k, Number(limits[k])]),
        ) as unknown as ContentLimits,
      }),
    );
  return (
    <div className="grid gap-4 text-xs md:grid-cols-2">
      <section className={card}>
        <SectionTitle>Agenda</SectionTitle>
        <p data-testid="studio-schedule-state">
          {s.enabled ? 'Ligada.' : 'Desligada: só começa um vídeo quando você manda.'}
          {s.nextAt && ` Próxima produção: ${when(s.nextAt)}.`}
        </p>
        <p className="mt-1 text-ink-soft">
          A agenda só produz: cada vídeo para na sua aprovação, e publicar é sempre decisão sua. Dia
          perdido não é recuperado, e ela não começa outro vídeo com um em aberto. Entre duas
          publicações ficam no mínimo 2 dias, contando o que você posta à mão.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Field label="A cada quantos dias (mínimo 2)">
            <input
              data-testid="studio-days"
              type="number"
              min={2}
              max={30}
              className={input}
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </Field>
          <Field label="Hora de produzir (São Paulo)">
            <input
              data-testid="studio-time"
              type="time"
              className={input}
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </Field>
          <Field label="Hora sugerida para publicar">
            <input
              data-testid="studio-publish-time"
              type="time"
              className={input}
              value={publishTime}
              onChange={(e) => setPublishTime(e.target.value)}
            />
          </Field>
        </div>
        {!s.enabled && cannot && (
          <p className="mt-2 text-ink-soft">Ainda não dá para ligar: {cannot}.</p>
        )}
        <button
          type="button"
          data-testid="studio-schedule-toggle"
          className={`${btn} mt-3`}
          disabled={busy || (!s.enabled && cannot !== null)}
          onClick={() =>
            void run(() => saveSettings(s.enabled ? { enabled: false } : { enabled: true, team }))
          }
        >
          {s.enabled ? 'Pausar a agenda' : 'Ligar a agenda'}
        </button>
      </section>
      <section className={card}>
        <SectionTitle>Limites por vídeo</SectionTitle>
        <p className="mb-2 text-ink-soft">
          Ao chegar em um deles, a equipe para, guarda o que fez e avisa você. Vale para o próximo
          vídeo.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {LIMIT_FIELDS.map(([key, label, step]) => (
            <Field key={key} label={label}>
              <input
                data-testid={`studio-limit-${key}`}
                type="number"
                step={step}
                min={0}
                className={input}
                value={limits[key]}
                onChange={(e) => setLimits((l) => ({ ...l, [key]: e.target.value }))}
              />
            </Field>
          ))}
        </div>
      </section>
      <div className="flex items-center gap-3 md:col-span-2">
        <button
          type="button"
          data-testid="studio-save-settings"
          className={btnPrimary}
          disabled={busy}
          onClick={() => void save()}
        >
          Salvar agenda e limites
        </button>
        {error && (
          <span data-testid="studio-settings-error" className="text-warn">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}

function History({ cycles }: { cycles: readonly ContentCycle[] }) {
  if (cycles.length === 0) return <p className="text-xs text-ink-soft">Nenhum vídeo ainda.</p>;
  return (
    <ul className="space-y-1.5 text-xs">
      {cycles.map((c) => (
        <li key={c.id} data-testid="studio-history-item" className="flex items-start gap-2">
          {c.video && <CycleThumb cycle={c} className="h-20" />}
          <details className={`${card} flex-1`}>
            <summary className="cursor-pointer">
              <b>{cycleTitle(c)}</b>{' '}
              <span className="text-ink-soft">
                · {CYCLE_STATUS_LABEL[c.status]} · {when(c.createdAt)}
                {c.demo && ' · ensaio'} · {whole(c.usage.voiceCredits ?? 0)} créditos de voz · IA{' '}
                {usd(c.usage.costUsd)}
              </span>
            </summary>
            <LogList log={c.log} />
          </details>
        </li>
      ))}
    </ul>
  );
}
