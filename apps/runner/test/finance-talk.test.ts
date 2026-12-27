import { describe, expect, it } from 'vitest';
import { FinanceDesk, forecastText } from '../src/conversation/finance-desk.ts';
import { ConversationGateway } from '../src/conversation/gateway.ts';
import { FakeEngine } from '../src/engine/fake.ts';
import { emptyBook, type FinanceBook } from '../src/finance/book.ts';
import { forecast } from '../src/finance/forecast.ts';
import { FinanceManager } from '../src/finance/manager.ts';
import { RunManager } from '../src/manager.ts';
import { RunStore } from '../src/store.ts';
import { fakeGitHub, testConfig } from './helpers.ts';

function book(patch: Partial<FinanceBook>): FinanceBook {
  return { ...emptyBook('2026-12-01T00:00:00Z'), ...patch };
}
const entry = (
  date: string,
  kind: 'EXPENSE' | 'INCOME',
  reais: number,
  recurringId: string | null = null,
) => ({
  id: `ent_${date}_${reais}`,
  date,
  kind,
  amountCents: reais * 100,
  category: kind === 'INCOME' ? 'Salário' : 'Mercado',
  description: '',
  recurringId,
  createdAt: 'x',
});
const salary = {
  id: 'rec_sal',
  name: 'Salário',
  kind: 'INCOME' as const,
  amountCents: 600_000,
  category: 'Salário',
  dayOfMonth: 5,
  active: true,
  startMonth: '2026-12',
  createdAt: 'x',
};
const rent = {
  ...salary,
  id: 'rec_rent',
  name: 'Aluguel',
  kind: 'EXPENSE' as const,
  amountCents: 200_000,
  category: 'Moradia',
  dayOfMonth: 28,
};

describe('forecast until payday (ADR-0021)', () => {
  it('splits what is left between the days until the next salary', () => {
    const f = forecast(
      book({
        recurring: [salary, rent],
        entries: [
          entry('2026-12-05', 'INCOME', 6000, 'rec_sal'),
          entry('2026-12-10', 'EXPENSE', 300),
          entry('2026-12-20', 'EXPENSE', 200),
          entry('2026-12-04', 'EXPENSE', 999), // before the cycle
        ],
      }),
      '2026-12-21',
    );
    expect(f.basis).toBe('salary');
    expect(f.cycleStart).toBe('2026-12-05');
    expect(f.nextPayday).toBe('2027-01-05');
    expect(f.daysLeft).toBe(15);
    expect(f.incomeCents).toBe(600_000);
    expect(f.spentCents).toBe(50_000);
    expect(f.pendingExpenseCents).toBe(200_000); // rent on the 28th
    expect(f.availableCents).toBe(350_000);
    expect(f.perDayCents).toBe(Math.floor(350_000 / 15));
    expect(f.perWeekCents).toBe(f.perDayCents * 7);
    expect(f.avgDailyCents).toBe(Math.round(50_000 / 17));
    expect(f.status).toBe('ok');
  });

  it('before payday the cycle started last month', () => {
    const f = forecast(book({ recurring: [salary] }), '2027-01-03');
    expect(f.cycleStart).toBe('2026-12-05');
    expect(f.nextPayday).toBe('2027-01-05');
    expect(f.daysLeft).toBe(2);
  });

  it('warns when the pace does not last, and when it is already over', () => {
    const tight = forecast(
      book({
        recurring: [salary],
        entries: [
          entry('2026-12-05', 'INCOME', 1000, 'rec_sal'),
          entry('2026-12-06', 'EXPENSE', 800),
        ],
      }),
      '2026-12-07',
    );
    expect(tight.status).toBe('tight');
    const over = forecast(book({ entries: [entry('2026-12-02', 'EXPENSE', 50)] }), '2026-12-07');
    expect(over.basis).toBe('month');
    expect(over.nextPayday).toBe('2027-01-01');
    expect(over.status).toBe('over');
    expect(over.perDayCents).toBe(0);
    expect(forecastText(over)).toContain('nenhum salário recorrente');
  });
});

async function setup(answer: string) {
  const config = testConfig(fakeGitHub());
  const store = new RunStore(config.dataDir);
  await store.load();
  const runs = new RunManager(config, store, new FakeEngine({ summary: () => answer, delayMs: 5 }));
  const finance = new FinanceManager(config.dataDir, runs, store);
  await finance.load();
  const desk = new FinanceDesk(finance);
  const gateway = new ConversationGateway(runs, { desks: { accountant: desk } });
  return { runs, finance, desk, gateway };
}

