import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT_MONO } from "../theme";

export type CodeLine = {
  text: string;
  /** Appears all at once (terminal output) instead of being typed. */
  instant?: boolean;
  /** Extra frames to wait before this line starts. */
  delay?: number;
  /** Override color for the whole line. */
  color?: string;
  /** Earliest frame (relative to the Editor's startAt) for this line. */
  at?: number;
};

export type Highlight = { line: number; from: number; to?: number };

type Tok = { t: string; c: string };

const RULES: [RegExp, string][] = [
  [/^(\/\/.*|#.*)/, C.comment],
  [/^"[^"]*"?/, C.string],
  [/^\$/, C.accent],
  [/^> /, C.accent],
  [/^'[^']*'?/, C.string],
  [/^✓/, C.accent],
  [/^\b(const|let|function|func|for|of|range|go|return|type|import|from|new|npm|npx)\b/, C.keyword],
  [/^\d+(\.\d+)?[a-z]*/, C.number],
  [/^[A-Za-z_]\w*(?=\()/, C.func],
  [/^[A-Z]\w*/, C.type],
  [/^[A-Za-z_@][\w@./-]*/, C.text],
  [/^\s+/, C.text],
  [/^[\[\]{}();,:=*.&<>+-]/, C.dim],
  // `u`: emoji (par de surrogates) fica num token só
  [/^./u, C.text],
];

const tokenize = (line: string): Tok[] => {
  const out: Tok[] = [];
  let rest = line;
  while (rest.length) {
    for (const [re, color] of RULES) {
      const m = rest.match(re);
      if (m && m[0].length) {
        out.push({ t: m[0], c: color });
        rest = rest.slice(m[0].length);
        break;
      }
    }
  }
  return out;
};

/** Frame (relative to typing start) at which each line begins, plus its typing length. */
export const lineSchedule = (lines: CodeLine[], fps: number, cps: number, pause = 6) => {
  let t = 0;
  return lines.map((l) => {
    t += l.delay ?? 0;
    const start = Math.max(t, l.at ?? 0);
    const len = l.instant ? 0 : Math.ceil((l.text.length / cps) * fps);
    t = start + len + pause;
    return { start, len };
  });
};

const HIGH_SURROGATE = /[\uD800-\uDBFF]$/;

export const Editor: React.FC<{
  file: string;
  lines: CodeLine[];
  startAt?: number;
  cps?: number;
  highlights?: (Highlight & { at: number })[];
  fontSize?: number;
  top?: number;
  minLines?: number;
  /** Landscape: fixed position/width instead of full-width. */
  left?: number;
  width?: number;
}> = ({ file, lines, startAt = 0, cps = 38, highlights = [], fontSize = 32, top = 300, minLines = 7, left, width }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sched = lineSchedule(lines, fps, cps);
  const f = frame - startAt;

  let cursorLine = -1;
  const shown = lines.map((l, i) => {
    const { start, len } = sched[i];
    if (f < start) return null;
    if (l.instant) {
      cursorLine = i;
      return l.text;
    }
    const n = len === 0 ? l.text.length : Math.floor(interpolate(f, [start, start + len], [0, l.text.length], { extrapolateRight: "clamp" }));
    cursorLine = i;
    const cut = l.text.slice(0, n);
    // não corta emoji no meio durante a digitação
    return HIGH_SURROGATE.test(cut) ? cut.slice(0, -1) : cut;
  });

  const blink = Math.floor(frame / 15) % 2 === 0;
  const lineH = fontSize * 1.7;
  const rows = Math.max(minLines, lines.length);

  const activeHl = highlights.filter((h) => frame >= h.at).slice(-1)[0];

  return (
    <div
      style={{
        position: "absolute",
        ...(width != null ? { left: left ?? 70, width } : { left: 70, right: 70 }),
        top,
        borderRadius: 26,
        background: C.window,
        border: `2px solid ${C.border}`,
        boxShadow: "0 40px 80px rgba(0,0,0,0.55)",
        overflow: "hidden",
        fontFamily: FONT_MONO,
      }}
    >
      <div style={{ height: 64, background: C.windowBar, display: "flex", alignItems: "center", padding: "0 28px", position: "relative" }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ width: 18, height: 18, borderRadius: 9, background: "#3a3d42", marginRight: 12 }} />
        ))}
        <div style={{ position: "absolute", left: 0, right: 0, textAlign: "center", color: C.dim, fontSize: 24 }}>{file}</div>
      </div>
      <div style={{ padding: "26px 0 30px", position: "relative" }}>
        {activeHl && shown[activeHl.line] !== null ? (
          <div
            style={{
              position: "absolute",
              left: 14,
              right: 14,
              top: 26 + activeHl.line * lineH,
              height: lineH,
              borderRadius: 10,
              background: C.accentSoft,
              boxShadow: `0 0 ${interpolate(frame - activeHl.at, [0, 8, 20], [30, 18, 0], { extrapolateRight: "clamp" })}px ${C.accent}`,
            }}
          />
        ) : null}
        {Array.from({ length: rows }).map((_, i) => {
          const text = shown[i];
          const line = lines[i];
          return (
            <div key={i} style={{ height: lineH, display: "flex", alignItems: "center", fontSize, whiteSpace: "pre", position: "relative" }}>
              <span style={{ width: 92, textAlign: "right", paddingRight: 34, color: "#4b5157", flexShrink: 0 }}>{i + 1}</span>
              {text != null
                ? (line?.color ? [{ t: text, c: line.color }] : tokenize(text)).map((tk, j) => (
                    <span key={j} style={{ color: tk.c }}>
                      {tk.t}
                    </span>
                  ))
                : null}
              {i === cursorLine && blink ? (
                <span style={{ display: "inline-block", width: fontSize * 0.55, height: fontSize * 1.15, background: C.accent, marginLeft: 2 }} />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};
