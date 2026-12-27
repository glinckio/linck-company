import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Editor } from "../../components/Editor";
import { Big, Chip, Label, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C, FONT_MONO } from "../../theme";
import { AttentionU, ChatStack, IaCta } from "../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "hook", caption: "Já reparou que, numa conversa longa, a IA começa a esquecer o que você disse no começo?", tts: "" },
  {
    id: "window",
    caption: "Isso é a janela de contexto. O modelo não guarda memória entre uma mensagem e outra. A cada resposta, ele relê a conversa inteira.",
    tts: "",
  },
  {
    id: "limit",
    caption: "Só que essa leitura tem limite, medido em tokens. Quando a conversa passa do limite, as partes mais antigas são cortadas ou resumidas.",
    tts: "",
  },
  { id: "middle", caption: "E mesmo dentro do limite, informações no meio de textos muito longos costumam receber menos atenção.", tts: "" },
  {
    id: "tip",
    caption: "A dica: pra tarefas grandes, abra uma conversa nova e mande só o que importa. Contexto curto e focado dá respostas melhores.",
    tts: "",
  },
  { id: "cta", caption: "Segue pra entender a IA por dentro.", tts: "" },
];

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="chat" minLines={5} lines={[{ text: "> meu projeto usa Vue, lembra?" }, { text: "...", delay: 10 }, { text: "IA: aqui está o código em React", at: cue("esquecer"), color: C.red }]} />
    <Vis>
      <ChatStack at={cue("conversa")} n={9} fadeOldAt={cue("esquecer")} />
    </Vis>
  </>
);

const Window: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="ia.md" minLines={5} lines={[{ text: "// sem memória entre mensagens", at: cue("memória") }, { text: "// relê TUDO a cada resposta", at: cue("relê") }]} />
    <Vis>
      <ChatStack at={0} n={9} windowAt={cue("janela")} scanAt={cue("relê")} />
    </Vis>
  </>
);

const Meter: React.FC<{ at: number; overAt: number }> = ({ at, overAt }) => {
  const frame = useCurrentFrame();
  const v = interpolate(frame, [at, overAt], [10, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const over = frame >= overAt;
  return (
    <div style={{ width: 900 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT_MONO, fontSize: 34, color: over ? C.red : C.dim, marginBottom: 10 }}>
        <span>tokens usados</span>
        <span>{over ? "LIMITE!" : `${Math.round(v)}%`}</span>
      </div>
      <div style={{ height: 40, borderRadius: 12, background: "rgba(255,255,255,0.06)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${v}%`, background: over ? C.red : C.accent }} />
      </div>
    </div>
  );
};

const Limit: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="ia.md" minLines={5} lines={[{ text: "// limite medido em tokens", at: cue("tokens") }, { text: "// antigas: cortadas ✂", at: cue("cortadas") }]} />
    <Vis gap={30}>
      <Meter at={cue("limite")} overAt={cue("passa")} />
      <ChatStack at={0} n={7} windowAt={0} cutAt={cue("cortadas")} />
    </Vis>
  </>
);

const Middle: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="ia.md" minLines={5} lines={[{ text: "// início e fim: muita atenção" }, { text: "// meio: pouca 😶", at: cue("meio") }]} />
    <Vis>
      <AttentionU at={cue("dentro")} midAt={cue("meio")} />
    </Vis>
  </>
);

const Tip: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="dica.md" minLines={5} lines={[{ text: "1. nova conversa", at: cue("nova") }, { text: "2. só o que importa", at: cue("importa") }]} />
    <Vis gap={30}>
      <Pop at={cue("nova")}>
        <Chip size={48}>{"＋ nova conversa"}</Chip>
      </Pop>
      <Row at={cue("importa")} left="só o que importa" right="✓" size={48} />
      <Pop at={cue("Contexto")}>
        <Big size={80}>{"curto e focado\n= melhor"}</Big>
      </Pop>
      <Pop at={cue("melhores") + 10}>
        <Label color={C.dim} size={36}>
          menos é mais 🎯
        </Label>
      </Pop>
    </Vis>
  </>
);

export const IA_CONTEXT: ReelDef = {
  id: "IA05-Context",
  title: "Janela de contexto",
  titleSize: 92,
  script,
  scenes: { hook: Hook, window: Window, limit: Limit, middle: Middle, tip: Tip, cta: IaCta },
  timings: TIMINGS,
};
