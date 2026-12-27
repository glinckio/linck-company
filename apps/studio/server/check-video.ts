import { run } from './proc.ts';

export interface VideoCheck {
  name: string;
  ok: boolean;
  detail: string;
}

/**
 * Objective checks of a rendered video (ADR-0025): size, duration, empty picture, picture that
 * stops, loudness. `silent` skips the sound checks (a draft without voice).
 */
export async function checkVideo(
  file: string,
  expectedSeconds: number,
  opts: { silent?: boolean; signal?: AbortSignal } = {},
): Promise<VideoCheck[]> {
  const { signal } = opts;
  const ff = (args: string[]) =>
    run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, ...args, '-f', 'null', '-'], { signal });
  // Body = without the caption band.
  const body = 'crop=iw:ih*0.7:0:0,scale=270:-1';
  const [probe, levels, freeze, audio] = await Promise.all([
    run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], {
      signal,
    }),
    ff([
      '-vf',
      `fps=4,${body},signalstats,metadata=print:key=lavfi.signalstats.YMAX:file=-`,
      '-an',
    ]),
    ff(['-an', '-vf', `${body},freezedetect=n=0.0015:d=1.5`]),
    opts.silent ? '' : ff(['-vn', '-af', 'ebur128=peak=true']),
  ]);
  const info = JSON.parse(probe) as {
    format: { duration: string };
    streams: { codec_type: string; width?: number; height?: number }[];
  };
  const seconds = Number(info.format.duration);
  const video = info.streams.find((s) => s.codec_type === 'video');
  const max = [...levels.matchAll(/YMAX=(\d+)/g)].map((m) => Number(m[1]));
  // Nothing brighter than the backdrop means an empty picture.
  const empty = max.filter((v) => v < 90).length / 4;
  const frozen = [...freeze.matchAll(/freeze_duration: ([\d.]+)/g)].map((m) => Number(m[1]));

  const checks: VideoCheck[] = [
    {
      name: 'Formato',
      ok: video?.width === 1080 && video.height === 1920,
      detail: `${video?.width}x${video?.height}`,
    },
    {
      name: 'Duração',
      ok: Math.abs(seconds - expectedSeconds) < 0.25,
      detail: `${seconds.toFixed(1)} s`,
    },
    {
      name: 'Tela vazia',
      ok: max.length > 0 && empty <= 0.5,
      detail: empty ? `${empty.toFixed(2)} s` : 'nenhuma',
    },
    {
      name: 'Imagem parada',
      ok: frozen.every((s) => s <= 2.5),
      detail: frozen.length ? `${frozen.map((s) => s.toFixed(1)).join(', ')} s` : 'nenhuma',
    },
  ];
  if (!opts.silent) {
    const summary = audio.slice(audio.lastIndexOf('Summary'));
    const loudness = Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec(summary)?.[1]);
    const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]);
    checks.push(
      { name: 'Volume', ok: loudness > -16 && loudness < -12, detail: `${loudness} LUFS` },
      { name: 'Pico', ok: peak <= -0.5, detail: `${peak} dBFS` },
    );
  }
  return checks;
}
