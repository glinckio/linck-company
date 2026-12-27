import { create } from 'zustand';
import {
  type ExpectedItem,
  type FinanceReport,
  type FinanceView,
  financePost,
  getFinance,
  type NewEntry,
  type NewRecurring,
  RunnerError,
  type UsualSpending,
} from './runner-api.ts';
import { runnerAuth } from './runner-store.ts';

/**
 * The director's personal finances (ADR-0018): entries, recurring items and budgets live on
 * the runner; this store holds the month on screen and talks to it.
 */

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const money = (cents: number) => brl.format(cents / 100);

const pad = (n: number) => String(n).padStart(2, '0');
/** The director's local day, YYYY-MM-DD (recurring items land by it). */
export const localToday = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}

const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${MONTHS[m - 1]} de ${y}`;
}

/** "1.234,56", "1234.56", "R$ 12" → reais; null when it is not a positive amount. */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/r\$|\s/gi, '');
  if (!/^[\d.,]+$/.test(s)) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

/** Like `parseAmount`, but a balance may be zero or negative ("-120,50"). */
export function parseBalance(raw: string): number | null {
  const s = raw.trim();
  const negative = /^[-−]/.test(s);
  const digits = negative ? s.slice(1) : s;
  if (/^(r\$)?\s*0+([.,]0{1,2})?$/i.test(digits.trim())) return 0;
  const n = parseAmount(digits);
  return n === null ? null : negative ? -n : n;
}

/** Change against last month, for the overview ("+12%"); null when there is no base. */
export function change(now: number, before: number): string | null {
  if (before === 0) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

/** Newest analysis first. */
export const reportsNewestFirst = (reports: FinanceReport[]) =>
  [...reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

interface FinanceState {
  month: string;
  view: FinanceView | null;
  loading: boolean;
  error: string | null;
}

export const useFinanceStore = create<FinanceState>(() => ({
  month: localToday().slice(0, 7),
  view: null,
  loading: false,
  error: null,
}));

const say = (e: unknown) =>
  e instanceof RunnerError ? e.message : 'Não consegui falar com o runner.';

export async function loadFinance(month = useFinanceStore.getState().month): Promise<void> {
  const auth = runnerAuth();
  useFinanceStore.setState({ month });
  if (!auth) {
    useFinanceStore.setState({ view: null, error: null });
    return;
  }
  useFinanceStore.setState({ loading: true });
  try {
    const view = await getFinance(auth.url, auth.token, month, localToday());
    // A slow answer for a month the director already left is dropped.
    if (useFinanceStore.getState().month === month) {
      useFinanceStore.setState({ view, error: null });
    }
  } catch (e) {
    useFinanceStore.setState({ error: say(e) });
  } finally {
    useFinanceStore.setState({ loading: false });
  }
}

/** Sends one change and reloads the month. Returns the error to show, or null. */
async function send(path: string, body: unknown): Promise<string | null> {
  const auth = runnerAuth();
  if (!auth) return 'Conecte o runner primeiro.';
  try {
    await financePost(auth.url, auth.token, path, { ...(body as object), today: localToday() });
  } catch (e) {
    return say(e);
  }
  await loadFinance();
  return null;
}

export const addEntry = (entry: NewEntry) => send('entries', entry);
export const updateEntry = (id: string, entry: NewEntry) => send(`entries/${id}`, entry);
export const deleteEntry = (id: string) => send(`entries/${id}/delete`, {});
export const addRecurring = (item: NewRecurring) => send('recurring', item);
export const updateRecurring = (id: string, item: NewRecurring) => send(`recurring/${id}`, item);
export const deleteRecurring = (id: string) => send(`recurring/${id}/delete`, {});
export const setUsual = (u: Omit<UsualSpending, 'id' | 'createdAt'>, id?: string) =>
  send(id ? `usuals/${id}` : 'usuals', {
    name: u.name,
    category: u.category,
    amount: u.monthlyCents / 100,
  });
export const removeUsual = (id: string) => send(`usuals/${id}/delete`, {});
export const addNote = (text: string) => send('notes', { text });
export const removeNote = (id: string) => send(`notes/${id}/delete`, {});
type NewExpected = Omit<NewEntry, 'date'> & { date: string | null };
export const addExpected = (item: NewExpected) => send('expected', item);
export const updateExpected = (id: string, item: NewExpected) => send(`expected/${id}`, item);
export const dropExpected = (id: string) => send(`expected/${id}/delete`, {});
export const confirmExpected = (id: string) => send(`expected/${id}/confirm`, {});
/** The body that puts an expected item back as it was. */
export const expectedInput = (x: ExpectedItem): NewExpected => ({
  date: x.date,
  kind: x.kind,
  amount: x.amountCents / 100,
  category: x.category,
  description: x.description,
});
export const setBalance = (amount: number) => send('balance', { amount });
export const deleteBalance = (id: string) => send(`balance/${id}/delete`, {});
export const setBudget = (category: string, monthly: number) =>
  send('budgets', { category, monthly });
export const askAccountant = (accountant: { employeeId: string; agentName: string }) =>
  send('reports', { month: useFinanceStore.getState().month, accountant });
