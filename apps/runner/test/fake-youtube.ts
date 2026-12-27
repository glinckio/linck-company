import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { YouTubeConfig } from '../src/youtube/account.ts';

/**
 * A stand-in for Google and YouTube: consent, tokens, channel, uploads and numbers. Used by the
 * tests and, run by itself (`node test/fake-youtube.ts 8799`), to try the app without Google.
 * Like the real one, it makes a video PUBLIC when the visibility is missing.
 */
export interface FakeVideo {
  id: string;
  title: string;
  description: string;
  privacy: string;
  publishedAt: string;
  publishAt: string | null;
  bytes: number;
  processed: boolean;
  thumbnail: Buffer | null;
  views: number;
}

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | 'hang up';

export class FakeYouTube {
  readonly videos: FakeVideo[] = [];
  readonly calls: Array<{ key: string; auth: string; body: Buffer; query: URLSearchParams }> = [];
  /** Answers instead of the normal behavior; return null to go on. */
  intercept: (key: string, nth: number) => Reply | null = () => null;
  /** Bytes accepted before the connection drops, once. */
  dropAfter: number | null = null;
  /** The video is created but its answer never arrives, once. */
  loseAnswer = false;
  processed = true;
  scopes: string | null = null;
  channelTitle = 'NaN Sentido (simulado)';
  revoked = false;
  private readonly sessions = new Map<
    string,
    { meta: Record<string, Record<string, unknown>>; total: number; got: Buffer; id: string | null }
  >();
  private readonly server: Server;
  private n = 0;
  url = '';

  constructor() {
    this.server = createServer((req, res) => {
      void this.answer(req).then((r) => {
        if (r === 'hang up') return void req.socket.destroy();
        res.writeHead(r.status, { 'content-type': 'application/json', ...r.headers });
        res.end(r.body === undefined ? '' : JSON.stringify(r.body));
      });
    });
  }

