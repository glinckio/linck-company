import { copyFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type {
  ContentCycle,
  ContentStepKind,
  QaReport,
  Topic,
  Usage,
  VideoPackage,
} from './types.ts';

export interface StepOutput {
  note?: string;
  topic?: Topic;
  script?: string;
  video?: Omit<VideoPackage, 'version'>;
  qa?: QaReport;
  /** On a failed QA: the earliest step to redo (default: PRODUCTION). */
  redoFrom?: ContentStepKind;
}

export interface StepContext {
  signal: AbortSignal;
  /** The cycle's own folder; every file it makes goes here. */
  dir: string;
  /**
   * Call BEFORE paying for something (an AI call, narration). Throws when it would pass the
   * cycle's limit, so nothing is ever spent beyond it.
   */
  reserve(spend: Partial<Pick<Usage, 'aiCalls' | 'voiceChars' | 'costUsd'>>): Promise<void>;
  /** Records the real spending once it is known. `costUsd` corrects an estimate: may be negative. */
  adjust(real: { costUsd?: number; voiceCredits?: number }): Promise<void>;
}

/** Makes the video, one step at a time. The manager owns order, limits and approval. */
export interface ContentProducer {
  readonly demo: boolean;
  /** Null when ready; otherwise why it cannot start (pt-BR, shown to the director). */
  unavailable(): Promise<string | null>;
  run(step: ContentStepKind, cycle: Readonly<ContentCycle>, ctx: StepContext): Promise<StepOutput>;
}

/** When the runner has no video studio configured. */
export class NoProducer implements ContentProducer {
  readonly demo = false;
  async unavailable(): Promise<string | null> {
    return 'falta ligar o estúdio de vídeo ao runner (CONTENT_STUDIO_URL)';
  }
  async run(): Promise<StepOutput> {
    throw new Error('sem produtor de vídeos');
  }
}

/**
 * Rehearsal (`CONTENT_DEMO_DIR`): walks the steps with a video that already exists
 * (`video.mp4` + `thumbnail.jpg` in the folder). No AI, no voice, no cost, never published.
 */
export class DemoProducer implements ContentProducer {
  readonly demo = true;
  private readonly source: string;
  private readonly delayMs: number;

  constructor(source: string, delayMs = 4000) {
    this.source = source;
    this.delayMs = delayMs;
  }

  async unavailable(): Promise<string | null> {
    for (const f of ['video.mp4', 'thumbnail.jpg']) {
      const ok = await stat(join(this.source, f)).then(
        (s) => s.isFile(),
        () => false,
      );
      if (!ok) return `ensaio sem o arquivo ${f}`;
    }
    return null;
  }

  async run(step: ContentStepKind, cycle: ContentCycle, ctx: StepContext): Promise<StepOutput> {
    await sleep(this.delayMs, undefined, { signal: ctx.signal });
    switch (step) {
      case 'RESEARCH':
        return { note: 'Ensaio: nenhuma busca foi feita.' };
      case 'TOPIC':
        return {
          topic: {
            title: cycle.requestedTopic ?? 'Por que [1, 10, 2].sort() ordena errado',
            reason: 'Ensaio com um vídeo que já existe, para testar o andar. Não é uma pauta nova.',
            references: [
              {
                title: 'MDN: Array.prototype.sort()',
                url: 'https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Array/sort',
              },
            ],
          },
        };
      case 'SCRIPT':
        return { script: 'Ensaio: o roteiro é o do vídeo já existente.' };
      case 'RENDER': {
        const n = (cycle.video?.version ?? 0) + 1;
        const video = `video-${n}.mp4`;
        const thumb = `thumbnail-${n}.jpg`;
        await copyFile(join(this.source, 'video.mp4'), join(ctx.dir, video));
        await copyFile(join(this.source, 'thumbnail.jpg'), join(ctx.dir, thumb));
        return {
          note: 'Ensaio: arquivo copiado, nada foi renderizado.',
          video: {
            videoFile: video,
            thumbnailFile: thumb,
            title: 'O .sort() do JavaScript te enganou',
            description:
              'Sem função de comparação, o .sort() compara como texto: "10" vem antes de "2".\n\n#javascript #programacao',
            durationSeconds: 33.9,
          },
        };
      }
      case 'QA':
        return {
          qa: {
            passed: true,
            checks: [
              {
                name: 'Arquivos',
                ok: true,
                detail: 'Vídeo e thumbnail presentes. Ensaio: conteúdo não revisado.',
              },
            ],
          },
        };
      default:
        return {};
    }
  }
}
