import type { EmployeeAppearance } from '../employees/appearance.ts';
import type { Role, Seniority } from '../employees/employee.ts';

export const POSITION_STATUSES = ['OPEN', 'FILLED', 'CLOSED'] as const;
export type PositionStatus = (typeof POSITION_STATUSES)[number];

export interface JobPosition {
  id: string;
  title: string;
  role: Role;
  departmentId: string;
  seniority: Seniority;
  skills: string[];
  status: PositionStatus;
  openedAtMinute: number;
  candidateIds: string[];
  hiredEmployeeId: string | null;
}

export const CANDIDATE_STATUSES = [
  'APPLIED',
  'INTERVIEW_SCHEDULED',
  'INTERVIEWED',
  'HIRED',
  'REJECTED',
] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

export interface Candidate {
  id: string;
  positionId: string;
  name: string;
  role: Role;
  seniority: Seniority;
  skills: string[];
  summary: string;
  /** Hidden fit 0–100; the interview reveals an estimate. */
  fit: number;
  appearance: EmployeeAppearance;
  status: CandidateStatus;
  interviewMeetingId: string | null;
  /** Visitor entity (Employee with employment CANDIDATE) while in the building / once hired. */
  employeeId: string | null;
  interviewerId: string | null;
  interviewScore: number | null;
  interviewNotes: string | null;
}

export const CANDIDATES_PER_POSITION = 3;
