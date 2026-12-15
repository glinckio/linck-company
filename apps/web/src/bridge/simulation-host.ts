import {
  type Command,
  type CommandError,
  type CoreEvent,
  INITIAL_LAYOUT,
  type Result,
  SimulationEngine,
  seedCompany,
} from '@empresa/core';
import {
  browserStorage,
  clearSnapshot,
  loadSnapshot,
  type SaveStorage,
  saveSnapshot,
} from './persistence.ts';
import { projectState } from './projection.ts';
import { useSimStore } from './sim-store.ts';
import { useUiStore } from './ui-store.ts';

/**
 * Owns the engine in the browser and drives it with its own timer — independent of the
 * render loop (R3F frame rate never affects simulation speed or results).
 */
export class SimulationHost {
  readonly engine: SimulationEngine;
  /** True when the session continued from a saved snapshot. */
  readonly restored: boolean;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTime = 0;
  private lastProjected = -1;
  private lastSavedRevision = -1;
  private lastSaveTime = 0;
  private saving = true;
  private readonly storage: SaveStorage | null;

  constructor(seed = 'empresa-virtual', storage: SaveStorage | null = browserStorage()) {
    this.storage = storage;
    const onHandlerError = (error: unknown, event: CoreEvent) =>
      console.error(`Handler failed for ${event.type}`, error);
    const saved = loadSnapshot(storage);
    const restored = saved
      ? SimulationEngine.fromSnapshot(saved, { layout: INITIAL_LAYOUT, onHandlerError })
      : null;
    if (restored && !restored.ok) console.warn('Save ignored:', restored.error);
    if (restored?.ok) {
      this.engine = restored.value;
      this.restored = true;
    } else {
      this.engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed, onHandlerError });
      seedCompany(this.engine);
      this.restored = false;
    }
    this.project();
  }

  start(intervalMs = 50, autosaveMs = 5000): void {
    if (this.timer) return;
    this.lastTime = performance.now();
    this.lastSaveTime = this.lastTime;
    this.timer = setInterval(() => {
      const now = performance.now();
      const steps = this.engine.advance(now - this.lastTime);
      this.lastTime = now;
      if (steps > 0) this.project();
      if (now - this.lastSaveTime >= autosaveMs) this.save();
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Persists the current state if it changed since the last save. */
  save(): boolean {
    this.lastSaveTime = performance.now();
    if (!this.saving || this.engine.revision === this.lastSavedRevision) return false;
    const ok = saveSnapshot(this.storage, this.engine.snapshot());
    if (ok) this.lastSavedRevision = this.engine.revision;
    return ok;
  }

  /** Forgets the save and starts a brand-new company (reloads the page). */
  resetAndReload(): void {
    this.saving = false;
    this.stop();
    clearSnapshot(this.storage);
    window.location.reload();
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

if (typeof window !== 'undefined') {
  // Save when the tab is hidden or closed (autosave covers crashes).
  window.addEventListener('pagehide', () => simulationHost.save());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') simulationHost.save();
  });
}

if (import.meta.env.DEV) {
  // Test/debug hook used by Playwright. Not available in production builds.
  (window as unknown as { __sim: unknown }).__sim = {
    dispatch: (c: Command) => simulationHost.dispatch(c),
    step: (n: number) => simulationHost.step(n),
    getState: () => simulationHost.engine.getState(),
    save: () => simulationHost.save(),
    restored: simulationHost.restored,
  };
  (window as unknown as { __ui: unknown }).__ui = {
    getState: () => useUiStore.getState(),
  };
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => simulationHost.stop());
}
