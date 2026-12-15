import { absoluteMinute, formatMinuteOfDay, simCalendar } from '@empresa/core';

/** "HH:MM" of an absolute simulation minute. */
export function clockOf(startDate: string, minute: number): string {
  const c = simCalendar(startDate, minute);
  return formatMinuteOfDay(c.hour * 60 + c.minute);
}

/** "Hoje 14:00", "Amanhã 09:30", "Dia 5 10:00". */
export function whenLabel(startDate: string, today: number, minute: number): string {
  const c = simCalendar(startDate, minute);
  const time = formatMinuteOfDay(c.hour * 60 + c.minute);
  if (c.day === today) return `Hoje ${time}`;
  if (c.day === today + 1) return `Amanhã ${time}`;
  return `${dateLabel(startDate, c.day)} ${time}`;
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "ter 15/12" for a simulation day (the office calendar). */
export function dateLabel(startDate: string, day: number): string {
  const d = new Date(Date.parse(startDate) + day * 1440 * 60_000);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${WEEKDAYS[d.getUTCDay()]} ${dd}/${mm}`;
}

/** "Hoje", "Amanhã", "Ontem" or "ter 15/12". */
export function dayLabel(startDate: string, today: number, day: number): string {
  if (day === today) return 'Hoje';
  if (day === today + 1) return 'Amanhã';
  if (day === today - 1) return 'Ontem';
  return dateLabel(startDate, day);
}

/** Absolute minute for "HH:MM" on `day`, or null when the text is not a time. */
export function minuteFromInput(startDate: string, day: number, hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return absoluteMinute(startDate, day, h * 60 + min);
}

/** Next round quarter hour at least `lead` minutes from now, as "HH:MM" (same day if possible). */
export function suggestTime(startDate: string, minute: number, lead = 60): string {
  const c = simCalendar(startDate, minute + lead);
  const total = Math.ceil((c.hour * 60 + c.minute) / 15) * 15;
  return formatMinuteOfDay(Math.min(total, 23 * 60 + 45));
}
