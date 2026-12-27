import { randomUUID } from 'node:crypto';

/**
 * The director's personal finances (ADR-0018): entries typed by hand, monthly recurring items
 * that become entries on their day, and a monthly budget per category. Money is in centavos
 * (BRL, integers). Pure functions here; the store and the routes are elsewhere.
 */
export type EntryKind = 'EXPENSE' | 'INCOME';

export interface FinanceEntry {
  id: string;
  /** `YYYY-MM-DD`, the director's local day. */
  date: string;
  kind: EntryKind;
  amountCents: number;
  category: string;
  description: string;
  /** Set when a recurring item created it. */
  recurringId: string | null;
  /** The usual spending it is part of, if any. */
  usualId?: string;
  createdAt: string;
}

export interface RecurringItem {
  id: string;
  name: string;
  kind: EntryKind;
  amountCents: number;
  category: string;
  /** 1–28, so every month has it. */
  dayOfMonth: number;
  active: boolean;
  /** First month it applies (`YYYY-MM`). */
  startMonth: string;
  /** Months whose entry was deleted or moved away: it is not created again. */
  skippedMonths?: string[];
  createdAt: string;
}

export interface FinanceReport {
  id: string;
  month: string;
  status: 'RUNNING' | 'DONE' | 'FAILED';
  runId: string | null;
  agentName: string;
  /** Marcos's analysis (Markdown). */
  document: string | null;
  error: string | null;
  costUsd: number | null;
  createdAt: string;
  finishedAt: string | null;
}

/** What the director said he had in his account on a day. May be negative (overdraft). */
export interface AccountBalance {
  id: string;
  date: string;
  amountCents: number;
  /** Entries of that same day already reflected in the amount. */
  includedIds: string[];
  createdAt: string;
}

/**
 * Money the director expects but does not have (or owe) yet. Never part of the balance or of
 * the month: it becomes an entry when he says it happened, or goes away when it will not.
 */
export interface ExpectedItem {
  id: string;
  kind: EntryKind;
  amountCents: number;
  category: string;
  description: string;
  /** Day he expects it; null when he does not know. */
  date: string | null;
  createdAt: string;
}

/**
 * What he usually spends in a month on something bought now and then (diapers, volleyball).
 * It has no day and makes no entries: the forecast sets the money aside.
 */
export interface UsualSpending {
  id: string;
  name: string;
  category: string;
  monthlyCents: number;
  createdAt: string;
}

/** A fact worth remembering between calls ("beach in January, 5 days, 3 people"). */
export interface FinanceNote {
  id: string;
  text: string;
  createdAt: string;
}

export interface FinanceBook {
  id: 'book';
  entries: FinanceEntry[];
  recurring: RecurringItem[];
  /** Monthly limit per expense category, in centavos. */
  budgets: Record<string, number>;
  reports: FinanceReport[];
  /** Oldest first; the last one counts. Missing in books from before it existed. */
  balances?: AccountBalance[];
  /** Missing in books from before it existed. */
  expected?: ExpectedItem[];
  usuals?: UsualSpending[];
  notes?: FinanceNote[];
  createdAt: string;
  updatedAt: string;
}

export const EXPENSE_CATEGORIES = [
  'Moradia',
  'Alimentação',
  'Transporte',
  'Saúde',
  'Lazer',
  'Assinaturas',
  'Ferramentas e IA',
  'Educação',
  'Impostos',
  'Outros',
];
export const INCOME_CATEGORIES = ['Salário', 'Freela', 'Rendimentos', 'Outros'];

export const MAX_CENTS = 1_000_000_000; // R$ 10 milhões

export function emptyBook(now = new Date().toISOString()): FinanceBook {
  return {
    id: 'book',
    entries: [],
    recurring: [],
    budgets: {},
    reports: [],
    createdAt: now,
    updatedAt: now,
  };
}

export const newId = (prefix: string) => `${prefix}_${randomUUID().slice(0, 12)}`;

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DAY = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const isMonth = (v: unknown): v is string => typeof v === 'string' && MONTH.test(v);

export function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !DAY.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** Reais (number from the form, up to 2 decimals) → centavos, or null when invalid. */
export function toCents(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null;
  const cents = Math.round(v * 100);
  if (Math.abs(cents - v * 100) > 1e-6 || cents > MAX_CENTS) return null;
  return cents;
}

