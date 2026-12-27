import React from "react";
import { Editor } from "../../components/Editor";
import { Big, Chip, Pop, Row, Stamp, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { CutoffTimeline, IaCta } from "../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "hook", caption: "A IA te sugeriu uma função que já foi removida da biblioteca? Tem explicação.", tts: "" },
  {
    id: "cutoff",
    caption: "Todo modelo é treinado com dados até uma certa data. Isso se chama data de corte. Tudo que saiu depois disso, o modelo simplesmente não viu.",
    tts: "",
  },
  {
    id: "change",
    caption:
      "E programação muda rápido. Uma biblioteca lança versão nova, muda o nome de uma função, e a IA continua recomendando o jeito antigo, com toda a confiança.",
    tts: "",
  },
  {
    id: "fix",
    caption: "A solução: diga a versão que você usa, e mande a documentação atual junto do pedido. Muitas ferramentas já fazem isso, buscando a documentação na hora.",
    tts: "",
  },
  { id: "rule", caption: "A IA sabe muito. Mas o que ela sabe tem data de validade.", tts: "" },
  { id: "cta", caption: "Segue pra entender a IA por dentro.", tts: "" },
];

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="app.js"
      minLines={5}
      lines={[{ text: "const user = await api.getUser(1);" }, { text: "TypeError: api.getUser", instant: true, at: cue("removida"), color: C.red }, { text: "is not a function", instant: true, at: cue("removida"), color: C.red }]}
    />
    <Vis>
      <div style={{ position: "relative" }}>
        <Pop at={cue("sugeriu")}>
          <Big size={110} mono color={C.text} glow={false}>
            getUser()
          </Big>
        </Pop>
        <Stamp at={cue("removida")} text="REMOVIDA" />
      </div>
    </Vis>
  </>
);

const Cutoff: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="treino.md" minLines={5} lines={[{ text: "// dados de treino: até X", at: cue("data") }, { text: "// depois de X: 🙈", at: cue("depois") }]} />
    <Vis>
      <CutoffTimeline at={cue("treinado")} cutAt={cue("corte")} afterAt={cue("depois")} />
    </Vis>
  </>
);

const Change: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="CHANGELOG.md" minLines={5} lines={[{ text: "## v4.0", at: cue("versão") }, { text: "- getUser() → fetchUser()", at: cue("nome") }]} />
    <Vis gap={22}>
      <Row at={cue("versão")} left="v3: getUser()" right="antigo" size={48} rightColor={C.dim} />
      <Row at={cue("nome")} left="v4: fetchUser()" right="novo ✓" size={48} />
      <Row at={cue("antigo")} left="IA sugere: getUser()" right="✗" ok={false} size={48} />
    </Vis>
  </>
);

const Fix: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="prompt.txt" minLines={5} lines={[{ text: "Uso a lib v4.0.", at: cue("versão") }, { text: "Docs atuais: (colado abaixo)", at: cue("documentação") }]} />
    <Vis gap={26}>
      <Pop at={cue("versão")}>
        <Chip size={48}>{"📌 diga a versão"}</Chip>
      </Pop>
      <Pop at={cue("documentação")}>
        <Chip size={48}>{"📄 mande a doc atual"}</Chip>
      </Pop>
      <Pop at={cue("ferramentas")}>
        <Chip size={40} color={C.func}>
          {"🔌 ferramentas que buscam a doc"}
        </Chip>
      </Pop>
    </Vis>
  </>
);

const Rule: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="ia.md" minLines={5} lines={[{ text: "// conhecimento com validade ⏳" }]} />
    <Vis>
      <Pop at={cue("validade")}>
        <Big size={120}>{"data de\nvalidade ⏳"}</Big>
      </Pop>
    </Vis>
  </>
);

export const IA_CUTOFF: ReelDef = {
  id: "IA09-Cutoff",
  title: "Data de corte",
  titleSize: 108,
  script,
  scenes: { hook: Hook, cutoff: Cutoff, change: Change, fix: Fix, rule: Rule, cta: IaCta },
  timings: TIMINGS,
};
