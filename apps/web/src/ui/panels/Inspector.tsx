import { INITIAL_LAYOUT } from '@empresa/core';
import type { ReactNode } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { cameraApi } from '../../world3d/camera/camera-api.ts';
import { OBJECT_LABEL, ROLE_LABEL, STATUS_COLOR, STATUS_LABEL } from '../theme/labels.ts';
import { EmployeeActions, MeetingActions } from './EmployeeActions.tsx';
import { EmployeeDetails, EmployeeManagement, RoomSchedule } from './EmployeeDetails.tsx';

const action = 'rounded-full border border-line px-2.5 py-1 text-xs hover:bg-paper-2';

export function Inspector() {
  const selection = useUiStore((s) => s.selection);
  const followId = useUiStore((s) => s.followId);
  const employees = useSimStore((s) => s.employees);
  const departments = useSimStore((s) => s.departments);
  if (!selection) return null;

  const roomName = (id: string | null) =>
    id === null ? 'Fora do prédio' : (INITIAL_LAYOUT.rooms.find((r) => r.id === id)?.name ?? '—');
  // Includes reservations: someone walking to a seat already holds it.
  const occupantOf = (slotId: string) =>
    employees.find((e) => e.location.slotId === slotId || e.movement?.targetSlotId === slotId);
  let title = '';
  let body: ReactNode = null;

  if (selection.kind === 'employee') {
    const e = employees.find((x) => x.id === selection.id);
    if (!e) return null;
    const dept = departments.find((d) => d.id === e.departmentId);
    const manager = employees.find((x) => x.id === e.managerId);
    const following = followId === e.id;
    const visitor = e.employment === 'CANDIDATE';
    title = visitor ? 'Candidato(a) em visita' : 'Funcionário';
    body = (
      <>
        <h3 className="text-base font-bold">{e.name}</h3>
        <p className="text-sm text-ink-soft">
          {ROLE_LABEL[e.role]} · {e.seniority}
        </p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-ink-soft">Status</dt>
          <dd data-testid="inspector-status" className="flex items-center gap-1.5 font-semibold">
            <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[e.status] }} />
            {STATUS_LABEL[e.status]}
          </dd>
          <dt className="text-ink-soft">Departamento</dt>
          <dd>{dept?.name ?? '—'}</dd>
          <dt className="text-ink-soft">Gestor</dt>
          <dd>{manager?.name ?? '—'}</dd>
          <dt className="text-ink-soft">Local</dt>
          <dd>{roomName(e.location.roomId)}</dd>
          <dt className="text-ink-soft">Estação</dt>
          <dd className="font-mono">{e.workstationId ?? '—'}</dd>
          <dt className="text-ink-soft">ID</dt>
          <dd className="font-mono">{e.id}</dd>
        </dl>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            data-testid="inspector-focus"
            className={action}
            onClick={() => cameraApi.focusEntity(e.id)}
          >
            Focar
          </button>
          <button
            type="button"
            data-testid="inspector-follow"
            aria-pressed={following}
            className={following ? `${action} bg-ink text-paper` : action}
            onClick={() => {
              useUiStore.getState().follow(following ? null : e.id);
              if (!following) cameraApi.focusEntity(e.id);
            }}
          >
            {following ? 'Parar de seguir' : 'Seguir'}
          </button>
        </div>
        {!visitor && <EmployeeActions employee={e} />}
        {!visitor && <EmployeeDetails employee={e} />}
        {!visitor && <EmployeeManagement employee={e} />}
      </>
    );
  } else if (selection.kind === 'room') {
    const room = INITIAL_LAYOUT.rooms.find((r) => r.id === selection.id);
    if (!room) return null;
    const inside = employees.filter((e) => e.location.roomId === room.id);
    const seats = INITIAL_LAYOUT.objects
      .filter((o) => o.roomId === room.id)
      .flatMap((o) => o.slots);
    title = 'Sala';
    body = (
      <>
        <h3 className="text-base font-bold">{room.name}</h3>
        <p className="text-sm text-ink-soft">
          Capacidade {room.capacity} · {inside.length} pessoa(s) · {seats.length} lugar(es)
        </p>
        <ul className="mt-2 text-xs">
          {inside.map((e) => (
            <li key={e.id}>{e.name}</li>
          ))}
        </ul>
        <p className="mt-1 font-mono text-[10px] text-ink-soft">{room.id}</p>
        <div className="mt-3">
          <button
            type="button"
            data-testid="inspector-focus"
            className={action}
            onClick={() => cameraApi.focusRoom(room.id)}
          >
            Focar sala
          </button>
        </div>
        <RoomSchedule roomId={room.id} />
        {(room.kind === 'MEETING' || room.kind === 'CAFE') && <MeetingActions roomId={room.id} />}
      </>
    );
  } else {
    const object = INITIAL_LAYOUT.objects.find((o) => o.id === selection.id);
    if (!object) return null;
    title = 'Objeto';
    body = (
      <>
        <h3 className="text-base font-bold">{OBJECT_LABEL[object.kind]}</h3>
        <p className="text-sm text-ink-soft">{roomName(object.roomId)}</p>
        {object.slots.length > 0 && (
          <ul data-testid="inspector-slots" className="mt-2 space-y-0.5 text-xs">
            {object.slots.map((s) => {
              const who = occupantOf(s.id);
              return (
                <li key={s.id} className="flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${who ? 'bg-accent' : 'bg-[#5fae5f]'}`} />
                  {who
                    ? who.movement
                      ? `Reservado por ${who.name}`
                      : `Ocupado por ${who.name}`
                    : 'Livre'}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-1 font-mono text-[10px] text-ink-soft">{object.id}</p>
      </>
    );
  }

  return (
    <aside
      data-testid="inspector"
      className="pointer-events-auto max-h-full w-80 overflow-y-auto rounded-2xl border border-line bg-paper/95 p-4 shadow-md backdrop-blur"
    >
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
          {title}
        </span>
        <button
          type="button"
          aria-label="Fechar"
          className="text-ink-soft hover:text-accent"
          onClick={() => useUiStore.getState().select(null)}
        >
          ✕
        </button>
      </div>
      {body}
    </aside>
  );
}
