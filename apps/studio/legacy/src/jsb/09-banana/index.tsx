import React from "react";
import { Editor } from "../../components/Editor";
import { Big, Chip, CtaScene, Label, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "hook",
    caption: 'Essa linha de JavaScript escreve "banana". E não tem nenhum "n" no código.',
    tts: "Essa linha de JavaScript escreve banana. E não tem nenhum ene no código.",
  },
  {
    id: "trick",
    caption: 'O segredo é esse + sozinho antes do "a". Ele tenta converter a letra "a" em número. Como não dá, vira NaN.',
    tts: "O segredo é esse mais sozinho antes do a. Ele tenta converter a letra a em número. Como não dá, vira NaN.",
  },
  {
    id: "build",
    caption: '"b" mais "a" é "ba". Mais NaN, vira "baNaN". Mais "a": "baNaNa". E o toLowerCase deixa tudo minúsculo.',
    tts: "Bê mais a, é ba. Mais NaN, vira banan. Mais a: banana. E o to lower case deixa tudo minúsculo.",
  },
  {
    id: "lesson",
    caption: "Moral da história: o + sozinho converte qualquer coisa em número. E quando não consegue, ele não dá erro: devolve NaN em silêncio.",
    tts: "Moral da história: o mais sozinho converte qualquer coisa em número. E quando não consegue, ele não dá erro: devolve NaN em silêncio.",
  },
  { id: "cta", caption: "Segue pra mais JavaScript bizarro.", tts: "Segue pra mais JavaScript bizarro." },
];

const CODE = [{ text: '("b" + "a" + +"a" + "a")' }, { text: "  .toLowerCase()" }];

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="banana.js" minLines={5} lines={[...CODE, { text: "// 'banana'", at: cue("banana"), color: C.accent }]} />
    <Vis gap={40}>
      <Pop at={cue("banana")}>
        <Big size={170} mono>
          {'"banana"'}
        </Big>
      </Pop>
      <Pop at={cue("nenhum")}>
        <Chip color={C.red}>{'nenhum "n" no código 🍌'}</Chip>
      </Pop>
    </Vis>
  </>
);

const Trick: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="banana.js" minLines={5} lines={CODE} highlights={[{ line: 0, from: 0, at: cue("segredo") }]} />
    <Vis gap={30}>
      <Pop at={cue("segredo")}>
        <Big size={180} mono color={C.text} glow={false}>
          {'+"a"'}
        </Big>
      </Pop>
      <Pop at={cue("converter")}>
        <Label color={C.dim}>texto → número?</Label>
      </Pop>
      <Pop at={cue("NaN")}>
        <Big size={150} mono color={C.red}>
          NaN
        </Big>
      </Pop>
    </Vis>
  </>
);

const Build: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="banana.js" minLines={5} lines={CODE} highlights={[{ line: 1, from: 0, at: cue("toLowerCase") }]} />
    <Vis gap={20}>
      <Row at={cue("ba")} left={'"b" + "a"'} right={'"ba"'} size={48} />
      <Row at={cue("baNaN")} left={'"ba" + NaN'} right={'"baNaN"'} size={48} />
      <Row at={cue("baNaNa")} left={'"baNaN" + "a"'} right={'"baNaNa"'} size={48} />
      <Row at={cue("toLowerCase")} left=".toLowerCase()" right={'"banana" 🍌'} size={48} />
    </Vis>
  </>
);

const Lesson: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("converte");
  return (
    <>
      <Editor file="unario.js" minLines={5} lines={[{ text: "// + sozinho = vira número" }, { text: "// sem erro, só NaN 🤫", at: cue("silêncio") }]} />
      <Vis gap={24}>
        <Row at={at} left={'+"42"'} right="42" />
        <Row at={at + 10} left={'+""'} right="0" />
        <Row at={at + 20} left="+true" right="1" />
        <Row at={cue("silêncio")} left={'+"abc"'} right="NaN" ok={false} />
      </Vis>
    </>
  );
};

const Cta: React.FC<SceneProps> = () => <CtaScene series="#JSBizarro" file="proximo.js" />;

export const BANANA: ReelDef = {
  id: "JSB09-Banana",
  title: '"baNaNa"',
  titleMono: true,
  script,
  scenes: { hook: Hook, trick: Trick, build: Build, lesson: Lesson, cta: Cta },
  timings: TIMINGS,
};
