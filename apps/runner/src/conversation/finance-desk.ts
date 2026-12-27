import type { ExpectedItem, FinanceEntry } from '../finance/book.ts';
import { type Forecast, forecast } from '../finance/forecast.ts';
import { expectedOf, type FinanceManager } from '../finance/manager.ts';
import type { OutlookMonth } from '../finance/outlook.ts';
import {
  validateBalance,
  validateEntry,
  validateExpected,
  validateNote,
  validateRecurring,
  validateUsual,
} from '../finance/validate.ts';
import type { TurnAction, TurnDesk } from './desk.ts';
import type { TurnRequest } from './validate.ts';

/**
 * Marcos on the phone (ADR-0021): the runner gives him the book (it never comes from the
 * browser) and applies what he says he did — the director asked for no confirmation step.
 * Every change comes back to the call with an undo.
 */

/** The director may dictate a whole month at once. */
export const MAX_FINANCE_ACTIONS = 20;

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const reais = (cents: number) => brl.format(cents / 100);

const STATUS: Record<Forecast['status'], string> = {
  ok: 'no ritmo atual, o dinheiro chega até lá',
  tight: 'no ritmo atual, NÃO chega até lá: precisa segurar os gastos',
  over: 'falta dinheiro para cobrir o que está previsto até lá',
};

export function forecastText(f: Forecast): string {
  const until =
    f.basis === 'salary'
      ? `próximo salário em ${f.nextPayday}`
      : `fim do mês (nenhum salário recorrente cadastrado; ciclo = mês)`;
  return [
    f.accountCents === null
      ? 'Saldo em conta: ele ainda não informou (as contas abaixo usam só o que foi lançado no ciclo).'
      : `Saldo em conta hoje: ${reais(f.accountCents)} (o último que ele informou, atualizado pelos lançamentos feitos depois).`,
    `Ciclo desde ${f.cycleStart}; ${until}; faltam ${f.daysLeft} dia(s), contando hoje.`,
    `Entrou no ciclo: ${reais(f.incomeCents)}. Gasto no ciclo: ${reais(f.spentCents)}.`,
    `Planejado com data futura antes do salário: gastos ${reais(f.plannedExpenseCents)}, receitas ${reais(f.plannedIncomeCents)}.`,
    `Recorrentes ainda a pagar antes do salário: ${reais(f.pendingExpenseCents)}` +
      (f.pendingIncomeCents ? `; a receber: ${reais(f.pendingIncomeCents)}.` : '.'),
    `Gastos de costume que ainda devem vir antes do salário (reservados): ${reais(f.usualCents)}.`,
    `Disponível até o salário (já descontados o planejado, os recorrentes e os costumes): ${reais(f.availableCents)}.`,
    `Pode gastar por dia: ${reais(f.perDayCents)}; por semana: ${reais(f.perWeekCents)}.`,
    `Média diária de gastos avulsos no ciclo: ${reais(f.avgDailyCents)}; nesse ritmo o resto do ciclo custaria ${reais(f.projectedCents)}.`,
    `Situação: ${STATUS[f.status]}.`,
    ...(f.expectedIncomeCents || f.expectedExpenseCents
      ? [
          `Previsto até o salário, ainda não confirmado (fora das contas acima): a entrar ${reais(f.expectedIncomeCents)}, a gastar ${reais(f.expectedExpenseCents)}.`,
          `Se todo o previsto acontecer: disponível ${reais(f.ifExpectedCents)}, ou ${reais(f.ifExpectedPerDayCents)} por dia.`,
        ]
      : []),
  ].join('\n');
}

const pick = (o: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined) return o[k];
  return undefined;
};

