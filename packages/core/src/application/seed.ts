import type { DepartmentKind } from '../domain/departments/department.ts';
import type { EmployeeAppearance } from '../domain/employees/appearance.ts';
import type { Role, Seniority } from '../domain/employees/employee.ts';
import { disciplineOf } from '../domain/work/work.ts';
import type { ProjectFloorId } from '../domain/world/layout.ts';
import { absoluteMinute } from '../simulation/clock/sim-time.ts';
import type { SimulationEngine } from '../simulation/engine/simulation-engine.ts';
import type { Command } from './commands/commands.ts';

interface SeedDepartment {
  key: string;
  name: string;
  kind: DepartmentKind;
  color: string;
  roomId: string | null;
}

interface SeedEmployee {
  name: string;
  role: Role;
  seniority: Seniority;
  dept: string;
  manager: string | null;
  workstationId: string;
  look: EmployeeAppearance;
}

/** Finance (ADR-0015): the accountant keeps the books of what the AI agents spend. */
const FINANCE_DEPARTMENT: SeedDepartment = {
  key: 'finance',
  name: 'Financeiro',
  kind: 'FINANCE',
  color: '#2f9e6e',
  roomId: 'room.finance',
};

/** Departments exist from day one, even empty (hiring fills them). */
const DEPARTMENTS: SeedDepartment[] = [
  { key: 'board', name: 'Diretoria', kind: 'BOARD', color: '#c8553d', roomId: 'room.board' },
  {
    key: 'eng',
    name: 'Engenharia',
    kind: 'ENGINEERING',
    color: '#3d7dca',
    roomId: 'room.engineering',
  },
  { key: 'qa', name: 'Qualidade', kind: 'QUALITY', color: '#2a9d8f', roomId: 'room.engineering' },
  { key: 'product', name: 'Produto', kind: 'PRODUCT', color: '#e9a23b', roomId: 'room.product' },
  { key: 'design', name: 'Design', kind: 'DESIGN', color: '#b45fbf', roomId: 'room.product' },
  { key: 'people', name: 'Pessoas', kind: 'PEOPLE', color: '#7a9e4f', roomId: 'room.reception' },
  FINANCE_DEPARTMENT,
];

