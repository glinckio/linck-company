// Componentes visuais da série "IA por dentro".
import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { CtaScene, useIn } from "../components/kit";
import type { SceneProps } from "../components/ReelVideo";
import { C, FONT_MONO, FONT_TITLE } from "../theme";

export const SERIES = "#IAporDentro";
export const IaCta: React.FC<SceneProps> = () => <CtaScene series={SERIES} file="proximo.md" />;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Fichas de tokens que entram uma a uma. */
export const TokenChips: React.FC<{ tokens: string[]; at: number; stagger?: number; hl?: (i: number, f: number) => string | null; size?: number; labels?: (string | null)[] }> = ({
  tokens,
  at,
  stagger = 5,
  hl,
  size = 52,
  labels,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const colors = [C.accent, C.func, C.number, C.keyword, C.type, C.string];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center", maxWidth: 940 }}>
      {tokens.map((t, i) => {
        const p = spring({ frame: frame - at - i * stagger, fps, config: { damping: 14, stiffness: 200 } });
        const col = hl?.(i, frame) ?? colors[i % colors.length];
        return (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", opacity: p, transform: `translateY(${interpolate(p, [0, 1], [30, 0])}px)` }}>
            <div
              style={{
                padding: "14px 20px",
                borderRadius: 16,
                border: `3px solid ${col}`,
                background: `${col}26`,
                fontFamily: FONT_MONO,
                fontWeight: 700,
                fontSize: size,
                color: C.text,
                whiteSpace: "pre",
                boxShadow: `0 0 20px ${col}44`,
              }}
            >
              {t.replace(/ /g, "·")}
            </div>
            {labels?.[i] ? <div style={{ marginTop: 8, fontFamily: FONT_MONO, fontSize: 30, color: C.dim }}>{labels[i]}</div> : null}
          </div>
        );
      })}
    </div>
  );
};

/** Barras de probabilidade do próximo token. Anima de `from` para `values` a partir de `at`. */
export const ProbBars: React.FC<{
  labels: string[];
  values: number[];
  from?: number[];
  at: number;
  pickAt?: number;
  pick?: number;
  spinAt?: number; // "sorteio": destaque pulando entre as barras
  title?: string;
}> = ({ labels, values, from, at, pickAt = 1e9, pick = 0, spinAt = 1e9, title }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [at, at + 20], [0, 1], clamp);
  const cur = values.map((v, i) => (from ? from[i] + (v - from[i]) * t : v * t));
  let spinIdx = -1;
  if (frame >= spinAt && frame < spinAt + 45) spinIdx = Math.floor((frame - spinAt) / 4) % labels.length;
  return (
    <div style={{ width: 900 }}>
      {title ? <div style={{ fontFamily: FONT_MONO, fontSize: 38, color: C.dim, marginBottom: 18, textAlign: "center" }}>{title}</div> : null}
      {labels.map((l, i) => {
        const picked = (frame >= pickAt && i === pick) || i === spinIdx;
        return (
          <div key={l} style={{ display: "flex", alignItems: "center", gap: 20, marginBottom: 18 }}>
            <div style={{ width: 210, textAlign: "right", fontFamily: FONT_MONO, fontWeight: 700, fontSize: 44, color: picked ? C.accent : C.text, whiteSpace: "pre" }}>{l}</div>
            <div style={{ flex: 1, height: 58, borderRadius: 14, background: "rgba(255,255,255,0.05)", position: "relative", overflow: "hidden", border: picked ? `3px solid ${C.accent}` : "3px solid transparent" }}>
              <div style={{ position: "absolute", inset: 0, width: `${cur[i]}%`, background: picked ? C.accent : i === 0 ? `${C.accent}aa` : "rgba(255,255,255,0.28)", borderRadius: 12 }} />
            </div>
            <div style={{ width: 120, fontFamily: FONT_MONO, fontWeight: 700, fontSize: 40, color: C.text }}>{Math.round(cur[i])}%</div>
          </div>
        );
      })}
    </div>
  );
};

