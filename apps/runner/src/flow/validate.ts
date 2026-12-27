import { FLOORS, type Floor } from '../types.ts';
import { FORBIDDEN_TOOL_PATTERNS, isValidRepository } from '../validate.ts';
import { pipelineOf, rolesOf } from './pipeline.ts';
import type { FlowRequest, FlowRole, FlowTeam, TeamMember } from './types.ts';

const BASE_BRANCH = /^[A-Za-z0-9._/-]{1,120}$/;
/** A plain command: words of safe characters, no shell operators, quotes or variables. */
const COMMAND = /^[A-Za-z0-9._/:@=+-]+( [A-Za-z0-9._/:@=+-]+){0,8}$/;
const PROGRAMS = new Set([
  'npm',
  'pnpm',
  'yarn',
  'npx',
  'node',
  'bun',
  'deno',
  'python',
  'python3',
  'pytest',
  'pip',
  'go',
  'cargo',
  'make',
  'dotnet',
  'mvn',
  'gradle',
  './gradlew',
  'composer',
  'php',
  'bundle',
  'rake',
  'ruby',
]);

/** Setup/test commands the developer and QA may run: a known toolchain, nothing else. */
export function isSafeCommand(value: string): boolean {
  if (value.length > 120 || !COMMAND.test(value)) return false;
  const words = value.split(' ');
  if (!PROGRAMS.has(words[0] ?? '')) return false;
  if (words.some((w) => ['git', 'gh', 'curl', 'wget', 'ssh', 'scp', 'sudo', 'su'].includes(w))) {
    return false;
  }
  const rule = `Bash(${value} *)`;
  return !FORBIDDEN_TOOL_PATTERNS.some((p) => p.test(rule));
}

export type FlowValidation = { ok: true; value: FlowRequest } | { ok: false; error: string };

const str = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Checks an untrusted JSON body. Never throws. */
export function validateFlowRequest(body: unknown): FlowValidation {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'corpo inválido' };
  const b = body as Record<string, unknown>;
  const fail = (field: string) => ({ ok: false as const, error: `campo inválido: ${field}` });

  if (!FLOORS.includes(b.floorId as Floor)) return fail('floorId');
  if (typeof b.repository !== 'string' || !isValidRepository(b.repository)) {
    return fail('repository');
  }
  if (!str(b.projectId, 80)) return fail('projectId');
  if (!str(b.projectName, 120)) return fail('projectName');
  if (!str(b.title, 160) || /\n/.test(b.title)) return fail('title');
  if (!str(b.description, 20_000)) return fail('description');
  if (b.baseBranch !== undefined) {
    if (typeof b.baseBranch !== 'string' || !BASE_BRANCH.test(b.baseBranch))
      return fail('baseBranch');
    if (b.baseBranch.includes('..') || b.baseBranch.startsWith('agents/'))
      return fail('baseBranch');
  }
  for (const key of ['setupCommand', 'testCommand'] as const) {
    const v = b[key];
    if (v !== undefined && (typeof v !== 'string' || !isSafeCommand(v.trim()))) return fail(key);
  }
  if (typeof b.team !== 'object' || b.team === null) return fail('team');
  const rawTeam = b.team as Record<string, unknown>;
  // The floor decides the pipeline (ADR-0021); only its roles are read, extra ones dropped.
  const pipeline = pipelineOf(b.floorId as Floor);
  const team: Partial<Record<FlowRole, TeamMember>> = {};
  for (const role of rolesOf(pipeline)) {
    const m = rawTeam[role] as Record<string, unknown> | undefined;
    if (!m || !str(m.employeeId, 80) || !str(m.agentName, 80) || /[\n<>]/.test(m.agentName)) {
      return fail(`team.${role}`);
    }
    team[role] = { employeeId: m.employeeId, agentName: m.agentName.trim() };
  }

  const value: FlowRequest = {
    floorId: b.floorId as Floor,
    repository: b.repository,
    projectId: b.projectId,
    projectName: b.projectName.trim(),
    title: b.title.trim(),
    description: b.description.trim(),
    pipeline,
    // Every pipeline has a product owner, checked in the loop above.
    team: team as FlowTeam,
  };
  if (typeof b.baseBranch === 'string') value.baseBranch = b.baseBranch;
  if (typeof b.setupCommand === 'string') value.setupCommand = b.setupCommand.trim();
  if (typeof b.testCommand === 'string') value.testCommand = b.testCommand.trim();
  return { ok: true, value };
}
