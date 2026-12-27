import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { AgentActivity } from '../activity.ts';
import { JsonStore } from '../json-store.ts';
import type { Visibility } from '../youtube/client.ts';
import { type UploadRecord, type YouTube, YouTubeError } from '../youtube/index.ts';
import type { VoiceAccount } from './credits.ts';
import type { ContentProducer, StepContext, StepOutput } from './producer.ts';
import { STEP_LABEL, STEP_ROLE } from './roles.ts';
import {
  CONTENT_TIME_ZONE,
  nextSlot,
  RELEASE_LEAD_MS,
  type ReleaseWindow,
  releaseWindow,
  tooClose,
} from './schedule.ts';
import {
  CLOSED,
  CONTENT_STEPS,
  type ContentCycle,
  type ContentSettings,
  type ContentStepKind,
  type ContentTeam,
  type CycleStep,
  DEFAULT_LIMITS,
  type Limits,
  STEP_STATUS,
  type VideoPackage,
  WORKING,
} from './types.ts';
import type { SettingsPatch } from './validate.ts';

/** A schedule slot older than this is skipped instead of started late. */
const LATE_MS = 60 * 60_000;
const MAX_LOG = 200;
/** How often a private video is looked at, waiting for the director to publish it. */
const REMOTE_MS = 10 * 60_000;
const VISIBILITY_LABEL = { private: 'privado', public: 'público' } as const;
/** One going out and one ready behind it. More would be a batch. */
const MAX_SCHEDULED = 2;
const MAX_AHEAD_MS = 60 * 86_400_000;

const when = (iso: string | number) =>
  new Date(iso).toLocaleString('pt-BR', {
    ...{ timeZone: CONTENT_TIME_ZONE, day: '2-digit', month: '2-digit' },
    ...{ hour: '2-digit', minute: '2-digit' },
  });

const howOf = (upload: Pick<UploadRecord, 'visibility' | 'releaseAt'>) =>
  upload.releaseAt
    ? `com publicação marcada para ${when(upload.releaseAt)}`
    : `como ${VISIBILITY_LABEL[upload.visibility]}`;

/** An action the current state does not allow. `status` is the HTTP answer. */
export class ContentError extends Error {
  readonly status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

class LimitError extends Error {}

type StopReason = 'PAUSE' | 'CANCEL' | 'TIMEOUT';

interface Job {
  cycleId: string;
  controller: AbortController;
  done: Promise<void>;
}

/**
 * One video at a time (ADR-0025). Owns the order of the steps, the limits, the lock and the
 * director's decision; the producer only makes things. Everything is on disk before it
 * happens, so a restart continues from the last finished step.
 */
export class ContentManager {
  private readonly cycles: JsonStore<ContentCycle>;
  private readonly settingsStore: JsonStore<ContentSettings>;
  private readonly filesDir: string;
  private readonly producer: ContentProducer;
  private readonly now: () => Date;
  private job: Job | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  private readonly voice: VoiceAccount | null;
  private readonly youtube: YouTube | null;
  private sending: Promise<void> | null = null;
  private checking = false;

  constructor(
    dataDir: string,
    producer: ContentProducer,
    now: () => Date = () => new Date(),
    voice: VoiceAccount | null = null,
    youtube: YouTube | null = null,
  ) {
    this.voice = voice;
    this.youtube = youtube;
    this.cycles = new JsonStore(dataDir, 'content-cycles');
    this.settingsStore = new JsonStore(dataDir, 'content-settings');
    this.filesDir = join(dataDir, 'content-files');
    this.producer = producer;
    this.now = now;
  }

  async load(): Promise<void> {
    await this.cycles.load();
    await this.settingsStore.load();
    const known = this.settingsStore.get('settings');
    if (known) known.publishTime ??= '18:00';
    else {
      const at = this.now().toISOString();
      await this.settingsStore.save({
        id: 'settings',
        createdAt: at,
        updatedAt: at,
        enabled: false,
        intervalDays: 2,
        time: '09:00',
        publishTime: '18:00',
        nextAt: null,
        limits: { ...DEFAULT_LIMITS },
        team: null,
      });
    }
  }

