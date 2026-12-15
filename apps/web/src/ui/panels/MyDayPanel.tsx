import {
  AGENDA_KINDS,
  type AgendaKind,
  directorDay,
  INITIAL_LAYOUT,
  MEETING_ROOM_KINDS,
  TASK_PRIORITIES,
  type TaskPriority,
} from '@empresa/core';
import { useMemo, useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { clockOf, minuteFromInput, suggestTime, whenLabel } from '../shared/time.ts';
import { btn, btnPrimary, Dot, describeError, input, SectionTitle } from '../shared/ui.tsx';
import {
  AGENDA_KIND_LABEL,
  MEETING_STATUS_LABEL,
  PRIORITY_LABEL,
  ROLE_LABEL,
  roomName,
  TASK_STATUS_COLOR,
} from '../theme/labels.ts';
import { panelBox } from './SidePanel.tsx';

const BOOKABLE_ROOMS = INITIAL_LAYOUT.rooms.filter((r) =>
  (MEETING_ROOM_KINDS as readonly string[]).includes(r.kind),
);

function run(command: Parameters<typeof simulationHost.dispatch>[0]): string | null {
  const r = simulationHost.dispatch(command);
  return r.ok ? null : describeError(r.error);
}

/** The director's day, kept by the executive assistant (simulated). */
export function MyDayPanel() {
  return (
    <section data-testid="my-day" className={panelBox}>
      <Briefing />
      <Agenda />
      <DirectorTasks />
      <Approvals />
    </section>
  );
}

function Briefing() {
  const startDate = useSimStore((s) => s.startDate);
  const minute = useSimStore((s) => s.minute);
  const day = useSimStore((s) => s.day);
  const employees = useSimStore((s) => s.employees);
  const tasks = useSimStore((s) => s.tasks);
  const meetings = useSimStore((s) => s.meetings);
  const assistant = employees.find((e) => e.role === 'EXECUTIVE_ASSISTANT' && !e.departing);
  const overdue = tasks.filter(
    (t) =>
      t.dueMinute !== null &&
      t.dueMinute < minute &&
      t.status !== 'DONE' &&
      t.status !== 'CANCELLED',
  ).length;
  const doneToday = tasks.filter(
    (t) => t.status === 'DONE' && (t.history.at(-1)?.minute ?? 0) >= minute - (minute % 1440),
  ).length;
  const next = meetings
    .filter(
      (m) => (m.status === 'SCHEDULED' || m.status === 'GATHERING') && m.startMinute >= minute,
    )
    .sort((a, b) => a.startMinute - b.startMinute)[0];
  return (
    <div data-testid="briefing" className="rounded-xl bg-paper-2 p-2 text-xs">
      <p className="font-semibold">
        {assistant ? `${assistant.name} · ${ROLE_LABEL[assistant.role]}` : 'Sem secretária'}
      </p>
      <p className="mt-1 text-ink-soft">
        {overdue > 0 ? `${overdue} tarefa(s) atrasada(s) na equipe. ` : 'Nada atrasado. '}
        {next
          ? `Próxima reunião: ${next.title} (${whenLabel(startDate, day, next.startMinute)}).`
          : 'Sem reuniões à frente.'}
        {doneToday > 0 && ` ${doneToday} entrega(s) concluída(s).`}
      </p>
    </div>
  );
}

function Agenda() {
  const startDate = useSimStore((s) => s.startDate);
  const day = useSimStore((s) => s.day);
  const minute = useSimStore((s) => s.minute);
  const agenda = useSimStore((s) => s.agenda);
  const meetings = useSimStore((s) => s.meetings);
  const [viewDay, setViewDay] = useState<number | null>(null);
  const shownDay = viewDay ?? day;
  const [adding, setAdding] = useState(false);

  const entries = useMemo(() => {
    const state = {
      startDate,
      agenda: Object.fromEntries(agenda.map((a) => [a.id, a])),
      meetings: Object.fromEntries(meetings.map((m) => [m.id, m])),
    };
    return directorDay(state as unknown as Parameters<typeof directorDay>[0], shownDay);
  }, [agenda, meetings, startDate, shownDay]);
  const meetingById = useMemo(() => new Map(meetings.map((m) => [m.id, m])), [meetings]);

  return (
    <>
      <SectionTitle
        extra={
          <div className="flex items-center gap-1">
            <button
              type="button"
              className={btn}
              aria-label="Dia anterior"
              disabled={shownDay <= day}
              onClick={() => setViewDay(Math.max(day, shownDay - 1))}
            >
              ‹
            </button>
            <span className="text-[10px] text-ink-soft">
              {shownDay === day ? 'Hoje' : shownDay === day + 1 ? 'Amanhã' : `Dia ${shownDay + 1}`}
            </span>
            <button
              type="button"
              className={btn}
              aria-label="Próximo dia"
              onClick={() => setViewDay(shownDay + 1)}
            >
              ›
            </button>
          </div>
        }
      >
        Agenda
      </SectionTitle>
      <ul data-testid="agenda-list" className="space-y-1 text-xs">
        {entries.length === 0 && <li className="text-ink-soft">Agenda livre.</li>}
        {entries.map((entry) => {
          const item = entry.kind === 'AGENDA' ? entry.item : null;
          const meeting =
            entry.kind === 'MEETING'
              ? entry.meeting
              : item?.meetingId
                ? meetingById.get(item.meetingId)
                : undefined;
          const title = item?.title ?? meeting?.title ?? '';
          const duration = item?.durationMinutes ?? meeting?.durationMinutes ?? 0;
          const past = entry.startMinute + duration < minute;
          const cancelled = item?.status === 'CANCELLED';
          return (
            <li
              key={item?.id ?? meeting?.id}
              data-testid="agenda-item"
              className={`flex items-start gap-2 rounded-lg px-1.5 py-1 ${past || cancelled ? 'opacity-50' : ''}`}
            >
              <span className="w-10 shrink-0 font-mono tabular-nums">
                {clockOf(startDate, entry.startMinute)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{title}</span>
                <span className="block text-[10px] text-ink-soft">
                  {item ? AGENDA_KIND_LABEL[item.kind] : 'Reunião'}
                  {duration > 0 && ` · ${duration} min`}
                  {(item?.roomId ?? meeting?.roomId) &&
                    ` · ${roomName(item?.roomId ?? meeting?.roomId ?? null)}`}
                  {item?.location && ` · ${item.location}`}
                  {meeting && ` · ${MEETING_STATUS_LABEL[meeting.status]}`}
                  {cancelled && ' · cancelado'}
                </span>
              </span>
              {item && item.status === 'PLANNED' && !past && (
                <button
                  type="button"
                  className="text-ink-soft hover:text-accent"
                  aria-label={`Cancelar ${title}`}
                  onClick={() => run({ type: 'CancelAgendaItem', agendaItemId: item.id })}
                >
                  ✕
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {adding ? (
        <AgendaForm day={shownDay} onDone={() => setAdding(false)} />
      ) : (
        <button
          type="button"
          data-testid="agenda-new"
          className={`${btn} mt-2`}
          onClick={() => setAdding(true)}
        >
          + Compromisso
        </button>
      )}
    </>
  );
}

function AgendaForm({ day, onDone }: { day: number; onDone: () => void }) {
  const startDate = useSimStore((s) => s.startDate);
  const minute = useSimStore((s) => s.minute);
  const employees = useSimStore((s) => s.employees);
  const staff = employees.filter((e) => e.employment === 'STAFF' && !e.departing);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<AgendaKind>('MEETING');
  const [time, setTime] = useState(() => suggestTime(startDate, minute));
  const [duration, setDuration] = useState(30);
  const [roomId, setRoomId] = useState('');
  const [location, setLocation] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const start = minuteFromInput(startDate, day, time);
    if (start === null) return setError('Horário inválido.');
    const message = run({
      type: 'AddAgendaItem',
      title,
      kind,
      startMinute: start,
      durationMinutes: kind === 'REMINDER' ? 0 : duration,
      roomId: roomId || null,
      location: location || null,
      participantIds: people,
    });
    if (message) setError(message);
    else onDone();
  };

  return (
    <div data-testid="agenda-form" className="mt-2 space-y-1.5 rounded-xl border border-line p-2">
      <input
        data-testid="agenda-title"
        className={input}
        placeholder="Título"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="flex gap-1">
        <select
          aria-label="Tipo"
          className={input}
          value={kind}
          onChange={(e) => setKind(e.target.value as AgendaKind)}
        >
          {AGENDA_KINDS.map((k) => (
            <option key={k} value={k}>
              {AGENDA_KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <input
          data-testid="agenda-time"
          aria-label="Horário"
          type="time"
          className={input}
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
        <select
          aria-label="Duração"
          className={input}
          value={duration}
          onChange={(e) => setDuration(Number(e.target.value))}
        >
          {[15, 30, 45, 60, 90, 120].map((d) => (
            <option key={d} value={d}>
              {d} min
            </option>
          ))}
        </select>
      </div>
      <select
        data-testid="agenda-room"
        aria-label="Sala"
        className={input}
        value={roomId}
        onChange={(e) => setRoomId(e.target.value)}
      >
        <option value="">Sem sala (fora / online)</option>
        {BOOKABLE_ROOMS.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
      {!roomId && (
        <input
          className={input}
          placeholder="Local (opcional)"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
        />
      )}
      {roomId && (
        <details>
          <summary className="cursor-pointer text-xs text-ink-soft">
            Participantes ({people.length}) — a secretária vai chamá-los
          </summary>
          <div className="mt-1 grid max-h-32 grid-cols-2 gap-x-2 overflow-y-auto text-[11px]">
            {staff.map((e) => (
              <label key={e.id} className="flex items-center gap-1 truncate">
                <input
                  type="checkbox"
                  data-testid={`agenda-person-${e.id}`}
                  checked={people.includes(e.id)}
                  onChange={(ev) =>
                    setPeople((p) =>
                      ev.target.checked ? [...p, e.id] : p.filter((x) => x !== e.id),
                    )
                  }
                />
                {e.name}
              </label>
            ))}
          </div>
        </details>
      )}
      {error && (
        <p data-testid="agenda-error" className="text-xs text-accent">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" data-testid="agenda-submit" className={btnPrimary} onClick={submit}>
          Agendar
        </button>
        <button type="button" className={btn} onClick={onDone}>
          Cancelar
        </button>
      </div>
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
    <>
      <SectionTitle extra={<span className="text-[10px] text-ink-soft">{done} feita(s)</span>}>
        Minhas tarefas
      </SectionTitle>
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
    </>
  );
}

function Approvals() {
  const tasks = useSimStore((s) => s.tasks);
  const projects = useSimStore((s) => s.projects);
  const employees = useSimStore((s) => s.employees);
  const candidates = useSimStore((s) => s.candidates);
  const setTab = useUiStore((s) => s.setSideTab);
  const pending = tasks.filter((t) => t.status === 'IN_REVIEW' && t.needsDirectorApproval);
  const interviewed = candidates.filter((c) => c.status === 'INTERVIEWED');
  const name = (id: string | null) => employees.find((e) => e.id === id)?.name ?? '—';
  const project = (id: string) => projects.find((p) => p.id === id);

  return (
    <>
      <SectionTitle>Aguardando sua aprovação</SectionTitle>
      {pending.length === 0 && interviewed.length === 0 && (
        <p className="text-xs text-ink-soft">Nenhuma pendência.</p>
      )}
      <ul className="space-y-1.5 text-xs">
        {pending.map((t) => (
          <li key={t.id} data-testid="approval-task" className="rounded-lg bg-paper-2 p-1.5">
            <div className="flex items-center gap-1.5">
              <Dot color={TASK_STATUS_COLOR[t.status]} />
              <span className="font-semibold">{t.title}</span>
            </div>
            <p className="text-[10px] text-ink-soft">
              {project(t.projectId)?.client ?? project(t.projectId)?.name} · {name(t.assigneeId)}
            </p>
            <div className="mt-1 flex gap-1">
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
                onClick={() =>
                  run({
                    type: 'RequestTaskChanges',
                    taskId: t.id,
                    note: 'ajustes pedidos pelo diretor',
                  })
                }
              >
                Pedir ajustes
              </button>
            </div>
          </li>
        ))}
        {interviewed.map((c) => (
          <li key={c.id} className="rounded-lg bg-paper-2 p-1.5">
            <span className="font-semibold">{c.name}</span>
            <span className="text-ink-soft"> · entrevistado (nota {c.interviewScore})</span>
            <button type="button" className={`${btn} ml-1`} onClick={() => setTab('hiring')}>
              Decidir
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
