import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Editor } from "../../components/Editor";
import { Big, Chip, CtaScene, Label, Pop, Row, Vis } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C, FONT_MONO } from "../../theme";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "hook",
    caption: "0.1 + 0.2 não dá 0.3 no JavaScript. Dá isso aqui.",
    tts: "Zero vírgula um mais zero vírgula dois não dá zero vírgula três no JavaScript. Dá isso aqui.",
  },
  {
    id: "reason",
    caption: "O motivo: o computador guarda números em binário. E em binário, 0.1 é uma dízima infinita, igual 1/3 em decimal: 0.333... pra sempre.",
    tts: "O motivo: o computador guarda números em binário. E em binário, zero vírgula um é uma dízima infinita, igual um terço em decimal: zero vírgula três três três... pra sempre.",
  },
  {
    id: "cut",
    caption: "Como a memória é finita, o número é cortado. E esse corte gera um errinho minúsculo, que aparece na soma.",
    tts: "Como a memória é finita, o número é cortado. E esse corte gera um errinho minúsculo, que aparece na soma.",
  },
  {
    id: "notjs",
    caption: "E não é culpa do JavaScript. Python, Java e C# dão exatamente o mesmo resultado.",
    tts: "E não é culpa do JavaScript. Python, Java e C sharp dão exatamente o mesmo resultado.",
  },
  {
    id: "fix",
    caption: "A solução? Pra dinheiro, use centavos em números inteiros. Pra comparar, use uma margem de erro, como o Number.EPSILON.",
    tts: "A solução? Pra dinheiro, use centavos em números inteiros. Pra comparar, use uma margem de erro, como o Number ponto épsilon.",
  },
  { id: "cta", caption: "Segue pra mais JavaScript bizarro.", tts: "Segue pra mais JavaScript bizarro." },
];

const Result: React.FC<{ size?: number }> = ({ size = 76 }) => (
  <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: size, color: C.text, textShadow: "0 0 30px rgba(0,0,0,0.6)" }}>
    0.3<span style={{ color: C.dim }}>000000000000000</span>
    <span style={{ color: C.red, textShadow: `0 0 30px ${C.red}` }}>4</span>
  </div>
);

const Hook: React.FC<SceneProps> = ({ cue }) => {
  const frame = useCurrentFrame();
  const at = cue("isso");
  return (
    <>
      <Editor file="node" minLines={5} lines={[{ text: "> 0.1 + 0.2" }, { text: "0.30000000000000004", instant: true, at, color: C.text }]} />
      <Vis gap={40}>
        {frame < at ? (
          <Pop at={cue("não")}>
            <Big size={200} color={C.text} glow={false}>
              {"= 0.3 ?"}
            </Big>
          </Pop>
        ) : (
          <>
            <Pop at={at}>
              <Result />
            </Pop>
            <Pop at={at + 10}>
              <Label color={C.dim}>em vez de 0.3</Label>
            </Pop>
          </>
        )}
      </Vis>
    </>
  );
};

const Growing: React.FC<{ at: number; label: string; digits: string; color: string }> = ({ at, label, digits, color }) => {
  const frame = useCurrentFrame();
  const n = Math.max(0, Math.floor((frame - at) * 0.9));
  const shown = digits.slice(0, Math.min(n, digits.length));
  return (
    <Pop at={at} style={{ width: "100%" }}>
      <Label color={C.dim} size={36}>
        {label}
      </Label>
      <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 54, color, textAlign: "center", marginTop: 10, whiteSpace: "nowrap", overflow: "hidden" }}>
        {shown}
        {n > digits.length ? <span style={{ color: C.dim }}>…∞</span> : null}
      </div>
    </Pop>
  );
};

const Reason: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="binario.js"
      cps={40}
      lines={[
        { text: "// 0.1 em binário:" },
        { text: "0.000110011001100110011..." },
        { text: "// 1/3 em decimal:", at: cue("1/3") },
        { text: "0.333333333333333333333..." },
      ]}
    />
    <Vis gap={70}>
      <Growing at={cue("binário", 2)} label="0.1 em binário" digits="0.0001100110011001100" color={C.accent} />
      <Growing at={cue("1/3")} label="1/3 em decimal" digits="0.3333333333333333333" color={C.number} />
    </Vis>
  </>
);

