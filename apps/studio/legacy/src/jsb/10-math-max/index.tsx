import React from "react";
import { Editor } from "../../components/Editor";
import { Big, Chip, CtaScene, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "hook",
    caption: "No JavaScript, Math.max() é menor que Math.min(). E isso dá true.",
    tts: "No JavaScript, Math ponto max é menor que Math ponto min. E isso dá true.",
  },
  {
    id: "values",
    caption: "Sem argumentos, Math.max() devolve menos infinito. E Math.min() devolve infinito.",
    tts: "Sem argumentos, Math ponto max devolve menos infinito. E Math ponto min devolve infinito.",
  },
  {
    id: "why",
    caption: "Faz sentido: o max começa do menor valor possível e vai subindo a cada número. Sem números, ele fica parado no começo: menos infinito.",
    tts: "Faz sentido: o max começa do menor valor possível e vai subindo a cada número. Sem números, ele fica parado no começo: menos infinito.",
  },
  {
    id: "fix",
    caption: "Na prática: Math.max com um array vazio também dá menos infinito. Então confira se o array tem itens antes.",
    tts: "Na prática: Math ponto max com um array vazio também dá menos infinito. Então confira se o array tem itens antes.",
  },
  { id: "cta", caption: "Segue pra mais JavaScript bizarro.", tts: "Segue pra mais JavaScript bizarro." },
];

const Hook: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("true");
  return (
    <>
      <Editor file="node" minLines={5} lines={[{ text: "> Math.max() < Math.min()" }, { text: "true", instant: true, at, color: C.accent }]} />
      <Vis gap={40}>
        <Pop at={cue("menor")}>
          <Big size={86} mono color={C.text} glow={false}>
            {"max() < min()"}
          </Big>
        </Pop>
        <Pop at={at}>
          <Big size={180} mono>
            true
          </Big>
        </Pop>
      </Vis>
    </>
  );
};

const Values: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="node"
      minLines={5}
      lines={[
        { text: "> Math.max()" },
        { text: "-Infinity", instant: true, at: cue("menos"), color: C.red },
        { text: "> Math.min()", at: cue("E") },
        { text: "Infinity", instant: true, at: cue("infinito", 2), color: C.accent },
      ]}
    />
    <Vis gap={30}>
      <Row at={cue("menos")} left="Math.max()" right="-Infinity" ok={false} size={54} />
      <Row at={cue("infinito", 2)} left="Math.min()" right="Infinity" size={54} />
    </Vis>
  </>
);

const Why: React.FC<SceneProps> = ({ cue }) => {
  const s = cue("subindo");
  return (
    <>
      <Editor
        file="max.js"
        minLines={5}
        lines={[
          { text: "let maior = -Infinity;", at: cue("começa") },
          { text: "for (const n of numeros)", at: s },
          { text: "  if (n > maior) maior = n;" },
          { text: "return maior;", at: cue("parado") },
        ]}
      />
      <Vis gap={18}>
        <Row at={cue("começa")} left="começa em" right="-Infinity" size={44} rightColor={C.dim} />
        <Row at={s} left="vê 5" right="5" size={44} />
        <Row at={s + 10} left="vê 9" right="9" size={44} />
        <Row at={cue("Sem")} left="sem números?" right="-Infinity" ok={false} size={44} />
      </Vis>
    </>
  );
};

const Fix: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="notas.js"
      minLines={5}
      lines={[
        { text: "const notas = [];" },
        { text: "Math.max(...notas) // -Infinity", at: cue("vazio") },
        { text: "if (notas.length) { ... }", at: cue("confira") },
      ]}
    />
    <Vis gap={36}>
      <Row at={cue("vazio")} left="Math.max(...[])" right="-Infinity" ok={false} size={50} />
      <Pop at={cue("confira")}>
        <Chip>{"if (notas.length) ✓"}</Chip>
      </Pop>
    </Vis>
  </>
);

const Cta: React.FC<SceneProps> = () => <CtaScene series="#JSBizarro" file="proximo.js" />;

export const MATH_MAX: ReelDef = {
  id: "JSB10-MathMax",
  title: "Math.max()",
  titleMono: true,
  titleSize: 110,
  script,
  scenes: { hook: Hook, values: Values, why: Why, fix: Fix, cta: Cta },
  timings: TIMINGS,
};
