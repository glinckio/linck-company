import { describe, expect, it } from 'vitest';
import { readUsage } from '../src/engine/claude-code.ts';
import { buildLedger } from '../src/ledger.ts';
import type { Run, RunStatus } from '../src/types.ts';
import { baseRequest } from './helpers.ts';

const NOW = new Date('2026-12-16T15:00:00Z');

function run(
  id: string,
  finishedAt: string | null,
  opts: {
    status?: RunStatus;
    floorId?: 'floor.1' | 'floor.2';
    employeeId?: string;
    agentName?: string;
    tokens?: number | null;
    cost?: number;
  } = {},
): Run {
  const tokens = opts.tokens === undefined ? 100 : opts.tokens;
  const cost = opts.cost ?? 0.5;
  return {
    id,
    request: {
      ...baseRequest,
      floorId: opts.floorId ?? 'floor.1',
      employeeId: opts.employeeId ?? 'emp_7',
      agentName: opts.agentName ?? 'Natália Freitas',
    },
    branch: `agents/${id}`,
    status: opts.status ?? 'SUCCEEDED',
    createdAt: '2026-12-16T10:00:00Z',
    startedAt: '2026-12-16T10:00:00Z',
    finishedAt,
    error: null,
    result: {
      summary: '',
      costUsd: tokens === null ? null : cost,
      numTurns: 1,
      sessionId: null,
      commits: 0,
      pushedBranch: null,
      deniedTools: [],
      usage:
        tokens === null
          ? null
          : {
              inputTokens: tokens,
              outputTokens: tokens / 2,
              cacheReadTokens: 10,
              cacheCreationTokens: 5,
            },
      models:
        tokens === null
          ? {}
          : {
              'claude-opus-5-5': {
                inputTokens: tokens,
                outputTokens: tokens / 2,
                cacheReadTokens: 10,
                cacheCreationTokens: 5,
                costUsd: cost,
              },
            },
    },
  };
}

describe('ledger', () => {
  it('adds up both floors, per agent, per local day and per model', () => {
    const ledger = buildLedger(
      [
        run('a', '2026-12-16T12:00:00Z', { cost: 0.5 }),
        run('b', '2026-12-16T13:00:00Z', {
          floorId: 'floor.2',
          employeeId: 'emp_9',
          agentName: 'Letícia Nunes',
          tokens: 200,
          cost: 1.25,
        }),
        // 01:00 UTC on the 16th is still the 15th in Brasília (UTC-3).
        run('c', '2026-12-16T01:00:00Z', { cost: 0.25 }),
      ],
      { now: NOW, days: 30, tzOffsetMinutes: -180 },
    );
    expect(ledger.estimate).toBe(true);
    expect(ledger.totals).toMatchObject({
      runs: 3,
      runsWithoutUsage: 0,
      inputTokens: 400,
      outputTokens: 200,
      cacheReadTokens: 30,
      cacheCreationTokens: 15,
      costUsd: 2,
    });
    expect(ledger.byFloor.map((f) => [f.floorId, f.runs, f.costUsd])).toEqual([
      ['floor.1', 2, 0.75],
      ['floor.2', 1, 1.25],
    ]);
    // Biggest spender first.
    expect(ledger.byAgent.map((a) => [a.agentName, a.floorId, a.costUsd])).toEqual([
      ['Letícia Nunes', 'floor.2', 1.25],
      ['Natália Freitas', 'floor.1', 0.75],
    ]);
    expect(ledger.byDay.map((d) => [d.day, d.runs])).toEqual([
      ['2026-12-15', 1],
      ['2026-12-16', 2],
    ]);
    expect(ledger.byModel).toHaveLength(1);
    expect(ledger.byModel[0]).toMatchObject({ model: 'claude-opus-5-5', runs: 3, costUsd: 2 });
  });

  it('counts runs without usage, skips unfinished and old runs', () => {
    const ledger = buildLedger(
      [
        run('cancelled', '2026-12-16T12:00:00Z', { status: 'CANCELLED', tokens: null }),
        run('running', null, { status: 'RUNNING' }),
        run('old', '2026-10-01T12:00:00Z'),
      ],
      { now: NOW, days: 30, tzOffsetMinutes: 0 },
    );
    expect(ledger.totals).toMatchObject({
      runs: 1,
      runsWithoutUsage: 1,
      inputTokens: 0,
      costUsd: 0,
    });
    expect(ledger.byModel).toEqual([]);
  });
});

describe('usage from the result line', () => {
  it('prefers modelUsage (whole tree, subagents included)', () => {
    const { usage, models } = readUsage({
      usage: { input_tokens: 1, output_tokens: 1 },
      modelUsage: {
        'claude-opus-5-5': {
          inputTokens: 1000,
          outputTokens: 400,
          cacheReadInputTokens: 9000,
          cacheCreationInputTokens: 700,
          costUSD: 0.31,
        },
        'claude-haiku-5-5': { inputTokens: 50, outputTokens: 10, costUSD: 0.001 },
      },
    });
    expect(usage).toEqual({
      inputTokens: 1050,
      outputTokens: 410,
      cacheReadTokens: 9000,
      cacheCreationTokens: 700,
    });
    expect(models['claude-opus-5-5']?.costUsd).toBe(0.31);
    expect(models['claude-haiku-5-5']).toMatchObject({ cacheReadTokens: 0, costUsd: 0.001 });
  });

  it('falls back to the main-loop usage, or none', () => {
    expect(
      readUsage({ usage: { input_tokens: 7, output_tokens: 3, cache_read_input_tokens: 2 } }).usage,
    ).toEqual({ inputTokens: 7, outputTokens: 3, cacheReadTokens: 2, cacheCreationTokens: 0 });
    expect(readUsage({}).usage).toBeNull();
  });
});
