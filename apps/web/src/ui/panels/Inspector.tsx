import { INITIAL_LAYOUT } from '@empresa/core';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { ROLE_LABEL, STATUS_COLOR, STATUS_LABEL } from '../theme/labels.ts';

export function Inspector() {
  const selection = useUiStore((s) => s.selection);
  const employees = useSimStore((s) => s.employees);
  const departments = useSimStore((s) => s.departments);
  if (!selection) return null;

  let body: React.ReactNode = null;
  if (selection.kind === 'employee') {
    const e = employees.find((x) => x.id === selection.id);
    if (!e) return null;
    const dept = departments.find((d) => d.id === e.departmentId);
    const manager = employees.find((x) => x.id === e.managerId);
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
          <dt className="text-ink-soft">Estação</dt>
          <dd className="font-mono">{e.workstationId ?? '—'}</dd>
          <dt className="text-ink-soft">ID</dt>
          <dd className="font-mono">{e.id}</dd>
        </dl>
      </>
    );
  } else if (selection.kind === 'room') {
    const room = INITIAL_LAYOUT.rooms.find((r) => r.id === selection.id);
    if (!room) return null;
    const inside = employees.filter((e) => e.location.roomId === room.id);
    body = (
      <>
        <h3 className="text-base font-bold">{room.name}</h3>
        <p className="text-sm text-ink-soft">
          Capacidade {room.capacity} · {inside.length} pessoa(s)
        </p>
        <p className="mt-1 font-mono text-xs text-ink-soft">{room.id}</p>
      </>
    );
  } else {
    body = <p className="font-mono text-xs">{selection.id}</p>;
  }

  return (
    <aside
      data-testid="inspector"
      className="pointer-events-auto w-72 rounded-2xl border border-line bg-paper/95 p-4 shadow-md backdrop-blur"
    >
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
          Inspetor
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
