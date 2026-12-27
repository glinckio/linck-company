import React from "react";
import { Editor } from "../../components/Editor";
import { Big, Label, Pop, Row, Stamp, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { AgentLoop, Card, IaCta } from "../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "hook", caption: "Todo mundo fala de agente de IA. Mas qual a diferença pra um chatbot?", tts: "" },
  { id: "chatbot", caption: "O chatbot responde e para. Você pergunta, ele gera um texto, e o trabalho acaba aí.", tts: "" },
  {
    id: "agent",
    caption: "O agente funciona num loop. Ele pensa no próximo passo, usa uma ferramenta, como ler um arquivo ou rodar os testes, e lê o resultado.",
    tts: "",
  },
  { id: "retry", caption: "Se o teste falhou, ele corrige o código e roda de novo. E repete, até a tarefa terminar.", tts: "" },
  {
    id: "hands",
    caption: "A inteligência é a mesma. O que muda é que o agente tem mãos: ferramentas pra agir, e um loop pra conferir o próprio trabalho.",
    tts: "",
  },
  { id: "cta", caption: "Segue pra entender a IA por dentro.", tts: "" },
];

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="ia.md" minLines={5} lines={[{ text: "// agente = chatbot?" }]} />
    <Vis>
      <div style={{ display: "flex", gap: 40, alignItems: "center" }}>
        <Pop at={cue("chatbot")}>
          <Card title="💬 Chatbot" color={C.func} width={400} />
        </Pop>
        <Pop at={cue("diferença")}>
          <Big size={110}>?</Big>
        </Pop>
        <Pop at={cue("agente")}>
          <Card title="🤖 Agente" width={400} />
        </Pop>
      </div>
    </Vis>
  </>
);

const Chatbot: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="chat" minLines={5} lines={[{ text: "> como corrijo esse bug?", at: cue("pergunta") }, { text: "IA: tente mudar a linha 12...", at: cue("gera"), color: C.text }]} />
    <Vis gap={18}>
      <Row at={cue("pergunta")} left="1. você pergunta" right="" size={48} />
      <Row at={cue("gera")} left="2. ele gera texto" right="" size={48} />
      <div style={{ position: "relative", width: 900, height: 120 }}>
        <Stamp at={cue("acaba")} text="FIM" />
      </div>
    </Vis>
  </>
);

const Agent: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="agente.log"
      minLines={5}
      lines={[{ text: "🧠 próximo passo: ler o código", at: cue("pensa") }, { text: "🛠 read src/app.js", at: cue("arquivo") }, { text: "🛠 npm test", at: cue("testes") }, { text: "👀 resultado: 1 teste falhou", at: cue("resultado"), color: C.red }]}
    />
    <Vis>
      <AgentLoop at={cue("loop")} activeAt={[cue("pensa"), cue("ferramenta"), cue("resultado")]} />
    </Vis>
  </>
);

const Retry: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="agente.log"
      minLines={5}
      lines={[
        { text: "✗ 1 teste falhou", color: C.red, at: cue("falhou") },
        { text: "🛠 edita src/app.js", at: cue("corrige") },
        { text: "🛠 npm test", at: cue("roda") },
        { text: "✓ 12 testes passaram", color: C.accent, at: cue("terminar") },
      ]}
    />
    <Vis>
      <AgentLoop at={0} activeAt={[0]} spinFrom={cue("corrige")} laps={3} />
    </Vis>
  </>
);

const Hands: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="agente.md" minLines={5} lines={[{ text: "agente = modelo" }, { text: "      + ferramentas", at: cue("ferramentas") }, { text: "      + loop", at: cue("loop") }]} />
    <Vis gap={20}>
      <Row at={cue("inteligência")} left="🧠 mesmo modelo" right="=" size={48} rightColor={C.dim} />
      <Row at={cue("ferramentas")} left="🛠 ferramentas pra agir" right="+" size={48} />
      <Row at={cue("loop")} left="🔁 loop pra conferir" right="+" size={48} />
      <Pop at={cue("mãos")}>
        <Label size={44} color={C.dim}>
          o agente tem mãos 🙌
        </Label>
      </Pop>
    </Vis>
  </>
);

export const IA_AGENT: ReelDef = {
  id: "IA03-Agent",
  title: "Chatbot vs Agente",
  titleSize: 92,
  script,
  scenes: { hook: Hook, chatbot: Chatbot, agent: Agent, retry: Retry, hands: Hands, cta: IaCta },
  timings: TIMINGS,
};
