import { resolve } from 'node:path';
import type { Floor } from './types.ts';
import { GOOGLE_URLS, type YouTubeConfig } from './youtube/account.ts';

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
  /** ElevenLabs voice per call profile (ADR-0020), e.g. `ELEVENLABS_VOICE_RECEPTIONIST`. */
  elevenLabsVoices: Readonly<Record<string, string>>;
  /** ElevenLabs TTS model of the calls (`ELEVENLABS_TTS_MODEL`). */
  elevenLabsTtsModel: string;
  /** Voyage AI embeddings for the projects' knowledge (ADR-0022). Null: text search only. */
  voyageKey: string | null;
  voyageApiUrl: string;
  voyageModel: string;
  /**
   * Rehearsal of the content house (ADR-0025): folder with `video.mp4` and `thumbnail.jpg`.
   * Null in production.
   */
  contentDemoDir: string | null;
  /** The video studio (`apps/studio`), on a private network. Null: no video production. */
  contentStudioUrl: string | null;
  /** Silent drafts (`CONTENT_DRAFT=1`): real agents and render, no voice, never published. */
  contentDraft: boolean;
  /** ElevenLabs model of the narration (`CONTENT_TTS_MODEL`). */
  contentTtsModel: string;
  /** Google credential of the channel (ADR-0025, stage 4). Null: YouTube off. */
  youtube: YouTubeConfig | null;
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
    elevenLabsVoices: voicesFrom(env),
    elevenLabsTtsModel: nonEmpty(env.ELEVENLABS_TTS_MODEL) ?? 'eleven_v4_turbo',
    voyageKey: nonEmpty(env.VOYAGE_API_KEY),
    voyageApiUrl: (nonEmpty(env.RUNNER_VOYAGE_API_URL) ?? 'https://api.voyageai.com').replace(
      /\/+$/,
      '',
    ),
    voyageModel: nonEmpty(env.VOYAGE_MODEL) ?? 'voyage-4',
    contentDemoDir: nonEmpty(env.CONTENT_DEMO_DIR),
    contentStudioUrl: nonEmpty(env.CONTENT_STUDIO_URL)?.replace(/\/+$/, '') ?? null,
    contentDraft: env.CONTENT_DRAFT?.trim() === '1',
    // The default model of ElevenLabs' `with-timestamps` endpoint.
    contentTtsModel: nonEmpty(env.CONTENT_TTS_MODEL) ?? 'eleven_multilingual_v2',
    youtube: youtubeFrom(env),
  };
}

const LOCAL = ['localhost', '127.0.0.1', '[::1]'];

function youtubeFrom(env: Env): YouTubeConfig | null {
  const clientId = nonEmpty(env.YOUTUBE_CLIENT_ID);
  const clientSecret = nonEmpty(env.YOUTUBE_CLIENT_SECRET);
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret) {
    throw new ConfigError('YOUTUBE_CLIENT_ID e YOUTUBE_CLIENT_SECRET precisam vir juntos.');
  }
  const redirectUrl =
    nonEmpty(env.YOUTUBE_REDIRECT_URL) ?? 'http://localhost:8787/youtube/callback';
  const parsed = URL.canParse(redirectUrl) ? new URL(redirectUrl) : null;
  const safe =
    parsed?.protocol === 'https:' ||
    (parsed?.protocol === 'http:' && LOCAL.includes(parsed.hostname));
  if (!parsed || !safe || parsed.pathname !== '/youtube/callback' || parsed.search) {
    throw new ConfigError(
      'YOUTUBE_REDIRECT_URL deve ser https (ou localhost) e terminar em /youtube/callback.',
    );
  }
  // A stand-in for Google, for development and tests. Only ever on this machine.
  const fake = nonEmpty(env.RUNNER_YOUTUBE_FAKE_URL)?.replace(/\/+$/, '');
  if (fake && !(URL.canParse(fake) && LOCAL.includes(new URL(fake).hostname))) {
    throw new ConfigError('RUNNER_YOUTUBE_FAKE_URL só aceita um endereço local.');
  }
  return {
    clientId,
    clientSecret,
    redirectUrl,
    urls: fake
      ? {
          auth: `${fake}/auth`,
          token: `${fake}/token`,
          revoke: `${fake}/revoke`,
          api: fake,
          analytics: fake,
        }
      : GOOGLE_URLS,
  };
}

const VOICE_ID = /^[A-Za-z0-9]{10,40}$/;

/** `ELEVENLABS_VOICE_<PROFILE>` → voice id per call profile (profile id in lower case). */
function voicesFrom(env: Env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(env)) {
    const m = /^ELEVENLABS_VOICE_([A-Z0-9_]+)$/.exec(key);
    const value = nonEmpty(raw);
    if (!m || !value) continue;
    if (!VOICE_ID.test(value))
      throw new ConfigError(`${key} não parece um voice id do ElevenLabs.`);
    out[(m[1] as string).toLowerCase()] = value;
  }
  return out;
}
