import { setTimeout as sleep } from 'node:timers/promises';
import { YouTubeError } from './account.ts';
import type { Visibility, YouTubeClient } from './client.ts';

/** What is known about sending one version. Saved before each step, so nothing is sent twice. */
export interface UploadRecord {
  /** The approved fingerprint these bytes belong to. */
  hash: string;
  /** What the director asked for. `privacy` is what YouTube says it is. */
  visibility: Visibility;
  /** The hour the director chose for it to go public. `publishAt` is what YouTube says. */
  releaseAt: string | null;
  channelId: string;
  channelTitle: string;
  startedAt: string;
  /** YouTube's address for this one upload; asking it again never creates another video. */
  session: string | null;
  /** The answer was lost and YouTube forgot the upload: look on the channel before resending. */
  uncertain: boolean;
  videoId: string | null;
  uploadedAt: string | null;
  privacy: string | null;
  publishAt: string | null;
  processing: string | null;
  thumbnail: 'PENDING' | 'DONE' | 'FAILED';
  thumbnailError: string | null;
  publishedAt: string | null;
  checkedAt: string | null;
  error: string | null;
}

export interface UploadFiles {
  title: string;
  description: string;
  video: Buffer;
}

const WAITS = [2, 5, 15, 30, 60].map((s) => s * 1000);
/** Clocks differ a little between here and YouTube. */
const CLOCK_MS = 5 * 60_000;

/** Sends one approved version with the visibility the director chose, exactly once. */
export class YouTubePublisher {
  private readonly client: YouTubeClient;
  private readonly waits: readonly number[];
  private readonly now: () => number;
  constructor(
    client: YouTubeClient,
    waits: readonly number[] = WAITS,
    now: () => number = Date.now,
  ) {
    this.client = client;
    this.waits = waits;
    this.now = now;
  }

  async send(files: UploadFiles, record: UploadRecord, save: () => Promise<void>): Promise<void> {
    if (record.videoId) return;
    if (this.client.account.channel?.id !== record.channelId) {
      throw new YouTubeError(`este envio começou no canal ${record.channelTitle}; reconecte-o`);
    }
    const total = files.video.length;
    const done = async (id: string, privacy: string | null) => {
      record.videoId = id;
      record.privacy = privacy ?? record.privacy;
      record.uncertain = false;
      record.session = null;
      await save();
    };
    if (record.uncertain) {
      const found = await this.find(files.title, record.startedAt);
      if (found) return done(found.id, found.privacy);
      record.uncertain = false;
    }
    // A session left by a crash or a lost connection: ask before sending a single byte.
    let ask = record.session !== null;
    for (let attempt = 0; ; attempt++) {
      try {
        let offset = 0;
        if (!record.session) {
          this.inTime(record);
          record.session = await this.client.openUpload({
            ...files,
            bytes: total,
            visibility: record.visibility,
            releaseAt: record.releaseAt,
          });
          await save();
        } else if (ask) {
          const state = await this.client.askUpload(record.session, total);
          if (state.done) return await done(state.videoId, state.privacy);
          if ('gone' in state) return await this.recoverGone(files, record, done, save);
          offset = state.offset;
        }
        ask = true;
        this.inTime(record);
        // Everything arrived and YouTube is still closing the file: only ask again.
        if (offset >= total)
          throw new YouTubeError('o YouTube ainda está recebendo', { transient: true });
        const state = await this.client.sendBytes(record.session, files.video, offset);
        if (state.done) return await done(state.videoId, state.privacy);
        if ('gone' in state) return await this.recoverGone(files, record, done, save);
      } catch (e) {
        if (!(e instanceof YouTubeError) || !e.transient) throw e;
        if (attempt >= this.waits.length) throw e;
      }
      await sleep(this.waits[Math.min(attempt, this.waits.length - 1)]);
      if (attempt >= this.waits.length) {
        throw new YouTubeError('o envio parou no meio várias vezes; tente de novo mais tarde');
      }
    }
  }

  /** YouTube releases at once when the hour has passed: that was not what the director chose. */
  private inTime(record: UploadRecord): void {
    if (record.releaseAt && Date.parse(record.releaseAt) <= this.now()) {
      throw new YouTubeError('a hora marcada passou antes de o envio terminar; escolha outra');
    }
  }

  /** The upload vanished: either the video is on the channel, or the director decides. */
  private async recoverGone(
    files: UploadFiles,
    record: UploadRecord,
    done: (id: string, privacy: string | null) => Promise<void>,
    save: () => Promise<void>,
  ): Promise<void> {
    record.uncertain = true;
    record.session = null;
    await save();
    const found = await this.find(files.title, record.startedAt);
    if (found) return done(found.id, found.privacy);
    throw new YouTubeError(
      'o YouTube perdeu este envio e não o encontrei no canal; confira no YouTube Studio antes de enviar de novo',
    );
  }

  private async find(title: string, startedAt: string) {
    const { uploads } = await this.client.channelStats();
    const since = Date.parse(startedAt) - CLOCK_MS;
    const wanted = title.replace(/\s+/g, ' ').trim();
    return (await this.client.uploads(uploads, 25)).find(
      (v) => v.title === wanted && Date.parse(v.publishedAt ?? '') >= since,
    );
  }

  /**
   * Reads the video's state and sets the thumbnail once YouTube has finished processing it.
   * False when the video is no longer there.
   */
  async check(record: UploadRecord, thumbnail: () => Promise<Buffer>, now: Date): Promise<boolean> {
    if (!record.videoId) return false;
    const [remote] = await this.client.videos([record.videoId]);
    record.checkedAt = now.toISOString();
    if (!remote) {
      record.error = 'o vídeo não existe mais no YouTube';
      return false;
    }
    record.privacy = remote.privacy;
    record.publishAt = remote.publishAt;
    record.processing = ['failed', 'rejected', 'deleted'].includes(remote.uploadStatus)
      ? 'failed'
      : remote.uploadStatus === 'processed'
        ? 'succeeded'
        : remote.processing || 'processing';
    record.error =
      record.processing === 'failed' || record.processing === 'terminated'
        ? 'o YouTube não conseguiu processar o vídeo'
        : record.releaseAt && remote.privacy === 'private' && !remote.publishAt
          ? 'o vídeo está privado e sem hora marcada; ajuste no YouTube Studio'
          : null;
    if (remote.privacy === 'public') record.publishedAt ??= remote.publishedAt ?? record.checkedAt;
    if (record.processing !== 'succeeded' || record.thumbnail !== 'PENDING') return true;
    try {
      await this.client.setThumbnail(record.videoId, await thumbnail());
      record.thumbnail = 'DONE';
      record.thumbnailError = null;
    } catch (e) {
      if (e instanceof YouTubeError && e.transient) return true; // the next check tries again
      record.thumbnail = 'FAILED';
      record.thumbnailError = e instanceof Error ? e.message : String(e);
    }
    return true;
  }
}
