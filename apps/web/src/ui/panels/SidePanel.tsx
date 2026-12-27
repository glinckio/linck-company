import type { JSX } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { type SideTab, useUiStore } from '../../bridge/ui-store.ts';
import { IconSun, IconUsers } from '../shared/icons.tsx';
import { EmployeeList } from './EmployeeList.tsx';
import { MyDayPanel } from './MyDayPanel.tsx';

const TABS: { id: SideTab; label: string; Icon: () => JSX.Element }[] = [
  { id: 'team', label: 'Equipe', Icon: IconUsers },
  { id: 'day', label: 'Meu dia', Icon: IconSun },
];

/**
 * Left column: a slim icon rail (labels on hover) and the open panel next to it. Clicking
 * the open tab again hides the panel.
 */
export function SidePanel() {
  const tab = useUiStore((s) => s.sideTab);
  const open = useUiStore((s) => s.panels.side);
  const { setSideTab, togglePanel } = useUiStore.getState();
  const approvals = useSimStore(
    (s) => s.tasks.filter((t) => t.status === 'IN_REVIEW' && t.needsDirectorApproval).length,
  );
  return (
    <div className="flex max-h-full min-h-0 items-start gap-2">
      <nav
        aria-label="Painéis"
        className="glass pointer-events-auto flex flex-col gap-1 rounded-2xl p-1.5"
      >
        {TABS.map(({ id, label, Icon }) => {
          const active = open && tab === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`tab-${id}`}
              data-tip={label}
              aria-label={label}
              aria-pressed={active}
              className={`tip tip-right relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${active ? 'bg-accent text-night shadow-[0_0_14px] shadow-accent/40' : 'text-ink-soft hover:bg-paper-2 hover:text-ink'}`}
              onClick={() => {
                if (active) togglePanel('side');
                else {
                  setSideTab(id);
                  if (!open) togglePanel('side');
                }
              }}
            >
              <Icon />
              {id === 'day' && approvals > 0 && (
                <span
                  data-testid="approvals-badge"
                  className="absolute -top-1 -right-1 rounded-full bg-accent px-1.5 text-[10px] font-semibold text-night"
                >
                  {approvals}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      {open && (
        <div
          className={`pointer-events-auto flex max-h-full min-h-0 max-w-[calc(100vw-6rem)] flex-col ${tab === 'day' ? 'w-[26rem]' : 'w-80'}`}
        >
          {tab === 'team' ? <EmployeeList /> : <MyDayPanel />}
        </div>
      )}
    </div>
  );
}

export const panelBox =
  'glass panel-in pointer-events-auto max-h-full min-h-0 overflow-y-auto rounded-2xl p-3';
