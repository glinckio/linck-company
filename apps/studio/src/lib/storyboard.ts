/**
 * The storyboard comes before the picture (ADR-0025): each shot says what it teaches and what
 * moves. `problems` is the automatic gate against slideshow-like videos.
 */
export const SHOT_KINDS = [
  'code',
  'terminal',
  'metaphor',
  'data-structure',
  'comparison',
  'interface',
  'chart',
  'signature',
  'brand',
] as const;
export type ShotKind = (typeof SHOT_KINDS)[number];

export interface Shot {
  id: string;
  kind: ShotKind;
  /** Seconds. */
  from: number;
  to: number;
  /** What the viewer understands by looking, with the sound off. */
  teaches: string;
  /** What moves and why. */
  moves: string;
}

export function problems(shots: readonly Shot[], duration: number): string[] {
  const out: string[] = [];
  const first = shots[0];
  if (!first) return ['storyboard vazio'];
  if (first.from > 0) out.push('o vídeo começa sem cena');
  shots.forEach((s, i) => {
    const next = shots[i + 1];
    if (s.to <= s.from) out.push(`${s.id}: duração inválida`);
    if (next && next.from - s.to > 0.05) out.push(`${s.id} → ${next.id}: buraco sem cena`);
    if (next && next.kind === s.kind) out.push(`${s.id} → ${next.id}: mesmo tipo em seguida`);
    if (s.to - s.from > 8) out.push(`${s.id}: mais de 8 s na mesma cena`);
    if (!s.teaches.trim() || !s.moves.trim()) out.push(`${s.id}: falta o que ensina ou o que move`);
  });
  if ((shots.at(-1)?.to ?? 0) < duration - 0.1) out.push('o vídeo termina sem cena');
  const kinds = new Set(shots.map((s) => s.kind));
  if (kinds.size < Math.min(4, shots.length)) out.push('poucos tipos de cena diferentes');
  if (!kinds.has('signature')) out.push('falta a cena exclusiva deste assunto');
  return out;
}
