import { randomAppearance } from '../../domain/employees/appearance.ts';
import {
  type Employee,
  ROLES,
  SENIORITIES,
  type Seniority,
} from '../../domain/employees/employee.ts';
import { routineFor } from '../../domain/employees/routine.ts';
import { CANDIDATES_PER_POSITION, type Candidate } from '../../domain/hiring/hiring.ts';
import type { Meeting } from '../../domain/meetings/meeting.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import { startMovement } from '../../simulation/movement/movement.ts';
import type { Command, CommandError } from '../commands/commands.ts';
import { cancelMeeting, commitMeeting, validateMeeting } from './meeting.service.ts';
import { sendAway } from './presence.service.ts';
import { applyRoutineIntent, currentIntent } from './routine.service.ts';
import { checkWorkstationFree } from './team.service.ts';

type Handled = Result<void, CommandError>;

export const INTERVIEW_ROOM_ID = 'room.interview';
export const INTERVIEW_HOST_SLOT = 'chair.interview.host#seat';
export const INTERVIEW_MINUTES = 30;
const WAITING_ROOM_ID = 'room.reception';

const FIRST_NAMES = [
  'Ana',
  'Bruno',
  'Carla',
  'Daniel',
  'Elisa',
  'Fábio',
  'Gabriela',
  'Henrique',
  'Isabela',
  'João',
  'Karina',
  'Leonardo',
  'Mariana',
  'Nicolas',
  'Olívia',
  'Paulo',
  'Renata',
  'Samuel',
  'Tatiana',
  'Vinícius',
  'Viviane',
  'Wagner',
  'Yuri',
  'Zélia',
];
const LAST_NAMES = [
  'Almeida',
  'Barbosa',
  'Cardoso',
  'Duarte',
  'Esteves',
  'Fontes',
  'Gusmão',
  'Hashimoto',
  'Itaboraí',
  'Jardim',
  'Kowalski',
  'Lacerda',
  'Monteiro',
  'Nogueira',
  'Oliveira',
  'Pacheco',
  'Queiroz',
  'Rezende',
  'Salgado',
  'Teixeira',
  'Uchoa',
  'Valente',
];
const EXTRA_SKILLS = [
  'Comunicação',
  'Git',
  'Scrum',
  'Testes automatizados',
  'Inglês',
  'Figma',
  'SQL',
  'TypeScript',
  'Cloud',
  'Mentoria',
  'Documentação',
  'Acessibilidade',
];

const validSkills = (skills: readonly string[]) =>
  skills.length <= 8 && skills.every((s) => s.trim().length > 0 && s.trim().length <= 30);

export function openJobPosition(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'OpenJobPosition' }>,
): Handled {
  const { state } = ctx;
  if (!state.company) return err({ code: 'COMPANY_REQUIRED' });
  if (!ROLES.includes(cmd.role)) return err({ code: 'INVALID_FIELD', field: 'role' });
  if (!SENIORITIES.includes(cmd.seniority))
    return err({ code: 'INVALID_FIELD', field: 'seniority' });
  if (!state.departments[cmd.departmentId]) {
    return err({ code: 'UNKNOWN_DEPARTMENT', departmentId: cmd.departmentId });
  }
  if (!validSkills(cmd.skills)) return err({ code: 'INVALID_FIELD', field: 'skills' });
  if (cmd.recruiterId !== undefined) {
    const recruiter = state.employees[cmd.recruiterId];
    if (!recruiter) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: cmd.recruiterId });
    if (recruiter.employment !== 'STAFF' || recruiter.departing) {
      return err({ code: 'NOT_STAFF', employeeId: recruiter.id });
    }
  }
  const title = (cmd.title ?? cmd.role).trim();
  if (title.length === 0 || title.length > 80) return err({ code: 'INVALID_NAME', field: 'title' });

  const id = ctx.nextId('pos');
  const skills = cmd.skills.map((s) => s.trim());
  state.positions[id] = {
    id,
    title,
    role: cmd.role,
    departmentId: cmd.departmentId,
    seniority: cmd.seniority,
    skills,
    status: 'OPEN',
    openedAtMinute: state.clock.minute,
    candidateIds: [],
    hiredEmployeeId: null,
    recruiterId: cmd.recruiterId ?? null,
  };
  ctx.emit('JobPositionOpened', id, {
    title,
    role: cmd.role,
    departmentId: cmd.departmentId,
    seniority: cmd.seniority,
  });
  addCandidates(ctx, id);
  return ok(undefined);
}

