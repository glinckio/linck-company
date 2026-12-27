import { describe, expect, it } from 'vitest';
import { boardLanes } from '../ui/modals/BoardView.tsx';
import { attentionItems } from './attention.ts';
import type { EpicTask, Plan } from './runner-api.ts';
import { blockedBy, boardColumn, teamProject } from './team-flow.ts';

const task = (id: string, status: EpicTask['status'], extra: Partial<EpicTask> = {}): EpicTask => ({
  id,
  title: `Tarefa ${id}`,
  description: '',
  dependsOn: [],
  ui: false,
  status,
  assignee: { employeeId: 'e4', agentName: 'Natália' },
  flowId: null,
  pullRequestUrl: null,
  pullRequestNumber: null,
  startedAt: null,
  finishedAt: null,
  ...extra,
});

const plan = (items: Plan['items']): Plan => ({
  id: 'plan_1',
  request: {
    floorId: 'office.v2' as Plan['request']['floorId'],
    repository: 'acme/loja',
    projectId: 'p1',
    projectName: 'Loja',
    goal: 'v1',
    budgetUsd: 5,
    mode: 'epics',
  },
  status: 'RUNNING',
  items,
  planning: [
    {
      runId: null,
      agentName: 'Bruno',
      status: 'DONE',
      startedAt: '',
      finishedAt: null,
      document: 'x',
    },
  ],
  feedback: [],
  approvedAt: '2026-12-21',
  spentUsd: 0,
  error: null,
  createdAt: '2026-12-21',
  finishedAt: null,
});

const item = (status: Plan['items'][number]['status'], tasks: EpicTask[]) => ({
  id: `item_${status}`,
  title: 'Catálogo',
  description: '',
  status,
  flowId: null,
  pullRequestUrl: null,
  pullRequestNumber: null,
  startedAt: null,
  finishedAt: null,
  tasks,
});

describe('epics on the board and in attention (ADR-0023)', () => {
  it('alerts once per open task PR and for an epic to approve', () => {
    const p = plan([
      item('IN_PROGRESS', [
        task('a', 'WAITING_MERGE', { pullRequestNumber: 3 }),
        task('b', 'WAITING_MERGE', { pullRequestNumber: 4 }),
        task('c', 'IN_PROGRESS'),
      ]),
      item('AWAITING_APPROVAL', []),
    ]);
    const items = attentionItems([], [p]);
    expect(items.map((i) => i.kind)).toEqual(['epic_approval', 'merge', 'merge']);
    expect(items[1]?.text).toBe('PR #3 de "Tarefa a" espera seu merge');
    expect(items[1]?.target).toEqual({ kind: 'board', id: 'plan_1' });
  });

  it('puts tasks in columns, with the developer, the PR and what each one waits for', () => {
    const tasks = [
      task('a', 'WAITING_MERGE', {
        pullRequestNumber: 3,
        pullRequestUrl: 'https://github.com/acme/loja/pull/3',
      }),
      task('b', 'PENDING', { dependsOn: ['a'] }),
      task('c', 'DONE'),
    ];
    expect(blockedBy(tasks[1] as EpicTask, tasks).map((t) => t.id)).toEqual(['a']);
    expect(boardColumn('SKIPPED')).toBe('done');
    const [lane] = boardLanes(plan([item('IN_PROGRESS', tasks)]), []);
    expect(lane?.owner).toBe('Bruno');
    expect(lane?.cards.map((c) => c.column)).toEqual(['merge', 'todo', 'done']);
    expect(lane?.cards[0]?.prUrl).toBe('https://github.com/acme/loja/pull/3');
    expect(lane?.cards[0]?.who).toBe('Natália');
    expect(lane?.cards[1]?.note).toBe('espera o merge de: Tarefa a');
  });
});

describe('work whose project is not in this browser', () => {
  const p = plan([item('AWAITING_APPROVAL', [])]);
  const saved = {
    id: 'p1',
    name: 'Outro',
    client: null,
    kind: 'INTERNAL' as const,
    floorId: p.request.floorId,
    status: 'ACTIVE' as const,
    description: '',
    createdAtMinute: 0,
    deadlineMinute: null,
    budget: null,
    repository: 'acme/loja',
  };

  it('uses the browser project when it is the same one', () => {
    expect(teamProject(saved, 'p1', [], [p], 'plan_1')).toEqual({ project: saved, local: true });
  });

  it('describes the project from the plan when missing or when the id is another project', () => {
    const expected = { local: false, project: { name: 'Loja', repository: 'acme/loja' } };
    expect(teamProject(undefined, 'p1', [], [p], 'plan_1')).toMatchObject(expected);
    const other = { ...saved, repository: 'acme/outro' };
    expect(teamProject(other, 'p1', [], [p], 'plan_1')).toMatchObject(expected);
    expect(teamProject(undefined, 'p1', [], [], 'plan_1').project).toBeNull();
  });
});