/** Demo company staff. All names are invented. */
const EMPLOYEES: SeedEmployee[] = [
  {
    name: 'Helena Prado',
    role: 'ENGINEERING_MANAGER',
    seniority: 'STAFF',
    dept: 'eng',
    manager: null,
    workstationId: 'ws.eng.1',
    look: { body: 'BODY_B', skinTone: 0, hairStyle: 'LONG', hairColor: '#4a3223' },
  },
  {
    name: 'Rafael Tavares',
    role: 'SOFTWARE_ARCHITECT',
    seniority: 'PRINCIPAL',
    dept: 'eng',
    manager: 'Helena Prado',
    workstationId: 'ws.eng.2',
    look: { body: 'BODY_A', skinTone: 1, hairStyle: 'SHORT_BEARD', hairColor: '#2a211c' },
  },
  {
    name: 'Bianca Lopes',
    role: 'TECH_LEAD',
    seniority: 'SENIOR',
    dept: 'eng',
    manager: 'Helena Prado',
    workstationId: 'ws.eng.3',
    look: { body: 'BODY_B', skinTone: 2, hairStyle: 'BUNS', hairColor: '#2a211c' },
  },
  {
    name: 'Diego Nakamura',
    role: 'FRONTEND_DEVELOPER',
    seniority: 'MID',
    dept: 'eng',
    manager: 'Bianca Lopes',
    workstationId: 'ws.eng.4',
    look: { body: 'BODY_A', skinTone: 0, hairStyle: 'SHORT', hairColor: '#2a211c' },
  },
  {
    name: 'Larissa Couto',
    role: 'BACKEND_DEVELOPER',
    seniority: 'SENIOR',
    dept: 'eng',
    manager: 'Bianca Lopes',
    workstationId: 'ws.eng.5',
    look: { body: 'BODY_B', skinTone: 1, hairStyle: 'LONG', hairColor: '#a2412b' },
  },
  {
    name: 'Thiago Moreira',
    role: 'DEVOPS_ENGINEER',
    seniority: 'MID',
    dept: 'eng',
    manager: 'Helena Prado',
    workstationId: 'ws.eng.6',
    look: { body: 'BODY_A', skinTone: 3, hairStyle: 'BUZZED', hairColor: '#2a211c' },
  },
  {
    name: 'Camila Ferraz',
    role: 'QA_ENGINEER',
    seniority: 'SENIOR',
    dept: 'qa',
    manager: 'Helena Prado',
    workstationId: 'ws.eng.7',
    look: { body: 'BODY_B', skinTone: 3, hairStyle: 'BUZZED_SOFT', hairColor: '#2a211c' },
  },
  {
    name: 'Otávio Ribas',
    role: 'TEST_AUTOMATION_ENGINEER',
    seniority: 'JUNIOR',
    dept: 'qa',
    manager: 'Camila Ferraz',
    workstationId: 'ws.eng.8',
    look: { body: 'BODY_A', skinTone: 1, hairStyle: 'SHORT', hairColor: '#b88a4a' },
  },
  {
    name: 'Marina Albuquerque',
    role: 'PRODUCT_MANAGER',
    seniority: 'SENIOR',
    dept: 'product',
    manager: null,
    workstationId: 'ws.prd.1',
    look: { body: 'BODY_B', skinTone: 0, hairStyle: 'LONG', hairColor: '#d9c08a' },
  },
  {
    name: 'Lucas Siqueira',
    role: 'PRODUCT_OWNER',
    seniority: 'MID',
    dept: 'product',
    manager: 'Marina Albuquerque',
    workstationId: 'ws.prd.2',
    look: { body: 'BODY_A', skinTone: 2, hairStyle: 'BUZZED_BEARD', hairColor: '#4a3223' },
  },
  {
    name: 'Yasmin Okafor',
    role: 'PRODUCT_DESIGNER',
    seniority: 'SENIOR',
    dept: 'design',
    manager: 'Marina Albuquerque',
    workstationId: 'ws.prd.3',
    look: { body: 'BODY_B', skinTone: 3, hairStyle: 'BUNS', hairColor: '#2a211c' },
  },
  {
    name: 'Pedro Vasconcelos',
    role: 'UX_DESIGNER',
    seniority: 'JUNIOR',
    dept: 'design',
    manager: 'Yasmin Okafor',
    workstationId: 'ws.prd.4',
    look: { body: 'BODY_A', skinTone: 0, hairStyle: 'SHORT', hairColor: '#7b5434' },
  },
  {
    name: 'Sofia Andrade',
    role: 'RECRUITER',
    seniority: 'MID',
    dept: 'people',
    manager: null,
    workstationId: 'ws.reception',
    look: { body: 'BODY_B', skinTone: 2, hairStyle: 'LONG', hairColor: '#2a211c' },
  },
  {
    name: 'Beatriz Mendonça',
    role: 'EXECUTIVE_ASSISTANT',
    seniority: 'SENIOR',
    dept: 'board',
    manager: null,
    workstationId: 'ws.board.assistant',
    look: { body: 'BODY_B', skinTone: 1, hairStyle: 'BUNS', hairColor: '#7b5434' },
  },
];

export interface SeedOptions {
  companyName?: string;
  directorName?: string;
}

/** The director's real starting point: an empty office with the receptionist. */
const RECEPTIONIST: SeedEmployee = {
  name: 'Danielly Laise',
  role: 'EXECUTIVE_ASSISTANT',
  seniority: 'SENIOR',
  dept: 'board',
  manager: null,
  workstationId: 'ws.reception',
  look: { body: 'BODY_B', skinTone: 1, hairStyle: 'LONG', hairColor: '#2a211c' },
};