  /** After a restart: the interrupted step runs again; finished steps are kept. */
  async recover(): Promise<number> {
    const cycle = this.active();
    if (!cycle) return 0;
    this.stopRunningSteps(cycle);
    if (cycle.status === 'UPLOADING') {
      await this.log(cycle, 'O runner reiniciou; confiro com o YouTube onde o envio parou.');
      this.upload(cycle);
      return 1;
    }
    if (!WORKING.includes(cycle.status)) return 0;
    // A rehearsal is only continued by the demo producer, a real video only by the real one.
    if (cycle.demo !== this.producer.demo || (await this.producer.unavailable())) {
      cycle.status = 'FAILED';
      cycle.error = 'o runner reiniciou sem o produtor deste vídeo';
      await this.log(cycle, 'Parado: o runner reiniciou sem o produtor deste vídeo.');
      return 1;
    }
    await this.log(cycle, 'O runner reiniciou; continuo da última etapa concluída.');
    this.drive(cycle);
    return 1;
  }

  startTimer(everyMs = 30_000): void {
    this.timer ??= setInterval(() => void this.tick().catch(() => undefined), everyMs);
    this.timer.unref?.();
  }

  stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  list(): ContentCycle[] {
    return this.cycles.list();
  }

  get(id: string): ContentCycle | undefined {
    return this.cycles.get(id);
  }

  settings(): ContentSettings {
    const s = this.settingsStore.get('settings');
    if (!s) throw new Error('content settings not loaded');
    return s;
  }

  /** The cycle holding the single-video lock, if any. */
  active(): ContentCycle | undefined {
    return this.cycles.list().find((c) => !CLOSED.includes(c.status));
  }

  /** Few credits left for the channel's voice, for the app's "needs you" bar. */
  voiceAlert(): { remaining: number; videosLeft: number } | null {
    const v = this.voice?.view(this.cycles.list());
    if (!v?.low || !v.credits || v.videosLeft === null) return null;
    return { remaining: v.credits.remaining, videosLeft: v.videosLeft };
  }

  async overview() {
    await this.voice?.refresh();
    return {
      voice: this.voice?.view(this.cycles.list()) ?? null,
      producer: { demo: this.producer.demo, unavailable: await this.producer.unavailable() },
      publishing: this.youtube?.account.view() ?? { configured: false, connected: false },
      settings: this.settings(),
      cycles: this.cycles.list().slice(0, 30),
    };
  }

  async start(
    team: ContentTeam,
    requestedTopic: string | null,
    startedBy: ContentCycle['startedBy'] = 'DIRECTOR',
  ): Promise<ContentCycle> {
    const unavailable = await this.producer.unavailable();
    if (unavailable) throw new ContentError(unavailable);
    // No await between this check and save(): two clicks can never start two videos.
    if (this.active()) throw new ContentError('já existe um vídeo em andamento');
    if (this.cycles.list().filter((c) => c.status === 'SCHEDULED').length >= MAX_SCHEDULED) {
      throw new ContentError('já há dois vídeos com publicação marcada; espere um deles sair');
    }
    const settings = this.settings();
    settings.team = team;
    const at = this.now().toISOString();
    const cycle: ContentCycle = {
      id: `vid_${randomUUID().slice(0, 8)}`,
      createdAt: at,
      updatedAt: at,
      status: 'RESEARCHING',
      demo: this.producer.demo,
      startedBy,
      requestedTopic,
      topic: null,
      script: null,
      steps: CONTENT_STEPS.map((kind) => ({
        kind,
        status: 'PENDING',
        attempts: 0,
        startedAt: null,
        finishedAt: null,
        note: null,
      })),
      video: null,
      hash: null,
      approval: null,
      qa: null,
      comment: null,
      usage: { aiCalls: 0, voiceChars: 0, voiceCredits: 0, costUsd: 0, workMs: 0, corrections: 0 },
      limits: { ...settings.limits },
      error: null,
      log: [],
    };
    await this.log(
      cycle,
      startedBy === 'SCHEDULE' ? 'Começou pela agenda.' : 'Começou a pedido do diretor.',
    );
    await this.settingsStore.save(settings);
    await this.reschedule();
    this.drive(cycle);
    return cycle;
  }

  /** Approves exactly the version whose fingerprint the director saw. */
  async approve(id: string, hash: string): Promise<ContentCycle> {
    const cycle = this.expect(id, ['AWAITING_APPROVAL']);
    const current = await this.fingerprint(cycle);
    this.expect(id, ['AWAITING_APPROVAL']); // it may have changed while the files were read
    if (current !== cycle.hash || hash !== current) {
      cycle.hash = current;
      await this.cycles.save(cycle);
      throw new ContentError('o vídeo mudou desde que você abriu; confira de novo');
    }
    cycle.approval = { hash: current, at: this.now().toISOString() };
    cycle.status = cycle.demo ? 'COMPLETED' : 'APPROVED';
    await this.log(
      cycle,
      cycle.demo
        ? 'Aprovado pelo diretor. É um ensaio: termina aqui, sem publicar.'
        : 'Aprovado pelo diretor. Só vai ao YouTube quando você mandar enviar.',
    );
    return cycle;
  }

