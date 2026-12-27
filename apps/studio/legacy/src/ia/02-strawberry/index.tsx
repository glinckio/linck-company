import React from "react";
import { useCurrentFrame } from "remotion";
import { Editor } from "../../components/Editor";
import { Big, Chip, Label, Pop, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C, FONT_MONO } from "../../theme";
import { IaCta, TokenChips } from "../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "hook", caption: "Pergunta pra uma IA quantas letras R tem em strawberry. Por muito tempo, várias respondiam: duas. O certo é três.", tts: "" },
  {
    id: "tokens",
    caption: "Isso acontece porque a IA não enxerga letras. Ela enxerga tokens. A palavra strawberry pode virar só dois ou três pedaços, tipo straw e berry.",
    tts: "",
  },
  {
    id: "numbers",
    caption: "Pra ela, cada pedaço é um número. Contar letras dentro desse número é como contar as letras de uma palavra que você só ouviu, mas nunca leu.",
    tts: "",
  },
  {
    id: "fix",
    caption: "Os modelos mais novos melhoraram nisso. Mas a regra continua valendo: pra contar, calcular ou ordenar, peça pra IA escrever um código que faça isso.",
    tts: "",
  },
  { id: "cta", caption: "Segue pra entender a IA por dentro.", tts: "" },
];

const Word: React.FC<{ hlAt: number }> = ({ hlAt }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ fontFamily: FONT_MONO, fontWeight: 800, fontSize: 120, color: C.text, letterSpacing: 4 }}>
      {"strawberry".split("").map((ch, i) => {
        const r = ch === "r" && frame >= hlAt;
        return (
          <span key={i} style={{ color: r ? C.accent : C.text, textShadow: r ? `0 0 30px ${C.accent}` : undefined }}>
            {ch}
          </span>
        );
      })}
    </div>
  );
};

const Hook: React.FC<SceneProps> = ({ cue }) => {
  const certo = cue("certo");
  return (
    <>
      <Editor
        file="chat"
        minLines={5}
        lines={[{ text: "> quantos 'r' tem em strawberry?" }, { text: "IA: 2", instant: true, at: cue("duas"), color: C.red }, { text: "// certo: 3", at: certo, color: C.accent }]}
      />
      <Vis gap={40}>
        <Pop at={cue("strawberry")}>
          <Word hlAt={certo} />
        </Pop>
        <Pop at={certo}>
          <Big size={150}>3 R</Big>
        </Pop>
      </Vis>
    </>
  );
};

const Tokens: React.FC<SceneProps> = ({ cue }) => {
  const frame = useCurrentFrame();
  const split = cue("pedaços");
  return (
    <>
      <Editor file="tokenizer" minLines={5} lines={[{ text: "// a IA não vê letras" }, { text: '"strawberry" → ["straw", "berry"]', at: split }]} />
      <Vis gap={40}>
        {frame < split ? (
          <Pop at={cue("letras")}>
            <Word hlAt={1e9} />
          </Pop>
        ) : (
          <TokenChips tokens={["straw", "berry"]} at={split} stagger={8} size={110} />
        )}
        <Pop at={cue("tokens")}>
          <Label color={C.dim} size={50}>
            letras ✗ · tokens ✓
          </Label>
        </Pop>
      </Vis>
    </>
  );
};

const Numbers: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="tokenizer" minLines={5} lines={[{ text: '["straw", "berry"]' }, { text: "→ [ 496, 15717 ]  // exemplo", at: cue("número") }]} />
    <Vis gap={40}>
      <TokenChips tokens={["496", "15717"]} labels={["straw", "berry"]} at={cue("número")} stagger={8} size={110} />
      <Pop at={cue("ouviu")}>
        <Label size={46}>
          contar letras de um número? 🤷
        </Label>
      </Pop>
    </Vis>
  </>
);

const Fix: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="contar.js"
      minLines={5}
      lines={[{ text: '"strawberry"' }, { text: '  .split("r").length - 1' }, { text: "// 3 ✓", color: C.accent }].map((l, i) => ({ ...l, at: i === 0 ? cue("código") : undefined }))}
    />
    <Vis gap={30}>
      <div style={{ display: "flex", gap: 20 }}>
        {["contar", "calcular", "ordenar"].map((w) => (
          <Pop key={w} at={cue(w)}>
            <Chip size={40}>{w}</Chip>
          </Pop>
        ))}
      </div>
      <Pop at={cue("código")}>
        <Big size={96}>{"peça código 💻"}</Big>
      </Pop>
    </Vis>
  </>
);

export const IA_STRAWBERRY: ReelDef = {
  id: "IA02-Strawberry",
  title: "strawberry",
  titleMono: true,
  script,
  scenes: { hook: Hook, tokens: Tokens, numbers: Numbers, fix: Fix, cta: IaCta },
  timings: TIMINGS,
};
