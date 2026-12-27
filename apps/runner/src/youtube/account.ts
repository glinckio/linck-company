import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * The channel's Google account (ADR-0025, stage 4). The director consents in Google's own page;
 * the runner keeps the refresh token encrypted on disk and the access token only in memory.
 * Agents and the browser never see either.
 */

export interface YouTubeUrls {
  auth: string;
  token: string;
  revoke: string;
  /** Data API and uploads. */
  api: string;
  analytics: string;
}

export interface YouTubeConfig {
  clientId: string;
  clientSecret: string;
  /** Must be registered, letter by letter, in the Google Cloud credential. */
  redirectUrl: string;
  urls: YouTubeUrls;
}

export const GOOGLE_URLS: YouTubeUrls = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke',
  api: 'https://www.googleapis.com',
  analytics: 'https://youtubeanalytics.googleapis.com',
};

const SCOPE = 'https://www.googleapis.com/auth/';
/** The least that uploads and reads. None of these can delete or make a video public. */
const NEEDED = [`${SCOPE}youtube.upload`, `${SCOPE}youtube.readonly`];
const ANALYTICS = `${SCOPE}yt-analytics.readonly`;
const CONSENT_MS = 10 * 60_000;

export interface Channel {
  id: string;
  title: string;
  handle: string | null;
}

/** What the app may know about the connection. */
export interface AccountView {
  /** The runner has the Google credential. */
  configured: boolean;
  connected: boolean;
  channel: Channel | null;
  /** Watch time and retention may be read. */
  analytics: boolean;
  connectedAt: string | null;
  error: string | null;
  redirectUrl: string | null;
}

interface Saved {
  channel: Channel;
  scopes: string[];
  connectedAt: string;
  /** Refresh token, encrypted. */
  secret: string;
  error: string | null;
}

export class YouTubeError extends Error {
  readonly status: number;
  readonly reason: string;
  /** Worth trying again: network, 5xx, rate limit. */
  readonly transient: boolean;
  constructor(
    message: string,
    opts: { status?: number; reason?: string; transient?: boolean } = {},
  ) {
    super(message);
    this.status = opts.status ?? 502;
    this.reason = opts.reason ?? '';
    this.transient = opts.transient ?? false;
  }
}

export class YouTubeAccount {
  private readonly dir: string;
  private readonly now: () => number;
  readonly config: YouTubeConfig | null;
  private saved: Saved | null = null;
  private pending: { state: string; until: number } | null = null;
  private access: { token: string; until: number } | null = null;
  private refreshing: Promise<string> | null = null;
  private lastError: string | null = null;

  constructor(dataDir: string, config: YouTubeConfig | null, now: () => number = Date.now) {
    this.dir = join(dataDir, 'youtube');
    this.config = config;
    this.now = now;
  }

  async load(): Promise<void> {
    try {
      this.saved = JSON.parse(await readFile(this.file, 'utf8')) as Saved;
    } catch {
      this.saved = null;
    }
  }

  get connected(): boolean {
    return this.config !== null && this.saved !== null && this.saved.error === null;
  }

  get channel(): Channel | null {
    return this.saved?.channel ?? null;
  }

  get analytics(): boolean {
    return this.saved?.scopes.includes(ANALYTICS) ?? false;
  }

  view(): AccountView {
    return {
      configured: this.config !== null,
      connected: this.connected,
      channel: this.channel,
      analytics: this.analytics,
      connectedAt: this.saved?.connectedAt ?? null,
      error: this.saved?.error ?? this.lastError,
      redirectUrl: this.config?.redirectUrl ?? null,
    };
  }

