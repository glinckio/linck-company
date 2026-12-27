import {
  type Command,
  type CommandError,
  type CoreEvent,
  DEFAULT_START_DATE,
  ensureAccountant,
  ensureAgentTeams,
  ensureContentTeam,
  ensureRecruiter,
  INITIAL_LAYOUT,
  REALTIME_SPEED,
  type Result,
  reshapeAgentTeams,
  SimulationEngine,
  seedCompany,
  seedDemoCompany,
} from '@empresa/core';
import { simMinuteOf, wallIso } from '../calendar/wall-clock.ts';
import {
  browserStorage,
  clearSnapshot,
  DEMO_SAVE_KEY,
  LEGACY_SAVE_KEY,
  loadSnapshot,
  SAVE_KEY,
  type SaveStorage,
  saveSnapshot,
} from './persistence.ts';
import { projectState } from './projection.ts';
import { useSimStore } from './sim-store.ts';
import { useUiStore } from './ui-store.ts';

export interface HostOptions {
  seed?: string;
  storage?: SaveStorage | null;
  /**
   * 'real' (default): the director's company — starts now, runs in real time and catches
   * up with the wall clock. 'demo': fictional 14-person company starting at a fixed date.
   */
  mode?: 'real' | 'demo';
  /** Demo start date override (ISO, naive local time). */
  startDate?: string;
}

/** Hard cap when catching up with the wall clock (a week of virtual minutes). */
const MAX_CATCH_UP = 7 * 24 * 60;

/**
 * Owns the engine in the browser and drives it with its own timer — independent of the
 * render loop (R3F frame rate never affects simulation speed or results).
 */
