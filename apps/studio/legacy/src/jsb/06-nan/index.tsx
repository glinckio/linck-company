import React from "react";
import { Editor } from "../../components/Editor";
import { Big, CtaScene, Label, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "hook",
    caption: "NaN significa Not a Number: não é um número. Mas o typeof dele é... number.",
    tts: "NaN significa Not a Number: não é um número. Mas o type of dele é... number.",
  },
  {
    id: "what",
    caption: "Faz sentido: NaN é um valor especial do tipo número. É o resultado de contas que não dão certo, tipo zero dividido por zero.",
    tts: "Faz sentido: NaN é um valor especial do tipo número. É o resultado de contas que não dão certo, tipo zero dividido por zero.",
  },
  {
    id: "self",
    caption: "E o mais bizarro: NaN não é igual a ele mesmo. NaN === NaN dá false.",
    tts: "E o mais bizarro: NaN não é igual a ele mesmo. NaN igual triplo NaN dá false.",
  },
  {
    id: "fix",
    caption: "Por isso, pra testar NaN, nunca use igualdade. Use Number.isNaN.",
    tts: "Por isso, pra testar NaN, nunca use igualdade. Use Number ponto is NaN.",
  },
  { id: "cta", caption: "Segue pra mais JavaScript bizarro.", tts: "Segue pra mais JavaScript bizarro." },
];

const Hook: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("number", 2);
  return (
    <>
      <Editor file="node" minLines={5} lines={[{ text: "> typeof NaN", at: cue("typeof") }, { text: "'number'", instant: true, at }]} />
      <Vis gap={20}>
        <Pop at={2}>
          <Big size={200} mono color={C.text} glow={false}>
            NaN
          </Big>
        </Pop>
        <Pop at={cue("Not")}>
          <Label color={C.dim} size={52}>
            Not a Number
          </Label>
        </Pop>
        <Pop at={at}>
          <Big size={120} mono>
            {'"number"'}
          </Big>
        </Pop>
      </Vis>
    </>
  );
};

const What: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("contas");
  return (
    <>
      <Editor file="nan.js" minLines={5} lines={[{ text: "// NaN = número inválido" }, { text: "// mas ainda é um number", at: cue("tipo") }]} />
      <Vis gap={24}>
        <Row at={at} left={'"abc" * 2'} right="NaN" ok={false} />
        <Row at={at + 10} left="Math.sqrt(-1)" right="NaN" ok={false} />
        <Row at={cue("zero")} left="0 / 0" right="NaN" ok={false} />
      </Vis>
    </>
  );
};

const Self: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="node" minLines={5} lines={[{ text: "> NaN === NaN", at: cue("NaN", 2) }, { text: "false", instant: true, at: cue("false"), color: C.red }]} />
    <Vis gap={40}>
      <Pop at={cue("igual")}>
        <Big size={110} mono color={C.text} glow={false}>
          NaN === NaN
        </Big>
      </Pop>
      <Pop at={cue("false")}>
        <Big size={170} mono color={C.red}>
          false
        </Big>
      </Pop>
    </Vis>
  </>
);

const Fix: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="check.js" minLines={5} lines={[{ text: "if (Number.isNaN(valor)) {", at: cue("Number.isNaN") }, { text: "  // valor inválido" }, { text: "}" }]} />
    <Vis gap={28}>
      <Row at={cue("igualdade")} left="valor === NaN" right="sempre false ✗" ok={false} size={44} />
      <Row at={cue("Number.isNaN")} left="Number.isNaN(valor)" right="✓" size={44} />
    </Vis>
  </>
);

const Cta: React.FC<SceneProps> = () => <CtaScene series="#JSBizarro" file="proximo.js" />;

export const NAN: ReelDef = {
  id: "JSB06-NaN",
  title: "NaN",
  titleMono: true,
  script,
  scenes: { hook: Hook, what: What, self: Self, fix: Fix, cta: Cta },
  timings: TIMINGS,
};
