/**
 * Runs the simulation headless (no browser, no React, no three.js) to prove the engine
 * is independent from the 3D view. Usage: pnpm demo [minutes] [seed]
 */
import {
  countByStatus,
  formatSimClock,
  INITIAL_LAYOUT,
  SimulationEngine,
  seedDemoCompany,
  validateLayout,
} from '../src/index.ts';

const minutes = Number(process.argv[2] ?? 240);
const seed = process.argv[3] ?? 'demo';

const issues = validateLayout(INITIAL_LAYOUT);
if (issues.length > 0) {
  console.error('Layout inválido:', issues);
  process.exit(1);
}

const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed });
const names = new Map<string, string>();
let statusChanges = 0;

engine.subscribeAll((e) => {
  const at = formatSimClock(engine.getState().startDate, e.simMinute);
  switch (e.type) {
    case 'CompanyCreated':
      console.log(`[${at}] Empresa criada: ${e.payload.name}`);
      break;
    case 'DepartmentCreated':
      console.log(`[${at}] Departamento: ${e.payload.name} (${e.payload.kind})`);
      break;
    case 'EmployeeCreated':
      names.set(e.entityId, e.payload.name);
      console.log(
        `[${at}] Funcionário: ${e.payload.name} · ${e.payload.role} · ${e.payload.workstationId}`,
      );
      break;
    case 'EmployeeStatusChanged':
      statusChanges++;
      if (statusChanges <= 10) {
        console.log(`[${at}] ${names.get(e.entityId)}: ${e.payload.from} → ${e.payload.to}`);
      }
      break;
    case 'SimulationHourChanged':
      console.log(`[${at}] ⏰ ${String(e.payload.hour).padStart(2, '0')}:00`);
      break;
    default:
      break;
  }
});

seedDemoCompany(engine);
engine.step(minutes);

const before = JSON.stringify(engine.getState());
const restored = SimulationEngine.fromSnapshot(engine.snapshot(), { layout: INITIAL_LAYOUT });
const snapshotOk = restored.ok && JSON.stringify(restored.value.getState()) === before;

console.log('\n— Resumo —');
console.log(
  `Tempo simulado: ${minutes} min → ${formatSimClock(engine.getState().startDate, engine.getState().clock.minute)}`,
);
console.log(`Mudanças de status: ${statusChanges} (exibidas as 10 primeiras)`);
console.log('Status atuais:', countByStatus(engine.getState()));
console.log(`Snapshot/restauração idênticos: ${snapshotOk ? 'sim' : 'NÃO'}`);
process.exit(snapshotOk ? 0 : 1);