/** Set once the real company has had its HR employee added (see ensureRecruiter). */
const HR_FLAG_KEY = 'empresa-virtual/seeded/recruiter';
/** Set once the real company has had its two AI-agent teams seated (ADR-0014). */
const AGENTS_FLAG_KEY = 'empresa-virtual/seeded/agent-teams';
/** ADR-0021: the 1st floor's new team (project manager, designers) replaced the old one. */
const AGENTS_V2_FLAG_KEY = 'empresa-virtual/seeded/agent-teams-v2';
/** Set once the real company has had its accountant added (ADR-0015). */
const ACCOUNTANT_FLAG_KEY = 'empresa-virtual/seeded/accountant';
/** Set once the real company has had its 3rd floor staffed (ADR-0025). */
const CONTENT_FLAG_KEY = 'empresa-virtual/seeded/content-team';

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
  private readonly saveKey: string;
  readonly mode: 'real' | 'demo';

  constructor(options: HostOptions = {}) {
    const seed = options.seed ?? 'empresa-virtual';
    const storage = options.storage === undefined ? browserStorage() : options.storage;
    this.mode = options.mode ?? 'real';
    this.storage = storage;
    this.saveKey = this.mode === 'demo' ? DEMO_SAVE_KEY : SAVE_KEY;
    if (this.mode === 'real') clearSnapshot(storage, LEGACY_SAVE_KEY);
    const onHandlerError = (error: unknown, event: CoreEvent) =>
      console.error(`Handler failed for ${event.type}`, error);
    const saved = loadSnapshot(storage, this.saveKey);
    const restored = saved
      ? SimulationEngine.fromSnapshot(saved, { layout: INITIAL_LAYOUT, onHandlerError })
      : null;
    if (restored && !restored.ok) console.warn('Save ignored:', restored.error);
    if (restored?.ok) {
      this.engine = restored.value;
      this.restored = true;
      // Saves from before HR existed get Luana once (a later dismissal is respected).
      if (this.mode === 'real' && storage && !storage.getItem(HR_FLAG_KEY)) {
        ensureRecruiter(this.engine);
        storage.setItem(HR_FLAG_KEY, '1');
      }
      // Saves from before the agent teams get them once (later dismissals are respected).
      if (this.mode === 'real' && storage && !storage.getItem(AGENTS_FLAG_KEY)) {
        ensureAgentTeams(this.engine);
        storage.setItem(AGENTS_FLAG_KEY, '1');
      }
      if (this.mode === 'real' && storage && !storage.getItem(AGENTS_V2_FLAG_KEY)) {
        reshapeAgentTeams(this.engine);
        storage.setItem(AGENTS_V2_FLAG_KEY, '1');
      }
      // Saves from before the finance room get the accountant once (ADR-0015).
      if (this.mode === 'real' && storage && !storage.getItem(ACCOUNTANT_FLAG_KEY)) {
        ensureAccountant(this.engine);
        storage.setItem(ACCOUNTANT_FLAG_KEY, '1');
      }
      if (this.mode === 'real' && storage && !storage.getItem(CONTENT_FLAG_KEY)) {
        ensureContentTeam(this.engine);
        storage.setItem(CONTENT_FLAG_KEY, '1');
      }
    } else {
      const startDate =
        this.mode === 'demo' ? (options.startDate ?? DEFAULT_START_DATE) : wallIso(new Date()); // the real company starts now
      this.engine = new SimulationEngine({
        layout: INITIAL_LAYOUT,
        seed,
        startDate,
        onHandlerError,
      });
      if (this.mode === 'demo') {
        seedDemoCompany(this.engine);
      } else {
        seedCompany(this.engine);
        storage?.setItem(HR_FLAG_KEY, '1');
        storage?.setItem(AGENTS_FLAG_KEY, '1');
        storage?.setItem(AGENTS_V2_FLAG_KEY, '1');
        storage?.setItem(ACCOUNTANT_FLAG_KEY, '1');
        storage?.setItem(CONTENT_FLAG_KEY, '1');
        this.engine.dispatch({ type: 'SetSimulationSpeed', speed: REALTIME_SPEED });
      }
      this.restored = false;
    }
    if (this.mode === 'real') this.catchUpWithWallClock();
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
    const ok = saveSnapshot(this.storage, this.engine.snapshot(), this.saveKey);
    if (ok) this.lastSavedRevision = this.engine.revision;
    return ok;
  }

  /** Forgets the save and starts a brand-new company (reloads the page). */
  resetAndReload(): void {
    this.saving = false;
    this.stop();
    clearSnapshot(this.storage, this.saveKey);
    window.location.reload();
  }

  /** Virtual minutes the simulation is behind the real clock (0 when ahead). */
  minutesBehindWallClock(): number {
    const { startDate, clock } = this.engine.getState();
    return Math.max(0, simMinuteOf(startDate, new Date()) - clock.minute);
  }

  /**
   * Real company: after the tab was closed or asleep, run the missed minutes so the office
   * shows what time it really is (bounded; never goes back in time).
   */
  catchUpWithWallClock(): number {
    if (this.engine.getState().clock.paused) return 0;
    const behind = Math.min(MAX_CATCH_UP, this.minutesBehindWallClock());
    if (behind > 0) {
      this.engine.step(behind);
      this.project();
    }
    return behind;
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

/** Development only: `?demo` loads the fictional company (E2E, demos); `&start=ISO`. */
function hostOptionsFromUrl(): HostOptions {
  if (!import.meta.env.DEV || typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  if (!params.has('demo')) return {};
  const start = params.get('start');
  return start ? { mode: 'demo', startDate: start } : { mode: 'demo' };
}

export const simulationHost = new SimulationHost(hostOptionsFromUrl());
simulationHost.start();

if (typeof window !== 'undefined') {
  // Save when the tab is hidden or closed (autosave covers crashes).
  window.addEventListener('pagehide', () => simulationHost.save());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') simulationHost.save();
    else if (simulationHost.mode === 'real') simulationHost.catchUpWithWallClock();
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
    mode: simulationHost.mode,
  };
  (window as unknown as { __ui: unknown }).__ui = {
    getState: () => useUiStore.getState(),
  };
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => simulationHost.stop());
}