/** HR: runs hiring on her own (interviews in the interview room, picks and hires). */
export const RECRUITER_NAME = 'Luana Lima';
const RECRUITER: SeedEmployee = {
  name: RECRUITER_NAME,
  role: 'RECRUITER',
  seniority: 'SENIOR',
  dept: 'people',
  manager: null,
  workstationId: 'ws.people',
  look: { body: 'BODY_B', skinTone: 2, hairStyle: 'LONG', hairColor: '#7b5434' },
};

/**
 * Accountant (ADR-0015): an AI agent who keeps the books of what the agents of both floors
 * spend. The numbers come from the runner; the simulation never invents work for him.
 */
export const ACCOUNTANT_NAME = 'Marcos Oliveira';
const ACCOUNTANT: SeedEmployee = {
  name: ACCOUNTANT_NAME,
  role: 'ACCOUNTANT',
  seniority: 'SENIOR',
  dept: 'finance',
  manager: null,
  workstationId: 'ws.finance',
  look: { body: 'BODY_A', skinTone: 1, hairStyle: 'SHORT', hairColor: '#4a3223' },
};

/**
 * Seats the accountant (and creates the finance department) when the company has none and
 * his desk is free. Used on fresh companies and once on older saves. Returns true when he
 * was added. Idempotent.
 */
export function ensureAccountant(engine: SimulationEngine): boolean {
  const state = engine.getState();
  const employees = Object.values(state.employees);
  if (employees.some((e) => e.role === 'ACCOUNTANT' && e.employment === 'STAFF')) return false;
  if (employees.some((e) => e.workstationId === ACCOUNTANT.workstationId)) return false;
  let finance = Object.values(state.departments).find((d) => d.kind === 'FINANCE');
  if (!finance) {
    const created = engine.dispatch(
      {
        type: 'CreateDepartment',
        name: FINANCE_DEPARTMENT.name,
        kind: FINANCE_DEPARTMENT.kind,
        color: FINANCE_DEPARTMENT.color,
        roomId: FINANCE_DEPARTMENT.roomId,
      },
      { correlationId: 'seed' },
    );
    if (!created.ok) return false;
    finance = Object.values(engine.getState().departments).find((d) => d.kind === 'FINANCE');
    if (!finance) return false;
  }
  const result = engine.dispatch(
    {
      type: 'CreateEmployee',
      name: ACCOUNTANT.name,
      role: ACCOUNTANT.role,
      seniority: ACCOUNTANT.seniority,
      departmentId: finance.id,
      managerId: null,
      workstationId: ACCOUNTANT.workstationId,
      appearance: ACCOUNTANT.look,
      agent: { engine: 'CLAUDE_CODE' },
    },
    { correlationId: 'seed' },
  );
  return result.ok;
}

/**
 * AI-agent teams (ADR-0014): one per floor, the full flow of the spec — product owner,
 * architect, tech lead, developer, QA and code reviewer. They sit at their desks and only
 * run (as Claude Code) when a task is assigned to them. Names are invented.
 */
export interface AgentSeat {
  name: string;
  role: Role;
  seniority: Seniority;
  dept: 'eng' | 'qa' | 'product' | 'design' | 'content';
  workstationId: string;
  /** Name of the teammate they report to (same floor). */
  manager: string | null;
  look: EmployeeAppearance;
}

