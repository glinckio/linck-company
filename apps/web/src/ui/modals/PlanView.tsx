import type { DeepReadonly, FloorId, Project } from '@empresa/core';
import { useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { useAgentDetail } from '../../runner/agent-activity.ts';
import { actOnPlan, startProjectPlan, useFlowsStore } from '../../runner/flows-store.ts';
import type { Plan, PlanAction } from '../../runner/runner-api.ts';
import {
  itemLabel,
  PLAN_STATUS_LABEL,
  planCurrent,
  planDone,
  teamFor,
  usd,
} from '../../runner/team-flow.ts';
import { btn, btnPrimary, input } from '../shared/ui.tsx';
import { ROLE_LABEL } from '../theme/labels.ts';

/** Only GitHub PR links become clickable. */
const safePrUrl = (url: string | null) =>
  url && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(url) ? url : null;

const STATUS_CHIP: Record<Plan['status'], string> = {
  PLANNING: 'bg-accent text-night',
  RUNNING: 'bg-accent text-night',
  AWAITING_APPROVAL: 'bg-ink text-paper',
  PAUSED: 'border border-ink text-ink',
  SUCCEEDED: 'border border-line text-ink',
  CANCELLED: 'border border-line text-ink-soft',
};

export function PlanChip({ status, testId }: { status: Plan['status']; testId?: string }) {
  return (
    <span
      data-testid={testId}
      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_CHIP[status]}`}
    >
      {PLAN_STATUS_LABEL[status]}
    </span>
  );
}

/** The director's goal; the product owner turns it into steps (ADR-0016). */
export function PlanForm({
  project,
  onStarted,
  onCancel,
  initialGoal = '',
}: {
  project: DeepReadonly<Project>;
  onStarted: (p: Plan) => void;
  onCancel: (() => void) | null;
  /** Filled from a meeting's minutes (ADR-0019); the director still edits and starts it. */
  initialGoal?: string;
}) {
  const employees = useSimStore((s) => s.employees);
  const [goal, setGoal] = useState(initialGoal);
  const [budget, setBudget] = useState('5');
  const [setup, setSetup] = useState('');
  const [test, setTest] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!project.repository) return;
    const budgetUsd = Number(budget.replace(',', '.'));
    if (!goal.trim()) return setError('Diga o objetivo do plano.');
    if (!Number.isFinite(budgetUsd) || budgetUsd <= 0 || budgetUsd > 1000) {
      return setError('Limite entre US$ 0,01 e US$ 1.000.');
    }
    const floor = project.floorId as FloorId;
    const team = teamFor(employees, floor);
    if ('missing' in team) {
      return setError(
        `Falta agente na equipe: ${team.missing.map((r) => ROLE_LABEL[r]).join(', ')}.`,
      );
    }
    setBusy(true);
    setError(null);
    const result = await startProjectPlan({
      floorId: floor,
      repository: project.repository,
      projectId: project.id,
      projectName: project.name,
      goal: goal.trim(),
      budgetUsd,
      ...(setup.trim() ? { setupCommand: setup.trim() } : {}),
      ...(test.trim() ? { testCommand: test.trim() } : {}),
      team: team.team,
    });
    setBusy(false);
    if (typeof result === 'string') setError(result);
    else onStarted(result);
  };

  return (
    <div data-testid="plan-form" className="space-y-2">
      <h3 className="text-base font-bold">Novo plano</h3>
      <p className="text-xs text-ink-soft">
        Para algo grande: o PO lê o repositório e quebra o objetivo em etapas pequenas. Você aprova
        o plano e a arquitetura de cada etapa; cada etapa vira um PR e a próxima começa depois do
        seu merge.
      </p>
      <textarea
        data-testid="plan-goal"
        className={input}
        rows={7}
        placeholder="Objetivo (ex.: v1 da loja com catálogo, carrinho e checkout)"
        maxLength={5000}
        value={goal}
        onChange={(e) => setGoal(e.target.value)}
      />
      <div className="grid grid-cols-3 gap-2">
        <label className="text-[11px] text-ink-soft">
          Limite de gasto (US$)
          <input
            data-testid="plan-budget"
            className={input}
            inputMode="decimal"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          />
        </label>
        <label className="text-[11px] text-ink-soft">
          Instalar (opcional)
          <input
            data-testid="plan-setup"
            className={input}
            placeholder="npm ci"
            value={setup}
            onChange={(e) => setSetup(e.target.value)}
          />
        </label>
        <label className="text-[11px] text-ink-soft">
          Testes (opcional)
          <input
            data-testid="plan-test"
            className={input}
            placeholder="npm test"
            value={test}
            onChange={(e) => setTest(e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p data-testid="plan-form-error" className="text-xs text-accent">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="plan-submit"
          className={btnPrimary}
          disabled={busy}
          onClick={() => void submit()}
        >
          {busy ? 'Enviando…' : 'Pedir plano ao PO'}
        </button>
        {onCancel && (
          <button type="button" className={btn} onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>
      <p className="text-[11px] text-ink-soft">
        O limite usa o custo estimado da Contabilidade; ao passar dele, o plano pausa antes da
        próxima etapa.
      </p>
    </div>
  );
}

type Draft = Array<{ title: string; description: string }>;

/** A plan: approval of the steps, then progress step by step with PRs and pauses. */
export function PlanDetail({ plan, onOpenFlow }: { plan: Plan; onOpenFlow: (id: string) => void }) {
  const flows = useFlowsStore((s) => s.flows);
  const employees = useSimStore((s) => s.employees);
  const details = useAgentDetail((s) => s.detail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [budget, setBudget] = useState<string | null>(null);
  const current = planCurrent(plan);
  const awaiting = plan.status === 'AWAITING_APPROVAL';
  const open = plan.status !== 'SUCCEEDED' && plan.status !== 'CANCELLED';
  const document = plan.planning.findLast((p) => p.document)?.document ?? null;
  const planner = plan.planning.at(-1);
  const plannerLive = employees.find((e) => e.name === planner?.agentName);
  const items: Draft =
    draft ?? plan.items.map(({ title, description }) => ({ title, description }));

  const act = async (action: PlanAction) => {
    setBusy(true);
    setError(null);
    const failure = await actOnPlan(plan.id, action);
    setBusy(false);
    if (failure) setError(failure);
    return failure === null;
  };
  const approve = async () => {
    if (draft && !(await act({ action: 'items', items: draft }))) return;
    setDraft(null);
    await act({ action: 'approve' });
  };
  const revise = async () => {
    if (!comment.trim()) return setError('Escreva o ajuste que você quer no plano.');
    if (await act({ action: 'revise', comment: comment.trim() })) {
      setComment('');
      setDraft(null);
    }
  };
  const saveBudget = async () => {
    const value = Number((budget ?? '').replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0 || value > 1000) {
      return setError('Limite entre US$ 0,01 e US$ 1.000.');
    }
    if (await act({ action: 'budget', budgetUsd: value })) setBudget(null);
  };
  const edit = (i: number, patch: Partial<Draft[number]>) =>
    setDraft(items.map((it, k) => (k === i ? { ...it, ...patch } : it)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...items];
    const [it] = next.splice(i, 1);
    if (it) next.splice(i + by, 0, it);
    setDraft(next);
  };

  return (
    <div data-testid="plan-detail" className="space-y-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">Plano</p>
          <h3 className="text-lg leading-tight font-bold whitespace-pre-wrap">
            {plan.request.goal}
          </h3>
        </div>
        <PlanChip status={plan.status} testId="plan-status" />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {plan.items.length > 0 && (
          <span data-testid="plan-progress">
            <b>
              {planDone(plan)} de {plan.items.length}
            </b>{' '}
            etapas feitas
          </span>
        )}
        <span data-testid="plan-spent">
          Gasto estimado <b>{usd(plan.spentUsd)}</b> de {usd(plan.request.budgetUsd)}
        </span>
        {open &&
          (budget === null ? (
            <button
              type="button"
              data-testid="plan-budget-edit"
              className="text-accent-2 hover:underline"
              onClick={() => setBudget(String(plan.request.budgetUsd))}
            >
              mudar limite
            </button>
          ) : (
            <span className="flex items-center gap-1">
              <input
                data-testid="plan-budget-input"
                className={`${input} w-20`}
                inputMode="decimal"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
              <button
                type="button"
                data-testid="plan-budget-save"
                className={btn}
                disabled={busy}
                onClick={() => void saveBudget()}
              >
                Salvar
              </button>
            </span>
          ))}
      </div>

      {plan.error && (
        <p
          data-testid="plan-error"
          className="rounded-xl border border-ink/30 bg-paper-2 px-3 py-2 text-xs"
        >
          <span className="font-semibold">Pausado: </span>
          {plan.error}
        </p>
      )}
      {error && <p className="text-xs text-accent">{error}</p>}

      {open && (
        <div className="flex flex-wrap gap-2">
          {plan.status === 'PAUSED' && (
            <button
              type="button"
              data-testid="plan-retry"
              className={btnPrimary}
              disabled={busy}
              title="Retoma de onde parou; o que já foi feito é aproveitado"
              onClick={() => void act({ action: 'retry' })}
            >
              Retomar plano
            </button>
          )}
          {plan.approvedAt && current && (
            <button
              type="button"
              data-testid="plan-skip"
              className={btn}
              disabled={busy}
              onClick={() => void act({ action: 'skip' })}
            >
              Pular etapa {current.index + 1}
            </button>
          )}
          <button
            type="button"
            data-testid="plan-cancel"
            className={btn}
            disabled={busy}
            onClick={() => void act({ action: 'cancel' })}
          >
            Cancelar plano
          </button>
        </div>
      )}

      {plan.status === 'PLANNING' && (
        <p className="rounded-xl border border-line bg-paper-2 px-3 py-2 text-xs">
          <span className="animate-pulse text-accent">●</span> {planner?.agentName ?? 'O PO'} está
          lendo o repositório e escrevendo as etapas…
          {plannerLive && details[plannerLive.id] && (
            <span className="block truncate text-ink-soft">{details[plannerLive.id]}</span>
          )}
        </p>
      )}

      {document && (
        <details className="text-xs" open={awaiting}>
          <summary className="cursor-pointer text-ink-soft">
            Análise do PO{planner ? ` · ${planner.agentName}` : ''}
          </summary>
          <pre
            data-testid="plan-doc"
            className="mt-1 max-h-60 overflow-auto rounded-xl bg-paper-2 p-3 text-xs whitespace-pre-wrap"
          >
            {document}
          </pre>
        </details>
      )}

      {awaiting ? (
        <div className="space-y-2 rounded-xl border border-accent bg-paper-2 p-3">
          <p className="text-sm font-semibold">
            O plano espera sua aprovação{' '}
            <span className="font-normal text-ink-soft">
              · edite, reordene ou remova etapas antes de aprovar
            </span>
          </p>
          <ol className="space-y-2">
            {items.map((it, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: draft rows have no id
              <li key={i} data-testid="plan-draft-item" className="rounded-lg bg-paper p-2">
                <div className="flex items-center gap-1">
                  <span className="w-5 text-xs font-bold text-ink-soft">{i + 1}.</span>
                  <input
                    data-testid="plan-draft-title"
                    className={`${input} flex-1 font-semibold`}
                    maxLength={150}
                    value={it.title}
                    onChange={(e) => edit(i, { title: e.target.value })}
                  />
                  <button
                    type="button"
                    className={btn}
                    disabled={i === 0}
                    aria-label="Subir etapa"
                    onClick={() => move(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={btn}
                    disabled={i === items.length - 1}
                    aria-label="Descer etapa"
                    onClick={() => move(i, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    data-testid="plan-draft-remove"
                    className={btn}
                    disabled={items.length === 1}
                    aria-label="Remover etapa"
                    onClick={() => setDraft(items.filter((_, k) => k !== i))}
                  >
                    ✕
                  </button>
                </div>
                <textarea
                  className={`${input} mt-1 text-xs`}
                  rows={2}
                  maxLength={4000}
                  value={it.description}
                  onChange={(e) => edit(i, { description: e.target.value })}
                />
              </li>
            ))}
          </ol>
          <button
            type="button"
            data-testid="plan-draft-add"
            className={btn}
            disabled={items.length >= 15}
            onClick={() => setDraft([...items, { title: '', description: '' }])}
          >
            + Etapa
          </button>
          <textarea
            data-testid="plan-revise-text"
            className={input}
            rows={2}
            placeholder="Ou peça ao PO outro plano (ex.: junte as etapas 2 e 3)"
            maxLength={4000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              data-testid="plan-approve"
              className={btnPrimary}
              disabled={busy}
              onClick={() => void approve()}
            >
              Aprovar plano{draft ? ' com as mudanças' : ''}
            </button>
            <button
              type="button"
              data-testid="plan-revise"
              className={btn}
              disabled={busy}
              onClick={() => void revise()}
            >
              Pedir outro plano
            </button>
          </div>
        </div>
      ) : (
        plan.items.length > 0 && (
          <div>
            <h4 className="mb-1 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
              Etapas
            </h4>
            <ol className="divide-y divide-line rounded-xl border border-line">
              {plan.items.map((it, i) => {
                const flow = flows.find((f) => f.id === it.flowId);
                const isCurrent = current?.item.id === it.id && open;
                const pr = safePrUrl(it.pullRequestUrl);
                return (
                  <li
                    key={it.id}
                    data-testid="plan-item"
                    className={`grid grid-cols-[1.5rem_1fr_auto] items-start gap-2 px-3 py-2 text-xs ${isCurrent ? 'bg-paper-2' : ''}`}
                  >
                    <span className="font-bold text-ink-soft">{i + 1}.</span>
                    <details className="min-w-0">
                      <summary
                        className={`cursor-pointer font-semibold ${it.status === 'SKIPPED' ? 'line-through text-ink-soft' : ''}`}
                      >
                        {it.title}
                      </summary>
                      <p className="mt-1 whitespace-pre-wrap text-ink-soft">{it.description}</p>
                    </details>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span
                        data-testid="plan-item-status"
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${isCurrent ? 'bg-ink text-paper' : 'border border-line'}`}
                      >
                        {itemLabel(it, flow)}
                      </span>
                      {pr && (
                        <a
                          data-testid="plan-item-pr"
                          href={pr}
                          target="_blank"
                          rel="noreferrer"
                          className="text-accent-2 hover:underline"
                        >
                          PR #{it.pullRequestNumber} ↗
                        </a>
                      )}
                      {it.flowId && (
                        <button
                          type="button"
                          data-testid="plan-item-open"
                          className={btn}
                          onClick={() => onOpenFlow(it.flowId as string)}
                        >
                          Ver tarefa
                        </button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
            {current?.item.status === 'WAITING_MERGE' && plan.status === 'RUNNING' && (
              <p className="mt-2 text-[11px] text-ink-soft">
                Revise e faça o merge do PR #{current.item.pullRequestNumber}: a etapa seguinte
                começa sozinha em até 1 minuto depois do merge.
              </p>
            )}
          </div>
        )
      )}
    </div>
  );
}
