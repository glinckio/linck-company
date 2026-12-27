import type { ChannelVideo } from './insights.ts';

const DAY = 86_400_000;
/** A video needs a few days before its views say anything. */
const MATURE_DAYS = 3;
/** Below this many views, "how much was watched" is one or two people. */
const ENOUGH_VIEWS = 50;
const ENOUGH_VIDEOS = 5;

const median = (list: readonly number[]) => {
  const s = [...list].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] ?? 0) : Math.round(((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2);
};
const n = (v: number) => v.toLocaleString('pt-BR');
const names = (list: readonly ChannelVideo[]) => list.map((v) => `“${v.title}”`).join(', ');

/**
 * What the channel's own numbers show, in plain sentences: read by the director and by whoever
 * chooses the next subject. Arithmetic only, no AI, and it says when the sample is too small.
 */
export function lessonsFrom(videos: readonly ChannelVideo[], now: number): string[] {
  const known = videos
    .filter(
      (v) => v.privacy === 'public' && now - Date.parse(v.publishedAt ?? '') >= MATURE_DAYS * DAY,
    )
    .sort((a, b) => b.views - a.views);
  if (known.length < ENOUGH_VIDEOS) {
    return [
      `Ainda há poucos vídeos com ${MATURE_DAYS} dias ou mais (${known.length}) para tirar conclusões.`,
    ];
  }
  const out: string[] = [];
  const middle = median(known.map((v) => v.views));
  out.push(`Um vídeo típico do canal tem ${n(middle)} visualizações (${known.length} vídeos).`);
  const best = known.filter((v) => v.views >= Math.max(ENOUGH_VIEWS, middle * 1.5)).slice(0, 3);
  if (best.length > 0) out.push(`Bem acima disso: ${names(best)}.`);
  const weak = known.filter((v) => v.views < middle * 0.25).slice(-3);
  if (weak.length > 0) out.push(`Bem abaixo: ${names(weak)}.`);

  const held = known
    .filter((v) => v.views >= ENOUGH_VIEWS && v.watchedPercent !== null)
    .sort((a, b) => (b.watchedPercent ?? 0) - (a.watchedPercent ?? 0));
  const [top, last] = [held[0], held.at(-1)];
  if (top && last && held.length >= 3) {
    out.push(
      `Quem mais segurou o público: “${top.title}” (${Math.round(top.watchedPercent ?? 0)}% assistido). ` +
        `Quem menos segurou: “${last.title}” (${Math.round(last.watchedPercent ?? 0)}%).`,
    );
  }
  const fans = known.reduce<ChannelVideo | null>(
    (a, v) => ((v.subscribers ?? 0) > (a?.subscribers ?? 0) ? v : a),
    null,
  );
  if (fans) out.push(`Trouxe mais inscritos: “${fans.title}” (+${fans.subscribers}).`);

  const recent = [...known]
    .sort((a, b) => Date.parse(b.publishedAt ?? '') - Date.parse(a.publishedAt ?? ''))
    .map((v) => v.views);
  if (recent.length >= 6) {
    const [fresh, older] = [median(recent.slice(0, 3)), median(recent.slice(3))];
    if (fresh < older * 0.5) {
      out.push(`Os 3 últimos vídeos caíram: ${n(fresh)} visualizações, contra ${n(older)} antes.`);
    } else if (fresh > older * 1.5) {
      out.push(`Os 3 últimos vídeos subiram: ${n(fresh)} visualizações, contra ${n(older)} antes.`);
    }
  }
  if (known.length < 20) out.push('A amostra é pequena: são pistas, não regras.');
  return out;
}
