import React from "react";
import { Editor } from "../../components/Editor";
import { Big, CtaScene, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "hook",
    caption: 'O texto "5" menos 2 dá 3. Mas o texto "5" mais 2 dá 52. Como assim?',
    tts: "O texto cinco menos dois dá três. Mas o texto cinco mais dois dá cinquenta e dois. Como assim?",
  },
  {
    id: "minus",
    caption: "O sinal de menos só funciona com números. Então o JavaScript converte o texto pra número: 5 menos 2, 3.",
    tts: "O sinal de menos só funciona com números. Então o JavaScript converte o texto pra número: cinco menos dois, três.",
  },
  {
    id: "plus",
    caption: "Mas o sinal de mais também junta textos. Se um dos lados é texto, ele transforma tudo em texto e cola: 5 com 2, 52.",
    tts: "Mas o sinal de mais também junta textos. Se um dos lados é texto, ele transforma tudo em texto e cola: cinco com dois, cinquenta e dois.",
  },
  {
    id: "fix",
    caption: "Pegou um número de um input? Converta antes com Number. Aí 5 mais 2 dá 7, como deveria.",
    tts: "Pegou um número de um input? Converta antes com Number. Aí cinco mais dois dá sete, como deveria.",
  },
  { id: "cta", caption: "Segue pra mais JavaScript bizarro.", tts: "Segue pra mais JavaScript bizarro." },
];

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="node"
      minLines={5}
      lines={[
        { text: '> "5" - 2' },
        { text: "3", instant: true, at: cue("3"), color: C.number },
        { text: '> "5" + 2', at: cue("Mas") },
        { text: "'52'", instant: true, at: cue("52") },
      ]}
    />
    <Vis gap={30}>
      <Row at={cue("menos")} left={'"5" - 2'} right="3" size={60} />
      <Row at={cue("mais")} left={'"5" + 2'} right={'"52"'} ok={false} size={60} />
      <Pop at={cue("Como")}>
        <Big size={150}>?!</Big>
      </Pop>
    </Vis>
  </>
);

const Minus: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="menos.js" minLines={5} lines={[{ text: "// - só existe pra números" }, { text: '"5" - 2  →  5 - 2', at: cue("converte") }]} />
    <Vis gap={18}>
      <Row at={4} left={'"5" - 2'} right="" size={56} />
      <Row at={cue("converte")} left="5 - 2" right="texto → número" size={56} rightColor={C.dim} />
      <Pop at={cue("3")}>
        <Big size={160} mono>
          3
        </Big>
      </Pop>
    </Vis>
  </>
);

const Plus: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="mais.js" minLines={5} lines={[{ text: "// + soma números" }, { text: "// + também junta textos", at: cue("junta") }, { text: '"5" + 2  →  "5" + "2"', at: cue("transforma") }]} />
    <Vis gap={18}>
      <Row at={4} left={'"5" + 2'} right="" size={56} />
      <Row at={cue("transforma")} left={'"5" + "2"'} right="número → texto" size={56} rightColor={C.dim} />
      <Pop at={cue("cola")}>
        <Big size={160} mono color={C.red}>
          {'"52"'}
        </Big>
      </Pop>
    </Vis>
  </>
);

const Fix: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="form.js"
      minLines={5}
      lines={[{ text: "// input.value é SEMPRE texto" }, { text: "const qtd = Number(input.value);", at: cue("Number") }, { text: "qtd + 2  // 7 ✓" }]}
    />
    <Vis gap={30}>
      <Row at={cue("input")} left={'input.value + 2'} right={'"52"'} ok={false} size={50} />
      <Row at={cue("Number")} left={'Number("5") + 2'} right="7" size={50} />
    </Vis>
  </>
);

const Cta: React.FC<SceneProps> = () => <CtaScene series="#JSBizarro" file="proximo.js" />;

export const STRING_MATH: ReelDef = {
  id: "JSB05-StringMath",
  title: '"5" + 2',
  titleMono: true,
  titleSize: 112,
  script,
  scenes: { hook: Hook, minus: Minus, plus: Plus, fix: Fix, cta: Cta },
  timings: TIMINGS,
};