const outlookLine = (m: OutlookMonth) =>
  `- ${m.month}: entra ${reais(m.incomeCents)}; contas ${reais(m.fixedCents)}; planejado ${reais(m.plannedCents)}; costumes ${reais(m.usualCents)}; sobra do mês ${reais(m.leftCents)}` +
  (m.endCents === null ? '' : `; dinheiro no fim do mês ${reais(m.endCents)}`) +
  (m.expectedIncomeCents || m.expectedExpenseCents
    ? `; previsto não confirmado: +${reais(m.expectedIncomeCents)} e -${reais(m.expectedExpenseCents)}`
    : '') +
  (m.endIfExpectedCents === null || m.endIfExpectedCents === m.endCents
    ? ''
    : `; no fim do mês se os previstos acontecerem ${reais(m.endIfExpectedCents)}`);

const PERIOD: Record<string, string> = { mes: 'month', semana: 'week', dia: 'day' };

const NO_EXPECTED: TurnAction = { kind: 'rejected', reason: 'previsto não encontrado' };

const expectedLine = (x: ExpectedItem, today: string) =>
  `- id ${x.id} · ${x.date ?? 'sem data'}${x.date !== null && x.date < today ? ' (JÁ PASSOU: aconteceu?)' : ''} · ${x.kind === 'INCOME' ? 'receita' : 'gasto'} ${reais(x.amountCents)} · ${x.category}${x.description ? ` · ${x.description}` : ''}`;

export class FinanceDesk implements TurnDesk {
  private readonly finance: FinanceManager;

  constructor(finance: FinanceManager) {
    this.finance = finance;
  }

