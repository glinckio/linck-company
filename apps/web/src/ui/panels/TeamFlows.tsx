import type { DeepReadonly, FloorId, Project } from '@empresa/core';
import { useCallback, useEffect, useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import {
  type Flow,
  flowAction,
  listFlows,
  RunnerError,
  startFlow,
} from '../../runner/runner-api.ts';
import { runnerAuth, useRunnerStore } from '../../runner/runner-store.ts';
import {
  FLOW_STATUS_LABEL,
  isActiveFlow,
  pendingArchitecture,
  STEP_LABEL,
  teamFor,
} from '../../runner/team-flow.ts';
import { btn, btnPrimary, input } from '../shared/ui.tsx';
import { ROLE_LABEL } from '../theme/labels.ts';

const POLL_MS = 5000;

const STEP_STATUS: Record<Flow['steps'][number]['status'], string> = {
  RUNNING: 'trabalhando…',
  DONE: 'feito',
  FAILED: 'falhou',
  CANCELLED: 'cancelado',
};

const say = (e: unknown) =>
  e instanceof RunnerError ? e.message : 'Não consegui falar com o runner.';

/** Only GitHub PR links become clickable. */
const safePrUrl = (url: string | null) =>
  url && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(url) ? url : null;

/**
 * Agent team work on a project (ADR-0014, stage 3): the director hands a task to the floor's
 * agents, approves the architecture, and gets a pull request. The runner does the work.
 */
export function TeamFlows({ project }: { project: DeepReadonly<Project> }) {
  const connected = useRunnerStore((s) => s.url !== null);
  const [flows, setFlows] = useState<Flow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const auth = runnerAuth();
    if (!auth) return;
    try {
      setFlows(await listFlows(auth.url, auth.token, project.id));
      setError(null);
    } catch (e) {
      setError(say(e));
    }
  }, [project.id]);

  useEffect(() => {
    if (connected) void load();
  }, [connected, load]);

  const active = flows.some(isActiveFlow);
  useEffect(() => {
    if (!connected || !active) return;
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [connected, active, load]);

  if (!connected) {
    return (
      <p data-testid="team-flows-offline" className="mt-2 text-[10px] text-ink-soft">
        Equipe de agentes: conecte o runner na Contabilidade (Marcos, 1º andar).
      </p>
    );
  }

  return (
    <div data-testid="team-flows" className="mt-2 border-t border-line pt-2">
      <div className="mb-1 flex items-center justify-between">
        <span className="font-semibold">Equipe de agentes</span>
        <button
          type="button"
          data-testid="team-flow-new"
          className={btn}
          onClick={() => setCreating((c) => !c)}
        >
          {creating ? 'Fechar' : 'Nova tarefa para a equipe'}
        </button>
      </div>
      {creating && (
        <FlowForm
          project={project}
          onStarted={(f) => {
            setCreating(false);
            setFlows((all) => [f, ...all.filter((x) => x.id !== f.id)]);
          }}
        />
      )}
      {error && (
        <p data-testid="team-flow-error" className="text-[10px] text-red-500">
          {error}
        </p>
      )}
      {flows.length === 0 && !creating && (
        <p className="text-[10px] text-ink-soft">Nenhuma tarefa da equipe neste projeto.</p>
      )}
      <ul className="space-y-1.5">
        {flows.map((f) => (
          <FlowItem
            key={f.id}
            flow={f}
            onChange={(next) => setFlows((all) => all.map((x) => (x.id === next.id ? next : x)))}
          />
        ))}
      </ul>
    </div>
  );
}

function FlowForm({
  project,
  onStarted,
}: {
  project: DeepReadonly<Project>;
  onStarted: (f: Flow) => void;
}) {
  const employees = useSimStore((s) => s.employees);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [setup, setSetup] = useState('');
  const [test, setTest] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const auth = runnerAuth();
    if (!auth || !project.repository) return;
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
    try {
      onStarted(
        await startFlow(auth.url, auth.token, {
          floorId: floor,
          repository: project.repository,
          projectId: project.id,
          projectName: project.name,
          title: title.trim(),
          description: description.trim(),
          ...(setup.trim() ? { setupCommand: setup.trim() } : {}),
          ...(test.trim() ? { testCommand: test.trim() } : {}),
          team: team.team,
        }),
      );
    } catch (e) {
      setError(say(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="team-flow-form" className="mb-2 space-y-1">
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
        rows={4}
        placeholder="O que a equipe deve fazer"
        maxLength={8000}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <div className="flex gap-1">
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
        <p data-testid="team-flow-form-error" className="text-[10px] text-red-500">
          {error}
        </p>
      )}
      <button
        type="button"
        data-testid="team-flow-submit"
        className={btnPrimary}
        disabled={busy}
        onClick={() => void submit()}
      >
        {busy ? 'Enviando…' : 'Entregar à equipe'}
      </button>
      <p className="text-[10px] text-ink-soft">
        Usa sua assinatura do Claude e abre um PR em {project.repository}. O merge é seu.
      </p>
    </div>
  );
}

function FlowItem({ flow, onChange }: { flow: Flow; onChange: (f: Flow) => void }) {
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const architecture = pendingArchitecture(flow);
  const pr = safePrUrl(flow.pullRequestUrl);

  const act = async (action: 'approve' | 'revise' | 'cancel' | 'retry') => {
    const auth = runnerAuth();
    if (!auth) return;
    if (action === 'revise' && !comment.trim()) {
      setError('Escreva o ajuste que você quer.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onChange(await flowAction(auth.url, auth.token, flow.id, action, comment.trim()));
      setComment('');
    } catch (e) {
      setError(say(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li data-testid="team-flow-item" className="rounded-lg bg-paper p-2">
      <div className="flex items-start justify-between gap-2">
        <span className="font-semibold">{flow.request.title}</span>
        <span data-testid="team-flow-status" className="shrink-0 text-[10px] text-accent-2">
          {FLOW_STATUS_LABEL[flow.status]}
        </span>
      </div>
      <ol className="mt-1 space-y-0.5 text-[10px]">
        {flow.steps.map((s) => (
          <li data-testid="team-flow-step" key={`${s.kind}-${s.attempt}-${s.startedAt}`}>
            {STEP_LABEL[s.kind]}
            {s.attempt > 1 && ` (${s.attempt}ª vez)`}
            {s.agentName && ` · ${s.agentName}`} · {STEP_STATUS[s.status]}
            {s.verdict && ` · ${s.verdict === 'APPROVED' ? 'aprovado' : 'pediu mudanças'}`}
          </li>
        ))}
      </ol>
      {architecture !== null && (
        <div className="mt-2 space-y-1">
          <pre
            data-testid="team-flow-arch"
            className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-paper-2 p-2 text-[10px]"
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
          <div className="flex gap-1">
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
      {flow.error && (
        <p data-testid="team-flow-failure" className="mt-1 text-[10px] text-red-500">
          {flow.error}
        </p>
      )}
      {error && <p className="mt-1 text-[10px] text-red-500">{error}</p>}
      <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
        {pr ? (
          <a
            data-testid="team-flow-pr"
            href={pr}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Ver pull request
          </a>
        ) : (
          <span className="text-ink-soft">{flow.branch}</span>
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
            Cancelar
          </button>
        )}
      </div>
    </li>
  );
}
