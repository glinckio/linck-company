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
  /**
   * HR employee who runs the process on their own: schedules the interviews, picks the best
   * candidate and hires them (null = the director decides by hand).
   */
  recruiterId: string | null;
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
/** Recruiter-run processes: minimum interview score to hire, rounds of candidates. */
export const HIRE_MIN_SCORE = 50;
export const MAX_CANDIDATE_ROUNDS = 2;
/** Minutes the recruiter takes to decide after the last interview. */
export const HIRING_DECISION_MINUTES = 30;