  async listen(port = 0): Promise<this> {
    await new Promise<void>((r) => this.server.listen(port, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  close(): void {
    this.server.closeAllConnections();
    this.server.close();
  }

  config(redirectUrl = 'http://localhost:8787/youtube/callback'): YouTubeConfig {
    return {
      clientId: 'client-id',
      clientSecret: 'client-secret',
      redirectUrl,
      urls: {
        auth: `${this.url}/auth`,
        token: `${this.url}/token`,
        revoke: `${this.url}/revoke`,
        api: this.url,
        analytics: this.url,
      },
    };
  }

  count(key: string): number {
    return this.calls.filter((c) => c.key === key).length;
  }

  forgetSessions(): void {
    this.sessions.clear();
  }

  add(title: string, views: number, privacy = 'public'): FakeVideo {
    const video: FakeVideo = {
      ...{ id: `yt_${++this.n}`, title, description: '', privacy, views, bytes: 1 },
      ...{ publishedAt: new Date().toISOString(), processed: true, thumbnail: null },
      publishAt: null,
    };
    this.videos.unshift(video);
    return video;
  }

  private async answer(req: IncomingMessage): Promise<Reply> {
    const url = new URL(req.url ?? '/', 'http://fake');
    const chunks: Buffer[] = [];
    try {
      for await (const c of req) chunks.push(c as Buffer);
    } catch {
      return 'hang up';
    }
    const body = Buffer.concat(chunks);
    const key = `${req.method} ${url.pathname}`;
    const auth = req.headers.authorization ?? '';
    this.calls.push({ key, auth, body, query: url.searchParams });
    const forced = this.intercept(key, this.count(key));
    if (forced) return forced;

    if (key === 'GET /auth') {
      const back = new URL(url.searchParams.get('redirect_uri') ?? '');
      back.searchParams.set('state', url.searchParams.get('state') ?? '');
      back.searchParams.set('code', 'one-time-code');
      return { status: 302, headers: { location: back.toString() } };
    }
    if (key === 'POST /token') {
      const form = new URLSearchParams(body.toString());
      const scope =
        this.scopes ??
        ['youtube.upload', 'youtube.readonly', 'yt-analytics.readonly']
          .map((s) => `https://www.googleapis.com/auth/${s}`)
          .join(' ');
      const base = { access_token: `access-${this.count(key)}`, expires_in: 3600, scope };
      if (form.get('grant_type') === 'refresh_token') return { status: 200, body: base };
      return { status: 200, body: { ...base, refresh_token: 'the-refresh-token' } };
    }
    if (key === 'POST /revoke') {
      this.revoked = body.toString() === 'token=the-refresh-token';
      return { status: 200, body: {} };
    }
    if (!auth.startsWith('Bearer access-')) return { status: 401, body: {} };
    if (key === 'GET /youtube/v3/channels') {
      return {
        status: 200,
        body: {
          items: [
            {
              id: 'UC_fake',
              snippet: { title: this.channelTitle, customUrl: '@nansentido' },
              statistics: { subscriberCount: '9', viewCount: '1234', videoCount: '9' },
              contentDetails: { relatedPlaylists: { uploads: 'UU_fake' } },
            },
          ],
        },
      };
    }
    if (key === 'GET /youtube/v3/playlistItems') {
      const list = this.videos.map((v) => ({ contentDetails: { videoId: v.id } }));
      return { status: 200, body: { items: list } };
    }
    if (key === 'GET /youtube/v3/search') {
      const list = [{ id: { videoId: 'other_1' } }, { id: { videoId: 'other_2' } }];
      return { status: 200, body: { items: list } };
    }
    if (key === 'GET /youtube/v3/videos') {
      const ids = (url.searchParams.get('id') ?? '').split(',');
      const others = ids
        .filter((id) => id.startsWith('other_'))
        .map((id, i) => ({
          id,
          snippet: { title: `Closures\nem 1 minuto ${id}`, channelTitle: 'Outro canal' },
          statistics: { viewCount: String(90_000 - i) },
        }));
      const own = this.videos.filter((v) => ids.includes(v.id)).map((v) => this.resource(v));
      return { status: 200, body: { items: [...own, ...others] } };
    }
    if (key === 'GET /v2/reports') {
      return { status: 200, body: { rows: this.videos.map((v) => [v.id, v.views, 61.4, 2]) } };
    }
    if (key === 'POST /upload/youtube/v3/videos') {
      const id = `s${++this.n}`;
      this.sessions.set(id, {
        meta: JSON.parse(body.toString()),
        total: Number(req.headers['x-upload-content-length']),
        ...{ got: Buffer.alloc(0), id: null },
      });
      return { status: 200, headers: { location: `${this.url}/session?id=${id}` } };
    }
    if (key === 'PUT /session') return this.receive(req, url, body);
    if (key === 'POST /upload/youtube/v3/thumbnails/set') {
      const video = this.videos.find((v) => v.id === url.searchParams.get('videoId'));
      if (!video) return { status: 404, body: {} };
      video.thumbnail = body;
      return { status: 200, body: { items: [] } };
    }
    return { status: 404, body: { error: { message: `unknown ${key}` } } };
  }

  private receive(req: IncomingMessage, url: URL, body: Buffer): Reply {
    const s = this.sessions.get(url.searchParams.get('id') ?? '');
    if (!s) return { status: 404, body: {} };
    const range = String(req.headers['content-range'] ?? '');
    const at = Number(/^bytes (\d+)-/.exec(range)?.[1] ?? 0);
    if (!range.startsWith('bytes */')) {
      if (this.dropAfter !== null) {
        s.got = Buffer.concat([s.got.subarray(0, at), body]).subarray(0, this.dropAfter);
        this.dropAfter = null;
        return 'hang up';
      }
      s.got = Buffer.concat([s.got.subarray(0, at), body]);
    }
    if (s.got.length < s.total) {
      const headers = s.got.length ? { range: `bytes=0-${s.got.length - 1}` } : undefined;
      return { status: 308, ...(headers ? { headers } : {}) };
    }
    if (!s.id) {
      const video = this.add(String(s.meta.snippet?.title), 0);
      video.description = String(s.meta.snippet?.description);
      video.privacy = String(s.meta.status?.privacyStatus ?? 'public');
      const { publishAt } = s.meta.status ?? {};
      video.publishAt = publishAt ? String(publishAt) : null;
      video.bytes = s.got.length;
      video.processed = this.processed;
      s.id = video.id;
      if (this.loseAnswer) {
        this.loseAnswer = false;
        return 'hang up';
      }
    }
    const video = this.videos.find((v) => v.id === s.id) as FakeVideo;
    return { status: 200, body: this.resource(video) };
  }

  private resource(v: FakeVideo) {
    return {
      id: v.id,
      snippet: {
        ...{ title: v.title, description: v.description, publishedAt: v.publishedAt },
        thumbnails: { medium: { url: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg` } },
      },
      status: {
        privacyStatus: v.privacy,
        ...(v.publishAt && { publishAt: v.publishAt }),
        uploadStatus: v.processed ? 'processed' : 'uploaded',
      },
      statistics: { viewCount: String(v.views), likeCount: '3', commentCount: '1' },
      contentDetails: { duration: 'PT57S' },
      processingDetails: { processingStatus: v.processed ? 'succeeded' : 'processing' },
    };
  }
}

if (process.argv[1]?.endsWith('fake-youtube.ts') && process.argv[2]) {
  const fake = await new FakeYouTube().listen(Number(process.argv[2]));
  fake.add('baNaNa em JavaScript', 812);
  fake.add('Por que typeof null é object', 2310);
  console.log(`YouTube simulado em ${fake.url}`);
}
