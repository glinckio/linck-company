import { type CoreEvent, EMPLOYEE_STATUSES } from '@empresa/core';
import { describe, expect, it } from 'vitest';
import { formatEvent, STATUS_COLOR, STATUS_LABEL } from './labels.ts';

const base = {
  id: 'evt_1',
  sequence: 1,
  occurredAt: '',
  simMinute: 0,
  recordedAt: '',
  correlationId: 'c',
  schemaVersion: 1,
};

describe('labels', () => {
  it('cover every employee status', () => {
    for (const s of EMPLOYEE_STATUSES) {
      expect(STATUS_LABEL[s]).toBeTruthy();
      expect(STATUS_COLOR[s]).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('formats status changes with the employee name', () => {
    const event: CoreEvent = {
      ...base,
      type: 'EmployeeStatusChanged',
      entityId: 'emp_1',
      payload: { from: 'AVAILABLE', to: 'WORKING', reason: 'x' },
    };
    expect(formatEvent(event, new Map([['emp_1', 'Ana']]))).toBe('Ana: Disponível → Trabalhando');
  });

  it('falls back to the entity id when the name is unknown', () => {
    const event: CoreEvent = {
      ...base,
      type: 'EmployeeStatusChanged',
      entityId: 'emp_9',
      payload: { from: 'WORKING', to: 'FOCUSED', reason: 'x' },
    };
    expect(formatEvent(event, new Map())).toContain('emp_9');
  });
});
