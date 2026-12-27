import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT_MONO, FONT_TITLE } from "../theme";
import { Editor } from "./Editor";

export const VIS_TOP = 840;

export const useIn = (delay = 0, stiffness = 160) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 16, stiffness } });
};

export const Pop: React.FC<{ at?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ at = 0, children, style }) => {
  const p = useIn(at);
  return (
    <div style={{ opacity: p, transform: `translateY(${interpolate(p, [0, 1], [40, 0])}px) scale(${interpolate(p, [0, 1], [0.92, 1])})`, ...style }}>
      {children}
    </div>
  );
};

export const Vis: React.FC<{ children: React.ReactNode; gap?: number }> = ({ children, gap = 0 }) => (
  <div style={{ position: "absolute", left: 70, right: 70, top: VIS_TOP, height: 600, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap }}>
    {children}
  </div>
);

export const Big: React.FC<{ children: React.ReactNode; size?: number; color?: string; mono?: boolean; glow?: boolean }> = ({ children, size = 140, color = C.accent, mono, glow = true }) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        fontFamily: mono ? FONT_MONO : FONT_TITLE,
        fontWeight: 800,
        fontSize: size,
        lineHeight: 1.05,
        color,
        textAlign: "center",
        whiteSpace: "pre",
        textShadow: glow ? `0 0 ${30 + 15 * Math.sin(frame / 6)}px ${color}77` : undefined,
      }}
    >
      {children}
    </div>
  );
};

export const Label: React.FC<{ children: React.ReactNode; color?: string; size?: number }> = ({ children, color = C.text, size = 46 }) => (
  <div style={{ fontFamily: FONT_TITLE, fontWeight: 600, fontSize: size, color, textAlign: "center", lineHeight: 1.25 }}>{children}</div>
);

export const Chip: React.FC<{ children: React.ReactNode; color?: string; size?: number }> = ({ children, color = C.accent, size = 40 }) => (
  <div
    style={{
      padding: "18px 34px",
      borderRadius: 22,
      border: `3px solid ${color}`,
      background: `${color}22`,
      fontFamily: FONT_MONO,
      fontWeight: 700,
      fontSize: size,
      color: C.text,
      whiteSpace: "pre",
      textAlign: "center",
    }}
  >
    {children}
  </div>
);

/** Carimbo inclinado (ERRADO, REJEITADO...). */
export const Stamp: React.FC<{ at: number; text: string; color?: string }> = ({ at, text, color = C.red }) => {
  const p = useIn(at, 260);
  if (p <= 0.001) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: "50%",
        transform: `translate(-50%, -50%) rotate(-12deg) scale(${interpolate(p, [0, 1], [2.2, 1])})`,
        opacity: p,
        padding: "14px 40px",
        border: `8px solid ${color}`,
        borderRadius: 18,
        color,
        fontFamily: FONT_TITLE,
        fontWeight: 800,
        fontSize: 96,
        letterSpacing: 4,
        background: "rgba(7,11,10,0.85)",
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </div>
  );
};

/** Linha de comparação "expr → resultado". */
export const Row: React.FC<{ at: number; left: string; right: string; ok?: boolean; size?: number; rightColor?: string; width?: number }> = ({ at, left, right, ok = true, size = 46, rightColor, width = 900 }) => {
  const p = useIn(at);
  return (
    <div
      style={{
        opacity: p,
        transform: `translateX(${interpolate(p, [0, 1], [-60, 0])}px)`,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width,
        padding: "16px 32px",
        borderRadius: 18,
        background: "rgba(255,255,255,0.04)",
        border: `2px solid ${C.border}`,
        fontFamily: FONT_MONO,
        fontWeight: 700,
        fontSize: size,
        boxSizing: "border-box",
      }}
    >
      <span style={{ color: C.text, whiteSpace: "pre" }}>{left}</span>
      <span style={{ color: rightColor ?? (ok ? C.accent : C.red) }}>{right}</span>
    </div>
  );
};

export const HANDLE = "@nansentido";

export const CtaScene: React.FC<{ series: string; file: string }> = ({ series, file }) => (
  <>
    <Editor file={file} startAt={2} minLines={5} lines={[{ text: "// gostou?" }, { text: `follow("${HANDLE}");` }]} />
    <Vis>
      <Pop at={8}>
        <Big size={110}>{"SEGUE\nPRA MAIS"}</Big>
      </Pop>
      <Pop at={20}>
        <div style={{ marginTop: 30, fontFamily: FONT_MONO, fontSize: 44, color: C.text }}>{series}</div>
      </Pop>
    </Vis>
  </>
);