export const AGENT_TEAMS: Readonly<Record<ProjectFloorId, readonly AgentSeat[]>> = {
  // 1st floor (ADR-0021): the project manager is the director's only contact; the tech lead
  // also designs the architecture and reviews the code; design has its own reviewer.
  'floor.1': [
    {
      name: 'Eduardo Santana',
      role: 'PROJECT_MANAGER',
      seniority: 'SENIOR',
      dept: 'product',
      workstationId: 'ws.prd.2',
      manager: null,
      look: { body: 'BODY_A', skinTone: 2, hairStyle: 'SHORT', hairColor: '#2a211c' },
    },
    {
      name: 'Bruno Carvalho',
      role: 'PRODUCT_OWNER',
      seniority: 'SENIOR',
      dept: 'product',
      workstationId: 'ws.prd.1',
      manager: 'Eduardo Santana',
      look: { body: 'BODY_A', skinTone: 1, hairStyle: 'SHORT_BEARD', hairColor: '#4a3223' },
    },
    {
      name: 'Igor Batista',
      role: 'TECH_LEAD',
      seniority: 'SENIOR',
      dept: 'eng',
      workstationId: 'ws.eng.2',
      manager: 'Eduardo Santana',
      look: { body: 'BODY_A', skinTone: 3, hairStyle: 'BUZZED_BEARD', hairColor: '#2a211c' },
    },
    {
      name: 'Natália Freitas',
      role: 'FULLSTACK_DEVELOPER',
      seniority: 'SENIOR',
      dept: 'eng',
      workstationId: 'ws.eng.3',
      manager: 'Igor Batista',
      look: { body: 'BODY_B', skinTone: 2, hairStyle: 'BUNS', hairColor: '#a2412b' },
    },
    {
      name: 'Aline Moraes',
      role: 'UI_DESIGNER',
      seniority: 'SENIOR',
      dept: 'design',
      workstationId: 'ws.prd.3',
      manager: 'Eduardo Santana',
      look: { body: 'BODY_B', skinTone: 1, hairStyle: 'LONG', hairColor: '#7b5434' },
    },
    {
      name: 'Gustavo Reis',
      role: 'DESIGN_REVIEWER',
      seniority: 'STAFF',
      dept: 'design',
      workstationId: 'ws.prd.4',
      manager: 'Eduardo Santana',
      look: { body: 'BODY_A', skinTone: 0, hairStyle: 'BUZZED', hairColor: '#4a3223' },
    },
  ],
  'floor.2': [
    {
      name: 'Vinícius Ramos',
      role: 'PRODUCT_OWNER',
      seniority: 'SENIOR',
      dept: 'product',
      workstationId: 'f2.ws.prd.1',
      manager: null,
      look: { body: 'BODY_A', skinTone: 2, hairStyle: 'SHORT', hairColor: '#2a211c' },
    },
    {
      name: 'Juliana Teixeira',
      role: 'SOFTWARE_ARCHITECT',
      seniority: 'PRINCIPAL',
      dept: 'eng',
      workstationId: 'f2.ws.eng.1',
      manager: null,
      look: { body: 'BODY_B', skinTone: 1, hairStyle: 'LONG', hairColor: '#7b5434' },
    },
    {
      name: 'André Pacheco',
      role: 'TECH_LEAD',
      seniority: 'SENIOR',
      dept: 'eng',
      workstationId: 'f2.ws.eng.2',
      manager: 'Juliana Teixeira',
      look: { body: 'BODY_A', skinTone: 0, hairStyle: 'SHORT_BEARD', hairColor: '#7b5434' },
    },
    {
      name: 'Letícia Nunes',
      role: 'FULLSTACK_DEVELOPER',
      seniority: 'SENIOR',
      dept: 'eng',
      workstationId: 'f2.ws.eng.3',
      manager: 'André Pacheco',
      look: { body: 'BODY_B', skinTone: 3, hairStyle: 'BUNS', hairColor: '#2a211c' },
    },
    {
      name: 'Mateus Correia',
      role: 'QA_ENGINEER',
      seniority: 'SENIOR',
      dept: 'qa',
      workstationId: 'f2.ws.eng.4',
      manager: 'André Pacheco',
      look: { body: 'BODY_A', skinTone: 1, hairStyle: 'BUZZED', hairColor: '#2a211c' },
    },
    {
      name: 'Patrícia Lemos',
      role: 'CODE_REVIEWER',
      seniority: 'STAFF',
      dept: 'eng',
      workstationId: 'f2.ws.eng.5',
      manager: 'Juliana Teixeira',
      look: { body: 'BODY_B', skinTone: 0, hairStyle: 'LONG', hairColor: '#d9c08a' },
    },
  ],
};

