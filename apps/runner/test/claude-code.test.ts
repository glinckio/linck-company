import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  agentEnv,
  buildClaudeArgs,
  ClaudeCodeEngine,
  describeToolInput,
  parseStreamLine,
} from '../src/engine/claude-code.ts';
import type { EngineJob } from '../src/engine/engine.ts';
import type { AgentEvent } from '../src/types.ts';

const FAKE = fileURLToPath(new URL('./fixtures/fake-claude.mjs', import.meta.url));

function job(extraEnv: Record<string, string> = {}): EngineJob {
  return {
    cwd: mkdtempSync(join(tmpdir(), 'cc-')),
    prompt: 'Faça X',
    systemPrompt: 'Você é dev.',
    allowedTools: ['Read', 'Edit'],
    env: { HOME: '/data/home/floor.1', ...extraEnv },
  };
}

describe('claude -p arguments', () => {
  it('locks permissions, settings and MCP; never --bare', () => {
    const args = buildClaudeArgs({ ...job(), model: 'claude-opus-5-5' });
    expect(args.slice(0, 2)).toEqual(['-p', 'Faça X']);
    const after = (flag: string) => args[args.indexOf(flag) + 1];
    expect(after('--output-format')).toBe('stream-json');
    expect(args).toContain('--verbose');
    expect(after('--permission-mode')).toBe('dontAsk');
    expect(after('--setting-sources')).toBe('user');
    expect(args).toContain('--strict-mcp-config');
    expect(after('--mcp-config')).toBe('{"mcpServers":{}}');
    expect(after('--allowedTools')).toBe('Read,Edit');
    expect(after('--disallowedTools')).toContain('Bash(git push *)');
    expect(after('--append-system-prompt')).toBe('Você é dev.');
    expect(after('--model')).toBe('claude-opus-5-5');
    expect(args).not.toContain('--bare');
    expect(args).not.toContain('--dangerously-skip-permissions');
  });

  it('describes no tools to an agent that may use none, and passes the effort', () => {
    const args = buildClaudeArgs({ ...job(), allowedTools: [], effort: 'low' });
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args).not.toContain('--allowedTools');
    expect(args[args.indexOf('--effort') + 1]).toBe('low');
    expect(buildClaudeArgs(job())).not.toContain('--tools');
    expect(buildClaudeArgs(job())).not.toContain('--effort');
  });

  it('gives the agent only the basics, the Claude token and never GitHub tokens', () => {
    const env = agentEnv(
      { PATH: '/usr/bin', GITHUB_TOKEN_FLOOR_1: 'ghp_x', RUNNER_API_TOKEN: 'y', LANG: 'C.UTF-8' },
      job(),
      'oauth-123',
    );
    expect(env).toMatchObject({
      PATH: '/usr/bin',
      LANG: 'C.UTF-8',
      HOME: '/data/home/floor.1',
      CLAUDE_CODE_OAUTH_TOKEN: 'oauth-123',
    });
    expect(Object.keys(env)).not.toContain('GITHUB_TOKEN_FLOOR_1');
    expect(Object.keys(env)).not.toContain('RUNNER_API_TOKEN');
  });
});

describe('stream-json parsing', () => {
  it('maps init, text, tool calls and the result; ignores junk and subagents', () => {
    expect(
      parseStreamLine('{"type":"system","subtype":"init","model":"m","session_id":"s"}'),
    ).toEqual({ type: 'events', events: [{ kind: 'started', model: 'm', sessionId: 's' }] });
    expect(parseStreamLine('garbage')).toEqual({ type: 'ignore' });
    expect(
      parseStreamLine(
        JSON.stringify({ type: 'assistant', parent_tool_use_id: 'x', message: { content: [] } }),
      ),
    ).toEqual({ type: 'ignore' });
    const r = parseStreamLine(
      JSON.stringify({
        type: 'result',
        subtype: 'error_max_turns',
        is_error: true,
        num_turns: 9,
      }),
    );
    expect(r).toMatchObject({ type: 'result', result: { ok: false, numTurns: 9 } });
  });

  it('describes tool calls without dumping their content', () => {
    expect(describeToolInput('Bash', { command: 'npm test', description: 'Roda os testes' })).toBe(
      'Roda os testes',
    );
    expect(describeToolInput('Write', { file_path: 'src/a.ts', content: 'x'.repeat(9999) })).toBe(
      'src/a.ts',
    );
  });
});

describe('ClaudeCodeEngine (stand-in process)', () => {
  const engine = () =>
    new ClaudeCodeEngine({
      bin: process.execPath,
      binArgs: [FAKE],
      oauthToken: 'oauth-xyz',
      killGraceMs: 200,
    });

  it('streams events and returns the result', async () => {
    const dump = join(mkdtempSync(join(tmpdir(), 'dump-')), 'd.json');
    const events: AgentEvent[] = [];
    const out = await engine().run(
      job({ FAKE_CLAUDE_DUMP: dump, FAKE_CLAUDE_MODE: 'ok' }),
      (e) => events.push(e),
      new AbortController().signal,
    );
    expect(out).toMatchObject({
      ok: true,
      summary: 'Pronto: li o README.',
      costUsd: 0.0123,
      numTurns: 2,
      sessionId: 's-1',
      deniedTools: ['WebFetch'],
      error: null,
      usage: { inputTokens: 120, outputTokens: 60, cacheReadTokens: 900, cacheCreationTokens: 30 },
    });
    expect(out.models['claude-opus-5-5']?.costUsd).toBe(0.0123);
    expect(events.map((e) => e.kind)).toEqual(['started', 'text', 'tool', 'tool_result']);
    const seen = JSON.parse(readFileSync(dump, 'utf8')) as { env: Record<string, string> };
    expect(seen.env.CLAUDE_CODE_OAUTH_TOKEN).toBe('oauth-xyz');
    expect(Object.keys(seen.env).some((k) => k.startsWith('GITHUB_TOKEN'))).toBe(false);
  });

  it('reports a crash with its stderr', async () => {
    const out = await engine().run(
      job({ FAKE_CLAUDE_MODE: 'crash' }),
      () => {},
      new AbortController().signal,
    );
    expect(out.ok).toBe(false);
    expect(out.error).toContain('boom');
  });

  it('stops on abort (SIGINT first)', async () => {
    const controller = new AbortController();
    const running = engine().run(
      job({ FAKE_CLAUDE_MODE: 'hang' }),
      (e) => {
        if (e.kind === 'tool_result') controller.abort();
      },
      controller.signal,
    );
    const out = await running;
    expect(out.ok).toBe(false);
  });
});
