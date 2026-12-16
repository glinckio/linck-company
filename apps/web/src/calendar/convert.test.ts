import { describe, expect, it } from 'vitest';
import { syncWindow, toAgendaEntries } from './convert.ts';
import { dateOfSimMinute, simMinuteFromFields, simMinuteOf, wallIso } from './wall-clock.ts';

const START = '2026-12-15T08:00:00.000Z';

describe('wall clock ↔ simulation minutes', () => {
  it('uses local wall-clock fields', () => {
    const d = new Date(2026, 11, 15, 9, 30);
    expect(wallIso(d)).toBe('2026-12-15T09:30:00.000Z');
    expect(simMinuteOf(START, d)).toBe(90);
    expect(dateOfSimMinute(START, 90).getTime()).toBe(d.getTime());
    expect(simMinuteFromFields(START, '2026-12-16', '08:00')).toBe(24 * 60);
    expect(simMinuteFromFields(START, '2026-13-99', '08:00')).toBeNull();
    expect(simMinuteFromFields(START, '2026-12-16', 'x')).toBeNull();
  });
});

describe('real events → agenda entries', () => {
  it('converts, de-duplicates and bounds durations', () => {
    const entries = toAgendaEntries(START, [
      {
        id: 'a',
        title: 'Cliente',
        start: new Date(2026, 11, 15, 10, 0),
        end: new Date(2026, 11, 15, 11, 0),
        allDay: false,
        location: null,
        link: 'https://meet.google.com/abc-defg-hij',
        notes: '',
      },
      {
        id: 'a',
        title: 'dup',
        start: new Date(2026, 11, 15, 10, 0),
        end: new Date(2026, 11, 15, 11, 0),
        allDay: false,
        location: null,
        link: null,
        notes: '',
      },
      {
        id: 'b',
        title: 'Férias',
        start: new Date(2026, 11, 20),
        end: new Date(2027, 1, 20),
        allDay: true,
        location: null,
        link: null,
        notes: '',
      },
    ]);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ externalId: 'a', startMinute: 120, durationMinutes: 60 });
    expect(entries[1]?.durationMinutes).toBe(14 * 24 * 60);
  });

  it('syncs from yesterday to a month ahead', () => {
    const { from, to } = syncWindow(new Date(2026, 11, 15, 14, 0));
    expect(from).toEqual(new Date(2026, 11, 14));
    expect(to).toEqual(new Date(2027, 0, 15));
  });
});
