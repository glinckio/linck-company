import { create } from 'zustand';
import {
  createRepository,
  type Flow,
  flowAction,
  listFlows,
  listPlans,
  type NewFlow,
  type NewPlan,
  type Plan,
  type PlanAction,
  planAction,
  RunnerError,
  startFlow,
  startPlan,
} from './runner-api.ts';
import { runnerAuth } from './runner-store.ts';
import { isActiveFlow } from './team-flow.ts';

/**
 * Team tasks and plans of every project (ADR-0014, ADR-0016): read from the runner, shared by
 * the development room cards and the team-tasks window. Polls fast while something moves.
 */
interface FlowsState {
  flows: Flow[];
  plans: Plan[];
  loaded: boolean;
  error: string | null;
}

export const useFlowsStore = create<FlowsState>(() => ({
  flows: [],
  plans: [],
  loaded: false,
  error: null,
}));

const say = (e: unknown) =>
  e instanceof RunnerError ? e.message : 'Não consegui falar com o runner.';

export async function loadFlows(): Promise<void> {
  const auth = runnerAuth();
  if (!auth) {
    useFlowsStore.setState({ flows: [], plans: [], loaded: false, error: null });
    return;
  }
  try {
    const [flows, plans] = await Promise.all([
      listFlows(auth.url, auth.token),
      listPlans(auth.url, auth.token),
    ]);
    // A runner (or a stand-in) without these lists must not break the screens.
    useFlowsStore.setState({
      flows: Array.isArray(flows) ? flows : [],
      plans: Array.isArray(plans) ? plans : [],
      loaded: true,
      error: null,
    });
  } catch (e) {
    useFlowsStore.setState({ error: say(e) });
  }
}

function upsert(flow: Flow): void {
  const rest = useFlowsStore.getState().flows.filter((f) => f.id !== flow.id);
  useFlowsStore.setState({ flows: [flow, ...rest].sort(newestFirst) });
}

const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) =>
  a.createdAt < b.createdAt ? 1 : -1;

/** Starts a team task; returns the flow or a pt-BR error. */
export async function startTeamFlow(request: NewFlow): Promise<Flow | string> {
  const auth = runnerAuth();
  if (!auth) return 'Conecte o runner na Contabilidade (Marcos, 1º andar).';
  try {
    const flow = await startFlow(auth.url, auth.token, request);
    upsert(flow);
    return flow;
  } catch (e) {
    return say(e);
  }
}

/** Approve, request changes, cancel or retry; returns null on success or a pt-BR error. */
export async function actOnFlow(
  id: string,
  action: 'approve' | 'revise' | 'cancel' | 'retry',
  comment?: string,
): Promise<string | null> {
  const auth = runnerAuth();
  if (!auth) return 'Conecte o runner na Contabilidade (Marcos, 1º andar).';
  try {
    upsert(await flowAction(auth.url, auth.token, id, action, comment));
    return null;
  } catch (e) {
    return say(e);
  }
}

function upsertPlan(plan: Plan): void {
  const rest = useFlowsStore.getState().plans.filter((p) => p.id !== plan.id);
  useFlowsStore.setState({ plans: [plan, ...rest].sort(newestFirst) });
}

function removePlan(plan: Plan): void {
  const gone = new Set(
    plan.items.flatMap((i) => [i.flowId, ...(i.tasks ?? []).map((t) => t.flowId)]),
  );
  const s = useFlowsStore.getState();
  useFlowsStore.setState({
    plans: s.plans.filter((p) => p.id !== plan.id),
    flows: s.flows.filter((f) => !gone.has(f.id)),
  });
}

/** Asks the product owner for a plan; returns the plan or a pt-BR error. */
export async function startProjectPlan(request: NewPlan): Promise<Plan | string> {
  const auth = runnerAuth();
  if (!auth) return 'Conecte o runner na Contabilidade (Marcos, 1º andar).';
  try {
    const plan = await startPlan(auth.url, auth.token, request);
    upsertPlan(plan);
    return plan;
  } catch (e) {
    return say(e);
  }
}

/** Any action on a plan; returns null on success or a pt-BR error. A step may start: reload. */
export async function actOnPlan(id: string, action: PlanAction): Promise<string | null> {
  const auth = runnerAuth();
  if (!auth) return 'Conecte o runner na Contabilidade (Marcos, 1º andar).';
  try {
    const plan = await planAction(auth.url, auth.token, id, action);
    // A cancelled plan is deleted on the runner (ADR-0023): it leaves the screens, tasks too.
    if (action.action === 'cancel') removePlan(plan);
    else upsertPlan(plan);
    void loadFlows();
    return null;
  } catch (e) {
    return say(e);
  }
}

export const flowsOf = (flows: readonly Flow[], projectId: string) =>
  flows.filter((f) => f.request.projectId === projectId).sort(newestFirst);

export const plansOf = (plans: readonly Plan[], projectId: string) =>
  plans.filter((p) => p.request.projectId === projectId).sort(newestFirst);

/** Polling interval: fast while a team task moves or a plan is being written, slow otherwise. */
export const pollDelay = (flows: readonly Flow[], plans: readonly Plan[] = []) =>
  flows.some(isActiveFlow) || plans.some((p) => p.status === 'PLANNING') ? 5000 : 30000;

/** Floor 1 only (ADR-0017): the runner creates a private repo with a README; pt-BR error. */
export async function createProjectRepository(
  name: string,
  description: string,
  isPrivate: boolean,
): Promise<{ fullName: string } | string> {
  const auth = runnerAuth();
  if (!auth) return 'Conecte o runner na Contabilidade (Marcos, 1º andar).';
  try {
    return await createRepository(auth.url, auth.token, {
      floorId: 'floor.1',
      name,
      description,
      private: isPrivate,
    });
  } catch (e) {
    return say(e);
  }
}
