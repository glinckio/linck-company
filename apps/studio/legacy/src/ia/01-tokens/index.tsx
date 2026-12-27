import React from "react";
import { Editor } from "../../components/Editor";
import { Big, Label, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { Counter, IaCta, ProbBars, TokenChips } from "../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "hook", caption: "Quando a IA escreve código, ela não pensa no programa inteiro de uma vez. Ela escreve um pedacinho por vez.", tts: "" },
  { id: "token", caption: "Cada pedacinho se chama token. Pode ser uma palavra, parte de uma palavra, ou até um parêntese.", tts: "" },
  {
    id: "prob",
    caption:
      "A cada passo, o modelo olha tudo que veio antes e calcula a chance de cada token vir em seguida. Depois de function soma, por exemplo, o abre parênteses tem quase cem por cento de chance.",
    tts: "",
  },
  { id: "loop", caption: "Ela escolhe um, coloca no final, e repete. Milhares de vezes, até o código ficar pronto.", tts: "" },
  { id: "predict", caption: "Ou seja: a IA não copia código de um banco de dados. Ela prevê, token por token, o que faz mais sentido vir depois.", tts: "" },
  { id: "cta", caption: "Segue pra entender a IA por dentro.", tts: "" },
];

const TOKENS = ["function", " soma", "(", "a", ",", " b", ")", " {"];

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="soma.js" minLines={5} cps={10} lines={[{ text: "function soma(a, b) {" }]} />
    <Vis gap={20}>
      <Pop at={cue("inteiro")}>
        <Label color={C.dim} size={52}>
          não o programa inteiro...
        </Label>
      </Pop>
      <Pop at={cue("pedacinho")}>
        <Big size={120}>{"um pedacinho\npor vez"}</Big>
      </Pop>
    </Vis>
  </>
);

const Token: React.FC<SceneProps> = ({ cue }) => {
  const pal = cue("palavra"), parte = cue("parte"), par = cue("parêntese");
  return (
    <>
      <Editor file="soma.js" minLines={5} lines={[{ text: "function soma(a, b) {" }]} cps={200} />
      <Vis gap={40}>
        <TokenChips
          tokens={TOKENS}
          at={cue("token")}
          hl={(i, f) => (f >= par && (i === 2 || i === 6) ? C.accent : f >= parte && i === 1 ? C.accent : f >= pal && i === 0 ? C.accent : f >= pal ? "rgba(255,255,255,0.25)" : null)}
        />
        <Pop at={cue("token")}>
          <Big size={90}>= tokens</Big>
        </Pop>
      </Vis>
    </>
  );
};

const Prob: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("calcula");
  return (
    <>
      <Editor file="soma.js" minLines={5} lines={[{ text: "function soma" }]} cps={200} />
      <Vis>
        <ProbBars title="próximo token depois de: function soma" labels={["(", " =", " {", " ;"]} values={[97, 1.5, 1, 0.5]} at={at} pickAt={cue("abre")} pick={0} />
      </Vis>
    </>
  );
};

const Loop: React.FC<SceneProps> = ({ cue }) => {
  const r = cue("repete");
  return (
    <>
      <Editor
        file="soma.js"
        minLines={5}
        cps={16}
        lines={[{ text: "function soma(a, b) {" }, { text: "  return a + b;", at: r }, { text: "}" }]}
      />
      <Vis gap={30}>
        <Pop at={cue("escolhe")}>
          <Label size={54}>
            escolhe → <span style={{ color: C.accent }}>coloca</span> → repete
          </Label>
        </Pop>
        <Counter at={cue("Milhares")} to={4812} dur={50} label="tokens gerados" />
      </Vis>
    </>
  );
};

const Predict: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="ia.md" minLines={5} lines={[{ text: "// não é copiar e colar" }, { text: "// é prever o próximo token", at: cue("prevê") }]} />
    <Vis gap={30}>
      <Row at={cue("copia")} left="copia de um banco" right="✗" ok={false} size={50} />
      <Row at={cue("prevê")} left="prevê token por token" right="✓" size={50} />
    </Vis>
  </>
);

export const IA_TOKENS: ReelDef = {
  id: "IA01-Tokens",
  title: "Token por token",
  titleSize: 104,
  script,
  scenes: { hook: Hook, token: Token, prob: Prob, loop: Loop, predict: Predict, cta: IaCta },
  timings: TIMINGS,
};
