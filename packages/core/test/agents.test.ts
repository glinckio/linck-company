import { describe, expect, it } from 'vitest';
import {
  ACCOUNTANT_NAME,
  AGENT_TEAMS,
  CONTENT_TEAM,
  ensureAccountant,
  ensureAgentTeams,
  ensureContentTeam,
  RETIRED_AGENTS,
  reshapeAgentTeams,
  seedCompany,
} from '../src/application/seed.ts';
import { isValidRepository } from '../src/domain/work/work.ts';
import { INITIAL_LAYOUT } from '../src/domain/world/initial-layout.ts';
import { floorOfRoom } from '../src/domain/world/layout.ts';
import { migrateState } from '../src/simulation/engine/migrations.ts';
import { SimulationEngine } from '../src/simulation/engine/simulation-engine.ts';

// Tuesday 2026-12-15, noon.
const FIXED_WALL = () => Date.UTC(2026, 11, 15, 12, 0, 0);

function realCompany(seed = 'agents') {
  const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed, wallClock: FIXED_WALL });
  seedCompany(engine);
  return engine;
}

/** Members of the two dev teams (the accountant and the content house are agents too). */
const agents = (engine: SimulationEngine) =>
  Object.values(engine.getState().employees).filter(
    (e) =>
      e.agent &&
      e.role !== 'ACCOUNTANT' &&
      engine.getState().departments[e.departmentId]?.kind !== 'CONTENT',
  );

function createProject(engine: SimulationEngine, floorId: 'floor.1' | 'floor.2' = 'floor.1') {
  const r = engine.dispatch({
    type: 'CreateProject',
    name: 'Loja virtual',
    client: 'Cliente X',
    kind: 'FREELANCE',
    floorId,
    repository: 'acme/loja',
  });
  expect(r.ok).toBe(true);
  return Object.values(engine.getState().projects)[0]?.id ?? '';
}