  async context({ today }: TurnRequest): Promise<string> {
    const view = await this.finance.view(today.slice(0, 7), today);
    const book = await this.finance.snapshot();
    const f = forecast(book, today);
    const s = view.summary;
    const line = (e: FinanceEntry) =>
      `- id ${e.id} · ${e.date} · ${e.kind === 'INCOME' ? 'receita' : 'gasto'} ${reais(e.amountCents)} · ${e.category}${e.description ? ` · ${e.description}` : ''}${e.recurringId ? ' (recorrente)' : ''}`;
    const byDate = [...book.entries].sort((a, b) =>
      a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date),
    );
    const planned = byDate.filter((e) => e.date > today).slice(0, 30);
    const recent = byDate
      .filter((e) => e.date <= today)
      .slice(-30)
      .reverse();
    const before = new Map(view.previous.byCategory.map((c) => [c.category, c.spentCents]));
    const now = new Map(s.byCategory.map((c) => [c.category, c.spentCents]));
    const byCategory = [...new Set([...now.keys(), ...before.keys()])].map(
      (c) => `- ${c}: ${reais(now.get(c) ?? 0)} / ${reais(before.get(c) ?? 0)}`,
    );
    const expected = expectedOf(book)
      .slice(0, 30)
      .map((x) => expectedLine(x, today));
    const recurring = view.recurring
      .filter((r) => r.active)
      .map(
        (r) =>
          `- id ${r.id} · ${r.name}: ${r.kind === 'INCOME' ? 'receita' : 'gasto'} ${reais(r.amountCents)} todo dia ${r.dayOfMonth} (${r.category})`,
      );
    const budgets = s.byCategory
      .filter((c) => c.budgetCents !== null)
      .map((c) => `- ${c.category}: ${reais(c.spentCents)} de ${reais(c.budgetCents ?? 0)}`);
    return [
      `Hoje: ${today}.`,
      `## Até o próximo salário (calculado pelo sistema; use estes números)\n${forecastText(f)}`,
      `## Mês ${s.month} (inclui o planejado do mês)\nReceitas ${reais(s.incomeCents)}, gastos ${reais(s.expenseCents)}, receitas menos gastos ${reais(s.balanceCents)}.`,
      `## Mês anterior inteiro (${view.previous.month}), para comparar\nReceitas ${reais(view.previous.incomeCents)}, gastos ${reais(view.previous.expenseCents)}.`,
      `## Gastos por categoria: neste mês / no mês anterior inteiro\n${byCategory.join('\n') || 'Nada ainda.'}`,
      `## Projeção (calculada pelo sistema; o 1º é o que falta deste mês)\n${view.outlook.map(outlookLine).join('\n')}\nNão inclui gastos avulsos que ele não contou nem previstos sem data.`,
      `## Gastos de costume por mês\n${view.usuals.map((u) => `- id ${u.id} · ${u.name}: ${reais(u.monthlyCents)} (${u.category})`).join('\n') || 'Ele ainda não contou nenhum.'}`,
      `## O que ele já contou (memória)\n${view.notes.map((n) => `- id ${n.id} · ${n.createdAt.slice(0, 10)} · ${n.text}`).join('\n') || 'Nada ainda.'}`,
      budgets.length ? `## Orçamentos\n${budgets.join('\n')}` : '## Orçamentos\nNenhum.',
      recurring.length
        ? `## Recorrentes ativos\n${recurring.join('\n')}`
        : '## Recorrentes\nNenhum.',
      planned.length
        ? `## Planejado (datas futuras, inclusive depois do salário)\n${planned.map(line).join('\n')}`
        : '## Planejado (datas futuras)\nNada.',
      expected.length
        ? `## Previsto (ainda não confirmado)\n${expected.join('\n')}`
        : '## Previsto (ainda não confirmado)\nNada.',
      recent.length
        ? `## Lançamentos recentes (mais novos primeiro)\n${recent.map(line).join('\n')}`
        : '## Lançamentos recentes\nNenhum.',
      `## Categorias\nGastos: ${view.categories.expense.join(', ')}.\nReceitas: ${view.categories.income.join(', ')}.`,
    ].join('\n\n');
  }

  async apply(actions: unknown[], { today }: TurnRequest): Promise<TurnAction[]> {
    const done: TurnAction[] = [];
    for (const raw of actions.slice(0, MAX_FINANCE_ACTIONS)) {
      done.push(await this.one(raw, today));
    }
    const left = actions.length - MAX_FINANCE_ACTIONS;
    if (left > 0) {
      done.push({
        kind: 'rejected',
        reason: `${left} item(ns) além do limite de ${MAX_FINANCE_ACTIONS} por fala; repita os que faltaram`,
      });
    }
    return done;
  }

  private async one(raw: unknown, today: string): Promise<TurnAction> {
    if (typeof raw !== 'object' || raw === null) return { kind: 'rejected', reason: 'ação vazia' };
    const a = raw as Record<string, unknown>;
    if (a.tipo === 'gasto' || a.tipo === 'receita') {
      const v = validateEntry({
        date: pick(a, 'data') ?? today,
        kind: a.tipo === 'gasto' ? 'EXPENSE' : 'INCOME',
        amount: pick(a, 'valor'),
        category: pick(a, 'categoria'),
        description: pick(a, 'descricao') ?? '',
      });
      if (!v.ok) return { kind: 'rejected', reason: `lançamento não feito (${v.error})` };
      // Money that has not arrived is never counted as received, whatever it was called.
      if (v.value.kind === 'INCOME' && v.value.date > today) {
        return { kind: 'expected_added', item: await this.finance.addExpected(v.value) };
      }
      const usual = (await this.finance.snapshot()).usuals?.find((u) => u.id === a.costume);
      const entry = await this.finance.addEntry({
        ...v.value,
        ...(usual && v.value.kind === 'EXPENSE' ? { usualId: usual.id } : {}),
      });
      return { kind: 'entry_added', entry };
    }
    if (a.tipo === 'previsto') {
      const v = validateExpected({
        date: pick(a, 'data'),
        kind: pick(a, 'natureza') === 'gasto' ? 'EXPENSE' : 'INCOME',
        amount: pick(a, 'valor'),
        category: pick(a, 'categoria'),
        description: pick(a, 'descricao') ?? '',
      });
      if (!v.ok) return { kind: 'rejected', reason: `previsto não anotado (${v.error})` };
      return { kind: 'expected_added', item: await this.finance.addExpected(v.value) };
    }
    if (a.tipo === 'costume') return this.setUsual(a);
    if (a.tipo === 'remover_costume') {
      const item = await this.finance.removeUsual(typeof a.id === 'string' ? a.id : '');
      return item
        ? { kind: 'usual_removed', item }
        : { kind: 'rejected', reason: 'gasto de costume não encontrado' };
    }
    if (a.tipo === 'lembrar') {
      const v = validateNote({ text: a.texto });
      if (!v.ok) return { kind: 'rejected', reason: `não anotado (${v.error})` };
      return { kind: 'note_added', note: await this.finance.addNote(v.value) };
    }
    if (a.tipo === 'esquecer') {
      const note = await this.finance.removeNote(typeof a.id === 'string' ? a.id : '');
      return note
        ? { kind: 'note_removed', note }
        : { kind: 'rejected', reason: 'anotação não encontrada' };
    }
    if (a.tipo === 'mudar_previsto') return this.changeExpected(a);
    if (a.tipo === 'aconteceu') return this.confirmExpected(a, today);
    if (a.tipo === 'nao_aconteceu') {
      const item = await this.finance.removeExpected(typeof a.id === 'string' ? a.id : '');
      return item ? { kind: 'expected_dropped', item } : NO_EXPECTED;
    }
    if (a.tipo === 'saldo') {
      const v = validateBalance({ amount: pick(a, 'valor') });
      if (!v.ok) return { kind: 'rejected', reason: `saldo não anotado (${v.error})` };
      return { kind: 'balance_set', balance: await this.finance.setBalance(v.value, today) };
    }
    if (a.tipo === 'corrigir') return this.changeEntry(a);
    if (a.tipo === 'mudar_recorrente') return this.changeRecurring(a, today);
    if (a.tipo === 'remover') {
      const id = typeof a.id === 'string' ? a.id : '';
      const removed = await this.finance.removeEntry(id);
      return removed
        ? { kind: 'entry_removed', entry: removed }
        : { kind: 'rejected', reason: 'lançamento para apagar não encontrado' };
    }
    if (a.tipo === 'recorrente') {
      const kind = pick(a, 'natureza') === 'receita' ? 'INCOME' : 'EXPENSE';
      const v = validateRecurring(
        {
          name: pick(a, 'nome'),
          kind,
          amount: pick(a, 'valor'),
          category: pick(a, 'categoria'),
          dayOfMonth: pick(a, 'dia'),
          startMonth: pick(a, 'inicio'),
        },
        today.slice(0, 7),
      );
      if (!v.ok) return { kind: 'rejected', reason: `recorrente não criado (${v.error})` };
      const item = await this.finance.addRecurring(v.value, today);
      const { entries } = await this.finance.snapshot();
      const entryIds = entries.filter((e) => e.recurringId === item.id).map((e) => e.id);
      return { kind: 'recurring_added', item, entryIds };
    }
    return { kind: 'rejected', reason: 'ação desconhecida' };
  }

  /** New usual spending, or a change to the one with the given id. */
  private async setUsual(a: Record<string, unknown>): Promise<TurnAction> {
    const id = typeof a.id === 'string' ? a.id : undefined;
    const before = id
      ? (await this.finance.snapshot()).usuals?.find((u) => u.id === id)
      : undefined;
    const per = a.valor === undefined && before ? 'mes' : (a.por ?? 'mes');
    const v = validateUsual({
      name: pick(a, 'nome') ?? before?.name,
      category: pick(a, 'categoria') ?? before?.category,
      amount: pick(a, 'valor') ?? (before ? before.monthlyCents / 100 : undefined),
      per: PERIOD[String(per)] ?? 'desconhecido',
    });
    if (!v.ok) return { kind: 'rejected', reason: `gasto de costume não anotado (${v.error})` };
    const done = await this.finance.setUsual(v.value, id);
    return done === 'NOT_FOUND'
      ? { kind: 'rejected', reason: 'gasto de costume não encontrado' }
      : { kind: 'usual_set', ...done };
  }

  private async expectedItem(id: unknown): Promise<ExpectedItem | undefined> {
    return (await this.finance.snapshot()).expected?.find((x) => x.id === id);
  }

  private async changeExpected(a: Record<string, unknown>): Promise<TurnAction> {
    const before = await this.expectedItem(a.id);
    if (!before) return NO_EXPECTED;
    const v = validateExpected({
      date: a.data === undefined ? before.date : a.data,
      kind: before.kind,
      amount: pick(a, 'valor') ?? before.amountCents / 100,
      category: pick(a, 'categoria') ?? before.category,
      description: pick(a, 'descricao') ?? before.description,
    });
    if (!v.ok) return { kind: 'rejected', reason: `previsto não mudado (${v.error})` };
    const item = await this.finance.updateExpected(before.id, v.value);
    return item === 'NOT_FOUND' ? NO_EXPECTED : { kind: 'expected_changed', before, item };
  }

  /** It came (or was spent), maybe with another amount or on another day. */
  private async confirmExpected(a: Record<string, unknown>, today: string): Promise<TurnAction> {
    const item = await this.expectedItem(a.id);
    if (!item) return NO_EXPECTED;
    const v = validateEntry({
      date: pick(a, 'data') ?? today,
      kind: item.kind,
      amount: pick(a, 'valor') ?? item.amountCents / 100,
      category: item.category,
      description: item.description,
    });
    if (!v.ok) return { kind: 'rejected', reason: `previsto não confirmado (${v.error})` };
    if (v.value.date > today) {
      return { kind: 'rejected', reason: 'previsto não confirmado: a data ainda não chegou' };
    }
    const done = await this.finance.confirmExpected(item.id, v.value.date, v.value.amountCents);
    return done === 'NOT_FOUND' ? NO_EXPECTED : { kind: 'expected_confirmed', ...done };
  }

  /** Only the fields he mentions change. */
  private async changeEntry(a: Record<string, unknown>): Promise<TurnAction> {
    const before = (await this.finance.snapshot()).entries.find((e) => e.id === a.id);
    if (!before) return { kind: 'rejected', reason: 'lançamento para corrigir não encontrado' };
    const v = validateEntry({
      date: pick(a, 'data') ?? before.date,
      kind: before.kind,
      amount: pick(a, 'valor') ?? before.amountCents / 100,
      category: pick(a, 'categoria') ?? before.category,
      description: pick(a, 'descricao') ?? before.description,
    });
    if (!v.ok) return { kind: 'rejected', reason: `correção não feita (${v.error})` };
    const entry = await this.finance.updateEntry(before.id, v.value);
    return entry === 'NOT_FOUND'
      ? { kind: 'rejected', reason: 'lançamento para corrigir não encontrado' }
      : { kind: 'entry_changed', before, entry: { ...entry } };
  }

  /** New amount or day from now on, or the end of it; entries already made stay as they are. */
  private async changeRecurring(a: Record<string, unknown>, today: string): Promise<TurnAction> {
    const before = (await this.finance.snapshot()).recurring.find((r) => r.id === a.id);
    if (!before) return { kind: 'rejected', reason: 'recorrente para mudar não encontrado' };
    const v = validateRecurring(
      {
        name: pick(a, 'nome') ?? before.name,
        kind: before.kind,
        amount: pick(a, 'valor') ?? before.amountCents / 100,
        category: pick(a, 'categoria') ?? before.category,
        dayOfMonth: pick(a, 'dia') ?? before.dayOfMonth,
        active: pick(a, 'ativo') ?? before.active,
        startMonth: before.startMonth,
      },
      today.slice(0, 7),
    );
    if (!v.ok) return { kind: 'rejected', reason: `recorrente não mudado (${v.error})` };
    const item = await this.finance.updateRecurring(before.id, v.value, today);
    return item === 'NOT_FOUND'
      ? { kind: 'rejected', reason: 'recorrente para mudar não encontrado' }
      : { kind: 'recurring_changed', before, item: { ...item } };
  }
}
