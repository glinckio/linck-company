/**
 * Mapping between real dates and simulation minutes. The simulation uses "naive local
 * time": `startDate` is an ISO string whose UTC fields are read as the office wall clock.
 * Real dates are therefore converted with their *local* fields.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** Local wall-clock time of `date` written as a naive ISO string (minute precision). */
export function wallIso(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:00.000Z`;
}

/** Simulation minute at which a real moment happens (may be negative: before the start). */
export function simMinuteOf(startDate: string, date: Date): number {
  return Math.floor((Date.parse(wallIso(date)) - Date.parse(startDate)) / 60_000);
}

/** Real local Date of a simulation minute. */
export function dateOfSimMinute(startDate: string, minute: number): Date {
  const naive = new Date(Date.parse(startDate) + minute * 60_000);
  return new Date(
    naive.getUTCFullYear(),
    naive.getUTCMonth(),
    naive.getUTCDate(),
    naive.getUTCHours(),
    naive.getUTCMinutes(),
  );
}

/** Simulation minute of a local date ("YYYY-MM-DD") and time ("HH:MM"), or null if invalid. */
export function simMinuteFromFields(startDate: string, date: string, time: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const [y, mo, da, h, mi] = [d[1], d[2], d[3], t[1], t[2]].map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  if (h > 23 || mi > 59) return null;
  const ms = Date.UTC(y, mo - 1, da, h, mi);
  // Reject dates that roll over (e.g. 31/02).
  if (new Date(ms).toISOString().slice(0, 10) !== date) return null;
  return Math.round((ms - Date.parse(startDate)) / 60_000);
}

/** "YYYY-MM-DD" of a simulation minute (local calendar date of the office). */
export function dateFieldOf(startDate: string, minute: number): string {
  return new Date(Date.parse(startDate) + minute * 60_000).toISOString().slice(0, 10);
}

/** "HH:MM" of a simulation minute. */
export function timeFieldOf(startDate: string, minute: number): string {
  return new Date(Date.parse(startDate) + minute * 60_000).toISOString().slice(11, 16);
}
