import { type EntryKind, isDay, isMonth, MAX_CENTS, toCents } from './book.ts';

type Fail = { ok: false; error: string };
const fail = (field: string): Fail => ({ ok: false, error: `campo inválido: ${field}` });
const obj = (body: unknown) =>
  (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;

const KINDS: readonly EntryKind[] = ['EXPENSE', 'INCOME'];
const isKind = (v: unknown): v is EntryKind => KINDS.includes(v as EntryKind);

function text(v: unknown, min: number, max: number): string | null {
  if (typeof v !== 'string') return min === 0 && v === undefined ? '' : null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t.length >= min && t.length <= max ? t : null;
}

export interface EntryInput {
  date: string;
  kind: EntryKind;
  amountCents: number;
  category: string;
  description: string;
}

/** An entry typed by the director: date, kind, amount in reais, category, description. */
export function validateEntry(body: unknown): { ok: true; value: EntryInput } | Fail {
  const b = obj(body);
  if (!isDay(b.date)) return fail('date');
  if (!isKind(b.kind)) return fail('kind');
  const amountCents = toCents(b.amount);
  if (amountCents === null) return fail('amount');
  const category = text(b.category, 1, 40);
  if (category === null) return fail('category');
  const description = text(b.description, 0, 200);
  if (description === null) return fail('description');
  return { ok: true, value: { date: b.date, kind: b.kind, amountCents, category, description } };
}

export interface RecurringInput {
  name: string;
  kind: EntryKind;
  amountCents: number;
  category: string;
  dayOfMonth: number;
  active: boolean;
  startMonth: string;
}

/** A monthly item (subscription, rent, salary). `startMonth` defaults to `thisMonth`. */
export function validateRecurring(
  body: unknown,
  thisMonth: string,
): { ok: true; value: RecurringInput } | Fail {
  const b = obj(body);
  const name = text(b.name, 1, 80);
  if (name === null) return fail('name');
  if (!isKind(b.kind)) return fail('kind');
  const amountCents = toCents(b.amount);
  if (amountCents === null) return fail('amount');
  const category = text(b.category, 1, 40);
  if (category === null) return fail('category');
  const day = b.dayOfMonth;
  if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 28) {
    return fail('dayOfMonth');
  }
  if (b.active !== undefined && typeof b.active !== 'boolean') return fail('active');
  if (b.startMonth !== undefined && !isMonth(b.startMonth)) return fail('startMonth');
  return {
    ok: true,
    value: {
      name,
      kind: b.kind,
      amountCents,
      category,
      dayOfMonth: day,
      active: b.active !== false,
      startMonth: (b.startMonth as string | undefined) ?? thisMonth,
    },
  };
}

export interface ExpectedInput extends Omit<EntryInput, 'date'> {
  date: string | null;
}

/** Like an entry, but the day may be unknown. */
export function validateExpected(body: unknown): { ok: true; value: ExpectedInput } | Fail {
  const b = obj(body);
  const date = b.date ?? null;
  const v = validateEntry({ ...b, date: date ?? '2000-01-01' });
  return v.ok ? { ok: true, value: { ...v.value, date: date as string | null } } : v;
}

export interface UsualInput {
  name: string;
  category: string;
  monthlyCents: number;
}

/** Times a month each period has. */
const PER = { month: 1, week: 52 / 12, day: 365 / 12 };

/** Usual spending: `amount` in reais per month (default), week or day. */
export function validateUsual(body: unknown): { ok: true; value: UsualInput } | Fail {
  const b = obj(body);
  const name = text(b.name, 1, 80);
  if (name === null) return fail('name');
  const category = text(b.category, 1, 40);
  if (category === null) return fail('category');
  const cents = toCents(b.amount);
  if (cents === null) return fail('amount');
  const per = b.per ?? 'month';
  if (per !== 'month' && per !== 'week' && per !== 'day') return fail('per');
  return { ok: true, value: { name, category, monthlyCents: Math.round(cents * PER[per]) } };
}

export function validateNote(body: unknown): { ok: true; value: string } | Fail {
  const note = text(obj(body).text, 1, 300);
  return note === null ? fail('text') : { ok: true, value: note };
}

/** The account balance in reais; zero and negative (overdraft) are fine. */
export function validateBalance(body: unknown): { ok: true; value: number } | Fail {
  const { amount } = obj(body);
  if (amount === 0) return { ok: true, value: 0 };
  const cents = typeof amount === 'number' ? toCents(Math.abs(amount)) : null;
  if (cents === null) return fail('amount');
  return { ok: true, value: (amount as number) < 0 ? -cents : cents };
}

/** A monthly budget for a category; 0 removes it. */
export function validateBudget(
  body: unknown,
): { ok: true; value: { category: string; monthlyCents: number } } | Fail {
  const b = obj(body);
  const category = text(b.category, 1, 40);
  if (category === null) return fail('category');
  if (b.monthly === 0) return { ok: true, value: { category, monthlyCents: 0 } };
  const monthlyCents = toCents(b.monthly);
  if (monthlyCents === null || monthlyCents > MAX_CENTS) return fail('monthly');
  return { ok: true, value: { category, monthlyCents } };
}
