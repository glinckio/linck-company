import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Editor } from "../components/Editor";
import { C, FONT_MONO, FONT_TITLE } from "../theme";
import type { SceneId } from "./script";

const VIS_TOP = 840;

const useIn = (delay = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 16, stiffness: 160 } });
};

const Pop: React.FC<{ delay?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ delay = 0, children, style }) => {
  const p = useIn(delay);
  return (
    <div style={{ opacity: p, transform: `translateY(${interpolate(p, [0, 1], [40, 0])}px) scale(${interpolate(p, [0, 1], [0.92, 1])})`, ...style }}>
      {children}
    </div>
  );
};

const Vis: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ position: "absolute", left: 70, right: 70, top: VIS_TOP, height: 600, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
    {children}
  </div>
);

/* ---------- 1. Hook ---------- */
const Hook: React.FC<{ d: number }> = () => {
  const frame = useCurrentFrame();
  const n = Math.round(interpolate(frame, [18, 48], [1, 10], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: (t) => 1 - Math.pow(1 - t, 3) }));
  const p = useIn(18);
  const glow = 30 + 20 * Math.sin(frame / 6);
  return (
    <>
      <Editor
        file="terminal"
        lines={[{ text: "$ npx tsc --version" }, { text: "Version 7.0.2", instant: true, delay: 6, color: C.text }]}
        startAt={0}
        minLines={5}
      />
      <Vis>
        <div
          style={{
            fontFamily: FONT_TITLE,
            fontWeight: 800,
            fontSize: 330,
            lineHeight: 1,
            color: C.accent,
            opacity: p,
            transform: `scale(${interpolate(p, [0, 1], [0.6, 1])})`,
            textShadow: `0 0 ${glow}px rgba(156,245,28,0.55)`,
          }}
        >
          {n}x
        </div>
        <Pop delay={30}>
          <div style={{ fontFamily: FONT_TITLE, fontWeight: 600, fontSize: 58, color: C.text, letterSpacing: 1 }}>mais rápido</div>
        </Pop>
      </Vis>
    </>
  );
};

/* ---------- 2. Rewrite TS -> Go ---------- */
const LangCard: React.FC<{ label: string; color: string; name: string; sub: string; off?: number }> = ({ label, color, name, sub, off = 0 }) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 340, opacity: 1 - off * 0.6, filter: `grayscale(${off})` }}>
    <div
      style={{
        width: 210,
        height: 210,
        borderRadius: 40,
        background: color,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "flex-end",
        padding: 24,
        boxSizing: "border-box",
        fontFamily: FONT_TITLE,
        fontWeight: 800,
        fontSize: 96,
        color: "#fff",
        boxShadow: `0 20px 60px ${color}55`,
        position: "relative",
      }}
    >
      {label}
      {off > 0 ? (
        <div style={{ position: "absolute", left: -20, right: -20, top: "50%", height: 10, background: C.red, borderRadius: 5, transform: `rotate(-20deg) scaleX(${off})` }} />
      ) : null}
    </div>
    <div style={{ marginTop: 30, fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 46, color: C.text }}>{name}</div>
    <div style={{ marginTop: 6, fontFamily: FONT_MONO, fontSize: 30, color: C.dim }}>{sub}</div>
  </div>
);

