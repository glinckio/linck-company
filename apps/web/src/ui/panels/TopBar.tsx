import { useSimStore } from '../../bridge/sim-store.ts';
import { TimeControls } from '../controls/TimeControls.tsx';

export function TopBar() {
  const companyName = useSimStore((s) => s.companyName);
  return (
    <header className="pointer-events-auto flex items-center justify-between gap-6 rounded-2xl border border-line bg-paper/90 px-4 py-2 shadow-sm backdrop-blur">
      <div className="flex items-baseline gap-3">
        <span className="text-[10px] font-semibold tracking-[0.2em] text-ink-soft uppercase">
          Laboratório
        </span>
        <h1 data-testid="company-name" className="text-lg font-bold tracking-tight">
          {companyName}
        </h1>
      </div>
      <TimeControls />
    </header>
  );
}
