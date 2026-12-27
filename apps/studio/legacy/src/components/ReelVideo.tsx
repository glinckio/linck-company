import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { Background } from "./Background";
import { Captions, estimateWords, type Word } from "./Captions";
import { C, FONT_MONO, FONT_TITLE, FPS } from "../theme";

export type ScriptScene = { id: string; caption: string; tts: string };

export type Timings = {
  audio: string;
  scenes: { id: string; start: number; end: number }[];
  words: { text: string; start: number; end: number }[];
} | null;

/** `cue("palavra")` = frame (relativo à cena) em que a palavra é falada. */
export type SceneProps = { d: number; cue: (needle: string, nth?: number) => number };

export type ReelDef = {
  id: string;
  title: string;
  titleSize?: number;
  titleMono?: boolean;
  script: ScriptScene[];
  scenes: Record<string, React.FC<SceneProps>>;
  timings: Timings;
};

const WORDS_PER_SEC = 2.6; // medido na narração do ElevenLabs (Roger)
const TAIL = 0.45;

const norm = (s: string) => s.toLowerCase().replace(/^["'“(\[]+|["'”)\].,?!:;]+$/g, "");

export const buildTimeline = (def: ReelDef) => {
  let scenes: { id: string; from: number; dur: number }[];
  let words: Word[];
  let audio: string | null = null;
  if (def.timings) {
    const t = def.timings;
    scenes = t.scenes.map((s, i, arr) => {
      const from = Math.round(s.start * FPS);
      const to = Math.round((arr[i + 1] ? arr[i + 1].start : s.end + 1.2) * FPS);
      return { id: s.id, from, dur: to - from };
    });
    words = t.words.map((w) => ({ text: w.text, start: w.start * FPS, end: w.end * FPS }));
    audio = t.audio;
  } else {
    let t = 0;
    scenes = [];
    words = [];
    for (const s of def.script) {
      const speak = Math.round((s.tts.split(/\s+/).length / WORDS_PER_SEC) * FPS);
      const dur = speak + Math.round(TAIL * FPS);
      words = words.concat(estimateWords(s.caption, t + 3, t + speak));
      scenes.push({ id: s.id, from: t, dur });
      t += dur;
    }
  }
  const last = scenes[scenes.length - 1];
  return { scenes, words, audio, total: last.from + last.dur + (def.timings ? 0 : FPS) };
};

const Title: React.FC<{ text: string; size: number; mono?: boolean }> = ({ text, size, mono }) => (
  <div
    style={{
      position: "absolute",
      top: 96 + (118 - size) / 2,
      left: 0,
      right: 0,
      textAlign: "center",
      fontFamily: mono ? FONT_MONO : FONT_TITLE,
      fontWeight: 800,
      fontSize: size,
      color: C.accent,
      letterSpacing: -1,
      textShadow: "0 0 50px rgba(156,245,28,0.25)",
      whiteSpace: "nowrap",
    }}
  >
    {text}
  </div>
);

export const ReelVideo: React.FC<{ def: ReelDef }> = ({ def }) => {
  const { scenes, words, audio } = buildTimeline(def);
  return (
    <AbsoluteFill style={{ fontVariantLigatures: "none", fontFeatureSettings: '"liga" 0, "calt" 0' }}>
      <Background />
      <Title text={def.title} size={def.titleSize ?? 118} mono={def.titleMono} />
      {scenes.map((s, i) => {
        const Scene = def.scenes[s.id];
        const isLast = i === scenes.length - 1;
        const local = words.filter((w) => w.start >= s.from - 1 && w.start < s.from + s.dur);
        const cue = (needle: string, nth = 1) => {
          const n = norm(needle);
          const hits = local.filter((w) => norm(w.text).startsWith(n));
          const w = hits[nth - 1];
          return w ? Math.max(0, Math.round(w.start - s.from)) : 0;
        };
        return (
          <Sequence key={s.id} from={s.from} durationInFrames={isLast ? s.dur + FPS : s.dur} name={s.id}>
            <Scene d={s.dur} cue={cue} />
          </Sequence>
        );
      })}
      <Captions words={words} top={1500} />
      {audio ? <Audio src={staticFile(audio)} /> : null}
    </AbsoluteFill>
  );
};