/** The item's entry of `month` exists, or was deleted on purpose. */
export const isSettled = (book: FinanceBook, item: RecurringItem, month: string) =>
  (item.skippedMonths ?? []).includes(month) ||
  book.entries.some((e) => e.recurringId === item.id && e.date.slice(0, 7) === month);

/** The director removed (or moved to another month) this entry: do not create it again. */
export function skipMonth(book: FinanceBook, entry: FinanceEntry): void {
  const item = book.recurring.find((r) => r.id === entry.recurringId);
  if (!item) return;
  item.skippedMonths = [...new Set([...(item.skippedMonths ?? []), entry.date.slice(0, 7)])];
}

/**
 * Creates the entries of recurring items whose day has come (up to `today`, `YYYY-MM-DD`).
 * Idempotent: one entry per item and month. Returns how many were created.
 */
export function materialize(book: FinanceBook, today: string): number {
  const thisMonth = today.slice(0, 7);
  const day = Number(today.slice(8, 10));
  let created = 0;
  for (const item of book.recurring) {
    if (!item.active) continue;
    for (let month = item.startMonth; month <= thisMonth; month = addMonths(month, 1)) {
      if (month === thisMonth && item.dayOfMonth > day) break;
      if (isSettled(book, item, month)) continue;
      book.entries.push({
        id: newId('ent'),
        date: `${month}-${String(item.dayOfMonth).padStart(2, '0')}`,
        kind: item.kind,
        amountCents: item.amountCents,
        category: item.category,
        description: item.name,
        recurringId: item.id,
        createdAt: new Date().toISOString(),
      });
      created += 1;
    }
  }
  return created;
}

/**
 * Money in the account on `today`: the last amount he gave, plus and minus what was entered
 * after it. Older entries are already in that amount; future ones have not happened. Null when
 * he never gave one.
 */
export function accountBalance(book: FinanceBook, today: string): number | null {
  const last = book.balances?.at(-1);
  if (!last) return null;
  const included = new Set(last.includedIds);
  let cents = last.amountCents;
  for (const e of book.entries) {
    if (e.date > today || e.date < last.date) continue;
    if (e.date === last.date && included.has(e.id)) continue;
    cents += e.kind === 'INCOME' ? e.amountCents : -e.amountCents;
  }
  return cents;
}

/**
 * How much of a usual spending is still to come between `from` and `until` (exclusive): never
 * more than what is left of the month's amount, nor than the share of the days left.
 */
export function usualLeft(
  book: FinanceBook,
  usual: UsualSpending,
  from: string,
  until: string,
  daysLeft: number,
  days: number,
): number {
  const spent = book.entries
    .filter((e) => e.usualId === usual.id && e.date >= from && e.date < until)
    .reduce((t, e) => t + e.amountCents, 0);
  const share = Math.round((usual.monthlyCents * Math.min(daysLeft, days)) / days);
  return Math.max(0, Math.min(usual.monthlyCents - spent, share));
}

export interface MonthSummary {
  month: string;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  /** Expense categories (and budgeted ones), most spent first. */
  byCategory: Array<{ category: string; spentCents: number; budgetCents: number | null }>;
}

export function summarize(book: FinanceBook, month: string): MonthSummary {
  let incomeCents = 0;
  let expenseCents = 0;
  const spent = new Map<string, number>();
  for (const e of book.entries) {
    if (e.date.slice(0, 7) !== month) continue;
    if (e.kind === 'INCOME') incomeCents += e.amountCents;
    else {
      expenseCents += e.amountCents;
      spent.set(e.category, (spent.get(e.category) ?? 0) + e.amountCents);
    }
  }
  for (const category of Object.keys(book.budgets)) {
    if (!spent.has(category)) spent.set(category, 0);
  }
  const byCategory = [...spent.entries()]
    .map(([category, spentCents]) => ({
      category,
      spentCents,
      budgetCents: book.budgets[category] ?? null,
    }))
    .sort((a, b) => b.spentCents - a.spentCents || a.category.localeCompare(b.category));
  return {
    month,
    incomeCents,
    expenseCents,
    balanceCents: incomeCents - expenseCents,
    byCategory,
  };
}

export const entriesOf = (book: FinanceBook, month: string) =>
  book.entries
    .filter((e) => e.date.slice(0, 7) === month)
    .sort((a, b) =>
      a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1,
    );
