import React from "react";
import { Editor } from "../../components/Editor";
import { Big, Chip, Label, Pop, Row, Stamp, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { IaCta } from "../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "hook", caption: "Faz um login. Esse é o pior jeito de pedir código pra uma IA.", tts: "" },
  {
    id: "guess",
    caption: "Ela não conhece seu projeto. Então ela chuta: chuta a linguagem, a biblioteca, o banco de dados. E chute vira código que não encaixa.",
    tts: "",
  },
  {
    id: "three",
    caption:
      "Um bom pedido tem três coisas. Contexto: qual stack, qual arquivo, o que já existe. Exemplo: um trecho de código parecido do seu projeto. E critério de pronto: o que precisa funcionar, e como testar.",
    tts: "",
  },
  {
    id: "better",
    caption: "Faz um login vira: faz a rota de login em Express, usando o mesmo padrão do arquivo de usuários, e escreve um teste pra senha errada.",
    tts: "",
  },
  { id: "rule", caption: "Quanto menos a IA precisa adivinhar, menos ela erra.", tts: "" },
  { id: "cta", caption: "Segue pra entender a IA por dentro.", tts: "" },
];

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="prompt.txt" minLines={5} lines={[{ text: "faz um login" }]} />
    <Vis>
      <div style={{ position: "relative" }}>
        <Pop at={2}>
          <Big size={120} color={C.text} glow={false}>
            {'"faz um login"'}
          </Big>
        </Pop>
        <Stamp at={cue("pior")} text="PIOR PEDIDO" />
      </div>
    </Vis>
  </>
);

const Guess: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="ia-pensando.md" minLines={5} lines={[{ text: "// Python? JS? Java? 🤔", at: cue("linguagem") }, { text: "// Django? Express? 🤔", at: cue("biblioteca") }, { text: "// Postgres? Mongo? 🤔", at: cue("banco") }]} />
    <Vis gap={30}>
      <div style={{ display: "flex", gap: 18 }}>
        <Pop at={cue("linguagem")}>
          <Chip size={40} color={C.number}>
            linguagem?
          </Chip>
        </Pop>
        <Pop at={cue("biblioteca")}>
          <Chip size={40} color={C.number}>
            biblioteca?
          </Chip>
        </Pop>
        <Pop at={cue("banco")}>
          <Chip size={40} color={C.number}>
            banco?
          </Chip>
        </Pop>
      </div>
      <Pop at={cue("encaixa")}>
        <Label size={54} color={C.red}>
          código que não encaixa 🧩❌
        </Label>
      </Pop>
    </Vis>
  </>
);

const Three: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="bom-pedido.md" minLines={5} lines={[{ text: "1. contexto", at: cue("Contexto") }, { text: "2. exemplo", at: cue("Exemplo") }, { text: "3. critério de pronto", at: cue("critério") }]} />
    <Vis gap={22}>
      <Row at={cue("Contexto")} left="1. Contexto" right="stack, arquivo" size={48} rightColor={C.dim} />
      <Row at={cue("Exemplo")} left="2. Exemplo" right="código parecido" size={48} rightColor={C.dim} />
      <Row at={cue("critério")} left="3. Critério" right="como testar" size={48} rightColor={C.dim} />
    </Vis>
  </>
);

const Better: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="prompt.txt"
      minLines={5}
      cps={60}
      lines={[
        { text: "Crie a rota POST /login em Express", at: cue("rota") },
        { text: "Siga o padrão de routes/users.js", at: cue("padrão") },
        { text: "Teste: senha errada → 401", at: cue("teste") },
      ]}
    />
    <Vis gap={24}>
      <Row at={cue("Express")} left="Express" right="contexto" size={48} rightColor={C.func} />
      <Row at={cue("usuários")} left="routes/users.js" right="exemplo" size={48} rightColor={C.number} />
      <Row at={cue("errada")} left="senha errada → 401" right="critério" size={48} rightColor={C.keyword} />
    </Vis>
  </>
);

const Rule: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="regra.md" minLines={5} lines={[{ text: "// menos chute = menos erro" }]} />
    <Vis gap={20}>
      <Pop at={cue("adivinhar")}>
        <Big size={110}>{"menos chute"}</Big>
      </Pop>
      <Pop at={cue("erra")}>
        <Big size={110} color={C.text} glow={false}>
          {"= menos erro"}
        </Big>
      </Pop>
    </Vis>
  </>
);

export const IA_PROMPT: ReelDef = {
  id: "IA07-Prompt",
  title: "Como pedir código",
  titleSize: 92,
  script,
  scenes: { hook: Hook, guess: Guess, three: Three, better: Better, rule: Rule, cta: IaCta },
  timings: TIMINGS,
};
