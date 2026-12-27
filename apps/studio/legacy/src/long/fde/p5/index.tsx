import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Big, Chip, Label, Pop, Stamp } from "../../../components/kit";
import type { ReelDef, SceneProps } from "../../../components/ReelVideo";
import { C, FONT_MONO, FONT_TITLE } from "../../../theme";
import { Full, RangeChart } from "../../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "e1", caption: "Agora, a parte que todo mundo quer saber.", tts: "" },
  {
    id: "e2",
    caption:
      "Os números mais confiáveis são os que aparecem nas próprias vagas. Nos Estados Unidos, a OpenAI anuncia salário base entre cento e oitenta e cinco mil e trezentos mil dólares por ano pra maioria das vagas de FDE. A Anthropic, em vagas mais sêniores, anuncia entre duzentos e oitenta e trezentos e vinte mil.",
    tts: "",
  },
  { id: "e3", caption: "E isso é só o salário base. Nessas empresas, as ações podem quase dobrar o valor total.", tts: "" },
  {
    id: "e4",
    caption:
      "Você vai ver por aí manchete falando em FDE ganhando um milhão de dólares por ano. Desconfia. Isso existe pra pouquíssima gente, em cargo muito sênior, e muitas vezes nem tem vaga publicada que comprove.",
    tts: "",
  },
  {
    id: "e5",
    caption: "Olhando o mercado inteiro, e não só as empresas famosas, a mediana fica por volta de duzentos e vinte e cinco mil dólares por ano no total.",
    tts: "",
  },
  {
    id: "e6",
    caption:
      "E sim, a maior parte dessas vagas ainda está lá fora. Mas o problema que o FDE resolve existe em qualquer empresa que está tentando colocar IA pra funcionar, inclusive aqui no Brasil. O nome do cargo pode até mudar, mas a função vai chegar.",
    tts: "",
  },
];

const e1: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={20}>
    <Pop at={0}>
      <Big size={170}>💰</Big>
    </Pop>
    <Pop at={cue("todo")}>
      <Big size={120}>quanto paga?</Big>
    </Pop>
  </Full>
);

const e2: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={30}>
    <Pop at={cue("vagas")}>
      <Label size={44}>salário base anual nas vagas (EUA, mil US$)</Label>
    </Pop>
    <RangeChart
      lo={100}
      hi={400}
      rows={[
        { label: "OpenAI", min: 185, max: 300, at: cue("cento") },
        { label: "Anthropic*", min: 280, max: 320, at: cue("duzentos"), color: C.func },
      ]}
    />
    <Pop at={cue("sêniores")}>
      <Label size={30} color={C.dim}>
        * vagas mais sêniores
      </Label>
    </Pop>
  </Full>
);

/** Barra empilhada: base + ações. */
const Stack: React.FC<{ baseAt: number; eqAt: number }> = ({ baseAt, eqAt }) => {
  const frame = useCurrentFrame();
  const b = interpolate(frame, [baseAt, baseAt + 20], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const e = interpolate(frame, [eqAt, eqAt + 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const W = 640;
  return (
    <div style={{ width: W * 2 + 20 }}>
      <div style={{ display: "flex", gap: 0, height: 120 }}>
        <div style={{ width: W * b, background: C.accent, borderRadius: "20px 0 0 20px", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          <span style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 48, color: C.bg, opacity: b }}>salário base</span>
        </div>
        <div style={{ width: W * 0.92 * e, background: C.func, borderRadius: "0 20px 20px 0", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          <span style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 48, color: C.bg, opacity: e, whiteSpace: "nowrap" }}>+ ações</span>
        </div>
      </div>
      <div style={{ marginTop: 26, textAlign: "right", fontFamily: FONT_MONO, fontWeight: 700, fontSize: 52, color: C.func, opacity: e }}>≈ quase 2x</div>
    </div>
  );
};

const e3: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={50}>
    <Stack baseAt={cue("base")} eqAt={cue("ações")} />
  </Full>
);

const e4: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={30}>
    <div style={{ position: "relative" }}>
      <Pop at={cue("manchete")}>
        <div style={{ padding: "30px 50px", border: `3px solid ${C.border}`, borderRadius: 24, background: "rgba(255,255,255,0.04)" }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 34, color: C.dim }}>📰 manchete</div>
          <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 84, color: C.text }}>"FDE ganha US$ 1 milhão/ano"</div>
        </div>
      </Pop>
      <Stamp at={cue("Desconfia")} text="DESCONFIA" />
    </div>
    <div style={{ display: "flex", gap: 24, marginTop: 40 }}>
      <Pop at={cue("pouquíssima")}>
        <Chip size={38}>pouquíssima gente</Chip>
      </Pop>
      <Pop at={cue("sênior")}>
        <Chip size={38}>cargo muito sênior</Chip>
      </Pop>
      <Pop at={cue("publicada")}>
        <Chip size={38} color={C.red}>
          sem vaga que comprove
        </Chip>
      </Pop>
    </div>
  </Full>
);

const e5: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={24}>
    <Pop at={cue("mercado")}>
      <Label size={46} color={C.dim}>
        mercado inteiro, não só as famosas
      </Label>
    </Pop>
    <Pop at={cue("mediana")}>
      <Label size={52}>mediana total por ano (EUA)</Label>
    </Pop>
    <Pop at={cue("duzentos")}>
      <Big size={190}>{"US$ 225 mil"}</Big>
    </Pop>
  </Full>
);

const e6: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={44}>
    <div style={{ display: "flex", gap: 40 }}>
      <Pop at={cue("fora")}>
        <Chip size={46} color={C.func}>
          🌎 maioria das vagas lá fora
        </Chip>
      </Pop>
      <Pop at={cue("Brasil")}>
        <Chip size={46}>📍 o mesmo problema aqui</Chip>
      </Pop>
    </div>
    <Pop at={cue("nome")}>
      <Big size={90}>o nome muda,</Big>
    </Pop>
    <Pop at={cue("função")}>
      <Big size={90}>a função chega</Big>
    </Pop>
  </Full>
);

export const P5: ReelDef = {
  id: "FDE-P5",
  title: "Quanto paga",
  script,
  scenes: { e1, e2, e3, e4, e5, e6 },
  timings: TIMINGS,
};