/** Contador animado. */
export const Counter: React.FC<{ at: number; to: number; dur?: number; suffix?: string; label?: string; size?: number }> = ({ at, to, dur = 40, suffix = "", label, size = 130 }) => {
  const frame = useCurrentFrame();
  const v = Math.round(interpolate(frame, [at, at + dur], [0, to], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) }));
  const p = useIn(at);
  return (
    <div style={{ textAlign: "center", opacity: p }}>
      <div style={{ fontFamily: FONT_MONO, fontWeight: 800, fontSize: size, color: C.accent, textShadow: `0 0 30px ${C.accent}66` }}>
        {v.toLocaleString("pt-BR")}
        {suffix}
      </div>
      {label ? <div style={{ fontFamily: FONT_TITLE, fontWeight: 600, fontSize: 44, color: C.dim }}>{label}</div> : null}
    </div>
  );
};

/** Loop do agente: 3 nós em círculo, nó ativo destacado. */
export const AgentLoop: React.FC<{ at: number; activeAt: number[]; spinFrom?: number; laps?: number }> = ({ at, activeAt, spinFrom = 1e9, laps }) => {
  const frame = useCurrentFrame();
  const p = useIn(at);
  const nodes = ["🧠 pensa", "🛠 usa ferramenta", "👀 lê resultado"];
  let active = -1;
  activeAt.forEach((a, i) => frame >= a && (active = i));
  if (frame >= spinFrom) active = Math.floor((frame - spinFrom) / 10) % 3;
  const R = 230;
  const cx = 470, cy = 290;
  const pos = nodes.map((_, i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
    return [cx + R * Math.cos(ang), cy + R * Math.sin(ang)];
  });
  return (
    <div style={{ position: "relative", width: 940, height: 580, opacity: p }}>
      <svg width={940} height={580} style={{ position: "absolute", inset: 0 }}>
        <circle cx={cx} cy={cy} r={R} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth={6} strokeDasharray="18 14" strokeDashoffset={-frame * 2} />
      </svg>
      {nodes.map((n, i) => {
        const on = i === active;
        return (
          <div
            key={n}
            style={{
              position: "absolute",
              left: pos[i][0],
              top: pos[i][1],
              transform: `translate(-50%, -50%) scale(${on ? 1.08 : 1})`,
              padding: "20px 30px",
              borderRadius: 24,
              border: `3px solid ${on ? C.accent : "rgba(255,255,255,0.2)"}`,
              background: on ? C.accentSoft : C.window,
              boxShadow: on ? `0 0 40px ${C.accent}88` : "0 10px 30px rgba(0,0,0,0.5)",
              fontFamily: FONT_TITLE,
              fontWeight: 700,
              fontSize: 40,
              color: C.text,
              whiteSpace: "nowrap",
            }}
          >
            {n}
          </div>
        );
      })}
      {laps != null ? (
        <div style={{ position: "absolute", left: cx, top: cy, transform: "translate(-50%,-50%)", fontFamily: FONT_MONO, fontWeight: 800, fontSize: 56, color: C.accent }}>
          {frame >= spinFrom ? `volta ${Math.min(laps, 1 + Math.floor((frame - spinFrom) / 30))}` : "loop"}
        </div>
      ) : (
        <div style={{ position: "absolute", left: cx, top: cy, transform: "translate(-50%,-50%)", fontFamily: FONT_MONO, fontWeight: 800, fontSize: 56, color: C.dim }}>loop</div>
      )}
    </div>
  );
};

