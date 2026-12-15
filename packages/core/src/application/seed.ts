import type { DepartmentKind } from '../domain/departments/department.ts';
import type { EmployeeAppearance } from '../domain/employees/appearance.ts';
import type { Role, Seniority } from '../domain/employees/employee.ts';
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

/** Fictional starting company. All names are invented. */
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
];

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
];

/**
 * Populates an empty engine with the starting company through regular commands,
 * so seeding exercises exactly the same validation as user actions.
 */
export function seedCompany(engine: SimulationEngine, companyName = 'Forja Digital'): void {
  const run = (command: Command) => {
    const result = engine.dispatch(command, { correlationId: 'seed' });
    if (!result.ok)
      throw new Error(`Seed failed on ${command.type}: ${JSON.stringify(result.error)}`);
    return result.value;
  };

  run({ type: 'CreateCompany', name: companyName });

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

  const employeeIds = new Map<string, string>();
  for (const e of EMPLOYEES) {
    const managerId = e.manager === null ? null : (employeeIds.get(e.manager) ?? null);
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
    if (event) employeeIds.set(e.name, event.entityId);
  }
}
