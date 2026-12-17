import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FakeEngine } from '../src/engine/fake.ts';
import {
  addMonths,
  emptyBook,
  isDay,
  materialize,
  summarize,
  toCents,
} from '../src/finance/book.ts';
import { FinanceManager } from '../src/finance/manager.ts';
import { validateBudget, validateEntry, validateRecurring } from '../src/finance/validate.ts';
import { RunManager } from '../src/manager.ts';
import { RunStore } from '../src/store.ts';
import { fakeGitHub, testConfig } from './helpers.ts';

describe('finance book (ADR-0018)', () => {
  it('handles money, days and months safely', () => {
    expect(toCents(12.34)).toBe(1234);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(1.234)).toBeNull();
    expect(toCents(-1)).toBeNull();
    expect(toCents('10')).toBeNull();
    expect(isDay('2026-02-29')).toBe(false);
    expect(isDay('2028-02-29')).toBe(true);
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
  });

  it('turns recurring items into entries once per month, when their day comes', () => {
    const book = emptyBook();
    book.recurring.push({
      id: 'rec_1',
      name: 'Claude Max',
      kind: 'EXPENSE',
      amountCents: 110000,
      category: 'Ferramentas e IA',
      dayOfMonth: 10,
      active: true,
      startMonth: '2026-11',
      createdAt: 'x',
    });
    expect(materialize(book, '2026-12-09')).toBe(1); // November only; December's day not yet
    expect(materialize(book, '2026-12-10')).toBe(1);
    expect(materialize(book, '2026-12-31')).toBe(0);
    expect(book.entries.map((e) => e.date)).toEqual(['2026-11-10', '2026-12-10']);
    const paused = book.recurring[0];
    if (paused) paused.active = false;
    expect(materialize(book, '2027-02-15')).toBe(0);
  });

  it('sums the month and compares with budgets', () => {
    const book = emptyBook();
    const add = (date: string, kind: 'EXPENSE' | 'INCOME', cents: number, category: string) =>
      book.entries.push({
        id: `e${book.entries.length}`,
        date,
        kind,
        amountCents: cents,
        category,
        description: '',
        recurringId: null,
        createdAt: 'x',
      });
    add('2026-12-01', 'INCOME', 1000000, 'Salário');
    add('2026-12-02', 'EXPENSE', 30000, 'Alimentação');
    add('2026-12-03', 'EXPENSE', 50000, 'Lazer');
    add('2026-11-30', 'EXPENSE', 99999, 'Lazer');
    book.budgets = { Lazer: 40000, Saúde: 20000 };
    expect(summarize(book, '2026-12')).toEqual({
      month: '2026-12',
      incomeCents: 1000000,
      expenseCents: 80000,
      balanceCents: 920000,
      byCategory: [
        { category: 'Lazer', spentCents: 50000, budgetCents: 40000 },
        { category: 'Alimentação', spentCents: 30000, budgetCents: null },
        { category: 'Saúde', spentCents: 0, budgetCents: 20000 },
      ],
    });
  });

  it('validates what the app sends', () => {
    const entry = {
      date: '2026-12-17',
      kind: 'EXPENSE',
      amount: 45.9,
      category: ' Lazer ',
      description: 'Cinema',
    };
    expect(validateEntry(entry)).toEqual({
      ok: true,
      value: {
        date: '2026-12-17',
        kind: 'EXPENSE',
        amountCents: 4590,
        category: 'Lazer',
        description: 'Cinema',
      },
    });
    expect(validateEntry({ ...entry, amount: 0 })).toEqual({
      ok: false,
      error: 'campo inválido: amount',
    });
    expect(validateEntry({ ...entry, kind: 'X' }).ok).toBe(false);
    expect(validateEntry({ ...entry, date: '17/12/2026' }).ok).toBe(false);
    const rec = {
      name: 'VPS',
      kind: 'EXPENSE',
      amount: 50,
      category: 'Assinaturas',
      dayOfMonth: 5,
    };
    expect(validateRecurring(rec, '2026-12')).toMatchObject({
      ok: true,
      value: { startMonth: '2026-12', active: true, amountCents: 5000 },
    });
    expect(validateRecurring({ ...rec, dayOfMonth: 31 }, '2026-12').ok).toBe(false);
    expect(validateBudget({ category: 'Lazer', monthly: 0 })).toEqual({
      ok: true,
      value: { category: 'Lazer', monthlyCents: 0 },
    });
    expect(validateBudget({ category: '', monthly: 10 }).ok).toBe(false);
  });
});