/** A new round of applicants for an open position. */
export function addCandidates(ctx: EngineContext, positionId: string): void {
  const position = ctx.state.positions[positionId];
  if (!position) return;
  for (let i = 0; i < CANDIDATES_PER_POSITION; i++) {
    const c = generateCandidate(
      ctx,
      positionId,
      position.role,
      position.seniority,
      position.skills,
    );
    ctx.state.candidates[c.id] = c;
    position.candidateIds.push(c.id);
    ctx.emit('CandidateApplied', c.id, {
      name: c.name,
      positionId,
      seniority: c.seniority,
    });
  }
}

function generateCandidate(
  ctx: EngineContext,
  positionId: string,
  role: Candidate['role'],
  seniority: Seniority,
  wanted: readonly string[],
): Candidate {
  const r = ctx.random;
  const name = `${r.pick(FIRST_NAMES)} ${r.pick(LAST_NAMES)}`;
  const idx = SENIORITIES.indexOf(seniority);
  const shift = r.int(3) - 1; // −1, 0 or +1 level
  const level = SENIORITIES[
    Math.min(SENIORITIES.length - 1, Math.max(0, idx + shift))
  ] as Seniority;
  const skills = wanted.filter(() => r.chance(0.7));
  for (const extra of [r.pick(EXTRA_SKILLS), r.pick(EXTRA_SKILLS)]) {
    if (!skills.includes(extra)) skills.push(extra);
  }
  const matched =
    wanted.length === 0 ? 1 : skills.filter((s) => wanted.includes(s)).length / wanted.length;
  const fit = Math.round(Math.min(100, 30 + matched * 40 + r.next() * 30));
  const years = 1 + Math.max(0, idx + shift) * 2 + r.int(3);
  return {
    id: ctx.nextId('cand'),
    positionId,
    name,
    role,
    seniority: level,
    skills,
    summary: `${years} ano(s) de experiência; ${skills.slice(0, 3).join(', ')}.`,
    fit,
    appearance: randomAppearance(r),
    status: 'APPLIED',
    interviewMeetingId: null,
    employeeId: null,
    interviewerId: null,
    interviewScore: null,
    interviewNotes: null,
  };
}

export function scheduleInterview(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'ScheduleInterview' }>,
): Handled {
  const { state } = ctx;
  const candidate = state.candidates[cmd.candidateId];
  if (!candidate) return err({ code: 'UNKNOWN_CANDIDATE', candidateId: cmd.candidateId });
  if (candidate.status !== 'APPLIED') {
    return err({
      code: 'INVALID_CANDIDATE_STATE',
      candidateId: candidate.id,
      status: candidate.status,
    });
  }
  const position = state.positions[candidate.positionId];
  if (position?.status !== 'OPEN') {
    return err({ code: 'POSITION_NOT_OPEN', positionId: candidate.positionId });
  }
  const interviewer = state.employees[cmd.interviewerId];
  if (!interviewer) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: cmd.interviewerId });
  if (interviewer.employment !== 'STAFF' || interviewer.departing) {
    return err({ code: 'NOT_STAFF', employeeId: interviewer.id });
  }
  const spec = {
    title: `Entrevista: ${candidate.name}`,
    kind: 'INTERVIEW' as const,
    roomId: INTERVIEW_ROOM_ID,
    startMinute: cmd.startMinute,
    durationMinutes: INTERVIEW_MINUTES,
    participantIds: [interviewer.id],
    withDirector: false,
    projectId: null,
    candidateId: candidate.id,
  };
  const check = validateMeeting(ctx, spec, { extraSeats: 1 });
  if (!check.ok) return check;

  // --- validated: the candidate becomes a visitor waiting outside the building.
  const visitorId = createVisitor(ctx, candidate, position.departmentId);
  const meetingId = commitMeeting(ctx, { ...spec, participantIds: [interviewer.id, visitorId] });
  candidate.status = 'INTERVIEW_SCHEDULED';
  candidate.interviewMeetingId = meetingId;
  candidate.interviewerId = interviewer.id;
  candidate.employeeId = visitorId;
  ctx.emit('InterviewScheduled', candidate.id, {
    candidateName: candidate.name,
    interviewerId: interviewer.id,
    meetingId,
    startMinute: cmd.startMinute,
  });
  return ok(undefined);
}

