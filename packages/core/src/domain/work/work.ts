import type { DepartmentKind } from '../departments/department.ts';
import type { Role } from '../employees/employee.ts';
import type { FloorId } from '../world/layout.ts';

/** A freelance job for an external client, or an internal initiative. */
export const PROJECT_KINDS = ['FREELANCE', 'INTERNAL'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

export const PROJECT_STATUSES = ['ACTIVE', 'PAUSED', 'DONE'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface Project {
  id: string;
  name: string;
  /** Client of a freelance project (null for internal ones). */
  client: string | null;
  kind: ProjectKind;
  /**
   * Floor that owns the project. Work is never handed across floors: floor 1 holds the
   * director's freelance and personal projects, floor 2 the company he works for.
   */
  floorId: FloorId;
  status: ProjectStatus;
  description: string;
  createdAtMinute: number;
  deadlineMinute: number | null;
  /** Budget in BRL, informative only. */
  budget: number | null;
  /** GitHub repository the agents work on (`owner/name`), if any. */
  repository: string | null;
}

const REPOSITORY = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
/** `owner/name` as GitHub accepts it (no URL, no `.git`). */
export function isValidRepository(value: string): boolean {
  return REPOSITORY.test(value) && !value.endsWith('.git') && !value.split('/')[1]?.startsWith('.');
}

export const TASK_STATUSES = [
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'BLOCKED',
  'IN_REVIEW',
  'DONE',
  'CANCELLED',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** Which kind of professional a task needs. */
export const DISCIPLINES = ['ENGINEERING', 'QUALITY', 'DESIGN', 'PRODUCT'] as const;
export type Discipline = (typeof DISCIPLINES)[number];

export interface TaskHistoryEntry {
  minute: number;
  from: TaskStatus | null;
  to: TaskStatus;
  note: string;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description: string;
  discipline: Discipline;
  assigneeId: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  /** Ids of tasks that must be DONE before this one can start. */
  dependsOn: string[];
  createdAtMinute: number;
  dueMinute: number | null;
  acceptanceCriteria: string[];
  /** Simulated work needed, in minutes at the desk. */
  effortMinutes: number;
  progressMinutes: number;
  /** Freelance deliverables wait for the director instead of the manager. */
  needsDirectorApproval: boolean;
  reviewStartedAt: number | null;
  history: TaskHistoryEntry[];
}

export const TASK_TRANSITIONS: { readonly [S in TaskStatus]: readonly TaskStatus[] } = {
  BACKLOG: ['TODO', 'CANCELLED'],
  TODO: ['IN_PROGRESS', 'BLOCKED', 'BACKLOG', 'CANCELLED'],
  IN_PROGRESS: ['IN_REVIEW', 'BLOCKED', 'TODO', 'CANCELLED'],
  BLOCKED: ['TODO', 'CANCELLED'],
  IN_REVIEW: ['DONE', 'IN_PROGRESS', 'CANCELLED'],
  DONE: [],
  CANCELLED: [],
};

export function canTransitionTask(from: TaskStatus, to: TaskStatus): boolean {
  return TASK_TRANSITIONS[from].includes(to);
}

export const OPEN_TASK_STATUSES: readonly TaskStatus[] = [
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'BLOCKED',
  'IN_REVIEW',
];

export function isOpenTask(t: { status: TaskStatus }): boolean {
  return OPEN_TASK_STATUSES.includes(t.status);
}

export const PRIORITY_WEIGHT: { readonly [P in TaskPriority]: number } = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

const ROLE_DISCIPLINE: { readonly [R in Role]: Discipline | null } = {
  ENGINEERING_MANAGER: null,
  SOFTWARE_ARCHITECT: 'ENGINEERING',
  TECH_LEAD: 'ENGINEERING',
  FRONTEND_DEVELOPER: 'ENGINEERING',
  BACKEND_DEVELOPER: 'ENGINEERING',
  FULLSTACK_DEVELOPER: 'ENGINEERING',
  MOBILE_DEVELOPER: 'ENGINEERING',
  DEVOPS_ENGINEER: 'ENGINEERING',
  SECURITY_ENGINEER: 'ENGINEERING',
  CODE_REVIEWER: 'ENGINEERING',
  QA_ENGINEER: 'QUALITY',
  TEST_AUTOMATION_ENGINEER: 'QUALITY',
  PRODUCT_MANAGER: 'PRODUCT',
  PRODUCT_OWNER: 'PRODUCT',
  BUSINESS_ANALYST: 'PRODUCT',
  PRODUCT_DESIGNER: 'DESIGN',
  UX_DESIGNER: 'DESIGN',
  UI_DESIGNER: 'DESIGN',
  RECRUITER: null,
  EXECUTIVE_ASSISTANT: null,
  ACCOUNTANT: null,
  // The director's single contact for projects (ADR-0021): talks, never takes tasks.
  PROJECT_MANAGER: null,
  DESIGN_REVIEWER: 'DESIGN',
  // The content house works on videos, never on project tasks (ADR-0025).
  CONTENT_MANAGER: null,
  TREND_RESEARCHER: null,
  SCRIPT_WRITER: null,
  CREATIVE_DIRECTOR: null,
  MOTION_DESIGNER: null,
  THUMBNAIL_DESIGNER: null,
  CONTENT_REVIEWER: null,
  PUBLISHER: null,
  PERFORMANCE_ANALYST: null,
};

/** Discipline a role works on (null = does not take project tasks automatically). */
export function disciplineOf(role: Role): Discipline | null {
  return ROLE_DISCIPLINE[role];
}

export const DEPARTMENT_DISCIPLINE: { readonly [K in DepartmentKind]: Discipline | null } = {
  BOARD: null,
  PRODUCT: 'PRODUCT',
  ENGINEERING: 'ENGINEERING',
  QUALITY: 'QUALITY',
  DESIGN: 'DESIGN',
  PEOPLE: null,
  FINANCE: null,
  CONTENT: null,
};
