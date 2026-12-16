import {
  type DeepReadonly,
  DISCIPLINES,
  type Discipline,
  disciplineOf,
  type FloorId,
  isOpenTask,
  PROJECT_KINDS,
  type Project,
  type ProjectKind,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Task,
  type TaskPriority,
} from '@empresa/core';
import { useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { useGitHubStore } from '../../github/github-store.ts';
import { floorShort } from '../../world3d/floors.ts';
import { whenLabel } from '../shared/time.ts';
import { btn, btnPrimary, Dot, describeError, input, SectionTitle } from '../shared/ui.tsx';
import { PRIORITY_LABEL, TASK_STATUS_COLOR, TASK_STATUS_LABEL } from '../theme/labels.ts';
import { TeamFlows } from './TeamFlows.tsx';

function run(command: Parameters<typeof simulationHost.dispatch>[0]): string | null {
  const r = simulationHost.dispatch(command);
  return r.ok ? null : describeError(r.error);
}

const DISCIPLINE_LABEL: Record<Discipline, string> = {
  ENGINEERING: 'Engenharia',
  QUALITY: 'Qualidade',
  DESIGN: 'Design',
  PRODUCT: 'Produto',
};

const SHOWN_STATUSES = TASK_STATUSES.filter((s) => s !== 'CANCELLED');

/** Freelance and internal projects with their (fictional) tasks. */
/** Projects and repositories of the active floor (inspector of a development room). */
export function ProjectsPanel() {
  const floor = useUiStore((s) => s.floor);
  const projects = useSimStore((s) => s.projects).filter((p) => p.floorId === floor);
  const tasks = useSimStore((s) => s.tasks);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  return (
    <section data-testid="projects" className="mt-3 border-t border-line pt-3">
      <SectionTitle
        extra={
          <button
            type="button"
            data-testid="project-new"
            className={btn}
            onClick={() => setCreating((c) => !c)}
          >
            {creating ? 'Fechar' : '+ Projeto'}
          </button>
        }
      >
        Projetos · {floorShort(floor)}
      </SectionTitle>
      {creating && <ProjectForm onDone={() => setCreating(false)} />}
      {projects.length === 0 && !creating && (
        <p data-testid="projects-empty" className="text-xs text-ink-soft">
          Nenhum projeto neste andar.
        </p>
      )}
      <ul className="space-y-1.5">
        {projects.map((p) => {
          const own = tasks.filter((t) => t.projectId === p.id);
          const done = own.filter((t) => t.status === 'DONE').length;
          const open = own.filter(isOpenTask).length;
          const expanded = openId === p.id;
          return (
            <li key={p.id} data-testid="project-item" className="rounded-xl bg-paper-2 p-2 text-xs">
              <button
                type="button"
                className="flex w-full items-start justify-between gap-2 text-left"
                onClick={() => setOpenId(expanded ? null : p.id)}
              >
                <span>
                  <span className="font-semibold">{p.name}</span>
                  <span className="block text-[10px] text-ink-soft">
                    {p.kind === 'FREELANCE' ? `Freela · ${p.client}` : 'Interno'}
                    {p.budget !== null && ` · R$ ${p.budget.toLocaleString('pt-BR')}`}
                  </span>
                  <span data-testid="project-repo" className="block text-[10px] text-accent-2">
                    {p.repository ?? 'Sem repositório'}
                  </span>
                </span>
                <span className="shrink-0 text-[10px] text-ink-soft">
                  {open} aberta(s) · {done} feita(s)
                </span>
              </button>
              {expanded && <RepositoryEditor projectId={p.id} current={p.repository} />}
              {expanded && p.repository && <TeamFlows project={p} />}
              {expanded && <ProjectTasks projectId={p.id} tasks={own} />}
            </li>
          );
        })}
      </ul>
      <Repositories projects={projects} onOpen={setOpenId} />
    </section>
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

/** Repositories of this floor's GitHub account (ADR-0011); each one can become a project. */
function Repositories({
  projects,
  onOpen,
}: {
  projects: readonly DeepReadonly<Project>[];
  onOpen: (projectId: string) => void;
}) {
  const floor = useUiStore((s) => s.floor);
  const [error, setError] = useState<string | null>(null);
  const use = (fullName: string) => {
    const existing = projects.find((p) => p.repository?.toLowerCase() === fullName.toLowerCase());
    if (existing) return onOpen(existing.id);
    const made = projectFromRepo(fullName, floor);
    if ('error' in made) setError(made.error);
    else {
      setError(null);
      onOpen(made.id);
    }
  };
  const github = useGitHubStore((s) => s[floor]);
  const [all, setAll] = useState(false);
  const shown = all ? github.repos : github.repos.slice(0, 8);
  return (
    <div data-testid="repos">
      <SectionTitle
        extra={
          <button
            type="button"
            data-testid="repos-connections"
            className={btn}
            onClick={() => useUiStore.getState().openModal({ kind: 'connections' })}
          >
            {github.login ? `@${github.login}` : 'Conectar GitHub'}
          </button>
        }
      >
        Repositórios GitHub
      </SectionTitle>
      {!github.login ? (
        <p className="text-xs text-ink-soft">
          {floor === 'floor.1'
            ? 'Conecte sua conta pessoal para ver os repositórios de freelas e projetos pessoais.'
            : 'Conecte a conta do trabalho para ver os repositórios da empresa.'}
        </p>
      ) : (
        <ul className="space-y-1">
          {shown.map((r) => (
            <li
              key={r.id}
              data-testid="repo-item"
              className="rounded-lg bg-paper-2 px-2 py-1 text-xs"
            >
              <a
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 hover:text-accent"
              >
                <span className="truncate font-semibold">{r.fullName}</span>
                <span className="shrink-0 text-[10px] text-ink-soft">
                  {r.private ? 'privado' : 'público'}
                  {r.language && ` · ${r.language}`}
                </span>
              </a>
              {r.description && (
                <span className="block truncate text-[10px] text-ink-soft">{r.description}</span>
              )}
              <button
                type="button"
                data-testid="repo-use"
                className="mt-0.5 text-[10px] text-accent-2 hover:underline"
                onClick={() => use(r.fullName)}
              >
                {projects.some((p) => p.repository?.toLowerCase() === r.fullName.toLowerCase())
                  ? 'Abrir projeto'
                  : 'Criar projeto com este repositório'}
              </button>
            </li>
          ))}
          {error && <li className="text-xs text-accent">{error}</li>}
          {github.repos.length > 8 && (
            <li>
              <button type="button" className={btn} onClick={() => setAll((a) => !a)}>
                {all ? 'Mostrar menos' : `Mostrar todos (${github.repos.length})`}
              </button>
            </li>
          )}
        </ul>
      )}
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

/** The repository the floor's agent team works on for this project (ADR-0014). */
function RepositoryEditor({ projectId, current }: { projectId: string; current: string | null }) {
  const [value, setValue] = useState(current ?? '');
  const [error, setError] = useState<string | null>(null);
  const listId = `repos-${projectId}`;
  const save = () => {
    const message = run({ type: 'SetProjectRepository', projectId, repository: value });
    setError(message ? 'Use o formato dono/repositório.' : null);
  };
  return (
    <div className="mt-2 border-t border-line pt-2">
      <div className="flex gap-1">
        <input
          data-testid="project-repo-input"
          list={listId}
          className={input}
          placeholder="dono/repositório no GitHub"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button
          type="button"
          data-testid="project-repo-save"
          className={btn}
          disabled={value.trim() === (current ?? '')}
          onClick={save}
        >
          Salvar
        </button>
      </div>
      <RepoSuggestions id={listId} />
      {error && <p className="mt-1 text-xs text-accent">{error}</p>}
    </div>
  );
}

function ProjectForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [client, setClient] = useState('');
  const [repository, setRepository] = useState('');
  const [kind, setKind] = useState<ProjectKind>('FREELANCE');
  const [error, setError] = useState<string | null>(null);
  const floorId = useUiStore((s) => s.floor);
  const submit = () => {
    const message = run({
      type: 'CreateProject',
      name,
      client: kind === 'FREELANCE' ? client.trim() || null : null,
      kind,
      floorId,
      repository: repository.trim() || null,
    });
    if (message) {
      const missingClient = kind === 'FREELANCE' && !client.trim();
      setError(missingClient ? 'Informe o cliente.' : message);
    } else onDone();
  };
  return (
    <div className="mb-2 space-y-1.5 rounded-xl border border-line p-2">
      <input
        data-testid="project-name"
        className={input}
        placeholder="Nome do projeto"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="flex gap-1">
        <select
          aria-label="Tipo"
          className={input}
          value={kind}
          onChange={(e) => setKind(e.target.value as ProjectKind)}
        >
          {PROJECT_KINDS.map((k) => (
            <option key={k} value={k}>
              {k === 'FREELANCE' ? 'Freela' : 'Interno'}
            </option>
          ))}
        </select>
        {kind === 'FREELANCE' && (
          <input
            data-testid="project-client"
            className={input}
            placeholder="Cliente"
            value={client}
            onChange={(e) => setClient(e.target.value)}
          />
        )}
      </div>
      <input
        data-testid="project-repository"
        list="repos-new-project"
        className={input}
        placeholder="Repositório no GitHub (dono/nome, opcional)"
        value={repository}
        onChange={(e) => setRepository(e.target.value)}
      />
      <RepoSuggestions id="repos-new-project" />
      {error && <p className="text-xs text-accent">{error}</p>}
      <button type="button" data-testid="project-submit" className={btnPrimary} onClick={submit}>
        Criar projeto
      </button>
    </div>
  );
}

function ProjectTasks({
  projectId,
  tasks,
}: {
  projectId: string;
  tasks: readonly DeepReadonly<Task>[];
}) {
  const startDate = useSimStore((s) => s.startDate);
  const day = useSimStore((s) => s.day);
  const employees = useSimStore((s) => s.employees);
  const staff = employees.filter((e) => e.employment === 'STAFF' && !e.departing);
  const select = useUiStore((s) => s.select);
  const [showDone, setShowDone] = useState(false);
  const name = (id: string | null) => employees.find((e) => e.id === id)?.name ?? 'Sem responsável';
  const visible = tasks
    .filter((t) => (showDone ? true : isOpenTask(t)))
    .sort(
      (a, b) =>
        SHOWN_STATUSES.indexOf(a.status as (typeof SHOWN_STATUSES)[number]) -
        SHOWN_STATUSES.indexOf(b.status as (typeof SHOWN_STATUSES)[number]),
    );

  return (
    <div className="mt-2 border-t border-line pt-2">
      <ul className="space-y-1">
        {visible.map((t) => (
          <li key={t.id} data-testid="task-item" className="rounded-lg bg-paper px-1.5 py-1">
            <div className="flex items-center gap-1.5">
              <Dot color={TASK_STATUS_COLOR[t.status]} />
              <span className="min-w-0 flex-1 truncate font-semibold" title={t.title}>
                {t.title}
              </span>
              <span className="shrink-0 text-[10px] text-ink-soft">
                {TASK_STATUS_LABEL[t.status]}
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[10px] text-ink-soft">
              <select
                aria-label={`Responsável por ${t.title}`}
                className="max-w-32 rounded border border-line bg-paper px-1"
                value={t.assigneeId ?? ''}
                disabled={!isOpenTask(t)}
                onChange={(e) =>
                  run({ type: 'AssignTask', taskId: t.id, assigneeId: e.target.value || null })
                }
              >
                <option value="">Sem responsável</option>
                {staff.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
              {t.assigneeId && (
                <button
                  type="button"
                  className="hover:text-accent"
                  title={`Ver ${name(t.assigneeId)}`}
                  onClick={() => t.assigneeId && select({ kind: 'employee', id: t.assigneeId })}
                >
                  ↗
                </button>
              )}
              <span>{PRIORITY_LABEL[t.priority]}</span>
              {t.status === 'IN_PROGRESS' && (
                <span>{Math.round((t.progressMinutes / t.effortMinutes) * 100)}%</span>
              )}
              {t.dueMinute !== null && <span>· {whenLabel(startDate, day, t.dueMinute)}</span>}
              {t.needsDirectorApproval && <span title="Precisa da sua aprovação">· ★</span>}
            </div>
          </li>
        ))}
      </ul>
      <label className="mt-1 flex items-center gap-1 text-[10px] text-ink-soft">
        <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
        Mostrar concluídas
      </label>
      <TaskForm projectId={projectId} />
    </div>
  );
}

function TaskForm({ projectId }: { projectId: string }) {
  const employees = useSimStore((s) => s.employees);
  const staff = employees.filter(
    (e) => e.employment === 'STAFF' && !e.departing && disciplineOf(e.role) !== null,
  );
  const [title, setTitle] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [hours, setHours] = useState(2);
  const [approval, setApproval] = useState(false);
  const [discipline, setDiscipline] = useState<Discipline>('ENGINEERING');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const message = run({
      type: 'CreateTask',
      projectId,
      title,
      priority,
      assigneeId: assigneeId || null,
      ...(assigneeId ? {} : { discipline }),
      effortMinutes: Math.round(hours * 60),
      needsDirectorApproval: approval,
    });
    setError(message);
    if (!message) setTitle('');
  };
  return (
    <div className="mt-2 space-y-1 rounded-lg border border-line p-1.5">
      <input
        data-testid="task-title"
        className={input}
        placeholder="Nova tarefa…"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="flex gap-1">
        <select
          data-testid="task-assignee"
          aria-label="Responsável"
          className={input}
          value={assigneeId}
          onChange={(e) => setAssigneeId(e.target.value)}
        >
          <option value="">Distribuir automaticamente</option>
          {staff.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Prioridade"
          className="rounded-lg border border-line bg-paper px-1 text-xs"
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskPriority)}
        >
          {TASK_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
        <select
          aria-label="Esforço"
          className="rounded-lg border border-line bg-paper px-1 text-xs"
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
        >
          {[0.5, 1, 2, 4, 8].map((h) => (
            <option key={h} value={h}>
              {h}h
            </option>
          ))}
        </select>
      </div>
      {!assigneeId && (
        <select
          aria-label="Área"
          className={input}
          value={discipline}
          onChange={(e) => setDiscipline(e.target.value as Discipline)}
        >
          {DISCIPLINES.map((d) => (
            <option key={d} value={d}>
              {DISCIPLINE_LABEL[d]}
            </option>
          ))}
        </select>
      )}
      <label className="flex items-center gap-1 text-[10px] text-ink-soft">
        <input type="checkbox" checked={approval} onChange={(e) => setApproval(e.target.checked)} />
        Entrega precisa da minha aprovação
      </label>
      {error && <p className="text-xs text-accent">{error}</p>}
      <button type="button" data-testid="task-submit" className={btnPrimary} onClick={submit}>
        Criar tarefa
      </button>
    </div>
  );
}
