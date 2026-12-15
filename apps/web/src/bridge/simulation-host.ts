import {
  type Command,
  type CommandError,
  type CoreEvent,
  INITIAL_LAYOUT,
  type Result,
  SimulationEngine,
  seedCompany,
} from '@empresa/core';
import { projectState } from './projection.ts';
import { useSimStore } from './sim-store.ts';
import { useUiStore } from './ui-store.ts';

/**
 * Owns the engine in the browser and drives it with its own timer — independent of the
 * render loop (R3F frame rate never affects simulation speed or results).
 */
export class SimulationHost {
  readonly engine: SimulationEngine;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTime = 0;
  private lastProjected = -1;

  constructor(seed = 'empresa-virtual') {
    this.engine = new SimulationEngine({
      layout: INITIAL_LAYOUT,
      seed,
      onHandlerError: (error, event) => console.error(`Handler failed for ${event.type}`, error),
    });
    seedCompany(this.engine);
    this.project();
  }

  start(intervalMs = 50): void {
    if (this.timer) return;
    this.lastTime = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now();
      const steps = this.engine.advance(now - this.lastTime);
      this.lastTime = now;
      if (steps > 0) this.project();
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  dispatch(command: Command): Result<readonly CoreEvent[], CommandError> {
    const result = this.engine.dispatch(command);
    if (result.ok) this.project();
    return result;
  }

  /** Manual time skip (works while paused). */
  step(minutes: number): void {
    this.engine.step(minutes);
    this.project();
  }

  private project(): void {
    const revision = this.engine.revision;
    if (revision === this.lastProjected) return;
    this.lastProjected = revision;
    useSimStore.setState(
      projectState(this.engine.getState(), revision, this.engine.recentEvents()),
    );
  }
}

export const simulationHost = new SimulationHost();
simulationHost.start();

if (import.meta.env.DEV) {
  // Test/debug hook used by Playwright. Not available in production builds.
  (window as unknown as { __sim: unknown }).__sim = {
    dispatch: (c: Command) => simulationHost.dispatch(c),
    step: (n: number) => simulationHost.step(n),
    getState: () => simulationHost.engine.getState(),
  };
  (window as unknown as { __ui: unknown }).__ui = {
    getState: () => useUiStore.getState(),
  };
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => simulationHost.stop());
}
