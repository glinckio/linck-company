import type { DepartmentKind } from '../domain/departments/department.ts';
import type { AgendaKind, ExternalAgendaSource } from '../domain/director/director.ts';
import type { EmployeeAppearance } from '../domain/employees/appearance.ts';
import type { EmployeeStatus, Role, Seniority } from '../domain/employees/employee.ts';
import type { MeetingKind } from '../domain/meetings/meeting.ts';
import type { ProjectKind, ProjectStatus, TaskPriority, TaskStatus } from '../domain/work/work.ts';
import type { SimSpeed } from '../simulation/clock/sim-time.ts';
import type { DomainEvent } from './domain-event.ts';

export type CompanyCreated = DomainEvent<'CompanyCreated', { name: string }>;

export type DepartmentCreated = DomainEvent<
  'DepartmentCreated',
  { name: string; kind: DepartmentKind; color: string; roomId: string | null }
>;

export type EmployeeCreated = DomainEvent<
  'EmployeeCreated',
  {
    name: string;
    role: Role;
    seniority: Seniority;
    departmentId: string;
    managerId: string | null;
    workstationId: string | null;
  }
>;

export type EmployeeStatusChanged = DomainEvent<
  'EmployeeStatusChanged',
  { from: EmployeeStatus; to: EmployeeStatus; reason: string }
>;

export type EmployeeMovementStarted = DomainEvent<
  'EmployeeMovementStarted',
  {
    fromRoomId: string | null;
    /** Null when leaving the building. */
    toRoomId: string | null;
    targetSlotId: string | null;
    /** Path length in meters. */
    distance: number;
    reason: string;
  }
>;

export type EmployeeArrived = DomainEvent<
  'EmployeeArrived',
  { roomId: string | null; slotId: string | null }
>;

export type EmployeeAppearanceChanged = DomainEvent<
  'EmployeeAppearanceChanged',
  { appearance: EmployeeAppearance }
>;

export type SimulationPaused = DomainEvent<'SimulationPaused', Record<string, never>>;
export type SimulationResumed = DomainEvent<'SimulationResumed', Record<string, never>>;
export type SimulationSpeedChanged = DomainEvent<
  'SimulationSpeedChanged',
  { from: SimSpeed; to: SimSpeed }
>;
/** Sampled clock event (once per virtual hour) to avoid flooding consumers every tick. */
export type SimulationHourChanged = DomainEvent<
  'SimulationHourChanged',
  { day: number; hour: number }
>;

// --- Phase 3: work, meetings, director agenda -------------------------------------------

export type ProjectCreated = DomainEvent<
  'ProjectCreated',
  { name: string; client: string | null; kind: ProjectKind }
>;
export type ProjectRepositoryChanged = DomainEvent<
  'ProjectRepositoryChanged',
  { from: string | null; to: string | null }
>;
export type ProjectStatusChanged = DomainEvent<
  'ProjectStatusChanged',
  { name: string; from: ProjectStatus; to: ProjectStatus }
>;
export type TaskCreated = DomainEvent<
  'TaskCreated',
  { title: string; projectId: string; priority: TaskPriority; assigneeId: string | null }
>;
export type TaskAssigned = DomainEvent<
  'TaskAssigned',
  { title: string; assigneeId: string | null; previousAssigneeId: string | null; reason: string }
>;
export type TaskStatusChanged = DomainEvent<
  'TaskStatusChanged',
  {
    title: string;
    from: TaskStatus;
    to: TaskStatus;
    assigneeId: string | null;
    note: string;
  }
>;
export type MeetingScheduled = DomainEvent<
  'MeetingScheduled',
  {
    title: string;
    kind: MeetingKind;
    roomId: string;
    startMinute: number;
    durationMinutes: number;
    participantIds: string[];
    withDirector: boolean;
  }
>;
export type MeetingCancelled = DomainEvent<
  'MeetingCancelled',
  { title: string; participantIds: string[] }
>;
export type MeetingCallStarted = DomainEvent<
  'MeetingCallStarted',
  { title: string; callerId: string; toRoomId: string }
>;
export type MeetingGathering = DomainEvent<
  'MeetingGathering',
  { title: string; roomId: string; participantIds: string[]; absentIds: string[] }
>;
export type MeetingStarted = DomainEvent<
  'MeetingStarted',
  { title: string; roomId: string; participantIds: string[]; attendeeIds: string[] }
>;
export type MeetingEnded = DomainEvent<
  'MeetingEnded',
  { title: string; roomId: string; participantIds: string[] }
>;
export type AgendaItemAdded = DomainEvent<
  'AgendaItemAdded',
  { title: string; kind: AgendaKind; startMinute: number; meetingId: string | null }
>;
export type AgendaItemCancelled = DomainEvent<'AgendaItemCancelled', { title: string }>;
export type ExternalAgendaSynced = DomainEvent<
  'ExternalAgendaSynced',
  { source: ExternalAgendaSource; added: number; updated: number; removed: number }
>;
export type AgendaSourceRemoved = DomainEvent<
  'AgendaSourceRemoved',
  { source: ExternalAgendaSource; removed: number }
>;
export type DirectorTaskAdded = DomainEvent<
  'DirectorTaskAdded',
  { title: string; priority: TaskPriority; dueMinute: number | null }
