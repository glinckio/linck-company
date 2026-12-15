import type { Vec2 } from '../world/layout.ts';
import type { EmployeeAppearance } from './appearance.ts';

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
  'PRODUCT_DESIGNER',
  'UX_DESIGNER',
  'UI_DESIGNER',
  'RECRUITER',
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
  reason: string;
}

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
}