describe('AI-agent teams (ADR-0014)', () => {
  it('seats a full team on each floor, run by Claude Code', () => {
    const engine = realCompany();
    const all = agents(engine);
    expect(all).toHaveLength(12);
    expect(all.every((e) => e.agent?.engine === 'CLAUDE_CODE')).toBe(true);
    const floorOf = (deskId: string | null) =>
      floorOfRoom(
        INITIAL_LAYOUT,
        INITIAL_LAYOUT.workstations.find((w) => w.id === deskId)?.roomId ?? null,
      );
    const ROLES_BY_FLOOR = {
      // ADR-0021: project manager + designers; the tech lead also designs and reviews.
      'floor.1': [
        'DESIGN_REVIEWER',
        'FULLSTACK_DEVELOPER',
        'PRODUCT_OWNER',
        'PROJECT_MANAGER',
        'TECH_LEAD',
        'UI_DESIGNER',
      ],
      'floor.2': [
        'CODE_REVIEWER',
        'FULLSTACK_DEVELOPER',
        'PRODUCT_OWNER',
        'QA_ENGINEER',
        'SOFTWARE_ARCHITECT',
        'TECH_LEAD',
      ],
    };
    for (const [floor, team] of Object.entries(AGENT_TEAMS)) {
      const members = all.filter((e) => team.some((s) => s.name === e.name));
      expect(members.map((e) => e.role).sort()).toEqual(
        ROLES_BY_FLOOR[floor as keyof typeof ROLES_BY_FLOOR],
      );
      for (const m of members) expect(floorOf(m.workstationId)).toBe(floor);
    }
    // Managers stay inside the floor's own team.
    const igor = all.find((e) => e.name === 'Igor Batista');
    const eduardo = all.find((e) => e.name === 'Eduardo Santana');
    expect(igor?.managerId).toBe(eduardo?.id);
    const aline = all.find((e) => e.name === 'Aline Moraes');
    expect(engine.getState().departments[aline?.departmentId ?? '']?.kind).toBe('DESIGN');
  });

  it('never gets or progresses simulated work, even with a project open', () => {
    const engine = realCompany();
    createProject(engine);
    createProject(engine, 'floor.2');
    engine.step(2 * 24 * 60);
    const s = engine.getState();
    expect(Object.keys(s.tasks)).toHaveLength(0);
    expect(agents(engine).every((e) => e.currentTaskId === null)).toBe(true);
  });

  it('does not progress a task the director assigns by hand', () => {
    const engine = realCompany();
    const projectId = createProject(engine);
    const dev = agents(engine).find((e) => e.name === 'Natália Freitas');
    const r = engine.dispatch({
      type: 'CreateTask',
      projectId,
      title: 'Página de checkout',
      priority: 'MEDIUM',
      assigneeId: dev?.id ?? null,
      discipline: 'ENGINEERING',
      effortMinutes: 30,
    });
    expect(r.ok).toBe(true);
    engine.step(24 * 60);
    const task = Object.values(engine.getState().tasks)[0];
    expect(task?.progressMinutes).toBe(0);
    expect(task?.status).toBe('TODO');
  });

  it('ensureAgentTeams is idempotent and fills an older company', () => {
    const engine = realCompany();
    expect(ensureAgentTeams(engine)).toBe(0);
    // An older save: dismiss two agents, then ensure brings them back.
    for (const name of ['Aline Moraes', 'Vinícius Ramos']) {
      const e = agents(engine).find((a) => a.name === name);
      const r = engine.dispatch({ type: 'DismissEmployee', employeeId: e?.id ?? '' });
      expect(r.ok).toBe(true);
    }
    engine.step(120);
    expect(ensureAgentTeams(engine)).toBe(2);
    expect(agents(engine)).toHaveLength(12);
    expect(ensureAgentTeams(engine)).toBe(0);
  });

  it('reshapes an older 1st-floor team: retires architect, QA and reviewer (ADR-0021)', () => {
    const engine = realCompany();
    // Build the old team: drop the new members, seat the retired ones on their old desks.
    for (const name of ['Eduardo Santana', 'Aline Moraes', 'Gustavo Reis']) {
      const e = agents(engine).find((a) => a.name === name);
      engine.dispatch({ type: 'DismissEmployee', employeeId: e?.id ?? '' });
    }
    engine.step(120);
    const eng = Object.values(engine.getState().departments).find((d) => d.kind === 'ENGINEERING');
    const old = [
      ['Fernanda Rocha', 'SOFTWARE_ARCHITECT', 'ws.eng.1'],
      ['Caio Martins', 'QA_ENGINEER', 'ws.eng.4'],
      ['Renata Dias', 'CODE_REVIEWER', 'ws.eng.5'],
    ] as const;
    for (const [name, role, desk] of old) {
      const r = engine.dispatch({
        type: 'CreateEmployee',
        name,
        role,
        seniority: 'SENIOR',
        departmentId: eng?.id ?? '',
        managerId: null,
        workstationId: desk,
        agent: { engine: 'CLAUDE_CODE' },
      });
      expect(r.ok).toBe(true);
    }
    expect(reshapeAgentTeams(engine)).toBe(6);
    const names = agents(engine)
      .filter((e) => !e.departing && e.employment === 'STAFF')
      .map((e) => e.name);
    for (const gone of RETIRED_AGENTS) expect(names).not.toContain(gone);
    for (const seat of AGENT_TEAMS['floor.1']) expect(names).toContain(seat.name);
    expect(reshapeAgentTeams(engine)).toBe(0);
  });

  it('skips a seat whose desk someone else already uses', () => {
    const engine = new SimulationEngine({
      layout: INITIAL_LAYOUT,
      seed: 'taken',
      wallClock: FIXED_WALL,
    });
    engine.dispatch({ type: 'CreateCompany', name: 'X', directorName: 'D' });
    engine.dispatch({
      type: 'CreateDepartment',
      name: 'Engenharia',
      kind: 'ENGINEERING',
      color: '#3d7dca',
      roomId: 'room.engineering',
    });
    const dept = Object.keys(engine.getState().departments)[0] ?? '';
    engine.dispatch({
      type: 'CreateEmployee',
      name: 'Humano',
      role: 'BACKEND_DEVELOPER',
      seniority: 'MID',
      departmentId: dept,
      managerId: null,
      workstationId: 'ws.eng.1',
    });
    // No product/QA/design departments here: the engineering seats only (2 on the 1st floor,
    // 4 on the 2nd); ws.eng.1 is no longer an agent desk on the 1st floor.
    expect(ensureAgentTeams(engine)).toBe(6);
    expect(agents(engine).some((e) => e.workstationId === 'ws.eng.1')).toBe(false);
  });
});