const Rewrite: React.FC<{ d: number }> = ({ d }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const half = Math.round(d * 0.55);
  const after = frame >= half;
  const goIn = spring({ frame: frame - half, fps, config: { damping: 14, stiffness: 150 } });
  const arrow = interpolate(frame, [half - 6, half + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <>
      {!after ? (
        <Editor
          file="checker.ts"
          startAt={4}
          lines={[
            { text: "function check(f: SourceFile) {" },
            { text: "  for (const s of f.statements) {" },
            { text: "    checkStatement(s);" },
            { text: "  }" },
            { text: "}" },
          ]}
        />
      ) : (
        <Editor
          file="checker.go"
          startAt={half}
          cps={46}
          lines={[
            { text: "func (c *Checker) check(f *File) {" },
            { text: "  for _, s := range f.Statements {" },
            { text: "    c.checkStatement(s)" },
            { text: "  }" },
            { text: "}" },
          ]}
        />
      )}
      <Vis>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Pop delay={6}>
            <LangCard label="TS" color={C.ts} name="TS 6" sub="em TypeScript" off={after ? goIn : 0} />
          </Pop>
          <div style={{ width: 120, height: 8, background: C.accent, borderRadius: 4, transform: `scaleX(${arrow})`, transformOrigin: "left", marginBottom: 120, position: "relative" }}>
            <div style={{ position: "absolute", right: -6, top: -14, width: 0, height: 0, borderLeft: "28px solid " + C.accent, borderTop: "18px solid transparent", borderBottom: "18px solid transparent", opacity: arrow }} />
          </div>
          <div style={{ opacity: goIn, transform: `scale(${interpolate(goIn, [0, 1], [0.5, 1])})` }}>
            <LangCard label="Go" color={C.go} name="TS 7" sub="em Go nativo" />
          </div>
        </div>
      </Vis>
    </>
  );
};

/* ---------- 3. Benchmark ---------- */
const Bar: React.FC<{ label: string; color: string; secs: number; progress: number; done: boolean; badge?: string }> = ({ label, color, secs, progress, done, badge }) => (
  <div style={{ width: "100%", marginBottom: 56 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontFamily: FONT_TITLE, marginBottom: 16 }}>
      <span style={{ fontWeight: 800, fontSize: 52, color: C.text }}>{label}</span>
      <span style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 56, color: done ? color : C.text }}>
        {(secs * progress).toFixed(1)}s{done ? " ✓" : ""}
      </span>
    </div>
    <div style={{ height: 64, borderRadius: 18, background: "rgba(255,255,255,0.06)", overflow: "hidden", position: "relative" }}>
      <div style={{ position: "absolute", inset: 0, width: `${progress * 100}%`, background: color, borderRadius: 18, boxShadow: `0 0 30px ${color}88` }} />
      {badge ? (
        <div style={{ position: "absolute", left: 20, top: 0, bottom: 0, display: "flex", alignItems: "center", fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 34, color: "#000" }}>{badge}</div>
      ) : null}
    </div>
  </div>
);

const Bench: React.FC<{ d: number }> = ({ d }) => {
  const frame = useCurrentFrame();
  const start = 26;
  const end6 = Math.max(start + 90, d - 30);
  const k = (end6 - start) / 77.8; // frames por segundo simulado
  const end7 = start + 7.5 * k;
  const p6 = interpolate(frame, [start, end6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const p7 = interpolate(frame, [start, end7], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <>
      <Editor
        file="terminal"
        startAt={0}
        minLines={5}
        lines={[{ text: "# VS Code: 1.5 milhão de linhas" }, { text: "$ tsc -p ./vscode --noEmit" }]}
      />
      <Vis>
        <Pop delay={4} style={{ width: "100%" }}>
          <Bar label="TS 6 · JavaScript" color={C.red} secs={77.8} progress={p6} done={p6 >= 1} />
          <Bar label="TS 7 · Go" color={C.accent} secs={7.5} progress={p7} done={p7 >= 1} badge={p7 >= 1 ? "10x" : undefined} />
        </Pop>
      </Vis>
    </>
  );
};

/* ---------- 4. Por quê: núcleos ---------- */
const Why: React.FC<{ d: number }> = ({ d }) => {
  const frame = useCurrentFrame();
  const flip = Math.round(d * 0.69);
  const old = frame >= flip;
  return (
    <>
      <Editor
        file="checker.go"
        startAt={2}
        cps={44}
        lines={[
          { text: "// um checker por núcleo" },
          { text: "for _, f := range files {" },
          { text: "  go c.check(f)" },
          { text: "}" },
        ]}
        highlights={[{ line: 2, from: 0, at: 60 }]}
        minLines={5}
      />
      <Vis>
        <Pop delay={4}>
          <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 52, color: old ? C.red : C.accent, textAlign: "center", marginBottom: 40 }}>
            {old ? "TS 6 · 1 núcleo" : "TS 7 · todos os núcleos"}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 190px)", gap: 26 }}>
            {Array.from({ length: 8 }).map((_, i) => {
              const litAt = 20 + i * 5;
              const on = old ? i === 0 : frame >= litAt;
              const pulse = on ? 0.75 + 0.25 * Math.sin((frame + i * 7) / 5) : 0;
              const col = old ? C.red : C.accent;
              return (
                <div
                  key={i}
                  style={{
                    height: 150,
                    borderRadius: 22,
                    border: `3px solid ${on ? col : "rgba(255,255,255,0.12)"}`,
                    background: on ? `${col}${Math.round(pulse * 60).toString(16).padStart(2, "0")}` : "rgba(255,255,255,0.03)",
                    boxShadow: on ? `0 0 ${30 * pulse}px ${col}88` : "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: FONT_MONO,
                    fontWeight: 700,
                    fontSize: 32,
                    color: on ? "#fff" : C.dim,
                  }}
                >
                  CPU {i + 1}
                </div>
              );
            })}
          </div>
        </Pop>
      </Vis>
    </>
  );
};

