import { CONTENT_ROLES } from './roles.ts';
import type { ContentSettings, ContentTeam, Limits } from './types.ts';

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
const bad = (field: string) => ({ ok: false as const, error: `campo inválido: ${field}` });

const isText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim() !== '' && v.length <= max;

export function validateTeam(raw: unknown): Checked<ContentTeam> {
  if (typeof raw !== 'object' || raw === null) return bad('team');
  const team: Record<string, { employeeId: string; agentName: string }> = {};
  for (const role of CONTENT_ROLES) {
    const m = (raw as Record<string, Record<string, unknown> | undefined>)[role];
    if (!m || !isText(m.employeeId, 80) || !isText(m.agentName, 80)) return bad(`team.${role}`);
    team[role] = { employeeId: m.employeeId, agentName: m.agentName };
  }
  return { ok: true, value: team };
}

/** Hard ceilings: a typo in the window can never open the wallet. */
const LIMIT_RANGE: Readonly<Record<keyof Limits, [min: number, max: number, integer: boolean]>> = {
  aiCalls: [1, 60, true],
  voiceChars: [500, 20_000, true],
  costUsd: [0.5, 30, false],
  workMinutes: [5, 360, true],
  corrections: [0, 5, true],
};

export type SettingsPatch = Partial<
  Pick<ContentSettings, 'enabled' | 'intervalDays' | 'time' | 'publishTime' | 'limits' | 'team'>
>;

export function validateSettings(
  body: Record<string, unknown>,
  current: ContentSettings,
): Checked<SettingsPatch> {
  const out: SettingsPatch = {};
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== 'boolean') return bad('enabled');
    out.enabled = body.enabled;
  }
  if (body.intervalDays !== undefined) {
    const n = body.intervalDays;
    // At least two days between videos (the director's rule).
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 2 || n > 30) {
      return bad('intervalDays');
    }
    out.intervalDays = n;
  }
  for (const key of ['time', 'publishTime'] as const) {
    const v = body[key];
    if (v === undefined) continue;
    if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return bad(key);
    out[key] = v;
  }
  if (body.limits !== undefined) {
    if (typeof body.limits !== 'object' || body.limits === null) return bad('limits');
    const limits = { ...current.limits };
    for (const [key, [min, max, integer]] of Object.entries(LIMIT_RANGE)) {
      const v = (body.limits as Record<string, unknown>)[key];
      if (v === undefined) continue;
      if (typeof v !== 'number' || !(v >= min && v <= max) || (integer && !Number.isInteger(v))) {
        return bad(`limits.${key}`);
      }
      limits[key as keyof Limits] = v;
    }
    out.limits = limits;
  }
  if (body.team !== undefined) {
    const team = validateTeam(body.team);
    if (!team.ok) return team;
    out.team = team.value;
  }
  return { ok: true, value: out };
}

/** YouTube's own limits: 100 characters of title, 5000 of description, no angle brackets. */
export function validateMetadata(
  body: Record<string, unknown>,
): Checked<{ title: string; description: string }> {
  const { title, description } = body;
  if (!isText(title, 100) || /[<>\n\r]/.test(title)) return bad('title');
  if (typeof description !== 'string' || description.length > 5000 || /[<>]/.test(description)) {
    return bad('description');
  }
  return { ok: true, value: { title: title.trim(), description: description.trim() } };
}
