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
  /** Nearest navigation node; used by movement in Phase 2. */
  waypointId: string | null;
  /** Slot currently occupied (e.g. a chair seat), if any. */
  slotId: string | null;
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
  hiredAtMinute: number;
}
