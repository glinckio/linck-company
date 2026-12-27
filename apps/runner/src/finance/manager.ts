import { JsonStore } from '../json-store.ts';
import type { RunManager } from '../manager.ts';
import type { RunStore } from '../store.ts';
import { FINAL_STATUSES } from '../types.ts';
import {
  type AccountBalance,
  addMonths,
  EXPENSE_CATEGORIES,
  type ExpectedItem,
  emptyBook,
  entriesOf,
  type FinanceBook,
  type FinanceEntry,
  type FinanceNote,
  type FinanceReport,
  INCOME_CATEGORIES,
  materialize,
  newId,
  skipMonth,
  summarize,
  type UsualSpending,
} from './book.ts';
import { forecast } from './forecast.ts';
import { outlook } from './outlook.ts';
import type { EntryInput, ExpectedInput, RecurringInput, UsualInput } from './validate.ts';

export type FinanceError = 'NOT_FOUND' | 'REPORT_RUNNING';

/** What the accountant agent is (the app sends the floor-1 accountant). */
export interface Accountant {
  employeeId: string;
  agentName: string;
}

const MAX_REPORTS = 50;
const MAX_BALANCES = 100;
const MAX_NOTES = 60;

/**
 * The finance book (ADR-0018), one JSON file in `<dataDir>/finance`. Every change goes through
 * one queue so two quick edits never overwrite each other. Recurring items become entries when
 * their day comes (each read and write brings the book up to `today`). The monthly analysis is
 * one read-only run of the accountant on a folder that only holds the month's numbers.
 */
export class FinanceManager {
  private readonly store: JsonStore<FinanceBook>;
  private readonly runs: RunManager;
  private readonly runStore: RunStore;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly reporting = new Map<string, Promise<void>>();

  constructor(dataDir: string, runs: RunManager, runStore: RunStore) {
    this.store = new JsonStore<FinanceBook>(dataDir, 'finance');
    this.runs = runs;
    this.runStore = runStore;
  }

  async load(): Promise<void> {
    await this.store.load();
    if (!this.store.get('book')) await this.store.save(emptyBook());
  }

  /** A report that was running when the runner stopped is closed as failed. */
  async recover(): Promise<number> {
    return this.change((book) => {
      let n = 0;
      for (const r of book.reports) {
        if (r.status !== 'RUNNING') continue;
        r.status = 'FAILED';
        r.error = 'o runner reiniciou durante a análise';
        r.finishedAt = new Date().toISOString();
        n += 1;
      }
      return n;
    });
  }

  private book(): FinanceBook {
    return this.store.get('book') ?? emptyBook();
  }

