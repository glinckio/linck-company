import { resolve } from 'node:path';
import type { Floor } from './types.ts';

/**
 * Runner settings, read once from the environment. Secrets live only here (server side):
 * the web app never sees the Claude or GitHub tokens (ADR-0014).
 */
export interface RunnerConfig {
  port: number;
  host: string;
  /** Bearer token the web app must send. At least 32 characters. */
  apiToken: string;
  /** Browser origins allowed to call the API (CORS). */
  allowedOrigins: string[];
  dataDir: string;
  /** Long-lived Claude Code token (`claude setup-token`) — the director's subscription. */
  claudeToken: string | null;
  claudeBin: string;
  /** GitHub token per floor: a floor never uses the other's credentials. */
  githubTokens: Readonly<Record<Floor, string | null>>;
  /**
   * Token that may create repositories (ADR-0017), floor 1 only: `GITHUB_CREATE_TOKEN_FLOOR_1`,
   * else the floor-1 token. Used by the runner in one call, never handed to an agent.
   */
  githubCreateToken: string | null;
  /** Where repositories are cloned from (tests point it at local bare repos). */
  gitBaseUrl: string;
  /** GitHub REST API, used to open the team's pull requests. */
  githubApiUrl: string;
  maxConcurrent: number;
  defaultTimeoutMinutes: number;
  maxTimeoutMinutes: number;
  /** How often plans check their steps' flows and pull requests (ADR-0016). */
  planPollSeconds: number;
  /** ElevenLabs key for meeting transcription (ADR-0019); only single-use tokens leave. */
  elevenLabsKey: string | null;
  elevenLabsApiUrl: string;
}

export class ConfigError extends Error {}

type Env = Readonly<Record<string, string | undefined>>;

function int(env: Env, key: string, fallback: number, min: number, max: number): number {
  const raw = env[key];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ConfigError(`${key} deve ser um inteiro entre ${min} e ${max}.`);
  }
  return n;
}

const nonEmpty = (v: string | undefined) => (v && v.trim() !== '' ? v.trim() : null);

export function loadConfig(env: Env = process.env): RunnerConfig {
  const apiToken = env.RUNNER_API_TOKEN?.trim() ?? '';
  if (apiToken.length < 32) {
    throw new ConfigError('RUNNER_API_TOKEN precisa ter pelo menos 32 caracteres.');
  }
  const maxTimeout = int(env, 'RUNNER_MAX_TIMEOUT_MINUTES', 120, 1, 24 * 60);
  return {
    port: int(env, 'RUNNER_PORT', 8787, 0, 65535),
    host: nonEmpty(env.RUNNER_HOST) ?? '0.0.0.0',
    apiToken,
    allowedOrigins: (env.RUNNER_ALLOWED_ORIGINS ?? 'http://localhost:5173')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    dataDir: resolve(nonEmpty(env.RUNNER_DATA_DIR) ?? './data'),
    claudeToken: nonEmpty(env.CLAUDE_CODE_OAUTH_TOKEN),
    claudeBin: nonEmpty(env.RUNNER_CLAUDE_BIN) ?? 'claude',
    githubTokens: {
      'floor.1': nonEmpty(env.GITHUB_TOKEN_FLOOR_1),
      'floor.2': nonEmpty(env.GITHUB_TOKEN_FLOOR_2),
    },
    githubCreateToken:
      nonEmpty(env.GITHUB_CREATE_TOKEN_FLOOR_1) ?? nonEmpty(env.GITHUB_TOKEN_FLOOR_1),
    gitBaseUrl: (nonEmpty(env.RUNNER_GIT_BASE_URL) ?? 'https://github.com').replace(/\/+$/, ''),
    githubApiUrl: (nonEmpty(env.RUNNER_GITHUB_API_URL) ?? 'https://api.github.com').replace(
      /\/+$/,
      '',
    ),
    maxConcurrent: int(env, 'RUNNER_MAX_CONCURRENT', 1, 1, 8),
    defaultTimeoutMinutes: Math.min(int(env, 'RUNNER_TIMEOUT_MINUTES', 45, 1, 24 * 60), maxTimeout),
    maxTimeoutMinutes: maxTimeout,
    planPollSeconds: int(env, 'RUNNER_PLAN_POLL_SECONDS', 60, 5, 3600),
    elevenLabsKey: nonEmpty(env.ELEVENLABS_API_KEY),
    elevenLabsApiUrl: (
      nonEmpty(env.RUNNER_ELEVENLABS_API_URL) ?? 'https://api.elevenlabs.io'
    ).replace(/\/+$/, ''),
  };
}