>;
export type DirectorTaskCompleted = DomainEvent<'DirectorTaskCompleted', { title: string }>;
export type DirectorTaskCancelled = DomainEvent<'DirectorTaskCancelled', { title: string }>;
export type DirectorReminder = DomainEvent<
  'DirectorReminder',
  { title: string; startMinute: number; assistantId: string | null }
>;
export type DailyBriefingPrepared = DomainEvent<
  'DailyBriefingPrepared',
  {
    day: number;
    agendaItems: number;
    meetings: number;
    directorTasksOpen: number;
    approvalsPending: number;
    overdueTasks: number;
  }
>;

// --- Phase 4: hiring and team management ------------------------------------------------

export type JobPositionOpened = DomainEvent<
  'JobPositionOpened',
  { title: string; role: Role; departmentId: string; seniority: Seniority }
>;
export type CandidateApplied = DomainEvent<
  'CandidateApplied',
  { name: string; positionId: string; seniority: Seniority }
>;
export type InterviewScheduled = DomainEvent<
  'InterviewScheduled',
  { candidateName: string; interviewerId: string; meetingId: string; startMinute: number }
>;
export type InterviewCompleted = DomainEvent<
  'InterviewCompleted',
  { candidateName: string; interviewerId: string; score: number; employeeId: string | null }
>;
export type CandidateHired = DomainEvent<
  'CandidateHired',
  { name: string; employeeId: string; positionId: string; workstationId: string }
>;
export type CandidateRejected = DomainEvent<
  'CandidateRejected',
  { name: string; positionId: string }
>;
export type JobPositionClosed = DomainEvent<
  'JobPositionClosed',
  { title: string; reason: 'FILLED' | 'CLOSED' }
>;
export type EmployeeAssignmentChanged = DomainEvent<
  'EmployeeAssignmentChanged',
  { departmentId: string; managerId: string | null; workstationId: string | null }
>;
export type EmployeeDismissed = DomainEvent<'EmployeeDismissed', { name: string }>;
/** A real agent started or finished working (ADR-0014 stage 4). Summary changes are silent. */
export type AgentActivityChanged = DomainEvent<
  'AgentActivityChanged',
  { name: string; busy: boolean; summary: string | null }
>;
/** A visitor or dismissed employee left the building and is no longer in the state. */
export type EmployeeRemoved = DomainEvent<'EmployeeRemoved', { name: string }>;

export type CoreEvent =
  | CompanyCreated
  | DepartmentCreated
  | EmployeeCreated
  | EmployeeStatusChanged
  | EmployeeMovementStarted
  | EmployeeArrived
  | EmployeeAppearanceChanged
  | SimulationPaused
  | SimulationResumed
  | SimulationSpeedChanged
  | SimulationHourChanged
  | ProjectCreated
  | ProjectRepositoryChanged
  | ProjectStatusChanged
  | TaskCreated
  | TaskAssigned
  | TaskStatusChanged
  | MeetingScheduled
  | MeetingCancelled
  | MeetingCallStarted
  | MeetingGathering
  | MeetingStarted
  | MeetingEnded
  | AgendaItemAdded
  | AgendaItemCancelled
  | ExternalAgendaSynced
  | AgendaSourceRemoved
  | DirectorTaskAdded
  | DirectorTaskCompleted
  | DirectorTaskCancelled
  | DirectorReminder
  | DailyBriefingPrepared
  | JobPositionOpened
  | CandidateApplied
  | InterviewScheduled
  | InterviewCompleted
  | CandidateHired
  | CandidateRejected
  | JobPositionClosed
  | EmployeeAssignmentChanged
  | EmployeeDismissed
  | EmployeeRemoved
  | AgentActivityChanged;

export type CoreEventType = CoreEvent['type'];
export type CoreEventOf<T extends CoreEventType> = Extract<CoreEvent, { type: T }>;

/** Current schema version per event type. Bump when a payload shape changes. */
export const EVENT_SCHEMA_VERSIONS: { readonly [K in CoreEventType]: number } = {
  CompanyCreated: 1,
  DepartmentCreated: 1,
  EmployeeCreated: 1,
  EmployeeStatusChanged: 1,
  EmployeeMovementStarted: 2,
  EmployeeArrived: 2,
  EmployeeAppearanceChanged: 1,
  SimulationPaused: 1,
  SimulationResumed: 1,
  SimulationSpeedChanged: 1,
  SimulationHourChanged: 1,
  ProjectCreated: 1,
  ProjectRepositoryChanged: 1,
  ProjectStatusChanged: 1,
  TaskCreated: 1,
  TaskAssigned: 1,
  TaskStatusChanged: 1,
  MeetingScheduled: 1,
  MeetingCancelled: 1,
  MeetingCallStarted: 1,
  MeetingGathering: 1,
  MeetingStarted: 1,
  MeetingEnded: 1,
  AgendaItemAdded: 1,
  AgendaItemCancelled: 1,
  ExternalAgendaSynced: 1,
  AgendaSourceRemoved: 1,
  DirectorTaskAdded: 1,
  DirectorTaskCompleted: 1,
  DirectorTaskCancelled: 1,
  DirectorReminder: 1,
  DailyBriefingPrepared: 1,
  JobPositionOpened: 1,
  CandidateApplied: 1,
  InterviewScheduled: 1,
  InterviewCompleted: 1,
  CandidateHired: 1,
  CandidateRejected: 1,
  JobPositionClosed: 1,
  EmployeeAssignmentChanged: 1,
  EmployeeDismissed: 1,
  EmployeeRemoved: 1,
  AgentActivityChanged: 1,
};
