import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { AgentEvent } from '../types.ts';
import { ALWAYS_DISALLOWED } from '../validate.ts';
import type { AgentEngine, EngineJob, EngineOutcome } from './engine.ts';

/**
 * Headless Claude Code (`claude -p`) on the director's subscription (ADR-0014).
 *
 * Not `--bare`: bare mode ignores `CLAUDE_CODE_OAUTH_TOKEN`. To keep a cloned (untrusted)
 * repository from running its own hooks or MCP servers, only user settings are loaded and
 * MCP is restricted to an empty config. Permissions: `dontAsk` + the role's allow list.
 */
export function buildClaudeArgs(job: EngineJob): string[] {
  const args = [
    '-p',
    job.prompt,
    '--output-format',
    'stream-json',
    '--verbose',
    '--permission-mode',
    'dontAsk',
    '--setting-sources',
    'user',
    '--strict-mcp-config',
    '--mcp-config',
    '{"mcpServers":{}}',
    '--disallowedTools',
    ALWAYS_DISALLOWED.join(','),
  ];
  if (job.allowedTools.length > 0) args.push('--allowedTools', job.allowedTools.join(','));
  if (job.systemPrompt) args.push('--append-system-prompt', job.systemPrompt);
  if (job.model) args.push('--model', job.model);
  return args;
}

const MAX_TEXT = 4000;
const clip = (s: string, max = MAX_TEXT) => (s.length > max ? `${s.slice(0, max)}…` : s);

/** A short, secret-free description of a tool call for the activity log. */
export function describeToolInput(name: string, input: unknown): string {
  if (typeof input !== 'object' || input === null) return '';
  const i = input as Record<string, unknown>;
  const pick = (k: string) => (typeof i[k] === 'string' ? (i[k] as string) : null);
  const value =
    name === 'Bash'
      ? (pick('description') ?? pick('command'))
      : (pick('file_path') ??
        pick('path') ??
        pick('pattern') ??
        pick('url') ??
        pick('description'));
  return value ? clip(value.replace(/\s+/g, ' ').trim(), 200) : '';
}

interface ResultLine {
  ok: boolean;
  summary: string;
  costUsd: number | null;
  numTurns: number | null;
  sessionId: string | null;
  deniedTools: string[];
}

export type ParsedLine =
  | { type: 'events'; events: AgentEvent[] }
  | { type: 'result'; result: ResultLine }
  | { type: 'ignore' };

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: unknown) => (typeof v === 'string' ? v : null);

/** Maps one `stream-json` line to activity events. Unknown shapes are ignored, never thrown. */
export function parseStreamLine(line: string): ParsedLine {
  let msg: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(line);
    if (typeof parsed !== 'object' || parsed === null) return { type: 'ignore' };
    msg = parsed as Record<string, unknown>;
  } catch {
    return { type: 'ignore' };
  }
  if (msg.type === 'system' && msg.subtype === 'init') {
    return {
      type: 'events',
      events: [{ kind: 'started', model: text(msg.model), sessionId: text(msg.session_id) }],
    };
  }
  if (msg.type === 'system' && msg.subtype === 'api_retry') {
    return {
      type: 'events',
      events: [
        { kind: 'retry', attempt: num(msg.attempt) ?? 0, error: text(msg.error) ?? 'unknown' },
      ],
    };
  }
  if (msg.type === 'assistant' || msg.type === 'user') {
    // Subagent traffic carries a parent id: the main conversation is enough for the panel.
    if (msg.parent_tool_use_id) return { type: 'ignore' };
    const message = msg.message as { content?: unknown } | undefined;
    const blocks = Array.isArray(message?.content) ? (message.content as unknown[]) : [];
    const events: AgentEvent[] = [];
    for (const raw of blocks) {
      if (typeof raw !== 'object' || raw === null) continue;
      const block = raw as Record<string, unknown>;
      if (msg.type === 'assistant' && block.type === 'text' && typeof block.text === 'string') {
        if (block.text.trim()) events.push({ kind: 'text', text: clip(block.text) });
      } else if (msg.type === 'assistant' && block.type === 'tool_use') {
        const name = text(block.name) ?? 'tool';
        events.push({ kind: 'tool', name, detail: describeToolInput(name, block.input) });
      } else if (msg.type === 'user' && block.type === 'tool_result') {
        events.push({ kind: 'tool_result', isError: block.is_error === true });
      }
    }
    return events.length ? { type: 'events', events } : { type: 'ignore' };
  }
  if (msg.type === 'result') {
    const denials = Array.isArray(msg.permission_denials) ? msg.permission_denials : [];
    return {
      type: 'result',
      result: {
        ok: msg.is_error !== true && msg.subtype === 'success',
        summary: clip(text(msg.result) ?? (typeof msg.subtype === 'string' ? msg.subtype : '')),
        costUsd: num(msg.total_cost_usd),
        numTurns: num(msg.num_turns),
        sessionId: text(msg.session_id),
        deniedTools: denials
          .map((d) =>
            typeof d === 'object' && d !== null
              ? text((d as Record<string, unknown>).tool_name)
              : null,
          )
          .filter((n): n is string => n !== null),
      },
    };
  }
  return { type: 'ignore' };
}

