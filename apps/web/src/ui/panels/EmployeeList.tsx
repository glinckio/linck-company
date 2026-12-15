import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { ROLE_LABEL, STATUS_COLOR, STATUS_LABEL } from '../theme/labels.ts';

/** Panel access to every employee (actions must not depend only on the 3D scene). */
export function EmployeeList() {
  const departments = useSimStore((s) => s.departments);
  const all = useSimStore((s) => s.employees);
  const employees = all.filter((e) => e.employment === 'STAFF' && !e.departing);
  const selection = useUiStore((s) => s.selection);
  const select = useUiStore((s) => s.select);

  return (
    <section
      data-testid="employee-list"
      className="pointer-events-auto max-h-full w-full overflow-y-auto rounded-2xl border border-line bg-paper/90 p-3 shadow-sm backdrop-blur"
    >
      <h2 className="mb-2 text-xs font-semibold tracking-widest text-ink-soft uppercase">Equipe</h2>
      {departments.map((d) => {
        const members = employees.filter((e) => e.departmentId === d.id);
        if (members.length === 0) return null;
        return (
          <div key={d.id} className="mb-3">
            <div className="mb-1 flex items-center gap-2 text-xs font-semibold">
              <span className="h-2 w-2 rounded-sm" style={{ background: d.color }} />
              {d.name}
            </div>
            <ul>
              {members.map((e) => {
                const active = selection?.kind === 'employee' && selection.id === e.id;
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      data-testid={`employee-${e.id}`}
                      onClick={() => select({ kind: 'employee', id: e.id })}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ${active ? 'bg-ink text-paper' : 'hover:bg-paper-2'}`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ background: STATUS_COLOR[e.status] }}
                        title={STATUS_LABEL[e.status]}
                      />
                      <span className="truncate">{e.name}</span>
                      <span
                        className={`ml-auto truncate text-[10px] ${active ? 'text-paper/70' : 'text-ink-soft'}`}
                      >
                        {ROLE_LABEL[e.role]}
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
