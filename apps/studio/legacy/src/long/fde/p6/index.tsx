import React from "react";
import { Big, Chip, Label, Pop, Row } from "../../../components/kit";
import type { CodeLine } from "../../../components/Editor";
import type { ReelDef, SceneProps } from "../../../components/ReelVideo";
import { C } from "../../../theme";
import { Counter } from "../../../ia/kit";
import { Ed, Full, Numbered, Side } from "../../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "f1", caption: "Então, o que uma pessoa precisa saber pra ser FDE?", tts: "" },
  {
    id: "f2",
    caption:
      "Primeiro, programar bem, de verdade. Não é cargo de quem só sabe montar prompt. Python aparece em dois terços das vagas. E você precisa ser o tipo de dev que consegue entrar num código que não é seu e entender rápido o que está acontecendo.",
    tts: "",
  },
  {
    id: "f3",
    caption:
      "Segundo, saber construir coisas com modelos de IA. Conectar um modelo aos dados de uma empresa, dar ferramentas pra ele, controlar o que ele pode e não pode acessar. Isso aparece cada vez mais nas vagas.",
    tts: "",
  },
  {
    id: "f4",
    caption:
      "Terceiro, e esse é o que mais pega: saber medir. Saber montar um conjunto de testes e provar com número se o sistema está bom. Quem só diz que achou que ficou melhor não dura muito nesse cargo.",
    tts: "",
  },
  {
    id: "f5",
    caption:
      "E quarto, uma coisa que não é técnica: conversar com gente. Você vai explicar coisa complicada pra quem não é da área, vai ouvir reclamação, vai negociar o que dá pra fazer no prazo. E vai viajar. Em boa parte das vagas, tem viagem pra visitar cliente.",
    tts: "",
  },
];

/** O editor vai acumulando as habilidades ao longo da parte. */
const SKILLS = ["  programar: \"bem, de verdade\",", "  construirComIA: true,", "  medir: \"com número\",", "  conversarComGente: true,"];
const skillLines = (done: number, newAt?: number): CodeLine[] => [
  { text: "const fde = {", instant: true },
  ...SKILLS.slice(0, done).map((t) => ({ text: t, instant: true })),
  ...(newAt != null ? [{ text: SKILLS[done], at: newAt }] : []),
  { text: "};", instant: true },
];

const f1: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={30}>
    <Pop at={0}>
      <Big size={160}>📚</Big>
    </Pop>
    <Pop at={cue("saber")}>
      <Big size={110}>o que precisa saber?</Big>
    </Pop>
  </Full>
);

const f2: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed file="fde.ts" lines={skillLines(0, cue("programar"))} />
    <Side gap={36}>
      <Numbered n={1} text="programar bem" at={cue("Primeiro")} size={64} />
      <Row at={cue("prompt")} left="só montar prompt" right="✗" ok={false} width={760} size={40} />
      <Counter at={cue("Python")} to={66} suffix="%" size={120} label="das vagas pedem Python" />
      <Pop at={cue("código")}>
        <Label size={36}>entrar em código que não é seu 🔍</Label>
      </Pop>
    </Side>
  </>
);

const f3: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed file="fde.ts" lines={skillLines(1, cue("construir"))} />
    <Side gap={36}>
      <Numbered n={2} text="construir com IA" at={cue("Segundo")} size={64} />
      <div style={{ display: "flex", flexDirection: "column", gap: 20, alignItems: "center" }}>
        <Pop at={cue("dados")}>
          <Chip size={40}>💾 conectar aos dados</Chip>
        </Pop>
        <Pop at={cue("ferramentas")}>
          <Chip size={40}>🛠️ dar ferramentas</Chip>
        </Pop>
        <Pop at={cue("controlar")}>
          <Chip size={40}>🔒 controlar o acesso</Chip>
        </Pop>
      </div>
    </Side>
  </>
);

const f4: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed file="fde.ts" lines={skillLines(2, cue("medir"))} />
    <Side gap={36}>
      <Numbered n={3} text="saber medir" at={cue("Terceiro")} size={64} />
      <Row at={cue("número")} left="acerto em 300 testes" right="87% ✓" width={780} size={40} />
      <Row at={cue("achou")} left={'"achei que melhorou"'} right="✗" ok={false} width={780} size={40} />
    </Side>
  </>
);

const f5: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed file="fde.ts" lines={skillLines(3, cue("conversar"))} />
    <Side gap={30}>
      <Numbered n={4} text="conversar com gente" at={cue("quarto")} size={60} />
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", justifyContent: "center", maxWidth: 800 }}>
        <Pop at={cue("explicar")}>
          <Chip size={36}>💬 explicar</Chip>
        </Pop>
        <Pop at={cue("reclamação")}>
          <Chip size={36}>👂 ouvir reclamação</Chip>
        </Pop>
        <Pop at={cue("negociar")}>
          <Chip size={36}>🤝 negociar prazo</Chip>
        </Pop>
      </div>
      <Pop at={cue("viajar")}>
        <Big size={90} color={C.func}>
          ✈️ e viajar
        </Big>
      </Pop>
    </Side>
  </>
);

export const P6: ReelDef = {
  id: "FDE-P6",
  title: "O que precisa saber",
  script,
  scenes: { f1, f2, f3, f4, f5 },
  timings: TIMINGS,
};
