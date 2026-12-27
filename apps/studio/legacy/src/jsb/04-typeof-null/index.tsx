import React from "react";
import { useCurrentFrame } from "remotion";
import { Editor } from "../../components/Editor";
import { Big, Chip, CtaScene, Label, Pop, Row, Stamp, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C, FONT_MONO } from "../../theme";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "hook",
    caption: 'typeof null retorna "object". Mas null não é objeto. É um bug de 1995.',
    tts: "Type of null retorna object. Mas null não é objeto. É um bug de mil novecentos e noventa e cinco.",
  },
  {
    id: "history",
    caption: "O JavaScript foi criado em 10 dias. Na primeira versão, cada valor tinha uma etiqueta de tipo em binário. A de objeto era 000.",
    tts: "O JavaScript foi criado em dez dias. Na primeira versão, cada valor tinha uma etiqueta de tipo em binário. A de objeto era zero zero zero.",
  },
  {
    id: "nullptr",
    caption: "E o null era um ponteiro nulo: tudo zero. Aí o typeof leu os zeros e respondeu: objeto.",
    tts: "E o null era um ponteiro nulo: tudo zero. Aí o type of leu os zeros e respondeu: objeto.",
  },
  {
    id: "rejected",
    caption: "Já propuseram corrigir. Mas foi rejeitado: ia quebrar código demais na internet.",
    tts: "Já propuseram corrigir. Mas foi rejeitado: ia quebrar código demais na internet.",
  },
  {
    id: "how",
    caption: "Pra checar null, compare direto: valor === null.",
    tts: "Pra checar null, compare direto: valor igual triplo null.",
  },
  { id: "cta", caption: "Segue pra mais JavaScript bizarro.", tts: "Segue pra mais JavaScript bizarro." },
];

const Hook: React.FC<SceneProps> = ({ cue }) => {
  const at = cue("object");
  return (
    <>
      <Editor file="node" minLines={5} lines={[{ text: "> typeof null" }, { text: "'object'", instant: true, at }]} />
      <Vis gap={40}>
        <Pop at={4}>
          <Big size={120} mono color={C.text} glow={false}>
            typeof null
          </Big>
        </Pop>
        <Pop at={at}>
          <Big size={130} mono>
            {'"object"'}
          </Big>
        </Pop>
        <Pop at={cue("bug")}>
          <Chip color={C.red}>{"🐛 bug de 1995"}</Chip>
        </Pop>
      </Vis>
    </>
  );
};

const TAGS: [string, string][] = [
  ["000", "object"],
  ["1", "int"],
  ["010", "double"],
  ["100", "string"],
  ["110", "boolean"],
];

const History: React.FC<SceneProps> = ({ cue }) => {
  const frame = useCurrentFrame();
  const t = cue("etiqueta");
  const hl = cue("000");
  return (
    <>
      <Editor file="js-1.0.c" minLines={5} lines={[{ text: "// JavaScript 1.0 — 1995" }, { text: "// criado em 10 dias", at: cue("10") }, { text: "// tag de tipo nos bits", at: t }]} />
      <Vis gap={16}>
        {frame < t ? (
          <Pop at={cue("10")}>
            <Big size={150}>10 dias</Big>
          </Pop>
        ) : null}
        {frame >= t && TAGS.map(([bits, type], i) => (
          <div
            key={bits}
            style={{
              borderRadius: 20,
              boxShadow: i === 0 && frame >= hl ? `0 0 0 4px ${C.accent}, 0 0 40px ${C.accent}88` : "none",
            }}
          >
            <Row at={t + i * 5} left={bits} right={type} size={44} rightColor={i === 0 ? C.accent : C.dim} />
          </div>
        ))}
      </Vis>
    </>
  );
};

const NullPtr: React.FC<SceneProps> = ({ cue }) => {
  const frame = useCurrentFrame();
  const z = cue("zeros");
  return (
    <>
      <Editor file="js-1.0.c" minLines={5} lines={[{ text: "// null = ponteiro nulo" }, { text: "null → 0x00000000" }, { text: "// tag 000 → \"object\"", at: z }]} />
      <Vis gap={40}>
        <Pop at={cue("tudo")}>
          <div style={{ display: "flex", gap: 10 }}>
            {"00000000".split("").map((b, i) => {
              const tag = i >= 5 && frame >= z;
              return (
                <div
                  key={i}
                  style={{
                    width: 92,
                    height: 120,
                    borderRadius: 16,
                    border: `3px solid ${tag ? C.accent : C.border}`,
                    background: tag ? C.accentSoft : "rgba(255,255,255,0.04)",
                    boxShadow: tag ? `0 0 30px ${C.accent}88` : "none",
                    fontFamily: FONT_MONO,
                    fontWeight: 700,
                    fontSize: 64,
                    color: C.text,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {b}
                </div>
              );
            })}
          </div>
        </Pop>
        <Pop at={z + 6}>
          <Label size={50}>
            tag <span style={{ color: C.accent, fontFamily: FONT_MONO }}>000</span> = object
          </Label>
        </Pop>
        <Pop at={cue("objeto")}>
          <Big size={110} mono>
            {'"object"'}
          </Big>
        </Pop>
      </Vis>
    </>
  );
};

const Rejected: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="proposta.md" minLines={5} lines={[{ text: "// proposta de correção:" }, { text: 'typeof null === "null"' }]} />
    <Vis gap={130}>
      <div style={{ position: "relative" }}>
        <Pop at={cue("propuseram")}>
          <Chip size={52}>{'typeof null === "null"'}</Chip>
        </Pop>
        <Stamp at={cue("rejeitado")} text="REJEITADO" />
      </div>
      <Pop at={cue("quebrar")}>
        <Label color={C.dim}>ia quebrar sites demais 🌐💥</Label>
      </Pop>
    </Vis>
  </>
);

const How: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="check.js" minLines={5} lines={[{ text: "if (valor === null) {", at: cue("direto") }, { text: "  // é null de verdade" }, { text: "}" }]} />
    <Vis gap={26}>
      <Row at={cue("checar")} left={'typeof valor === "object"'} right="✗" ok={false} size={40} />
      <Row at={cue("direto")} left="valor === null" right="✓" size={40} />
    </Vis>
  </>
);

const Cta: React.FC<SceneProps> = () => <CtaScene series="#JSBizarro" file="proximo.js" />;

export const TYPEOF_NULL: ReelDef = {
  id: "JSB04-TypeofNull",
  title: "typeof null",
  titleMono: true,
  titleSize: 104,
  script,
  scenes: { hook: Hook, history: History, nullptr: NullPtr, rejected: Rejected, how: How, cta: Cta },
  timings: TIMINGS,
};