const BITS = "0001100110011001100110011001";
const Cut: React.FC<SceneProps> = ({ cue }) => {
  const frame = useCurrentFrame();
  const cutAt = cue("cortado");
  const errAt = cue("errinho");
  const CUT = 20;
  const cutP = interpolate(frame, [cutAt, cutAt + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <>
      <Editor file="memoria.js" minLines={5} lines={[{ text: "// number = 64 bits" }, { text: "// 52 bits pros dígitos" }, { text: "// o resto... é cortado ✂", at: cutAt }]} />
      <Vis gap={50}>
        <div style={{ position: "relative", display: "flex", gap: 6 }}>
          {BITS.split("").map((b, i) => {
            const on = frame >= 6 + i * 2;
            const gone = i >= CUT ? cutP : 0;
            return (
              <div
                key={i}
                style={{
                  width: 26,
                  height: 64,
                  borderRadius: 6,
                  background: on ? (i >= CUT && frame >= cutAt ? `${C.red}55` : C.accentSoft) : "rgba(255,255,255,0.04)",
                  border: `2px solid ${on ? (i >= CUT && frame >= cutAt ? C.red : C.accent) : C.border}`,
                  fontFamily: FONT_MONO,
                  fontSize: 26,
                  color: C.text,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: on ? 1 - gone * 0.8 : 0.3,
                  transform: `translateY(${gone * 40}px) rotate(${gone * (i % 2 ? 14 : -14)}deg)`,
                }}
              >
                {on ? b : ""}
              </div>
            );
          })}
          <div
            style={{
              position: "absolute",
              left: CUT * 32 - 5,
              top: -30,
              width: 6,
              height: 124,
              background: C.red,
              borderRadius: 3,
              transform: `scaleY(${cutP})`,
              boxShadow: `0 0 20px ${C.red}`,
            }}
          />
        </div>
        <Pop at={errAt}>
          <Row at={errAt} left="erro" right="0.00000000000000004" ok={false} />
        </Pop>
      </Vis>
    </>
  );
};

const NotJs: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="ieee754.md" minLines={5} lines={[{ text: "// não é bug do JS" }, { text: "// é o padrão IEEE 754", at: cue("Python") }]} />
    <Vis gap={26}>
      <Row at={cue("JavaScript")} left="JavaScript" right="0.30000000000000004" ok={false} size={42} />
      <Row at={cue("Python")} left="Python" right="0.30000000000000004" ok={false} size={42} />
      <Row at={cue("Java", 2)} left="Java" right="0.30000000000000004" ok={false} size={42} />
      <Row at={cue("C#")} left="C#" right="0.30000000000000004" ok={false} size={42} />
    </Vis>
  </>
);

const Fix: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="solucao.js"
      cps={44}
      lines={[
        { text: "// dinheiro: centavos" },
        { text: "const total = 10 + 20; // 30" },
        { text: "// comparar: margem de erro", at: cue("comparar") },
        { text: "Math.abs(a - b) < Number.EPSILON" },
      ]}
    />
    <Vis gap={40}>
      <Pop at={cue("centavos")}>
        <Chip>{"R$ 0,10  →  10"}</Chip>
      </Pop>
      <Pop at={cue("margem")}>
        <Chip>{"|a - b| < EPSILON"}</Chip>
      </Pop>
    </Vis>
  </>
);

const Cta: React.FC<SceneProps> = () => <CtaScene series="#JSBizarro" file="proximo.js" />;

export const FLOAT: ReelDef = {
  id: "JSB01-Float",
  title: "0.1 + 0.2",
  titleMono: true,
  titleSize: 112,
  script,
  scenes: { hook: Hook, reason: Reason, cut: Cut, notjs: NotJs, fix: Fix, cta: Cta },
  timings: TIMINGS,
};
