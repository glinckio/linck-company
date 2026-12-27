// Peças de layout e visuais para os vídeos longos (1920x1080).
import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Editor, type CodeLine } from "../components/Editor";
import { useIn } from "../components/kit";
import { C, FONT_MONO, FONT_TITLE } from "../theme";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Editor à esquerda. */
export const Ed: React.FC<{ file: string; lines: CodeLine[]; minLines?: number; fontSize?: number }> = ({ file, lines, minLines = 9, fontSize = 27 }) => (
  <Editor file={file} lines={lines} left={80} width={860} top={170} fontSize={fontSize} minLines={minLines} cps={42} />
);

/** Área visual à direita (quando tem editor). */
export const Side: React.FC<{ children: React.ReactNode; gap?: number }> = ({ children, gap = 26 }) => (
  <div style={{ position: "absolute", left: 1000, width: 840, top: 150, height: 720, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap }}>
    {children}
  </div>
);

/** Área visual em tela cheia (sem editor). */
export const Full: React.FC<{ children: React.ReactNode; gap?: number; row?: boolean }> = ({ children, gap = 30, row }) => (
  <div
    style={{
      position: "absolute",
      left: 100,
      right: 100,
      top: 150,
      height: 720,
      display: "flex",
      flexDirection: row ? "row" : "column",
      alignItems: "center",
      justifyContent: "center",
      gap,
    }}
  >
    {children}
  </div>
);

/** Caixa de diagrama. */
export const Box: React.FC<{ children: React.ReactNode; color?: string; width?: number; size?: number; style?: React.CSSProperties }> = ({ children, color = C.accent, width, size = 40, style }) => (
  <div
    style={{
      width,
      padding: "22px 30px",
      borderRadius: 22,
      border: `3px solid ${color}`,
      background: `${color}1c`,
      fontFamily: FONT_TITLE,
      fontWeight: 700,
      fontSize: size,
      color: C.text,
      textAlign: "center",
      boxSizing: "border-box",
      whiteSpace: "pre-line",
      ...style,
    }}
  >
    {children}
  </div>
);

