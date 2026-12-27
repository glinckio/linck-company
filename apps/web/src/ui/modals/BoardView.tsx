import { useState } from 'react';
import type { EpicTask, Flow, Plan, PlanItem } from '../../runner/runner-api.ts';
import {
  BOARD_COLUMNS,
  type BoardColumn,
  blockedBy,
  boardColumn,
  FLOW_STATUS_LABEL,
  PLAN_ITEM_LABEL,
} from '../../runner/team-flow.ts';
import { btn } from '../shared/ui.tsx';

/** Only GitHub PR links become clickable. */
const safePrUrl = (url: string | null) =>
  url && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(url) ? url : null;

interface Card {
  id: string;
  title: string;
  column: BoardColumn;
  who: string | null;
  flowId: string | null;
  prUrl: string | null;
  prNumber: number | null;
  /** Small line under the title ("espera: Modelo de produto", "Parou"…). */
  note: string | null;
  ui: boolean;
}

interface Lane {
  id: string;
  title: string;
  owner: string | null;
  status: string;
  cards: Card[];
  note: string | null;
}

function taskCard(t: EpicTask, tasks: readonly EpicTask[], flows: readonly Flow[]): Card {
  const flow = flows.find((f) => f.id === t.flowId);
  const waits = t.status === 'PENDING' ? blockedBy(t, tasks) : [];
  const stopped =
    t.status === 'IN_PROGRESS' && flow && (flow.status === 'FAILED' || flow.status === 'CANCELLED');
  return {
    id: t.id,
    title: t.title,
    column: boardColumn(t.status),
    who: t.assignee?.agentName ?? null,
    flowId: t.flowId,
    prUrl: safePrUrl(t.pullRequestUrl),
    prNumber: t.pullRequestNumber,
    note: stopped
      ? FLOW_STATUS_LABEL[flow.status]
      : waits.length
        ? `espera o merge de: ${waits.map((w) => w.title).join(', ')}`
        : t.status === 'SKIPPED'
          ? 'Pulada'
          : null,
    ui: t.ui,
  };
}

/** A legacy plan step (one PR per step) shown as one card. */
function stepCard(it: PlanItem, flows: readonly Flow[]): Card {
  const flow = flows.find((f) => f.id === it.flowId);
  const who = flow?.steps.findLast((s) => s.agentName)?.agentName ?? null;
  return {
    id: it.id,
    title: it.title,
    column:
      it.status === 'IN_PROGRESS' ||
      it.status === 'WAITING_MERGE' ||
      it.status === 'DONE' ||
      it.status === 'SKIPPED'
        ? boardColumn(it.status)
        : 'todo',
    who,
    flowId: it.flowId,
    prUrl: safePrUrl(it.pullRequestUrl),
    prNumber: it.pullRequestNumber,
    note: null,
    ui: false,
  };
}

export function boardLanes(plan: Plan, flows: readonly Flow[]): Lane[] {
  const owner = plan.planning.at(-1)?.agentName ?? null;
  if (plan.request.mode !== 'epics') {
    return [
      {
        id: plan.id,
        title: 'Etapas do plano',
        owner,
        status: '',
        note: null,
        cards: plan.items.map((it) => stepCard(it, flows)),
      },
    ];
  }
  return plan.items.map((it, i) => {
    const tasks = it.tasks ?? [];
    const lead = it.breakdown?.at(-1)?.agentName;
    return {
      id: it.id,
      title: `Épico ${i + 1} · ${it.title}`,
      owner,
      status: PLAN_ITEM_LABEL[it.status],
      note:
        it.status === 'PENDING'
          ? 'O Tech Lead quebra este épico em tarefas quando ele começar.'
          : it.status === 'BREAKDOWN'
            ? `${lead ?? 'O Tech Lead'} está lendo o código e quebrando em tarefas…`
            : it.status === 'AWAITING_APPROVAL'
              ? 'Tarefas propostas: aprove o épico no plano para a equipe começar.'
              : null,
      cards: tasks.map((t) => taskCard(t, tasks, flows)),
    };
  });
}

/**
 * The board (ADR-0023): each epic of a plan is a lane owned by the product owner; its tasks
 * move through the columns, each with its developer and a link to its pull request.
 */