  /**
   * Sends the approved version to YouTube as a private video. Only the director's click gets
   * here: neither the approval nor the schedule sends anything.
   */
  async publish(
    id: string,
    hash: string,
    visibility: Visibility,
    releaseAt: string | null = null,
  ): Promise<ContentCycle> {
    if (visibility === 'public' || releaseAt) await this.keepDistance(id, releaseAt);
    // No await from here to the status change: two clicks can never send two videos.
    const cycle = this.expect(id, ['APPROVED']);
    if (cycle.demo) throw new ContentError('um ensaio nunca é enviado');
    const { youtube } = this;
    const channel = youtube?.account.channel;
    if (!youtube?.account.connected || !channel)
      throw new ContentError('conecte o YouTube primeiro');
    if (cycle.approval?.hash !== hash) {
      throw new ContentError('esta não é a versão aprovada; confira de novo');
    }
    const old = cycle.upload;
    // The same bytes, the same channel: continue that upload instead of starting another. One
    // opened with another visibility cannot continue: look on the channel, then open a new one.
    const other =
      !old?.videoId && (old?.visibility !== visibility || (old.releaseAt ?? null) !== releaseAt);
    cycle.upload =
      old && old.hash === hash && old.channelId === channel.id
        ? {
            ...old,
            visibility,
            releaseAt,
            error: null,
            ...(other && { session: null, uncertain: old.uncertain || old.session !== null }),
          }
        : {
            hash,
            visibility,
            releaseAt,
            channelId: channel.id,
            channelTitle: channel.title,
            startedAt: this.now().toISOString(),
            session: null,
            uncertain: false,
            videoId: null,
            uploadedAt: null,
            privacy: null,
            publishAt: null,
            processing: null,
            thumbnail: 'PENDING',
            thumbnailError: null,
            publishedAt: null,
            checkedAt: null,
            error: null,
          };
    cycle.status = 'UPLOADING';
    await this.log(
      cycle,
      `O diretor mandou enviar ao canal ${channel.title}, ${howOf({ visibility, releaseAt })}.`,
    );
    this.upload(cycle);
    return cycle;
  }

  /** At least two days between releases, counting what the director posted by hand. */
  private async keepDistance(id: string, releaseAt: string | null): Promise<void> {
    const cycle = this.expect(id, ['APPROVED']);
    if (!this.youtube?.account.connected) throw new ContentError('conecte o YouTube primeiro');
    // Already on the channel: only the end of an earlier attempt is missing.
    if (cycle.upload?.videoId) return;
    const now = this.now().getTime();
    const at = releaseAt ? Date.parse(releaseAt) : now;
    if (releaseAt && !(at >= now + RELEASE_LEAD_MS / 2 && at <= now + MAX_AHEAD_MS)) {
      throw new ContentError('escolha uma hora de publicação entre 15 minutos e 60 dias', 400);
    }
    const near = tooClose(at, await this.releases());
    if (near !== null) {
      throw new ContentError(
        `muito perto de outra publicação (${when(near)}); o mínimo são 2 dias entre vídeos`,
      );
    }
  }

  /** Whether a video may go public now and the next free hour. Reads the channel. */
  async release(): Promise<ReleaseWindow> {
    if (!this.youtube?.account.connected) throw new ContentError('conecte o YouTube primeiro');
    return releaseWindow(this.now(), await this.releases(), this.settings().publishTime);
  }

  /** The channel's releases plus our own, which YouTube may take a while to list. */
  private async releases(): Promise<number[]> {
    const ours = this.cycles
      .list()
      .filter((c) => c.status === 'UPLOADED' || c.status === 'SCHEDULED')
      .map((c) => Date.parse(c.upload?.publishAt ?? c.upload?.releaseAt ?? ''))
      .filter(Number.isFinite);
    return [...((await this.youtube?.insights.releases()) ?? []), ...ours];
  }

  /** Ends a video that is already on YouTube, public or not. Nothing is deleted there. */
  async finish(id: string): Promise<ContentCycle> {
    const cycle = this.expect(id, ['UPLOADED']);
    cycle.status = 'COMPLETED';
    await this.log(cycle, 'Encerrado pelo diretor. O vídeo continua no YouTube como está.');
    return cycle;
  }

