import type { FoundVideo, RemoteVideo, YouTubeClient } from './client.ts';
import { lessonsFrom } from './lessons.ts';

const FRESH_MS = 30 * 60_000;
const DAY = 86_400_000;
/** Three of the 100 daily searches per video produced. */
const SEARCHES = ['programação', 'javascript', 'inteligência artificial programação'];

export interface ChannelVideo extends RemoteVideo {
  watchedPercent: number | null;
  subscribers: number | null;
}

export interface ChannelReport {
  subscribers: number;
  views: number;
  videoCount: number;
  videos: ChannelVideo[];
  /** What the numbers show, in sentences. */
  lessons: string[];
  /** Why watch time is missing, if it is. */
  analyticsError: string | null;
  checkedAt: string;
}

/** The channel's numbers, read at most every half hour unless asked. */
export class YouTubeInsights {
  private readonly client: YouTubeClient;
  private readonly now: () => number;
  private report: { channelId: string; at: number; value: ChannelReport } | null = null;

  constructor(client: YouTubeClient, now: () => number = Date.now) {
    this.client = client;
    this.now = now;
  }

  async channel(force = false): Promise<ChannelReport> {
    const channelId = this.client.account.channel?.id ?? '';
    const known = this.report;
    if (!force && known?.channelId === channelId && this.now() - known.at < FRESH_MS) {
      return known.value;
    }
    const stats = await this.client.channelStats();
    const list = await this.client.uploads(stats.uploads);
    let watched = new Map<string, { watchedPercent: number; subscribers: number }>();
    let analyticsError: string | null = null;
    if (!this.client.account.analytics) analyticsError = 'permissão de estatísticas não concedida';
    else {
      try {
        const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
        watched = await this.client.retention(day(this.now() - 365 * DAY), day(this.now()));
      } catch (e) {
        analyticsError = e instanceof Error ? e.message : String(e);
      }
    }
    const videos = list.map((v) => ({
      ...v,
      watchedPercent: watched.get(v.id)?.watchedPercent ?? null,
      subscribers: watched.get(v.id)?.subscribers ?? null,
    }));
    const value: ChannelReport = {
      subscribers: stats.subscribers,
      views: stats.views,
      videoCount: stats.videos,
      videos,
      lessons: lessonsFrom(videos, this.now()),
      analyticsError,
      checkedAt: new Date(this.now()).toISOString(),
    };
    this.report = { channelId, at: this.now(), value };
    return value;
  }

  /** When this channel's videos went or will go public, the ones posted by hand too. */
  async releases(): Promise<number[]> {
    const { videos } = await this.channel(true);
    return videos
      .map((v) => Date.parse((v.privacy === 'public' ? v.publishedAt : v.publishAt) ?? ''))
      .filter(Number.isFinite);
  }

  /** What other channels' short videos drew views in the last month. */
  async trends(): Promise<FoundVideo[]> {
    const after = new Date(this.now() - 30 * DAY).toISOString();
    const lists = await Promise.all(SEARCHES.map((q) => this.client.popular(q, after)));
    const unique = new Map(lists.flat().map((v) => [v.id, v]));
    return [...unique.values()].sort((a, b) => b.views - a.views).slice(0, 25);
  }
}
