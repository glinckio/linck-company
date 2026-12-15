import { SIM_SPEEDS } from '@empresa/core';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';

export function TimeControls() {
  const clockLabel = useSimStore((s) => s.clockLabel);
  const paused = useSimStore((s) => s.paused);
  const speed = useSimStore((s) => s.speed);

  return (
    <div className="flex items-center gap-2">
      <span data-testid="sim-clock" className="font-mono text-sm tabular-nums min-w-28">
        {clockLabel}
      </span>
      <button
        type="button"
        data-testid="toggle-pause"
        className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper hover:bg-accent"
        onClick={() =>
          simulationHost.dispatch({ type: paused ? 'ResumeSimulation' : 'PauseSimulation' })
        }
      >
        {paused ? '▶ Retomar' : '❚❚ Pausar'}
      </button>
      <div className="flex overflow-hidden rounded-full border border-line">
        {SIM_SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            data-testid={`speed-${s}`}
            aria-pressed={s === speed}
            className={`px-2 py-1 text-xs font-mono ${s === speed ? 'bg-accent text-paper' : 'hover:bg-paper-2'}`}
            onClick={() => simulationHost.dispatch({ type: 'SetSimulationSpeed', speed: s })}
          >
            {s}×
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid="skip-hour"
        className="rounded-full border border-line px-2 py-1 text-xs hover:bg-paper-2"
        title="Avançar 1 hora"
        onClick={() => simulationHost.step(60)}
      >
        +1h
      </button>
    </div>
  );
}