  private upload(cycle: ContentCycle): void {
    if (this.sending) {
      // A failed attempt is on its last write: go right after it.
      void this.sending.then(() => {
        if (cycle.status === 'UPLOADING') this.upload(cycle);
      });
      return;
    }
    this.sending = this.send(cycle)
      .catch(async (e: unknown) => {
        // The approval stands: the director may try again, and the record avoids a second copy.
        cycle.status = cycle.approval ? 'APPROVED' : 'AWAITING_APPROVAL';
        const reason = e instanceof Error ? e.message : String(e);
        if (cycle.upload) cycle.upload.error = reason;
        await this.log(cycle, `O envio ao YouTube não terminou: ${reason}.`).catch(() => undefined);
      })
      .finally(() => {
        this.sending = null;
      });
  }

  private async send(cycle: ContentCycle): Promise<void> {
    const { upload, video } = cycle;
    if (!this.youtube || !upload || !video) throw new ContentError('não há o que enviar');
    if (!this.youtube.account.connected) throw new ContentError('conecte o YouTube primeiro');
    if (!upload.videoId) {
      // The very bytes that leave are the ones checked against the approval.
      const files = await this.filesOf(cycle);
      const hash = fingerprintOf(video, files);
      if (hash !== cycle.approval?.hash || hash !== upload.hash) {
        cycle.approval = null;
        cycle.hash = hash;
        throw new ContentError('o vídeo mudou depois da aprovação');
      }
      await this.youtube.publisher.send(
        { title: video.title, description: video.description, video: files[0] },
        upload,
        () => this.cycles.save(cycle),
      );
    }
    upload.uploadedAt = this.now().toISOString();
    cycle.status = 'UPLOADED';
    await this.log(
      cycle,
      upload.privacy === upload.visibility || upload.privacy === null
        ? upload.visibility === 'public' || upload.releaseAt
          ? `Enviado ao YouTube ${howOf(upload)}.`
          : 'Enviado ao YouTube como privado. Ninguém vê além de você.'
        : `ATENÇÃO: o YouTube informou a visibilidade "${upload.privacy}". Confira no YouTube Studio.`,
    );
  }

  /** Follows the videos on YouTube until they are public. */
  private async follow(): Promise<void> {
    if (this.checking || !this.youtube?.account.connected) return;
    this.checking = true;
    try {
      for (const cycle of this.cycles.list()) {
        if (cycle.status === 'UPLOADED' || cycle.status === 'SCHEDULED') await this.look(cycle);
      }
    } finally {
      this.checking = false;
    }
  }

  private async look(cycle: ContentCycle): Promise<void> {
    const { youtube } = this;
    const { upload, status } = cycle;
    if (!upload || youtube?.account.channel?.id !== upload.channelId) return;
    const settled = () => upload.processing === 'succeeded' && upload.thumbnail !== 'PENDING';
    const age = this.now().getTime() - Date.parse(upload.checkedAt ?? '1970-01-01');
    if (settled() && age < REMOTE_MS) return;
    const before = { ...upload };
    let there: boolean;
    try {
      there = await youtube.publisher.check(
        upload,
        async () => (await this.filesOf(cycle))[1],
        this.now(),
      );
    } catch (e) {
      // A passing failure: the next tick asks again.
      if (!(e instanceof YouTubeError)) throw e;
      return;
    }
    if (cycle.status !== status) return;
    if (upload.processing !== before.processing && upload.processing === 'succeeded') {
      await this.log(cycle, 'O YouTube terminou de processar o vídeo.');
    }
    if (upload.thumbnail !== before.thumbnail) {
      await this.log(
        cycle,
        upload.thumbnail === 'DONE'
          ? 'Thumbnail colocada no vídeo.'
          : `A thumbnail não entrou: ${upload.thumbnailError}. O vídeo está lá.`,
      );
    }
    if (upload.privacy === 'public' && there) {
      // Public before YouTube finishes: stay until the thumbnail is in.
      if (settled()) {
        cycle.status = 'COMPLETED';
        await this.log(cycle, 'O vídeo está público no YouTube. Concluído.');
        return;
      }
    } else if (upload.publishAt && there) {
      if (status === 'SCHEDULED' && upload.publishAt !== before.publishAt) {
        await this.log(cycle, `A publicação mudou para ${when(upload.publishAt)}.`);
      } else if (status === 'UPLOADED' && settled()) {
        cycle.status = 'SCHEDULED';
        await this.log(
          cycle,
          `Tudo pronto: o YouTube publica em ${when(upload.publishAt)}. A vaga está livre.`,
        );
        return;
      }
    } else if (status === 'SCHEDULED') {
      // Its slot may already belong to another video: say what happened and let it go.
      cycle.status = 'COMPLETED';
      await this.log(
        cycle,
        there
          ? 'A publicação marcada foi desfeita no YouTube; o vídeo ficou privado lá. Encerrado.'
          : 'O vídeo não existe mais no YouTube. Encerrado.',
      );
      return;
    }
    await this.cycles.save(cycle);
  }

