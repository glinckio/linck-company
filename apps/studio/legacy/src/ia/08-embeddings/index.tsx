import React from "react";
import { Editor } from "../../components/Editor";
import { Big, Label, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C } from "../../theme";
import { EmbedMap, IaCta, type Dot } from "../kit";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "hook",
    caption: "Como a IA acha a função certa num projeto com milhares de arquivos? Ela não procura por palavra. Ela procura por significado.",
    tts: "",
  },
  { id: "embed", caption: "O truque se chama embedding. Cada trecho de texto ou de código vira uma lista de números: um ponto num mapa gigante.", tts: "" },
  {
    id: "near",
    caption:
      "Textos com significado parecido ficam perto nesse mapa. Validar email e checar formato de endereço de email viram pontos vizinhos, mesmo sem nenhuma palavra em comum.",
    tts: "",
  },
  {
    id: "query",
    caption: "Quando você pergunta algo, sua pergunta também vira um ponto. A busca só pega os vizinhos mais próximos e entrega pra IA ler antes de responder.",
    tts: "",
  },
  { id: "rag", caption: "Isso tem nome: RAG. É assim que a IA responde sobre coisas que ela nunca viu no treino.", tts: "" },
  { id: "cta", caption: "Segue pra entender a IA por dentro.", tts: "" },
];

const DOTS: Dot[] = [
  { x: 210, y: 140, label: "validarEmail()", group: 0 },
  { x: 330, y: 230, label: "checaFormato()", group: 0 },
  { x: 170, y: 300, label: "isEmailValido", group: 0 },
  { x: 700, y: 130, label: "ordenarLista()", group: 1 },
  { x: 760, y: 260, label: "sortBy()", group: 1 },
  { x: 620, y: 440, label: "gerarPDF()", group: 2 },
  { x: 330, y: 470, label: "enviarFoto()", group: 2 },
  { x: 800, y: 420, label: "calcFrete()", group: 2 },
];

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="busca" minLines={5} lines={[{ text: '> buscar "verificar se email é válido"' }, { text: "📁 3.481 arquivos...", at: cue("milhares"), color: C.dim }]} />
    <Vis gap={26}>
      <Row at={cue("palavra")} left="busca por palavra" right="✗" ok={false} size={52} />
      <Row at={cue("significado")} left="busca por significado" right="✓" size={52} />
    </Vis>
  </>
);

const Embed: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="embedding.js" minLines={5} lines={[{ text: 'embed("validar email")', at: cue("embedding") }, { text: "→ [0.12, -0.83, 0.44, ...]", at: cue("números"), color: C.number }]} />
    <Vis>
      <EmbedMap dots={DOTS} at={cue("ponto")} />
    </Vis>
  </>
);

const Near: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="mapa.md" minLines={5} lines={[{ text: "// significado parecido" }, { text: "// = pontos vizinhos", at: cue("vizinhos") }]} />
    <Vis>
      <EmbedMap dots={DOTS} at={-100} hlGroupAt={cue("perto")} hlGroup={0} />
    </Vis>
  </>
);

const Query: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="rag.js" minLines={5} lines={[{ text: 'embed("email é válido?")', at: cue("pergunta") }, { text: "→ 3 vizinhos mais próximos", at: cue("vizinhos") }, { text: "→ entrega pra IA ler", at: cue("entrega") }]} />
    <Vis>
      <EmbedMap dots={DOTS} at={-100} queryAt={cue("ponto")} query={{ x: 250, y: 220, label: "sua pergunta" }} radiusAt={cue("vizinhos")} />
    </Vis>
  </>
);

const Rag: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="rag.md" minLines={5} lines={[{ text: "R = Retrieval (buscar)" }, { text: "A = Augmented (aumentar)" }, { text: "G = Generation (gerar)" }].map((l, i) => ({ ...l, at: i === 0 ? cue("RAG") : undefined }))} />
    <Vis gap={30}>
      <Pop at={cue("RAG")}>
        <Big size={220}>RAG</Big>
      </Pop>
      <Pop at={cue("nunca")}>
        <Label size={46}>busca primeiro, responde depois 🔎</Label>
      </Pop>
    </Vis>
  </>
);

export const IA_EMBEDDINGS: ReelDef = {
  id: "IA08-Embeddings",
  title: "Embeddings",
  script,
  scenes: { hook: Hook, embed: Embed, near: Near, query: Query, rag: Rag, cta: IaCta },
  timings: TIMINGS,
};