export interface ClaudeCodeOptions {
  bin: string;
  /** Arguments placed before Claude Code's own (tests run a stand-in script through node). */
  binArgs?: readonly string[];
  /** Long-lived subscription token; null leaves Claude Code to its own login (local dev). */
  oauthToken: string | null;
  /** Grace before escalating SIGINT → SIGTERM → SIGKILL on cancel. */
  killGraceMs?: number;
}

/** Environment for the agent: nothing inherited except the basics, never GitHub tokens. */
export function agentEnv(
  base: Readonly<Record<string, string | undefined>>,
  job: EngineJob,
  oauthToken: string | null,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of ['PATH', 'LANG', 'TZ', 'SystemRoot', 'TEMP', 'TMP', 'NODE_EXTRA_CA_CERTS']) {
    const v = base[key];
    if (v) env[key] = v;
  }
  Object.assign(env, job.env);
  if (oauthToken) env.CLAUDE_CODE_OAUTH_TOKEN = oauthToken;
  env.CI = '1';
  return env;
}

export class ClaudeCodeEngine implements AgentEngine {
  readonly name = 'claude-code';
  private readonly opts: ClaudeCodeOptions;

  constructor(opts: ClaudeCodeOptions) {
    this.opts = opts;
  }

  run(
    job: EngineJob,
    onEvent: (event: AgentEvent) => void,
    signal: AbortSignal,
  ): Promise<EngineOutcome> {
    return new Promise((resolve) => {
      const child = spawn(this.opts.bin, [...(this.opts.binArgs ?? []), ...buildClaudeArgs(job)], {
        cwd: job.cwd,
        env: agentEnv(process.env, job, this.opts.oauthToken),
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let result: ResultLine | null = null;
      let stderr = '';
      let spawnError: string | null = null;
      const grace = this.opts.killGraceMs ?? 10_000;
      const timers: ReturnType<typeof setTimeout>[] = [];

      const stop = () => {
        // SIGINT lets Claude Code close the turn; escalate only if it hangs.
        child.kill('SIGINT');
        timers.push(setTimeout(() => child.kill('SIGTERM'), grace));
        timers.push(setTimeout(() => child.kill('SIGKILL'), grace * 2));
      };
      if (signal.aborted) stop();
      else signal.addEventListener('abort', stop, { once: true });

      createInterface({ input: child.stdout }).on('line', (line) => {
        const parsed = parseStreamLine(line);
        if (parsed.type === 'events') for (const e of parsed.events) onEvent(e);
        else if (parsed.type === 'result') result = parsed.result;
      });
      child.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 8000) stderr += chunk.toString('utf8');
      });
      child.on('error', (e) => {
        spawnError = e.message;
      });
      child.on('close', (code) => {
        for (const t of timers) clearTimeout(t);
        signal.removeEventListener('abort', stop);
        const r = result as ResultLine | null;
        if (r) {
          resolve({ ...r, error: r.ok ? null : clip(r.summary || 'falha do agente', 500) });
          return;
        }
        const why =
          spawnError ??
          (stderr.trim() ? clip(stderr.trim(), 500) : `Claude Code saiu com código ${code}`);
        resolve({
          ok: false,
          summary: '',
          costUsd: null,
          numTurns: null,
          sessionId: null,
          deniedTools: [],
          error: why,
        });
      });
    });
  }
}
