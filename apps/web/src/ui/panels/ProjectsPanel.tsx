import type { DeepReadonly, FloorId, Project } from '@empresa/core';
import { useEffect, useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { useGitHubStore } from '../../github/github-store.ts';
import {
  createProjectRepository,
  flowsOf,
  loadFlows,
  plansOf,
  pollDelay,
  useFlowsStore,
} from '../../runner/flows-store.ts';
import { useRunnerStore } from '../../runner/runner-store.ts';
import { isOpenPlan, planLine, repoSlug, type TeamTone, teamLine } from '../../runner/team-flow.ts';
import { floorShort } from '../../world3d/floors.ts';
import { btn, btnPrimary, describeError, input, SectionTitle } from '../shared/ui.tsx';
import { PROJECT_STATUS_LABEL } from '../theme/labels.ts';

function run(command: Parameters<typeof simulationHost.dispatch>[0]): string | null {
  const r = simulationHost.dispatch(command);
  return r.ok ? null : describeError(r.error);
}

const TONE: Record<TeamTone, { icon: string; className: string }> = {
  working: { icon: '●', className: 'text-accent font-semibold' },
  attention: { icon: '⏸', className: 'text-ink font-semibold' },
  error: { icon: '✕', className: 'text-ink font-semibold' },
  done: { icon: '✓', className: 'text-ink-soft' },
  idle: { icon: '○', className: 'text-ink-soft' },
};

/** Keeps the team tasks of every project fresh while the room is open. */
export function useFlowsPolling(): void {
  const connected = useRunnerStore((s) => s.url !== null);
  const flows = useFlowsStore((s) => s.flows);
  const plans = useFlowsStore((s) => s.plans);
  const delay = pollDelay(flows, plans);
  useEffect(() => {
    if (!connected) return;
    void loadFlows();
    const t = setInterval(() => void loadFlows(), delay);
    return () => clearInterval(t);
  }, [connected, delay]);
}

const openTasks = (projectId: string, create = false) =>
  useUiStore.getState().openModal({ kind: 'team-tasks', projectId, create });

/**
 * Development room (ADR-0013/0014): projects in progress as cards with what the agent team is
 * doing; a search finds any other project or a GitHub repository. Team tasks open in a window.
 */
export function ProjectsPanel() {
  const floor = useUiStore((s) => s.floor);
  const projects = useSimStore((s) => s.projects).filter((p) => p.floorId === floor);
  const connected = useRunnerStore((s) => s.url !== null);
  const flows = useFlowsStore((s) => s.flows);
  const plans = useFlowsStore((s) => s.plans);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  useFlowsPolling();

  const q = query.trim().toLowerCase();
  const active = projects.filter((p) => p.status === 'ACTIVE');
  const found = q
    ? projects.filter(
        (p) => p.name.toLowerCase().includes(q) || (p.repository ?? '').toLowerCase().includes(q),
      )
    : active;

  return (
    <section data-testid="projects" className="mt-4 border-t border-line pt-3">
      <SectionTitle
        extra={
          <button
            type="button"
            data-testid="project-new"
            className={btn}
            onClick={() => {
              setQuery('');
              setCreating((c) => !c);
            }}
          >
            {creating ? 'Fechar' : '+ Projeto'}
          </button>
        }
      >
        Projetos · {floorShort(floor)}
      </SectionTitle>
      {creating && <ProjectForm onDone={() => setCreating(false)} />}
      {!creating && (
        <input
          data-testid="project-search"
          type="search"
          className={`${input} mb-2`}
          placeholder="Buscar projeto ou repositório do GitHub…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {!connected && (
        <p data-testid="team-flows-offline" className="mb-2 text-[11px] text-ink-soft">
          Equipe de agentes: conecte o runner na Contabilidade (Marcos, 1º andar).
        </p>
      )}
      <h4 className="mb-1 text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
        {q ? `Resultados (${found.length})` : `Em andamento (${active.length})`}
      </h4>
      {found.length === 0 && !creating && (
        <p data-testid="projects-empty" className="text-xs text-ink-soft">
          {q
            ? 'Nenhum projeto com esse nome.'
            : projects.length === 0
              ? 'Nenhum projeto neste andar.'
              : 'Nenhum projeto em andamento. Busque para ver os outros.'}
        </p>
      )}
      <ul className="space-y-2">
        {found.map((p) => (
          <ProjectCard
            key={p.id}
            project={p}
            flows={flowsOf(flows, p.id)}
            plan={plansOf(plans, p.id).find(isOpenPlan) ?? null}
            connected={connected}
          />
        ))}
      </ul>
      {q && <RepoResults query={q} projects={projects} />}
    </section>
  );
}

function ProjectCard({
  project: p,
  flows,
  plan,
  connected,
}: {
  project: DeepReadonly<Project>;
  flows: ReturnType<typeof flowsOf>;
  plan: ReturnType<typeof plansOf>[number] | null;
  connected: boolean;
}) {
  const line = plan ? planLine(plan, flows) : teamLine(flows);
  const tone = TONE[line.tone];
  return (
    <li data-testid="project-item" className="rounded-xl border border-line bg-paper-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{p.name}</p>
          <p className="truncate text-[11px] text-ink-soft">
            {[p.client, p.status !== 'ACTIVE' ? PROJECT_STATUS_LABEL[p.status] : null]
              .filter(Boolean)
              .join(' · ') || 'Sem cliente'}
          </p>
        </div>
        <span data-testid="project-repo" className="shrink-0 truncate text-[11px] text-accent-2">
          {p.repository ?? 'Sem repositório'}
        </span>
      </div>
      {p.repository && connected && (
        <p data-testid="project-team" className={`mt-2 truncate text-xs ${tone.className}`}>
          <span aria-hidden="true">{tone.icon}</span> {line.text}
        </p>
      )}
      <div className="mt-2 flex gap-1.5">
        <button
          type="button"
          data-testid="project-open"
          className={`${btn} flex-1`}
          onClick={() => openTasks(p.id)}
        >
          {p.repository ? 'Plano e tarefas da equipe' : 'Abrir projeto'}
        </button>
        {p.repository && connected && (
          <button
            type="button"
            data-testid="project-board"
            title="Épicos e tarefas da equipe, com os PRs"
            className={btn}
            onClick={() =>
              useUiStore.getState().openModal({
                kind: 'team-tasks',
                projectId: p.id,
                focus: { kind: 'board', id: '' },
              })
            }
          >
            Board
          </button>
        )}
        {p.repository && connected && (
          <button
            type="button"
            data-testid="project-new-task"
            title="Nova tarefa para a equipe"
            className={btnPrimary}
            onClick={() => openTasks(p.id, true)}
          >
            + Tarefa
          </button>
        )}
      </div>
    </li>
  );
}

/** Creates a project on this floor for a GitHub repository; returns its id or an error. */
function projectFromRepo(fullName: string, floorId: FloorId): { id: string } | { error: string } {
  const r = simulationHost.dispatch({
    type: 'CreateProject',
    name: fullName.split('/')[1] ?? fullName,
    client: null,
    kind: 'INTERNAL',
    floorId,
    repository: fullName,
  });
  if (!r.ok) return { error: describeError(r.error) };
  const created = r.value.find((e) => e.type === 'ProjectCreated');
  return created ? { id: created.entityId } : { error: 'Projeto não criado.' };
}

/** Search results from this floor's GitHub account: each repository can become a project. */
function RepoResults({
  query,
  projects,
}: {
  query: string;
  projects: readonly DeepReadonly<Project>[];
}) {
  const floor = useUiStore((s) => s.floor);
  const github = useGitHubStore((s) => s[floor]);
  const [error, setError] = useState<string | null>(null);
  const repos = github.repos.filter((r) => r.fullName.toLowerCase().includes(query)).slice(0, 8);
  const projectOf = (fullName: string) =>
    projects.find((p) => p.repository?.toLowerCase() === fullName.toLowerCase());
  const use = (fullName: string) => {
    const existing = projectOf(fullName);
    if (existing) return openTasks(existing.id);
    const made = projectFromRepo(fullName, floor);
    if ('error' in made) setError(made.error);
    else {
      setError(null);
      openTasks(made.id);
    }
  };
  return (
    <div data-testid="repos" className="mt-3">
      <div className="mb-1 flex items-center justify-between">
        <h4 className="text-[10px] font-semibold tracking-widest text-ink-soft uppercase">
          No GitHub
        </h4>
        <button
          type="button"
          data-testid="repos-connections"
          className="text-[11px] text-ink-soft hover:text-accent"
          onClick={() => useUiStore.getState().openModal({ kind: 'connections' })}
        >
          {github.login ? `@${github.login}` : 'Conectar GitHub'}
        </button>
      </div>
      {!github.login ? (
        <p className="text-xs text-ink-soft">
          {floor === 'floor.1'
            ? 'Conecte sua conta pessoal para buscar nos seus repositórios.'
            : 'Conecte a conta do trabalho para buscar nos repositórios da empresa.'}
        </p>
      ) : repos.length === 0 ? (
        <p className="text-xs text-ink-soft">Nenhum repositório com esse nome.</p>
      ) : (
        <ul className="space-y-1">
          {repos.map((r) => (
            <li
              key={r.id}
              data-testid="repo-item"
              className="flex items-center justify-between gap-2 rounded-lg bg-paper-2 px-2 py-1.5 text-xs"
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold">{r.fullName}</span>
                <span className="block truncate text-[10px] text-ink-soft">
                  {r.private ? 'privado' : 'público'}
                  {r.language && ` · ${r.language}`}
                </span>
              </span>
              <button
                type="button"
                data-testid="repo-use"
                className={`${btn} shrink-0`}
                onClick={() => use(r.fullName)}
              >
                {projectOf(r.fullName) ? 'Abrir projeto' : 'Criar projeto'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-1 text-xs text-accent">{error}</p>}
    </div>
  );
}

/** `owner/name` suggestions from the floor's GitHub account (when connected). */
function RepoSuggestions({ id }: { id: string }) {
  const floor = useUiStore((s) => s.floor);
  const repos = useGitHubStore((s) => s[floor].repos);
  return (
    <datalist id={id}>
      {repos.map((r) => (
        <option key={r.fullName} value={r.fullName} />
      ))}
    </datalist>
  );
}

/**
 * New project = a GitHub repository (ADR-0017): an existing one, or on floor 1 with the runner a
 * brand-new one. The project takes the repository's name; the client is optional.
 */
function ProjectForm({ onDone }: { onDone: () => void }) {
  const floorId = useUiStore((s) => s.floor);
  const connected = useRunnerStore((s) => s.url !== null);
  const canCreate = floorId === 'floor.1' && connected;
  const [newRepo, setNewRepo] = useState(false);
  const [repository, setRepository] = useState('');
  const [repoName, setRepoName] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);
  const [client, setClient] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const creating = canCreate && newRepo;

  const createProject = (fullName: string) => {
    const name = fullName.split('/')[1] ?? fullName;
    const who = client.trim();
    const message = run({
      type: 'CreateProject',
      name,
      client: who || null,
      kind: who ? 'FREELANCE' : 'INTERNAL',
      floorId,
      repository: fullName,
    });
    if (message) setError(message);
    else onDone();
    return message;
  };
  const submit = async () => {
    if (!creating) {
      const repo = repository.trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
        setError('Informe o repositório no formato dono/nome.');
        return;
      }
      createProject(repo);
      return;
    }
    const name = repoSlug(repoName);
    if (!name) {
      setError('Informe o nome do repositório.');
      return;
    }
    setBusy(true);
    setError(null);
    const created = await createProjectRepository(name, client.trim(), isPrivate);
    setBusy(false);
    if (typeof created === 'string') setError(created);
    else if (createProject(created.fullName)) {
      setNewRepo(false);
      setRepository(created.fullName);
      setError(
        `O repositório ${created.fullName} já foi criado; corrija e crie o projeto com ele.`,
      );
    }
  };
  return (
    <div data-testid="project-form" className="mb-2 space-y-1.5 rounded-xl border border-line p-2">
      {canCreate && (
        <fieldset className="flex gap-1 text-xs" aria-label="Repositório">
          <button
            type="button"
            data-testid="project-repo-existing"
            aria-pressed={!newRepo}
            className={`${btn} flex-1 ${newRepo ? '' : 'ring-1 ring-accent'}`}
            onClick={() => setNewRepo(false)}
          >
            Repositório existente
          </button>
          <button
            type="button"
            data-testid="project-repo-create"
            aria-pressed={newRepo}
            className={`${btn} flex-1 ${newRepo ? 'ring-1 ring-accent' : ''}`}
            onClick={() => setNewRepo(true)}
          >
            Criar repositório novo
          </button>
        </fieldset>
      )}
      {creating ? (
        <>
          <input
            data-testid="project-new-repo-name"
            className={input}
            placeholder="Nome do repositório (ex.: loja-virtual)"
            maxLength={100}
            value={repoName}
            onChange={(e) => setRepoName(e.target.value)}
          />
          {repoName && repoSlug(repoName) !== repoName && (
            <p className="text-[11px] text-ink-soft">Será criado como {repoSlug(repoName)}</p>
          )}
        </>
      ) : (
        <>
          <input
            data-testid="project-repository"
            list="repos-new-project"
            className={input}
            placeholder="Repositório no GitHub (dono/nome)"
            value={repository}
            onChange={(e) => setRepository(e.target.value)}
          />
          <RepoSuggestions id="repos-new-project" />
        </>
      )}
      <input
        data-testid="project-client"
        className={input}
        placeholder="Cliente (opcional)"
        value={client}
        onChange={(e) => setClient(e.target.value)}
      />
      {creating && (
        <label className="flex items-center gap-1.5 text-[11px] text-ink-soft">
          <input
            type="checkbox"
            data-testid="project-new-repo-private"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
          />
          Privado · o runner cria na sua conta do GitHub com um README
        </label>
      )}
      {error && (
        <p data-testid="project-form-error" className="text-xs text-accent">
          {error}
        </p>
      )}
      <button
        type="button"
        data-testid="project-submit"
        className={btnPrimary}
        disabled={busy}
        onClick={() => void submit()}
      >
        {busy ? 'Criando repositório…' : creating ? 'Criar projeto' : 'Adicionar projeto'}
      </button>
    </div>
  );
}
