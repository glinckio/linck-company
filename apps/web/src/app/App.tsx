import { lazy, Suspense, useEffect } from 'react';
import { useUiStore } from '../bridge/ui-store.ts';
import { CameraPanel } from '../ui/controls/CameraPanel.tsx';
import { EmployeeList } from '../ui/panels/EmployeeList.tsx';
import { EventLog } from '../ui/panels/EventLog.tsx';
import { Inspector } from '../ui/panels/Inspector.tsx';
import { TopBar } from '../ui/panels/TopBar.tsx';

// three.js + R3F + drei live in their own chunk; panels render immediately.
const OfficeScene = lazy(() => import('../world3d/scene/OfficeScene.tsx'));
const SceneLabels = lazy(() =>
  import('../ui/overlays/SceneLabels.tsx').then((m) => ({ default: m.SceneLabels })),
);

/** The 3D office fills the screen; panels float over it. */
export function App() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        useUiStore.getState().select(null);
        useUiStore.getState().follow(null);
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
      <div className="pointer-events-none absolute inset-0 flex flex-col gap-3 p-4">
        <TopBar />
        <div className="flex min-h-0 flex-1 items-start justify-between gap-3">
          <div className="flex max-h-full min-h-0 flex-col gap-3">
            <EmployeeList />
          </div>
          <div className="flex max-h-full min-h-0 flex-col items-end gap-3">
            <Inspector />
            <EventLog />
          </div>
        </div>
        <div className="flex justify-center">
          <CameraPanel />
        </div>
      </div>
    </div>
  );
}