/** The channel's content house (ADR-0025), 3rd floor. Names are invented. */
export const CONTENT_TEAM: readonly AgentSeat[] = [
  {
    name: 'Helena Duarte',
    role: 'CONTENT_MANAGER',
    seniority: 'STAFF',
    dept: 'content',
    workstationId: 'f3.ws.news.3',
    manager: null,
    look: { body: 'BODY_B', skinTone: 2, hairStyle: 'LONG', hairColor: '#2a211c' },
  },
  {
    name: 'Rafael Moura',
    role: 'TREND_RESEARCHER',
    seniority: 'SENIOR',
    dept: 'content',
    workstationId: 'f3.ws.news.1',
    manager: 'Helena Duarte',
    look: { body: 'BODY_A', skinTone: 1, hairStyle: 'SHORT', hairColor: '#7b5434' },
  },
  {
    name: 'Camila Torres',
    role: 'SCRIPT_WRITER',
    seniority: 'SENIOR',
    dept: 'content',
    workstationId: 'f3.ws.news.2',
    manager: 'Helena Duarte',
    look: { body: 'BODY_B', skinTone: 0, hairStyle: 'BUNS', hairColor: '#a2412b' },
  },
  {
    name: 'Diego Farias',
    role: 'CREATIVE_DIRECTOR',
    seniority: 'STAFF',
    dept: 'content',
    workstationId: 'f3.ws.std.1',
    manager: 'Helena Duarte',
    look: { body: 'BODY_A', skinTone: 3, hairStyle: 'BUZZED_BEARD', hairColor: '#2a211c' },
  },
  {
    name: 'Bianca Prado',
    role: 'MOTION_DESIGNER',
    seniority: 'SENIOR',
    dept: 'content',
    workstationId: 'f3.ws.std.2',
    manager: 'Diego Farias',
    look: { body: 'BODY_B', skinTone: 1, hairStyle: 'LONG', hairColor: '#d9c08a' },
  },
  {
    name: 'Tomás Lima',
    role: 'THUMBNAIL_DESIGNER',
    seniority: 'SENIOR',
    dept: 'content',
    workstationId: 'f3.ws.std.3',
    manager: 'Diego Farias',
    look: { body: 'BODY_A', skinTone: 0, hairStyle: 'SHORT_BEARD', hairColor: '#4a3223' },
  },
  {
    name: 'Sofia Nogueira',
    role: 'CONTENT_REVIEWER',
    seniority: 'STAFF',
    dept: 'content',
    workstationId: 'f3.ws.rev.1',
    manager: 'Helena Duarte',
    look: { body: 'BODY_B', skinTone: 3, hairStyle: 'BUNS', hairColor: '#2a211c' },
  },
  {
    name: 'Leandro Pires',
    role: 'PUBLISHER',
    seniority: 'SENIOR',
    dept: 'content',
    workstationId: 'f3.ws.rev.2',
    manager: 'Helena Duarte',
    look: { body: 'BODY_A', skinTone: 2, hairStyle: 'BUZZED', hairColor: '#2a211c' },
  },
  {
    name: 'Isabela Rocha',
    role: 'PERFORMANCE_ANALYST',
    seniority: 'SENIOR',
    dept: 'content',
    workstationId: 'f3.ws.rev.3',
    manager: 'Helena Duarte',
    look: { body: 'BODY_B', skinTone: 1, hairStyle: 'LONG', hairColor: '#4a3223' },
  },
];

const DEPT_KIND: Readonly<Record<AgentSeat['dept'], DepartmentKind>> = {
  eng: 'ENGINEERING',
  qa: 'QUALITY',
  product: 'PRODUCT',
  design: 'DESIGN',
  content: 'CONTENT',
};

/** Agents of the 1st floor's first team that ADR-0021 retired (architect, QA, code reviewer). */
export const RETIRED_AGENTS: readonly string[] = ['Fernanda Rocha', 'Caio Martins', 'Renata Dias'];

/**
 * Brings a save to the 1st floor's current team (ADR-0021): the retired agents are let go
 * (their desks free up) and the missing members are seated. Returns how many changed.
 * Idempotent; humans and agents on other floors are never touched.
 */
