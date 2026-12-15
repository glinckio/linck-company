import { EmployeeList } from '../ui/panels/EmployeeList.tsx';
import { EventLog } from '../ui/panels/EventLog.tsx';
import { Inspector } from '../ui/panels/Inspector.tsx';
import { TopBar } from '../ui/panels/TopBar.tsx';
import { OfficeScene } from '../world3d/scene/OfficeScene.tsx';

/** The 3D office fills the screen; panels float over it. */
export function App() {
  return (
    <div className="relative h-full w-full">
      <div data-testid="scene" className="absolute inset-0">
        <OfficeScene />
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
      </div>
    </div>
  );
}