function createVisitor(ctx: EngineContext, c: Candidate, departmentId: string): string {
  const id = ctx.nextId('emp');
  const entrance = ctx.layout.waypoints.get(ctx.layout.layout.entranceWaypointId);
  const visitor: Employee = {
    id,
    name: c.name,
    role: c.role,
    seniority: c.seniority,
    departmentId,
    managerId: null,
    workstationId: null,
    status: 'OFFLINE',
    location: { roomId: null, waypointId: entrance?.id ?? null, slotId: null },
    position: entrance ? { ...entrance.position } : { x: 0, z: 0 },
    heading: -Math.PI / 2,
    movement: null,
    appearance: { ...c.appearance },
    hiredAtMinute: ctx.state.clock.minute,
    employment: 'CANDIDATE',
    skills: [...c.skills],
    routine: null,
    routineIntent: 'OUT',
    currentTaskId: null,
    meetingId: null,
    departing: false,
    agent: null,
  };
  ctx.state.employees[id] = visitor;
  return id;
}

/** Interview over: score it and seat the candidate in the reception to wait. */
export function onInterviewEnded(ctx: EngineContext, meeting: Meeting): void {
  const candidate = meeting.candidateId ? ctx.state.candidates[meeting.candidateId] : undefined;
  if (candidate?.status !== 'INTERVIEW_SCHEDULED') return;
  const visitor = candidate.employeeId ? ctx.state.employees[candidate.employeeId] : undefined;
  const attended = visitor
    ? meeting.attendeeIds.includes(visitor.id) || visitor.location.roomId === meeting.roomId
    : false;
  const noise = ctx.random.int(21) - 10;
  const score = attended ? Math.max(0, Math.min(100, candidate.fit + noise)) : 0;
  candidate.status = 'INTERVIEWED';
  candidate.interviewScore = score;
  candidate.interviewNotes = !attended
    ? 'Não compareceu à entrevista.'
    : score >= 75
      ? 'Excelente: domínio técnico e boa comunicação. Recomendo contratar.'
      : score >= 55
        ? 'Bom potencial, com lacunas em algumas competências.'
        : 'Abaixo do esperado para a vaga.';
  ctx.emit('InterviewCompleted', candidate.id, {
    candidateName: candidate.name,
    interviewerId: candidate.interviewerId ?? '',
    score,
    employeeId: visitor?.id ?? null,
  });
  if (!visitor) return;
  visitor.meetingId = null;
  const decider = ctx.state.positions[candidate.positionId]?.recruiterId ? 'do RH' : 'do diretor';
  const waited = startMovement(
    ctx,
    visitor.id,
    { kind: 'ROOM', roomId: WAITING_ROOM_ID },
    `aguarda a decisão ${decider}`,
    { arrivalStatus: 'WAITING' },
  );
  if (!waited.ok) {
    startMovement(ctx, visitor.id, { kind: 'EXIT' }, 'aguarda a decisão em casa', {
      arrivalStatus: 'OFFLINE',
    });
  }
}