  /** Runs `fn` on the book in the queue and saves it. */
  private change<T>(fn: (book: FinanceBook) => T): Promise<T> {
    const next = this.queue.then(async () => {
      const book = this.book();
      const result = fn(book);
      await this.store.save(book);
      return result;
    });
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** The month's page: entries, totals vs. the month before, recurring, budgets, reports. */
  async view(month: string, today: string) {
    await this.change((book) => materialize(book, today));
    const book = this.book();
    const used = (kind: 'EXPENSE' | 'INCOME') =>
      book.entries.filter((e) => e.kind === kind).map((e) => e.category);
    return {
      month,
      today,
      summary: summarize(book, month),
      previous: summarize(book, addMonths(month, -1)),
      entries: entriesOf(book, month),
      recurring: [...book.recurring].sort((a, b) => a.dayOfMonth - b.dayOfMonth),
      budgets: book.budgets,
      expected: expectedOf(book),
      usuals: book.usuals ?? [],
      notes: book.notes ?? [],
      outlook: outlook(book, today),
      reports: book.reports.filter((r) => r.month === month),
      forecast: forecast(book, today),
      categories: {
        expense: [...new Set([...EXPENSE_CATEGORIES, ...used('EXPENSE')])],
        income: [...new Set([...INCOME_CATEGORIES, ...used('INCOME')])],
      },
    };
  }

  addEntry(input: EntryInput & { usualId?: string }) {
    return this.change((book) => {
      const entry = {
        id: newId('ent'),
        ...input,
        recurringId: null,
        createdAt: new Date().toISOString(),
      };
      book.entries.push(entry);
      return entry;
    });
  }

  updateEntry(id: string, input: EntryInput) {
    return this.change((book) => {
      const entry = book.entries.find((e) => e.id === id);
      if (!entry) return 'NOT_FOUND' as const;
      if (entry.date.slice(0, 7) !== input.date.slice(0, 7)) skipMonth(book, entry);
      Object.assign(entry, input);
      return entry;
    });
  }

  /** Removes an entry and returns it (for the undo of a call), or null. */
  removeEntry(id: string) {
    return this.change((book) => {
      const entry = book.entries.find((e) => e.id === id) ?? null;
      if (entry) {
        skipMonth(book, entry);
        book.entries = book.entries.filter((e) => e !== entry);
      }
      return entry;
    });
  }

  /** The book after the queue settles (read-only use). */
  async snapshot(): Promise<FinanceBook> {
    await this.queue;
    return structuredClone(this.book());
  }

  async deleteEntry(id: string) {
    return (await this.removeEntry(id)) ? null : ('NOT_FOUND' as const);
  }

  addRecurring(input: RecurringInput, today: string) {
    return this.change((book) => {
      const item = { id: newId('rec'), ...input, createdAt: new Date().toISOString() };
      book.recurring.push(item);
      materialize(book, today);
      return item;
    });
  }

  updateRecurring(id: string, input: RecurringInput, today: string) {
    return this.change((book) => {
      const item = book.recurring.find((r) => r.id === id);
      if (!item) return 'NOT_FOUND' as const;
      Object.assign(item, input);
      materialize(book, today);
      return item;
    });
  }

  /** Removes the item; entries it already made stay (they happened). */
  deleteRecurring(id: string) {
    return this.change((book) => {
      const before = book.recurring.length;
      book.recurring = book.recurring.filter((r) => r.id !== id);
      return book.recurring.length < before ? null : ('NOT_FOUND' as const);
    });
  }

  /** Creates it, or replaces the one with `id`. `before`: how it was (for the undo). */
  setUsual(input: UsualInput, id?: string) {
    return this.change(
      (book): { before: UsualSpending | null; item: UsualSpending } | 'NOT_FOUND' => {
        const before = book.usuals?.find((u) => u.id === id) ?? null;
        if (id && !before) return 'NOT_FOUND';
        const item = before
          ? { ...before, ...input }
          : { id: newId('usu'), ...input, createdAt: new Date().toISOString() };
        book.usuals = before
          ? (book.usuals ?? []).map((u) => (u.id === id ? item : u))
          : [...(book.usuals ?? []), item];
        return { before, item };
      },
    );
  }

  removeUsual(id: string) {
    return this.change((book) => {
      const item = book.usuals?.find((u) => u.id === id) ?? null;
      if (item) book.usuals = book.usuals?.filter((u) => u !== item) ?? [];
      return item;
    });
  }

  addNote(text: string) {
    return this.change((book): FinanceNote => {
      const note = { id: newId('note'), text, createdAt: new Date().toISOString() };
      book.notes = [...(book.notes ?? []), note].slice(-MAX_NOTES);
      return note;
    });
  }

  removeNote(id: string) {
    return this.change((book) => {
      const note = book.notes?.find((n) => n.id === id) ?? null;
      if (note) book.notes = book.notes?.filter((n) => n !== note) ?? [];
      return note;
    });
  }

  addExpected(input: ExpectedInput) {
    return this.change((book): ExpectedItem => {
      const item = { id: newId('exp'), ...input, createdAt: new Date().toISOString() };
      book.expected = [...(book.expected ?? []), item];
      return item;
    });
  }

  updateExpected(id: string, input: ExpectedInput) {
    return this.change((book) => {
      const item = book.expected?.find((x) => x.id === id);
      if (!item) return 'NOT_FOUND' as const;
      return { ...Object.assign(item, input) };
    });
  }

  /** It will not happen. Returns what was removed (for the undo), or null. */
  removeExpected(id: string) {
    return this.change((book) => {
      const item = book.expected?.find((x) => x.id === id) ?? null;
      if (item) book.expected = book.expected?.filter((x) => x !== item) ?? [];
      return item;
    });
  }

  /** It happened: becomes an entry, with the real amount when it was another. */
  confirmExpected(id: string, date: string, amountCents?: number) {
    return this.change((book): { item: ExpectedItem; entry: FinanceEntry } | 'NOT_FOUND' => {
      const item = book.expected?.find((x) => x.id === id);
      if (!item) return 'NOT_FOUND';
      const entry = {
        id: newId('ent'),
        date,
        kind: item.kind,
        amountCents: amountCents ?? item.amountCents,
        category: item.category,
        description: item.description,
        recurringId: null,
        createdAt: new Date().toISOString(),
      };
      book.entries.push(entry);
      book.expected = book.expected?.filter((x) => x !== item) ?? [];
      return { item, entry };
    });
  }

  /** The account balance as of now: what is already entered for today is part of it. */
  setBalance(amountCents: number, today: string) {
    return this.change((book): AccountBalance => {
      materialize(book, today);
      const balance = {
        id: newId('bal'),
        date: today,
        amountCents,
        includedIds: book.entries.filter((e) => e.date === today).map((e) => e.id),
        createdAt: new Date().toISOString(),
      };
      book.balances = [...(book.balances ?? []), balance].slice(-MAX_BALANCES);
      return balance;
    });
  }

  /** Takes one back (undo): the one before it counts again. */
  deleteBalance(id: string) {
    return this.change((book) => {
      const before = book.balances ?? [];
      book.balances = before.filter((b) => b.id !== id);
      return book.balances.length < before.length ? null : ('NOT_FOUND' as const);
    });
  }

  setBudget(category: string, monthlyCents: number) {
    return this.change((book) => {
      if (monthlyCents === 0) delete book.budgets[category];
      else book.budgets[category] = monthlyCents;
      return book.budgets;
    });
  }

  /** Asks the accountant for the month's analysis; one at a time. */
  async startReport(
    month: string,
    today: string,
    accountant: Accountant,
  ): Promise<FinanceReport | FinanceError> {
    const page = await this.view(month, today);
    const report = await this.change((book): FinanceReport | FinanceError => {
      if (book.reports.some((r) => r.status === 'RUNNING')) return 'REPORT_RUNNING';
      const r: FinanceReport = {
        id: newId('rep'),
        month,
        status: 'RUNNING',
        runId: null,
        agentName: accountant.agentName,
        document: null,
        error: null,
        costUsd: null,
        createdAt: new Date().toISOString(),
        finishedAt: null,
      };
      book.reports.unshift(r);
      book.reports = book.reports.slice(0, MAX_REPORTS);
      return r;
    });
    if (typeof report === 'string') return report;
    const data = {
      mes: month,
      hoje: today,
      moeda: 'BRL (valores em centavos)',
      saldoEmContaHoje: page.forecast.accountCents,
      resumoDoMes: page.summary,
      mesAnterior: page.previous,
      lancamentos: page.entries.map(({ date, kind, amountCents, category, description }) => ({
        date,
        kind,
        amountCents,
        category,
        description,
      })),
      recorrentes: page.recurring
        .filter((r) => r.active)
        .map(({ name, kind, amountCents, category, dayOfMonth }) => ({
          name,
          kind,
          amountCents,
          category,
          dayOfMonth,
        })),
      previstosAindaNaoConfirmados: page.expected.map(
        ({ kind, amountCents, category, description, date }) => ({
          kind,
          amountCents,
          category,
          description,
          date,
        }),
      ),
      gastosDeCostumePorMes: page.usuals.map(({ name, category, monthlyCents }) => ({
        name,
        category,
        monthlyCents,
      })),
      proximosMeses: page.outlook,
      oQueEleContou: page.notes.map((n) => n.text),
      orcamentos: page.budgets,
      agentesDeIA: this.agentSpend(month),
    };
    const job = this.runReport(report.id, accountant, JSON.stringify(data, null, 2));
    this.reporting.set(report.id, job);
    return report;
  }

  /** Resolves when the report is done (tests). */
  async idle(reportId: string): Promise<FinanceReport | undefined> {
    await this.reporting.get(reportId);
    await this.queue;
    return this.book().reports.find((r) => r.id === reportId);
  }

  /** The agents' estimated spend in the month (US$, API price; not billed by the subscription). */
  private agentSpend(month: string) {
    let runs = 0;
    let costUsd = 0;
    for (const run of this.runStore.list()) {
      if (!FINAL_STATUSES.includes(run.status) || run.finishedAt?.slice(0, 7) !== month) continue;
      runs += 1;
      costUsd += run.result?.costUsd ?? 0;
    }
    return {
      execucoes: runs,
      custoEstimadoUsd: Math.round(costUsd * 100) / 100,
      observacao: 'estimativa a preço de API; a assinatura do Claude não cobra por token',
    };
  }

  private async runReport(id: string, who: Accountant, data: string): Promise<void> {
    const finish = (patch: Partial<FinanceReport>) =>
      this.change((book) => {
        const r = book.reports.find((x) => x.id === id);
        if (r) Object.assign(r, { finishedAt: new Date().toISOString(), ...patch });
      });
    try {
      const run = await this.runs.submit({
        floorId: 'floor.1',
        repository: null,
        files: { 'financas.json': data },
        label: 'Análise financeira do mês',
        employeeId: who.employeeId,
        agentName: who.agentName,
        role: 'ACCOUNTANT',
        prompt: REPORT_PROMPT,
        systemPrompt: systemPrompt(who.agentName),
        allowedTools: ['Read'],
        push: false,
        timeoutMinutes: 15,
      });
      await this.change((book) => {
        const r = book.reports.find((x) => x.id === id);
        if (r) r.runId = run.id;
      });
      const done = await this.runs.waitFinal(run.id);
      if (done?.status === 'SUCCEEDED') {
        await finish({
          status: 'DONE',
          document: (done.result?.summary ?? '').slice(0, 30_000),
          costUsd: done.result?.costUsd ?? null,
        });
      } else {
        await finish({
          status: 'FAILED',
          error: done?.error ?? done?.status ?? 'execução perdida',
          costUsd: done?.result?.costUsd ?? null,
        });
      }
    } catch (e) {
      await finish({ status: 'FAILED', error: e instanceof Error ? e.message : String(e) });
    }
  }
}

/** Soonest first; those with no day last. */
export const expectedOf = (book: FinanceBook) =>
  [...(book.expected ?? [])].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));

function systemPrompt(name: string): string {
  return `Você é ${name}, contador de uma equipe de agentes de IA que trabalha para o diretor Gabriel Linck. Você cuida das finanças pessoais dele.

Regras:
- Escreva em português do Brasil, direto e claro.
- Use só os números do arquivo; não invente valores nem lançamentos.
- Valores em R$ com vírgula (ex.: R$ 1.234,56). O arquivo traz centavos: divida por 100.
- Não altere arquivos.
- Você não é consultor de investimentos: não recomende produtos financeiros.`;
}

const REPORT_PROMPT = `Leia o arquivo financas.json (as finanças do diretor no mês) e escreva a análise do mês.

Entregue em Markdown, com estas seções:
## Resumo
Receitas, gastos e saldo do mês; comparação com o mês anterior.
## Para onde foi o dinheiro
As categorias que mais pesaram e o que chama atenção nelas.
## Alertas
Categorias acima do orçamento (ou perto, acima de 80%), recorrentes que somam muito, gastos fora do padrão. Se não houver, diga.
## Sugestões
Até 5 ações práticas para o próximo mês (cortar, renegociar, definir orçamento onde não há).
## Agentes de IA
O uso estimado dos agentes no mês (é só referência: a assinatura não cobra por token).`;
