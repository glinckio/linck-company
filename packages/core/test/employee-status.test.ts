import { describe, expect, it } from 'vitest';
import { EMPLOYEE_STATUSES } from '../src/domain/employees/employee.ts';
import {
  canTransition,
  STATUS_TRANSITIONS,
  validateTransition,
} from '../src/domain/employees/employee-status.ts';

describe('employee status machine', () => {
  it('defines transitions for every status', () => {
    expect(Object.keys(STATUS_TRANSITIONS).sort()).toEqual([...EMPLOYEE_STATUSES].sort());
  });

  it('never allows a self transition', () => {
    for (const s of EMPLOYEE_STATUSES) expect(canTransition(s, s)).toBe(false);
  });

  it('only targets known statuses', () => {
    for (const targets of Object.values(STATUS_TRANSITIONS)) {
      for (const t of targets) expect(EMPLOYEE_STATUSES).toContain(t);
    }
  });

  it('every status can eventually return to AVAILABLE', () => {
    for (const start of EMPLOYEE_STATUSES) {
      const seen = new Set([start]);
      const queue = [start];
      while (queue.length) {
        for (const next of STATUS_TRANSITIONS[queue.shift() as typeof start]) {
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      expect(seen.has('AVAILABLE'), start).toBe(true);
    }
  });

  it.each([
    ['AVAILABLE', 'WORKING'],
    ['WORKING', 'FOCUSED'],
    ['WALKING', 'IN_MEETING'],
    ['IN_MEETING', 'WALKING'],
    ['OFFLINE', 'WALKING'],
  ] as const)('allows %s → %s', (from, to) => {
    expect(validateTransition(from, to)).toEqual({ ok: true, value: to });
  });

  it.each([
    ['OFFLINE', 'WORKING'],
    ['IN_MEETING', 'WORKING'],
    ['FOCUSED', 'IN_MEETING'],
    ['ON_BREAK', 'FOCUSED'],
  ] as const)('rejects %s → %s', (from, to) => {
    expect(validateTransition(from, to)).toEqual({
      ok: false,
      error: { code: 'INVALID_STATUS_TRANSITION', from, to },
    });
  });
});
