import React from "react";
import { Editor } from "../../components/Editor";
import { Big, Label, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { Card, IaCta } from "../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "hook", caption: "Como uma IA aprende a programar? Em duas grandes fases.", tts: "" },
  {
    id: "pretrain",
    caption:
      "Primeiro, o pré-treino. O modelo lê uma quantidade absurda de texto e código, e treina uma única tarefa: adivinhar o próximo token. Errou? Os números internos dele são ajustados um pouquinho. Isso se repete trilhões de vezes.",
    tts: "",
  },
  { id: "result", caption: "No fim, ele sabe completar texto muito bem. Mas ainda não sabe conversar, nem seguir instruções.", tts: "" },
  {
    id: "finetune",
    caption:
      "Aí vem a segunda fase: o ajuste fino. O modelo treina com exemplos de pergunta e resposta, e recebe notas de pessoas, e de outros sistemas, dizendo qual resposta foi melhor.",
    tts: "",
  },
  { id: "end", caption: "É isso que transforma um completador de texto num assistente que entende o seu pedido.", tts: "" },
  { id: "cta", caption: "Segue pra entender a IA por dentro.", tts: "" },
];

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="treino.md" minLines={5} lines={[{ text: "# como a IA aprende" }]} />
    <Vis>
      <div style={{ display: "flex", gap: 30 }}>
        <Pop at={cue("duas")}>
          <Card title="1. Pré-treino" lines={["ler muito", "prever token"]} width={430} />
        </Pop>
        <Pop at={cue("fases")}>
          <Card title="2. Ajuste fino" lines={["exemplos", "notas"]} color={C.func} width={430} />
        </Pop>
      </div>
    </Vis>
  </>
);

const Pretrain: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="pre-treino.log"
      minLines={5}
      lines={[
        { text: "texto: function soma(a, b) { return a ▢", at: cue("adivinhar") },
        { text: "palpite: -   ✗ (certo: +)", at: cue("Errou"), color: C.red },
        { text: "ajusta pesos...", at: cue("ajustados"), color: C.dim },
      ]}
    />
    <Vis gap={26}>
      <Pop at={cue("absurda")}>
        <Label size={50}>📚 texto + código da internet</Label>
      </Pop>
      <Row at={cue("Errou")} left="palpite errado" right="ajusta um pouquinho" size={42} ok={false} />
      <Pop at={cue("repete")}>
        <Big size={100}>× trilhões</Big>
      </Pop>
    </Vis>
  </>
);

const Result: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="modelo-base" minLines={5} lines={[{ text: "> qual a capital da França?" }, { text: "qual a capital da Itália? qual a", at: cue("conversar"), color: C.dim }]} />
    <Vis gap={22}>
      <Row at={cue("completar")} left="completar texto" right="✓" size={50} />
      <Row at={cue("conversar")} left="conversar" right="✗" ok={false} size={50} />
      <Row at={cue("instruções")} left="seguir instruções" right="✗" ok={false} size={50} />
    </Vis>
  </>
);

const Finetune: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="ajuste-fino.json" minLines={5} lines={[{ text: '{ "pergunta": "...",', at: cue("exemplos") }, { text: '  "resposta": "..." }' }, { text: "A 👍  vs  B 👎", at: cue("notas") }]} />
    <Vis gap={30}>
      <div style={{ display: "flex", gap: 30 }}>
        <Pop at={cue("pergunta")}>
          <Card title="Resposta A" lines={[]} width={420}>
            <Pop at={cue("notas")}>
              <div style={{ fontSize: 70, marginTop: 10 }}>👍</div>
            </Pop>
          </Card>
        </Pop>
        <Pop at={cue("resposta")}>
          <Card title="Resposta B" lines={[]} color={C.dim} width={420}>
            <Pop at={cue("notas")}>
              <div style={{ fontSize: 70, marginTop: 10 }}>👎</div>
            </Pop>
          </Card>
        </Pop>
      </div>
      <Pop at={cue("pessoas")}>
        <Label size={44}>notas de pessoas 🧑 e de outros sistemas 🤖</Label>
      </Pop>
    </Vis>
  </>
);

const End: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="treino.md" minLines={5} lines={[{ text: "pré-treino + ajuste fino" }, { text: "= assistente ✓", at: cue("assistente"), color: C.accent }]} />
    <Vis gap={20}>
      <Pop at={cue("completador")}>
        <Big size={80} color={C.dim} glow={false}>
          completador de texto
        </Big>
      </Pop>
      <Pop at={cue("assistente") - 6}>
        <Big size={90}>↓</Big>
      </Pop>
      <Pop at={cue("assistente")}>
        <Big size={100}>assistente 🤖</Big>
      </Pop>
    </Vis>
  </>
);

export const IA_TRAINING: ReelDef = {
  id: "IA10-Training",
  title: "Treinamento",
  script,
  scenes: { hook: Hook, pretrain: Pretrain, result: Result, finetune: Finetune, end: End, cta: IaCta },
  timings: TIMINGS,
};