describe('finance manager and the accountant (ADR-0018)', () => {
  async function setup(summary = '## Resumo\nMês tranquilo.') {
    const gh = fakeGitHub();
    const config = testConfig(gh);
    const runStore = new RunStore(config.dataDir);
    await runStore.load();
    let seen: { cwd: string; data: string; tools: string[]; prompt: string } | null = null;
    const engine = new FakeEngine({
      summary: (job) => {
        const file = join(job.cwd, 'financas.json');
        seen = {
          cwd: job.cwd,
          data: existsSync(file) ? readFileSync(file, 'utf8') : '',
          tools: [...job.allowedTools],
          prompt: job.prompt,
        };
        return summary;
      },
    });
    const runs = new RunManager(config, runStore, engine);
    const finance = new FinanceManager(config.dataDir, runs, runStore);
    await finance.load();
    return { finance, runs, runStore, config, seen: () => seen };
  }

  it('keeps entries, recurring and budgets, and survives a reload', async () => {
    const { finance, runs, runStore, config } = await setup();
    const entry = await finance.addEntry({
      date: '2026-12-05',
      kind: 'EXPENSE',
      amountCents: 12000,
      category: 'Alimentação',
      description: 'Mercado',
    });
    await finance.addRecurring(
      {
        name: 'Hostinger',
        kind: 'EXPENSE',
        amountCents: 4990,
        category: 'Assinaturas',
        dayOfMonth: 3,
        active: true,
        startMonth: '2026-12',
      },
      '2026-12-17',
    );
    await finance.setBudget('Alimentação', 100000);
    const page = await finance.view('2026-12', '2026-12-17');
    expect(page.entries.map((e) => e.description)).toEqual(['Mercado', 'Hostinger']);
    expect(page.summary.expenseCents).toBe(16990);
    expect(page.summary.byCategory[0]).toEqual({
      category: 'Alimentação',
      spentCents: 12000,
      budgetCents: 100000,
    });
    expect(await finance.deleteEntry('nope')).toBe('NOT_FOUND');
    expect(await finance.deleteEntry(entry.id)).toBeNull();

    const again = new FinanceManager(config.dataDir, runs, runStore);
    await again.load();
    const reloaded = await again.view('2026-12', '2026-12-17');
    expect(reloaded.entries.map((e) => e.description)).toEqual(['Hostinger']);
    expect(reloaded.budgets).toEqual({ Alimentação: 100000 });
  });

  it('runs the accountant on a folder with only the month numbers, read-only', async () => {
    const { finance, seen } = await setup();
    await finance.addEntry({
      date: '2026-12-05',
      kind: 'INCOME',
      amountCents: 500000,
      category: 'Freela',
      description: 'Site da padaria',
    });
    const marcos = { employeeId: 'emp_acc', agentName: 'Marcos Oliveira' };
    const report = await finance.startReport('2026-12', '2026-12-17', marcos);
    if (typeof report === 'string') throw new Error(report);
    expect(await finance.startReport('2026-12', '2026-12-17', marcos)).toBe('REPORT_RUNNING');
    const done = await finance.idle(report.id);
    expect(done).toMatchObject({ status: 'DONE', document: '## Resumo\nMês tranquilo.' });
    const job = seen();
    expect(job?.tools).toEqual(['Read']);
    expect(job?.prompt).toContain('financas.json');
    const data = JSON.parse(job?.data ?? '{}');
    expect(data.mes).toBe('2026-12');
    expect(data.lancamentos).toEqual([
      {
        date: '2026-12-05',
        kind: 'INCOME',
        amountCents: 500000,
        category: 'Freela',
        description: 'Site da padaria',
      },
    ]);
    // No repository, no ids, nothing else in the folder; the folder is gone after the run.
    expect(job?.data).not.toContain('ent_');
    for (let i = 0; i < 50 && existsSync(job?.cwd ?? ''); i++)
      await new Promise((r) => setTimeout(r, 20));
    expect(existsSync(job?.cwd ?? '')).toBe(false);
    const page = await finance.view('2026-12', '2026-12-17');
    expect(page.reports.map((r) => r.status)).toEqual(['DONE']);
  });
});