export function BoardView({
  plans,
  flows,
  initialPlanId,
  onOpenFlow,
  onOpenPlan,
}: {
  plans: readonly Plan[];
  flows: readonly Flow[];
  initialPlanId?: string;
  onOpenFlow: (id: string) => void;
  onOpenPlan: (id: string) => void;
}) {
  const [chosen, setChosen] = useState(initialPlanId);
  const plan =
    plans.find((p) => p.id === chosen) ??
    plans.find((p) => p.status !== 'SUCCEEDED' && p.status !== 'CANCELLED') ??
    plans[0];
  if (!plan) {
    return (
      <p className="text-sm text-ink-soft">
        Sem plano ainda. Crie um em "Planos": cada etapa vira um épico com tarefas no board.
      </p>
    );
  }
  const lanes = boardLanes(plan, flows);
  const cards = lanes.flatMap((l) => l.cards);
  const count = (c: BoardColumn) => cards.filter((k) => k.column === c).length;

  return (
    <div data-testid="board" className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {plans.length > 1 && (
          <select
            data-testid="board-plan"
            className="max-w-md rounded-lg border border-line bg-paper px-2 py-1 text-xs"
            value={plan.id}
            onChange={(e) => setChosen(e.target.value)}
          >
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.request.goal.slice(0, 80)}
              </option>
            ))}
          </select>
        )}
        <p className="min-w-0 flex-1 truncate text-sm font-semibold" title={plan.request.goal}>
          {plans.length > 1 ? '' : plan.request.goal}
        </p>
        <button type="button" className={btn} onClick={() => onOpenPlan(plan.id)}>
          Abrir plano
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="grid min-w-[56rem] grid-cols-4 gap-2">
          {BOARD_COLUMNS.map((c) => (
            <div
              key={c.id}
              className="sticky top-0 z-10 flex items-center justify-between rounded-lg bg-paper-2 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-ink-soft uppercase"
            >
              {c.label}
              <span data-testid={`board-count-${c.id}`}>{count(c.id)}</span>
            </div>
          ))}
          {lanes.map((lane) => (
            <section
              key={lane.id}
              data-testid="board-lane"
              className="col-span-4 mt-2 rounded-xl border border-line"
            >
              <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
                <h4 className="text-sm font-bold">{lane.title}</h4>
                {lane.status && (
                  <span
                    data-testid="board-lane-status"
                    className="rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold"
                  >
                    {lane.status}
                  </span>
                )}
                {lane.owner && (
                  <span className="ml-auto text-[11px] text-ink-soft">
                    Dono: <b className="text-ink">{lane.owner}</b> (PO)
                  </span>
                )}
              </header>
              {lane.note && <p className="px-3 pt-2 text-xs text-ink-soft">{lane.note}</p>}
              <div className="grid grid-cols-4 gap-2 p-2">
                {BOARD_COLUMNS.map((c) => (
                  <ul key={c.id} className="min-h-10 space-y-2">
                    {lane.cards
                      .filter((k) => k.column === c.id)
                      .map((k) => (
                        <BoardCard key={k.id} card={k} onOpenFlow={onOpenFlow} />
                      ))}
                  </ul>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function BoardCard({ card: k, onOpenFlow }: { card: Card; onOpenFlow: (id: string) => void }) {
  return (
    <li
      data-testid="board-card"
      data-column={k.column}
      className={`rounded-lg border bg-paper p-2 text-xs shadow-sm ${
        k.column === 'merge' ? 'border-accent' : 'border-line'
      }`}
    >
      <p className={`font-semibold ${k.note === 'Pulada' ? 'line-through text-ink-soft' : ''}`}>
        {k.title}
        {k.ui && <span className="ml-1 text-[10px] font-normal text-accent-2">tela</span>}
      </p>
      {k.who && <p className="mt-0.5 text-[11px] text-ink-soft">👤 {k.who}</p>}
      {k.note && <p className="mt-0.5 text-[11px] text-accent">{k.note}</p>}
      {(k.prUrl || k.flowId) && (
        <p className="mt-1.5 flex flex-wrap items-center gap-2">
          {k.prUrl && (
            <a
              data-testid="board-card-pr"
              href={k.prUrl}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-accent-2 hover:underline"
            >
              PR #{k.prNumber} ↗
            </a>
          )}
          {k.flowId && (
            <button
              type="button"
              data-testid="board-card-open"
              className="text-ink-soft hover:text-ink hover:underline"
              onClick={() => onOpenFlow(k.flowId as string)}
            >
              ver tarefa
            </button>
          )}
        </p>
      )}
    </li>
  );
}