/* ---------- 5. Como usar ---------- */
const HowTo: React.FC<{ d: number }> = ({ d }) => {
  const warnAt = Math.round(d * 0.63);
  return (
    <>
      <Editor
        file="terminal"
        startAt={2}
        cps={42}
        minLines={5}
        lines={[{ text: "$ npm i -D typescript@latest" }, { text: "$ npx tsc", delay: 30 }, { text: "✓ 0 erros", instant: true, delay: 10 }]}
      />
      <Vis>
        <div style={{ display: "flex", gap: 30, marginBottom: 50 }}>
          {[
            ["pacote", "typescript"],
            ["comando", "tsc"],
          ].map(([k, v], i) => (
            <Pop key={k} delay={Math.round(d * (i === 0 ? 0.21 : 0.34))}>
              <div style={{ padding: "26px 40px", borderRadius: 24, border: `3px solid ${C.accent}`, background: C.accentSoft, textAlign: "center" }}>
                <div style={{ fontFamily: FONT_TITLE, fontWeight: 600, fontSize: 32, color: C.dim }}>{k}</div>
                <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 52, color: C.text }}>{v}</div>
              </div>
            </Pop>
          ))}
        </div>
        <Pop delay={warnAt}>
          <div style={{ display: "flex", alignItems: "center", gap: 28, padding: "30px 40px", borderRadius: 26, border: "3px solid #f5b462", background: "rgba(245,180,98,0.12)", width: 860, boxSizing: "border-box" }}>
            <div style={{ width: 84, height: 84, borderRadius: 42, background: "#f5b462", color: "#000", fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 60, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>!</div>
            <div style={{ fontFamily: FONT_TITLE, fontWeight: 600, fontSize: 40, color: C.text, lineHeight: 1.25 }}>
              Plugins que usam a <span style={{ color: "#f5b462" }}>API do compilador</span> podem quebrar
            </div>
          </div>
        </Pop>
      </Vis>
    </>
  );
};

/* ---------- 6. CTA ---------- */
export const HANDLE = "@nansentido";
const Cta: React.FC<{ d: number }> = () => (
  <>
    <Editor file="proximo.ts" startAt={2} minLines={5} lines={[{ text: "// gostou?" }, { text: `follow("${HANDLE}");` }]} />
    <Vis>
      <Pop delay={10}>
        <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 110, color: C.accent, textAlign: "center", lineHeight: 1.05, textShadow: "0 0 40px rgba(156,245,28,0.45)" }}>
          SEGUE
          <br />
          PRA MAIS
        </div>
      </Pop>
      <Pop delay={22}>
        <div style={{ marginTop: 30, fontFamily: FONT_MONO, fontSize: 40, color: C.text }}>programação em &lt; 1 min</div>
      </Pop>
    </Vis>
  </>
);

export const SCENES: Record<SceneId, React.FC<{ d: number }>> = {
  hook: Hook,
  rewrite: Rewrite,
  bench: Bench,
  why: Why,
  howto: HowTo,
  cta: Cta,
};

export const SceneWrap: React.FC<{ children: React.ReactNode }> = ({ children }) => <AbsoluteFill>{children}</AbsoluteFill>;
