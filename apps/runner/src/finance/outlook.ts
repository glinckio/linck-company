import {
  accountBalance,
  addMonths,
  type EntryKind,
  type FinanceBook,
  isSettled,
  usualLeft,
} from './book.ts';

/**
 * The rest of this month and the next ones (ADR-0021), so the accountant can plan a trip or a
 * big expense without adding numbers in his head. Loose spending that nobody told him about is
 * not in it.
 */
export interface OutlookMonth {
  month: string;
  /** Recurring and planned money still to come in the month. */
  incomeCents: number;
  /** Recurring bills still to come. */
  fixedCents: number;
  /** One-off expenses with a day. */
  plannedCents: number;
  /** Usual spending (diapers, volleyball…) not spent yet. */
  usualCents: number;
  leftCents: number;
  /** Not confirmed. */
  expectedIncomeCents: number;
  expectedExpenseCents: number;
  /** Money at the end of the month, months before included; null without a balance. */
  endCents: number | null;
  endIfExpectedCents: number | null;
}

const lastDay = (month: string) => new Date(Date.parse(`${addMonths(month, 1)}-01`) - 1);

export function outlook(book: FinanceBook, today: string, ahead = 3): OutlookMonth[] {
  const thisMonth = today.slice(0, 7);
  let end = accountBalance(book, today);
  let endIfExpected = end;
  const out: OutlookMonth[] = [];
  for (let n = 0; n <= ahead; n++) {
    const month = addMonths(thisMonth, n);
    const sum = { INCOME: 0, EXPENSE: 0 };
    const planned = { INCOME: 0, EXPENSE: 0 };
    const expected = { INCOME: 0, EXPENSE: 0 };
    for (const r of book.recurring) {
      if (!r.active || month < r.startMonth || isSettled(book, r, month)) continue;
      if (`${month}-${String(r.dayOfMonth).padStart(2, '0')}` > today) sum[r.kind] += r.amountCents;
    }
    for (const e of book.entries) {
      if (e.date > today && e.date.startsWith(month)) planned[e.kind] += e.amountCents;
    }
    const due = (date: string) =>
      n === 0 ? date.slice(0, 7) <= month : date.slice(0, 7) === month;
    for (const x of book.expected ?? []) {
      if (x.date !== null && due(x.date)) expected[x.kind as EntryKind] += x.amountCents;
    }
    const days = lastDay(month).getUTCDate();
    const daysLeft = n === 0 ? days - Number(today.slice(8, 10)) + 1 : days;
    const usualCents = (book.usuals ?? []).reduce(
      (t, u) => t + usualLeft(book, u, `${month}-01`, `${addMonths(month, 1)}-01`, daysLeft, days),
      0,
    );
    const incomeCents = sum.INCOME + planned.INCOME;
    const leftCents = incomeCents - sum.EXPENSE - planned.EXPENSE - usualCents;
    if (end !== null && endIfExpected !== null) {
      end += leftCents;
      endIfExpected += leftCents + expected.INCOME - expected.EXPENSE;
    }
    out.push({
      month,
      incomeCents,
      fixedCents: sum.EXPENSE,
      plannedCents: planned.EXPENSE,
      usualCents,
      leftCents,
      expectedIncomeCents: expected.INCOME,
      expectedExpenseCents: expected.EXPENSE,
      endCents: end,
      endIfExpectedCents: endIfExpected,
    });
  }
  return out;
}
