import { nextRandom, seedFromString } from '../../simulation/rng/rng.ts';

/** What the daily routine wants the employee to be doing right now. */
export const ROUTINE_INTENTS = ['OUT', 'DESK', 'LUNCH', 'BREAK'] as const;
export type RoutineIntent = (typeof ROUTINE_INTENTS)[number];

/** Daily schedule in minutes of the day (0 = 00:00). Working days are Monday–Friday. */
export interface Routine {
  arriveAt: number;
  leaveAt: number;
  lunchAt: number;
  lunchMinutes: number;
  /** Start of each short break (coffee / rest). */
  breaks: number[];
  breakMinutes: number;
}

const H = 60;

/**
 * Deterministic routine derived from the employee id (does not consume the engine RNG,
 * so adding routines never shifts other random results).
 */
export function routineFor(employeeId: string): Routine {
  let s = seedFromString(`routine:${employeeId}`);
  const int = (max: number) => {
    const [v, next] = nextRandom(s);
    s = next;
    return Math.floor(v * max);
  };
  return {
    arriveAt: 7 * H + 40 + int(21), // 07:40–08:00
    leaveAt: 17 * H + int(61), // 17:00–18:00
    lunchAt: 11 * H + 45 + int(5) * 15, // 11:45–12:45, quarter hours
    lunchMinutes: 60,
    breaks: [10 * H + int(46), 15 * H + int(46)], // 10:00–10:45, 15:00–15:45
    breakMinutes: 15,
  };
}

export function isWorkday(weekday: number): boolean {
  return weekday >= 1 && weekday <= 5;
}

/** Intended activity at `minuteOfDay` of a day with the given weekday. */
export function routineIntentAt(
  routine: Routine,
  weekday: number,
  minuteOfDay: number,
): RoutineIntent {
  if (!isWorkday(weekday)) return 'OUT';
  if (minuteOfDay < routine.arriveAt || minuteOfDay >= routine.leaveAt) return 'OUT';
  if (minuteOfDay >= routine.lunchAt && minuteOfDay < routine.lunchAt + routine.lunchMinutes) {
    return 'LUNCH';
  }
  for (const b of routine.breaks) {
    if (minuteOfDay >= b && minuteOfDay < b + routine.breakMinutes) return 'BREAK';
  }
  return 'DESK';
}

export function formatMinuteOfDay(m: number): string {
  const hh = String(Math.floor(m / H) % 24).padStart(2, '0');
  const mm = String(m % H).padStart(2, '0');
  return `${hh}:${mm}`;
}
