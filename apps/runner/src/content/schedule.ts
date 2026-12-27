/** Schedule math in the director's time zone (ADR-0025). Pure. */
export const CONTENT_TIME_ZONE = 'America/Sao_Paulo';

const DAY = 86_400_000;

/** Minutes the zone is ahead of UTC at `at` (São Paulo: -180). */
function offsetMinutes(at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CONTENT_TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const local = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'));
  return Math.round((local - Math.floor(at / 60_000) * 60_000) / 60_000);
}

/** `days` after the local day of `at`, at HH:MM local time. */
function atLocalTime(at: number, days: number, time: string): number {
  const [h = 0, m = 0] = time.split(':').map(Number);
  const local = new Date(at + offsetMinutes(at) * 60_000);
  const wall =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, m) + days * DAY;
  return wall - offsetMinutes(wall) * 60_000;
}

/**
 * The next production: `intervalDays` after the last start (or the first HH:MM ahead when
 * nothing was made yet). Slots missed while the runner was off or busy are skipped, never
 * caught up.
 */
export function nextSlot(
  now: Date,
  lastStart: Date | null,
  intervalDays: number,
  time: string,
): Date {
  const t = now.getTime();
  if (!lastStart) {
    const today = atLocalTime(t, 0, time);
    return new Date(today > t ? today : atLocalTime(t, 1, time));
  }
  let days = intervalDays;
  let slot = atLocalTime(lastStart.getTime(), days, time);
  while (slot <= t) {
    days += intervalDays;
    slot = atLocalTime(lastStart.getTime(), days, time);
  }
  return new Date(slot);
}

/**
 * The director's rule: two days between two videos going public. One hour of slack, because
 * YouTube releases a few seconds late and the same hour two days later must still fit.
 */
export const RELEASE_GAP_MS = 2 * DAY - 60 * 60_000;
/** Room to send the file before its hour comes. */
export const RELEASE_LEAD_MS = 30 * 60_000;

export interface ReleaseWindow {
  /** Whether a video may go public right now. */
  now: boolean;
  /** The nearest release, past or scheduled, that is too close to now. */
  blockedBy: string | null;
  /** The first day at the usual hour that keeps the distance. */
  suggestedAt: string;
}

/** The release too close to `at`, if any. `releases` holds past and scheduled ones, by hand too. */
export function tooClose(at: number, releases: readonly number[]): number | null {
  const near = releases.filter((r) => Math.abs(at - r) < RELEASE_GAP_MS);
  return near.length > 0 ? Math.max(...near) : null;
}

export function releaseWindow(now: Date, releases: readonly number[], time: string): ReleaseWindow {
  const t = now.getTime();
  const blocked = tooClose(t, releases);
  let days = 0;
  let slot = atLocalTime(t, days, time);
  while (slot < t + RELEASE_LEAD_MS || tooClose(slot, releases) !== null) {
    slot = atLocalTime(t, ++days, time);
  }
  return {
    now: blocked === null,
    blockedBy: blocked === null ? null : new Date(blocked).toISOString(),
    suggestedAt: new Date(slot).toISOString(),
  };
}
