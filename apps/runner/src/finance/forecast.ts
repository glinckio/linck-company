import { accountBalance, addMonths, type FinanceBook, isSettled, usualLeft } from './book.ts';

/**
 * "Will the money last until payday?" (ADR-0021). Pure arithmetic on the book, so the
 * accountant never has to add numbers in his head: the cycle runs from the last salary to the
 * next one (the active recurring income of category "Salário"); without one, the calendar
 * month. With an account balance given by the director, what is left starts from it; without one,
 * only what was entered in the cycle counts.
 */
export interface Forecast {
  today: string;
  /** `salary`: cycle between salaries; `month`: calendar month (no salary registered). */
  basis: 'salary' | 'month';
  cycleStart: string;
  /** Next salary day (or the 1st of next month). */
  nextPayday: string;
  /** Days to spend in, today included. */
  daysLeft: number;
  /** Already received / spent in the cycle, up to today. */
  incomeCents: number;
  spentCents: number;
  /** Entered with a future date, before payday (planned; already taken into account). */
  plannedExpenseCents: number;
  plannedIncomeCents: number;
  /** Recurring items still to come before payday (not entered yet). */
  pendingExpenseCents: number;
  pendingIncomeCents: number;
  /** Usual spending still to come before payday, already set aside. */
  usualCents: number;
  /** Money in the account today; null when he never told it. */
  accountCents: number | null;
  /** What is left for the rest of the cycle (may be negative). */
  availableCents: number;
  perDayCents: number;
  perWeekCents: number;
  /**
   * Expected money (not certain) due before payday, overdue or with no day: outside
   * `availableCents`; the `ifExpected` numbers say how it would be if all of it happened.
   */
  expectedIncomeCents: number;
  expectedExpenseCents: number;
  ifExpectedCents: number;
  ifExpectedPerDayCents: number;
  /** Average per day of what was not recurring, since the cycle started. */
  avgDailyCents: number;
  /** At that pace, what the rest of the cycle would cost. */
  projectedCents: number;
  status: 'ok' | 'tight' | 'over';
}

const DAY_MS = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY_MS);
const dayIn = (month: string, d: number) => `${month}-${String(d).padStart(2, '0')}`;

function salaryDay(book: FinanceBook): number | null {
  const salaries = book.recurring
    .filter((r) => r.active && r.kind === 'INCOME' && r.category === 'Salário')
    .sort((a, b) => b.amountCents - a.amountCents);
  return salaries[0]?.dayOfMonth ?? null;
}

export function forecast(book: FinanceBook, today: string): Forecast {
  const month = today.slice(0, 7);
  const day = Number(today.slice(8, 10));
  const payDay = salaryDay(book);
  let cycleStart: string;
  let nextPayday: string;
  if (payDay === null) {
    cycleStart = dayIn(month, 1);
    nextPayday = dayIn(addMonths(month, 1), 1);
  } else if (day >= payDay) {
    cycleStart = dayIn(month, payDay);
    nextPayday = dayIn(addMonths(month, 1), payDay);
  } else {
    cycleStart = dayIn(addMonths(month, -1), payDay);
    nextPayday = dayIn(month, payDay);
  }
  const daysLeft = Math.max(1, daysBetween(today, nextPayday));
  const elapsed = Math.max(1, daysBetween(cycleStart, today) + 1);

  const usualIds = new Set(book.usuals?.map((u) => u.id));
  let incomeCents = 0;
  let spentCents = 0;
  let plannedExpenseCents = 0;
  let plannedIncomeCents = 0;
  let variableSpent = 0;
  for (const e of book.entries) {
    if (e.date < cycleStart || e.date >= nextPayday) continue;
    if (e.date > today) {
      if (e.kind === 'INCOME') plannedIncomeCents += e.amountCents;
      else plannedExpenseCents += e.amountCents;
    } else if (e.kind === 'INCOME') incomeCents += e.amountCents;
    else {
      spentCents += e.amountCents;
      if (e.recurringId === null && !usualIds.has(e.usualId ?? '')) variableSpent += e.amountCents;
    }
  }

  let pendingExpenseCents = 0;
  let pendingIncomeCents = 0;
  for (const item of book.recurring) {
    if (!item.active) continue;
    for (let m = month; dayIn(m, 1) < nextPayday; m = addMonths(m, 1)) {
      const date = dayIn(m, item.dayOfMonth);
      if (date <= today || date >= nextPayday || m < item.startMonth) continue;
      if (isSettled(book, item, m)) continue;
      if (item.kind === 'EXPENSE') pendingExpenseCents += item.amountCents;
      else pendingIncomeCents += item.amountCents;
    }
  }

  const accountCents = accountBalance(book, today);
  const cycleDays = daysBetween(cycleStart, nextPayday);
  const usualCents = (book.usuals ?? []).reduce(
    (t, u) => t + usualLeft(book, u, cycleStart, nextPayday, daysLeft, cycleDays),
    0,
  );
  const availableCents =
    (accountCents ?? incomeCents - spentCents) +
    plannedIncomeCents +
    pendingIncomeCents -
    plannedExpenseCents -
    pendingExpenseCents -
    usualCents;
  const perDay = (cents: number) => (cents > 0 ? Math.floor(cents / daysLeft) : 0);
  const perDayCents = perDay(availableCents);
  let expectedIncomeCents = 0;
  let expectedExpenseCents = 0;
  for (const x of book.expected ?? []) {
    if (x.date !== null && x.date >= nextPayday) continue;
    if (x.kind === 'INCOME') expectedIncomeCents += x.amountCents;
    else expectedExpenseCents += x.amountCents;
  }
  const ifExpectedCents = availableCents + expectedIncomeCents - expectedExpenseCents;
  const avgDailyCents = Math.round(variableSpent / elapsed);
  const projectedCents = avgDailyCents * daysLeft;
  const status = availableCents < 0 ? 'over' : projectedCents > availableCents ? 'tight' : 'ok';
  return {
    today,
    basis: payDay === null ? 'month' : 'salary',
    cycleStart,
    nextPayday,
    daysLeft,
    incomeCents,
    spentCents,
    plannedExpenseCents,
    plannedIncomeCents,
    pendingExpenseCents,
    pendingIncomeCents,
    usualCents,
    accountCents,
    availableCents,
    perDayCents,
    perWeekCents: perDayCents * 7,
    expectedIncomeCents,
    expectedExpenseCents,
    ifExpectedCents,
    ifExpectedPerDayCents: perDay(ifExpectedCents),
    avgDailyCents,
    projectedCents,
    status,
  };
}
