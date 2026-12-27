import React from "react";
import { Editor } from "../../components/Editor";
import { Big, Chip, Label, Pop, Row, Stamp, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { IaCta, ProbBars } from "../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "hook", caption: "A IA às vezes inventa uma função que não existe. E fala com toda a confiança.", tts: "" },
  {
    id: "what",
    caption: "Isso se chama alucinação. Lembra que a IA prevê o próximo token? Ela é treinada pra gerar o texto mais provável. Não o mais verdadeiro.",
    tts: "",
  },
  { id: "plausible", caption: "Se um nome de função parece plausível, ela escreve. Mesmo que ele nunca tenha existido.", tts: "" },
  {
    id: "scam",
    caption: "E isso já virou golpe: tem gente registrando pacotes com os nomes que a IA costuma inventar. Quem instala sem conferir, instala código malicioso.",
    tts: "",
  },
  {
    id: "fix",
    caption: "Então: confira se o pacote existe, leia a documentação, e rode os testes. A IA acelera. Mas quem assina o código é você.",
    tts: "",
  },
  { id: "cta", caption: "Segue pra entender a IA por dentro.", tts: "" },
];

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="total.js" minLines={5} lines={[{ text: "const total = precos.sumAll();" }, { text: "TypeError: precos.sumAll", instant: true, at: cue("existe"), color: C.red }, { text: "is not a function", instant: true, at: cue("existe"), color: C.red }]} />
    <Vis gap={50}>
      <div style={{ position: "relative" }}>
        <Pop at={cue("inventa")}>
          <Chip size={64}>{"precos.sumAll()"}</Chip>
        </Pop>
        <Stamp at={cue("existe")} text="NÃO EXISTE" />
      </div>
      <Pop at={cue("confiança")}>
        <Label size={50}>
          confiança da IA: <span style={{ color: C.accent }}>100%</span> 😎
        </Label>
      </Pop>
    </Vis>
  </>
);

const What: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="ia.md" minLines={5} lines={[{ text: "// objetivo do treino:" }, { text: "// texto PROVÁVEL", at: cue("provável") }, { text: "// (não necessariamente verdadeiro)", at: cue("verdadeiro") }]} />
    <Vis gap={30}>
      <Pop at={cue("alucinação")}>
        <Big size={110}>alucinação</Big>
      </Pop>
      <Row at={cue("provável")} left="mais provável" right="✓" size={52} />
      <Row at={cue("verdadeiro")} left="mais verdadeiro" right="✗" ok={false} size={52} />
    </Vis>
  </>
);

const Plausible: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="total.js" minLines={5} lines={[{ text: "precos." }]} />
    <Vis>
      <ProbBars title="próximo token depois de: precos." labels={["reduce", "map", "sumAll", "filter"]} values={[46, 30, 14, 10]} at={cue("nome")} pickAt={cue("escreve")} pick={2} />
    </Vis>
  </>
);

const Scam: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="terminal"
      minLines={5}
      lines={[{ text: "$ npm install fast-cpf-validatorz", at: cue("instala") }, { text: "⚠ pacote malicioso instalado", instant: true, at: cue("malicioso"), color: C.red }]}
    />
    <Vis gap={18}>
      <Row at={cue("inventar")} left="1. IA inventa um nome" right="🤖" size={46} />
      <Row at={cue("registrando")} left="2. golpista registra" right="🦹" size={46} />
      <Row at={cue("instala")} left="3. você instala" right="💥" ok={false} size={46} />
    </Vis>
  </>
);

const Fix: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="checklist.md" minLines={5} lines={[{ text: "[x] o pacote existe?", at: cue("pacote") }, { text: "[x] li a documentação?", at: cue("documentação") }, { text: "[x] os testes passam?", at: cue("testes") }]} />
    <Vis gap={20}>
      <Row at={cue("pacote")} left="pacote existe?" right="✓" size={46} />
      <Row at={cue("documentação")} left="leu a doc?" right="✓" size={46} />
      <Row at={cue("testes")} left="testes passam?" right="✓" size={46} />
      <Pop at={cue("assina")}>
        <Big size={70}>{"quem assina é você ✍"}</Big>
      </Pop>
    </Vis>
  </>
);

export const IA_HALLUCINATION: ReelDef = {
  id: "IA04-Hallucination",
  title: "Alucinação",
  script,
  scenes: { hook: Hook, what: What, plausible: Plausible, scam: Scam, fix: Fix, cta: IaCta },
  timings: TIMINGS,
};
