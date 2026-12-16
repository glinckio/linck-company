import { useUiStore } from '../../bridge/ui-store.ts';
import { useCalendarStore } from '../../calendar/calendar-store.ts';
import { useGitHubStore } from '../../github/github-store.ts';
import { IconPlug } from '../shared/icons.tsx';
import { iconBtn } from './ThemePicker.tsx';

/**
 * Opens the connections of the floor being viewed. A dot tells at a glance how many are
 * linked: none (grey), some (accent), all (green) or one in error (red).
 */
export function ConnectionsButton() {
  const floor = useUiStore((s) => s.floor);
  const calendars = useCalendarStore();
  const github = useGitHubStore((s) => s[floor]);
  // Calendars belong to the receptionist (floor 1); each floor has its own GitHub.
  const states = [
    github.status,
    ...(floor === 'floor.1' ? [calendars.GOOGLE.status, calendars.MICROSOFT.status] : []),
  ];
  const linked = states.filter((s) => s !== 'disconnected' && s !== 'error').length;
  const failed = states.includes('error');
  const dot = failed
    ? 'bg-danger'
    : linked === 0
      ? 'bg-ink-soft/60'
      : linked === states.length
        ? 'bg-[#22c55e]'
        : 'bg-accent';
  const label = `Conexões deste andar · ${linked} de ${states.length}${failed ? ' · com erro' : ''}`;
  return (
    <button
      type="button"
      data-testid="dock-connections"
      data-tip={label}
      aria-label={label}
      className={`tip ${iconBtn} text-ink-soft hover:text-ink`}
      onClick={() => useUiStore.getState().openModal({ kind: 'connections' })}
    >
      <IconPlug />
      <span
        data-testid="connections-dot"
        className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-paper ${dot}`}
      />
    </button>
  );
}
