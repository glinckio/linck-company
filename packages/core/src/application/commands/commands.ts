import type { DepartmentKind } from '../../domain/departments/department.ts';
import type {
  AgendaKind,
  ExternalAgendaEntry,
  ExternalAgendaSource,
} from '../../domain/director/director.ts';
import type { EmployeeAppearance } from '../../domain/employees/appearance.ts';
import type {
  AgentLink,
  EmployeeStatus,
  Role,
  Seniority,
} from '../../domain/employees/employee.ts';
import type { MeetingKind } from '../../domain/meetings/meeting.ts';
import type {
  Discipline,
  ProjectKind,
  ProjectStatus,
  TaskPriority,
  TaskStatus,
} from '../../domain/work/work.ts';
import type { FloorId } from '../../domain/world/layout.ts';
import type { SimSpeed } from '../../simulation/clock/sim-time.ts';
import type { Destination } from '../../simulation/movement/movement.ts';

export type Command =
  | { type: 'CreateCompany'; name: string; directorName?: string }
  | {
      type: 'CreateDepartment';
      name: string;
      kind: DepartmentKind;
      color: string;
      roomId: string | null;
    }
  | {
      type: 'CreateEmployee';
      name: string;
      role: Role;
      seniority: Seniority;
      departmentId: string;
      managerId: string | null;
      workstationId: string | null;
      /** Omitted → deterministic random appearance. */
      appearance?: EmployeeAppearance;
      skills?: string[];
      /** Makes the employee the face of a real AI agent (ADR-0014). */
      agent?: Pick<AgentLink, 'engine'>;
    }
  | { type: 'ChangeEmployeeStatus'; employeeId: string; to: EmployeeStatus; reason: string }
  | {
      type: 'UpdateEmployeeAppearance';
      employeeId: string;
      appearance: Partial<EmployeeAppearance>;
    }
  | { type: 'MoveEmployee'; employeeId: string; destination: Destination; reason?: string }
  | { type: 'PauseSimulation' }
  | { type: 'ResumeSimulation' }
  | { type: 'SetSimulationSpeed'; speed: SimSpeed }
  // --- Phase 3: work
  | {
      type: 'CreateProject';
      name: string;
      client: string | null;
      kind: ProjectKind;
      /** Defaults to floor 1 (personal). */
      floorId?: FloorId;
      description?: string;
      deadlineMinute?: number | null;
      budget?: number | null;
      /** GitHub `owner/name` the agents work on. */
      repository?: string | null;
    }
  | { type: 'SetProjectRepository'; projectId: string; repository: string | null }
  /** In progress (ACTIVE), on hold (PAUSED) or finished (DONE). */
  | { type: 'SetProjectStatus'; projectId: string; status: ProjectStatus }
  /** Runner report (ADR-0014 stage 4): what an agent is doing; null = idle. */
  | { type: 'SetAgentActivity'; employeeId: string; summary: string | null }
  | {
      type: 'CreateTask';
      projectId: string;
      title: string;
      description?: string;
      discipline?: Discipline;
      priority: TaskPriority;
      assigneeId: string | null;
      dueMinute?: number | null;
      effortMinutes?: number;
      dependsOn?: string[];
      acceptanceCriteria?: string[];
      needsDirectorApproval?: boolean;
      /** Start in BACKLOG instead of TODO. */
      backlog?: boolean;
    }
  | { type: 'AssignTask'; taskId: string; assigneeId: string | null }
  | { type: 'ChangeTaskStatus'; taskId: string; to: TaskStatus; note?: string }
  | { type: 'ApproveTask'; taskId: string }
  | { type: 'RequestTaskChanges'; taskId: string; note: string }
  // --- Phase 3: meetings and the director's day
  | {
      type: 'ScheduleMeeting';
      title: string;
      kind: MeetingKind;
      roomId: string;
      startMinute: number;
      durationMinutes: number;
      participantIds: string[];
      withDirector: boolean;
      projectId?: string | null;
    }
  | { type: 'CancelMeeting'; meetingId: string }
  | {
      type: 'CreateRecurringMeeting';
      title: string;
      kind: MeetingKind;
      roomId: string;
      minuteOfDay: number;
      durationMinutes: number;
      participantIds: string[];
      weekdays: number[];
      withDirector?: boolean;
    }
  /** Stops future instances; meetings already booked stay (cancel them separately). */
  | { type: 'DeleteRecurringMeeting'; recurringMeetingId: string }
  | {
      type: 'AddAgendaItem';
      title: string;
      kind: AgendaKind;
      startMinute: number;
      durationMinutes: number;
      roomId?: string | null;
      location?: string | null;
      /** Non-empty → also books a meeting with these employees in `roomId`. */
      participantIds?: string[];
      notes?: string;
      link?: string | null;
    }
  | { type: 'CancelAgendaItem'; agendaItemId: string }
  /**
   * Mirrors an external calendar for [fromMinute, toMinute): upserts by external id and
   * removes items of that source in that range that are no longer there.
   */
  | {
      type: 'SyncExternalAgenda';
      source: ExternalAgendaSource;
      fromMinute: number;
      toMinute: number;
      items: ExternalAgendaEntry[];
    }
  /** Forgets every item of a source (calendar disconnected). */
  | { type: 'RemoveAgendaSource'; source: ExternalAgendaSource }
  | { type: 'AddDirectorTask'; title: string; priority: TaskPriority; dueMinute: number | null }
  | { type: 'CompleteDirectorTask'; directorTaskId: string }
  | { type: 'CancelDirectorTask'; directorTaskId: string }
  // --- Phase 4: hiring and team management
  | {
      type: 'OpenJobPosition';
      title?: string;
      role: Role;
      departmentId: string;
      seniority: Seniority;
      skills: string[];
      /** HR employee who runs the whole process alone (interviews and hiring). */
      recruiterId?: string;
    }
  | { type: 'ScheduleInterview'; candidateId: string; interviewerId: string; startMinute: number }
  | {
      type: 'HireCandidate';
      candidateId: string;
      workstationId: string;
      managerId: string | null;
    }
  | { type: 'RejectCandidate'; candidateId: string }
  | { type: 'CloseJobPosition'; positionId: string }
  | {
      type: 'UpdateEmployeeAssignment';
      employeeId: string;
      departmentId?: string;
      managerId?: string | null;
      workstationId?: string | null;
    }
  | { type: 'DismissEmployee'; employeeId: string };

