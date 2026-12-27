import { useEffect, useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import {
  addEntry,
  addExpected,
  addRecurring,
  askAccountant,
  change,
  confirmExpected,
  deleteEntry,
  deleteRecurring,
  dropExpected,
  loadFinance,
  money,
  monthLabel,
  parseAmount,
  parseBalance,
  removeNote,
  removeUsual,
  reportsNewestFirst,
  setBalance,
  setBudget,
  shiftMonth,
  updateRecurring,
  useFinanceStore,
} from '../../runner/finance.ts';
import type {
  EntryKind,
  ExpectedItem,
  FinanceView,
  Forecast,
  OutlookMonth,
  RecurringItem,
} from '../../runner/runner-api.ts';
import { refreshLedger, useRunnerStore } from '../../runner/runner-store.ts';
import { Books, LedgerPeriods } from '../panels/AccountantBooks.tsx';
import { Field, Modal } from '../shared/Modal.tsx';
import { ReportText } from '../shared/ReportText.tsx';
import { btn, btnPrimary, input } from '../shared/ui.tsx';

const close = () => useUiStore.getState().openModal(null);
const title = 'text-[10px] font-semibold tracking-widest text-ink-soft uppercase';
const card = 'rounded-xl border border-line bg-paper-2/40 p-3';
const chip = (on: boolean) =>
  on
    ? 'rounded-full border border-accent bg-accent px-2.5 py-1 text-xs font-semibold text-night'
    : btn;

const TABS = [
  ['overview', 'Visão geral'],
  ['entries', 'Lançamentos'],
  ['recurring', 'Recorrentes'],
  ['budget', 'Orçamento'],
  ['agents', 'Agentes'],
  ['marcos', 'Marcos'],
] as const;
type Tab = (typeof TABS)[number][0];

const KIND_LABEL: Record<EntryKind, string> = { EXPENSE: 'Gasto', INCOME: 'Entrada' };
const dayLabel = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/**
 * The director's finances (ADR-0018): his month in reais, kept on the runner, plus what the
 * AI agents spent and Marcos's analyses. Nothing here talks to a bank.
 */
export function FinanceModal() {
  const { month, view, loading, error } = useFinanceStore();
  const connected = useRunnerStore((s) => s.url !== null);
  const [tab, setTab] = useState<Tab>('overview');
  useEffect(() => {
    if (connected) void loadFinance();
  }, [connected]);
  // While Marcos writes, check on him every few seconds.
  const writing = view?.reports.some((r) => r.status === 'RUNNING') ?? false;
  useEffect(() => {
    if (!writing) return;
    const t = setInterval(() => void loadFinance(), 4000);
    return () => clearInterval(t);
  }, [writing]);

  return (
    <Modal title="Financeiro" onClose={close} testId="finance" width="w-[64rem]">
      {!connected ? (
        <p data-testid="finance-offline" className="text-xs text-ink-soft">
          Conecte o runner na Contabilidade (Marcos, 1º andar): suas finanças ficam guardadas nele.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
            <nav className="flex flex-wrap gap-1" aria-label="Abas do financeiro">
              {TABS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`finance-tab-${id}`}
                  aria-pressed={tab === id}
                  className={chip(tab === id)}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              ))}
            </nav>
            {tab !== 'agents' && (
              <div className="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  aria-label="Mês anterior"
                  data-testid="finance-prev"
                  className={btn}
                  onClick={() => void loadFinance(shiftMonth(month, -1))}
                >
                  ‹
                </button>
                <span data-testid="finance-month" className="w-36 text-center font-semibold">
                  {monthLabel(month)}
                </span>
                <button
                  type="button"
                  aria-label="Próximo mês"
                  data-testid="finance-next"
                  className={btn}
                  onClick={() => void loadFinance(shiftMonth(month, 1))}
                >
                  ›
                </button>
              </div>
            )}
          </div>
          {error && (
            <p data-testid="finance-error" className="mt-2 text-xs text-warn">
              {error}
            </p>
          )}
          <div className="mt-3 min-h-[55vh]">
            {tab === 'agents' ? (
              <AgentsTab />
            ) : !view ? (
              <p className="text-xs text-ink-soft">{loading ? 'Abrindo os livros…' : ''}</p>
            ) : tab === 'overview' ? (
              <Overview view={view} />
            ) : tab === 'entries' ? (
              <Entries view={view} />
            ) : tab === 'recurring' ? (
              <Recurring view={view} />
            ) : tab === 'budget' ? (
              <Budget view={view} />
            ) : (
              <Marcos view={view} />
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function Stat({
  label,
  cents,
  before,
  testId,
}: {
  label: string;
  cents: number;
  before?: number;
  testId: string;
}) {
  const delta = before === undefined ? null : change(cents, before);
  return (
    <div className={card}>
      <div className="text-[10px] text-ink-soft">{label}</div>
      <div data-testid={testId} className="font-mono text-lg font-semibold">
        {money(cents)}
      </div>
      {delta && <div className="text-[10px] text-ink-soft">{delta} contra o mês anterior</div>}
    </div>
  );
}

const PAYDAY_STATUS: Record<Forecast['status'], { text: string; cls: string }> = {
  ok: { text: 'No ritmo atual, o dinheiro chega até lá.', cls: 'text-ok' },
  tight: { text: 'No ritmo atual não chega: segure os gastos.', cls: 'text-warn' },
  over: { text: 'Falta dinheiro para o que está previsto até lá.', cls: 'text-danger' },
};

/** Will the money last until payday? (ADR-0021, numbers from the runner.) */
function Payday({ f }: { f: Forecast }) {
  const day = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');
  const status = PAYDAY_STATUS[f.status];
  return (
    <div data-testid="finance-payday" data-status={f.status} className={card}>
      <h3 className={title}>
        {f.basis === 'salary'
          ? `Até o salário (${day(f.nextPayday)}) · ${f.daysLeft} dia(s)`
          : `Até o fim do mês · ${f.daysLeft} dia(s)`}
      </h3>
      <div className="mt-2 grid grid-cols-3 gap-3">
        <div>
          <div className="text-ink-soft">Disponível</div>
          <div data-testid="finance-payday-available" className="font-mono text-sm font-semibold">
            {money(f.availableCents)}
          </div>
        </div>
        <div>
          <div className="text-ink-soft">Por dia</div>
          <div data-testid="finance-payday-day" className="font-mono text-sm font-semibold">
            {money(f.perDayCents)}
          </div>
        </div>
        <div>
          <div className="text-ink-soft">Por semana</div>
          <div className="font-mono text-sm font-semibold">{money(f.perWeekCents)}</div>
        </div>
      </div>
      <p className={`mt-2 ${status.cls}`}>{status.text}</p>
      {((f.expectedIncomeCents ?? 0) > 0 || (f.expectedExpenseCents ?? 0) > 0) && (
        <p data-testid="finance-if-expected" className="mt-1">
          Se o previsto acontecer: <b className="font-mono">{money(f.ifExpectedCents ?? 0)}</b>{' '}
          disponível, <b className="font-mono">{money(f.ifExpectedPerDayCents ?? 0)}</b> por dia.
        </p>
      )}
      <p className="mt-1 text-[10px] leading-relaxed text-ink-soft">
        Desde {day(f.cycleStart)}: entrou {money(f.incomeCents)}, saiu {money(f.spentCents)}
        {(f.usualCents ?? 0) > 0 && `; reservado para costumes ${money(f.usualCents ?? 0)}`}
        {(f.plannedExpenseCents ?? 0) > 0 &&
          `; gastos planejados ${money(f.plannedExpenseCents ?? 0)}`}
        {(f.plannedIncomeCents ?? 0) > 0 &&
          `; receitas previstas ${money(f.plannedIncomeCents ?? 0)}`}
        {f.pendingExpenseCents > 0 && `; ainda vêm ${money(f.pendingExpenseCents)} de recorrentes`}.
        Média de gastos avulsos: {money(f.avgDailyCents)}/dia.{' '}
        {f.basis === 'month' &&
          'Cadastre o salário como recorrente (categoria Salário) para contar até o pagamento. '}
        {f.accountCents == null
          ? 'Conta só o que foi lançado: informe o saldo da conta para partir dele.'
          : 'O disponível parte do saldo da conta e desconta o que falta pagar.'}
      </p>
    </div>
  );
}

/** The rest of this month and the next ones, computed by the runner. */
function Outlook({ months }: { months: OutlookMonth[] }) {
  const withEnd = months.some((m) => m.endCents !== null);
  return (
    <div data-testid="finance-outlook" className={card}>
      <h3 className={title}>Próximos meses</h3>
      <table className="mt-2 w-full text-right">
        <thead className="text-ink-soft">
          <tr>
            <th className="text-left font-normal">Mês</th>
            <th className="font-normal">Entra</th>
            <th className="font-normal">Contas</th>
            <th className="font-normal">Planejado</th>
            <th className="font-normal">Costumes</th>
            <th className="font-normal">Sobra</th>
            {withEnd && <th className="font-normal">No fim do mês</th>}
          </tr>
        </thead>
        <tbody className="font-mono">
          {months.map((m, i) => (
            <tr key={m.month} data-testid="finance-outlook-month" className="border-t border-line">
              <td className="py-1.5 text-left font-sans">
                {i === 0 ? 'Resto deste mês' : monthLabel(m.month)}
              </td>
              <td>{money(m.incomeCents)}</td>
              <td>{money(m.fixedCents)}</td>
              <td>{money(m.plannedCents)}</td>
              <td>{money(m.usualCents)}</td>
              <td className={m.leftCents < 0 ? 'text-danger' : ''}>{money(m.leftCents)}</td>
              {withEnd && (
                <td className={(m.endCents ?? 0) < 0 ? 'text-danger' : ''}>
                  {money(m.endCents ?? 0)}
                  {m.endIfExpectedCents !== m.endCents && (
                    <div className="text-[10px] text-ink-soft">
                      com previstos {money(m.endIfExpectedCents ?? 0)}
                    </div>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[10px] text-ink-soft">
        Não inclui gastos avulsos que você não contou nem previstos sem data.
      </p>
    </div>
  );
}

/** Usual spending and facts Marcos keeps; told by voice, removable here. */
function Known({
  items,
  heading,
  testId,
  onRemove,
}: {
  items: Array<{ id: string; text: string; cents?: number }>;
  heading: string;
  testId: string;
  onRemove: (id: string) => Promise<string | null>;
}) {
  return (
    <div data-testid={testId} className={card}>
      <h3 className={title}>{heading}</h3>
      <ul className="mt-1 divide-y divide-line">
        {items.map((x) => (
          <li key={x.id} className="flex items-center gap-2 py-1.5">
            <span className="min-w-0 flex-1">{x.text}</span>
            {x.cents !== undefined && (
              <span className="shrink-0 font-mono">{money(x.cents)} por mês</span>
            )}
            <button
              type="button"
              aria-label={`Remover ${x.text}`}
              className="rounded-full px-1.5 text-ink-soft hover:bg-paper-2 hover:text-ink"
              onClick={() => void onRemove(x.id)}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Money that may still come or go: one click when it happens, or when it will not. */
function Expected({ items, today }: { items: ExpectedItem[]; today: string }) {
  const [err, setErr] = useState<string | null>(null);
  return (
    <div data-testid="finance-expected" className={card}>
      <h3 className={title}>Previsto, ainda não confirmado</h3>
      <ul className="mt-1 divide-y divide-line">
        {items.map((x) => (
          <li
            key={x.id}
            data-testid="finance-expected-item"
            className="flex items-center gap-2 py-1.5"
          >
            <span
              className={`w-16 shrink-0 font-mono ${x.date && x.date < today ? 'text-warn' : 'text-ink-soft'}`}
            >
              {x.date ? dayLabel(x.date) : 'sem data'}
            </span>
            <span className="min-w-0 flex-1 truncate">{x.description || x.category}</span>
            <span className={`shrink-0 font-mono ${x.kind === 'INCOME' ? 'text-accent' : ''}`}>
              {x.kind === 'INCOME' ? '+' : '−'}
              {money(x.amountCents)}
            </span>
            <button
              type="button"
              data-testid="finance-expected-yes"
              className={btn}
              onClick={() => void confirmExpected(x.id).then(setErr)}
            >
              {x.kind === 'INCOME' ? 'Entrou' : 'Gastei'}
            </button>
            <button
              type="button"
              data-testid="finance-expected-no"
              className={btn}
              onClick={() => void dropExpected(x.id).then(setErr)}
            >
              {x.kind === 'INCOME' ? 'Não vai entrar' : 'Não vou gastar'}
            </button>
          </li>
        ))}
      </ul>
      {err && <p className="mt-1 text-danger">{err}</p>}
      <p className="mt-1 text-[10px] text-ink-soft">Não está no saldo até você confirmar.</p>
    </div>
  );
}

/** What the director says he has in the bank; entries made afterwards move it. */
function Account({ cents }: { cents: number | null }) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <div data-testid="finance-account" className={card}>
      <h3 className={title}>Saldo na conta</h3>
      <div className="mt-1 flex items-center justify-between gap-3">
        <div data-testid="finance-account-value" className="font-mono text-lg font-semibold">
          {cents === null ? 'Não informado' : money(cents)}
        </div>
        {!editing && (
          <button
            type="button"
            data-testid="finance-account-edit"
            className={btn}
            onClick={() => setEditing(true)}
          >
            {cents === null ? 'Informar saldo' : 'Atualizar saldo'}
          </button>
        )}
      </div>
      {editing && (
        <form
          className="mt-2 flex items-center gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            const value = parseBalance(amount);
            if (value === null) return setErr('Informe o saldo, como 850,40 ou -50,00.');
            void setBalance(value).then((e) => {
              setErr(e);
              if (!e) {
                setAmount('');
                setEditing(false);
              }
            });
          }}
        >
          <input
            data-testid="finance-account-input"
            aria-label="Saldo na conta"
            className={input}
            placeholder="850,40"
            value={amount}
            onChange={(ev) => setAmount(ev.target.value)}
          />
          <button type="submit" data-testid="finance-account-save" className={btnPrimary}>
            Salvar
          </button>
          <button type="button" className={btn} onClick={() => setEditing(false)}>
            Cancelar
          </button>
        </form>
      )}
      {err && <p className="mt-1 text-danger">{err}</p>}
      <p className="mt-1 text-[10px] text-ink-soft">
        Você informa; o que for lançado depois soma ou desconta sozinho. Não há ligação com o banco.
      </p>
    </div>
  );
}

function Overview({ view }: { view: FinanceView }) {
  const s = view.summary;
  const max = Math.max(...s.byCategory.map((c) => Math.max(c.spentCents, c.budgetCents ?? 0)), 1);
  return (
    <div data-testid="finance-overview" className="space-y-4 text-xs">
      <div className="grid grid-cols-3 gap-3">
        <Stat
          label="Entradas"
          cents={s.incomeCents}
          before={view.previous.incomeCents}
          testId="finance-income"
        />
        <Stat
          label="Gastos"
          cents={s.expenseCents}
          before={view.previous.expenseCents}
          testId="finance-expense"
        />
        <Stat label="Entradas − gastos" cents={s.balanceCents} testId="finance-balance" />
      </div>
      {view.forecast?.accountCents !== undefined && view.month === view.today.slice(0, 7) && (
        <Account cents={view.forecast.accountCents} />
      )}
      {view.forecast && view.month === view.today.slice(0, 7) && <Payday f={view.forecast} />}
      {view.expected && view.expected.length > 0 && (
        <Expected items={view.expected} today={view.today} />
      )}
      {view.outlook && view.month === view.today.slice(0, 7) && <Outlook months={view.outlook} />}
      {view.usuals && view.usuals.length > 0 && (
        <Known
          testId="finance-usuals"
          heading="Gastos de costume"
          items={view.usuals.map((u) => ({ id: u.id, text: u.name, cents: u.monthlyCents }))}
          onRemove={removeUsual}
        />
      )}
      {view.notes && view.notes.length > 0 && (
        <Known
          testId="finance-notes"
          heading="O que o Marcos lembra"
          items={view.notes}
          onRemove={removeNote}
        />
      )}
      <div className={card}>
        <h3 className={title}>Gastos por categoria</h3>
        {s.byCategory.length === 0 ? (
          <p className="mt-2 text-ink-soft">Nenhum gasto neste mês.</p>
        ) : (
          <ul data-testid="finance-categories" className="mt-2 space-y-2">
            {s.byCategory.map((c) => {
              const over = c.budgetCents !== null && c.spentCents > c.budgetCents;
              return (
                <li key={c.category} data-testid="finance-category">
                  <div className="flex justify-between gap-2">
                    <span>
                      {c.category}
                      {over && (
                        <span data-testid="finance-over" className="ml-2 text-warn">
                          passou do orçamento
                        </span>
                      )}
                    </span>
                    <span className="font-mono">
                      {money(c.spentCents)}
                      {c.budgetCents !== null && (
                        <span className="text-ink-soft"> / {money(c.budgetCents)}</span>
                      )}
                    </span>
                  </div>
                  <div className="relative mt-1 h-1.5 rounded-full bg-paper-2">
                    <span
                      className={`absolute inset-y-0 left-0 rounded-full ${over ? 'bg-warn' : 'bg-accent/80'}`}
                      style={{ width: `${(c.spentCents / max) * 100}%` }}
                    />
                    {c.budgetCents !== null && (
                      <span
                        title="Orçamento"
                        className="absolute inset-y-[-2px] w-0.5 bg-ink"
                        style={{ left: `${(c.budgetCents / max) * 100}%` }}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="text-[10px] text-ink-soft">
        Mês anterior: entradas {money(view.previous.incomeCents)} · gastos{' '}
        {money(view.previous.expenseCents)}. Recorrentes entram sozinhos no dia deles.
      </p>
    </div>
  );
}

function KindSwitch({ kind, onChange }: { kind: EntryKind; onChange: (k: EntryKind) => void }) {
  return (
    <span className="flex gap-1">
      {(['EXPENSE', 'INCOME'] as const).map((k) => (
        <button
          key={k}
          type="button"
          data-testid={`finance-kind-${k}`}
          className={chip(kind === k)}
          onClick={() => onChange(k)}
        >
          {KIND_LABEL[k]}
        </button>
      ))}
    </span>
  );
}

function Entries({ view }: { view: FinanceView }) {
  const inMonth = view.today.startsWith(view.month);
  const [kind, setKind] = useState<EntryKind>('EXPENSE');
  const [date, setDate] = useState(inMonth ? view.today : `${view.month}-01`);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cats = kind === 'EXPENSE' ? view.categories.expense : view.categories.income;
  const chosen = cats.includes(category) ? category : (cats[0] ?? 'Outros');

  return (
    <div className="grid grid-cols-[20rem_1fr] gap-4 text-xs">
      <form
        data-testid="finance-entry-form"
        className={`${card} space-y-2 self-start`}
        onSubmit={(ev) => {
          ev.preventDefault();
          const value = parseAmount(amount);
          if (value === null) return setErr('Informe um valor maior que zero, como 45,90.');
          setBusy(true);
          const add = uncertain ? addExpected : addEntry;
          void add({ date, kind, amount: value, category: chosen, description }).then((e) => {
            setBusy(false);
            setErr(e);
            if (!e) {
              setAmount('');
              setDescription('');
              setUncertain(false);
            }
          });
        }}
      >
        <h3 className={title}>Novo lançamento</h3>
        <KindSwitch kind={kind} onChange={setKind} />
        <Field label="Valor (R$)">
          <input
            data-testid="finance-entry-amount"
            className={input}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00"
          />
        </Field>
        <Field label="Data">
          <input
            data-testid="finance-entry-date"
            className={input}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label="Categoria">
          <select
            data-testid="finance-entry-category"
            className={input}
            value={chosen}
            onChange={(e) => setCategory(e.target.value)}
          >
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Descrição (opcional)">
          <input
            data-testid="finance-entry-description"
            className={input}
            maxLength={200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        {view.expected && (
          <label className="flex items-center gap-2">
            <input
              data-testid="finance-entry-uncertain"
              type="checkbox"
              checked={uncertain}
              onChange={(e) => setUncertain(e.target.checked)}
            />
            Ainda não é certo (fica em Previsto, na Visão geral)
          </label>
        )}
        {err && (
          <p data-testid="finance-entry-error" className="text-warn">
            {err}
          </p>
        )}
        <button
          type="submit"
          data-testid="finance-entry-submit"
          className={btnPrimary}
          disabled={busy}
        >
          Lançar
        </button>
      </form>
      <div>
        <h3 className={title}>Lançamentos de {monthLabel(view.month)}</h3>
        {view.entries.length === 0 ? (
          <p className="mt-2 text-ink-soft">Nada lançado neste mês.</p>
        ) : (
          <ul data-testid="finance-entries" className="mt-2 divide-y divide-line">
            {view.entries.map((e) => (
              <li key={e.id} data-testid="finance-entry" className="flex items-center gap-2 py-1.5">
                <span className="w-10 shrink-0 font-mono text-ink-soft">{dayLabel(e.date)}</span>
                <span className="min-w-0 flex-1 truncate">
                  {e.description || e.category}
                  <span className="text-ink-soft">
                    {' '}
                    · {e.category}
                    {e.recurringId && ' · recorrente'}
                    {e.date > view.today && ' · planejado'}
                  </span>
                </span>
                <span className={`shrink-0 font-mono ${e.kind === 'INCOME' ? 'text-accent' : ''}`}>
                  {e.kind === 'INCOME' ? '+' : '−'}
                  {money(e.amountCents)}
                </span>
                <button
                  type="button"
                  data-testid="finance-entry-delete"
                  aria-label="Apagar lançamento"
                  className="rounded-full px-1.5 text-ink-soft hover:bg-paper-2 hover:text-ink"
                  onClick={() => void deleteEntry(e.id)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const asInput = (r: RecurringItem, active: boolean) => ({
  name: r.name,
  kind: r.kind,
  amount: r.amountCents / 100,
  category: r.category,
  dayOfMonth: r.dayOfMonth,
  active,
  startMonth: r.startMonth,
});

function Recurring({ view }: { view: FinanceView }) {
  const [kind, setKind] = useState<EntryKind>('EXPENSE');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [day, setDay] = useState('5');
  const [err, setErr] = useState<string | null>(null);
  const cats = kind === 'EXPENSE' ? view.categories.expense : view.categories.income;
  const chosen = cats.includes(category) ? category : (cats[0] ?? 'Outros');
  const monthly = view.recurring
    .filter((r) => r.active)
    .reduce((t, r) => t + (r.kind === 'EXPENSE' ? -r.amountCents : r.amountCents), 0);

  return (
    <div className="grid grid-cols-[20rem_1fr] gap-4 text-xs">
      <form
        data-testid="finance-recurring-form"
        className={`${card} space-y-2 self-start`}
        onSubmit={(ev) => {
          ev.preventDefault();
          const value = parseAmount(amount);
          if (!name.trim()) return setErr('Dê um nome, como Aluguel ou Claude Max.');
          if (value === null) return setErr('Informe um valor maior que zero, como 45,90.');
          void addRecurring({
            name: name.trim(),
            kind,
            amount: value,
            category: chosen,
            dayOfMonth: Number(day),
          }).then((e) => {
            setErr(e);
            if (!e) {
              setName('');
              setAmount('');
            }
          });
        }}
      >
        <h3 className={title}>Novo recorrente</h3>
        <KindSwitch kind={kind} onChange={setKind} />
        <Field label="Nome">
          <input
            data-testid="finance-recurring-name"
            className={input}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Valor por mês (R$)">
          <input
            data-testid="finance-recurring-amount"
            className={input}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00"
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Categoria">
            <select
              data-testid="finance-recurring-category"
              className={input}
              value={chosen}
              onChange={(e) => setCategory(e.target.value)}
            >
              {cats.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Todo dia">
            <select
              data-testid="finance-recurring-day"
              className={input}
              value={day}
              onChange={(e) => setDay(e.target.value)}
            >
              {Array.from({ length: 28 }, (_, i) => String(i + 1)).map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </Field>
        </div>
        {err && (
          <p data-testid="finance-recurring-error" className="text-warn">
            {err}
          </p>
        )}
        <button type="submit" data-testid="finance-recurring-submit" className={btnPrimary}>
          Adicionar
        </button>
        <p className="text-[10px] leading-relaxed text-ink-soft">
          Vira lançamento sozinho todo mês, no dia escolhido (a partir deste mês).
        </p>
      </form>
      <div>
        <div className="flex items-center justify-between">
          <h3 className={title}>Recorrentes</h3>
          <span data-testid="finance-recurring-total" className="font-mono text-ink-soft">
            {monthly > 0 ? '+' : monthly < 0 ? '−' : ''}
            {money(Math.abs(monthly))} por mês
          </span>
        </div>
        {view.recurring.length === 0 ? (
          <p className="mt-2 text-ink-soft">
            Nenhum. Cadastre aluguel, assinaturas, salário, a VPS…
          </p>
        ) : (
          <ul data-testid="finance-recurring" className="mt-2 divide-y divide-line">
            {view.recurring.map((r) => (
              <li
                key={r.id}
                data-testid="finance-recurring-item"
                className={`flex items-center gap-2 py-1.5 ${r.active ? '' : 'opacity-50'}`}
              >
                <span className="w-12 shrink-0 text-ink-soft">dia {r.dayOfMonth}</span>
                <span className="min-w-0 flex-1 truncate">
                  {r.name}
                  <span className="text-ink-soft">
                    {' '}
                    · {r.category}
                    {!r.active && ' · pausado'}
                  </span>
                </span>
                <span className="shrink-0 font-mono">
                  {r.kind === 'INCOME' ? '+' : '−'}
                  {money(r.amountCents)}
                </span>
                <button
                  type="button"
                  data-testid="finance-recurring-toggle"
                  className={btn}
                  onClick={() => void updateRecurring(r.id, asInput(r, !r.active))}
                >
                  {r.active ? 'Pausar' : 'Retomar'}
                </button>
                <button
                  type="button"
                  data-testid="finance-recurring-delete"
                  aria-label="Apagar recorrente"
                  title="Apaga o recorrente; os lançamentos que ele já fez ficam."
                  className="rounded-full px-1.5 text-ink-soft hover:bg-paper-2 hover:text-ink"
                  onClick={() => void deleteRecurring(r.id)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Budget({ view }: { view: FinanceView }) {
  const spent = new Map(view.summary.byCategory.map((c) => [c.category, c.spentCents]));
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const total = Object.values(view.budgets).reduce((t, c) => t + c, 0);
  return (
    <div className="text-xs">
      <div className="flex items-center justify-between">
        <h3 className={title}>Orçamento mensal por categoria</h3>
        <span data-testid="finance-budget-total" className="font-mono text-ink-soft">
          Total {money(total)} · gasto em {monthLabel(view.month)}{' '}
          {money(view.summary.expenseCents)}
        </span>
      </div>
      {err && (
        <p data-testid="finance-budget-error" className="mt-2 text-warn">
          {err}
        </p>
      )}
      <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1">
        {view.categories.expense.map((c) => {
          const saved = view.budgets[c];
          const value = draft[c] ?? (saved ? String(saved / 100).replace('.', ',') : '');
          const save = () => {
            const raw = (draft[c] ?? '').trim();
            if (draft[c] === undefined) return;
            const amount = raw === '' ? 0 : parseAmount(raw);
            if (amount === null) return setErr(`Valor inválido em ${c}.`);
            void setBudget(c, amount).then((e) => {
              setErr(e);
              if (!e) setDraft(({ [c]: _, ...rest }) => rest);
            });
          };
          return (
            <li
              key={c}
              data-testid="finance-budget-row"
              className="flex items-center gap-2 border-b border-line py-1.5"
            >
              <span className="min-w-0 flex-1 truncate">{c}</span>
              <span className="w-24 shrink-0 text-right font-mono text-ink-soft">
                {money(spent.get(c) ?? 0)}
              </span>
              <input
                data-testid={`finance-budget-${c}`}
                aria-label={`Orçamento de ${c}`}
                className={`${input} w-28`}
                inputMode="decimal"
                placeholder="sem limite"
                value={value}
                onChange={(e) => setDraft((d) => ({ ...d, [c]: e.target.value }))}
                onBlur={save}
                onKeyDown={(e) => e.key === 'Enter' && save()}
              />
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[10px] text-ink-soft">
        Vale para todo mês. Deixe vazio para tirar o limite. A Visão geral avisa quando passar.
      </p>
    </div>
  );
}

function AgentsTab() {
  const conn = useRunnerStore();
  useEffect(() => {
    if (!useRunnerStore.getState().ledger) void refreshLedger();
  }, []);
  return (
    <div data-testid="finance-agents" className="max-w-xl">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-ink-soft text-xs">Gastos dos agentes de todos os andares</span>
        <LedgerPeriods />
      </div>
      {conn.ledger ? <Books ledger={conn.ledger} /> : <p className="text-xs">Lendo os livros…</p>}
      <p className="mt-3 text-[10px] leading-relaxed text-ink-soft">
        Esses valores não são cobrados: os agentes usam a sua assinatura do Claude. O que você paga
        de verdade pela assinatura entra como recorrente (categoria Ferramentas e IA).
      </p>
    </div>
  );
}

function Marcos({ view }: { view: FinanceView }) {
  const marcos = useSimStore((s) => s.employees.find((e) => e.role === 'ACCOUNTANT'));
  const [err, setErr] = useState<string | null>(null);
  const reports = reportsNewestFirst(view.reports);
  const running = reports.some((r) => r.status === 'RUNNING');
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = reports.find((r) => r.id === openId) ?? reports[0];
  return (
    <div className="grid grid-cols-[16rem_1fr] gap-4 text-xs">
      <aside className="space-y-2">
        <button
          type="button"
          data-testid="finance-report-ask"
          className={btnPrimary}
          disabled={!marcos || running}
          onClick={() =>
            marcos &&
            void askAccountant({ employeeId: marcos.id, agentName: marcos.name }).then(setErr)
          }
        >
          {running ? 'Marcos analisando…' : 'Pedir análise do mês'}
        </button>
        {!marcos && <p className="text-ink-soft">Contrate um contador de IA primeiro.</p>}
        {err && (
          <p data-testid="finance-report-error" className="text-warn">
            {err}
          </p>
        )}
        <p className="text-[10px] leading-relaxed text-ink-soft">
          O {marcos?.name.split(' ')[0] ?? 'contador'} lê só o resumo de {monthLabel(view.month)}{' '}
          (lançamentos, recorrentes, orçamento e agentes) e escreve resumo, alertas e sugestões. Não
          é consultor de investimentos.
        </p>
        <ul className="space-y-1">
          {reports.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                data-testid="finance-report-tab"
                className={`w-full rounded-lg px-2 py-1.5 text-left ${r.id === shown?.id ? 'bg-paper-2 ring-1 ring-accent' : 'hover:bg-paper-2'}`}
                onClick={() => setOpenId(r.id)}
              >
                {new Date(r.createdAt).toLocaleString('pt-BR', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                ·{' '}
                {r.status === 'RUNNING' ? 'escrevendo' : r.status === 'DONE' ? 'pronta' : 'falhou'}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <section data-testid="finance-report" className={card}>
        {!shown ? (
          <p className="text-ink-soft">Nenhuma análise deste mês ainda.</p>
        ) : shown.status === 'RUNNING' ? (
          <p data-testid="finance-report-running">
            {shown.agentName} está lendo os números de {monthLabel(shown.month)}…
          </p>
        ) : shown.status === 'FAILED' ? (
          <p data-testid="finance-report-failed" className="text-warn">
            Não deu certo: {shown.error ?? 'falha do agente'}.
          </p>
        ) : (
          <>
            <ReportText testId="finance-report-doc" text={shown.document ?? ''} />
            {shown.costUsd !== null && (
              <p className="mt-2 text-[10px] text-ink-soft">
                Custo estimado da análise: US$ {shown.costUsd.toFixed(2)} (entra em Agentes).
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
