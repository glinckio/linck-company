// Vídeo longo horizontal (1920x1080): várias "partes" (capítulos), cada uma
// com seu próprio áudio e timings, tocadas em sequência.
import React from "react";
import { AbsoluteFill, Audio, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Background } from "../components/Background";
import { Captions } from "../components/Captions";
import { buildTimeline, type ReelDef } from "../components/ReelVideo";
import { HANDLE } from "../components/kit";
import { C, FONT_MONO, FONT_TITLE, FPS } from "../theme";

export type LongDef = { id: string; parts: ReelDef[] };

/** Cartão de capítulo antes de cada parte (menos a primeira). */
const CARD = Math.round(1.6 * FPS);

const norm = (s: string) => s.toLowerCase().replace(/^["'“(\[]+|["'”)\].,?!:;]+$/g, "");

export const buildLong = (def: LongDef) => {
  let t = 0;
  const parts = def.parts.map((p, i) => {
    const tl = buildTimeline(p);
    const lead = i === 0 ? 0 : CARD;
    const o = { def: p, tl, from: t, lead, dur: lead + tl.total };
    t += o.dur;
    return o;
  });
  return { parts, total: t + FPS };
};

const ChapterCard: React.FC<{ n: number; title: string }> = ({ n, title }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 16 } });
  const out = interpolate(frame, [CARD - 10, CARD], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: out }}>
      <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 48, color: C.dim, opacity: p }}>{`parte ${String(n).padStart(2, "0")}`}</div>
      <div
        style={{
          fontFamily: FONT_TITLE,
          fontWeight: 800,
          fontSize: 130,
          color: C.accent,
          textShadow: `0 0 60px ${C.accent}55`,
          transform: `scale(${interpolate(p, [0, 1], [0.85, 1])})`,
          opacity: p,
        }}
      >
        {title}
      </div>
    </AbsoluteFill>
  );
};

/** Cabeçalho: capítulo à esquerda, @ à direita. */
const Header: React.FC<{ n: number; total: number; title: string; partDur: number }> = ({ n, total, title, partDur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 18 } });
  return (
    <>
      <div style={{ position: "absolute", left: 80, top: 48, display: "flex", alignItems: "baseline", gap: 22, opacity: p, transform: `translateX(${interpolate(p, [0, 1], [-30, 0])}px)` }}>
        <span style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 34, color: C.dim }}>{String(n).padStart(2, "0")}</span>
        <span style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 50, color: C.accent, textShadow: "0 0 40px rgba(156,245,28,0.25)" }}>{title}</span>
      </div>
      <div style={{ position: "absolute", right: 80, top: 60, display: "flex", alignItems: "center", gap: 26 }}>
        <span style={{ fontFamily: FONT_MONO, fontSize: 28, color: C.dim }}>{HANDLE}</span>
      </div>
    </>
  );
};

const PartBody: React.FC<{ def: ReelDef; n: number; total: number }> = ({ def, n, total }) => {
  const { scenes, words, audio, total: dur } = buildTimeline(def);
  return (
    <>
      <Header n={n} total={total} title={def.title} partDur={dur} />
      {scenes.map((s, i) => {
        const Scene = def.scenes[s.id];
        const isLast = i === scenes.length - 1;
        const local = words.filter((w) => w.start >= s.from - 1 && w.start < s.from + s.dur);
        const cue = (needle: string, nth = 1) => {
          const nn = norm(needle);
          const hits = local.filter((w) => norm(w.text).startsWith(nn));
          const w = hits[nth - 1];
          return w ? Math.max(0, Math.round(w.start - s.from)) : 0;
        };
        return (
          <Sequence key={s.id} from={s.from} durationInFrames={isLast ? s.dur + FPS : s.dur} name={s.id}>
            <Scene d={s.dur} cue={cue} />
          </Sequence>
        );
      })}
      <Captions words={words} top={905} size={58} />
      {audio ? <Audio src={staticFile(audio)} /> : null}
    </>
  );
};

export const LongVideo: React.FC<{ def: LongDef }> = ({ def }) => {
  const { parts } = buildLong(def);
  return (
    <AbsoluteFill style={{ fontVariantLigatures: "none", fontFeatureSettings: '"liga" 0, "calt" 0' }}>
      <Background />
      {parts.map((p, i) => (
        <Sequence key={p.def.id} from={p.from} durationInFrames={p.dur + (i === parts.length - 1 ? FPS : 0)} name={p.def.id}>
          {p.lead ? (
            <Sequence durationInFrames={p.lead}>
              <ChapterCard n={i + 1} title={p.def.title} />
            </Sequence>
          ) : null}
          <Sequence from={p.lead}>
            <PartBody def={p.def} n={i + 1} total={parts.length} />
          </Sequence>
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
