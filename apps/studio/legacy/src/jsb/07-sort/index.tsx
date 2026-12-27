import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Editor } from "../../components/Editor";
import { Chip, CtaScene, Label, Pop, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C, FONT_MONO } from "../../theme";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "hook",
    caption: "Pede pro JavaScript ordenar 10, 1 e 3. Ele devolve: 1, 10, 3.",
    tts: "Pede pro JavaScript ordenar dez, um e três. Ele devolve: um, dez, três.",
  },
  {
    id: "why",
    caption: "Porque o sort, por padrão, transforma tudo em texto e ordena como no dicionário. E no dicionário, 10 vem antes de 3, porque o 1 vem antes do 3.",
    tts: "Porque o sort, por padrão, transforma tudo em texto e ordena como no dicionário. E no dicionário, dez vem antes de três, porque o um vem antes do três.",
  },
  {
    id: "fix",
    caption: "Pra ordenar números, passe uma função de comparação: a menos b. Aí sim: 1, 3, 10.",
    tts: "Pra ordenar números, passe uma função de comparação: a menos b. Aí sim: um, três, dez.",
  },
  {
    id: "bonus",
    caption: "E cuidado: o sort altera o array original. Se não quiser isso, use toSorted.",
    tts: "E cuidado: o sort altera o array original. Se não quiser isso, use to sorted.",
  },
  { id: "cta", caption: "Segue pra mais JavaScript bizarro.", tts: "Segue pra mais JavaScript bizarro." },
];

/** Caixinhas de números que trocam de posição com animação. */
const Boxes: React.FC<{ phases: { at: number; order: number[] }[]; asText?: number; hlFirst?: number; color?: (v: number, f: number) => string }> = ({
  phases,
  asText = 1e9,
  hlFirst = 1e9,
  color,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const values = phases[0].order;
  const W = 250;
  let cur = 0;
  phases.forEach((p, i) => frame >= p.at && (cur = i));
  const prev = phases[Math.max(0, cur - 1)];
  const now = phases[cur];
  const t = cur === 0 ? 1 : spring({ frame: frame - now.at, fps, config: { damping: 15, stiffness: 120 } });
  const text = frame >= asText;
  return (
    <div style={{ position: "relative", width: W * 3, height: 200 }}>
      {values.map((v) => {
        const x0 = prev.order.indexOf(v) * W;
        const x1 = now.order.indexOf(v) * W;
        const x = x0 + (x1 - x0) * t;
        const lift = Math.sin(Math.PI * Math.min(1, t)) * (x1 > x0 ? -60 : 60);
        const s = String(v);
        const col = color ? color(v, frame) : C.accent;
        return (
          <div
            key={v}
            style={{
              position: "absolute",
              left: x + 15,
              top: 20 + (cur === 0 ? 0 : lift),
              width: W - 30,
              height: 160,
              borderRadius: 26,
              border: `4px solid ${col}`,
              background: `${col}22`,
              boxShadow: `0 0 30px ${col}55`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: FONT_MONO,
              fontWeight: 700,
              fontSize: text ? 70 : 90,
              color: C.text,
            }}
          >
            {text ? <span style={{ color: C.string }}>"</span> : null}
            <span style={{ color: frame >= hlFirst ? C.accent : C.text, textShadow: frame >= hlFirst ? `0 0 20px ${C.accent}` : undefined }}>{s[0]}</span>
            {s.slice(1)}
            {text ? <span style={{ color: C.string }}>"</span> : null}
          </div>
        );
      })}
    </div>
  );
};

const Hook: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("devolve");
  return (
    <>
      <Editor file="node" minLines={5} lines={[{ text: "> [10, 1, 3].sort()" }, { text: "[ 1, 10, 3 ]", instant: true, at, color: C.red }]} />
      <Vis gap={50}>
        <Pop at={cue("ordenar")}>
          <Boxes phases={[{ at: 0, order: [10, 1, 3] }, { at, order: [1, 10, 3] }]} color={(_, f) => (f >= at ? C.red : C.accent)} />
        </Pop>
        <Pop at={at + 20}>
          <Label size={56} color={C.red}>
            ordenado?! 🤨
          </Label>
        </Pop>
      </Vis>
    </>
  );
};

const Why: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="sort.js"
      minLines={5}
      lines={[{ text: "// sort() sem função:" }, { text: "// compara como TEXTO", at: cue("texto") }, { text: '"10" < "3"  // true', at: cue("dicionário", 2) }]}
    />
    <Vis gap={40}>
      <Boxes phases={[{ at: 0, order: [1, 10, 3] }]} asText={cue("texto")} hlFirst={cue("1", 2)} />
      <Pop at={cue("dicionário", 2)}>
        <Label size={52}>
          <span style={{ fontFamily: FONT_MONO, color: C.accent }}>"1"</span>0 vem antes de <span style={{ fontFamily: FONT_MONO, color: C.accent }}>"3"</span>
        </Label>
      </Pop>
    </Vis>
  </>
);

const Fix: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("Aí");
  return (
    <>
      <Editor file="sort.js" minLines={5} lines={[{ text: "[10, 1, 3].sort((a, b) => a - b)", at: cue("função") }, { text: "// [1, 3, 10] ✓", at, color: C.accent }]} />
      <Vis>
        <Boxes phases={[{ at: 0, order: [1, 10, 3] }, { at, order: [1, 3, 10] }]} />
      </Vis>
    </>
  );
};

const Bonus: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="sort.js"
      minLines={5}
      lines={[{ text: "nums.sort(fn)     // muda nums", at: cue("altera") }, { text: "nums.toSorted(fn) // cria novo", at: cue("toSorted") }]}
    />
    <Vis gap={36}>
      <Pop at={cue("altera")}>
        <Chip color={C.red}>{"sort()     → muda o original"}</Chip>
      </Pop>
      <Pop at={cue("toSorted")}>
        <Chip>{"toSorted() → cria um novo"}</Chip>
      </Pop>
    </Vis>
  </>
);

const Cta: React.FC<SceneProps> = () => <CtaScene series="#JSBizarro" file="proximo.js" />;

export const SORT: ReelDef = {
  id: "JSB07-Sort",
  title: ".sort()",
  titleMono: true,
  script,
  scenes: { hook: Hook, why: Why, fix: Fix, bonus: Bonus, cta: Cta },
  timings: TIMINGS,
};
