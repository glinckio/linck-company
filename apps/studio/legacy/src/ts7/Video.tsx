import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { Background } from "../components/Background";
import { Captions, estimateWords, type Word } from "../components/Captions";
import { C, FONT_TITLE, FPS } from "../theme";
import { SCENES } from "./scenes";
import { SCRIPT, type SceneId } from "./script";
import { TIMINGS } from "./timings";

const WORDS_PER_SEC = 2.55;
const TAIL = 0.45; // respiro entre cenas (s)

/** Linha do tempo: real (TIMINGS) ou estimada pelo número de palavras. */
export const buildTimeline = () => {
  if (TIMINGS) {
    const scenes = TIMINGS.scenes.map((s, i, arr) => {
      const from = Math.round(s.start * FPS);
      const next = arr[i + 1];
      const to = Math.round((next ? next.start : s.end + 1.2) * FPS);
      return { id: s.id, from, dur: to - from };
    });
    const words: Word[] = TIMINGS.words.map((w) => ({ text: w.text, start: w.start * FPS, end: w.end * FPS }));
    const total = scenes[scenes.length - 1].from + scenes[scenes.length - 1].dur;
    return { scenes, words, total, audio: TIMINGS.audio };
  }
  let t = 0;
  const scenes: { id: SceneId; from: number; dur: number }[] = [];
  let words: Word[] = [];
  for (const s of SCRIPT) {
    const n = s.tts.split(/\s+/).length;
    const speak = Math.round((n / WORDS_PER_SEC) * FPS);
    const dur = speak + Math.round(TAIL * FPS);
    words = words.concat(estimateWords(s.caption, t + 3, t + speak));
    scenes.push({ id: s.id, from: t, dur });
    t += dur;
  }
  return { scenes, words, total: t + FPS, audio: null as string | null };
};

const Title: React.FC = () => (
  <div
    style={{
      position: "absolute",
      top: 96,
      left: 0,
      right: 0,
      textAlign: "center",
      fontFamily: FONT_TITLE,
      fontWeight: 800,
      fontSize: 118,
      color: C.accent,
      letterSpacing: -1,
      textShadow: "0 0 50px rgba(156,245,28,0.25)",
    }}
  >
    TypeScript 7
  </div>
);

export const TS7Video: React.FC = () => {
  const { scenes, words, audio } = buildTimeline();
  return (
    <AbsoluteFill style={{ fontVariantLigatures: "none", fontFeatureSettings: '"liga" 0, "calt" 0' }}>
      <Background />
      <Title />
      {scenes.map((s, i) => {
        const Scene = SCENES[s.id];
        const isLast = i === scenes.length - 1;
        return (
          <Sequence key={s.id} from={s.from} durationInFrames={isLast ? s.dur + FPS : s.dur} name={s.id}>
            <Scene d={s.dur} />
          </Sequence>
        );
      })}
      <Captions words={words} top={1500} />
      {audio ? <Audio src={staticFile(audio)} /> : null}
    </AbsoluteFill>
  );
};
