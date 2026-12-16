/**
 * Real time: one virtual minute per real minute (speed 1× = one virtual minute per real
 * second). Used by the director's real company so agenda and reminders follow the clock.
 */
export const REALTIME_SPEED = 1 / 60;
export const SIM_SPEEDS = [REALTIME_SPEED, 1, 2, 4, 8] as const;
/** One of `SIM_SPEEDS` (validated by `isSimSpeed`; `REALTIME_SPEED` is not a literal type). */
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

/** Minute of the day (0–1439) at which the simulation starts. */
export function startMinuteOfDay(startDate: string): number {
  const d = new Date(startDate);
  return d.getUTCHours() * MINUTES_PER_HOUR + d.getUTCMinutes();
}

/** Absolute simulation minute of `minuteOfDay` on 0-based `day` (may be negative). */
export function absoluteMinute(startDate: string, day: number, minuteOfDay: number): number {
  return day * MINUTES_PER_DAY + minuteOfDay - startMinuteOfDay(startDate);
}

/** Minute of the day for an absolute simulation minute. */
export function minuteOfDayAt(startDate: string, minute: number): number {
  const c = simCalendar(startDate, minute);
  return c.hour * MINUTES_PER_HOUR + c.minute;
}
