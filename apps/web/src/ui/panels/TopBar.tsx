import { useSimStore } from '../../bridge/sim-store.ts';
import { type PanelKey, useUiStore } from '../../bridge/ui-store.ts';
import { FLOORS } from '../../world3d/floors.ts';
import { ThemePicker } from '../controls/ThemePicker.tsx';
import { TimeControls } from '../controls/TimeControls.tsx';
import { IconCalendar, IconCamera, IconEyeOff, IconList, IconPanel } from '../shared/icons.tsx';

const DOCK: { key: PanelKey; label: string; hint: string; Icon: () => React.JSX.Element }[] = [
  { key: 'side', label: 'Painel', hint: 'P', Icon: IconPanel },
  { key: 'events', label: 'Eventos', hint: 'E', Icon: IconList },
  { key: 'camera', label: 'Câmera', hint: 'C', Icon: IconCamera },
];

const dockBtn =
  'flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs transition-colors hover:bg-paper-2';

export function TopBar() {
  const companyName = useSimStore((s) => s.companyName);
  const directorName = useSimStore((s) => s.directorName);
  const panels = useUiStore((s) => s.panels);
  const floor = useUiStore((s) => s.floor);
  const { togglePanel, openModal, setFocusMode, setFloor } = useUiStore.getState();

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
        {DOCK.map(({ key, label, hint, Icon }) => (
          <button
            key={key}
            type="button"
            data-testid={`dock-${key}`}
            aria-pressed={panels[key]}
            title={`${panels[key] ? 'Esconder' : 'Mostrar'} ${label.toLowerCase()} (${hint})`}
            className={`${dockBtn} ${panels[key] ? 'text-accent' : 'text-ink-soft'}`}
            onClick={() => togglePanel(key)}
          >
            <Icon />
            <span className="hidden xl:inline">{label}</span>
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        <ThemePicker />
        <button
          type="button"
          data-testid="dock-connections"
          title="Conexões deste andar (agendas, GitHub)"
          className={`${dockBtn} text-ink-soft`}
          onClick={() => openModal({ kind: 'connections' })}
        >
          <IconCalendar />
          <span className="hidden xl:inline">Conexões</span>
        </button>
        <button
          type="button"
          data-testid="dock-focus"
          title="Esconder tudo e ver só o escritório (H)"
          className={`${dockBtn} text-ink-soft`}
          onClick={() => setFocusMode(true)}
        >
          <IconEyeOff />
        </button>
      </nav>
    </header>
  );
}
