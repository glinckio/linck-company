import {
  type DeepReadonly,
  type Employee,
  formatMinuteOfDay,
  isOpenTask,
  minuteOfDayAt,
  type RoutineIntent,
  type Routine as RoutineType,
} from '@empresa/core';
import { useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { freeDesks } from '../shared/desks.ts';
import { whenLabel } from '../shared/time.ts';
import { btn, Dot, describeError, SectionTitle } from '../shared/ui.tsx';
import {
  MEETING_STATUS_LABEL,
  ROUTINE_INTENT_LABEL,
  roomName,
  TASK_STATUS_COLOR,
  TASK_STATUS_LABEL,
} from '../theme/labels.ts';

const card = 'mt-3 rounded-xl border border-line bg-paper-2/40 p-3';
const cardTitle = 'text-[10px] font-semibold tracking-widest text-ink-soft uppercase';

/** Work and routine of one employee, as two highlighted cards, plus upcoming meetings. */
export function EmployeeDetails({ employee: e }: { employee: DeepReadonly<Employee> }) {
  const startDate = useSimStore((s) => s.startDate);
  const day = useSimStore((s) => s.day);
  const minute = useSimStore((s) => s.minute);
  const tasks = useSimStore((s) => s.tasks);
  const meetings = useSimStore((s) => s.meetings);

  const current =
    tasks.find((t) => t.id === e.currentTaskId) ??
    tasks.find((t) => t.assigneeId === e.id && t.status === 'IN_PROGRESS');
  const queue = tasks.filter((t) => t.assigneeId === e.id && isOpenTask(t) && t.id !== current?.id);
  const upcoming = meetings
    .filter(
      (m) =>
        m.participantIds.includes(e.id) &&
        (m.status === 'SCHEDULED' || m.status === 'GATHERING' || m.status === 'IN_PROGRESS'),
    )
    .sort((a, b) => a.startMinute - b.startMinute)
    .slice(0, 3);
  const progress = current
    ? Math.min(100, Math.round((current.progressMinutes / current.effortMinutes) * 100))
    : 0;

  return (
    <>
      <section data-testid="inspector-work" className={card}>
        <div className="flex items-center justify-between">
          <h4 className={cardTitle}>Trabalho</h4>
          {queue.length > 0 && (
            <span className="text-[10px] text-ink-soft">{queue.length} na fila</span>
          )}
        </div>
        {current ? (
          <div data-testid="inspector-task" className="mt-2">
            <p className="text-sm leading-snug font-semibold">{current.title}</p>
            <div className="mt-2 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-accent" style={{ width: `${progress}%` }} />
              </div>
              <span className="font-mono text-[11px] text-accent tabular-nums">{progress}%</span>
            </div>
          </div>
        ) : (
          <p data-testid="inspector-task" className="mt-2 text-sm text-ink-soft">
            Sem tarefa em andamento.
          </p>
        )}
        {queue.length > 0 && (
          <ul className="mt-2 space-y-1 border-t border-line pt-2">
            {queue.slice(0, 3).map((t) => (
              <li key={t.id} className="flex items-center gap-1.5 text-[11px]">
                <Dot color={TASK_STATUS_COLOR[t.status]} />
                <span className="truncate">{t.title}</span>
                <span className="ml-auto shrink-0 text-[10px] text-ink-soft">
                  {TASK_STATUS_LABEL[t.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {e.routine && (
        <Routine
          routine={e.routine}
          intent={e.routineIntent}
          now={minuteOfDayAt(startDate, minute)}
        />
      )}

      {upcoming.length > 0 && (
        <section className={card}>
          <h4 className={cardTitle}>Reuniões</h4>
          <ul className="mt-2 space-y-1.5 text-xs">
            {upcoming.map((m) => (
              <li key={m.id}>
                <span className="font-semibold">{whenLabel(startDate, day, m.startMinute)}</span> ·{' '}
                {m.title}
                <span className="block text-[10px] text-ink-soft">
                  {roomName(m.roomId)} · {MEETING_STATUS_LABEL[m.status]}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const DAY_FROM = 7 * 60;
const DAY_TO = 19 * 60;
const pct = (m: number) =>
  `${(Math.min(Math.max(m, DAY_FROM), DAY_TO) - DAY_FROM) / ((DAY_TO - DAY_FROM) / 100)}%`;
const INTENT_STYLE: Record<RoutineIntent, string> = {
  OUT: 'bg-line text-ink-soft',
  DESK: 'bg-accent text-night',
  LUNCH: 'bg-amber-400 text-night',
  BREAK: 'bg-sky-400 text-night',
};

/** The working day as a 07:00–19:00 timeline: shift, lunch, breaks and "now". */
function Routine({
  routine: r,
  intent,
  now,
}: {
  routine: DeepReadonly<RoutineType>;
  intent: RoutineIntent;
  now: number;
}) {
  const span = (from: number, to: number) => ({
    left: pct(from),
    width: `calc(${pct(to)} - ${pct(from)})`,
  });
  const fmt = formatMinuteOfDay;
  return (
    <section data-testid="inspector-routine" className={card}>
      <div className="flex items-center justify-between">
        <h4 className={cardTitle}>Rotina</h4>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${INTENT_STYLE[intent]}`}
        >
          Previsto: {ROUTINE_INTENT_LABEL[intent]}
        </span>
      </div>
      <div className="relative mt-3 h-3 rounded-full bg-line/60">
        <div
          className="absolute inset-y-0 rounded-full bg-accent/35"
          style={span(r.arriveAt, r.leaveAt)}
        />
        <div
          title={`Almoço ${fmt(r.lunchAt)}`}
          className="absolute inset-y-0 bg-amber-400"
          style={span(r.lunchAt, r.lunchAt + r.lunchMinutes)}
        />
        {r.breaks.map((b) => (
          <div
            key={b}
            title={`Pausa ${fmt(b)}`}
            className="absolute inset-y-0 bg-sky-400"
            style={span(b, b + r.breakMinutes)}
          />
        ))}
        {now >= DAY_FROM && now <= DAY_TO && (
          <div
            className="absolute -inset-y-1 w-0.5 rounded-full bg-ink shadow-[0_0_6px] shadow-accent"
            style={{ left: pct(now) }}
          />
        )}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[9px] text-ink-soft">
        <span>07h</span>
        <span>13h</span>
        <span>19h</span>
      </div>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div>
          <dt className="text-[10px] text-ink-soft">Entrada</dt>
          <dd className="font-mono text-sm font-semibold">{fmt(r.arriveAt)}</dd>
        </div>
        <div>
          <dt className="text-[10px] text-ink-soft">Almoço</dt>
          <dd className="font-mono text-sm font-semibold text-amber-400">{fmt(r.lunchAt)}</dd>
        </div>
        <div>
          <dt className="text-[10px] text-ink-soft">Saída</dt>
          <dd className="font-mono text-sm font-semibold">{fmt(r.leaveAt)}</dd>
        </div>
      </dl>
      <p className="mt-1.5 text-center text-[10px] text-ink-soft">
        Pausas {r.breaks.map(fmt).join(' e ')}
      </p>
    </section>
  );
}

/** Phase 4: department, manager and desk changes; dismissal. */
export function EmployeeManagement({ employee: e }: { employee: DeepReadonly<Employee> }) {
  const departments = useSimStore((s) => s.departments);
  const employees = useSimStore((s) => s.employees);
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  if (e.employment !== 'STAFF' || e.departing) return null;
  const staff = employees.filter((x) => x.employment === 'STAFF' && !x.departing && x.id !== e.id);
  const free = freeDesks(employees);
  const update = (patch: {
    departmentId?: string;
    managerId?: string | null;
    workstationId?: string | null;
  }) => {
    const r = simulationHost.dispatch({
      type: 'UpdateEmployeeAssignment',
      employeeId: e.id,
      ...patch,
    });
    setMessage(r.ok ? null : describeError(r.error));
  };
  const select = 'w-full rounded-lg border border-line bg-paper px-1.5 py-0.5 text-[11px]';

  return (
    <details data-testid="inspector-manage" className="mt-2 border-t border-line pt-2 text-xs">
      <summary className="cursor-pointer text-ink-soft">Gestão</summary>
      <div className="mt-2 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1.5">
        <span className="text-ink-soft">Depto.</span>
        <select
          aria-label="Departamento"
          className={select}
          value={e.departmentId}
          onChange={(ev) => update({ departmentId: ev.target.value })}
        >
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <span className="text-ink-soft">Gestor</span>
        <select
          data-testid="manage-manager"
          aria-label="Gestor"
          className={select}
          value={e.managerId ?? ''}
          onChange={(ev) => update({ managerId: ev.target.value || null })}
        >
          <option value="">Sem gestor</option>
          {staff.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <span className="text-ink-soft">Mesa</span>
        <select
          data-testid="manage-desk"
          aria-label="Mesa"
          className={select}
          value={e.workstationId ?? ''}
          onChange={(ev) => update({ workstationId: ev.target.value || null })}
        >
          {e.workstationId && <option value={e.workstationId}>{e.workstationId}</option>}
          {free.map((id) => (
            <option key={id} value={id}>
              {id} (livre)
            </option>
          ))}
        </select>
      </div>
      <div className="mt-2">
        {confirming ? (
          <span className="flex items-center gap-1">
            Desligar {e.name}?
            <button
              type="button"
              data-testid="dismiss-confirm"
              className={`${btn} border-accent text-accent`}
              onClick={() => {
                const r = simulationHost.dispatch({ type: 'DismissEmployee', employeeId: e.id });
                setMessage(r.ok ? null : describeError(r.error));
                setConfirming(false);
              }}
            >
              Sim
            </button>
            <button type="button" className={btn} onClick={() => setConfirming(false)}>
              Não
            </button>
          </span>
        ) : (
          <button
            type="button"
            data-testid="dismiss"
            className={btn}
            onClick={() => setConfirming(true)}
          >
            Desligar
          </button>
        )}
      </div>
      {message && <p className="mt-1 text-accent">{message}</p>}
    </details>
  );
}

/** Meetings of a room for the current day (room inspector). */
export function RoomSchedule({ roomId }: { roomId: string }) {
  const startDate = useSimStore((s) => s.startDate);
  const day = useSimStore((s) => s.day);
  const meetings = useSimStore((s) => s.meetings);
  const list = meetings
    .filter((m) => m.roomId === roomId && m.status !== 'CANCELLED' && m.status !== 'DONE')
    .sort((a, b) => a.startMinute - b.startMinute)
    .slice(0, 5);
  if (list.length === 0) return null;
  return (
    <div data-testid="room-schedule" className="mt-2 text-xs">
      <SectionTitle>Reservas</SectionTitle>
      <ul className="space-y-0.5 text-[11px]">
        {list.map((m) => (
          <li key={m.id}>
            {whenLabel(startDate, day, m.startMinute)} · {m.title}{' '}
            <span className="text-ink-soft">({MEETING_STATUS_LABEL[m.status]})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