const call = {
  profileId: 'accountant',
  employeeId: 'emp_m',
  agentName: 'Marcos Oliveira',
  turnId: 't_1',
  text: 'Gastei 52,90 no mercado',
  history: [],
  context: '',
  today: '2026-12-21',
};

describe('Marcos on the phone (ADR-0021)', () => {
  it('gets the book from the runner and books what he says at once', async () => {
    const answer =
      'Anotei 52,90 no mercado.\n```json\n{"acoes":[{"tipo":"gasto","valor":52.9,"categoria":"Mercado","descricao":"Compras"},{"tipo":"gasto","valor":-3,"categoria":"X"},{"tipo":"recorrente","natureza":"receita","nome":"Salário","valor":6000,"categoria":"Salário","dia":5}]}\n```';
    const { gateway, finance } = await setup(answer);
    const r = await gateway.turn(call);
    expect(r.reply).toBe('Anotei 52,90 no mercado.');
    expect(r.actions.map((a) => a.kind)).toEqual(['entry_added', 'rejected', 'recurring_added']);
    const added = r.actions[0];
    expect(added?.kind === 'entry_added' && added.entry).toMatchObject({
      date: '2026-12-21',
      kind: 'EXPENSE',
      amountCents: 5290,
      category: 'Mercado',
    });
    const b = await finance.snapshot();
    expect(b.entries.some((e) => e.amountCents === 5290)).toBe(true);
    expect(b.recurring[0]).toMatchObject({ name: 'Salário', kind: 'INCOME', dayOfMonth: 5 });
  });

  it('plans a future expense without calling it spent, and lists what comes after payday', async () => {
    const { finance, desk } = await setup('ok');
    await desk.apply(
      [
        {
          tipo: 'recorrente',
          natureza: 'receita',
          nome: 'Salário',
          valor: 6000,
          categoria: 'Salário',
          dia: 5,
        },
        { tipo: 'receita', valor: 500, categoria: 'Freela' },
        {
          tipo: 'gasto',
          valor: 300,
          categoria: 'Saúde',
          descricao: 'Dentista',
          data: '2026-12-30',
        },
        { tipo: 'gasto', valor: 900, categoria: 'Outros', descricao: 'IPVA', data: '2027-01-20' },
      ],
      call,
    );
    const f = forecast(await finance.snapshot(), call.today);
    expect(f).toMatchObject({
      incomeCents: 650_000,
      spentCents: 0,
      plannedExpenseCents: 30_000,
      availableCents: 620_000,
    });
    const ctx = await desk.context(call);
    const planned = ctx.slice(ctx.indexOf('## Planejado'), ctx.indexOf('## Lançamentos recentes'));
    expect(planned).toContain('Dentista');
    expect(planned).toContain('IPVA');
  });

  it('keeps the account balance he tells and moves it with later entries', async () => {
    const { finance, desk } = await setup('ok');
    expect(await desk.context(call)).toContain('ele ainda não informou');
    const [, told] = await desk.apply(
      [
        { tipo: 'gasto', valor: 80, categoria: 'Mercado' }, // already out of the balance
        { tipo: 'saldo', valor: 686.47 },
        { tipo: 'gasto', valor: 100, categoria: 'Lazer' }, // same day, after it
        { tipo: 'gasto', valor: 50, categoria: 'Lazer', data: '2026-12-10' }, // before it
        { tipo: 'gasto', valor: 200, categoria: 'Saúde', data: '2026-12-28' }, // planned
      ],
      call,
    );
    expect(told).toMatchObject({ kind: 'balance_set', balance: { amountCents: 68_647 } });
    const f = forecast(await finance.snapshot(), call.today);
    expect(f.accountCents).toBe(58_647);
    expect(f.availableCents).toBe(38_647);
    expect((await desk.context(call)).replace(/\s/g, ' ')).toContain(
      'Saldo em conta hoje: R$ 586,47',
    );
    // The planned day comes: it leaves the account.
    expect(forecast(await finance.snapshot(), '2026-12-28').accountCents).toBe(38_647);

    const [red, bad] = await desk.apply(
      [
        { tipo: 'saldo', valor: -50 },
        { tipo: 'saldo', valor: 'muito' },
      ],
      call,
    );
    expect(bad?.kind).toBe('rejected');
    expect(forecast(await finance.snapshot(), call.today).accountCents).toBe(-5_000);
    if (red?.kind !== 'balance_set') throw new Error('not set');
    expect(await finance.deleteBalance(red.balance.id)).toBeNull(); // undo
    expect(forecast(await finance.snapshot(), call.today).accountCents).toBe(58_647);
  });

  it('books many items said at once and tells what did not fit', async () => {
    const items = Array.from({ length: 22 }, (_, i) => ({
      tipo: 'gasto',
      valor: i + 1,
      categoria: 'Mercado',
    }));
    const { gateway, finance } = await setup(
      `Anotei.\n\`\`\`json\n${JSON.stringify({ acoes: items })}\n\`\`\``,
    );
    const r = await gateway.turn(call);
    expect((await finance.snapshot()).entries).toHaveLength(20);
    expect(r.actions.at(-1)).toMatchObject({ kind: 'rejected' });
    expect(JSON.stringify(r.actions.at(-1))).toContain('2 item(ns)');
  });

  it('corrects an entry and changes or ends a recurring item, keeping the past', async () => {
    const { finance, desk } = await setup('ok');
    const [added] = await desk.apply(
      [{ tipo: 'recorrente', nome: 'Netflix', valor: 40, categoria: 'Assinaturas', dia: 10 }],
      call,
    );
    if (added?.kind !== 'recurring_added') throw new Error('not added');
    expect(added.entryIds).toHaveLength(1);
    const [fixed, changed, ended, missing] = await desk.apply(
      [
        { tipo: 'corrigir', id: added.entryIds[0], valor: 45 },
        { tipo: 'mudar_recorrente', id: added.item.id, valor: 55 },
        { tipo: 'mudar_recorrente', id: added.item.id, ativo: false },
        { tipo: 'corrigir', id: 'ent_nope', valor: 1 },
      ],
      call,
    );
    expect(fixed).toMatchObject({
      kind: 'entry_changed',
      before: { amountCents: 4000 },
      entry: { amountCents: 4500, category: 'Assinaturas' },
    });
    expect(changed).toMatchObject({ before: { amountCents: 4000 }, item: { amountCents: 5500 } });
    expect(ended).toMatchObject({ before: { active: true }, item: { active: false } });
    expect(missing?.kind).toBe('rejected');
    await finance.view('2027-01', '2027-01-15');
    expect((await finance.snapshot()).entries.map((e) => e.amountCents)).toEqual([4500]);
  });

  it('a deleted or moved recurring entry does not come back', async () => {
    const { finance, desk } = await setup('ok');
    const [added] = await desk.apply(
      [{ tipo: 'recorrente', nome: 'Aluguel', valor: 2000, categoria: 'Moradia', dia: 10 }],
      call,
    );
    if (added?.kind !== 'recurring_added') throw new Error('not added');
    await desk.apply([{ tipo: 'remover', id: added.entryIds[0] }], call);
    await finance.view('2026-12', call.today);
    expect((await finance.snapshot()).entries).toHaveLength(0);
    await finance.view('2027-01', '2027-01-15');
    const [january] = (await finance.snapshot()).entries;
    expect(january?.date).toBe('2027-01-10');
    await desk.apply([{ tipo: 'corrigir', id: january?.id, data: '2026-12-31' }], call);
    await finance.view('2027-01', '2027-01-15');
    expect((await finance.snapshot()).entries.map((e) => e.date)).toEqual(['2026-12-31']);
  });

  it('removes an entry by id and gives it back for the undo', async () => {
    const { finance, desk } = await setup('ok');
    const e = await finance.addEntry({
      date: '2026-12-20',
      kind: 'EXPENSE',
      amountCents: 1000,
      category: 'Lazer',
      description: 'Cinema',
    });
    const ctx = await desk.context(call);
    expect(ctx).toContain(`id ${e.id}`);
    expect(ctx).toContain('Disponível até o salário');
    const [gone, missing] = await desk.apply(
      [
        { tipo: 'remover', id: e.id },
        { tipo: 'remover', id: 'ent_nope' },
      ],
      call,
    );
    expect(gone).toEqual({ kind: 'entry_removed', entry: e });
    expect(missing?.kind).toBe('rejected');
    expect((await finance.snapshot()).entries).toHaveLength(0);
  });

  it('other profiles never act, even if the agent writes actions', async () => {
    const { gateway, finance } = await setup(
      'Certo.\n```json\n{"acoes":[{"tipo":"gasto","valor":10,"categoria":"Mercado"}]}\n```',
    );
    const r = await gateway.turn({ ...call, profileId: 'receptionist' });
    expect(r.actions).toEqual([]);
    expect((await finance.snapshot()).entries).toHaveLength(0);
  });
});
