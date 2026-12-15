import { absoluteMinute, SIM_SPEEDS } from '@empresa/core';
import { useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';

export function TimeControls() {
  const clockLabel = useSimStore((s) => s.clockLabel);
  const paused = useSimStore((s) => s.paused);
  const speed = useSimStore((s) => s.speed);
  const startDate = useSimStore((s) => s.startDate);
  const minute = useSimStore((s) => s.minute);
  const day = useSimStore((s) => s.day);
  const [confirmReset, setConfirmReset] = useState(false);
  // Next 07:30 (people start arriving at 07:40).
  const nextMorning = (() => {
    const today = absoluteMinute(startDate, day, 7 * 60 + 30);
    return today > minute ? today : absoluteMinute(startDate, day + 1, 7 * 60 + 30);
  })();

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
      <button
        type="button"
        data-testid="skip-morning"
        className="rounded-full border border-line px-2 py-1 text-xs hover:bg-paper-2"
        title="Avançar até 07:30 do próximo dia"
        onClick={() => simulationHost.step(nextMorning - minute)}
      >
        ☀ 07:30
      </button>
      {confirmReset ? (
        <span className="flex items-center gap-1 text-xs">
          Apagar o salvamento e recomeçar?
          <button
            type="button"
            data-testid="reset-confirm"
            className="rounded-full border border-accent px-2 py-1 text-accent hover:bg-paper-2"
            onClick={() => simulationHost.resetAndReload()}
          >
            Sim
          </button>
          <button
            type="button"
            className="rounded-full border border-line px-2 py-1 hover:bg-paper-2"
            onClick={() => setConfirmReset(false)}
          >
            Não
          </button>
        </span>
      ) : (
        <button
          type="button"
          data-testid="reset-sim"
          className="rounded-full border border-line px-2 py-1 text-xs hover:bg-paper-2"
          title="Nova simulação (apaga o salvamento local)"
          onClick={() => setConfirmReset(true)}
        >
          ↺
        </button>
      )}
    </div>
  );
}
