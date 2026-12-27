// Public API of @empresa/core. apps/web must import only from here (ADR-0001).

export type { Command, CommandError, CommandType } from './application/commands/commands.ts';
export * from './application/queries/queries.ts';
export {
  ACCOUNTANT_NAME,
  AGENT_TEAMS,
  type AgentSeat,
  CONTENT_TEAM,
  ensureAccountant,
  ensureAgentTeams,
  ensureContentTeam,
  ensureRecruiter,
  RECRUITER_NAME,
  RETIRED_AGENTS,
  reshapeAgentTeams,
  type SeedOptions,
  seedCompany,
  seedDemoCompany,
} from './application/seed.ts';
export { INTERVIEW_MINUTES, INTERVIEW_ROOM_ID } from './application/services/hiring.service.ts';
export type { Company } from './domain/company/company.ts';
export * from './domain/departments/department.ts';
export * from './domain/director/director.ts';
export * from './domain/employees/appearance.ts';
export * from './domain/employees/employee.ts';
export * from './domain/employees/employee-status.ts';
export * from './domain/employees/routine.ts';
export * from './domain/hiring/hiring.ts';
export * from './domain/meetings/meeting.ts';
export * from './domain/work/work.ts';
export { INITIAL_LAYOUT } from './domain/world/initial-layout.ts';
export * from './domain/world/layout.ts';
export * from './domain/world/validate-layout.ts';
export * from './events/core-events.ts';
export type { DomainEvent } from './events/domain-event.ts';
export { EventBus, type Unsubscribe } from './events/event-bus.ts';
export { EventLog } from './events/event-log.ts';
export * from './shared/result.ts';
export type { DeepReadonly } from './shared/types.ts';
export {
  assistantBehavior,
  presenceBehavior,
  routineBehavior,
  workBehavior,
} from './simulation/behaviors/company-behaviors.ts';
export {
  meetingBehavior,
  recurringMeetingsBehavior,
} from './simulation/behaviors/meeting-behavior.ts';
export { movementBehavior } from './simulation/behaviors/movement-behavior.ts';
export { FixedStepClock, type FixedStepClockOptions } from './simulation/clock/fixed-step-clock.ts';
export * from './simulation/clock/sim-time.ts';
export type { Behavior, EngineContext } from './simulation/engine/engine-context.ts';
export { type MigrationError, migrateState } from './simulation/engine/migrations.ts';
export {
  ACTIVITY_HISTORY_LIMIT,
  type ActivityEntry,
  SIM_STATE_SCHEMA_VERSION,
  type SimState,
} from './simulation/engine/sim-state.ts';
export {
  DEFAULT_START_DATE,
  defaultBehaviors,
  type EngineOptions,
  type SimSnapshot,
  SimulationEngine,
  type SnapshotError,
} from './simulation/engine/simulation-engine.ts';
export {
  type Destination,
  type MovementOptions,
  STAND_UP_STEPS,
} from './simulation/movement/movement.ts';
export {
  CHAIR_SIDE_OFFSET,
  computeSlotPlacements,
  findWaypointRoute,
  forwardOf,
  SIT_FORWARD_OFFSET,
  type SlotPlacement,
  WALK_SPEED_M_PER_MIN,
  walkBudgetPerStep,
} from './simulation/movement/navigation.ts';