export function hireCandidate(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'HireCandidate' }>,
): Handled {
  const { state } = ctx;
  const candidate = state.candidates[cmd.candidateId];
  if (!candidate) return err({ code: 'UNKNOWN_CANDIDATE', candidateId: cmd.candidateId });
  if (candidate.status !== 'INTERVIEWED') {
    return err({
      code: 'INVALID_CANDIDATE_STATE',
      candidateId: candidate.id,
      status: candidate.status,
    });
  }
  const position = state.positions[candidate.positionId];
  if (position?.status !== 'OPEN') {
    return err({ code: 'POSITION_NOT_OPEN', positionId: candidate.positionId });
  }
  const desk = checkWorkstationFree(ctx, cmd.workstationId, candidate.employeeId);
  if (!desk.ok) return desk;
  if (cmd.managerId !== null) {
    const m = state.employees[cmd.managerId];
    if (!m) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: cmd.managerId });
    if (m.employment !== 'STAFF' || m.departing)
      return err({ code: 'NOT_STAFF', employeeId: m.id });
  }

  // --- validated: mutate
  let employee = candidate.employeeId ? state.employees[candidate.employeeId] : undefined;
  if (!employee) {
    const id = createVisitor(ctx, candidate, position.departmentId);
    employee = state.employees[id] as Employee;
  }
  employee.employment = 'STAFF';
  employee.departing = false;
  employee.departmentId = position.departmentId;
  employee.managerId = cmd.managerId;
  employee.workstationId = cmd.workstationId;
  employee.hiredAtMinute = state.clock.minute;
  employee.routine = routineFor(employee.id);
  employee.routineIntent = currentIntent(ctx, employee);
  candidate.status = 'HIRED';
  candidate.employeeId = employee.id;
  position.status = 'FILLED';
  position.hiredEmployeeId = employee.id;
  ctx.emit('CandidateHired', candidate.id, {
    name: candidate.name,
    employeeId: employee.id,
    positionId: position.id,
    workstationId: cmd.workstationId,
  });
  ctx.emit('JobPositionClosed', position.id, { title: position.title, reason: 'FILLED' });
  for (const otherId of position.candidateIds) {
    if (otherId !== candidate.id) rejectQuietly(ctx, otherId);
  }
  applyRoutineIntent(ctx, employee, employee.routineIntent);
  return ok(undefined);
}

export function rejectQuietly(ctx: EngineContext, candidateId: string): boolean {
  const c = ctx.state.candidates[candidateId];
  if (!c || c.status === 'HIRED' || c.status === 'REJECTED') return false;
  if (c.status === 'INTERVIEW_SCHEDULED' && c.interviewMeetingId) {
    const m = ctx.state.meetings[c.interviewMeetingId];
    if (m && (m.status === 'SCHEDULED' || m.status === 'GATHERING')) cancelMeeting(ctx, m.id);
  }
  const visitor = c.employeeId ? ctx.state.employees[c.employeeId] : undefined;
  if (visitor && visitor.employment === 'CANDIDATE')
    sendAway(ctx, visitor, 'candidatura encerrada');
  c.status = 'REJECTED';
  ctx.emit('CandidateRejected', c.id, { name: c.name, positionId: c.positionId });
  return true;
}

export function rejectCandidate(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'RejectCandidate' }>,
): Handled {
  const c = ctx.state.candidates[cmd.candidateId];
  if (!c) return err({ code: 'UNKNOWN_CANDIDATE', candidateId: cmd.candidateId });
  if (c.status === 'HIRED' || c.status === 'REJECTED') {
    return err({ code: 'INVALID_CANDIDATE_STATE', candidateId: c.id, status: c.status });
  }
  const m = c.interviewMeetingId ? ctx.state.meetings[c.interviewMeetingId] : undefined;
  if (c.status === 'INTERVIEW_SCHEDULED' && m?.status === 'IN_PROGRESS') {
    return err({ code: 'INVALID_CANDIDATE_STATE', candidateId: c.id, status: 'IN_INTERVIEW' });
  }
  rejectQuietly(ctx, c.id);
  return ok(undefined);
}

export function closeJobPosition(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'CloseJobPosition' }>,
): Handled {
  const p = ctx.state.positions[cmd.positionId];
  if (!p) return err({ code: 'UNKNOWN_POSITION', positionId: cmd.positionId });
  if (p.status !== 'OPEN') return err({ code: 'POSITION_NOT_OPEN', positionId: p.id });
  for (const id of p.candidateIds) {
    const c = ctx.state.candidates[id];
    const m = c?.interviewMeetingId ? ctx.state.meetings[c.interviewMeetingId] : undefined;
    if (c?.status === 'INTERVIEW_SCHEDULED' && m?.status === 'IN_PROGRESS') {
      return err({ code: 'INVALID_CANDIDATE_STATE', candidateId: c.id, status: 'IN_INTERVIEW' });
    }
  }
  p.status = 'CLOSED';
  for (const id of p.candidateIds) rejectQuietly(ctx, id);
  ctx.emit('JobPositionClosed', p.id, { title: p.title, reason: 'CLOSED' });
  return ok(undefined);
}