export function reshapeAgentTeams(engine: SimulationEngine): number {
  let changed = 0;
  for (const name of RETIRED_AGENTS) {
    const e = Object.values(engine.getState().employees).find(
      (x) => x.name === name && x.agent && x.employment === 'STAFF' && !x.departing,
    );
    if (!e) continue;
    const r = engine.dispatch(
      { type: 'DismissEmployee', employeeId: e.id },
      { correlationId: 'seed' },
    );
    if (r.ok) changed += 1;
  }
  return changed + ensureAgentTeams(engine);
}

/**
 * Seats the content house of the 3rd floor (ADR-0025), creating its department if needed.
 * Used on fresh companies and once on older saves. Returns how many were added. Idempotent.
 */
export function ensureContentTeam(engine: SimulationEngine): number {
  const exists = Object.values(engine.getState().departments).some((d) => d.kind === 'CONTENT');
  if (!exists) {
    const created = engine.dispatch(
      {
        type: 'CreateDepartment',
        name: 'Conteúdo',
        kind: 'CONTENT',
        color: '#e0567a',
        roomId: 'f3.room.newsroom',
      },
      { correlationId: 'seed' },
    );
    if (!created.ok) return 0;
  }
  return seatAgents(engine, CONTENT_TEAM);
}

/**
 * Seats every missing member of both agent teams (by name; an agent already there, or a
 * desk taken by someone else, is skipped). Used on fresh companies and on older saves.
 * Returns how many agents were added. Idempotent.
 */
export function ensureAgentTeams(engine: SimulationEngine): number {
  return Object.values(AGENT_TEAMS).reduce((n, team) => n + seatAgents(engine, team), 0);
}

function seatAgents(engine: SimulationEngine, team: readonly AgentSeat[]): number {
  let added = 0;
  for (const seat of team) {
    const state = engine.getState();
    const employees = Object.values(state.employees);
    if (employees.some((e) => e.name === seat.name && e.agent)) continue;
    if (employees.some((e) => e.workstationId === seat.workstationId)) continue;
    const departments = Object.values(state.departments);
    // Companies without a design department seat designers in product.
    const dept =
      departments.find((d) => d.kind === DEPT_KIND[seat.dept]) ??
      (seat.dept === 'design' ? departments.find((d) => d.kind === 'PRODUCT') : undefined);
    if (!dept) continue;
    const manager =
      seat.manager === null
        ? null
        : (employees.find((e) => e.name === seat.manager && e.agent)?.id ?? null);
    const result = engine.dispatch(
      {
        type: 'CreateEmployee',
        name: seat.name,
        role: seat.role,
        seniority: seat.seniority,
        departmentId: dept.id,
        managerId: manager,
        workstationId: seat.workstationId,
        appearance: seat.look,
        agent: { engine: 'CLAUDE_CODE' },
      },
      { correlationId: 'seed' },
    );
    if (result.ok) added += 1;
  }
  return added;
}

function seeder(engine: SimulationEngine): Run {
  return (command: Command) => {
    const result = engine.dispatch(command, { correlationId: 'seed' });
    if (!result.ok)
      throw new Error(`Seed failed on ${command.type}: ${JSON.stringify(result.error)}`);
    return result.value;
  };
}

function seedBase(run: Run, opts: SeedOptions): Map<string, string> {
  run({
    type: 'CreateCompany',
    name: opts.companyName ?? 'Forja Digital',
    directorName: opts.directorName ?? 'Gabriel Linck',
  });
  const deptIds = new Map<string, string>();
  for (const d of DEPARTMENTS) {
    const [event] = run({
      type: 'CreateDepartment',
      name: d.name,
      kind: d.kind,
      color: d.color,
      roomId: d.roomId,
    });
    if (event) deptIds.set(d.key, event.entityId);
  }
  return deptIds;
}

function hire(run: Run, deptIds: Map<string, string>, e: SeedEmployee, managerId: string | null) {
  const [event] = run({
    type: 'CreateEmployee',
    name: e.name,
    role: e.role,
    seniority: e.seniority,
    departmentId: deptIds.get(e.dept) ?? '',
    managerId,
    workstationId: e.workstationId,
    appearance: e.look,
  });
  return event?.entityId ?? '';
}

