import React from "react";
import { useCurrentFrame } from "remotion";
import { Editor } from "../../components/Editor";
import { Big, CtaScene, Label, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "hook",
    caption: "Um array vazio é igual ao contrário dele mesmo. E o JavaScript jura que é verdade.",
    tts: "Um array vazio é igual ao contrário dele mesmo. E o JavaScript jura que é verdade.",
  },
  {
    id: "steps",
    caption: "O culpado é o ==. Ele converte os tipos antes de comparar. O ![] vira false, false vira 0, o array vazio vira texto vazio, que também vira 0. 0 == 0: true.",
    tts: "O culpado é o igual duplo. Ele converte os tipos antes de comparar. O não array vira false, false vira zero, o array vazio vira texto vazio, que também vira zero. Zero igual a zero: true.",
  },
  {
    id: "table",
    caption: "Por isso, texto vazio é igual a zero, o texto 1 é igual ao número 1, e null é igual a undefined.",
    tts: "Por isso, texto vazio é igual a zero, o texto um é igual ao número um, e null é igual a undefined.",
  },
  {
    id: "strict",
    caption: "Já o === não converte nada. Se o tipo é diferente, é false e pronto.",
    tts: "Já o igual triplo não converte nada. Se o tipo é diferente, é false e pronto.",
  },
  { id: "fix", caption: "Regra de ouro: use sempre o ===.", tts: "Regra de ouro: use sempre o igual triplo." },
  { id: "cta", caption: "Segue pra mais JavaScript bizarro.", tts: "Segue pra mais JavaScript bizarro." },
];

const Hook: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("verdade");
  return (
    <>
      <Editor file="node" minLines={5} lines={[{ text: "> [] == ![]" }, { text: "true", instant: true, at, color: C.accent }]} />
      <Vis gap={40}>
        <Pop at={4}>
          <Big size={150} mono color={C.text} glow={false}>
            {"[] == ![]"}
          </Big>
        </Pop>
        <Pop at={at}>
          <Big size={170} mono>
            {"true ?!"}
          </Big>
        </Pop>
      </Vis>
    </>
  );
};

const Steps: React.FC<SceneProps> = ({ cue }) => {
  const frame = useCurrentFrame();
  const steps: [string, number][] = [
    ["[] == ![]", 0],
    ["[] == false", cue("false")],
    ["[] == 0", cue("0")],
    ['"" == 0', cue("texto")],
    ["0 == 0", cue("também")],
  ];
  const trueAt = cue("true");
  const active = steps.filter(([, at]) => frame >= at).length - 1;
  return (
    <>
      <Editor file="coercao.js" minLines={5} lines={[{ text: "// == converte os tipos" }, { text: "// antes de comparar" }, { text: "[] == ![]", at: cue("converte") }]} />
      <Vis gap={14}>
        {steps.map(([expr, at], i) => (
          <div key={expr} style={{ opacity: i === active ? 1 : 0.45 }}>
            <Row at={at} left={expr} right={i === 0 ? "" : "↓"} size={44} />
          </div>
        ))}
        <Pop at={trueAt}>
          <Big size={90} mono>
            true
          </Big>
        </Pop>
      </Vis>
    </>
  );
};

const PAIRS: [string, string][] = [
  ['"" == 0', "texto"],
  ['"1" == 1', "1"],
  ["null == undefined", "null"],
];

const Table: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="node" minLines={5} lines={PAIRS.map(([e, w]) => ({ text: `> ${e}  // true`, at: cue(w) }))} />
    <Vis gap={26}>
      {PAIRS.map(([e, w]) => (
        <Row key={e} at={cue(w)} left={e} right="true" />
      ))}
    </Vis>
  </>
);

const Strict: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("===");
  const f = cue("false");
  return (
    <>
      <Editor file="node" minLines={5} lines={PAIRS.map(([e], i) => ({ text: `> ${e.replace("==", "===")}  // false`, at: at + i * 10 }))} />
      <Vis gap={26}>
        {PAIRS.map(([e], i) => (
          <Row key={e} at={at + i * 10} left={e.replace("==", "===")} right="false" ok={false} />
        ))}
        <Pop at={f}>
          <Label color={C.dim}>tipo diferente = false</Label>
        </Pop>
      </Vis>
    </>
  );
};

const Fix: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="regra.js" minLines={5} lines={[{ text: "if (idade === 18) {" }, { text: "  // compara valor E tipo" }, { text: "}" }]} />
    <Vis gap={20}>
      <Pop at={cue("sempre")}>
        <Big size={240} mono>
          ===
        </Big>
      </Pop>
      <Pop at={cue("sempre") + 8}>
        <Label size={60}>sempre.</Label>
      </Pop>
    </Vis>
  </>
);

const Cta: React.FC<SceneProps> = () => <CtaScene series="#JSBizarro" file="proximo.js" />;

export const EQUALS: ReelDef = {
  id: "JSB02-Equals",
  title: "== vs ===",
  titleMono: true,
  titleSize: 110,
  script,
  scenes: { hook: Hook, steps: Steps, table: Table, strict: Strict, fix: Fix, cta: Cta },
  timings: TIMINGS,
};
