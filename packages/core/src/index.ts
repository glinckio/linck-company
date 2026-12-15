// Public API of @empresa/core. apps/web must import only from here (ADR-0001).

export type { Command, CommandError, CommandType } from './application/commands/commands.ts';
export * from './application/queries/queries.ts';
export { seedCompany } from './application/seed.ts';
export type { Company } from './domain/company/company.ts';
export * from './domain/departments/department.ts';
export * from './domain/employees/employee.ts';
export * from './domain/employees/employee-status.ts';
export { INITIAL_LAYOUT } from './domain/world/initial-layout.ts';
export * from './domain/world/layout.ts';
export * from './domain/world/validate-layout.ts';
export * from './events/core-events.ts';
export type { DomainEvent } from './events/domain-event.ts';
export { EventBus, type Unsubscribe } from './events/event-bus.ts';
export { EventLog } from './events/event-log.ts';
export * from './shared/result.ts';
export type { DeepReadonly } from './shared/types.ts';
export { placeholderActivity } from './simulation/behaviors/placeholder-activity.ts';
export { FixedStepClock, type FixedStepClockOptions } from './simulation/clock/fixed-step-clock.ts';
export * from './simulation/clock/sim-time.ts';
export type { Behavior, EngineContext } from './simulation/engine/engine-context.ts';
export type { SimState } from './simulation/engine/sim-state.ts';
export {
  DEFAULT_START_DATE,
  type EngineOptions,
  type SimSnapshot,
  SimulationEngine,
  type SnapshotError,
} from './simulation/engine/simulation-engine.ts';
