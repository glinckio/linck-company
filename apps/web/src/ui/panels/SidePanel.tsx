import { useSimStore } from '../../bridge/sim-store.ts';
import { type SideTab, useUiStore } from '../../bridge/ui-store.ts';
import { EmployeeList } from './EmployeeList.tsx';
import { HiringPanel } from './HiringPanel.tsx';
import { MyDayPanel } from './MyDayPanel.tsx';
import { ProjectsPanel } from './ProjectsPanel.tsx';

const TABS: { id: SideTab; label: string }[] = [
  { id: 'team', label: 'Equipe' },
  { id: 'day', label: 'Meu dia' },
  { id: 'projects', label: 'Projetos' },
  { id: 'hiring', label: 'Contratação' },
];

/** Left column: the team, the director's day, projects and hiring. */
export function SidePanel() {
  const tab = useUiStore((s) => s.sideTab);
  const setTab = useUiStore((s) => s.setSideTab);
  const approvals = useSimStore(
    (s) =>
      s.tasks.filter((t) => t.status === 'IN_REVIEW' && t.needsDirectorApproval).length +
      s.candidates.filter((c) => c.status === 'INTERVIEWED').length,
  );
  return (
    <div className="pointer-events-auto flex max-h-full min-h-0 w-80 flex-col gap-2">
      <nav className="flex gap-1 rounded-full border border-line bg-paper/90 p-1 shadow-sm backdrop-blur">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            data-testid={`tab-${t.id}`}
            aria-pressed={tab === t.id}
            className={`relative flex-1 rounded-full px-2 py-1 text-xs font-semibold ${tab === t.id ? 'bg-ink text-paper' : 'hover:bg-paper-2'}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'day' && approvals > 0 && (
              <span
                data-testid="approvals-badge"
                className="absolute -top-1 -right-1 rounded-full bg-accent px-1.5 text-[10px] text-paper"
              >
                {approvals}
              </span>
            )}
          </button>
        ))}
      </nav>
      {tab === 'team' && <EmployeeList />}
      {tab === 'day' && <MyDayPanel />}
      {tab === 'projects' && <ProjectsPanel />}
      {tab === 'hiring' && <HiringPanel />}
    </div>
  );
}

export const panelBox =
  'pointer-events-auto max-h-full min-h-0 overflow-y-auto rounded-2xl border border-line bg-paper/90 p-3 shadow-sm backdrop-blur';
