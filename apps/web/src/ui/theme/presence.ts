import type { DeepReadonly, Employee } from '@empresa/core';

/**
 * What a person is doing, in plain words for the team list (no colour code to learn):
 * agents count as working only while the runner reports real work (ADR-0014 stage 4).
 */
export interface Presence {
  label: string;
  working: boolean;
  /** Agents at work: the step and task, e.g. "Implementação · Calculadora de gorjeta". */
  detail: string | null;
}

export function presenceOf(e: DeepReadonly<Employee>): Presence {
  const activity = e.agent?.activity ?? null;
  if (activity) return { label: 'Trabalhando', working: true, detail: activity.summary };
  switch (e.status) {
    case 'WORKING':
    case 'FOCUSED':
      return e.agent
        ? { label: 'Parado', working: false, detail: null }
        : { label: 'Trabalhando', working: true, detail: null };
    case 'WALKING':
      return { label: 'Andando', working: false, detail: null };
    case 'IN_MEETING':
      return { label: 'Em reunião', working: false, detail: null };
    case 'IN_INTERVIEW':
      return { label: 'Em entrevista', working: false, detail: null };
    case 'ON_BREAK':
    case 'AT_LEISURE':
      return { label: 'Pausa', working: false, detail: null };
    case 'OFFLINE':
      return { label: 'Fora', working: false, detail: null };
    default:
      return { label: 'Parado', working: false, detail: null };
  }
}
