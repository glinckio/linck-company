import { FLOORS, type Floor, type RunRequest } from './types.ts';

const REPOSITORY = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
/** Work branches live under `agents/`; nothing else is ever created or pushed. */
const WORK_BRANCH = /^agents\/[A-Za-z0-9._/-]{1,100}$/;
const BASE_BRANCH = /^[A-Za-z0-9._/-]{1,120}$/;
/** Permission rules: `Read`, `Edit`, `Bash(npm test *)`, `mcp__x__y`… */
const TOOL_RULE = /^[A-Za-z][A-Za-z0-9_]*(\([^()\n]{1,200}\))?$/;
const MODEL = /^[a-z0-9][a-z0-9.-]{0,60}$/;

/**
 * Rules an agent never gets, whatever the role asks for: publishing goes through the
 * runner (which only pushes `agents/*`), and agents have no GitHub credentials anyway.
 */
export const FORBIDDEN_TOOL_PATTERNS: readonly RegExp[] = [
  /^Bash$/,
  /^Bash\(\s*\*?\s*\)$/,
  /^Bash\(\s*git\s+push\b/,
  /^Bash\(\s*git\s+remote\b/,
  /^Bash\(\s*git\s+config\b/,
  /^Bash\(\s*gh\b/,
  /^Bash\(\s*(sudo|su|curl|wget|ssh|scp)\b/,
];

/** Always passed to Claude Code as `--disallowedTools`, as a second lock. */
export const ALWAYS_DISALLOWED = [
  'Bash(git push *)',
  'Bash(git remote *)',
  'Bash(git config *)',
  'Bash(gh *)',
];

export function isValidRepository(value: string): boolean {
  const name = value.split('/')[1] ?? '';
  return REPOSITORY.test(value) && !value.endsWith('.git') && !name.startsWith('.');
}

export function isWorkBranch(value: string): boolean {
  return WORK_BRANCH.test(value) && !value.includes('..') && !value.endsWith('/');
}

/** A run asked over HTTP always works on a repository of the 1st or 2nd floor. */
export type HttpRunRequest = RunRequest & { floorId: Floor };
export type ValidationResult = { ok: true; value: HttpRunRequest } | { ok: false; error: string };

const str = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Checks an untrusted JSON body. Never throws. */
export function validateRunRequest(body: unknown, maxTimeoutMinutes: number): ValidationResult {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'corpo inválido' };
  const b = body as Record<string, unknown>;
  const fail = (field: string) => ({ ok: false as const, error: `campo inválido: ${field}` });

  if (!FLOORS.includes(b.floorId as Floor)) return fail('floorId');
  if (typeof b.repository !== 'string' || !isValidRepository(b.repository)) {
    return fail('repository');
  }
  if (!str(b.employeeId, 80)) return fail('employeeId');
  if (!str(b.agentName, 80) || /[\n<>]/.test(b.agentName)) return fail('agentName');
  if (!str(b.role, 60)) return fail('role');
  if (!str(b.prompt, 50_000)) return fail('prompt');
  if (b.systemPrompt !== undefined && !str(b.systemPrompt, 50_000)) return fail('systemPrompt');
  if (
    !Array.isArray(b.allowedTools) ||
    b.allowedTools.length > 40 ||
    !b.allowedTools.every((t) => typeof t === 'string' && TOOL_RULE.test(t))
  ) {
    return fail('allowedTools');
  }
  const tools = b.allowedTools as string[];
  if (tools.some((t) => FORBIDDEN_TOOL_PATTERNS.some((p) => p.test(t)))) {
    return { ok: false, error: 'allowedTools pede uma ferramenta proibida' };
  }
  if (b.branch !== undefined && (typeof b.branch !== 'string' || !isWorkBranch(b.branch))) {
    return fail('branch');
  }
  if (
    b.baseBranch !== undefined &&
    (typeof b.baseBranch !== 'string' ||
      !BASE_BRANCH.test(b.baseBranch) ||
      b.baseBranch.includes('..'))
  ) {
    return fail('baseBranch');
  }
  if (b.push !== undefined && typeof b.push !== 'boolean') return fail('push');
  if (b.model !== undefined && (typeof b.model !== 'string' || !MODEL.test(b.model))) {
    return fail('model');
  }
  if (
    b.timeoutMinutes !== undefined &&
    (!Number.isInteger(b.timeoutMinutes) ||
      (b.timeoutMinutes as number) < 1 ||
      (b.timeoutMinutes as number) > maxTimeoutMinutes)
  ) {
    return fail('timeoutMinutes');
  }

  const value: HttpRunRequest = {
    floorId: b.floorId as Floor,
    repository: b.repository,
    employeeId: b.employeeId.trim(),
    agentName: b.agentName.trim(),
    role: b.role.trim(),
    prompt: b.prompt,
    allowedTools: [...tools],
  };
  if (b.systemPrompt !== undefined) value.systemPrompt = b.systemPrompt as string;
  if (b.branch !== undefined) value.branch = b.branch as string;
  if (b.baseBranch !== undefined) value.baseBranch = b.baseBranch as string;
  if (b.push !== undefined) value.push = b.push as boolean;
  if (b.model !== undefined) value.model = b.model as string;
  if (b.timeoutMinutes !== undefined) value.timeoutMinutes = b.timeoutMinutes as number;
  return { ok: true, value };
}