/** Lista de mensagens de chat dentro de uma "janela". */
export const ChatStack: React.FC<{
  at: number;
  n?: number;
  fadeOldAt?: number;
  scanAt?: number;
  cutAt?: number;
  windowAt?: number;
}> = ({ at, n = 9, fadeOldAt = 1e9, scanAt = 1e9, cutAt = 1e9, windowAt = 1e9 }) => {
  const frame = useCurrentFrame();
  const widths = [520, 700, 420, 620, 560, 380, 660, 500, 600, 450, 640];
  const H = 50, G = 14;
  const scanY = interpolate(frame, [scanAt, scanAt + 45], [0, n * (H + G)], clamp);
  return (
    <div style={{ position: "relative", width: 900, height: n * (H + G) + 20 }}>
      {Array.from({ length: n }).map((_, i) => {
        const p = interpolate(frame, [at + i * 4, at + i * 4 + 8], [0, 1], clamp);
        const me = i % 2 === 0;
        const old = i < 3;
        const faded = old && frame >= fadeOldAt ? interpolate(frame, [fadeOldAt, fadeOldAt + 20], [1, 0.25], clamp) : 1;
        const cut = old && frame >= cutAt;
        const scanned = frame >= scanAt && scanY > i * (H + G);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              top: i * (H + G),
              left: me ? 0 : undefined,
              right: me ? undefined : 0,
              width: widths[i % widths.length],
              height: H,
              borderRadius: 18,
              background: cut ? `${C.red}33` : me ? "rgba(255,255,255,0.10)" : `${C.accent}33`,
              border: `2px solid ${cut ? C.red : scanned && frame < scanAt + 60 ? C.accent : "transparent"}`,
              opacity: p * faded,
              transform: cut ? `translateX(${me ? -40 : 40}px)` : undefined,
            }}
          />
        );
      })}
      {frame >= windowAt ? (
        <div
          style={{
            position: "absolute",
            left: -16,
            right: -16,
            top: 3 * (H + G) - 10,
            bottom: 0,
            border: `4px solid ${C.accent}`,
            borderRadius: 22,
            boxShadow: `0 0 30px ${C.accent}55`,
            opacity: interpolate(frame, [windowAt, windowAt + 10], [0, 1], clamp),
          }}
        >
          <div style={{ position: "absolute", top: -50, right: 10, fontFamily: FONT_MONO, fontSize: 32, color: C.accent }}>janela de contexto</div>
        </div>
      ) : null}
    </div>
  );
};

