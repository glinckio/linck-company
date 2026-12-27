import { type YouTubeAccount, YouTubeError } from './account.ts';

/** Where an interrupted upload stands. */
export type UploadState =
  | { done: true; videoId: string; privacy: string | null }
  | { done: false; offset: number }
  /** YouTube no longer knows this upload: it may or may not have finished. */
  | { done: false; gone: true };

/** What the director may choose. Always said to YouTube, which publishes when it is missing. */
export const VISIBILITIES = ['private', 'public'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export interface RemoteVideo {
  id: string;
  title: string;
  /** YouTube's public address of the thumbnail. */
  thumbnail: string | null;
  publishedAt: string | null;
  privacy: string;
  publishAt: string | null;
  uploadStatus: string;
  processing: string;
  seconds: number;
  views: number;
  likes: number;
  comments: number;
}

export interface FoundVideo {
  id: string;
  title: string;
  channel: string;
  publishedAt: string;
  views: number;
}

const VIDEO_TIMEOUT = 30 * 60_000;
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clean = (v: unknown, max = 120) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** Only the YouTube calls the content house needs. There is no delete and no edit. */
export class YouTubeClient {
  readonly account: YouTubeAccount;
  constructor(account: YouTubeAccount) {
    this.account = account;
  }

  // --- Reading --------------------------------------------------------------------------

  async channelStats() {
    const body = await this.get('/youtube/v3/channels', {
      part: 'snippet,statistics,contentDetails',
      mine: 'true',
    });
    const item = first(body);
    if (!item) throw new YouTubeError('o canal não respondeu');
    const stats = part(item, 'statistics');
    const lists = part(part(item, 'contentDetails'), 'relatedPlaylists');
    return {
      subscribers: num(stats.subscriberCount),
      views: num(stats.viewCount),
      videos: num(stats.videoCount),
      uploads: String(lists.uploads ?? ''),
    };
  }

  /** The channel's latest uploads, private ones included. */
  async uploads(playlistId: string, max = 50): Promise<RemoteVideo[]> {
    const body = await this.get('/youtube/v3/playlistItems', {
      part: 'contentDetails',
      playlistId,
      maxResults: String(Math.min(50, max)),
    });
    return this.videos(items(body).map((i) => String(part(i, 'contentDetails').videoId ?? '')));
  }

  async videos(ids: readonly string[]): Promise<RemoteVideo[]> {
    const wanted = ids.filter(Boolean).slice(0, 50);
    if (wanted.length === 0) return [];
    const body = await this.get('/youtube/v3/videos', {
      part: 'snippet,status,statistics,contentDetails,processingDetails',
      id: wanted.join(','),
    });
    return items(body).map((v) => {
      const [snippet, status, stats] = [
        part(v, 'snippet'),
        part(v, 'status'),
        part(v, 'statistics'),
      ];
      return {
        id: String(v.id),
        title: clean(snippet.title),
        thumbnail: thumbnailOf(part(v, 'snippet')),
        publishedAt: typeof snippet.publishedAt === 'string' ? snippet.publishedAt : null,
        privacy: String(status.privacyStatus ?? ''),
        publishAt: typeof status.publishAt === 'string' ? status.publishAt : null,
        uploadStatus: String(status.uploadStatus ?? ''),
        processing: String(part(v, 'processingDetails').processingStatus ?? ''),
        seconds: isoSeconds(String(part(v, 'contentDetails').duration ?? '')),
        views: num(stats.viewCount),
        likes: num(stats.likeCount),
        comments: num(stats.commentCount),
      };
    });
  }

  /** Popular short videos of other channels. Each call spends one of the 100 daily searches. */
  async popular(query: string, publishedAfter: string): Promise<FoundVideo[]> {
    const body = await this.get('/youtube/v3/search', {
      part: 'id',
      q: query,
      type: 'video',
      videoDuration: 'short',
      order: 'viewCount',
      regionCode: 'BR',
      relevanceLanguage: 'pt',
      publishedAfter,
      maxResults: '15',
    });
    const ids = items(body).map((i) => String(part(i, 'id').videoId ?? ''));
    if (ids.filter(Boolean).length === 0) return [];
    const full = await this.get('/youtube/v3/videos', {
      part: 'snippet,statistics',
      id: ids.join(','),
    });
    return items(full).map((v) => ({
      id: String(v.id),
      title: clean(part(v, 'snippet').title),
      channel: clean(part(v, 'snippet').channelTitle, 60),
      publishedAt: String(part(v, 'snippet').publishedAt ?? ''),
      views: num(part(v, 'statistics').viewCount),
    }));
  }

  /** How much of each video people watch, and the subscribers it brought. */
  async retention(startDate: string, endDate: string) {
    const config = this.account.config;
    const body = await this.call(
      `${config?.urls.analytics}/v2/reports?${new URLSearchParams({
        ids: 'channel==MINE',
        startDate,
        endDate,
        dimensions: 'video',
        metrics: 'views,averageViewPercentage,subscribersGained',
        sort: '-views',
        maxResults: '50',
      })}`,
    );
    const rows = Array.isArray(body.rows) ? (body.rows as unknown[][]) : [];
    return new Map(
      rows.map((r) => [String(r[0]), { watchedPercent: num(r[2]), subscribers: num(r[3]) }]),
    );
  }

  // --- Sending --------------------------------------------------------------------------

  /**
   * Opens an upload. Nothing exists on the channel until the bytes arrive. YouTube publishes
   * when the visibility is missing or misspelled, so anything unexpected stops here.
   */
  async openUpload(video: {
    title: string;
    description: string;
    bytes: number;
    visibility: Visibility;
    /** Goes public by itself then. YouTube only takes it on a private video. */
    releaseAt: string | null;
  }): Promise<string> {
    if (!VISIBILITIES.includes(video.visibility)) throw new YouTubeError('falta a visibilidade');
    if (video.releaseAt && video.visibility !== 'private') {
      throw new YouTubeError('só um vídeo privado pode ter hora marcada');
    }
    const base = this.base();
    const res = await this.send(
      `${base}/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json; charset=UTF-8',
          'x-upload-content-length': String(video.bytes),
          'x-upload-content-type': 'video/mp4',
        },
        body: JSON.stringify({
          snippet: {
            title: video.title,
            description: video.description,
            // Science & Technology.
            categoryId: '28',
            defaultLanguage: 'pt-BR',
            defaultAudioLanguage: 'pt-BR',
          },
          status: {
            privacyStatus: video.visibility,
            selfDeclaredMadeForKids: false,
            ...(video.releaseAt && { publishAt: video.releaseAt }),
          },
        }),
      },
      30_000,
    );
    if (!res.ok) throw await problem(res);
    const session = res.headers.get('location') ?? '';
    // The token goes with the file: never to an address outside Google.
    if (!trusted(session, base)) throw new YouTubeError('o YouTube devolveu um endereço estranho');
    return session;
  }

  async sendBytes(session: string, bytes: Buffer, offset: number) {
    const total = bytes.length;
    const res = await this.send(
      session,
      {
        method: 'PUT',
        headers: {
          'content-type': 'video/mp4',
          ...(offset > 0 ? { 'content-range': `bytes ${offset}-${total - 1}/${total}` } : {}),
        },
        body: new Uint8Array(bytes.subarray(offset)),
      },
      VIDEO_TIMEOUT,
    );
    return this.uploadState(res);
  }

  /** Asks how much arrived. A finished upload answers again with its video. */
  async askUpload(session: string, total: number): Promise<UploadState> {
    const res = await this.send(
      session,
      { method: 'PUT', headers: { 'content-range': `bytes */${total}` } },
      30_000,
    );
    return this.uploadState(res);
  }

  private async uploadState(res: Response): Promise<UploadState> {
    if (res.status === 308) {
      const range = /^bytes=0-(\d+)$/.exec(res.headers.get('range') ?? '');
      return { done: false, offset: range ? Number(range[1]) + 1 : 0 };
    }
    if (res.status === 404 || res.status === 410) return { done: false, gone: true };
    if (!res.ok) throw await problem(res);
    const body = (await res.json()) as Record<string, unknown>;
    if (typeof body.id !== 'string')
      throw new YouTubeError('o YouTube não informou o vídeo criado');
    const privacy = part(body, 'status').privacyStatus;
    return { done: true, videoId: body.id, privacy: typeof privacy === 'string' ? privacy : null };
  }

  async setThumbnail(videoId: string, jpeg: Buffer): Promise<void> {
    const res = await this.send(
      `${this.base()}/upload/youtube/v3/thumbnails/set?uploadType=media&videoId=${encodeURIComponent(videoId)}`,
      { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: new Uint8Array(jpeg) },
      60_000,
    );
    if (!res.ok) throw await problem(res);
  }

  // --------------------------------------------------------------------------------------

  private base(): string {
    const { config } = this.account;
    if (!config) throw new YouTubeError('falta a credencial do Google no runner', { status: 409 });
    return config.urls.api;
  }

  private get(path: string, query: Record<string, string>) {
    return this.call(`${this.base()}${path}?${new URLSearchParams(query)}`);
  }

  private async call(url: string): Promise<Record<string, unknown>> {
    const res = await this.send(url, {}, 20_000);
    if (!res.ok) throw await problem(res);
    return (await res.json()) as Record<string, unknown>;
  }

  private async send(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const token = await this.account.token(attempt > 0);
      let res: Response;
      try {
        res = await fetch(url, {
          ...init,
          headers: { ...init.headers, authorization: `Bearer ${token}` },
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        throw new YouTubeError('não consegui falar com o YouTube', { transient: true });
      }
      // The access token may have been cancelled before its time.
      if (res.status !== 401 || attempt > 0) return res;
    }
  }
}

type Item = Record<string, unknown>;
const items = (body: Item): Item[] => (Array.isArray(body.items) ? (body.items as Item[]) : []);
const first = (body: Item) => items(body)[0];
const part = (v: Item | undefined, key: string): Item => {
  const p = v?.[key];
  return typeof p === 'object' && p !== null ? (p as Item) : {};
};

/** The widest picture without black bars, and only from YouTube's own image server. */
function thumbnailOf(snippet: Item): string | null {
  const all = part(snippet, 'thumbnails');
  for (const size of ['maxres', 'medium', 'high', 'default']) {
    const { url } = part(all, size);
    if (typeof url === 'string' && /^https:\/\/i\d?\.ytimg\.com\/[\w./-]+$/.test(url)) return url;
  }
  return null;
}

function trusted(raw: string, base: string): boolean {
  try {
    const url = new URL(raw);
    if (url.origin === new URL(base).origin) return true;
    return url.protocol === 'https:' && url.hostname.endsWith('.googleapis.com');
  } catch {
    return false;
  }
}

/** `PT1M2S` → 62. */
export function isoSeconds(raw: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(raw);
  if (!m) return 0;
  const [d, h, min, s] = m.slice(1).map((v) => Number(v ?? 0)) as [number, number, number, number];
  return ((d * 24 + h) * 60 + min) * 60 + s;
}

const REASONS: Readonly<Record<string, string>> = {
  quotaExceeded: 'a cota diária da API do YouTube acabou; ela renova de madrugada',
  rateLimitExceeded: 'o YouTube pediu para ir mais devagar',
  uploadLimitExceeded: 'o canal atingiu o limite de envios do YouTube por hoje',
  accessNotConfigured: 'ative a API do YouTube no projeto do Google Cloud',
  SERVICE_DISABLED: 'ative a API do YouTube no projeto do Google Cloud',
  youtubeSignupRequired: 'esta conta do Google não tem canal no YouTube',
  invalidTitle: 'o YouTube recusou o título',
  invalidDescription: 'o YouTube recusou a descrição',
};

async function problem(res: Response): Promise<YouTubeError> {
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; errors?: Array<{ reason?: string }>; status?: string };
  };
  const reason = body.error?.errors?.[0]?.reason ?? body.error?.status ?? '';
  const detail = clean((body.error?.message ?? '').replace(/<[^>]*>/g, ''), 200);
  return new YouTubeError(
    REASONS[reason] ?? `o YouTube respondeu ${res.status}${detail ? `: ${detail}` : ''}`,
    {
      status: 502,
      reason,
      transient: res.status >= 500 || res.status === 429 || reason === 'rateLimitExceeded',
    },
  );
}