/**
 * The company the director starts with: departments, the receptionist, HR, the two
 * AI-agent teams, the accountant and the content house — no fictional projects, meetings or agenda. Seeding goes through regular commands, so it
 * exercises exactly the same validation as user actions.
 */
export function seedCompany(engine: SimulationEngine, opts: SeedOptions = {}): void {
  const run = seeder(engine);
  const deptIds = seedBase(run, opts);
  hire(run, deptIds, RECEPTIONIST, null);
  hire(run, deptIds, RECRUITER, null);
  ensureAgentTeams(engine);
  ensureAccountant(engine);
  ensureContentTeam(engine);
}

/**
 * Saves created before HR existed: hires Luana when the company has no recruiter yet and
 * her desk is free. Returns true when she was added. Idempotent.
 */
export function ensureRecruiter(engine: SimulationEngine): boolean {
  const state = engine.getState();
  const employees = Object.values(state.employees);
  if (employees.some((e) => e.role === 'RECRUITER' && e.employment === 'STAFF')) return false;
  if (employees.some((e) => e.workstationId === RECRUITER.workstationId)) return false;
  const people = Object.values(state.departments).find((d) => d.kind === 'PEOPLE');
  if (!people) return false;
  const result = engine.dispatch({
    type: 'CreateEmployee',
    name: RECRUITER.name,
    role: RECRUITER.role,
    seniority: RECRUITER.seniority,
    departmentId: people.id,
    managerId: null,
    workstationId: RECRUITER.workstationId,
    appearance: RECRUITER.look,
  });
  return result.ok;
}

/**
 * Fictional demo company (14 people, projects, dailies, a first agenda). Used by tests,
 * the CLI demo and `?demo` in development. All names are invented.
 */
export function seedDemoCompany(engine: SimulationEngine, opts: SeedOptions = {}): void {
  const run = seeder(engine);
  const deptIds = seedBase(run, opts);
  const employeeIds = new Map<string, string>();
  for (const e of EMPLOYEES) {
    const managerId = e.manager === null ? null : (employeeIds.get(e.manager) ?? null);
    employeeIds.set(e.name, hire(run, deptIds, e, managerId));
  }
  seedWork(engine, run, employeeIds);
}

type Run = (command: Command) => readonly { type: string; entityId: string }[];

/**
 * Phase 3 starting point: two freelance projects and an internal one, a first task for
 * everyone who does project work, the dailies, and the director's first day.
 */