/** Mapa 2D de embeddings: pontos com rótulos, clusters, consulta. */
export type Dot = { x: number; y: number; label: string; group: number };
export const EmbedMap: React.FC<{ dots: Dot[]; at: number; hlGroupAt?: number; hlGroup?: number; queryAt?: number; query?: { x: number; y: number; label: string }; radiusAt?: number }> = ({
  dots,
  at,
  hlGroupAt = 1e9,
  hlGroup = 0,
  queryAt = 1e9,
  query,
  radiusAt = 1e9,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const W = 940, H = 560;
  const rad = spring({ frame: frame - radiusAt, fps, config: { damping: 18 } }) * 210;
  return (
    <div style={{ position: "relative", width: W, height: H, borderRadius: 24, border: `2px solid ${C.border}`, background: "rgba(255,255,255,0.02)", overflow: "hidden" }}>
      {dots.map((d, i) => {
        const p = spring({ frame: frame - at - i * 3, fps, config: { damping: 14 } });
        const hl = frame >= hlGroupAt && d.group === hlGroup;
        const near = query && frame >= radiusAt && Math.hypot(d.x - query.x, d.y - query.y) * 1 <= rad;
        const col = hl || near ? C.accent : d.group === 0 ? C.func : C.number;
        return (
          <div key={i} style={{ position: "absolute", left: d.x, top: d.y, transform: `translate(-50%,-50%) scale(${p})` }}>
            <div style={{ width: 26, height: 26, borderRadius: 13, background: col, boxShadow: hl || near ? `0 0 24px ${C.accent}` : "none", margin: "0 auto" }} />
            <div style={{ marginTop: 6, fontFamily: FONT_MONO, fontSize: 26, color: hl || near ? C.text : C.dim, whiteSpace: "nowrap", textAlign: "center" }}>{d.label}</div>
          </div>
        );
      })}
      {query && frame >= queryAt ? (
        <>
          <div
            style={{
              position: "absolute",
              left: query.x - rad,
              top: query.y - rad,
              width: rad * 2,
              height: rad * 2,
              borderRadius: "50%",
              border: `3px dashed ${C.accent}`,
              background: `${C.accent}10`,
            }}
          />
          <div style={{ position: "absolute", left: query.x, top: query.y, transform: `translate(-50%,-50%) scale(${spring({ frame: frame - queryAt, fps })})`, fontSize: 54 }}>⭐</div>
          <div style={{ position: "absolute", left: query.x, top: query.y + 38, transform: "translateX(-50%)", fontFamily: FONT_MONO, fontWeight: 700, fontSize: 28, color: "#ffd166", whiteSpace: "nowrap" }}>
            {query.label}
          </div>
        </>
      ) : null}
    </div>
  );
};

/** Linha do tempo com data de corte. */
export const CutoffTimeline: React.FC<{ at: number; cutAt: number; afterAt: number }> = ({ at, cutAt, afterAt }) => {
  const frame = useCurrentFrame();
  const draw = interpolate(frame, [at, at + 25], [0, 1], clamp);
  const cutX = 560;
  const after = interpolate(frame, [afterAt, afterAt + 15], [0, 1], clamp);
  const cutP = interpolate(frame, [cutAt, cutAt + 10], [0, 1], clamp);
  return (
    <div style={{ position: "relative", width: 940, height: 300 }}>
      <div style={{ position: "absolute", left: 20, top: 150, height: 10, width: (cutX - 20) * draw, background: C.accent, borderRadius: 5, boxShadow: `0 0 20px ${C.accent}` }} />
      <div style={{ position: "absolute", left: cutX, top: 150, height: 10, width: 360 * after, background: "rgba(255,255,255,0.15)", borderRadius: 5 }} />
      <div style={{ position: "absolute", left: 40, top: 190, fontFamily: FONT_TITLE, fontWeight: 600, fontSize: 38, color: C.text, opacity: draw }}>o que ela leu ✓</div>
      <div style={{ position: "absolute", left: cutX + 40, top: 190, fontFamily: FONT_TITLE, fontWeight: 600, fontSize: 38, color: C.dim, opacity: after }}>não viu 🙈</div>
      <div style={{ position: "absolute", left: cutX - 4, top: 60, width: 8, height: 190, background: C.red, transform: `scaleY(${cutP})`, transformOrigin: "bottom", borderRadius: 4, boxShadow: `0 0 20px ${C.red}` }} />
      <div style={{ position: "absolute", left: cutX, top: 10, transform: "translateX(-50%)", fontFamily: FONT_MONO, fontWeight: 700, fontSize: 38, color: C.red, opacity: cutP, whiteSpace: "nowrap" }}>✂ data de corte</div>
    </div>
  );
};

/** Barras de atenção ao longo de um texto longo (formato U). */
export const AttentionU: React.FC<{ at: number; midAt: number }> = ({ at, midAt }) => {
  const frame = useCurrentFrame();
  const N = 15;
  return (
    <div style={{ width: 900, textAlign: "center" }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 320, justifyContent: "center" }}>
        {Array.from({ length: N }).map((_, i) => {
          const x = i / (N - 1);
          const h = 0.25 + 0.75 * Math.pow(2 * x - 1, 2);
          const grow = interpolate(frame, [at + i * 2, at + i * 2 + 14], [0, 1], clamp);
          const mid = i > 3 && i < N - 4 && frame >= midAt;
          return <div key={i} style={{ width: 46, height: 320 * h * grow, borderRadius: 10, background: mid ? C.red : C.accent, opacity: mid ? 0.85 : 1 }} />;
        })}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16, fontFamily: FONT_MONO, fontSize: 32, color: C.dim }}>
        <span>início</span>
        <span style={{ color: frame >= midAt ? C.red : C.dim }}>meio</span>
        <span>fim</span>
      </div>
      <div style={{ marginTop: 10, fontFamily: FONT_TITLE, fontWeight: 600, fontSize: 38, color: C.text }}>atenção da IA</div>
    </div>
  );
};

/** Caixa de "card" genérico com título e linhas. */
export const Card: React.FC<{ title: string; lines?: string[]; color?: string; width?: number; children?: React.ReactNode }> = ({ title, lines = [], color = C.accent, width = 420, children }) => (
  <div style={{ width, padding: "26px 30px", borderRadius: 26, border: `3px solid ${color}`, background: `${color}18`, boxSizing: "border-box" }}>
    <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 48, color }}>{title}</div>
    {lines.map((l) => (
      <div key={l} style={{ marginTop: 10, fontFamily: FONT_TITLE, fontWeight: 600, fontSize: 34, color: C.text }}>
        {l}
      </div>
    ))}
    {children}
  </div>
);
