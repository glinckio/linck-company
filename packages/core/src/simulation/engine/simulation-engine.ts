import type { Command, CommandError } from '../../application/commands/commands.ts';
import { handleCommand } from '../../application/commands/handle-command.ts';
import type { WorldLayout } from '../../domain/world/layout.ts';
import {
  type CoreEvent,
  type CoreEventOf,
  type CoreEventType,
  EVENT_SCHEMA_VERSIONS,
} from '../../events/core-events.ts';
import { EventBus, type Unsubscribe } from '../../events/event-bus.ts';
import { EventLog } from '../../events/event-log.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { nextId } from '../../shared/sequences.ts';
import type { DeepReadonly } from '../../shared/types.ts';
import {
  assistantBehavior,
  presenceBehavior,
  routineBehavior,
  workBehavior,
} from '../behaviors/company-behaviors.ts';
import { meetingBehavior, recurringMeetingsBehavior } from '../behaviors/meeting-behavior.ts';
import { movementBehavior } from '../behaviors/movement-behavior.ts';
import { recruitingBehavior } from '../behaviors/recruiting-behavior.ts';
import { FixedStepClock, type FixedStepClockOptions } from '../clock/fixed-step-clock.ts';
import { MINUTES_PER_HOUR, simCalendar, simMinuteToIso } from '../clock/sim-time.ts';
import { createRandomSource, seedFromString } from '../rng/rng.ts';
import { recordActivity } from './activity.ts';
import type { Behavior, EngineContext } from './engine-context.ts';
import { indexLayout, type LayoutIndex } from './layout-index.ts';
import { migrateState } from './migrations.ts';
import { SIM_STATE_SCHEMA_VERSION, type SimState } from './sim-state.ts';

export const DEFAULT_START_DATE = '2027-01-04T08:00:00.000Z'; // a Monday, 08:00

export interface EngineOptions {
  layout: WorldLayout;
  seed: string | number;
  startDate?: string;
  clock?: Partial<FixedStepClockOptions>;
  /** Wall clock used only for `recordedAt`. Inject a fixed one in tests. */
  wallClock?: () => number;
  behaviors?: readonly Behavior[];
  eventLogCapacity?: number;
  onHandlerError?: (error: unknown, event: CoreEvent) => void;
}

export interface SimSnapshot {
  readonly kind: 'empresa-virtual/sim-snapshot';
  readonly state: SimState;
}

/** Default pipeline, in execution order (movement first so others see arrivals). */
export function defaultBehaviors(): Behavior[] {
  return [
    movementBehavior(),
    presenceBehavior(),
    recurringMeetingsBehavior(),
    meetingBehavior(),
    routineBehavior(),
    workBehavior(),
    assistantBehavior(),
    recruitingBehavior(),
  ];
}

export type SnapshotError =
  | { readonly code: 'BAD_SNAPSHOT' }
  | { readonly code: 'SCHEMA_MISMATCH'; readonly expected: number; readonly actual: number }
  | { readonly code: 'LAYOUT_MISMATCH'; readonly expected: string; readonly actual: string };

/**
 * Owns the business state. Rendering-agnostic: no DOM, React or three.js.
 * Drive it with `advance(realDeltaMs)` from any loop (rAF, setInterval, server timer) or
 * with `step(n)` for deterministic tests.
 */
export class SimulationEngine {
  private readonly state: SimState;
  private readonly layoutIndex: LayoutIndex;
  private readonly bus: EventBus<CoreEvent>;
  private readonly log: EventLog<CoreEvent>;
  private readonly clock: FixedStepClock;
  private readonly behaviors: readonly Behavior[];
  private readonly wallClock: () => number;
  private revisionCounter = 0;

  constructor(options: EngineOptions, restoredState?: SimState) {
    this.layoutIndex = indexLayout(options.layout);
    this.bus = new EventBus<CoreEvent>(options.onHandlerError);
    this.log = new EventLog<CoreEvent>(options.eventLogCapacity ?? 200);
    this.clock = new FixedStepClock(options.clock);
    this.behaviors = options.behaviors ?? defaultBehaviors();
    this.wallClock = options.wallClock ?? Date.now;
    this.state = restoredState ?? {
      schemaVersion: SIM_STATE_SCHEMA_VERSION,
      layoutId: options.layout.id,
      startDate: options.startDate ?? DEFAULT_START_DATE,
      clock: { minute: 0, speed: 1, paused: false },
      rngState: typeof options.seed === 'number' ? options.seed | 0 : seedFromString(options.seed),
      sequences: {},
      eventSequence: 0,
      company: null,
      departments: {},
      employees: {},
      occupancy: {},
      projects: {},
      tasks: {},
      meetings: {},
      recurringMeetings: {},
      recurringDay: -1,
      agenda: {},
      directorTasks: {},
      briefingDay: -1,
      positions: {},
      candidates: {},
      activity: {},
    };
  }