  /** Redoes from `from` on, reading the director's comment. */
  async revise(id: string, comment: string, from: ContentStepKind): Promise<ContentCycle> {
    const cycle = this.expect(id, ['AWAITING_APPROVAL', 'APPROVED']);
    cycle.comment = comment;
    cycle.approval = null;
    await this.dropUpload(cycle);
    this.allowMore(cycle);
    this.redo(cycle, from);
    cycle.status = STEP_STATUS[from];
    await this.log(cycle, `O diretor pediu ajuste a partir de ${STEP_LABEL[from]}: ${comment}`);
    this.drive(cycle);
    return cycle;
  }

  /** New title/description: any earlier approval stops counting. */
  async setMetadata(id: string, title: string, description: string): Promise<ContentCycle> {
    const cycle = this.expect(id, ['AWAITING_APPROVAL', 'APPROVED']);
    if (!cycle.video) throw new ContentError('o vídeo ainda não existe');
    cycle.approval = null;
    await this.dropUpload(cycle);
    cycle.video = { ...cycle.video, title, description };
    cycle.status = 'AWAITING_APPROVAL';
    cycle.hash = await this.fingerprint(cycle);
    await this.log(cycle, 'Título ou descrição alterados pelo diretor; precisa aprovar de novo.');
    return cycle;
  }

  async reject(id: string, reason: string): Promise<ContentCycle> {
    const cycle = this.expect(id, ['AWAITING_APPROVAL', 'APPROVED']);
    cycle.status = 'REJECTED';
    cycle.approval = null;
    cycle.error = reason || null;
    await this.log(cycle, `Rejeitado pelo diretor${reason ? `: ${reason}` : '.'}`);
    return cycle;
  }

  async pause(id: string): Promise<ContentCycle> {
    const cycle = this.expect(id, WORKING);
    cycle.status = 'PAUSED';
    await this.stopJob(cycle.id, 'PAUSE');
    await this.log(cycle, 'Pausado pelo diretor.');
    return cycle;
  }

  /** Continues a paused, blocked or failed video from its first unfinished step. */
  async resume(id: string): Promise<ContentCycle> {
    const cycle = this.expect(id, ['PAUSED', 'BLOCKED', 'FAILED']);
    if (cycle.demo !== this.producer.demo) {
      throw new ContentError('este vídeo foi feito por outro produtor; cancele e comece outro');
    }
    const unavailable = await this.producer.unavailable();
    if (unavailable) throw new ContentError(unavailable);
    this.expect(id, ['PAUSED', 'BLOCKED', 'FAILED']);
    // The director's click is what lets a blocked video spend another round.
    if (cycle.status === 'BLOCKED') this.allowMore(cycle);
    cycle.error = null;
    cycle.status = STEP_STATUS[this.nextStep(cycle)?.kind ?? 'QA'];
    await this.log(cycle, 'Retomado pelo diretor.');
    this.drive(cycle);
    return cycle;
  }

  async cancel(id: string): Promise<ContentCycle> {
    const cycle = this.expect(id, null);
    if (cycle.status === 'UPLOADING') throw new ContentError('espere o envio terminar');
    if (cycle.status === 'UPLOADED') {
      throw new ContentError('o vídeo já está no YouTube; use Encerrar');
    }
    cycle.status = 'CANCELLED';
    cycle.approval = null;
    await this.stopJob(cycle.id, 'CANCEL');
    await this.log(cycle, 'Cancelado pelo diretor.');
    return cycle;
  }

  async updateSettings(patch: SettingsPatch): Promise<ContentSettings> {
    const current = this.settings();
    if (patch.enabled) {
      if (this.producer.demo) throw new ContentError('o ensaio não entra na agenda');
      const unavailable = await this.producer.unavailable();
      if (unavailable) throw new ContentError(unavailable);
      if (!patch.team && !current.team) throw new ContentError('falta a equipe do 3º andar', 400);
    }
    Object.assign(current, patch);
    await this.settingsStore.save(current);
    await this.reschedule();
    return current;
  }

  /** Starts a scheduled video when its time comes and nothing else is active. */
  async tick(): Promise<void> {
    // Keeps the balance known even with the studio window closed.
    void this.voice?.refresh();
    await this.follow();
    const s = this.settings();
    if (!s.enabled || !s.nextAt || !s.team) return;
    const late = this.now().getTime() - Date.parse(s.nextAt);
    if (late < 0) return;
    if (late <= LATE_MS && !this.active()) {
      await this.start(s.team, null, 'SCHEDULE').catch((e: unknown) => {
        if (!(e instanceof ContentError)) throw e;
      });
    }
    await this.reschedule();
  }