describe('project repository', () => {
  it('validates owner/name', () => {
    for (const ok of ['acme/loja', 'glinckio/linck-company', 'a-b/c.d_e']) {
      expect(isValidRepository(ok)).toBe(true);
    }
    for (const bad of [
      'loja',
      'https://github.com/acme/loja',
      'acme/loja.git',
      '-acme/loja',
      'acme/.env',
      'acme/loja/x',
    ]) {
      expect(isValidRepository(bad)).toBe(false);
    }
  });

  it('is set on creation and changed with SetProjectRepository', () => {
    const engine = realCompany();
    const id = createProject(engine);
    expect(engine.getState().projects[id]?.repository).toBe('acme/loja');
    const events: unknown[] = [];
    engine.subscribe('ProjectRepositoryChanged', (e) => events.push(e.payload));
    expect(
      engine.dispatch({ type: 'SetProjectRepository', projectId: id, repository: 'acme/loja-v2' })
        .ok,
    ).toBe(true);
    expect(events).toEqual([{ from: 'acme/loja', to: 'acme/loja-v2' }]);
    const bad = engine.dispatch({
      type: 'SetProjectRepository',
      projectId: id,
      repository: 'not a repo',
    });
    expect(bad).toMatchObject({ ok: false, error: { code: 'INVALID_FIELD', field: 'repository' } });
    expect(engine.getState().projects[id]?.repository).toBe('acme/loja-v2');
    expect(
      engine.dispatch({ type: 'SetProjectRepository', projectId: id, repository: null }).ok,
    ).toBe(true);
    expect(engine.getState().projects[id]?.repository).toBeNull();
  });

  it('migrates v7: no agents and no repositories yet', () => {
    const engine = realCompany();
    createProject(engine);
    const s = JSON.parse(JSON.stringify(engine.getState()));
    s.schemaVersion = 7;
    for (const e of Object.values(s.employees) as Record<string, unknown>[]) delete e.agent;
    for (const p of Object.values(s.projects) as Record<string, unknown>[]) delete p.repository;
    const migrated = migrateState(s);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.value.schemaVersion).toBe(10);
    expect(Object.values(migrated.value.employees).every((e) => e.agent === null)).toBe(true);
    expect(Object.values(migrated.value.projects).every((p) => p.repository === null)).toBe(true);
  });
});

describe('accountant (ADR-0015)', () => {
  const accountant = (engine: SimulationEngine) =>
    Object.values(engine.getState().employees).find((e) => e.role === 'ACCOUNTANT');

  it('sits in the finance room on floor 1, as an AI agent of the finance department', () => {
    const engine = realCompany();
    const marcos = accountant(engine);
    expect(marcos?.name).toBe(ACCOUNTANT_NAME);
    expect(marcos?.agent).toEqual({ engine: 'CLAUDE_CODE', activity: null });
    expect(marcos?.workstationId).toBe('ws.finance');
    const dept = engine.getState().departments[marcos?.departmentId ?? ''];
    expect(dept).toMatchObject({ kind: 'FINANCE', name: 'Financeiro', roomId: 'room.finance' });
    expect(floorOfRoom(INITIAL_LAYOUT, 'room.finance')).toBe('floor.1');
  });

  it('gets no simulated work', () => {
    const engine = realCompany();
    createProject(engine);
    engine.step(3 * 24 * 60);
    const marcos = accountant(engine);
    expect(marcos?.currentTaskId).toBeNull();
    const tasks = Object.values(engine.getState().tasks);
    expect(tasks.some((t) => t.assigneeId === marcos?.id)).toBe(false);
  });

  it('ensureAccountant adds him (and the finance department) to an older company once', () => {
    const engine = realCompany();
    expect(ensureAccountant(engine)).toBe(false);
    // An older save: no finance department, no accountant.
    const old = new SimulationEngine({
      layout: INITIAL_LAYOUT,
      seed: 'old',
      wallClock: FIXED_WALL,
    });
    seedCompany(old);
    const marcos = accountant(old);
    old.dispatch({ type: 'DismissEmployee', employeeId: marcos?.id ?? '' });
    old.step(120);
    const snap = old.snapshot();
    for (const [id, d] of Object.entries(snap.state.departments)) {
      if (d.kind === 'FINANCE') delete snap.state.departments[id];
    }
    const restored = SimulationEngine.fromSnapshot(snap, {
      layout: INITIAL_LAYOUT,
      wallClock: FIXED_WALL,
    });
    if (!restored.ok) throw new Error('restore failed');
    const older = restored.value;
    expect(accountant(older)).toBeUndefined();
    expect(ensureAccountant(older)).toBe(true);
    expect(accountant(older)?.workstationId).toBe('ws.finance');
    expect(
      Object.values(older.getState().departments).filter((d) => d.kind === 'FINANCE'),
    ).toHaveLength(1);
    expect(ensureAccountant(older)).toBe(false);
  });
});

