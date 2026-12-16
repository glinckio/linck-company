import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { FLOORS } from '../../world3d/floors.ts';
import { ConnectionsButton } from '../controls/ConnectionsButton.tsx';
import { iconBtn, ThemePicker } from '../controls/ThemePicker.tsx';
import { TimeControls } from '../controls/TimeControls.tsx';
import { IconEyeOff } from '../shared/icons.tsx';

export function TopBar() {
  const companyName = useSimStore((s) => s.companyName);
  const directorName = useSimStore((s) => s.directorName);
  const floor = useUiStore((s) => s.floor);
  const { setFocusMode, setFloor } = useUiStore.getState();

  return (
    <header className="glass pointer-events-auto relative z-30 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl px-4 py-2">
      <div className="flex items-center gap-3">
        <span className="h-2.5 w-2.5 rounded-full bg-accent shadow-[0_0_10px] shadow-accent" />
        <div className="leading-tight">
          <h1 data-testid="company-name" className="neon-text text-lg font-bold tracking-tight">
            {companyName}
          </h1>
          <p data-testid="director-name" className="text-[10px] tracking-wider text-ink-soft">
            Diretor · {directorName}
          </p>
        </div>
        <nav
          aria-label="Andar"
          title="Trocar de andar (F)"
          className="ml-2 flex items-center rounded-full border border-line p-0.5"
        >
          {FLOORS.map((f) => {
            const [num, name] = f.name.split(' · ');
            const active = f.id === floor;
            return (
              <button
                key={f.id}
                type="button"
                data-testid={`floor-${f.id}`}
                aria-pressed={active}
                className={`rounded-full px-2.5 py-1 text-[11px] transition-colors ${active ? 'bg-accent font-semibold text-night' : 'text-ink-soft hover:text-ink'}`}
                onClick={() => setFloor(f.id)}
              >
                {num?.replace(' andar', '')} {name}
              </button>
            );
          })}
        </nav>
      </div>
      <TimeControls />
      <nav aria-label="Interface" className="flex items-center gap-1">
        <ConnectionsButton />
        <ThemePicker />
        <span className="mx-1 h-5 w-px bg-line" />
        <button
          type="button"
          data-testid="dock-focus"
          data-tip="Ver só o escritório (H)"
          aria-label="Ver só o escritório"
          className={`tip ${iconBtn} text-ink-soft hover:text-ink`}
          onClick={() => setFocusMode(true)}
        >
          <IconEyeOff />
        </button>
      </nav>
    </header>
  );
}
