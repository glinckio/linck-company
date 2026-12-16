import { directorDay, TASK_PRIORITIES, type TaskPriority } from '@empresa/core';
import { useMemo, useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { clockOf, dateLabel, dayLabel, whenLabel } from '../shared/time.ts';
import { btn, btnPrimary, Dot, describeError, input } from '../shared/ui.tsx';
import {
  AGENDA_KIND_LABEL,
  AGENDA_SOURCE_LABEL,
  MEETING_STATUS_LABEL,
  PRIORITY_LABEL,
  roomName,
  TASK_STATUS_COLOR,
} from '../theme/labels.ts';
import { panelBox } from './SidePanel.tsx';

const durationLabel = (m: number) =>
  m < 60 ? `${m} min` : m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60}`;

function run(command: Parameters<typeof simulationHost.dispatch>[0]): string | null {
  const r = simulationHost.dispatch(command);
  return r.ok ? null : describeError(r.error);
}

type Entry = {
  key: string;
  start: number;
  duration: number;
  title: string;
  meta: string;
  source: 'MANUAL' | 'GOOGLE' | 'MICROSOFT' | 'TEAM';
  link: string | null;
  cancelId: string | null;
  cancelled: boolean;
  allDay: boolean;
};

const SOURCE_BAR: Record<Entry['source'], string> = {
  MANUAL: 'bg-accent',
  GOOGLE: 'bg-accent-2',
  MICROSOFT: 'bg-[#8b8cff]',
  TEAM: 'bg-ink-soft',
};

/**
 * The director's day, kept by the receptionist: what is happening now and next, the day's
 * timeline, what waits for a decision and the director's own to-dos.
 */
export function MyDayPanel() {
  const startDate = useSimStore((s) => s.startDate);
  const day = useSimStore((s) => s.day);
  const [viewDay, setViewDay] = useState<number | null>(null);
  const shownDay = viewDay ?? day;
  const entries = useDayEntries(shownDay);
  const today = shownDay === day;
  return (
    <section data-testid="my-day" className={`${panelBox} space-y-3 p-4`}>
      <Hero entries={today ? entries : null} />
      <Approvals />
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
            Agenda
          </h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className={btn}
              aria-label="Dia anterior"
              disabled={shownDay <= day - 1}
              onClick={() => setViewDay(Math.max(day - 1, shownDay - 1))}
            >
              ‹
            </button>
            <button
              type="button"
              data-testid="agenda-day"
              title="Voltar para hoje"
              className="min-w-16 rounded-full px-2 py-0.5 text-center text-[11px] font-semibold hover:bg-paper-2"
              onClick={() => setViewDay(null)}
            >
              {dayLabel(startDate, day, shownDay)}
            </button>
            <button
              type="button"
              className={btn}
              aria-label="Próximo dia"
              onClick={() => setViewDay(shownDay + 1)}
            >
              ›
            </button>
          </div>
        </div>
        <Timeline entries={entries} today={today} />
        <AgendaActions day={shownDay} />
      </div>
      <DirectorTasks />
    </section>
  );
}

/** Agenda items and meetings of one day, as flat rows. */
function useDayEntries(shownDay: number): Entry[] {
  const startDate = useSimStore((s) => s.startDate);
  const agenda = useSimStore((s) => s.agenda);
  const meetings = useSimStore((s) => s.meetings);
  return useMemo(() => {
    const state = {
      startDate,
      agenda: Object.fromEntries(agenda.map((a) => [a.id, a])),
      meetings: Object.fromEntries(meetings.map((m) => [m.id, m])),
    };
    const byId = new Map(meetings.map((m) => [m.id, m]));
    return directorDay(state as unknown as Parameters<typeof directorDay>[0], shownDay).map(
      (entry): Entry => {
        const item = entry.kind === 'AGENDA' ? entry.item : null;
        const meeting =
          entry.kind === 'MEETING'
            ? entry.meeting
            : item?.meetingId
              ? byId.get(item.meetingId)
              : undefined;
        const duration = item?.durationMinutes ?? meeting?.durationMinutes ?? 0;
        const allDay = duration >= 1440 && entry.startMinute % 1440 === 0;
        const place =
          item?.location ??
          ((item?.roomId ?? meeting?.roomId)
            ? roomName(item?.roomId ?? meeting?.roomId ?? null)
            : null);
        const meta = [
          item ? AGENDA_KIND_LABEL[item.kind] : 'Reunião',
          allDay ? 'dia todo' : duration > 0 ? durationLabel(duration) : null,
          place,
          meeting ? MEETING_STATUS_LABEL[meeting.status] : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return {
          key: item?.id ?? meeting?.id ?? String(entry.startMinute),
          start: entry.startMinute,
          duration,
          title: item?.title ?? meeting?.title ?? '',
          meta,
          source: item ? item.source : 'TEAM',
          link: item?.link ?? null,
          cancelId: item && item.source === 'MANUAL' && item.status === 'PLANNED' ? item.id : null,
          cancelled: item?.status === 'CANCELLED',
          allDay,
        };
      },
    );
  }, [agenda, meetings, startDate, shownDay]);
}

/** Greeting, the receptionist, and the one or two things that matter right now. */
function Hero({ entries }: { entries: Entry[] | null }) {
  const startDate = useSimStore((s) => s.startDate);
  const minute = useSimStore((s) => s.minute);
  const day = useSimStore((s) => s.day);
  const director = useSimStore((s) => s.directorName);
  const employees = useSimStore((s) => s.employees);
  const assistant = employees.find((e) => e.role === 'EXECUTIVE_ASSISTANT' && !e.departing);
  const hour = Number(clockOf(startDate, minute).slice(0, 2));
  const greeting =
    hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
  const live = (entries ?? []).filter((e) => !e.cancelled && !e.allDay);
  const now = live.find((e) => e.start <= minute && minute < e.start + e.duration);
  const next = live.find((e) => e.start > minute);
  const firstName = (director ?? '').split(' ')[0];
  return (
    <div data-testid="briefing">
      <p className="text-lg leading-tight font-bold">
        {greeting}
        {firstName && `, ${firstName}`}
      </p>
      <p className="text-xs text-ink-soft">
        {dateLabel(startDate, day)} ·{' '}
        {assistant
          ? `${assistant.name} cuida da sua agenda`
          : 'Sem recepcionista para cuidar da agenda'}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Spot label="Agora" entry={now} empty="Livre" />
        <Spot
          label="Próximo"
          entry={next}
          empty="Nada mais hoje"
          hint={next ? inMinutes(next.start - minute) : null}
        />
      </div>
    </div>
  );
}

const inMinutes = (m: number) =>
  m < 60 ? `em ${m} min` : `em ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`;

function Spot({
  label,
  entry,
  empty,
  hint = null,
}: {
  label: string;
  entry: Entry | undefined;
  empty: string;
  hint?: string | null;
}) {
  const startDate = useSimStore((s) => s.startDate);
  return (
    <div
      className={`rounded-xl border p-2.5 ${entry ? 'border-accent/50 bg-accent/10' : 'border-line bg-paper-2/40'}`}
    >
      <p className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">{label}</p>
      {entry ? (
        <>
          <p className="mt-0.5 truncate text-sm font-semibold" title={entry.title}>
            {entry.title}
          </p>
          <p className="text-[11px] text-ink-soft">
            {clockOf(startDate, entry.start)}
            {hint && <span className="text-accent"> · {hint}</span>}
          </p>
          {entry.link && (
            <a
              href={entry.link}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block text-[11px] font-semibold text-accent hover:underline"
            >
              Entrar ↗
            </a>
          )}
        </>
      ) : (
        <p className="mt-0.5 text-sm text-ink-soft">{empty}</p>
      )}
    </div>
  );
}

/** The day as a list with a "now" line; earlier items fold away on today. */
function Timeline({ entries, today }: { entries: Entry[]; today: boolean }) {
  const startDate = useSimStore((s) => s.startDate);
  const minute = useSimStore((s) => s.minute);
  const [showPast, setShowPast] = useState(false);
  const isPast = (e: Entry) => today && e.start + e.duration < minute;
  const past = entries.filter(isPast);
  const shown = showPast ? entries : entries.filter((e) => !isPast(e));
  const nowIndex = today ? shown.findIndex((e) => e.start > minute) : -1;
  return (
    <ul data-testid="agenda-list" className="space-y-1">
      {past.length > 0 && (
        <li>
          <button
            type="button"
            className="text-[11px] text-ink-soft hover:text-accent"
            onClick={() => setShowPast((v) => !v)}
          >
            {showPast ? 'Esconder anteriores' : `${past.length} evento(s) anterior(es)`}
          </button>
        </li>
      )}
      {entries.length === 0 && <li className="text-xs text-ink-soft">Agenda livre.</li>}
      {shown.map((e, i) => (
        <li key={e.key}>
          {i === nowIndex && <NowLine />}
          <div
            data-testid="agenda-item"
            className={`flex items-stretch gap-2.5 rounded-lg py-1 pr-1 ${isPast(e) || e.cancelled ? 'opacity-45' : ''}`}
          >
            <span className="w-11 shrink-0 pt-0.5 text-right font-mono text-xs text-accent tabular-nums">
              {e.allDay ? 'dia' : clockOf(startDate, e.start)}
            </span>
            <span className={`w-1 shrink-0 rounded-full ${SOURCE_BAR[e.source]}`} />
            <span className="min-w-0 flex-1">
              <span
                className={`block truncate text-sm font-semibold ${e.cancelled ? 'line-through' : ''}`}
              >
                {e.title}
              </span>
              <span className="block truncate text-[11px] text-ink-soft">
                {e.source !== 'MANUAL' && e.source !== 'TEAM' && (
                  <span data-testid="agenda-source" className="font-semibold">
                    {AGENDA_SOURCE_LABEL[e.source]} ·{' '}
                  </span>
                )}
                {e.meta}
              </span>
            </span>
            {e.link && !e.cancelled && (
              <a
                href={e.link}
                target="_blank"
                rel="noopener noreferrer"
                className="self-center rounded-full border border-accent/50 px-2 py-0.5 text-[10px] text-accent hover:bg-accent hover:text-night"
              >
                Abrir
              </a>
            )}
            {e.cancelId && !isPast(e) && (
              <button
                type="button"
                className="self-center px-1 text-ink-soft hover:text-accent"
                aria-label={`Cancelar ${e.title}`}
                onClick={() => run({ type: 'CancelAgendaItem', agendaItemId: e.cancelId ?? '' })}
              >
                ✕
              </button>
            )}
          </div>
        </li>
      ))}
      {today && shown.length > 0 && nowIndex === -1 && <NowLine />}
    </ul>
  );
}

function NowLine() {
  const startDate = useSimStore((s) => s.startDate);
  const minute = useSimStore((s) => s.minute);
  return (
    <div data-testid="agenda-now" className="my-1 flex items-center gap-2">
      <span className="w-11 text-right font-mono text-[10px] font-semibold text-accent">
        {clockOf(startDate, minute)}
      </span>
      <span className="h-px flex-1 bg-accent shadow-[0_0_6px] shadow-accent" />
    </div>
  );
}

function AgendaActions({ day }: { day: number }) {
  const { openModal } = useUiStore.getState();
  return (
    <div className="mt-2 flex gap-1.5">
      <button
        type="button"
        data-testid="agenda-new"
        className={btn}
        onClick={() => openModal({ kind: 'event', day })}
      >
        + Evento
      </button>
      <button
        type="button"
        data-testid="agenda-calendars"
        className={btn}
        onClick={() => openModal({ kind: 'connections', floor: 'floor.1' })}
      >
        Google / Teams
      </button>
    </div>
  );
}

function DirectorTasks() {
  const startDate = useSimStore((s) => s.startDate);
  const day = useSimStore((s) => s.day);
  const minute = useSimStore((s) => s.minute);
  const tasks = useSimStore((s) => s.directorTasks);
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [error, setError] = useState<string | null>(null);
  const open = tasks
    .filter((t) => t.status === 'TODO')
    .sort(
      (a, b) =>
        TASK_PRIORITIES.indexOf(b.priority) - TASK_PRIORITIES.indexOf(a.priority) ||
        (a.dueMinute ?? Number.MAX_SAFE_INTEGER) - (b.dueMinute ?? Number.MAX_SAFE_INTEGER),
    );
  const done = tasks.filter((t) => t.status === 'DONE').length;

  const add = () => {
    const message = run({ type: 'AddDirectorTask', title, priority, dueMinute: null });
    setError(message);
    if (!message) setTitle('');
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
          Minhas tarefas
        </h3>
        <span className="text-[10px] text-ink-soft">{done} feita(s)</span>
      </div>
      <ul className="space-y-0.5 text-xs">
        {open.length === 0 && <li className="text-ink-soft">Tudo em dia.</li>}
        {open.map((t) => {
          const late = t.dueMinute !== null && t.dueMinute < minute;
          return (
            <li key={t.id} data-testid="dtask-item" className="flex items-center gap-2">
              <input
                type="checkbox"
                data-testid={`dtask-done-${t.id}`}
                aria-label={`Concluir ${t.title}`}
                onChange={() => run({ type: 'CompleteDirectorTask', directorTaskId: t.id })}
              />
              <span className="min-w-0 flex-1 truncate">{t.title}</span>
              <span
                className={`shrink-0 text-[10px] ${late ? 'font-semibold text-accent' : 'text-ink-soft'}`}
              >
                {PRIORITY_LABEL[t.priority]}
                {t.dueMinute !== null && ` · ${whenLabel(startDate, day, t.dueMinute)}`}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-1.5 flex gap-1">
        <input
          data-testid="dtask-input"
          className={input}
          placeholder="Nova tarefa…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add();
          }}
        />
        <select
          aria-label="Prioridade"
          className="rounded-lg border border-line bg-paper px-1 text-xs"
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskPriority)}
        >
          {TASK_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
        <button type="button" data-testid="dtask-add" className={btn} onClick={add}>
          +
        </button>
      </div>
      {error && <p className="text-xs text-accent">{error}</p>}
    </div>
  );
}

/** Only shown when something waits for the director. */
function Approvals() {
  const tasks = useSimStore((s) => s.tasks);
  const projects = useSimStore((s) => s.projects);
  const employees = useSimStore((s) => s.employees);
  const pending = tasks.filter((t) => t.status === 'IN_REVIEW' && t.needsDirectorApproval);
  if (pending.length === 0) return null;
  const name = (id: string | null) => employees.find((e) => e.id === id)?.name ?? '—';
  const project = (id: string) => projects.find((p) => p.id === id);
  return (
    <div className="rounded-xl border border-accent/50 bg-accent/10 p-2.5">
      <h3 className="text-[10px] font-semibold tracking-widest text-accent uppercase">
        Aguardando sua aprovação · {pending.length}
      </h3>
      <ul className="mt-1.5 space-y-1.5 text-xs">
        {pending.map((t) => (
          <li key={t.id} data-testid="approval-task" className="flex items-center gap-2">
            <Dot color={TASK_STATUS_COLOR[t.status]} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{t.title}</span>
              <span className="block truncate text-[10px] text-ink-soft">
                {project(t.projectId)?.client ?? project(t.projectId)?.name} · {name(t.assigneeId)}
              </span>
            </span>
            <button
              type="button"
              data-testid={`approve-${t.id}`}
              className={btnPrimary}
              onClick={() => run({ type: 'ApproveTask', taskId: t.id })}
            >
              Aprovar
            </button>
            <button
              type="button"
              className={btn}
              title="Pedir ajustes"
              onClick={() =>
                run({
                  type: 'RequestTaskChanges',
                  taskId: t.id,
                  note: 'ajustes pedidos pelo diretor',
                })
              }
            >
              Ajustes
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
