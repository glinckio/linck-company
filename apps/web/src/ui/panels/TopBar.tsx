import { useSimStore } from '../../bridge/sim-store.ts';
import { type PanelKey, useUiStore } from '../../bridge/ui-store.ts';
import { TimeControls } from '../controls/TimeControls.tsx';
import {
  IconCalendar,
  IconCamera,
  IconEyeOff,
  IconList,
  IconPanel,
  IconPlus,
} from '../shared/icons.tsx';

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
  const { togglePanel, openModal, setFocusMode } = useUiStore.getState();

  return (
    <header className="glass pointer-events-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl px-4 py-2">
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
        <button
          type="button"
          data-testid="dock-calendars"
          title="Agendas conectadas (Google, Teams)"
          className={`${dockBtn} text-ink-soft`}
          onClick={() => openModal({ kind: 'calendars' })}
        >
          <IconCalendar />
          <span className="hidden xl:inline">Agendas</span>
        </button>
        <button
          type="button"
          data-testid="dock-new-event"
          title="Novo evento (N)"
          className="flex h-8 items-center gap-1 rounded-full bg-accent px-3 text-xs font-semibold text-night hover:brightness-110"
          onClick={() => openModal({ kind: 'event', day: null })}
        >
          <IconPlus />
          Evento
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
