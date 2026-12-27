import type { DeepReadonly, FloorId, Project } from '@empresa/core';
import { useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { useAgentDetail } from '../../runner/agent-activity.ts';
import { attentionItems } from '../../runner/attention.ts';
import {
  actOnFlow,
  flowsOf,
  plansOf,
  startTeamFlow,
  useFlowsStore,
} from '../../runner/flows-store.ts';
import type { Flow, FlowStep, Plan } from '../../runner/runner-api.ts';
import { useRunnerStore } from '../../runner/runner-store.ts';
import {
  duration,
  FLOW_STATUS_LABEL,
  isActiveFlow,
  isOpenPlan,
  pendingArchitecture,
  planDone,
  STEP_LABEL,
  teamFor,
  teamProject,
} from '../../runner/team-flow.ts';
import { useFlowsPolling } from '../panels/ProjectsPanel.tsx';
import { Modal } from '../shared/Modal.tsx';
import { btn, btnPrimary, input } from '../shared/ui.tsx';
import { PROJECT_STATUS_LABEL, ROLE_LABEL } from '../theme/labels.ts';
import { BoardView } from './BoardView.tsx';
import { PlanChip, PlanDetail, PlanForm } from './PlanView.tsx';

const close = () => useUiStore.getState().openModal(null);

/** Only GitHub PR links become clickable. */
const safePrUrl = (url: string | null) =>
  url && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(url) ? url : null;

const when = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const STATUS_CHIP: Record<Flow['status'], string> = {
  RUNNING: 'bg-accent text-night',
  AWAITING_APPROVAL: 'bg-ink text-paper',
  SUCCEEDED: 'border border-line text-ink',
  FAILED: 'border border-ink text-ink',
  CANCELLED: 'border border-line text-ink-soft',
};

function StatusChip({ status, testId }: { status: Flow['status']; testId?: string }) {
  return (
    <span
      data-testid={testId}
      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_CHIP[status]}`}
    >
      {FLOW_STATUS_LABEL[status]}
    </span>
  );
}

type Selection =
  { kind: 'plan' | 'flow'; id: string } | { kind: 'new-plan' } | { kind: 'new-flow' } | null;

type Tab = 'plans' | 'board' | 'tasks';

/**
 * A project's agent team (ADR-0014, ADR-0016), full screen. Two tabs: plans (big goals in
 * steps) and one-off tasks; the list on the left, the chosen plan or task on the right, each
 * with its own scroll. A plan waiting for approval shows the PO's analysis beside its steps.
 */
export function TeamTasksModal({
  projectId,
  create,
  planGoal,
  focus,
}: {
  projectId: string;
  create?: boolean;
  planGoal?: string;
  focus?: { kind: 'plan' | 'flow' | 'board'; id: string };
}) {
  useFlowsPolling();
  const allFlows = useFlowsStore((s) => s.flows);
  const allPlans = useFlowsStore((s) => s.plans);
  const loadError = useFlowsStore((s) => s.error);
  const connected = useRunnerStore((s) => s.url !== null);
  const saved = useSimStore((s) => s.projects.find((p) => p.id === projectId));
  const { project, local } = teamProject(saved, projectId, allFlows, allPlans, focus?.id);
  // Another browser's project may share the id with one of this browser: only the same repository.
  const same = (r: { repository?: string }) =>
    local || !r.repository || r.repository === project?.repository;
  const flows = flowsOf(allFlows, projectId).filter((f) => same(f.request));
  const plans = plansOf(allPlans, projectId).filter((p) => same(p.request));
  const planOfFlow = new Map<string, Plan>();
  for (const p of plans) {
    for (const i of p.items) {
      if (i.flowId) planOfFlow.set(i.flowId, p);
      for (const t of i.tasks ?? []) if (t.flowId) planOfFlow.set(t.flowId, p);
    }
  }
  const oneOff = flows.filter((f) => !planOfFlow.has(f.id));

  const [selection, setSelection] = useState<Selection>(
    focus?.kind === 'board'
      ? null
      : focus
        ? { kind: focus.kind, id: focus.id }
        : planGoal
          ? { kind: 'new-plan' }
          : create
            ? { kind: 'new-flow' }
            : null,
  );
  const [tab, setTab] = useState<Tab>(() => {
    if (planGoal) return 'plans';
    if (create) return 'tasks';
    if (focus?.kind === 'flow') {
      const inPlan = allPlans.some((p) => p.items.some((i) => i.flowId === focus.id));
      return inPlan ? 'plans' : 'tasks';
    }
    if (focus?.kind === 'plan') return 'plans';
    if (focus?.kind === 'board') return 'board';
    return plans.length > 0 || oneOff.length === 0 ? 'plans' : 'tasks';
  });
  if (!project) {
    return (
      <Modal title="Equipe de agentes" onClose={close} testId="team-tasks">
        <p data-testid="team-missing" className="text-sm">
          Este trabalho não está mais no runner, e o projeto dele não existe neste navegador.
        </p>
      </Modal>
    );
  }

  const attention = attentionItems(flows, plans);
  const waits = (kind: 'plan' | 'flow', id: string) =>
    attention.some(
      (a) =>
        (a.target.kind === kind || (kind === 'plan' && a.target.kind === 'board')) &&
        a.target.id === id,
    );
  const plansWaiting = attention.filter(
    (a) => a.target.kind !== 'flow' || planOfFlow.has(a.target.id),
  ).length;
  const mergesWaiting = attention.filter((a) => a.target.kind === 'board').length;
  const openFlow = (id: string) => {
    setTab(planOfFlow.has(id) ? 'plans' : 'tasks');
    setSelection({ kind: 'flow', id });
  };
  const tasksWaiting = attention.filter(
    (a) => a.target.kind === 'flow' && !planOfFlow.has(a.target.id),
  ).length;

  const fallback: Selection =
    tab === 'plans'
      ? (plans.find((p) => waits('plan', p.id)) ?? plans.find(isOpenPlan) ?? plans[0])
        ? {
            kind: 'plan',
            id: (
              (plans.find((p) => waits('plan', p.id)) ?? plans.find(isOpenPlan) ?? plans[0]) as Plan
            ).id,
          }
        : null
      : oneOff[0]
        ? { kind: 'flow', id: (oneOff.find((f) => waits('flow', f.id)) ?? oneOff[0]).id }
        : null;
  // A selection from the other tab does not show here.
  const fits =
    selection &&
    (tab === 'plans'
      ? selection.kind === 'new-plan' ||
        selection.kind === 'plan' ||
        (selection.kind === 'flow' && planOfFlow.has(selection.id))
      : selection.kind === 'new-flow' ||
        (selection.kind === 'flow' && !planOfFlow.has(selection.id)));
  const shown = fits ? selection : fallback;
  const plan = shown?.kind === 'plan' ? plans.find((p) => p.id === shown.id) : undefined;
  const flow = shown?.kind === 'flow' ? flows.find((f) => f.id === shown.id) : undefined;
  const parent = flow ? planOfFlow.get(flow.id) : undefined;
  const item = (active: boolean, waiting: boolean) =>
    `w-full rounded-lg px-2.5 py-2 text-left text-xs ${
      active ? 'bg-paper-2 ring-1 ring-accent' : 'hover:bg-paper-2'
    } ${waiting ? 'border-l-2 border-accent' : ''}`;
  const tabBtn = (t: Tab) =>
    `flex items-center gap-2 rounded-t-lg border-b-2 px-4 py-2 text-sm font-semibold ${
      tab === t ? 'border-accent text-ink' : 'border-transparent text-ink-soft hover:text-ink'
    }`;
  const badge = (n: number) =>
    n > 0 ? (
      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[10px] text-night">
        {n}
      </span>
    ) : null;

  return (
    <Modal title={`${project.name} · Equipe de agentes`} onClose={close} testId="team-tasks" fill>
      <div className="shrink-0">
        {local ? (
          <ProjectHeader project={project} />
        ) : (
          <p data-testid="team-other-browser" className="text-xs text-ink-soft">
            {project.repository} · Projeto criado em outro navegador ou endereço: ele não aparece na
            lista daqui, mas você acompanha e aprova o trabalho normalmente.
          </p>
        )}
        {!connected && (
          <p data-testid="team-flows-offline" className="mt-3 text-xs text-ink-soft">
            Conecte o runner na Contabilidade (Marcos, 1º andar) para a equipe trabalhar.
          </p>
        )}
        {loadError && <p className="mt-2 text-xs text-accent">{loadError}</p>}
      </div>
      {project.repository && connected && (
        <>
          <div className="mt-3 flex shrink-0 items-end gap-1 border-b border-line">
            <button
              type="button"
              data-testid="team-tab-plans"
              aria-pressed={tab === 'plans'}
              className={tabBtn('plans')}
              onClick={() => setTab('plans')}
            >
              Planos <span className="text-ink-soft">({plans.length})</span>
              {badge(plansWaiting)}
            </button>
            <button
              type="button"
              data-testid="team-tab-board"
              aria-pressed={tab === 'board'}
              className={tabBtn('board')}
              onClick={() => setTab('board')}
            >
              Board
              {badge(mergesWaiting)}
            </button>
            <button
              type="button"
              data-testid="team-tab-tasks"
              aria-pressed={tab === 'tasks'}
              className={tabBtn('tasks')}
              onClick={() => setTab('tasks')}
            >
              Tarefas avulsas <span className="text-ink-soft">({oneOff.length})</span>
              {badge(tasksWaiting)}
            </button>
            <span className="ml-auto pb-1.5">
              {tab === 'board' ? null : tab === 'plans' ? (
                <button
                  type="button"
                  data-testid="plan-new"
                  className={btnPrimary}
                  onClick={() => setSelection({ kind: 'new-plan' })}
                >
                  + Novo plano
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="team-flow-new"
                  className={btnPrimary}
                  onClick={() => setSelection({ kind: 'new-flow' })}
                >
                  + Nova tarefa
                </button>
              )}
            </span>
          </div>
          {tab === 'board' ? (
            <div className="flex min-h-0 flex-1 flex-col pt-3">
              <BoardView
                plans={plans}
                flows={flows}
                {...(focus?.kind === 'board' ? { initialPlanId: focus.id } : {})}
                onOpenFlow={openFlow}
                onOpenPlan={(id) => {
                  setTab('plans');
                  setSelection({ kind: 'plan', id });
                }}
              />
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-[19rem_minmax(0,1fr)] gap-5 pt-3">
              <aside className="min-h-0 overflow-y-auto border-r border-line pr-3">
                {tab === 'plans' ? (
                  plans.length === 0 ? (
                    <p className="text-xs text-ink-soft">
                      Nenhum plano. Use para algo grande: o PO quebra o objetivo em etapas e cada
                      etapa vira um PR.
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {plans.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            data-testid="plan-tab"
                            className={item(
                              plan?.id === p.id || parent?.id === p.id,
                              waits('plan', p.id),
                            )}
                            onClick={() => setSelection({ kind: 'plan', id: p.id })}
                          >
                            <span className="line-clamp-2 font-semibold">{p.request.goal}</span>
                            <span className="mt-1 flex items-center justify-between gap-1 text-[10px] text-ink-soft">
                              {p.items.length > 0
                                ? `${planDone(p)}/${p.items.length} etapas`
                                : when(p.createdAt)}
                              <PlanChip status={p.status} />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )
                ) : oneOff.length === 0 ? (
                  <p className="text-xs text-ink-soft">
                    Nenhuma tarefa avulsa. Use para algo pequeno: requisitos, arquitetura para você
                    aprovar, implementação, revisão e PR.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {oneOff.map((f) => (
                      <li key={f.id}>
                        <button
                          type="button"
                          data-testid="team-flow-tab"
                          className={item(flow?.id === f.id, waits('flow', f.id))}
                          onClick={() => setSelection({ kind: 'flow', id: f.id })}
                        >
                          <span className="block truncate font-semibold">{f.request.title}</span>
                          <span className="mt-1 flex items-center justify-between gap-1 text-[10px] text-ink-soft">
                            {when(f.createdAt)}
                            <StatusChip status={f.status} />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </aside>
              <section className="min-h-0 min-w-0 overflow-y-auto pr-2 pb-4">
                {shown?.kind === 'new-plan' ? (
                  <PlanForm
                    project={project}
                    {...(planGoal ? { initialGoal: planGoal } : {})}
                    onCancel={plans.length === 0 ? null : () => setSelection(null)}
                    onStarted={(p) => setSelection({ kind: 'plan', id: p.id })}
                  />
                ) : shown?.kind === 'new-flow' ? (
                  <FlowForm
                    project={project}
                    onCancel={oneOff.length === 0 ? null : () => setSelection(null)}
                    onStarted={(f) => setSelection({ kind: 'flow', id: f.id })}
                  />
                ) : plan ? (
                  <PlanDetail
                    key={plan.id}
                    plan={plan}
                    onOpenFlow={(id) => setSelection({ kind: 'flow', id })}
                  />
                ) : flow ? (
                  <>
                    {parent && (
                      <button
                        type="button"
                        data-testid="flow-back-plan"
                        className="mb-2 text-xs text-accent-2 hover:underline"
                        onClick={() => setSelection({ kind: 'plan', id: parent.id })}
                      >
                        ← Voltar ao plano
                      </button>
                    )}
                    <FlowDetail key={flow.id} flow={flow} />
                  </>
                ) : (
                  <p className="text-sm text-ink-soft">
                    {tab === 'plans'
                      ? 'Crie um plano em "+ Novo plano".'
                      : 'Crie uma tarefa em "+ Nova tarefa".'}
                  </p>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

function ProjectHeader({ project: p }: { project: DeepReadonly<Project> }) {
  const [repo, setRepo] = useState(p.repository ?? '');
  const [error, setError] = useState<string | null>(null);
  const repoUrl = p.repository ? `https://github.com/${p.repository}` : null;
  const setStatus = (status: Project['status']) =>
    simulationHost.dispatch({ type: 'SetProjectStatus', projectId: p.id, status });
  const saveRepo = () => {
    const r = simulationHost.dispatch({
      type: 'SetProjectRepository',
      projectId: p.id,
      repository: repo,
    });
    setError(r.ok ? null : 'Use o formato dono/repositório.');
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-ink-soft">{p.client ?? 'Sem cliente'}</span>
      {repoUrl ? (
        <a
          href={repoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-accent-2 hover:underline"
        >
          {p.repository} ↗
        </a>
      ) : (
        <span className="text-ink-soft">Sem repositório</span>
      )}
      <span
        data-testid="project-status"
        className="rounded-full border border-line px-2 py-0.5 font-semibold"
      >
        {PROJECT_STATUS_LABEL[p.status]}
      </span>
      <span className="ml-auto flex gap-1">
        {p.status === 'ACTIVE' ? (
          <>
            <button type="button" className={btn} onClick={() => setStatus('PAUSED')}>
              Pausar projeto
            </button>
            <button
              type="button"
              data-testid="project-finish"
              className={btn}
              onClick={() => setStatus('DONE')}
            >
              Concluir projeto
            </button>
          </>
        ) : (
          <button
            type="button"
            data-testid="project-reopen"
            className={btn}
            onClick={() => setStatus('ACTIVE')}
          >
            Reabrir projeto
          </button>
        )}
      </span>
      <details className="w-full" open={!p.repository}>
        <summary className="cursor-pointer text-ink-soft">Repositório da equipe</summary>
        <div className="mt-1 flex gap-1">
          <input
            data-testid="project-repo-input"
            className={input}
            placeholder="dono/repositório no GitHub"
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
          />
          <button
            type="button"
            data-testid="project-repo-save"
            className={btn}
            disabled={repo.trim() === (p.repository ?? '')}
            onClick={saveRepo}
          >
            Salvar
          </button>
        </div>
        {error && <p className="mt-1 text-accent">{error}</p>}
      </details>
    </div>
  );
}

function FlowForm({
  project,
  onStarted,
  onCancel,
}: {
  project: DeepReadonly<Project>;
  onStarted: (f: Flow) => void;
  onCancel: (() => void) | null;
}) {
  const employees = useSimStore((s) => s.employees);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [setup, setSetup] = useState('');
  const [test, setTest] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!project.repository) return;
    if (!title.trim() || !description.trim()) {
      setError('Diga o título e o que a equipe deve fazer.');
      return;
    }
    const floor = project.floorId as FloorId;
    const team = teamFor(employees, floor);
    if ('missing' in team) {
      setError(`Falta agente na equipe: ${team.missing.map((r) => ROLE_LABEL[r]).join(', ')}.`);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await startTeamFlow({
      floorId: floor,
      repository: project.repository,
      projectId: project.id,
      projectName: project.name,
      title: title.trim(),
      description: description.trim(),
      ...(setup.trim() ? { setupCommand: setup.trim() } : {}),
      ...(test.trim() ? { testCommand: test.trim() } : {}),
      team: team.team,
    });
    setBusy(false);
    if (typeof result === 'string') setError(result);
    else onStarted(result);
  };

  return (
    <div data-testid="team-flow-form" className="space-y-2">
      <h3 className="text-base font-bold">Nova tarefa avulsa</h3>
      <input
        data-testid="team-flow-title"
        className={input}
        placeholder="Título (ex.: Página de contato)"
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <textarea
        data-testid="team-flow-desc"
        className={input}
        rows={8}
        placeholder="O que a equipe deve fazer"
        maxLength={8000}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <div className="grid grid-cols-2 gap-2">
        <input
          data-testid="team-flow-setup"
          className={input}
          placeholder="Instalar (opcional, ex.: npm ci)"
          value={setup}
          onChange={(e) => setSetup(e.target.value)}
        />
        <input
          data-testid="team-flow-test"
          className={input}
          placeholder="Testes (opcional, ex.: npm test)"
          value={test}
          onChange={(e) => setTest(e.target.value)}
        />
      </div>
      {error && (
        <p data-testid="team-flow-form-error" className="text-xs text-accent">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="team-flow-submit"
          className={btnPrimary}
          disabled={busy}
          onClick={() => void submit()}
        >
          {busy ? 'Enviando…' : 'Entregar à equipe'}
        </button>
        {onCancel && (
          <button type="button" className={btn} onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>
      <p className="text-[11px] text-ink-soft">
        Usa sua assinatura do Claude e abre um PR em {project.repository}. O merge é sempre seu.
      </p>
    </div>
  );
}

const STEP_ICON: Record<FlowStep['status'], string> = {
  DONE: '✓',
  FAILED: '✕',
  RUNNING: '●',
  CANCELLED: '–',
};

function FlowDetail({ flow }: { flow: Flow }) {
  const employees = useSimStore((s) => s.employees);
  const details = useAgentDetail((s) => s.detail);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const withDocs = flow.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.document);
  const [stepIndex, setStepIndex] = useState<number | null>(withDocs.at(-1)?.i ?? null);
  const architecture = pendingArchitecture(flow);
  const pr = safePrUrl(flow.pullRequestUrl);
  const shown = stepIndex === null ? null : flow.steps[stepIndex];

  const act = async (action: 'approve' | 'revise' | 'cancel' | 'retry') => {
    if (action === 'revise' && !comment.trim()) {
      setError('Escreva o ajuste que você quer.');
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await actOnFlow(flow.id, action, comment.trim());
    setBusy(false);
    if (failure) setError(failure);
    else setComment('');
  };

  const liveDetail = (step: FlowStep) => {
    const who = employees.find((e) => e.name === step.agentName);
    return who ? details[who.id] : null;
  };

  return (
    <div data-testid="team-flow-item" className="space-y-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-tight font-bold">{flow.request.title}</h3>
          <p className="text-[11px] text-ink-soft">
            Pedida em {when(flow.createdAt)} · branch {flow.branch}
          </p>
        </div>
        <StatusChip status={flow.status} testId="team-flow-status" />
      </div>

      <div className="flex flex-wrap gap-2">
        {pr && (
          <a
            data-testid="team-flow-pr"
            href={pr}
            target="_blank"
            rel="noreferrer"
            className={btnPrimary}
          >
            Ver pull request ↗
          </a>
        )}
        {(flow.status === 'FAILED' || flow.status === 'CANCELLED') && (
          <button
            type="button"
            data-testid="team-flow-retry"
            className={btnPrimary}
            disabled={busy}
            title="Retoma da etapa que parou; o que já foi feito é aproveitado"
            onClick={() => void act('retry')}
          >
            Tentar novamente
          </button>
        )}
        {isActiveFlow(flow) && (
          <button
            type="button"
            data-testid="team-flow-cancel"
            className={btn}
            disabled={busy}
            onClick={() => void act('cancel')}
          >
            Cancelar tarefa
          </button>
        )}
      </div>

      {flow.error && (
        <p
          data-testid="team-flow-failure"
          className="rounded-xl border border-ink/30 bg-paper-2 px-3 py-2 text-xs"
        >
          <span className="font-semibold">Parou: </span>
          {flow.error}
        </p>
      )}
      {error && <p className="text-xs text-accent">{error}</p>}

      {architecture !== null && (
        <div className="space-y-2 rounded-xl border border-accent bg-paper-2 p-3">
          <p className="text-sm font-semibold">A arquitetura espera sua aprovação</p>
          <pre
            data-testid="team-flow-arch"
            className="max-h-[60vh] overflow-auto rounded-lg bg-paper p-3 text-sm leading-relaxed whitespace-pre-wrap"
          >
            {architecture}
          </pre>
          <textarea
            data-testid="team-flow-revise-text"
            className={input}
            rows={2}
            placeholder="Ajuste que você quer (para pedir ajuste)"
            maxLength={4000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              data-testid="team-flow-approve"
              className={btnPrimary}
              disabled={busy}
              onClick={() => void act('approve')}
            >
              Aprovar arquitetura
            </button>
            <button
              type="button"
              data-testid="team-flow-revise"
              className={btn}
              disabled={busy}
              onClick={() => void act('revise')}
            >
              Pedir ajuste
            </button>
          </div>
        </div>
      )}

      <details className="text-xs">
        <summary className="cursor-pointer text-ink-soft">O que foi pedido</summary>
        <p className="mt-1 whitespace-pre-wrap">{flow.request.description}</p>
      </details>

      <div>
        <h4 className="mb-1 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
          Quem fez o quê
        </h4>
        <ol className="divide-y divide-line rounded-xl border border-line">
          {flow.steps.map((s, i) => {
            const selected = stepIndex === i;
            const live = s.status === 'RUNNING' ? liveDetail(s) : null;
            return (
              <li key={`${s.kind}-${s.attempt}-${s.startedAt}`}>
                <button
                  type="button"
                  data-testid="team-flow-step"
                  disabled={!s.document}
                  className={`grid w-full grid-cols-[1.25rem_1fr_auto] items-center gap-2 px-3 py-2 text-left text-xs ${selected ? 'bg-paper-2' : s.document ? 'hover:bg-paper-2' : ''}`}
                  onClick={() => setStepIndex(i)}
                >
                  <span
                    aria-hidden="true"
                    className={s.status === 'RUNNING' ? 'animate-pulse text-accent' : ''}
                  >
                    {STEP_ICON[s.status]}
                  </span>
                  <span className="min-w-0">
                    <span className="font-semibold">
                      {STEP_LABEL[s.kind]}
                      {s.attempt > 1 && ` (${s.attempt}ª vez)`}
                    </span>
                    {s.agentName && (
                      <span className="text-ink-soft">
                        {' '}
                        · {s.agentName}
                        {s.role && ` (${ROLE_LABEL[s.role]})`}
                      </span>
                    )}
                    {live && <span className="block truncate text-ink-soft">{live}</span>}
                    {s.status === 'FAILED' && s.note && (
                      <span className="block truncate text-ink-soft">{s.note}</span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[10px] text-ink-soft">
                    {s.verdict && (
                      <span className="rounded-full border border-line px-1.5 py-0.5 text-ink">
                        {s.verdict === 'APPROVED' ? 'aprovado' : 'pediu mudanças'}
                      </span>
                    )}
                    {s.kind === 'IMPLEMENTATION' && s.status === 'DONE' && s.note}
                    {s.kind === 'PULL_REQUEST' && s.status === 'DONE' && s.note}
                    <span>{duration(s.startedAt, s.finishedAt)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {shown?.document && (
        <div>
          <h4 className="mb-1 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
            Documento · {STEP_LABEL[shown.kind]}
            {shown.agentName && ` · ${shown.agentName}`}
          </h4>
          <pre
            data-testid="team-flow-doc"
            className="max-h-[70vh] overflow-auto rounded-xl bg-paper-2 p-3 text-sm leading-relaxed whitespace-pre-wrap"
          >
            {shown.document}
          </pre>
        </div>
      )}
    </div>
  );
}
