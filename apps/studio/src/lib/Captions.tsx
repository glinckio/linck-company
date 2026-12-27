import { useCurrentFrame, useVideoConfig } from 'remotion';
import { enter, mixColor } from './motion.ts';
import { FONT, INK } from './theme.ts';
import { captionLines, type Word } from './words.ts';

/** Sentence-case captions on one steady line. `paper` 0..1 adapts them to a light picture. */
export const Captions: React.FC<{ words: readonly Word[]; paper?: number; top?: number }> = ({
  words,
  paper = 0,
  // Below ~1540 the Shorts player draws its own buttons and title.
  top = 1400,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lines = captionLines(words);
  const t = frame / fps;
  const i = lines.findIndex((l, n) => {
    const end = Math.min(lines[n + 1]?.[0]?.start ?? 1e9, (l.at(-1)?.end ?? 0) + 0.5);
    return t >= (l[0]?.start ?? 0) && t < end;
  });
  const line = lines[i];
  if (!line) return null;
  const p = enter(frame, Math.round((line[0]?.start ?? 0) * fps), 5);
  const plain = mixColor(INK.text, INK.print, paper);
  const spoken = mixColor(INK.lime, INK.printAccent, paper);
  return (
    <div
      style={{
        position: 'absolute',
        left: 70,
        right: 70,
        top: top + (1 - p) * 14,
        opacity: p,
        textAlign: 'center',
        fontFamily: FONT.title,
        fontWeight: 800,
        fontSize: 64,
        lineHeight: 1.2,
        textShadow: paper > 0.5 ? 'none' : '0 4px 22px rgba(0,0,0,0.85)',
      }}
    >
      {line.map((w, n) => (
        <span key={w.start} style={{ color: t >= w.start && t < w.end + 0.05 ? spoken : plain }}>
          {w.text}
          {n < line.length - 1 ? ' ' : ''}
        </span>
      ))}
    </div>
  );
};
