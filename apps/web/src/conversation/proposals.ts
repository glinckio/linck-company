import { simulationHost } from '../bridge/simulation-host.ts';
import { simMinuteFromFields } from '../calendar/wall-clock.ts';
import type { CallProposal } from '../runner/runner-api.ts';
import { describeError } from '../ui/shared/ui.tsx';

const PRIORITY_LABEL = { LOW: 'baixa', MEDIUM: 'média', HIGH: 'alta', URGENT: 'urgente' } as const;

/** One line for the confirmation card. */
export function describeProposal(p: CallProposal): string {
  if (p.kind === 'task') return `Tarefa: ${p.title} (prioridade ${PRIORITY_LABEL[p.priority]})`;
  const [y, m, d] = p.date.split('-');
  return `Evento: ${p.title} — ${d}/${m}/${y} às ${p.time} (${p.durationMinutes} min)`;
}

/**
 * Runs what the agent proposed, only after the director clicked "Confirmar" (ADR-0020):
 * the same commands as the agenda and to-do forms. Returns an error message, or null.
 */
export function applyProposal(p: CallProposal, startDate: string): string | null {
  if (p.kind === 'task') {
    const r = simulationHost.dispatch({
      type: 'AddDirectorTask',
      title: p.title,
      priority: p.priority,
      dueMinute: null,
    });
    return r.ok ? null : describeError(r.error);
  }
  const start = simMinuteFromFields(startDate, p.date, p.time);
  if (start === null) return 'Data ou horário inválido.';
  const r = simulationHost.dispatch({
    type: 'AddAgendaItem',
    title: p.title,
    kind: 'EVENT',
    startMinute: start,
    durationMinutes: p.durationMinutes,
    roomId: null,
    location: null,
    participantIds: [],
    notes: 'Marcado na conversa com a recepcionista.',
    link: null,
  });
  return r.ok ? null : describeError(r.error);
}
