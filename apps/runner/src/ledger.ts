import { sumUsage } from './engine/claude-code.ts';
import { FINAL_STATUSES, type Run, type RunFloor, type TokenUsage } from './types.ts';

/**
 * The accountant's books (ADR-0015): what the agents spent, from the runs the runner kept.
 * Token counts are what Claude Code reported; dollars are its API-price estimate — the
 * subscription does not bill per token.
 */
export interface SpendLine extends TokenUsage {
  runs: number;
  /** Runs that reported no usage (crash, cancel before the end). */
  runsWithoutUsage: number;
  costUsd: number;
}

export interface Ledger {
  since: string;
  until: string;
  estimate: true;
  currency: 'USD';
  totals: SpendLine;
  byFloor: Array<SpendLine & { floorId: RunFloor }>;
  byAgent: Array<
    SpendLine & { employeeId: string; agentName: string; role: string; floorId: RunFloor }
  >;
  /** Local day (`YYYY-MM-DD`, shifted by `tzOffsetMinutes`), oldest first. */
  byDay: Array<SpendLine & { day: string }>;
  byModel: Array<SpendLine & { model: string }>;
}

export interface LedgerOptions {
  now: Date;
  days: number;
  /** Minutes to add to UTC to get the director's local time (e.g. -180 for Brasília). */
  tzOffsetMinutes: number;
}

function emptyLine(): SpendLine {
  return { runs: 0, runsWithoutUsage: 0, costUsd: 0, ...sumUsage([]) };
}

function add(line: SpendLine, usage: TokenUsage | null, costUsd: number): void {
  line.runs += 1;
  if (!usage) {
    line.runsWithoutUsage += 1;
    return;
  }
  line.inputTokens += usage.inputTokens;
  line.outputTokens += usage.outputTokens;
  line.cacheReadTokens += usage.cacheReadTokens;
  line.cacheCreationTokens += usage.cacheCreationTokens;
  line.costUsd = round(line.costUsd + costUsd);
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

function localDay(iso: string, tzOffsetMinutes: number): string {
  return new Date(Date.parse(iso) + tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

/** Groups finished runs of the last `days` days. Unfinished runs are not spent yet. */
export function buildLedger(runs: readonly Run[], opts: LedgerOptions): Ledger {
  const until = opts.now;
  const since = new Date(until.getTime() - opts.days * 86_400_000);
  const totals = emptyLine();
  const floors = new Map<RunFloor, SpendLine & { floorId: RunFloor }>();
  const agents = new Map<string, Ledger['byAgent'][number]>();
  const days = new Map<string, SpendLine & { day: string }>();
  const models = new Map<string, SpendLine & { model: string }>();

  for (const run of runs) {
    if (!FINAL_STATUSES.includes(run.status) || !run.finishedAt) continue;
    const at = Date.parse(run.finishedAt);
    if (at < since.getTime() || at > until.getTime()) continue;
    const usage = run.result?.usage ?? null;
    const cost = run.result?.costUsd ?? 0;
    const { floorId, employeeId, agentName, role } = run.request;

    add(totals, usage, cost);
    const floor = floors.get(floorId) ?? { floorId, ...emptyLine() };
    add(floor, usage, cost);
    floors.set(floorId, floor);
    const agent = agents.get(employeeId) ?? {
      employeeId,
      agentName,
      role,
      floorId,
      ...emptyLine(),
    };
    add(agent, usage, cost);
    agents.set(employeeId, agent);
    const day = localDay(run.finishedAt, opts.tzOffsetMinutes);
    const dayLine = days.get(day) ?? { day, ...emptyLine() };
    add(dayLine, usage, cost);
    days.set(day, dayLine);
    for (const [model, spend] of Object.entries(run.result?.models ?? {})) {
      const line = models.get(model) ?? { model, ...emptyLine() };
      add(line, spend, spend.costUsd);
      models.set(model, line);
    }
  }

  const byCost = <T extends SpendLine>(a: T, b: T) => b.costUsd - a.costUsd || b.runs - a.runs;
  return {
    since: since.toISOString(),
    until: until.toISOString(),
    estimate: true,
    currency: 'USD',
    totals,
    byFloor: [...floors.values()].sort((a, b) => a.floorId.localeCompare(b.floorId)),
    byAgent: [...agents.values()].sort(byCost),
    byDay: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byModel: [...models.values()].sort(byCost),
  };
}
