import {
  type CoreEvent,
  type DeepReadonly,
  type Employee,
  formatMinuteOfDay,
  isOpenTask,
} from '@empresa/core';
import { useMemo, useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { freeDesks } from '../shared/desks.ts';
import { clockOf, whenLabel } from '../shared/time.ts';
import { btn, Dot, describeError, SectionTitle } from '../shared/ui.tsx';
import {
  formatEvent,
  MEETING_STATUS_LABEL,
  ROUTINE_INTENT_LABEL,
  roomName,
  TASK_STATUS_COLOR,
  TASK_STATUS_LABEL,
} from '../theme/labels.ts';

/** Task, routine, meetings and history of one employee (inspector). */
export function EmployeeDetails({ employee: e }: { employee: DeepReadonly<Employee> }) {
  const startDate = useSimStore((s) => s.startDate);
  const day = useSimStore((s) => s.day);
  const tasks = useSimStore((s) => s.tasks);
  const meetings = useSimStore((s) => s.meetings);
  const activity = useSimStore((s) => s.activity[e.id]);
  const employees = useSimStore((s) => s.employees);
  const names = useMemo(() => new Map(employees.map((x) => [x.id, x.name])), [employees]);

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
  const history = [...(activity ?? [])].reverse().slice(0, 12);

  return (
    <div className="mt-3 border-t border-line pt-2 text-xs">
      <SectionTitle>Trabalho</SectionTitle>
      {current ? (
        <p data-testid="inspector-task">
          <span className="font-semibold">{current.title}</span>{' '}
          <span className="text-ink-soft">
            · {Math.round((current.progressMinutes / current.effortMinutes) * 100)}%
          </span>
        </p>
      ) : (
        <p data-testid="inspector-task" className="text-ink-soft">
          Sem tarefa em andamento.
        </p>
      )}
      {queue.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {queue.slice(0, 4).map((t) => (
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

      {e.routine && (
        <>
          <SectionTitle>Rotina</SectionTitle>
          <p data-testid="inspector-routine" className="text-[11px] text-ink-soft">
            {formatMinuteOfDay(e.routine.arriveAt)}–{formatMinuteOfDay(e.routine.leaveAt)} · almoço{' '}
            {formatMinuteOfDay(e.routine.lunchAt)} · pausas{' '}
            {e.routine.breaks.map(formatMinuteOfDay).join(', ')} · agora:{' '}
            {ROUTINE_INTENT_LABEL[e.routineIntent]}
          </p>
        </>
      )}

      {upcoming.length > 0 && (
        <>
          <SectionTitle>Reuniões</SectionTitle>
          <ul className="space-y-0.5 text-[11px]">
            {upcoming.map((m) => (
              <li key={m.id}>
                {whenLabel(startDate, day, m.startMinute)} · {m.title}{' '}
                <span className="text-ink-soft">
                  ({roomName(m.roomId)}, {MEETING_STATUS_LABEL[m.status]})
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <SectionTitle>Histórico</SectionTitle>
      <ol
        data-testid="inspector-history"
        className="max-h-36 space-y-0.5 overflow-y-auto text-[11px]"
      >
        {history.length === 0 && <li className="text-ink-soft">Nada ainda.</li>}
        {history.map((h) => (
          <li key={h.id} className="flex gap-1.5">
            <span className="shrink-0 font-mono text-ink-soft tabular-nums">
              {clockOf(startDate, h.simMinute)}
            </span>
            <span>{formatEvent(h as CoreEvent, names, startDate)}</span>
          </li>
        ))}
      </ol>
    </div>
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