  /** The avatars at work on the 3rd floor. */
  activity(): AgentActivity[] {
    const cycle = this.active();
    const publisher = this.settings().team?.PUBLISHER;
    if (cycle?.status === 'UPLOADING' && publisher) {
      return [
        {
          employeeId: publisher.employeeId,
          floorId: 'floor.3',
          agentName: publisher.agentName,
          role: 'PUBLISHER',
          runId: `${cycle.id}:UPLOAD`,
          status: 'RUNNING',
          summary: `Enviando ao YouTube · ${cycle.video?.title ?? ''}`.slice(0, 120),
          detail: cycle.upload ? howOf(cycle.upload) : null,
          since: cycle.upload?.startedAt ?? cycle.createdAt,
        },
      ];
    }
    const step = cycle?.steps.find((s) => s.status === 'RUNNING');
    if (!cycle || !step) return [];
    const role = STEP_ROLE[step.kind];
    const who = this.settings().team?.[role];
    if (!who) return [];
    const subject = cycle.topic?.title ?? cycle.requestedTopic ?? 'próximo vídeo';
    return [
      {
        employeeId: who.employeeId,
        floorId: 'floor.3',
        agentName: who.agentName,
        role,
        runId: `${cycle.id}:${step.kind}`,
        status: 'RUNNING',
        summary: `${STEP_LABEL[step.kind]} · ${subject}`.slice(0, 120),
        detail: cycle.demo ? 'ensaio' : null,
        since: step.startedAt ?? cycle.createdAt,
      },
    ];
  }

  /** The open video in one line, for the app's "needs you" bar. */
  brief(): { id: string; status: ContentCycle['status']; title: string; demo: boolean } | null {
    const c = this.active();
    if (!c) return null;
    const title = c.video?.title ?? c.topic?.title ?? c.requestedTopic ?? 'próximo vídeo';
    return { id: c.id, status: c.status, title, demo: c.demo };
  }

  /** Path of the current version's file, or null. */
  file(id: string, which: 'video' | 'thumbnail'): string | null {
    const video = this.cycles.get(id)?.video;
    if (!video) return null;
    const name = which === 'video' ? video.videoFile : video.thumbnailFile;
    return join(this.dirOf(id), basename(name));
  }

  /** Resolves when nothing is being worked on (tests, shutdown). */
  async idle(): Promise<void> {
    while (this.job || this.sending) await (this.job?.done ?? this.sending);
  }

  // ------------------------------------------------------------------------------------

  private expect(id: string, allowed: readonly ContentCycle['status'][] | null): ContentCycle {
    const cycle = this.cycles.get(id);
    if (!cycle) throw new ContentError('não encontrado', 404);
    const ok = allowed ? allowed.includes(cycle.status) : !CLOSED.includes(cycle.status);
    if (!ok) throw new ContentError('o vídeo não está em um estado que permita isso');
    return cycle;
  }

  /** A changed video is another video: what was half sent no longer counts. */
  private async dropUpload(cycle: ContentCycle): Promise<void> {
    const { upload } = cycle;
    if (!upload) return;
    cycle.upload = null;
    if (upload.uncertain || upload.session) {
      await this.log(
        cycle,
        'Havia um envio incompleto da versão anterior. Confira no YouTube Studio se ficou uma cópia.',
      );
    }
  }

  private dirOf(id: string): string {
    return join(this.filesDir, id);
  }

  private async log(cycle: ContentCycle, text: string): Promise<void> {
    cycle.log = [...cycle.log, { at: this.now().toISOString(), text }].slice(-MAX_LOG);
    await this.cycles.save(cycle);
  }

  private nextStep(cycle: ContentCycle): CycleStep | undefined {
    return cycle.steps.find((s) => s.status !== 'DONE');
  }

  private stopRunningSteps(cycle: ContentCycle): void {
    for (const s of cycle.steps) if (s.status === 'RUNNING') s.status = 'PENDING';
  }

  private redo(cycle: ContentCycle, from: ContentStepKind): void {
    const first = CONTENT_STEPS.indexOf(from);
    cycle.steps.forEach((s, i) => {
      if (i < first) return;
      s.status = 'PENDING';
      s.startedAt = null;
      s.finishedAt = null;
      s.note = null;
    });
    cycle.qa = null;
  }

