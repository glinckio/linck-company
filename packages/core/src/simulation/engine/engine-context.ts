import type { CoreEventOf, CoreEventType } from '../../events/core-events.ts';
import type { RandomSource } from '../rng/rng.ts';
import type { LayoutIndex } from './layout-index.ts';
import type { SimState } from './sim-state.ts';

/**
 * What command handlers and behaviors receive. They mutate `state` directly (the engine
 * owns it) and report what happened through `emit`. Events are published only after the
 * whole command/tick finishes, so subscribers always observe a consistent state.
 *
 * Rule for handlers: validate everything first, mutate only after all checks pass.
 */
export interface EngineContext {
  readonly state: SimState;
  readonly layout: LayoutIndex;
  readonly random: RandomSource;
  emit<T extends CoreEventType>(
    type: T,
    entityId: string,
    payload: CoreEventOf<T>['payload'],
  ): void;
  nextId(prefix: string): string;
}

/** A deterministic rule executed once per simulation step. */
export interface Behavior {
  readonly name: string;
  tick(ctx: EngineContext): void;
}
