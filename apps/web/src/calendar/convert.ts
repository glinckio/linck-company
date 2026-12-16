import type { ExternalAgendaEntry } from '@empresa/core';
import type { RawCalendarEvent } from './types.ts';
import { simMinuteOf } from './wall-clock.ts';

const MAX_DURATION = 14 * 24 * 60;

/** Real calendar events → agenda entries in simulation minutes (pure, tested). */
export function toAgendaEntries(
  startDate: string,
  events: readonly RawCalendarEvent[],
): ExternalAgendaEntry[] {
  const seen = new Set<string>();
  const out: ExternalAgendaEntry[] = [];
  for (const e of events) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    const startMinute = simMinuteOf(startDate, e.start);
    const endMinute = simMinuteOf(startDate, e.end);
    out.push({
      externalId: e.id,
      title: e.title,
      startMinute,
      durationMinutes: Math.min(MAX_DURATION, Math.max(0, endMinute - startMinute)),
      location: e.location,
      link: e.link,
      notes: e.notes,
    });
  }
  return out;
}

/** Window synced each time: from yesterday 00:00 to 31 days ahead (local time). */
export function syncWindow(now: Date): { from: Date; to: Date } {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 31);
  return { from, to };
}
