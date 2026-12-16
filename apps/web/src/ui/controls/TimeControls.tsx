import { absoluteMinute, REALTIME_SPEED, SIM_SPEEDS } from '@empresa/core';
import { useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { clockOf, dateLabel } from '../shared/time.ts';

const speedLabel = (s: number) => (s === REALTIME_SPEED ? 'Real' : `${s}×`);
const speedId = (s: number) => (s === REALTIME_SPEED ? 'real' : String(s));

/**
 * Clock and pause. The real company runs in real time, so speeds, time skips and the reset
 * button only exist in the demo company (development and E2E).
 */
export function TimeControls() {
  const paused = useSimStore((s) => s.paused);
  const speed = useSimStore((s) => s.speed);
  const startDate = useSimStore((s) => s.startDate);
  const minute = useSimStore((s) => s.minute);
  const day = useSimStore((s) => s.day);
  const [confirmReset, setConfirmReset] = useState(false);
  const demo = simulationHost.mode === 'demo';
  // Next 07:30 (people start arriving at 07:40).
  const nextMorning = (() => {
    const today = absoluteMinute(startDate, day, 7 * 60 + 30);
    return today > minute ? today : absoluteMinute(startDate, day + 1, 7 * 60 + 30);
  })();

  return (
    <div className="flex items-center gap-2">
      <span
        data-testid="sim-clock"
        title={speed === REALTIME_SPEED ? 'Tempo real' : 'Tempo acelerado'}
        className="min-w-28 font-mono text-sm tabular-nums"
      >
        <span className="text-ink-soft">{dateLabel(startDate, day)} · </span>
        <span className="text-accent">{clockOf(startDate, minute)}</span>
      </span>
      <button
        type="button"
        data-testid="toggle-pause"
        aria-label={paused ? 'Retomar' : 'Pausar'}
        className="h-7 rounded-full bg-accent px-3 text-xs font-semibold text-night hover:brightness-110"
        onClick={() =>
          simulationHost.dispatch({ type: paused ? 'ResumeSimulation' : 'PauseSimulation' })
        }
      >
        {paused ? '▶ Retomar' : '❚❚ Pausar'}
      </button>
      {demo && (
        <div className="flex overflow-hidden rounded-full border border-line">
          {SIM_SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              data-testid={`speed-${speedId(s)}`}
              aria-pressed={s === speed}
              title={s === REALTIME_SPEED ? 'Tempo real (1 min = 1 min)' : `1 s = ${s} min`}
              className={`px-2 py-1 font-mono text-xs ${s === speed ? 'bg-accent text-night' : 'text-ink-soft hover:bg-paper-2'}`}
              onClick={() => simulationHost.dispatch({ type: 'SetSimulationSpeed', speed: s })}
            >
              {speedLabel(s)}
            </button>
          ))}
        </div>
      )}
      {demo && (
        <>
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
        </>
      )}
      {!demo ? null : confirmReset ? (
        <span className="flex items-center gap-1 text-xs">
          Recomeçar a empresa do zero?
          <button
            type="button"
            data-testid="reset-confirm"
            className="rounded-full border border-danger px-2 py-1 text-danger hover:bg-paper-2"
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
          className="rounded-full px-2 py-1 text-xs text-ink-soft hover:bg-paper-2"
          title="Recomeçar (apaga o salvamento local desta empresa)"
          onClick={() => setConfirmReset(true)}
        >
          ↺
        </button>
      )}
    </div>
  );
}