/** Fluxo horizontal: caixas que entram em sequência, com setas. */
export const Flow: React.FC<{ steps: { label: string; at: number; color?: string }[]; size?: number; width?: number }> = ({ steps, size = 36, width = 300 }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      {steps.map((s, i) => {
        const p = spring({ frame: frame - s.at, fps: 30, config: { damping: 15, stiffness: 170 } });
        return (
          <React.Fragment key={i}>
            {i > 0 ? <div style={{ fontFamily: FONT_MONO, fontSize: 52, color: C.dim, opacity: p }}>→</div> : null}
            <div style={{ opacity: p, transform: `translateY(${interpolate(p, [0, 1], [30, 0])}px)` }}>
              <Box color={s.color} width={width} size={size}>
                {s.label}
              </Box>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

/** Barras horizontais que crescem. */
export const HBars: React.FC<{ bars: { label: string; value: number; at: number; color?: string; text?: string }[]; max: number; width?: number; labelW?: number; size?: number }> = ({
  bars,
  max,
  width = 820,
  labelW = 220,
  size = 38,
}) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ width, display: "flex", flexDirection: "column", gap: 26 }}>
      {bars.map((b, i) => {
        const t = interpolate(frame, [b.at, b.at + 30], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
        const col = b.color ?? C.accent;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, opacity: interpolate(frame, [b.at - 2, b.at + 6], [0, 1], clamp) }}>
            <div style={{ width: labelW, textAlign: "right", fontFamily: FONT_TITLE, fontWeight: 700, fontSize: size, color: C.text, flexShrink: 0 }}>{b.label}</div>
            <div style={{ flex: 1, height: 64, position: "relative" }}>
              <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${(b.value / max) * 78 * t}%`, minWidth: 6, background: col, borderRadius: 12, boxShadow: `0 0 26px ${col}55` }} />
              <div
                style={{
                  position: "absolute",
                  left: `calc(${(b.value / max) * 78 * t}% + 16px)`,
                  top: "50%",
                  transform: "translateY(-50%)",
                  fontFamily: FONT_MONO,
                  fontWeight: 800,
                  fontSize: size + 4,
                  color: col,
                  whiteSpace: "nowrap",
                }}
              >
                {b.text ?? Math.round(b.value * t).toLocaleString("pt-BR")}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** Grade de quadradinhos: `bad` deles ficam vermelhos a partir de `badAt`. */
export const Squares: React.FC<{ n: number; bad: number; at: number; badAt: number; cols?: number; cell?: number }> = ({ n, bad, at, badAt, cols = 10, cell = 58 }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${cell}px)`, gap: 12 }}>
      {Array.from({ length: n }).map((_, i) => {
        const p = interpolate(frame, [at + i * 0.8, at + i * 0.8 + 8], [0, 1], clamp);
        const isBad = i < bad && frame >= badAt + i * 0.6;
        return (
          <div
            key={i}
            style={{
              width: cell,
              height: cell,
              borderRadius: 12,
              opacity: p,
              transform: `scale(${p})`,
              background: isBad ? `${C.red}cc` : i >= bad && frame >= badAt ? C.accent : "rgba(255,255,255,0.14)",
              boxShadow: i >= bad && frame >= badAt ? `0 0 24px ${C.accent}` : undefined,
            }}
          />
        );
      })}
    </div>
  );
};

/** Faixas salariais num eixo (mil US$). */
export const RangeChart: React.FC<{ rows: { label: string; min: number; max: number; at: number; color?: string }[]; lo: number; hi: number; width?: number }> = ({ rows, lo, hi, width = 1500 }) => {
  const frame = useCurrentFrame();
  const labelW = 330;
  const track = width - labelW - 30;
  const x = (v: number) => ((v - lo) / (hi - lo)) * track;
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += 50) ticks.push(v);
  return (
    <div style={{ width, position: "relative" }}>
      {rows.map((r, i) => {
        const t = interpolate(frame, [r.at, r.at + 24], [0, 1], { ...clamp, easing: (q) => 1 - Math.pow(1 - q, 3) });
        const col = r.color ?? C.accent;
        const mid = (r.min + r.max) / 2;
        const a = mid + (r.min - mid) * t;
        const b = mid + (r.max - mid) * t;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", height: 130, opacity: interpolate(frame, [r.at - 2, r.at + 6], [0, 1], clamp) }}>
            <div style={{ width: labelW, paddingRight: 30, textAlign: "right", fontFamily: FONT_TITLE, fontWeight: 700, fontSize: 42, color: C.text, boxSizing: "border-box" }}>{r.label}</div>
            <div style={{ position: "relative", width: track, height: 130 }}>
              <div style={{ position: "absolute", left: x(a), width: x(b) - x(a), top: 45, height: 40, borderRadius: 20, background: col, boxShadow: `0 0 30px ${col}66` }} />
              <div style={{ position: "absolute", left: x(a), top: 0, transform: "translateX(-50%)", fontFamily: FONT_MONO, fontWeight: 800, fontSize: 32, color: col, opacity: t }}>{`${r.min}k`}</div>
              <div style={{ position: "absolute", left: x(b), top: 0, transform: "translateX(-50%)", fontFamily: FONT_MONO, fontWeight: 800, fontSize: 32, color: col, opacity: t }}>{`${r.max}k`}</div>
            </div>
          </div>
        );
      })}
      <div style={{ position: "relative", marginLeft: labelW, width: track, height: 50, borderTop: `2px solid ${C.border}` }}>
        {ticks.map((v) => (
          <div key={v} style={{ position: "absolute", left: x(v), top: 10, transform: "translateX(-50%)", fontFamily: FONT_MONO, fontSize: 26, color: C.dim }}>
            {`$${v}k`}
          </div>
        ))}
      </div>
    </div>
  );
};

/** Item numerado grande (ex: "1. programar bem"). */
export const Numbered: React.FC<{ n: number; text: string; at?: number; size?: number }> = ({ n, text, at = 0, size = 76 }) => {
  const p = useIn(at);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 26, opacity: p, transform: `translateY(${interpolate(p, [0, 1], [30, 0])}px)` }}>
      <div
        style={{
          width: size * 1.35,
          height: size * 1.35,
          borderRadius: size,
          background: C.accent,
          color: C.bg,
          fontFamily: FONT_MONO,
          fontWeight: 800,
          fontSize: size * 0.8,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 0 40px ${C.accent}77`,
        }}
      >
        {n}
      </div>
      <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: size, color: C.text, whiteSpace: "nowrap" }}>{text}</div>
    </div>
  );
};

/** Ponto que se move de A até B (ex: FDE indo pro cliente). */
export const Mover: React.FC<{ at: number; from: [number, number]; to: [number, number]; children: React.ReactNode; dur?: number }> = ({ at, from, to, children, dur = 30 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = spring({ frame: frame - at, fps, config: { damping: 20, stiffness: 80 }, durationInFrames: dur });
  return (
    <div style={{ position: "absolute", left: interpolate(t, [0, 1], [from[0], to[0]]), top: interpolate(t, [0, 1], [from[1], to[1]]), transform: "translate(-50%,-50%)" }}>{children}</div>
  );
};

/** Bolinha de pessoa com rótulo. */
export const Person: React.FC<{ label: string; color?: string; emoji?: string }> = ({ label, color = C.accent, emoji = "🧑" }) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
    <div
      style={{
        width: 96,
        height: 96,
        borderRadius: 48,
        border: `4px solid ${color}`,
        background: `${color}26`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 52,
        boxShadow: `0 0 30px ${color}55`,
      }}
    >
      {emoji}
    </div>
    <div style={{ marginTop: 8, fontFamily: FONT_MONO, fontWeight: 700, fontSize: 30, color }}>{label}</div>
  </div>
);
