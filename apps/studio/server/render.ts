import { existsSync } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { durationOf, FPS, framesOf, secondsOf, thumbFrame } from '../src/board/timing.ts';
import type { SoundName, VideoInput } from '../src/board/types.ts';
import { checkVideo, type VideoCheck } from './check-video.ts';
import { run } from './proc.ts';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(
  dirname(createRequire(import.meta.url).resolve('@remotion/cli/package.json')),
  'remotion-cli.js',
);

const VOLUME: Readonly<Record<SoundName, number>> = {
  tick: 0.35,
  whoosh: 0.25,
  thud: 0.4,
  paper: 0.28,
  wrong: 0.15,
  note1: 0.2,
  note2: 0.2,
  note3: 0.2,
};

export interface RenderOptions {
  /** Where the bundle is, or is made on first use. */
  bundleDir: string;
  /** Chrome to use; null lets Remotion use its own. */
  chrome: string | null;
  concurrency: number;
}

export interface Stills {
  file: string;
  /** Second of each picture, left to right, top to bottom. */
  times: number[];
}

/** Draws boards with Remotion and mixes the sound with FFmpeg. One call at a time. */
export class Renderer {
  private readonly opts: RenderOptions;
  constructor(opts: RenderOptions) {
    this.opts = opts;
  }

  private remotion(args: string[], signal: AbortSignal): Promise<string> {
    return run(process.execPath, [CLI, ...args, '--log=error'], { cwd: ROOT, signal });
  }

  async bundle(signal: AbortSignal): Promise<void> {
    if (existsSync(join(this.opts.bundleDir, 'index.html'))) return;
    await this.remotion(['bundle', 'src/index.ts', `--out-dir=${this.opts.bundleDir}`], signal);
  }

  private flags(props: string): string[] {
    const { chrome, concurrency } = this.opts;
    return [
      `--props=${props}`,
      `--concurrency=${concurrency}`,
      ...(chrome ? [`--browser-executable=${chrome}`] : []),
    ];
  }

  private async props(dir: string, input: VideoInput): Promise<string> {
    const file = join(dir, 'props.json');
    await writeFile(file, JSON.stringify(input));
    return file;
  }

  /** A contact sheet of evenly spaced pictures, for the agent (and people) to look at. */
  async stills(dir: string, input: VideoInput, signal: AbortSignal): Promise<Stills> {
    await this.bundle(signal);
    const props = await this.props(dir, input);
    const frames = framesOf(input.words);
    const every = Math.max(1, Math.ceil(frames / 24));
    const pictures = join(dir, 'frames');
    await this.remotion(
      [
        'render',
        this.opts.bundleDir,
        'Board',
        pictures,
        '--sequence',
        '--image-format=jpeg',
        `--every-nth-frame=${every}`,
        '--scale=0.28',
        '--muted',
        ...this.flags(props),
      ],
      signal,
    );
    const names = (await readdir(pictures)).filter((n) => n.endsWith('.jpeg')).sort();
    const list = join(dir, 'frames.txt');
    await writeFile(list, names.map((n) => `file 'frames/${n}'\nduration 1`).join('\n'));
    const file = join(dir, 'sheet.jpg');
    const rows = Math.ceil(names.length / 8);
    await run(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        list,
        '-vf',
        `fps=1,tile=8x${rows}:padding=6:color=white`,
        '-frames:v',
        '1',
        '-update',
        '1',
        file,
      ],
      { signal },
    );
    await rm(pictures, { recursive: true, force: true });
    return { file, times: names.map((_, i) => Math.round(((i * every) / FPS) * 10) / 10) };
  }

  /** The final video and its cover. Without `voice` it is a silent draft. */
  async video(
    dir: string,
    input: VideoInput,
    voice: string | null,
    signal: AbortSignal,
  ): Promise<{ video: string; thumbnail: string; seconds: number; checks: VideoCheck[] }> {
    await this.bundle(signal);
    await mkdir(dir, { recursive: true });
    const props = await this.props(dir, input);
    const picture = join(dir, 'picture.mp4');
    const thumbnail = join(dir, 'thumbnail.jpg');
    const { bundleDir } = this.opts;
    await this.remotion(
      ['render', bundleDir, 'Board', picture, '--muted', '--crf=16', ...this.flags(props)],
      signal,
    );
    await this.remotion(
      [
        'still',
        bundleDir,
        'Thumb',
        thumbnail,
        '--image-format=jpeg',
        '--jpeg-quality=90',
        `--frame=${thumbFrame(input.board, input.words)}`,
        ...this.flags(props).filter((f) => !f.startsWith('--concurrency')),
      ],
      signal,
    );
    const video = join(dir, 'video.mp4');
    const seconds = framesOf(input.words) / FPS;
    await run('ffmpeg', mixArgs(input, picture, voice, seconds, video), { signal });
    await rm(picture, { force: true });
    const checks = await checkVideo(video, seconds, { silent: voice === null, signal });
    return { video, thumbnail, seconds, checks };
  }
}

/** FFmpeg arguments: voice from zero, each effect at its word, loudness of YouTube (-14 LUFS). */
export function mixArgs(
  input: VideoInput,
  picture: string,
  voice: string | null,
  seconds: number,
  out: string,
): string[] {
  const end = durationOf(input.words);
  const brand = secondsOf({ at: input.board.brandAt }, input.words);
  const sounds = [
    ...(input.board.sounds ?? []).map((s) => ({ name: s.name, t: secondsOf(s, input.words) })),
    { name: 'thud' as const, t: brand + 0.4 },
  ].filter((s) => s.t < end - 0.1);
  const files = sounds.flatMap((s) => ['-i', join(ROOT, 'public', 'sfx', `${s.name}.wav`)]);
  const base = voice
    ? ['-i', voice]
    : ['-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000'];
  const filters = [
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,apad[v]`,
    ...sounds.map(
      (s, i) =>
        `[${i + 2}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${VOLUME[s.name]},adelay=${Math.round(s.t * 1000)}:all=1[s${i}]`,
    ),
    `[v]${sounds.map((_, i) => `[s${i}]`).join('')}amix=inputs=${sounds.length + 1}:duration=first:normalize=0${voice ? ',loudnorm=I=-14:TP=-1.5:LRA=11' : ''}[a]`,
  ];
  return [
    ...['-v', 'error', '-y', '-i', picture, ...base, ...files],
    ...['-filter_complex', filters.join(';'), '-map', '0:v', '-map', '[a]'],
    ...['-c:v', 'copy', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k'],
    ...['-t', seconds.toFixed(3), '-movflags', '+faststart', out],
  ];
}