  /** One more round of the configured limits on top of what was already used. */
  private allowMore(cycle: ContentCycle): void {
    const base = this.settings().limits;
    const u = cycle.usage;
    cycle.limits = {
      aiCalls: u.aiCalls + base.aiCalls,
      voiceChars: u.voiceChars + base.voiceChars,
      costUsd: u.costUsd + base.costUsd,
      workMinutes: Math.ceil(u.workMs / 60_000) + base.workMinutes,
      corrections: u.corrections + base.corrections,
    };
  }

  private async reschedule(): Promise<void> {
    const s = this.settings();
    const last = this.cycles.list().find((c) => !c.demo);
    s.nextAt = s.enabled
      ? nextSlot(
          this.now(),
          last ? new Date(last.createdAt) : null,
          s.intervalDays,
          s.time,
        ).toISOString()
      : null;
    await this.settingsStore.save(s);
  }

  private async stopJob(cycleId: string, reason: StopReason): Promise<void> {
    if (this.job?.cycleId !== cycleId) return;
    const { controller, done } = this.job;
    controller.abort(reason);
    await done;
  }

  private drive(cycle: ContentCycle): void {
    if (this.job) {
      // The previous job is on its last write: continue right after it.
      void this.job.done.then(() => {
        if (WORKING.includes(cycle.status)) this.drive(cycle);
      });
      return;
    }
    const controller = new AbortController();
    const done = this.work(cycle, controller)
      .catch(async (e: unknown) => {
        cycle.status = 'FAILED';
        cycle.error = e instanceof Error ? e.message : String(e);
        await this.cycles.save(cycle).catch(() => undefined);
      })
      .finally(() => {
        this.job = null;
      });
    this.job = { cycleId: cycle.id, controller, done };
  }

  private async work(cycle: ContentCycle, controller: AbortController): Promise<void> {
    await mkdir(this.dirOf(cycle.id), { recursive: true });
    for (;;) {
      if (controller.signal.aborted) return;
      const step = this.nextStep(cycle);
      if (!step) {
        cycle.hash = await this.fingerprint(cycle);
        if (controller.signal.aborted) return;
        cycle.status = 'AWAITING_APPROVAL';
        await this.log(cycle, 'Pronto. Esperando a decisão do diretor.');
        return;
      }
      if (!(await this.runStep(cycle, step, controller))) return;
    }
  }

  /** Runs one step. False when the cycle stopped (paused, cancelled, blocked or failed). */
  private async runStep(
    cycle: ContentCycle,
    step: CycleStep,
    controller: AbortController,
  ): Promise<boolean> {
    const { signal } = controller;
    cycle.status = STEP_STATUS[step.kind];
    step.status = 'RUNNING';
    step.attempts += 1;
    step.startedAt = this.now().toISOString();
    step.finishedAt = null;
    await this.cycles.save(cycle);

    const began = Date.now();
    const left = cycle.limits.workMinutes * 60_000 - cycle.usage.workMs;
    const timeout = setTimeout(() => controller.abort('TIMEOUT'), Math.max(0, left));
    let limitHit: LimitError | null = null;
    const ctx: StepContext = {
      signal,
      dir: this.dirOf(cycle.id),
      reserve: async (spend) => {
        signal.throwIfAborted();
        try {
          this.reserve(cycle, spend);
        } catch (e) {
          if (e instanceof LimitError) limitHit = e;
          throw e;
        }
        await this.cycles.save(cycle);
      },
      adjust: async ({ costUsd = 0, voiceCredits = 0 }) => {
        cycle.usage.costUsd = Math.max(0, cycle.usage.costUsd + costUsd);
        if (voiceCredits > 0) {
          cycle.usage.voiceCredits = (cycle.usage.voiceCredits ?? 0) + voiceCredits;
          this.voice?.expire();
        }
        await this.cycles.save(cycle);
      },
    };
    let output: StepOutput | null = null;
    let failure: unknown = null;
    try {
      output = await Promise.race([this.producer.run(step.kind, cycle, ctx), aborted(signal)]);
    } catch (e) {
      failure = e;
    } finally {
      clearTimeout(timeout);
      cycle.usage.workMs += Date.now() - began;
    }

    if (signal.aborted) {
      step.status = 'PENDING';
      // Pause and cancel already set the status; only the timeout is decided here.
      if (signal.reason === 'TIMEOUT') {
        await this.block(cycle, `passou de ${cycle.limits.workMinutes} minutos de trabalho`);
      } else await this.cycles.save(cycle);
      return false;
    }
    if (limitHit) {
      step.status = 'PENDING';
      await this.block(cycle, (limitHit as LimitError).message);
      return false;
    }
    if (!output) {
      step.status = 'PENDING';
      cycle.status = 'FAILED';
      cycle.error = failure instanceof Error ? failure.message : String(failure);
      await this.log(cycle, `${STEP_LABEL[step.kind]} falhou: ${cycle.error}`);
      return false;
    }
    if (output.topic) cycle.topic = output.topic;
    if (output.script) cycle.script = output.script;
    if (output.video) await this.replaceVideo(cycle, output.video);
    if (output.qa) cycle.qa = output.qa;
    step.note = output.note ?? null;
    step.finishedAt = this.now().toISOString();
    step.status = 'DONE';
    if (step.kind === 'QA') return await this.judge(cycle, output);
    await this.log(cycle, `${STEP_LABEL[step.kind]}: concluído.`);
    return true;
  }

