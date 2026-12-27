import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Editor } from "../../components/Editor";
import { Big, Chip, CtaScene, Pop, Stamp, Vis, useIn } from "../../components/kit";
import type { ReelDef, SceneProps } from "../../components/ReelVideo";
import { C, FONT_MONO, FONT_TITLE } from "../../theme";
import { TIMINGS } from "./timings";

const script = [
  { id: "hook", caption: "Se é const, não muda... certo? Errado.", tts: "Se é const, não muda... certo? Errado." },
  {
    id: "mutate",
    caption: "Eu crio um usuário com const, troco o nome dele, e o JavaScript aceita sem reclamar.",
    tts: "Eu crio um usuário com const, troco o nome dele, e o JavaScript aceita sem reclamar.",
  },
  {
    id: "why",
    caption: "Porque o const não protege o objeto. Protege a variável. E a variável guarda só o endereço do objeto na memória.",
    tts: "Porque o const não protege o objeto. Protege a variável. E a variável guarda só o endereço do objeto na memória.",
  },
  {
    id: "reassign",
    caption: "Se eu tentar apontar a variável pra outro objeto, aí sim: erro.",
    tts: "Se eu tentar apontar a variável pra outro objeto, aí sim: erro.",
  },
  {
    id: "freeze",
    caption: "Quer travar o objeto de verdade? Use Object.freeze. Mas cuidado: ele só congela o primeiro nível.",
    tts: "Quer travar o objeto de verdade? Use Object ponto freeze. Mas cuidado: ele só congela o primeiro nível.",
  },
  { id: "cta", caption: "Segue pra mais JavaScript bizarro.", tts: "Segue pra mais JavaScript bizarro." },
];

const ADDR = "0x7F3A";