describe('content house (ADR-0025)', () => {
  const content = (engine: SimulationEngine) => {
    const s = engine.getState();
    return Object.values(s.employees).filter(
      (e) => s.departments[e.departmentId]?.kind === 'CONTENT',
    );
  };

  it('seats nine agents on the 3rd floor, all under the managing editor', () => {
    const engine = realCompany();
    const team = content(engine);
    expect(team.map((e) => e.name).sort()).toEqual(CONTENT_TEAM.map((s) => s.name).sort());
    expect(new Set(team.map((e) => e.role)).size).toBe(9);
    expect(team.every((e) => e.agent?.engine === 'CLAUDE_CODE')).toBe(true);
    for (const e of team) {
      const ws = INITIAL_LAYOUT.workstations.find((w) => w.id === e.workstationId);
      expect(floorOfRoom(INITIAL_LAYOUT, ws?.roomId ?? null)).toBe('floor.3');
    }
    expect(team.filter((e) => e.managerId === null).map((e) => e.role)).toEqual([
      'CONTENT_MANAGER',
    ]);
  });

  it('takes no software project and no simulated task', () => {
    const engine = realCompany();
    const r = engine.dispatch({
      type: 'CreateProject',
      name: 'Loja virtual',
      client: null,
      kind: 'INTERNAL',
      floorId: 'floor.3',
    });
    expect(r).toMatchObject({ ok: false, error: { code: 'INVALID_FIELD', field: 'floorId' } });
    createProject(engine);
    engine.step(2 * 24 * 60);
    expect(content(engine).every((e) => e.currentTaskId === null)).toBe(true);
  });

  it('migrates a v9 save: same people and projects, then the floor is staffed once', () => {
    const engine = realCompany();
    createProject(engine);
    engine.step(300);
    const snap = JSON.parse(JSON.stringify(engine.snapshot()));
    // What a two-floor save looked like: no content department, nobody from the 3rd floor.
    const gone = new Set(content(engine).map((e) => e.id));
    snap.state.schemaVersion = 9;
    snap.state.layoutId = 'office.v3';
    for (const id of gone) delete snap.state.employees[id];
    for (const [slot, id] of Object.entries(snap.state.occupancy)) {
      if (gone.has(id as string)) delete snap.state.occupancy[slot];
    }
    for (const [id, d] of Object.entries(snap.state.departments)) {
      if ((d as { kind: string }).kind === 'CONTENT') delete snap.state.departments[id];
    }
    const before = JSON.parse(JSON.stringify(snap.state));
    const restored = SimulationEngine.fromSnapshot(snap, {
      layout: INITIAL_LAYOUT,
      wallClock: FIXED_WALL,
    });
    if (!restored.ok) throw new Error('restore failed');
    const s = restored.value.getState();
    expect(s.schemaVersion).toBe(10);
    expect(s.layoutId).toBe('office.v4');
    expect(s.employees).toEqual(before.employees);
    expect(s.projects).toEqual(before.projects);
    expect(ensureContentTeam(restored.value)).toBe(9);
    expect(ensureContentTeam(restored.value)).toBe(0);
    restored.value.step(24 * 60);
    expect(content(restored.value)).toHaveLength(9);
  });
});