export type CommandType = Command['type'];

export type CommandError =
  | { readonly code: 'COMPANY_ALREADY_EXISTS' }
  | { readonly code: 'COMPANY_REQUIRED' }
  | { readonly code: 'INVALID_NAME'; readonly field: string }
  | { readonly code: 'INVALID_COLOR'; readonly color: string }
  | { readonly code: 'UNKNOWN_ROOM'; readonly roomId: string }
  | { readonly code: 'UNKNOWN_DEPARTMENT'; readonly departmentId: string }
  | { readonly code: 'UNKNOWN_EMPLOYEE'; readonly employeeId: string }
  | { readonly code: 'UNKNOWN_WORKSTATION'; readonly workstationId: string }
  | { readonly code: 'WORKSTATION_TAKEN'; readonly workstationId: string; readonly by: string }
  | { readonly code: 'WORKSTATION_RESERVED'; readonly workstationId: string }
  | {
      readonly code: 'INVALID_STATUS_TRANSITION';
      readonly from: EmployeeStatus;
      readonly to: EmployeeStatus;
    }
  | { readonly code: 'INVALID_SPEED'; readonly speed: number }
  | { readonly code: 'INVALID_APPEARANCE' }
  | { readonly code: 'UNKNOWN_SLOT'; readonly slotId: string }
  | { readonly code: 'UNKNOWN_WAYPOINT'; readonly waypointId: string }
  | { readonly code: 'SLOT_UNAVAILABLE'; readonly slotId: string }
  | { readonly code: 'NO_FREE_SLOT'; readonly roomId: string }
  | { readonly code: 'NO_WORKSTATION'; readonly employeeId: string }
  | { readonly code: 'NO_ROUTE'; readonly employeeId: string }
  | { readonly code: 'NO_CHANGE' }
  | { readonly code: 'INVALID_FIELD'; readonly field: string }
  | { readonly code: 'UNKNOWN_PROJECT'; readonly projectId: string }
  | { readonly code: 'UNKNOWN_TASK'; readonly taskId: string }
  | {
      readonly code: 'INVALID_TASK_TRANSITION';
      readonly from: TaskStatus;
      readonly to: TaskStatus;
    }
  | { readonly code: 'DEPENDENCY_CYCLE'; readonly taskId: string }
  | { readonly code: 'NOT_STAFF'; readonly employeeId: string }
  /** Work and people of different floors never mix. */
  | { readonly code: 'FLOOR_MISMATCH'; readonly entityId: string }
  | { readonly code: 'UNKNOWN_MEETING'; readonly meetingId: string }
  | { readonly code: 'ROOM_NOT_BOOKABLE'; readonly roomId: string }
  | { readonly code: 'IN_THE_PAST'; readonly startMinute: number }
  | { readonly code: 'ROOM_CAPACITY'; readonly roomId: string; readonly capacity: number }
  | { readonly code: 'ROOM_CONFLICT'; readonly roomId: string; readonly meetingId: string }
  | {
      readonly code: 'PARTICIPANT_CONFLICT';
      readonly employeeId: string;
      readonly meetingId: string;
    }
  | { readonly code: 'DIRECTOR_CONFLICT'; readonly title: string }
  | { readonly code: 'MEETING_NOT_CANCELLABLE'; readonly meetingId: string }
  | { readonly code: 'UNKNOWN_AGENDA_ITEM'; readonly agendaItemId: string }
  | { readonly code: 'UNKNOWN_DIRECTOR_TASK'; readonly directorTaskId: string }
  | { readonly code: 'UNKNOWN_POSITION'; readonly positionId: string }
  | { readonly code: 'POSITION_NOT_OPEN'; readonly positionId: string }
  | { readonly code: 'UNKNOWN_CANDIDATE'; readonly candidateId: string }
  | {
      readonly code: 'INVALID_CANDIDATE_STATE';
      readonly candidateId: string;
      readonly status: string;
    };