/** Diagrama de memória: variável → objeto. */
const Mem: React.FC<{
  name: string;
  nameAt?: number;
  addrAt?: number;
  lockAt?: number;
  objHlAt?: number;
  otherAt?: number;
  errorAt?: number;
  frozenAt?: number;
}> = ({ name, nameAt = -1, addrAt = 1e9, lockAt = 1e9, objHlAt = 1e9, otherAt = 1e9, errorAt = 1e9, frozenAt = 1e9 }) => {
  const frame = useCurrentFrame();
  const lock = useIn(lockAt, 220);
  const other = useIn(otherAt);
  const frozen = frame >= frozenAt;
  const err = frame >= errorAt;
  // seta tenta virar pro outro objeto e volta (erro)
  const swing =
    errorAt > otherAt + 22 && errorAt < 1e9
      ? interpolate(frame, [otherAt + 10, otherAt + 22, errorAt, errorAt + 8], [0, 22, 22, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : 0;
  const shake = err ? Math.sin((frame - errorAt) * 1.6) * interpolate(frame - errorAt, [0, 18], [14, 0], { extrapolateRight: "clamp" }) : 0;
  const nameChanged = nameAt >= 0 && frame >= nameAt;
  const namePop = useIn(nameAt, 240);
  const showAddr = frame >= addrAt;
  const objCol = frozen ? C.go : frame >= objHlAt ? C.accent : "rgba(255,255,255,0.18)";

  return (
    <div style={{ position: "relative", width: 940, height: 470 }}>
      {/* variável */}
      <div style={{ position: "absolute", left: 0, top: 70, width: 270, transform: `translateX(${shake}px)` }}>
        <div style={{ fontFamily: FONT_TITLE, fontWeight: 600, fontSize: 30, color: C.dim, marginBottom: 10 }}>variável</div>
        <div
          style={{
            height: 150,
            borderRadius: 24,
            border: `3px solid ${err ? C.red : C.keyword}`,
            background: `${err ? C.red : C.keyword}22`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: FONT_MONO,
            position: "relative",
          }}
        >
          <div style={{ fontSize: 50, fontWeight: 700, color: C.text }}>user</div>
          {showAddr ? <div style={{ fontSize: 30, color: C.number }}>→ {ADDR}</div> : null}
          <div
            style={{
              position: "absolute",
              right: -26,
              top: -26,
              width: 64,
              height: 64,
              borderRadius: 32,
              background: C.keyword,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 34,
              transform: `scale(${lock})`,
              boxShadow: `0 0 24px ${C.keyword}`,
            }}
          >
            🔒
          </div>
        </div>
      </div>
      {/* seta */}
      <div
        style={{
          position: "absolute",
          left: 290,
          top: 215,
          width: 150,
          height: 8,
          background: err ? C.red : C.text,
          borderRadius: 4,
          transformOrigin: "left center",
          transform: `rotate(${swing}deg)`,
        }}
      >
        <div style={{ position: "absolute", right: -8, top: -14, borderLeft: `26px solid ${err ? C.red : C.text}`, borderTop: "18px solid transparent", borderBottom: "18px solid transparent" }} />
      </div>
      {/* objeto */}
      <div style={{ position: "absolute", left: 470, top: 40, width: 470 }}>
        <div style={{ fontFamily: FONT_TITLE, fontWeight: 600, fontSize: 30, color: C.dim, marginBottom: 10 }}>
          objeto {showAddr ? <span style={{ color: C.number, fontFamily: FONT_MONO }}>@ {ADDR}</span> : null}
        </div>
        <div
          style={{
            height: 180,
            borderRadius: 24,
            border: `3px solid ${objCol}`,
            background: frozen ? `${C.go}22` : "rgba(255,255,255,0.04)",
            boxShadow: frozen ? `0 0 40px ${C.go}88` : frame >= objHlAt ? `0 0 30px ${C.accent}55` : "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: FONT_MONO,
            fontSize: 44,
            fontWeight: 700,
            color: C.text,
            position: "relative",
          }}
        >
          {"{ nome: "}
          <span style={{ color: C.string, display: "inline-block", transform: nameChanged ? `scale(${interpolate(namePop, [0, 1], [1.6, 1])})` : undefined }}>
            "{nameChanged ? name : "Ana"}"
          </span>
          {" }"}
          {frozen ? <div style={{ position: "absolute", right: 16, top: 10, fontSize: 40 }}>❄</div> : null}
        </div>
      </div>
      {/* outro objeto */}
      <div style={{ position: "absolute", left: 470, top: 300, width: 470, opacity: other, transform: `translateY(${interpolate(other, [0, 1], [30, 0])}px)` }}>
        <div
          style={{
            height: 140,
            borderRadius: 24,
            border: `3px dashed ${err ? C.red : "rgba(255,255,255,0.25)"}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: FONT_MONO,
            fontSize: 40,
            fontWeight: 700,
            color: C.dim,
          }}
        >
          {'{ nome: "Caio" }'}
        </div>
      </div>
    </div>
  );
};

const Hook: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor file="user.js" minLines={5} lines={[{ text: 'const user = { nome: "Ana" };' }]} />
    <Vis>
      <div style={{ position: "relative" }}>
        <Pop at={4}>
          <Big size={110} color={C.text} glow={false}>
            {"const =\nimutável?"}
          </Big>
        </Pop>
        <Stamp at={cue("Errado")} text="ERRADO" />
      </div>
    </Vis>
  </>
);

const Mutate: React.FC<SceneProps> = ({ cue }) => {
  const t = cue("troco");
  return (
    <>
      <Editor
        file="user.js"
        lines={[
          { text: 'const user = { nome: "Ana" };' },
          { text: 'user.nome = "Bia";', at: t },
          { text: "console.log(user.nome);" },
          { text: '// "Bia"  ✓ sem erro', color: C.accent, at: cue("aceita") },
        ]}
        highlights={[{ line: 1, from: 0, at: t + 14 }]}
      />
      <Vis>
        <Pop at={cue("crio")}>
          <Mem name="Bia" nameAt={t + 14} />
        </Pop>
      </Vis>
    </>
  );
};

const Why: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Editor
      file="memoria.js"
      minLines={5}
      lines={[{ text: "// const trava a VARIÁVEL" }, { text: "// não o objeto", at: cue("objeto") }, { text: "// user guarda um endereço", at: cue("endereço") }]}
    />
    <Vis>
      <Mem name="Bia" nameAt={0} objHlAt={cue("objeto")} lockAt={cue("variável")} addrAt={cue("endereço")} />
    </Vis>
  </>
);

const Reassign: React.FC<SceneProps> = ({ cue }) => {
  const e = cue("erro");
  return (
    <>
      <Editor
        file="user.js"
        minLines={5}
        lines={[
          { text: 'user = { nome: "Caio" };', at: cue("apontar") },
          { text: "Uncaught TypeError:", instant: true, at: e, color: C.red },
          { text: "Assignment to constant variable.", instant: true, at: e, color: C.red },
        ]}
      />
      <Vis>
        <Mem name="Bia" nameAt={0} lockAt={0} addrAt={0} otherAt={cue("outro")} errorAt={e} />
      </Vis>
    </>
  );
};

const Freeze: React.FC<SceneProps> = ({ cue }) => {
  const fz = cue("Object.freeze");
  return (
    <>
      <Editor
        file="user.js"
        minLines={5}
        lines={[
          { text: "Object.freeze(user);", at: fz },
          { text: 'user.nome = "Caio";' },
          { text: '// continua "Bia" ❄', color: C.go },
        ]}
      />
      <Vis gap={30}>
        <Mem name="Bia" nameAt={0} lockAt={0} frozenAt={fz + 10} />
        <Pop at={cue("cuidado")}>
          <Chip color="#f5b462" size={36}>
            {"⚠ só congela o 1º nível"}
          </Chip>
        </Pop>
      </Vis>
    </>
  );
};

const Cta: React.FC<SceneProps> = () => <CtaScene series="#JSBizarro" file="proximo.js" />;

export const CONST: ReelDef = {
  id: "JSB03-Const",
  title: "const",
  script,
  scenes: { hook: Hook, mutate: Mutate, why: Why, reassign: Reassign, freeze: Freeze, cta: Cta },
  timings: TIMINGS,
};
