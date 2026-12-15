export const SIM_SPEEDS = [1, 2, 4, 8] as const;
export type SimSpeed = (typeof SIM_SPEEDS)[number];

export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

export function isSimSpeed(value: number): value is SimSpeed {
  return (SIM_SPEEDS as readonly number[]).includes(value);
}

/** Serializable clock state stored inside the simulation state. */
export interface ClockState {
  /** Whole virtual minutes elapsed since `startDate`. */
  minute: number;
  speed: SimSpeed;
  paused: boolean;
}

/**
 * Virtual time is "naive local time": `startDate` is an ISO string interpreted in UTC
 * so results never depend on the machine's timezone.
 */
export function simMinuteToIso(startDate: string, minute: number): string {
  const start = Date.parse(startDate);
  if (Number.isNaN(start)) throw new RangeError(`Invalid startDate: ${startDate}`);
  return new Date(start + minute * 60_000).toISOString();
}

export interface SimCalendar {
  /** 0-based day index since simulation start. */
  day: number;
  hour: number;
  minute: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
}

export function simCalendar(startDate: string, minute: number): SimCalendar {
  const iso = simMinuteToIso(startDate, minute);
  const date = new Date(iso);
  const startMidnight = new Date(startDate);
  startMidnight.setUTCHours(0, 0, 0, 0);
  const day = Math.floor((date.getTime() - startMidnight.getTime()) / (MINUTES_PER_DAY * 60_000));
  return {
    day,
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    weekday: date.getUTCDay(),
  };
}

export function formatSimClock(startDate: string, minute: number): string {
  const c = simCalendar(startDate, minute);
  const hh = String(c.hour).padStart(2, '0');
  const mm = String(c.minute).padStart(2, '0');
  return `Dia ${c.day + 1} · ${hh}:${mm}`;
}