function seedWork(engine: SimulationEngine, run: Run, ids: Map<string, string>): void {
  const id = (name: string) => ids.get(name) ?? '';
  const created = (command: Command, type: string) =>
    run(command).find((e) => e.type === type)?.entityId ?? '';
  const { startDate } = engine.getState();
  const at = (day: number, hh: number, mm = 0) => absoluteMinute(startDate, day, hh * 60 + mm);

  const bakery = created(
    {
      type: 'CreateProject',
      name: 'App de delivery',
      client: 'Padaria Bom Grão',
      kind: 'FREELANCE',
      description: 'App de pedidos com entrega para a rede de padarias.',
      deadlineMinute: at(25, 18),
      budget: 38000,
    },
    'ProjectCreated',
  );
  const clinic = created(
    {
      type: 'CreateProject',
      name: 'Site institucional',
      client: 'Clínica Vida Plena',
      kind: 'FREELANCE',
      description: 'Site com agendamento online de consultas.',
      deadlineMinute: at(11, 18),
      budget: 12000,
    },
    'ProjectCreated',
  );
  const internal = created(
    {
      type: 'CreateProject',
      name: 'Portfólio da empresa',
      client: null,
      kind: 'INTERNAL',
      description: 'Site próprio com os cases de freela.',
    },
    'ProjectCreated',
  );

  const firstTasks: Array<[string, string, string, 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT', number]> =
    [
      ['Rafael Tavares', bakery, 'Definir arquitetura do app', 'HIGH', 180],
      ['Bianca Lopes', bakery, 'Quebrar épico de pedidos em tarefas', 'MEDIUM', 90],
      ['Diego Nakamura', bakery, 'Tela de cardápio', 'MEDIUM', 240],
      ['Larissa Couto', bakery, 'API de pedidos', 'HIGH', 240],
      ['Thiago Moreira', clinic, 'Configurar hospedagem e deploy', 'MEDIUM', 120],
      ['Camila Ferraz', clinic, 'Plano de testes do agendamento', 'MEDIUM', 120],
      ['Otávio Ribas', bakery, 'Automatizar teste de login', 'LOW', 150],
      ['Marina Albuquerque', clinic, 'Validar requisitos com a clínica', 'HIGH', 90],
      ['Lucas Siqueira', bakery, 'Refinar histórias do checkout', 'MEDIUM', 120],
      ['Yasmin Okafor', clinic, 'Layout da página inicial', 'HIGH', 180],
      ['Pedro Vasconcelos', internal, 'Wireframe do portfólio', 'LOW', 150],
    ];
  for (const [who, project, title, priority, effort] of firstTasks) {
    const assigneeId = id(who);
    const role = EMPLOYEES.find((e) => e.name === who)?.role;
    run({
      type: 'CreateTask',
      projectId: project,
      title,
      priority,
      assigneeId,
      discipline: (role && disciplineOf(role)) || 'ENGINEERING',
      effortMinutes: effort,
      dueMinute: at(2, 17),
      needsDirectorApproval: project === clinic && title.startsWith('Layout'),
      acceptanceCriteria: ['Revisado pela liderança'],
    });
  }

  const eng = [
    'Helena Prado',
    'Rafael Tavares',
    'Bianca Lopes',
    'Diego Nakamura',
    'Larissa Couto',
    'Thiago Moreira',
    'Camila Ferraz',
    'Otávio Ribas',
  ].map(id);
  run({
    type: 'CreateRecurringMeeting',
    title: 'Daily de engenharia',
    kind: 'DAILY',
    roomId: 'room.meeting',
    minuteOfDay: 9 * 60 + 30,
    durationMinutes: 15,
    participantIds: eng,
    weekdays: [1, 2, 3, 4, 5],
  });
  run({
    type: 'CreateRecurringMeeting',
    title: 'Daily de produto e design',
    kind: 'DAILY',
    roomId: 'room.meeting',
    minuteOfDay: 10 * 60 + 15,
    durationMinutes: 15,
    participantIds: [
      'Marina Albuquerque',
      'Lucas Siqueira',
      'Yasmin Okafor',
      'Pedro Vasconcelos',
    ].map(id),
    weekdays: [1, 2, 3, 4, 5],
  });

  run({
    type: 'AddAgendaItem',
    title: 'Alinhamento com a Padaria Bom Grão',
    kind: 'CLIENT',
    startMinute: at(0, 11),
    durationMinutes: 45,
    roomId: 'room.meeting',
    participantIds: ['Marina Albuquerque', 'Rafael Tavares', 'Beatriz Mendonça'].map(id),
    notes: 'Apresentar a arquitetura proposta e o cronograma.',
  });
  run({
    type: 'AddAgendaItem',
    title: 'Revisar proposta da Clínica Vida Plena',
    kind: 'EVENT',
    startMinute: at(0, 14),
    durationMinutes: 60,
    location: 'Sala da diretoria',
  });
  run({
    type: 'AddAgendaItem',
    title: 'Ligar para o contador',
    kind: 'REMINDER',
    startMinute: at(0, 16, 30),
    durationMinutes: 0,
  });
  run({
    type: 'AddDirectorTask',
    title: 'Aprovar orçamento do app de delivery',
    priority: 'HIGH',
    dueMinute: at(0, 17),
  });
  run({
    type: 'AddDirectorTask',
    title: 'Responder e-mail da Clínica Vida Plena',
    priority: 'MEDIUM',
    dueMinute: at(1, 12),
  });
  run({
    type: 'AddDirectorTask',
    title: 'Definir meta de faturamento do trimestre',
    priority: 'LOW',
    dueMinute: null,
  });
}
