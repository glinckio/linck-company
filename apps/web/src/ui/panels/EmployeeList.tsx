import { useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { floorOfRoomId, floorOfWorkstation, floorShort } from '../../world3d/floors.ts';
import { ROLE_LABEL } from '../theme/labels.ts';
import { presenceOf } from '../theme/presence.ts';

/**
 * Who works on this floor and what each one is doing, in words: name, "IA" for agents and a
 * label (Trabalhando, Parado, Em reunião…). Agents at work also say on what.
 */
export function EmployeeList() {
  const departments = useSimStore((s) => s.departments);
  const all = useSimStore((s) => s.employees);
  const floor = useUiStore((s) => s.floor);
  const selection = useUiStore((s) => s.selection);
  const [onlyWorking, setOnlyWorking] = useState(false);
  // People belong to the floor of their desk (no desk: where they are now).
  const employees = all.filter(
    (e) =>
      e.employment === 'STAFF' &&
      !e.departing &&
      (floorOfWorkstation(e.workstationId) ?? floorOfRoomId(e.location.roomId)) === floor,
  );
  const workingCount = employees.filter((e) => presenceOf(e).working).length;
  const shown = onlyWorking ? employees.filter((e) => presenceOf(e).working) : employees;
  const select = (id: string) => {
    const ui = useUiStore.getState();
    const where = all.find((e) => e.id === id)?.location.roomId ?? null;
    ui.setFloor(floorOfRoomId(where));
    ui.select({ kind: 'employee', id });
  };
  const tab = (on: boolean) =>
    `rounded-full px-2 py-0.5 text-[11px] ${on ? 'bg-ink text-paper' : 'text-ink-soft hover:bg-paper-2'}`;

  return (
    <section
      data-testid="employee-list"
      className="pointer-events-auto max-h-full w-full overflow-y-auto rounded-2xl glass p-3"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold tracking-widest text-ink-soft uppercase">
          Equipe · {floorShort(floor)}
        </h2>
        <fieldset className="flex gap-0.5" aria-label="Filtro">
          <button
            type="button"
            aria-pressed={!onlyWorking}
            className={tab(!onlyWorking)}
            onClick={() => setOnlyWorking(false)}
          >
            Todos
          </button>
          <button
            type="button"
            data-testid="team-filter-working"
            aria-pressed={onlyWorking}
            className={tab(onlyWorking)}
            onClick={() => setOnlyWorking(true)}
          >
            Trabalhando ({workingCount})
          </button>
        </fieldset>
      </div>
      {employees.length === 0 && (
        <p data-testid="team-empty" className="text-xs text-ink-soft">
          Ninguém trabalha neste andar ainda.
        </p>
      )}
      {onlyWorking && shown.length === 0 && employees.length > 0 && (
        <p className="text-xs text-ink-soft">Ninguém trabalhando agora.</p>
      )}
      {departments.map((d) => {
        const members = shown.filter((e) => e.departmentId === d.id);
        if (members.length === 0) return null;
        return (
          <div key={d.id} className="mb-3">
            <h3 className="mb-1 px-2 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
              {d.name}
            </h3>
            <ul>
              {members.map((e) => {
                const active = selection?.kind === 'employee' && selection.id === e.id;
                const presence = presenceOf(e);
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      data-testid={`employee-${e.id}`}
                      onClick={() => select(e.id)}
                      className={`w-full rounded-lg px-2 py-1.5 text-left ${active ? 'bg-paper-2 ring-1 ring-accent' : 'hover:bg-paper-2'}`}
                    >
                      <span className="flex items-center gap-2 text-sm">
                        <span className="truncate font-medium">{e.name}</span>
                        {e.agent && (
                          <span
                            data-testid="agent-badge"
                            title="Agente de IA (Claude Code)"
                            className="shrink-0 rounded border border-line px-1 text-[9px] font-bold text-ink-soft"
                          >
                            IA
                          </span>
                        )}
                        <span
                          data-testid="presence"
                          className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${presence.working ? 'bg-accent text-night' : 'border border-line text-ink-soft'}`}
                        >
                          {presence.label}
                        </span>
                      </span>
                      <span className="block truncate text-[11px] text-ink-soft">
                        {presence.detail ?? ROLE_LABEL[e.role]}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
