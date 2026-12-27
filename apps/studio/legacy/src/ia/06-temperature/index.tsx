import React from "react";
import { Editor } from "../../components/Editor";
import { Label, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { IaCta, ProbBars } from "../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "hook", caption: "Você faz a mesma pergunta duas vezes pra IA e recebe duas respostas diferentes. Bug? Não. É de propósito.", tts: "" },
  {
    id: "sample",
    caption: "Lembra que a IA calcula a chance de cada próximo token? Ela não escolhe sempre o mais provável. Ela sorteia, usando essas chances como peso.",
    tts: "",
  },
  {
    id: "low",
    caption: "Quem controla esse sorteio é a temperatura. Temperatura baixa: ela quase sempre escolhe o token mais provável. Respostas previsíveis e repetidas.",
    tts: "",
  },
  { id: "high", caption: "Temperatura alta: tokens menos prováveis ganham espaço. Mais criatividade, e mais chance de besteira.", tts: "" },
  { id: "use", caption: "Pra código, quanto mais previsível, melhor. Pra brainstorm de ideias, um pouco de caos ajuda.", tts: "" },
  { id: "cta", caption: "Segue pra entender a IA por dentro.", tts: "" },
];

const LABELS = ["azul", "lindo", "cinza", "enorme"];
const BASE = [62, 18, 12, 8];
const LOW = [96, 2, 1.5, 0.5];
const HIGH = [32, 25, 23, 20];
const TITLE = 'próximo token depois de: "o céu é"';

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="chat"
      minLines={5}
      lines={[{ text: "> me dá um nome pra um app" }, { text: "IA: TaskFlow", at: cue("duas") }, { text: "> me dá um nome pra um app", at: cue("recebe") }, { text: "IA: Organiza+", at: cue("respostas") }]}
    />
    <Vis gap={24}>
      <Row at={cue("duas")} left="resposta 1" right="TaskFlow" size={50} rightColor={C.func} />
      <Row at={cue("respostas")} left="resposta 2" right="Organiza+" size={50} rightColor={C.number} />
      <Pop at={cue("propósito")}>
        <Label size={56}>
          não é bug: <span style={{ color: C.accent }}>é de propósito</span>
        </Label>
      </Pop>
    </Vis>
  </>
);

const Sample: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="sorteio.js" minLines={5} lines={[{ text: "// não é: sempre o maior" }, { text: "// é: sorteio com peso 🎲", at: cue("sorteia") }]} />
    <Vis>
      <ProbBars title={TITLE} labels={LABELS} values={BASE} at={cue("chance")} spinAt={cue("sorteia")} pickAt={cue("peso")} pick={1} />
    </Vis>
  </>
);

const Low: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="config.json" minLines={5} lines={[{ text: '{ "temperature": 0.2 }', at: cue("baixa") }]} />
    <Vis gap={20}>
      <Pop at={cue("baixa")}>
        <Label size={56} color={C.func}>
          🧊 temperatura baixa
        </Label>
      </Pop>
      <ProbBars title={TITLE} labels={LABELS} values={LOW} from={BASE} at={cue("baixa")} pickAt={cue("escolhe")} pick={0} />
    </Vis>
  </>
);

const High: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="config.json" minLines={5} lines={[{ text: '{ "temperature": 1.5 }', at: cue("alta") }]} />
    <Vis gap={20}>
      <Pop at={cue("alta")}>
        <Label size={56} color={C.red}>
          🔥 temperatura alta
        </Label>
      </Pop>
      <ProbBars title={TITLE} labels={LABELS} values={HIGH} from={LOW} at={cue("alta")} spinAt={cue("criatividade")} pickAt={cue("besteira")} pick={3} />
    </Vis>
  </>
);

const Use: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="config.json" minLines={5} lines={[{ text: "// código   → baixa 🧊", at: cue("código") }, { text: "// ideias   → média/alta 🔥", at: cue("brainstorm") }]} />
    <Vis gap={26}>
      <Row at={cue("código")} left="💻 código" right="previsível" size={52} />
      <Row at={cue("brainstorm")} left="💡 ideias" right="um pouco de caos" size={52} rightColor={C.number} />
    </Vis>
  </>
);

export const IA_TEMPERATURE: ReelDef = {
  id: "IA06-Temperature",
  title: "Temperatura",
  script,
  scenes: { hook: Hook, sample: Sample, low: Low, high: High, use: Use, cta: IaCta },
  timings: TIMINGS,
};
