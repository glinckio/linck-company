import React from "react";
import { Editor } from "../../components/Editor";
import { Big, Chip, CtaScene, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C, FONT_MONO } from "../../theme";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "hook",
    caption: "Converter os textos 1, 2 e 3 pra número com map e parseInt dá... 1, NaN, NaN.",
    tts: "Converter os textos um, dois e três pra número com map e parseInt dá... um, NaN, NaN.",
  },
  {
    id: "why",
    caption: "O map não passa só o valor. Ele passa o valor e o índice. E o parseInt entende o segundo argumento como a base numérica.",
    tts: "O map não passa só o valor. Ele passa o valor e o índice. E o parseInt entende o segundo argumento como a base numérica.",
  },
  {
    id: "calls",
    caption: "Base 0 vira base 10: dá 1. Base 1 não existe: NaN. E na base 2, o dígito 3 não existe: NaN.",
    tts: "Base zero vira base dez: dá um. Base um não existe: NaN. E na base dois, o dígito três não existe: NaN.",
  },
  {
    id: "fix",
    caption: "Solução: use map(Number). Ou passe a base 10 de forma explícita.",
    tts: "Solução: use map de Number. Ou passe a base dez de forma explícita.",
  },
  { id: "cta", caption: "Segue pra mais JavaScript bizarro.", tts: "Segue pra mais JavaScript bizarro." },
];

const Result: React.FC<{ vals: string[]; bad?: boolean[] }> = ({ vals, bad = [] }) => (
  <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 100, color: C.text, whiteSpace: "pre" }}>
    [
    {vals.map((v, i) => (
      <span key={i}>
        <span style={{ color: bad[i] ? C.red : C.accent, textShadow: `0 0 26px ${bad[i] ? C.red : C.accent}88` }}>{v}</span>
        {i < vals.length - 1 ? ", " : ""}
      </span>
    ))}
    ]
  </div>
);

const Hook: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("dá");
  return (
    <>
      <Editor file="node" minLines={5} lines={[{ text: '> ["1", "2", "3"].map(parseInt)' }, { text: "[ 1, NaN, NaN ]", instant: true, at, color: C.red }]} />
      <Vis gap={40}>
        <Pop at={cue("Converter")}>
          <Big size={80} mono color={C.text} glow={false}>
            {'["1", "2", "3"]'}
          </Big>
        </Pop>
        <Pop at={at + 6}>
          <Result vals={["1", "NaN", "NaN"]} bad={[false, true, true]} />
        </Pop>
      </Vis>
    </>
  );
};

const Why: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="assinaturas.js"
      minLines={5}
      lines={[{ text: "arr.map((valor, indice) => ...)", at: cue("passa", 2) }, { text: "parseInt(texto, base)", at: cue("parseInt") }]}
    />
    <Vis gap={40}>
      <Pop at={cue("índice")}>
        <Chip size={44}>{"map → (valor, índice)"}</Chip>
      </Pop>
      <Pop at={cue("base")}>
        <Chip size={44} color={C.number}>
          {"parseInt → (texto, base)"}
        </Chip>
      </Pop>
    </Vis>
  </>
);

const Calls: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="por-baixo.js" minLines={5} lines={[{ text: "// o que o map realmente chama:" }, { text: 'parseInt("1", 0)' }, { text: 'parseInt("2", 1)', at: cue("base", 3) }, { text: 'parseInt("3", 2)', at: cue("base", 4) }]} />
    <Vis gap={26}>
      <Row at={cue("Base")} left={'parseInt("1", 0)'} right="1" size={48} />
      <Row at={cue("base", 3)} left={'parseInt("2", 1)'} right="NaN" ok={false} size={48} />
      <Row at={cue("base", 4)} left={'parseInt("3", 2)'} right="NaN" ok={false} size={48} />
    </Vis>
  </>
);

const Fix: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="solucao.js"
      minLines={5}
      lines={[{ text: '["1", "2", "3"].map(Number)', at: cue("map(Number)") }, { text: "// [1, 2, 3] ✓", color: C.accent }, { text: ".map(s => parseInt(s, 10))", at: cue("base") }]}
    />
    <Vis>
      <Pop at={cue("map(Number)") + 10}>
        <Result vals={["1", "2", "3"]} />
      </Pop>
    </Vis>
  </>
);

const Cta: React.FC<SceneProps> = () => <CtaScene series="#JSBizarro" file="proximo.js" />;

export const PARSEINT: ReelDef = {
  id: "JSB08-ParseInt",
  title: "map(parseInt)",
  titleMono: true,
  titleSize: 100,
  script,
  scenes: { hook: Hook, why: Why, calls: Calls, fix: Fix, cta: Cta },
  timings: TIMINGS,
};
