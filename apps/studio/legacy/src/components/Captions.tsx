import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT_MONO, FONT_TITLE } from "../theme";

export type Word = { text: string; start: number; end: number }; // frames, absolute

/** Spread caption words over [from, to] proportionally to their length. */
export const estimateWords = (caption: string, from: number, to: number): Word[] => {
  const words = caption.split(/\s+/).filter(Boolean);
  const weights = words.map((w) => w.length + 2 + (/[.,?!:]$/.test(w) ? 5 : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  let t = from;
  return words.map((w, i) => {
    const d = ((to - from) * weights[i]) / total;
    const word = { text: w, start: t, end: t + d };
    t += d;
    return word;
  });
};

/** Group words into short on-screen chunks (max 3 words, break on punctuation). */
const chunk = (words: Word[]) => {
  const out: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    cur.push(w);
    if (cur.length >= 3 || /[.,?!:]$/.test(w.text)) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out;
};

export const Captions: React.FC<{ words: Word[]; top?: number; size?: number }> = ({ words, top = 1540, size = 66 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const chunks = chunk(words);
  const idx = chunks.findIndex((c, i) => frame >= c[0].start && frame < (chunks[i + 1]?.[0].start ?? c[c.length - 1].end + 15));
  if (idx < 0) return null;
  const cur = chunks[idx];
  const pop = spring({ frame: frame - cur[0].start, fps, config: { damping: 14, stiffness: 220 } });

  return (
    <div style={{ position: "absolute", left: 60, right: 60, top, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          fontFamily: FONT_TITLE,
          fontWeight: 800,
          fontSize: size,
          lineHeight: 1.15,
          textAlign: "center",
          textTransform: "uppercase",
          transform: `scale(${interpolate(pop, [0, 1], [0.85, 1])})`,
          opacity: pop,
          WebkitTextStroke: "10px #000",
          paintOrder: "stroke fill",
          textShadow: "0 6px 18px rgba(0,0,0,0.6)",
        }}
      >
        {cur.map((w, i) => (
          <span key={i} style={{ color: frame >= w.start && frame < w.end + 2 ? C.accent : "#fff", fontFamily: /[=!\[\]{}<>]/.test(w.text) ? FONT_MONO : undefined }}>
            {w.text.replace(/[,]$/, "")}
            {i < cur.length - 1 ? " " : ""}
          </span>
        ))}
      </div>
    </div>
  );
};
