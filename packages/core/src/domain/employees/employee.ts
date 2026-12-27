import type { Vec2 } from '../world/layout.ts';
import type { EmployeeAppearance } from './appearance.ts';
import type { Routine, RoutineIntent } from './routine.ts';

export const ROLES = [
  'ENGINEERING_MANAGER',
  'SOFTWARE_ARCHITECT',
  'TECH_LEAD',
  'FRONTEND_DEVELOPER',
  'BACKEND_DEVELOPER',
  'FULLSTACK_DEVELOPER',
  'MOBILE_DEVELOPER',
  'DEVOPS_ENGINEER',
  'PRODUCT_MANAGER',
  'PRODUCT_OWNER',
  'BUSINESS_ANALYST',
  'QA_ENGINEER',
  'TEST_AUTOMATION_ENGINEER',
  'SECURITY_ENGINEER',
  'CODE_REVIEWER',
  'PRODUCT_DESIGNER',
  'UX_DESIGNER',
  'UI_DESIGNER',
  'RECRUITER',
  'EXECUTIVE_ASSISTANT',
  'ACCOUNTANT',
  'PROJECT_MANAGER',
  'DESIGN_REVIEWER',
  // Content house, 3rd floor (ADR-0025).
  'CONTENT_MANAGER',
  'TREND_RESEARCHER',
  'SCRIPT_WRITER',
  'CREATIVE_DIRECTOR',
  'MOTION_DESIGNER',
  'THUMBNAIL_DESIGNER',
  'CONTENT_REVIEWER',
  'PUBLISHER',
  'PERFORMANCE_ANALYST',
] as const;
export type Role = (typeof ROLES)[number];

export const SENIORITIES = ['INTERN', 'JUNIOR', 'MID', 'SENIOR', 'STAFF', 'PRINCIPAL'] as const;
export type Seniority = (typeof SENIORITIES)[number];

export const EMPLOYEE_STATUSES = [
  'AVAILABLE',
  'WORKING',
  'FOCUSED',
  'WALKING',
  'IN_MEETING',
  'IN_INTERVIEW',
  'ON_BREAK',
  'AT_LEISURE',
  'WAITING',
  'OFFLINE',
] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export interface EmployeeLocation {
  roomId: string | null;
  /** Room waypoint the employee leaves from / arrives at (their navigation anchor). */
  waypointId: string | null;
  /** Slot currently occupied (e.g. a chair seat). Null while walking. */
  slotId: string | null;
}

/** A point of a planned walk. `waypointId` is set when the point is a navigation node. */
export interface PathPoint {
  x: number;
  z: number;
  waypointId: string | null;
}

/**
 * An ongoing walk. Advanced one fixed step at a time by the movement behavior; the
 * renderer only interpolates between steps. JSON-serializable like the rest of the state.
 */
export interface Movement {
  path: PathPoint[];
  /** Index of the segment being walked (path[segment] → path[segment + 1]). */
  segment: number;
  /** Meters walked along the current segment. */
  progress: number;
  /** Steps to wait before walking (e.g. standing up from a chair). */
  delay: number;
  targetRoomId: string;
  /** Slot reserved at the destination (null = stand at `targetWaypointId`). */
  targetSlotId: string | null;
  targetWaypointId: string;
  /** Facing (yaw) to assume on arrival. */
  targetHeading: number;
  arrivalStatus: EmployeeStatus;
  /** True when the walk ends outside the building (through the entrance). */
  exits: boolean;
  reason: string;
}

/**
 * Engine behind an AI-agent employee. The avatar only shows the agent's state; the work
 * itself runs outside the simulation (ADR-0014). Agents are started per task, never idle.
 */
export const AGENT_ENGINES = ['CLAUDE_CODE'] as const;
export type AgentEngine = (typeof AGENT_ENGINES)[number];

/** What the real agent is doing right now, as reported by the runner (ADR-0014 stage 4). */
export interface AgentActivity {
  /** Short pt-BR line for the speech bubble, e.g. "Implementação · Página de contato". */
  summary: string;
  sinceMinute: number;
}

export interface AgentLink {
  engine: AgentEngine;
  /** Null when idle. While set, the agent stays at its desk working. */
  activity: AgentActivity | null;
}

/** Busy agents work at their desk no matter the hour (they don't take breaks). */
export function isBusyAgent(e: { agent: AgentLink | null }): boolean {
  return e.agent !== null && e.agent.activity !== null;
}

/** STAFF = works here. CANDIDATE = visitor coming for an interview (Phase 4). */
export const EMPLOYMENTS = ['STAFF', 'CANDIDATE'] as const;
export type Employment = (typeof EMPLOYMENTS)[number];

export interface Employee {
  id: string;
  name: string;
  role: Role;
  seniority: Seniority;
  departmentId: string;
  managerId: string | null;
  workstationId: string | null;
  status: EmployeeStatus;
  location: EmployeeLocation;
  /** Logical position of the feet on the floor (meters). Seated = in front of the seat. */
  position: Vec2;
  /** Yaw in radians; 0 faces +Z (same convention as layout objects). */
  heading: number;
  movement: Movement | null;
  appearance: EmployeeAppearance;
  hiredAtMinute: number;
  employment: Employment;
  skills: string[];
  /** Daily schedule (minutes of the day). Null for visitors. */
  routine: Routine | null;
  /** Last routine activity applied (edge-triggered: director orders last until it changes). */
  routineIntent: RoutineIntent;
  /** Task being worked on, if any. */
  currentTaskId: string | null;
  /** Meeting the employee is engaged in (called, attending). Has priority over routine. */
  meetingId: string | null;
  /** Leaving the company/building for good; removed once outside. */
  departing: boolean;
  /** Set when the employee is the face of a real AI agent (ADR-0014). */
  agent: AgentLink | null;
}

/** AI agents do real work only; the simulation never hands them or progresses tasks. */
export function isAgent(e: { agent: AgentLink | null }): boolean {
  return e.agent !== null;
}

/** Outside the building (before arriving, after leaving, lunch out). Not rendered. */
export function isOutside(e: { location: { roomId: string | null } }): boolean {
  return e.location.roomId === null;
}