  static fromSnapshot(
    snapshot: SimSnapshot,
    options: Omit<EngineOptions, 'seed' | 'startDate'>,
  ): Result<SimulationEngine, SnapshotError> {
    if (snapshot?.kind !== 'empresa-virtual/sim-snapshot' || typeof snapshot.state !== 'object') {
      return err({ code: 'BAD_SNAPSHOT' });
    }
    if (snapshot.state.schemaVersion > SIM_STATE_SCHEMA_VERSION) {
      return err({
        code: 'SCHEMA_MISMATCH',
        expected: SIM_STATE_SCHEMA_VERSION,
        actual: snapshot.state.schemaVersion,
      });
    }
    const migrated = migrateState(snapshot.state);
    if (!migrated.ok) return migrated;
    const state = migrated.value;
    if (state.layoutId !== options.layout.id) {
      return err({ code: 'LAYOUT_MISMATCH', expected: options.layout.id, actual: state.layoutId });
    }
    return ok(new SimulationEngine({ ...options, seed: 0 }, state));
  }

  /** Read-only view of the live state. Do not hold on to nested objects across ticks. */
  getState(): DeepReadonly<SimState> {
    return this.state;
  }

  get layout(): WorldLayout {
    return this.layoutIndex.layout;
  }

  /** Increments whenever state changes. Cheap change detection for UI projections. */
  get revision(): number {
    return this.revisionCounter;
  }

  /** Fraction (0..1) of progress towards the next step, for render interpolation. */
  get stepAlpha(): number {
    return this.clock.alpha;
  }

  recentEvents(): readonly CoreEvent[] {
    return this.log.toArray();
  }

  subscribe<T extends CoreEventType>(
    type: T,
    handler: (event: CoreEventOf<T>) => void,
  ): Unsubscribe {
    return this.bus.subscribe(type, handler);
  }

  subscribeAll(handler: (event: CoreEvent) => void): Unsubscribe {
    return this.bus.subscribeAll(handler);
  }

  dispatch(
    command: Command,
    meta: { correlationId?: string } = {},
  ): Result<readonly CoreEvent[], CommandError> {
    const correlationId = meta.correlationId ?? nextId(this.state.sequences, 'cmd');
    const { ctx, pending } = this.createContext(correlationId);
    const result = handleCommand(ctx, command);
    if (!result.ok) return result;
    this.commit(pending);
    return ok(pending);
  }

  /**
   * Feed real elapsed time. Runs as many fixed steps as the clock allows (0 when paused).
   * Returns the number of steps executed.
   */
  advance(realDeltaMs: number): number {
    const steps = this.clock.advance(realDeltaMs, this.state.clock.speed, this.state.clock.paused);
    if (steps > 0) this.step(steps);
    return steps;
  }

  /** Runs `count` steps immediately, regardless of pause (manual "advance time"). */
  step(count = 1): void {
    for (let i = 0; i < count; i++) this.runStep();
  }

  snapshot(): SimSnapshot {
    return { kind: 'empresa-virtual/sim-snapshot', state: clone(this.state) };
  }

  private runStep(): void {
    this.state.clock.minute += 1;
    const minute = this.state.clock.minute;
    const { ctx, pending } = this.createContext(`tick_${minute}`);
    if (minute % MINUTES_PER_HOUR === 0) {
      const cal = simCalendar(this.state.startDate, minute);
      ctx.emit('SimulationHourChanged', 'clock', { day: cal.day, hour: cal.hour });
    }
    for (const behavior of this.behaviors) behavior.tick(ctx);
    this.commit(pending);
  }

  private commit(events: readonly CoreEvent[]): void {
    this.revisionCounter += 1;
    for (const event of events) {
      this.log.append(event);
      this.bus.publish(event);
    }
  }

  private createContext(correlationId: string): { ctx: EngineContext; pending: CoreEvent[] } {
    const state = this.state;
    const pending: CoreEvent[] = [];
    const ctx: EngineContext = {
      state,
      layout: this.layoutIndex,
      random: createRandomSource(state),
      nextId: (prefix) => nextId(state.sequences, prefix),
      emit: (type, entityId, payload) => {
        state.eventSequence += 1;
        const sequence = state.eventSequence;
        const event = {
          id: `evt_${sequence}`,
          type,
          sequence,
          occurredAt: simMinuteToIso(state.startDate, state.clock.minute),
          simMinute: state.clock.minute,
          recordedAt: new Date(this.wallClock()).toISOString(),
          entityId,
          correlationId,
          schemaVersion: EVENT_SCHEMA_VERSIONS[type],
          payload,
        } as CoreEvent;
        pending.push(event);
        recordActivity(state, event);
      },
    };
    return { ctx, pending };
  }
}

/** JSON round-trip: also proves the state is serializable. */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
