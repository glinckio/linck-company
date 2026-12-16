import {
  addCandidates,
  closeJobPosition,
  hireCandidate,
  INTERVIEW_MINUTES,
  rejectQuietly,
  scheduleInterview,
} from '../../application/services/hiring.service.ts';
import { freeWorkstations } from '../../application/services/team.service.ts';
import { floorOfEmployee } from '../../application/services/work.service.ts';
import type { Employee } from '../../domain/employees/employee.ts';
import {
  CANDIDATES_PER_POSITION,
  type Candidate,
  HIRE_MIN_SCORE,
  HIRING_DECISION_MINUTES,
  type JobPosition,
  MAX_CANDIDATE_ROUNDS,
} from '../../domain/hiring/hiring.ts';
import { minuteOfDayAt } from '../clock/sim-time.ts';
import type { Behavior, EngineContext } from '../engine/engine-context.ts';

/** Lead time between scheduling an interview and its start. */
const INTERVIEW_LEAD_MINUTES = 15;

/**
 * Recruiter-run hiring (positions with `recruiterId`): the HR employee interviews the
 * candidates one at a time in the interview room during working hours, then hires the best
 * one on their own floor. Weak rounds bring new applicants; after the last round the
 * position closes unfilled. Positions without a recruiter stay manual (director decides).
 */
export function recruitingBehavior(): Behavior {
  return {
    name: 'recruiting',
    tick(ctx) {
      if (ctx.state.clock.minute % 5 !== 0) return;
      for (const position of Object.values(ctx.state.positions)) {
        if (position.status !== 'OPEN' || !position.recruiterId) continue;
        const recruiter = ctx.state.employees[position.recruiterId];
        if (recruiter?.employment !== 'STAFF' || recruiter.departing) continue;
        const candidates = position.candidateIds
          .map((id) => ctx.state.candidates[id])
          .filter((c): c is Candidate => c !== undefined);
        if (candidates.some((c) => c.status === 'INTERVIEW_SCHEDULED')) continue;
        const next = candidates.find((c) => c.status === 'APPLIED');
        if (next) scheduleNext(ctx, recruiter, next);
        else decide(ctx, position, recruiter, candidates);
      }
    },
  };
}

function scheduleNext(ctx: EngineContext, recruiter: Employee, candidate: Candidate): void {
  if (!recruiter.routine || recruiter.routineIntent !== 'DESK' || recruiter.meetingId) return;
  const startMinute = ctx.state.clock.minute + INTERVIEW_LEAD_MINUTES;
  const startOfDay = minuteOfDayAt(ctx.state.startDate, startMinute);
  if (startOfDay + INTERVIEW_MINUTES > recruiter.routine.leaveAt) return;
  // Conflicts (room taken, recruiter busy) just fail; the next tick tries again.
  scheduleInterview(ctx, {
    type: 'ScheduleInterview',
    candidateId: candidate.id,
    interviewerId: recruiter.id,
    startMinute,
  });
}

function decide(
  ctx: EngineContext,
  position: JobPosition,
  recruiter: Employee,
  candidates: readonly Candidate[],
): void {
  const lastEnd = Math.max(
    0,
    ...candidates.map((c) => {
      const m = c.interviewMeetingId ? ctx.state.meetings[c.interviewMeetingId] : undefined;
      return m ? m.startMinute + m.durationMinutes : 0;
    }),
  );
  if (ctx.state.clock.minute < lastEnd + HIRING_DECISION_MINUTES) return;

  const interviewed = candidates
    .filter((c) => c.status === 'INTERVIEWED')
    .sort((a, b) => (b.interviewScore ?? 0) - (a.interviewScore ?? 0) || a.id.localeCompare(b.id));
  const best = interviewed[0];
  if (best && (best.interviewScore ?? 0) >= HIRE_MIN_SCORE) {
    const desk = pickDesk(ctx, position, recruiter);
    if (desk) {
      hireCandidate(ctx, {
        type: 'HireCandidate',
        candidateId: best.id,
        workstationId: desk,
        managerId: null,
      });
    } else {
      closeJobPosition(ctx, { type: 'CloseJobPosition', positionId: position.id });
    }
    return;
  }
  for (const c of interviewed) rejectQuietly(ctx, c.id);
  if (position.candidateIds.length < CANDIDATES_PER_POSITION * MAX_CANDIDATE_ROUNDS) {
    addCandidates(ctx, position.id);
  } else {
    closeJobPosition(ctx, { type: 'CloseJobPosition', positionId: position.id });
  }
}

/** A free desk on the recruiter's floor, preferring the department's room. */
function pickDesk(ctx: EngineContext, position: JobPosition, recruiter: Employee): string | null {
  const floor = floorOfEmployee(ctx, recruiter);
  const home = ctx.state.departments[position.departmentId]?.roomId ?? null;
  const free = freeWorkstations(ctx)
    .map((id) => ctx.layout.workstations.get(id))
    .filter((w) => w !== undefined)
    .filter((w) => ctx.layout.rooms.get(w.roomId)?.floorId === floor);
  return (free.find((w) => w.roomId === home) ?? free[0])?.id ?? null;
}
