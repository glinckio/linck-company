import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as finance from '../runner/finance.ts';
import type { FinanceEntry, RecurringItem } from '../runner/runner-api.ts';
import { canUndo, describeAction, undoAction } from './actions.ts';

vi.mock('../runner/finance.ts', async (original) => ({
  ...(await original<typeof finance>()),
  deleteEntry: vi.fn(async () => null),
  deleteRecurring: vi.fn(async () => null),
  updateEntry: vi.fn(async () => null),
  updateRecurring: vi.fn(async () => null),
}));

// Actions also reach the simulation (positions, projects), which needs a browser.
vi.mock('../bridge/simulation-host.ts', () => ({ simulationHost: { dispatch: vi.fn() } }));

const entry: FinanceEntry = {
  id: 'ent_1',
  date: '2020-01-10',
  kind: 'EXPENSE',
  amountCents: 4000,
  category: 'Assinaturas',
  description: 'Netflix',
  recurringId: 'rec_1',
  createdAt: 'x',
};
const item: RecurringItem = {
  id: 'rec_1',
  name: 'Netflix',
  kind: 'EXPENSE',
  amountCents: 4000,
  category: 'Assinaturas',
  dayOfMonth: 10,
  active: true,
  startMonth: '2020-01',
  createdAt: 'x',
};

describe("undo and text of the accountant's actions (ADR-0021)", () => {
  beforeEach(() => vi.clearAllMocks());

  it('tells a planned expense from one that happened', () => {
    expect(describeAction({ kind: 'entry_added', entry })).toContain('Gasto lançado');
    expect(
      describeAction({ kind: 'entry_added', entry: { ...entry, date: '2999-01-01' } }),
    ).toContain('Gasto planejado');
  });

  it('puts back a corrected entry and a changed recurring item', async () => {
    const changed = {
      kind: 'entry_changed',
      before: entry,
      entry: { ...entry, amountCents: 1 },
    } as const;
    expect(canUndo(changed)).toBe(true);
    await undoAction(changed);
    expect(finance.updateEntry).toHaveBeenCalledWith(
      'ent_1',
      expect.objectContaining({ amount: 40, date: '2020-01-10' }),
    );
    const ended = {
      kind: 'recurring_changed',
      before: item,
      item: { ...item, active: false },
    } as const;
    expect(describeAction(ended)).toContain('Recorrente encerrado');
    await undoAction(ended);
    expect(finance.updateRecurring).toHaveBeenCalledWith(
      'rec_1',
      expect.objectContaining({ amount: 40, active: true }),
    );
  });

  it('undoing a new recurring item also removes the entry it made', async () => {
    await undoAction({ kind: 'recurring_added', item, entryIds: ['ent_1'] });
    expect(finance.deleteEntry).toHaveBeenCalledWith('ent_1');
    expect(finance.deleteRecurring).toHaveBeenCalledWith('rec_1');
  });
});
