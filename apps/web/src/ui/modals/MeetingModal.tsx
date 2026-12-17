import { useEffect, useRef, useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import {
  askAgenda,
  askBriefing,
  askMinutes,
  cancelMeeting,
  closeOpen,
  endMeeting,
  newMeeting,
  refreshOpen,
  startListening,
  stopListening,
  useMeetingsStore,
} from '../../meeting/meetings-store.ts';
import { createProjectRepository } from '../../runner/flows-store.ts';
import type { Meeting, MeetingKind, Speaker } from '../../runner/runner-api.ts';
import { repoSlug } from '../../runner/team-flow.ts';
import { MEETING_KIND_LABEL, MEETING_STATUS_LABEL } from '../panels/MeetingsPanel.tsx';
import { Field, Modal } from '../shared/Modal.tsx';
import { ReportText } from '../shared/ReportText.tsx';
import { btn, btnPrimary, describeError, input } from '../shared/ui.tsx';

const title = 'text-[10px] font-semibold tracking-widest text-ink-soft uppercase';
const card = 'rounded-xl border border-line bg-paper-2/40 p-3';

const close = () => {
  closeOpen();
  useUiStore.getState().openModal(null);
};

const SPEAKER_LABEL: Record<Speaker, string> = { ME: 'Você', CLIENT: 'Cliente' };

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** A client meeting (ADR-0019): new-meeting form, or the meeting with its live transcript. */
export function MeetingModal({ meetingId }: { meetingId?: string }) {
  const [id, setId] = useState(meetingId ?? null);
  const open = useMeetingsStore((s) => s.open);
  useEffect(() => {
    if (id) void refreshOpen(id);
  }, [id]);
  const meeting = id && open?.id === id ? open : null;
  return (
    <Modal
      title={meeting ? meeting.title : id ? 'Reunião' : 'Nova reunião'}
      onClose={close}
      testId="meeting"
      width={id ? 'w-[80rem]' : 'w-[36rem]'}
    >
      {!id ? (
        <MeetingForm onCreated={setId} />
      ) : meeting ? (
        <MeetingView meeting={meeting} />
      ) : (
        <p className="text-xs text-ink-soft">Abrindo…</p>
      )}
    </Modal>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateField = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Next full hour; after 18h, tomorrow at 9h. */
function suggestedStart(now = new Date()): Date {
  const d = new Date(now);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  if (d.getHours() >= 19 || d.getDate() !== now.getDate()) {
    d.setDate(now.getDate() + 1);
    d.setHours(9);
  }
  return d;
}
const DURATIONS = [30, 45, 60, 90, 120];

export const whenLabel = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

function MeetingForm({ onCreated }: { onCreated: (id: string) => void }) {
  const projects = useSimStore((s) => s.projects).filter(
    (p) => p.floorId === 'floor.1' && p.status !== 'DONE',
  );
  const [projectId, setProjectId] = useState('');
  const [client, setClient] = useState('');
  const [name, setName] = useState('');
  const [objective, setObjective] = useState('');
  const [context, setContext] = useState('');
  const [agenda, setAgenda] = useState('');
  const first = suggestedStart();
  const [date, setDate] = useState(dateField(first));
  const [time, setTime] = useState(`${pad(first.getHours())}:00`);
  const [duration, setDuration] = useState(60);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const project = projects.find((p) => p.id === projectId);
  const kind: MeetingKind = project ? 'PROJECT' : 'LEAD';
  const who = project ? project.name : client.trim();
  const about = {
    kind,
    objective: objective.trim(),
    context: context.trim(),
    projectName: project?.name ?? null,
    repository: project?.repository ?? null,
    clientName: project ? (project.client ?? null) : client.trim() || null,
  };

  return (
    <form
      data-testid="meeting-form"
      className="space-y-3 text-xs"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!project && !client.trim()) return setErr('Diga com quem é a reunião.');
        if (!objective.trim()) return setErr('Diga o objetivo: é ele que guia o sistema.');
        const [y, mo, d] = date.split('-').map(Number);
        const [h, mi] = time.split(':').map(Number);
        const at = new Date(y ?? 0, (mo ?? 1) - 1, d ?? 1, h ?? 0, mi ?? 0);
        if (!date || !time || Number.isNaN(at.getTime()))
          return setErr('Informe o dia e o horário.');
        setBusy(true);
        void newMeeting({
          floorId: 'floor.1',
          ...about,
          projectId: project?.id ?? null,
          title: name.trim() || `Reunião · ${who}`,
          agenda: agenda
            .split('\n')
            .map((l) => l.replace(/^[-*•\s]+/, '').trim())
            .filter(Boolean)
            .slice(0, 20),
          scheduledAt: at.toISOString(),
          durationMinutes: duration,
        }).then((r) => {
          setBusy(false);
          if (typeof r === 'string') setErr(r);
          else onCreated(r.id);
        });
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <Field label="Projeto">
          <select
            data-testid="meeting-project"
            className={input}
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
          >
            <option value="">Nenhum · cliente novo</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.client ? ` · ${p.client}` : ''}
              </option>
            ))}
          </select>
        </Field>
        {project ? (
          <Field label="Cliente">
            <p className="py-1 text-ink">{project.client ?? 'Sem cliente'}</p>
          </Field>
        ) : (
          <Field label="Cliente (pessoa ou empresa)">
            <input
              data-testid="meeting-client"
              className={input}
              maxLength={80}
              value={client}
              onChange={(e) => setClient(e.target.value)}
            />
          </Field>
        )}
      </div>
      <p className="text-[11px] text-ink-soft">
        {project
          ? 'Projeto existente: no fim, o que for acordado vira um plano para a equipe.'
          : 'Cliente novo: pode ser apresentação ou levantamento; o objetivo diz o rumo.'}
      </p>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Dia">
          <input
            data-testid="meeting-date"
            className={input}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label="Horário">
          <input
            data-testid="meeting-time"
            className={input}
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </Field>
        <Field label="Duração">
          <select
            data-testid="meeting-duration"
            className={input}
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
          >
            {DURATIONS.map((m) => (
              <option key={m} value={m}>
                {m < 60 ? `${m} min` : `${m / 60} h`.replace('.5', ',5')}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Objetivo da reunião">
        <textarea
          data-testid="meeting-objective"
          className={`${input} h-16`}
          maxLength={1000}
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          placeholder={
            project
              ? 'Ex.: decidir o que entra na próxima versão do app.'
              : 'Ex.: apresentar a proposta e sair com o sim, ou entender o que ele precisa.'
          }
        />
      </Field>
      <Field label="Contexto (opcional): o que você já sabe">
        <textarea
          data-testid="meeting-context"
          className={`${input} h-16`}
          maxLength={20000}
          value={context}
          onChange={(e) => setContext(e.target.value)}
        />
      </Field>
      <div>
        <div className="mb-0.5 flex items-center justify-between text-[11px] text-ink-soft">
          <span>Pauta: um tópico por linha</span>
          <button
            type="button"
            data-testid="meeting-agenda-suggest"
            className={btn}
            disabled={thinking}
            onClick={() => {
              if (!objective.trim()) return setErr('Escreva o objetivo para eu sugerir a pauta.');
              setErr(null);
              setThinking(true);
              void askAgenda(about).then((r) => {
                setThinking(false);
                if (typeof r === 'string') setErr(r);
                else setAgenda(r.join('\n'));
              });
            }}
          >
            {thinking ? 'Pensando…' : 'Sugerir pauta'}
          </button>
        </div>
        <textarea
          data-testid="meeting-agenda"
          aria-label="Pauta"
          className={`${input} h-24`}
          value={agenda}
          onChange={(e) => setAgenda(e.target.value)}
        />
      </div>
      <Field label="Nome da reunião (opcional)">
        <input
          data-testid="meeting-title"
          className={input}
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={who ? `Reunião · ${who}` : ''}
        />
      </Field>
      {err && (
        <p data-testid="meeting-form-error" className="text-warn">
          {err}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button type="submit" data-testid="meeting-submit" className={btnPrimary} disabled={busy}>
          {busy ? 'Marcando…' : 'Marcar reunião'}
        </button>
        <span className="text-[10px] text-ink-soft">
          A recepcionista coloca na sua agenda (Google, se conectado).
        </span>
      </div>
    </form>
  );
}

function Meter({ level }: { level: number }) {
  return (
    <span className="inline-block h-1.5 w-16 overflow-hidden rounded-full bg-paper-2 align-middle">
      <span
        className="block h-full rounded-full bg-accent"
        style={{ width: `${Math.min(100, level * 400)}%` }}
      />
    </span>
  );
}

function MeetingView({ meeting }: { meeting: Meeting }) {
  const live = useMeetingsStore((s) => (s.live?.meetingId === meeting.id ? s.live : null));
  const error = useMeetingsStore((s) => s.error);
  const [starting, setStarting] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  // Follow the conversation as it grows (new lines or words still being spoken).
  const growth = `${meeting.segments.length}|${live?.partial.ME ?? ''}|${live?.partial.CLIENT ?? ''}`;
  useEffect(() => {
    const el = listRef.current;
    if (el && growth) el.scrollTop = el.scrollHeight;
  }, [growth]);

  // The helper works on the runner: poll while it may have news (insights, briefing).
  const watching =
    meeting.status === 'LIVE' ||
    meeting.briefing?.status === 'RUNNING' ||
    meeting.minutes?.status === 'RUNNING';
  useEffect(() => {
    if (!watching) return;
    const t = setInterval(() => void refreshOpen(meeting.id), 3000);
    return () => clearInterval(t);
  }, [watching, meeting.id]);

  const canListen = !live && (meeting.status === 'SCHEDULED' || meeting.status === 'LIVE');
  return (
    <div className="grid min-h-[60vh] grid-cols-[16rem_1fr_22rem] gap-4 text-xs">
      <aside className="space-y-3">
        <div className={card}>
          <p className="flex items-center justify-between gap-2">
            <span className="text-ink-soft">{MEETING_KIND_LABEL[meeting.kind]}</span>
            <span
              data-testid="meeting-view-status"
              className={`rounded-full px-2 py-0.5 text-[10px] ${live ? 'bg-accent text-night' : 'border border-line'}`}
            >
              {live ? 'Escutando' : MEETING_STATUS_LABEL[meeting.status]}
            </span>
          </p>
          <p className="mt-1 font-semibold">{meeting.projectName ?? meeting.clientName}</p>
          <p data-testid="meeting-view-when" className="text-[11px]">
            {whenLabel(meeting.scheduledAt)} · {meeting.durationMinutes} min
          </p>
          <p data-testid="meeting-view-calendar" className="text-[11px] text-ink-soft">
            {meeting.calendar?.source === 'GOOGLE'
              ? 'Na sua agenda do Google'
              : meeting.calendar?.source === 'LOCAL'
                ? 'Na agenda do escritório'
                : 'Fora da agenda'}
          </p>
          {meeting.repository && (
            <p className="font-mono text-[11px] text-ink-soft">{meeting.repository}</p>
          )}
        </div>
        <div>
          <h3 className={title}>Objetivo</h3>
          <p data-testid="meeting-view-objective" className="mt-1 whitespace-pre-wrap">
            {meeting.objective}
          </p>
        </div>
        {meeting.agenda.length > 0 && (
          <div>
            <h3 className={title}>Pauta</h3>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {meeting.agenda.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        )}
        {meeting.context && (
          <details>
            <summary className={`${title} cursor-pointer`}>Contexto</summary>
            <p className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-ink-soft">
              {meeting.context}
            </p>
          </details>
        )}
        <div className="space-y-2 border-t border-line pt-3">
          {canListen && (
            <>
              <button
                type="button"
                data-testid="meeting-listen"
                className={`${btnPrimary} w-full`}
                disabled={starting}
                onClick={() => {
                  setStarting(true);
                  void startListening(meeting.id).finally(() => setStarting(false));
                }}
              >
                {starting
                  ? 'Abrindo…'
                  : meeting.status === 'LIVE'
                    ? 'Voltar a escutar'
                    : 'Começar a escutar'}
              </button>
              <p className="text-[10px] leading-relaxed text-ink-soft">
                O navegador pede o microfone e a aba da chamada (Meet ou Teams): marque
                "Compartilhar áudio da aba". Avise o cliente que a conversa está sendo transcrita; o
                áudio não é gravado.
              </p>
            </>
          )}
          {live && (
            <>
              <p className="flex items-center justify-between">
                <span>Você</span> <Meter level={live.level.ME} />
              </p>
              <p className="flex items-center justify-between">
                <span>Cliente</span> <Meter level={live.level.CLIENT} />
              </p>
              <button
                type="button"
                data-testid="meeting-end"
                className={`${btnPrimary} w-full`}
                onClick={() => void stopListening(true)}
              >
                Encerrar reunião
              </button>
              <button
                type="button"
                data-testid="meeting-pause"
                className={`${btn} w-full`}
                onClick={() => void stopListening(false)}
              >
                Parar de escutar
              </button>
            </>
          )}
          {meeting.status === 'LIVE' && !live && (
            <button
              type="button"
              data-testid="meeting-end-idle"
              className={`${btn} w-full`}
              onClick={() => void endMeeting(meeting.id)}
            >
              Encerrar sem escutar mais
            </button>
          )}
          {meeting.status === 'SCHEDULED' && !live && (
            <button
              type="button"
              data-testid="meeting-cancel"
              className={`${btn} w-full`}
              onClick={() => void cancelMeeting(meeting.id)}
            >
              Cancelar reunião
            </button>
          )}
          {error && (
            <p data-testid="meeting-error" className="text-warn">
              {error}
            </p>
          )}
        </div>
      </aside>
      <section className={`${card} flex min-h-0 flex-col`}>
        <h3 className={title}>Transcrição</h3>
        <div
          ref={listRef}
          data-testid="meeting-transcript"
          className="mt-2 max-h-[58vh] min-h-0 flex-1 space-y-1.5 overflow-auto pr-1"
        >
          {meeting.segments.length === 0 && !live && (
            <p className="text-ink-soft">
              {meeting.status === 'SCHEDULED'
                ? 'Quando a chamada começar, clique em "Começar a escutar".'
                : 'Nada foi transcrito.'}
            </p>
          )}
          {meeting.segments.map((s) => (
            <p key={s.id} data-testid="meeting-line" className="leading-relaxed">
              <span className="mr-1 font-mono text-[10px] text-ink-soft">{clock(s.atMs)}</span>
              <span className={`font-semibold ${s.speaker === 'CLIENT' ? 'text-accent' : ''}`}>
                {s.label ?? SPEAKER_LABEL[s.speaker]}:
              </span>{' '}
              {s.text}
            </p>
          ))}
          {live &&
            (['ME', 'CLIENT'] as const).map(
              (sp) =>
                live.partial[sp] && (
                  <p key={sp} data-testid="meeting-partial" className="text-ink-soft italic">
                    <span className="font-semibold">{SPEAKER_LABEL[sp]}:</span> {live.partial[sp]}
                  </p>
                ),
            )}
        </div>
        {meeting.status === 'ENDED' && (
          <p className="mt-2 border-t border-line pt-2 text-[11px] text-ink-soft">
            Reunião encerrada com {meeting.segments.length} fala(s).
            {meeting.segments.length > 0 && ' A ata está na coluna do assistente.'}
          </p>
        )}
      </section>
      <AssistPanel meeting={meeting} />
    </div>
  );
}

const KIND_LABEL = { question: 'Pergunte', alert: 'Atenção' } as const;

/** The helper's column (ADR-0019 part B): briefing, objective checklist and live insights. */
function AssistPanel({ meeting }: { meeting: Meeting }) {
  const insights = meeting.insights ?? [];
  const open = insights.filter((i) => !i.resolution).reverse();
  const resolved = insights.filter((i) => i.resolution);
  const assist = meeting.assist;
  const briefing = meeting.briefing ?? null;
  const active = meeting.status === 'SCHEDULED' || meeting.status === 'LIVE';
  const lineText = (id: string) => meeting.segments.find((s) => s.id === id)?.text;
  return (
    <section data-testid="meeting-assist" className="flex min-h-0 flex-col gap-3 overflow-auto">
      {meeting.status === 'ENDED' && <MinutesCard meeting={meeting} />}
      <div className={card}>
        <p className="flex items-center justify-between">
          <span className={title}>Briefing</span>
          {active && briefing?.status !== 'RUNNING' && (
            <button
              type="button"
              data-testid="meeting-briefing-ask"
              className={`${btn} px-2 py-0.5 text-[10px]`}
              onClick={() => void askBriefing(meeting.id)}
            >
              {briefing ? 'Refazer' : 'Preparar'}
            </button>
          )}
        </p>
        {!briefing && (
          <p className="mt-1 text-ink-soft">
            O assistente lê o objetivo, o contexto
            {meeting.repository ? ' e o repositório' : ''} e escreve o que levar para a chamada.
          </p>
        )}
        {briefing?.status === 'RUNNING' && (
          <p data-testid="meeting-briefing-running" className="mt-1 text-ink-soft">
            Preparando o briefing…
          </p>
        )}
        {briefing?.status === 'FAILED' && (
          <p className="mt-1 text-warn">Não deu: {briefing.error}</p>
        )}
        {briefing?.status === 'READY' && briefing.text && (
          <details open={meeting.status === 'SCHEDULED'} className="mt-1">
            <summary className="cursor-pointer text-ink-soft">Ler</summary>
            <ReportText
              testId="meeting-briefing"
              text={briefing.text}
              className="mt-1 max-h-[32vh]"
            />
          </details>
        )}
      </div>
      <div className={card}>
        <p className="flex items-center justify-between">
          <span className={title}>Falta para o objetivo</span>
          {assist?.busy && (
            <span data-testid="meeting-assist-busy" className="text-[10px] text-ink-soft">
              pensando…
            </span>
          )}
        </p>
        {!assist?.pending ? (
          <p className="mt-1 text-ink-soft">
            {meeting.status === 'SCHEDULED'
              ? 'Durante a chamada, o assistente diz o que falta para chegar ao objetivo.'
              : 'O assistente começa quando a conversa andar.'}
          </p>
        ) : assist.pending.length === 0 ? (
          <p data-testid="meeting-objective-done" className="mt-1 font-semibold text-accent">
            Objetivo da chamada cumprido
          </p>
        ) : (
          <ul data-testid="meeting-pending" className="mt-1 space-y-0.5">
            {assist.pending.map((p) => (
              <li key={p} className="flex gap-2">
                <span className="text-ink-soft">○</span>
                <span>{p}</span>
              </li>
            ))}
          </ul>
        )}
        {assist?.error && <p className="mt-1 text-[10px] text-warn">Assistente: {assist.error}</p>}
      </div>
      <div className="space-y-2">
        <h3 className={title}>Dicas ao vivo</h3>
        {insights.length === 0 && (
          <p className="text-ink-soft">
            Perguntas e alertas aparecem aqui enquanto a conversa acontece.
          </p>
        )}
        {open.map((i) => {
          const source = i.sourceIds[0] ? lineText(i.sourceIds[0]) : undefined;
          return (
            <div
              key={i.id}
              data-testid="meeting-insight"
              data-kind={i.kind}
              className={`rounded-lg border p-2 ${i.kind === 'alert' ? 'border-warn/60' : 'border-accent/60'}`}
            >
              <p
                className={`text-[10px] font-semibold tracking-widest uppercase ${i.kind === 'alert' ? 'text-warn' : 'text-accent'}`}
              >
                {KIND_LABEL[i.kind]}
              </p>
              <p className="font-semibold">{i.title}</p>
              {i.body && <p className="text-ink-soft">{i.body}</p>}
              {source && (
                <p className="mt-1 truncate text-[10px] text-ink-soft" title={source}>
                  “{source}”
                </p>
              )}
            </div>
          );
        })}
        {resolved.length > 0 && (
          <details>
            <summary className="cursor-pointer text-ink-soft">
              Resolvidas ({resolved.length})
            </summary>
            <ul className="mt-1 space-y-1">
              {resolved.map((i) => (
                <li key={i.id} data-testid="meeting-insight-resolved">
                  <span className="line-through opacity-70">{i.title}</span>
                  <span className="text-ink-soft"> · {i.resolution}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}

const OUTCOME_LABEL = {
  PLAN: 'Próximo passo: plano',
  PROPOSAL: 'Próximo passo: fechar o cliente',
} as const;

/** The minutes and the way forward (ADR-0019 part C). */
function MinutesCard({ meeting }: { meeting: Meeting }) {
  const minutes = meeting.minutes ?? null;
  const [copied, setCopied] = useState(false);
  return (
    <div data-testid="meeting-minutes-card" className={card}>
      <p className="flex items-center justify-between">
        <span className={title}>Ata</span>
        {meeting.segments.length > 0 && minutes?.status !== 'RUNNING' && (
          <button
            type="button"
            data-testid="meeting-minutes-ask"
            className={`${btn} px-2 py-0.5 text-[10px]`}
            onClick={() => void askMinutes(meeting.id)}
          >
            {minutes ? 'Refazer' : 'Escrever'}
          </button>
        )}
      </p>
      {meeting.segments.length === 0 && (
        <p className="mt-1 text-ink-soft">Sem conversa transcrita, não há ata.</p>
      )}
      {minutes?.status === 'RUNNING' && (
        <p data-testid="meeting-minutes-running" className="mt-1 text-ink-soft">
          Escrevendo a ata e o próximo passo…
        </p>
      )}
      {minutes?.status === 'FAILED' && <p className="mt-1 text-warn">Não deu: {minutes.error}</p>}
      {minutes?.status === 'READY' && minutes.text && (
        <>
          {minutes.outcome && (
            <p data-testid="meeting-outcome" className="mt-1 font-semibold text-accent">
              {OUTCOME_LABEL[minutes.outcome]}
            </p>
          )}
          <ReportText testId="meeting-minutes" text={minutes.text} className="mt-1 max-h-[40vh]" />
          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-line pt-2">
            <button
              type="button"
              data-testid="meeting-minutes-copy"
              className={btn}
              onClick={() => {
                void navigator.clipboard?.writeText(minutes.text ?? '').then(() => setCopied(true));
              }}
            >
              {copied ? 'Copiada' : 'Copiar ata'}
            </button>
          </div>
          {minutes.outcome === 'PLAN' && minutes.planGoal && (
            <PlanNext meeting={meeting} goal={minutes.planGoal} />
          )}
        </>
      )}
    </div>
  );
}

/**
 * From the minutes to a plan (ADR-0016): the existing project opens "Novo plano" filled in; a
 * new client first gets its repository and project (ADR-0017). The director still sets the
 * limit and starts it, and approves the PO's steps.
 */
function PlanNext({ meeting, goal }: { meeting: Meeting; goal: string }) {
  const projects = useSimStore((s) => s.projects);
  const existing =
    (meeting.projectId && projects.find((p) => p.id === meeting.projectId)) ||
    projects.find((p) => meeting.repository && p.repository === meeting.repository);
  const [name, setName] = useState(repoSlug(meeting.clientName ?? meeting.title));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openPlan = (projectId: string) =>
    useUiStore.getState().openModal({ kind: 'team-tasks', projectId, planGoal: goal });

  if (existing) {
    return (
      <button
        type="button"
        data-testid="meeting-plan-open"
        className={`${btnPrimary} mt-2 w-full`}
        onClick={() => openPlan(existing.id)}
      >
        Criar plano com isto
      </button>
    );
  }
  if (meeting.kind === 'PROJECT') {
    return <p className="mt-2 text-warn">O projeto desta reunião não existe mais.</p>;
  }
  const create = async () => {
    const slug = repoSlug(name);
    if (!slug) return setError('Informe o nome do repositório.');
    setBusy(true);
    setError(null);
    const repo = await createProjectRepository(slug, meeting.clientName ?? '', true);
    if (typeof repo === 'string') {
      setBusy(false);
      return setError(repo);
    }
    const r = simulationHost.dispatch({
      type: 'CreateProject',
      name: repo.fullName.split('/')[1] ?? repo.fullName,
      client: meeting.clientName,
      kind: 'FREELANCE',
      floorId: 'floor.1',
      repository: repo.fullName,
    });
    setBusy(false);
    if (!r.ok) return setError(describeError(r.error));
    const made = r.value.find((e) => e.type === 'ProjectCreated');
    if (made) openPlan(made.entityId);
  };
  return (
    <div className="mt-2 space-y-1.5">
      <p className="text-[11px] text-ink-soft">
        Escopo acordado: crio o repositório privado e o projeto, e abro o plano já preenchido.
      </p>
      <input
        data-testid="meeting-plan-repo"
        className={input}
        value={name}
        onChange={(e) => setName(e.target.value)}
        aria-label="Nome do repositório"
      />
      <button
        type="button"
        data-testid="meeting-plan-create"
        className={`${btnPrimary} w-full`}
        disabled={busy}
        onClick={() => void create()}
      >
        {busy ? 'Criando…' : 'Criar projeto e plano'}
      </button>
      {error && (
        <p data-testid="meeting-plan-error" className="text-warn">
          {error}
        </p>
      )}
    </div>
  );
}