  /** Address of Google's consent page. Valid once, for ten minutes. */
  consentUrl(): string {
    const config = this.need();
    this.pending = { state: randomBytes(32).toString('base64url'), until: this.now() + CONSENT_MS };
    this.lastError = null;
    const url = new URL(config.urls.auth);
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUrl,
      response_type: 'code',
      scope: [...NEEDED, ANALYTICS].join(' '),
      access_type: 'offline',
      // Always asks again: it is what guarantees a refresh token and the choice of channel.
      prompt: 'consent select_account',
      state: this.pending.state,
    }).toString();
    return url.toString();
  }

  /** Google sent the director back. Only a consent started by the app is accepted. */
  async finish(query: URLSearchParams): Promise<Channel> {
    const config = this.need();
    const { pending } = this;
    if (!pending || pending.until < this.now() || !same(query.get('state') ?? '', pending.state)) {
      throw new YouTubeError('este pedido de conexão não vale mais; comece de novo pelo app', {
        status: 400,
      });
    }
    this.pending = null;
    try {
      const code = query.get('code');
      if (!code) throw new YouTubeError('a conexão foi cancelada no Google', { status: 400 });
      const reply = await this.askToken(config, {
        grant_type: 'authorization_code',
        code,
        redirect_uri: config.redirectUrl,
      });
      const refresh = reply.refresh_token;
      const access = reply.access_token;
      if (typeof refresh !== 'string' || typeof access !== 'string') {
        throw new YouTubeError('o Google não devolveu uma chave permanente; tente de novo');
      }
      const scopes = String(reply.scope ?? '').split(' ');
      if (!NEEDED.every((s) => scopes.includes(s))) {
        throw new YouTubeError(
          'faltou marcar as permissões de ver e enviar vídeos; tente de novo',
          {
            status: 400,
          },
        );
      }
      const channel = await this.readChannel(config, access);
      this.access = { token: access, until: this.expiry(reply.expires_in) };
      await this.save({
        channel,
        scopes,
        connectedAt: new Date(this.now()).toISOString(),
        secret: seal(refresh, config.clientSecret),
        error: null,
      });
      return channel;
    } catch (e) {
      this.lastError = e instanceof YouTubeError ? e.message : 'não consegui falar com o Google';
      throw e;
    }
  }

  /** Forgets the account here and tells Google to cancel the permission. */
  async disconnect(): Promise<boolean> {
    const { config, saved } = this;
    this.saved = null;
    this.access = null;
    this.lastError = null;
    await rm(this.file, { force: true });
    if (!config || !saved) return true;
    try {
      const res = await fetch(config.urls.revoke, {
        method: 'POST',
        body: new URLSearchParams({ token: open(saved.secret, config.clientSecret) }),
        signal: AbortSignal.timeout(10_000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  /** A valid access token, renewed when needed. `fresh` ignores the one in memory. */
  async token(fresh = false): Promise<string> {
    if (!fresh && this.access && this.access.until > this.now()) return this.access.token;
    this.refreshing ??= this.refresh().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async refresh(): Promise<string> {
    const config = this.need();
    const { saved } = this;
    if (!saved || saved.error)
      throw new YouTubeError('conecte o YouTube primeiro', { status: 409 });
    let refresh: string;
    try {
      refresh = open(saved.secret, config.clientSecret);
    } catch {
      return this.lost(saved, 'a credencial do Google mudou; conecte o YouTube de novo');
    }
    try {
      const reply = await this.askToken(config, {
        grant_type: 'refresh_token',
        refresh_token: refresh,
      });
      if (typeof reply.access_token !== 'string')
        throw new YouTubeError('resposta do Google sem chave');
      this.access = { token: reply.access_token, until: this.expiry(reply.expires_in) };
      return reply.access_token;
    } catch (e) {
      if (e instanceof YouTubeError && e.reason === 'invalid_grant') {
        return this.lost(saved, 'a permissão expirou ou foi retirada; conecte o YouTube de novo');
      }
      throw e;
    }
  }

  private async lost(saved: Saved, message: string): Promise<never> {
    this.access = null;
    // The director may have reconnected or disconnected meanwhile.
    if (this.saved === saved) await this.save({ ...saved, error: message });
    throw new YouTubeError(message, { status: 409 });
  }

  private async askToken(config: YouTubeConfig, fields: Record<string, string>) {
    let res: Response;
    try {
      res = await fetch(config.urls.token, {
        method: 'POST',
        body: new URLSearchParams({
          ...fields,
          client_id: config.clientId,
          client_secret: config.clientSecret,
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new YouTubeError('não consegui falar com o Google', { transient: true });
    }
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) return body;
    const reason = typeof body.error === 'string' ? body.error.slice(0, 60) : `HTTP ${res.status}`;
    throw new YouTubeError(`o Google recusou a conexão (${reason})`, {
      reason,
      transient: res.status >= 500,
    });
  }

  private async readChannel(config: YouTubeConfig, access: string): Promise<Channel> {
    const res = await fetch(`${config.urls.api}/youtube/v3/channels?part=snippet&mine=true`, {
      headers: { authorization: `Bearer ${access}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as {
        error?: { message?: string; errors?: Array<{ reason?: string }> };
      };
      const reason = body.error?.errors?.[0]?.reason ?? '';
      const said = body.error?.message?.replace(/<[^>]*>/g, '').slice(0, 300);
      throw new YouTubeError(
        reason === 'accessNotConfigured'
          ? `ative a YouTube Data API v3 no projeto ${config.clientId.split('-')[0]} do Google Cloud e espere alguns minutos`
          : `o YouTube recusou a leitura do canal (${reason || res.status})${said ? `: ${said}` : ''}`,
        { reason, transient: res.status >= 500 },
      );
    }
    const body = (await res.json()) as {
      items?: Array<{ id: string; snippet?: { title?: string; customUrl?: string } }>;
    };
    const item = body.items?.[0];
    if (!item)
      throw new YouTubeError('esta conta do Google não tem canal no YouTube', { status: 400 });
    return {
      id: item.id,
      title: item.snippet?.title ?? item.id,
      handle: item.snippet?.customUrl ?? null,
    };
  }

  private need(): YouTubeConfig {
    if (this.config) return this.config;
    throw new YouTubeError('falta a credencial do Google no runner (YOUTUBE_CLIENT_ID)', {
      status: 409,
    });
  }

  /** One minute early, so a call never leaves with a dying token. */
  private expiry(seconds: unknown): number {
    return this.now() + (typeof seconds === 'number' ? seconds - 60 : 0) * 1000;
  }

  private get file(): string {
    return join(this.dir, 'account.json');
  }

  private async save(next: Saved): Promise<void> {
    this.saved = next;
    await mkdir(this.dir, { recursive: true });
    await writeFile(`${this.file}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 });
    await rename(`${this.file}.tmp`, this.file);
  }
}

function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * AES-256-GCM with a key derived from the client secret: that secret lives in the runner's
 * environment and the file on the data volume, so a copy of one alone opens nothing.
 */
const keyOf = (secret: string) =>
  Buffer.from(hkdfSync('sha256', secret, 'linck-youtube-v1', 'refresh-token', 32));

export function seal(text: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyOf(secret), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
    .join('.');
}

export function open(sealed: string, secret: string): string {
  const [version, iv = '', tag = '', data = ''] = sealed.split('.');
  if (version !== 'v1') throw new Error('unknown format');
  const from = (s: string) => Buffer.from(s, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', keyOf(secret), from(iv), { authTagLength: 16 });
  cipher.setAuthTag(from(tag));
  return Buffer.concat([cipher.update(from(data)), cipher.final()]).toString('utf8');
}
