import { lazy, Suspense, useEffect } from 'react';
import { type PanelKey, useUiStore } from '../bridge/ui-store.ts';
import { startCalendarAutoSync } from '../calendar/calendar-store.ts';
import { followRunnerGitHub } from '../github/github-store.ts';
import { startAgentActivitySync } from '../runner/agent-activity.ts';
import { THEME_IDS } from '../theme/themes.ts';
import { CameraPanel } from '../ui/controls/CameraPanel.tsx';
import { ConnectionsModal } from '../ui/modals/ConnectionsModal.tsx';
import { EventModal } from '../ui/modals/EventModal.tsx';
import { FinanceModal } from '../ui/modals/FinanceModal.tsx';
import { MeetingModal } from '../ui/modals/MeetingModal.tsx';
import { StudioModal } from '../ui/modals/StudioModal.tsx';
import { TeamTasksModal } from '../ui/modals/TeamTasksModal.tsx';
import { AttentionBar } from '../ui/overlays/AttentionBar.tsx';
import { EventLog } from '../ui/panels/EventLog.tsx';
import { Inspector } from '../ui/panels/Inspector.tsx';
import { SidePanel } from '../ui/panels/SidePanel.tsx';
import { TopBar } from '../ui/panels/TopBar.tsx';
import { IconEye } from '../ui/shared/icons.tsx';
import { FLOORS } from '../world3d/floors.ts';

// three.js + R3F + drei live in their own chunk; panels render immediately.
const OfficeScene = lazy(() => import('../world3d/scene/OfficeScene.tsx'));
const SceneLabels = lazy(() =>
  import('../ui/overlays/SceneLabels.tsx').then((m) => ({ default: m.SceneLabels })),
);

// The call window (2D avatar, speech) loads only when a call starts (ADR-0020).
const ConversationModal = lazy(() =>
  import('../conversation/ConversationModal.tsx').then((m) => ({ default: m.ConversationModal })),
);

const PANEL_KEYS: Record<string, PanelKey> = { p: 'side', e: 'events', c: 'camera' };

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

/** The 3D office fills the screen; panels float over it and can be hidden. */
export function App() {
  const panels = useUiStore((s) => s.panels);
  const focusMode = useUiStore((s) => s.focusMode);
  const modal = useUiStore((s) => s.modal);

  useEffect(() => followRunnerGitHub(), []);

  useEffect(() => {
    startCalendarAutoSync();
    startAgentActivitySync();
    const onKey = (e: KeyboardEvent) => {
      const ui = useUiStore.getState();
      if (e.key === 'Escape') {
        if (ui.modal) return; // the modal handles it
        if (ui.focusMode) ui.setFocusMode(false);
        ui.select(null);
        ui.follow(null);
        return;
      }
      if (ui.modal || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      const panel = PANEL_KEYS[key];
      if (panel) ui.togglePanel(panel);
      else if (key === 'h') ui.setFocusMode(!ui.focusMode);
      else if (key === 't') {
        const i = THEME_IDS.indexOf(ui.themeId);
        ui.setTheme(THEME_IDS[(i + 1) % THEME_IDS.length] ?? 'neon');
      } else if (key === 'f') {
        const i = FLOORS.findIndex((f) => f.id === ui.floor);
        ui.setFloor((FLOORS[(i + 1) % FLOORS.length] ?? FLOORS[0])?.id ?? 'floor.1');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="relative h-full w-full">
      <div data-testid="scene" className="absolute inset-0">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-sm text-ink-soft">
              Montando o escritório…
            </div>
          }
        >
          <OfficeScene />
          <SceneLabels />
        </Suspense>
      </div>
      {focusMode ? (
        <button
          type="button"
          data-testid="show-ui"
          title="Mostrar a interface (H)"
          className="glass pointer-events-auto absolute top-4 right-4 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-ink-soft hover:text-accent"
          onClick={() => useUiStore.getState().setFocusMode(false)}
        >
          <IconEye /> Mostrar interface
        </button>
      ) : (
        <div className="pointer-events-none absolute inset-0 flex flex-col gap-3 p-4">
          <TopBar />
          <div className="flex justify-center">
            <AttentionBar />
          </div>
          <div className="flex min-h-0 flex-1 items-start justify-between gap-3">
            <div className="flex max-h-full min-h-0 flex-col gap-3">
              <SidePanel />
            </div>
            <div className="flex max-h-full min-h-0 flex-col items-end gap-3">
              <Inspector />
              {panels.events && <EventLog />}
            </div>
          </div>
          {panels.camera && (
            <div className="flex justify-center">
              <CameraPanel />
            </div>
          )}
        </div>
      )}
      {modal?.kind === 'event' && <EventModal day={modal.day} />}
      {modal?.kind === 'connections' && <ConnectionsModal floor={modal.floor} />}
      {modal?.kind === 'finance' && <FinanceModal />}
      {modal?.kind === 'studio' && <StudioModal />}
      {modal?.kind === 'call' && (
        <Suspense fallback={null}>
          <ConversationModal key={modal.employeeId} employeeId={modal.employeeId} />
        </Suspense>
      )}
      {modal?.kind === 'meeting' && (
        <MeetingModal
          key={modal.meetingId ?? 'new'}
          {...(modal.meetingId ? { meetingId: modal.meetingId } : {})}
        />
      )}
      {modal?.kind === 'team-tasks' && (
        <TeamTasksModal
          key={`${modal.projectId}:${modal.focus?.id ?? ''}`}
          projectId={modal.projectId}
          {...(modal.create ? { create: true } : {})}
          {...(modal.planGoal ? { planGoal: modal.planGoal } : {})}
          {...(modal.focus ? { focus: modal.focus } : {})}
        />
      )}
    </div>
  );
}