  /** A failed review sends the video back, at most `limits.corrections` times. */
  private async judge(cycle: ContentCycle, output: StepOutput): Promise<boolean> {
    if (!cycle.video) throw new Error('a revisão terminou sem vídeo');
    if (output.qa?.passed) {
      await this.log(cycle, 'Revisão técnica: aprovado.');
      return true;
    }
    const report = output.qa ?? null;
    const from = output.redoFrom ?? 'PRODUCTION';
    this.redo(cycle, from);
    cycle.qa = report;
    if (cycle.usage.corrections >= cycle.limits.corrections) {
      await this.block(cycle, `a revisão reprovou depois de ${cycle.usage.corrections} correções`);
      return false;
    }
    cycle.usage.corrections += 1;
    await this.log(cycle, `Revisão técnica reprovou; refazendo desde ${STEP_LABEL[from]}.`);
    return true;
  }

  private async block(cycle: ContentCycle, reason: string): Promise<void> {
    cycle.status = 'BLOCKED';
    cycle.error = reason;
    await this.log(cycle, `Parado: ${reason}. O que já foi feito está guardado.`);
  }

  private reserve(cycle: ContentCycle, spend: Parameters<StepContext['reserve']>[0]): void {
    const NAMES = { aiCalls: 'chamadas de IA', voiceChars: 'caracteres de voz', costUsd: 'US$' };
    const keys = Object.keys(NAMES) as Array<keyof typeof NAMES & keyof Limits>;
    for (const key of keys) {
      const amount = spend[key] ?? 0;
      if (!(amount >= 0)) throw new Error(`gasto inválido: ${key}`);
      if (cycle.usage[key] + amount > cycle.limits[key]) {
        throw new LimitError(`limite de ${NAMES[key]} atingido (${cycle.limits[key]})`);
      }
    }
    for (const key of keys) cycle.usage[key] += spend[key] ?? 0;
  }

  /** One version per video: the previous files go away. */
  private async replaceVideo(cycle: ContentCycle, next: Omit<VideoPackage, 'version'>) {
    const old = cycle.video;
    cycle.video = { ...next, version: (old?.version ?? 0) + 1 };
    cycle.hash = null;
    cycle.approval = null;
    await this.cycles.save(cycle);
    for (const name of [old?.videoFile, old?.thumbnailFile]) {
      if (!name || name === next.videoFile || name === next.thumbnailFile) continue;
      await rm(join(this.dirOf(cycle.id), basename(name)), { force: true });
    }
  }

  private async fingerprint(cycle: ContentCycle): Promise<string> {
    const { video } = cycle;
    if (!video) throw new ContentError('o vídeo ainda não existe');
    return fingerprintOf(video, await this.filesOf(cycle));
  }

  private async filesOf(cycle: ContentCycle): Promise<[video: Buffer, thumbnail: Buffer]> {
    const { video } = cycle;
    if (!video) throw new ContentError('o vídeo ainda não existe');
    const read = (name: string) => readFile(join(this.dirOf(cycle.id), basename(name)));
    return [await read(video.videoFile), await read(video.thumbnailFile)];
  }
}

function fingerprintOf(video: VideoPackage, files: readonly Buffer[]): string {
  const hash = createHash('sha256');
  for (const bytes of files) hash.update(`${bytes.length}:`).update(bytes);
  // JSON keeps the boundary between title and description unambiguous.
  hash.update(JSON.stringify([video.title, video.description]));
  return hash.digest('hex');
}

/** Rejects when the signal fires, so a producer that ignores it cannot hold the cycle. */
function aborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    const fail = () => reject(new Error('interrompido'));
    if (signal.aborted) fail();
    else signal.addEventListener('abort', fail, { once: true });
  });
}