describe('agent at work (ADR-0014 stage 4)', () => {
  const natalia = (engine: SimulationEngine) =>
    Object.values(engine.getState().employees).find((e) => e.name === 'Natália Freitas');
  const atDesk = (engine: SimulationEngine) => {
    const e = natalia(engine);
    const ws = INITIAL_LAYOUT.workstations.find((w) => w.id === e?.workstationId);
    return !e?.movement && e?.location.slotId === ws?.seatSlotId;
  };

  it('goes to the desk and works while the runner reports work, then follows the routine', () => {
    const engine = realCompany();
    const events: string[] = [];
    engine.subscribeAll((e) => events.push(e.type));
    const id = natalia(engine)?.id ?? '';
    // Wait until her routine takes her away from the desk (break, lunch or home).
    for (let i = 0; i < 1440 && natalia(engine)?.routineIntent === 'DESK'; i++) engine.step(1);
    expect(natalia(engine)?.routineIntent).not.toBe('DESK');

    const r = engine.dispatch({
      type: 'SetAgentActivity',
      employeeId: id,
      summary: '  Implementação ·   Página de contato ',
    });
    expect(r.ok).toBe(true);
    expect(natalia(engine)?.agent?.activity?.summary).toBe('Implementação · Página de contato');
    expect(natalia(engine)?.routineIntent).toBe('DESK');
    for (let i = 0; i < 60 && !atDesk(engine); i++) engine.step(1);
    engine.step(1);
    expect(atDesk(engine)).toBe(true);
    expect(natalia(engine)?.status).toBe('WORKING');

    // A new summary changes the bubble only: no event, still working at the desk.
    const before = events.filter((t) => t === 'AgentActivityChanged').length;
    engine.dispatch({ type: 'SetAgentActivity', employeeId: id, summary: 'QA · testes' });
    expect(events.filter((t) => t === 'AgentActivityChanged').length).toBe(before);
    expect(natalia(engine)?.agent?.activity?.summary).toBe('QA · testes');

    engine.dispatch({ type: 'SetAgentActivity', employeeId: id, summary: null });
    expect(natalia(engine)?.agent?.activity).toBeNull();
    expect(events.filter((t) => t === 'AgentActivityChanged')).toHaveLength(2);
    engine.step(1);
    expect(natalia(engine)?.status).not.toBe('WORKING');
  });

  it('only agents report activity', () => {
    const engine = realCompany();
    const human = Object.values(engine.getState().employees).find((e) => !e.agent);
    expect(
      engine.dispatch({ type: 'SetAgentActivity', employeeId: human?.id ?? '', summary: 'x' }),
    ).toEqual({ ok: false, error: { code: 'INVALID_FIELD', field: 'employeeId' } });
    expect(engine.dispatch({ type: 'SetAgentActivity', employeeId: 'nope', summary: 'x' }).ok).toBe(
      false,
    );
  });

  it('migrates v8: agents start idle', () => {
    const engine = realCompany();
    const s = JSON.parse(JSON.stringify(engine.getState()));
    s.schemaVersion = 8;
    for (const e of Object.values(s.employees) as { agent: Record<string, unknown> | null }[]) {
      if (e.agent) delete e.agent.activity;
    }
    const migrated = migrateState(s);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    const withAgent = Object.values(migrated.value.employees).filter((e) => e.agent);
    expect(withAgent.length).toBe(22);
    expect(withAgent.every((e) => e.agent?.activity === null)).toBe(true);
  });
});

describe('project status', () => {
  it('finishes, pauses and reopens a project; unknown projects are refused', () => {
    const engine = realCompany();
    const id = createProject(engine);
    const events: string[] = [];
    engine.subscribeAll((e) => events.push(e.type));
    expect(engine.dispatch({ type: 'SetProjectStatus', projectId: id, status: 'DONE' }).ok).toBe(
      true,
    );
    expect(engine.getState().projects[id]?.status).toBe('DONE');
    engine.dispatch({ type: 'SetProjectStatus', projectId: id, status: 'DONE' });
    expect(events.filter((t) => t === 'ProjectStatusChanged')).toHaveLength(1);
    engine.dispatch({ type: 'SetProjectStatus', projectId: id, status: 'ACTIVE' });
    expect(engine.getState().projects[id]?.status).toBe('ACTIVE');
    expect(
      engine.dispatch({ type: 'SetProjectStatus', projectId: 'nope', status: 'DONE' }).ok,
    ).toBe(false);
    expect(
      engine.dispatch({
        type: 'SetProjectStatus',
        projectId: id,
        status: 'LOST' as unknown as 'DONE',
      }),
    ).toEqual({ ok: false, error: { code: 'INVALID_FIELD', field: 'status' } });
  });
});
