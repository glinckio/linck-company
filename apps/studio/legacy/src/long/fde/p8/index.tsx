import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Big, Chip, Label, Pop, HANDLE } from "../../../components/kit";
import type { ReelDef, SceneProps } from "../../../components/ReelVideo";
import { C, FONT_MONO, FONT_TITLE } from "../../../theme";
import { Full } from "../../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "h1", caption: "No fim das contas, o FDE mostra uma coisa interessante sobre o futuro da programação.", tts: "" },
  {
    id: "h2",
    caption:
      "O valor está menos em escrever cada linha de código e mais em entender o problema, juntar as peças e garantir que funciona no mundo real. A IA ajuda a escrever o código. Mas alguém ainda precisa saber qual código escrever, onde, e por quê.",
    tts: "",
  },
  {
    id: "h3",
    caption:
      "Se você é dev e está preocupado com o que a IA vai fazer com a sua carreira, talvez a pergunta certa seja outra: quais problemas só alguém como você consegue resolver?",
    tts: "",
  },
  {
    id: "h4",
    caption:
      "Se esse vídeo te ajudou, se inscreve no canal. Aqui a gente fala de programação e IA de um jeito que faz sentido. E me conta nos comentários: você toparia trabalhar como FDE?",
    tts: "",
  },
];

const h1: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={30}>
    <Pop at={cue("FDE")}>
      <Label size={52} color={C.dim}>
        o que o FDE mostra sobre
      </Label>
    </Pop>
    <Pop at={cue("futuro")}>
      <Big size={120}>o futuro da programação</Big>
    </Pop>
  </Full>
);

const h2: React.FC<SceneProps> = ({ cue }) => {
  const frame = useCurrentFrame();
  const dim = interpolate(frame, [cue("entender"), cue("entender") + 15], [1, 0.35], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <Full gap={40}>
      <Pop at={cue("escrever")}>
        <div style={{ opacity: dim, fontFamily: FONT_MONO, fontWeight: 700, fontSize: 52, color: C.text, textDecoration: dim < 0.9 ? "line-through" : undefined }}>
          escrever cada linha
        </div>
      </Pop>
      <div style={{ display: "flex", gap: 24 }}>
        <Pop at={cue("entender")}>
          <Chip size={36}>🧩 entender o problema</Chip>
        </Pop>
        <Pop at={cue("juntar")}>
          <Chip size={36}>🔗 juntar as peças</Chip>
        </Pop>
        <Pop at={cue("garantir")}>
          <Chip size={36}>✅ garantir que funciona</Chip>
        </Pop>
      </div>
      <div style={{ display: "flex", gap: 50, marginTop: 30 }}>
        {[
          ["qual?", "qual"],
          ["onde?", "onde"],
          ["por quê?", "quê"],
        ].map(([t, w]) => (
          <Pop key={t} at={cue(w)}>
            <Big size={100}>{t}</Big>
          </Pop>
        ))}
      </div>
    </Full>
  );
};

const h3: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={50}>
    <Pop at={cue("preocupado")}>
      <Label size={52} color={C.dim}>
        😟 "o que a IA vai fazer com a minha carreira?"
      </Label>
    </Pop>
    <Pop at={cue("quais")}>
      <Big size={92}>{"quais problemas só\nvocê consegue resolver?"}</Big>
    </Pop>
  </Full>
);

const h4: React.FC<SceneProps> = ({ cue }) => {
  const frame = useCurrentFrame();
  const sub = cue("inscreve");
  const clicked = frame >= sub + 25;
  return (
    <Full gap={44}>
      <Pop at={sub}>
        <div
          style={{
            padding: "28px 70px",
            borderRadius: 60,
            background: clicked ? "rgba(255,255,255,0.12)" : C.accent,
            color: clicked ? C.text : C.bg,
            fontFamily: FONT_TITLE,
            fontWeight: 800,
            fontSize: 64,
            transform: `scale(${frame >= sub + 20 && frame < sub + 26 ? 0.94 : 1})`,
          }}
        >
          {clicked ? "✓ inscrito" : "se inscreve"}
        </div>
      </Pop>
      <Pop at={cue("canal")}>
        <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 56, color: C.text }}>{HANDLE}</div>
      </Pop>
      <Pop at={cue("comentários")}>
        <Label size={52}>💬 você toparia trabalhar como FDE?</Label>
      </Pop>
    </Full>
  );
};

export const P8: ReelDef = {
  id: "FDE-P8",
  title: "O futuro do dev",
  script,
  scenes: { h1, h2, h3, h4 },
  timings: TIMINGS,
};
