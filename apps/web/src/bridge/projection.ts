import {
  type CoreEvent,
  type DeepReadonly,
  type Department,
  type Employee,
  formatSimClock,
  type SimSpeed,
  type SimState,
} from '@empresa/core';

/**
 * UI-facing projection of the engine state. Plain, immutable, rebuilt only when the
 * engine revision changes (≤ a few times per second), never per frame.
 */
export interface SimView {
  revision: number;
  companyName: string;
  clockLabel: string;
  minute: number;
  speed: SimSpeed;
  paused: boolean;
  departments: readonly DeepReadonly<Department>[];
  employees: readonly DeepReadonly<Employee>[];
  recentEvents: readonly CoreEvent[];
}

export const EMPTY_VIEW: SimView = {
  revision: -1,
  companyName: '',
  clockLabel: '',
  minute: 0,
  speed: 1,
  paused: false,
  departments: [],
  employees: [],
  recentEvents: [],
};

export function projectState(
  state: DeepReadonly<SimState>,
  revision: number,
  recentEvents: readonly CoreEvent[],
  maxEvents = 40,
): SimView {
  return {
    revision,
    companyName: state.company?.name ?? '—',
    clockLabel: formatSimClock(state.startDate, state.clock.minute),
    minute: state.clock.minute,
    speed: state.clock.speed,
    paused: state.clock.paused,
    // Structural copies so React never sees engine-owned objects mutate under it.
    departments: Object.values(state.departments).map((d) => ({ ...d })),
    employees: Object.values(state.employees).map((e) => ({
      ...e,
      location: { ...e.location },
      position: { ...e.position },
      movement: e.movement ? { ...e.movement } : null,
    })),
    recentEvents: recentEvents.slice(-maxEvents).reverse(),
  };
}
