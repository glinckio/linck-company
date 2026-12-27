import {
  type AgendaItem,
  type DeepReadonly,
  type DirectorTask,
  directorDay,
  type Employee,
  type JobPosition,
  type Meeting,
  type Project,
} from '@empresa/core';
import { dateFieldOf, timeFieldOf } from '../calendar/wall-clock.ts';
import { floorOfWorkstation } from '../world3d/floors.ts';

/**
 * What the receptionist knows on each turn (ADR-0020): date and time, the director's agenda
 * for the next days and the open to-dos. Built in the browser (the agenda lives here) as plain
 * text; the runner never reads the calendar itself.
 */
export interface ContextInput {
  directorName: string;
  startDate: string;
  minute: number;
  agenda: readonly DeepReadonly<AgendaItem>[];
  meetings: readonly DeepReadonly<Meeting>[];
  directorTasks: readonly DeepReadonly<DirectorTask>[];
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const DAYS_AHEAD = 7;
const MAX_TASKS = 15;
const MAX_CHARS = 11_000;
const SOURCE: Record<string, string> = {
  GOOGLE: 'Google',
  MANUAL: 'escritório',
};

function dayLabel(startDate: string, minute: number): string {
  const date = dateFieldOf(startDate, minute);
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? '';
  return `${date} (${weekday})`;
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);

/** Only date and time: for agents whose data the runner gives them (ADR-0021). */
export function buildClockContext(
  input: Pick<ContextInput, 'startDate' | 'minute' | 'directorName'>,
): string {
  const { startDate, minute } = input;
  if (!startDate) return '';
  return [
    `Agora: ${dayLabel(startDate, minute)}, ${timeFieldOf(startDate, minute)}.`,
    input.directorName ? `Diretor: ${input.directorName}.` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

const STATUS_PT: Record<string, string> = { ACTIVE: 'ativo', PAUSED: 'pausado', DONE: 'encerrado' };

/**
 * The 1st floor's projects and agent team (ADR-0021), for the project manager and the
 * recruiter. Their work (flows, plans) comes from the runner, not from here.
 */
export function buildTeamContext(input: {
  startDate: string;
  minute: number;
  directorName: string;
  projects: readonly DeepReadonly<Project>[];
  employees: readonly DeepReadonly<Employee>[];
  roleLabel: (role: string) => string;
  /** Open job positions (the recruiter's). */
  positions?: readonly DeepReadonly<JobPosition>[];
}): string {
  const team = input.employees
    .filter(
      (e) =>
        e.agent !== null &&
        e.employment === 'STAFF' &&
        !e.departing &&
        floorOfWorkstation(e.workstationId) === 'floor.1' &&
        e.role !== 'ACCOUNTANT',
    )
    .map((e) => `- ${e.name}: ${input.roleLabel(e.role)}`);
  const projects = input.projects
    .filter((p) => p.floorId === 'floor.1')
    .map(
      (p) =>
        `- ${p.name}${p.client ? ` (cliente ${p.client})` : ' (pessoal)'}: ${STATUS_PT[p.status] ?? p.status}${p.repository ? `, repositório ${p.repository}` : ', sem repositório'}`,
    );
  return [
    buildClockContext(input),
    `## Equipe de IA do 1º andar\n${team.length ? team.join('\n') : 'Ninguém ainda.'}`,
    `## Projetos do 1º andar\n${projects.length ? projects.join('\n') : 'Nenhum ainda.'}`,
    input.positions
      ? `## Vagas abertas\n${
          input.positions
            .filter((p) => p.status === 'OPEN')
            .map((p) => `- ${p.title} (${p.candidateIds.length} candidatos)`)
            .join('\n') || 'Nenhuma.'
        }`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function buildCallContext(input: ContextInput): string {
  const { startDate, minute } = input;
  if (!startDate) return '';
  const today = Math.floor(minute / 1440);
  const state = {
    startDate,
    agenda: Object.fromEntries(input.agenda.map((a) => [a.id, a])),
    meetings: Object.fromEntries(input.meetings.map((m) => [m.id, m])),
  } as unknown as Parameters<typeof directorDay>[0];
  const lines = [
    `Agora: ${dayLabel(startDate, minute)}, ${timeFieldOf(startDate, minute)}.`,
    input.directorName ? `Diretor: ${input.directorName}.` : '',
    '',
    `Agenda do diretor (hoje e próximos ${DAYS_AHEAD - 1} dias):`,
  ];
  let any = false;
  for (let d = today; d < today + DAYS_AHEAD; d++) {
    const entries = directorDay(state, d);
    if (entries.length === 0) continue;
    any = true;
    lines.push(`${dayLabel(startDate, d * 1440)}:`);
    for (const e of entries) {
      const item = e.kind === 'AGENDA' ? e.item : null;
      const meeting = e.kind === 'MEETING' ? e.meeting : null;
      const duration = item?.durationMinutes ?? meeting?.durationMinutes ?? 0;
      const title = clip(item?.title ?? meeting?.title ?? '', 120);
      const time =
        duration >= 1440 && e.startMinute % 1440 === 0
          ? 'dia todo'
          : timeFieldOf(startDate, e.startMinute);
      const extra = [
        duration > 0 && duration < 1440 ? `${duration} min` : null,
        item?.location ? clip(item.location, 60) : null,
        item ? (SOURCE[item.source] ?? null) : 'reunião da equipe',
        e.startMinute + duration <= minute ? 'já passou' : null,
      ]
        .filter(Boolean)
        .join(', ');
      lines.push(`- ${time} ${title}${extra ? ` (${extra})` : ''}`);
    }
  }
  if (!any) lines.push('- nada marcado');

  const open = input.directorTasks.filter((t) => t.status === 'TODO').slice(0, MAX_TASKS);
  lines.push('', 'Tarefas abertas do diretor:');
  if (open.length === 0) lines.push('- nenhuma');
  for (const t of open) {
    const due = t.dueMinute === null ? '' : `, até ${dayLabel(startDate, t.dueMinute)}`;
    lines.push(`- ${clip(t.title, 120)} (prioridade ${t.priority}${due})`);
  }
  return clip(lines.filter((l, i) => l !== '' || i > 0).join('\n'), MAX_CHARS);
}
