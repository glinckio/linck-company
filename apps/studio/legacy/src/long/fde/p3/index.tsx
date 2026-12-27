import React from "react";
import { useCurrentFrame } from "remotion";
import { Big, Chip, Label, Pop, Row } from "../../../components/kit";
import type { ReelDef, SceneProps } from "../../../components/ReelVideo";
import { C, FONT_MONO } from "../../../theme";
import { Counter } from "../../../ia/kit";
import { Box, Ed, Flow, Full, Side, Squares } from "../../kit";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "c1",
    caption:
      "Toda empresa grande quer usar IA. Elas compram acesso aos modelos, montam um projeto piloto, fazem uma demonstração bonita pra diretoria... e param por aí.",
    tts: "",
  },
  {
    id: "c2",
    caption:
      "Em 2025, um estudo do MIT chamou bastante atenção ao dizer que a grande maioria dos projetos piloto de IA generativa nas empresas não estava gerando resultado nenhum. O número que circulou foi noventa e cinco por cento.",
    tts: "",
  },
  { id: "c3", caption: "O problema quase nunca é o modelo. O modelo é bom. O problema é tudo em volta dele.", tts: "" },
  {
    id: "c4",
    caption:
      "A IA precisa acessar os dados certos da empresa, e esses dados estão espalhados em dez sistemas diferentes. Ela precisa respeitar permissão: o estagiário não pode ver o salário do diretor. Ela precisa ser testada com casos reais, não com três perguntas de exemplo. E alguém precisa medir se ela está acertando ou não.",
    tts: "",
  },
  {
    id: "c5",
    caption: "Isso não se resolve com um tutorial. Resolve com alguém que entende de IA e de software, sentado do lado de quem vai usar.",
    tts: "",
  },
  {
    id: "c6",
    caption:
      "Por isso a OpenAI, a Anthropic, o Google e a Meta montaram times inteiros de FDE. A Amazon criou uma organização só pra isso no meio de 2026, com um bilhão de dólares de investimento. E a Salesforce falou em chegar perto de mil FDEs.",
    tts: "",
  },
  {
    id: "c7",
    caption:
      "A lógica é simples: a empresa de IA só ganha dinheiro de verdade quando o cliente usa o produto todo dia. E quem leva o cliente do piloto até o uso diário é o FDE.",
    tts: "",
  },
];

const c1: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={60}>
    <Pop at={0}>
      <Label size={52}>toda empresa grande quer IA</Label>
    </Pop>
    <Flow
      width={330}
      size={36}
      steps={[
        { label: "💳 compra acesso", at: cue("compram") },
        { label: "🧪 projeto piloto", at: cue("piloto") },
        { label: "🎉 demo bonita", at: cue("demonstração") },
        { label: "🛑 e para", at: cue("param"), color: C.red },
      ]}
    />
  </Full>
);

const c2: React.FC<SceneProps> = ({ cue }) => {
  const n = cue("noventa");
  return (
    <Full row gap={120}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
        <Pop at={cue("MIT")}>
          <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 40, color: C.dim }}>estudo do MIT · 2025</div>
        </Pop>
        <Counter at={n} to={95} suffix="%" size={200} />
        <Pop at={n}>
          <Label size={40}>dos pilotos de IA sem resultado</Label>
        </Pop>
      </div>
      <Squares n={100} bad={95} at={cue("projetos")} badAt={cue("resultado")} cell={44} cols={10} />
    </Full>
  );
};

const c3: React.FC<SceneProps> = ({ cue }) => {
  const frame = useCurrentFrame();
  const around = cue("problema", 2);
  const items = ["dados", "permissões", "testes", "medição", "sistemas antigos", "pessoas"];
  return (
    <Full>
      <div style={{ position: "relative", width: 1200, height: 680 }}>
        <div style={{ position: "absolute", left: 600, top: 340, transform: "translate(-50%,-50%)" }}>
          <Pop at={cue("modelo")}>
            <Box width={360} size={52}>
              {frame >= cue("bom") ? "modelo ✓" : "modelo ?"}
            </Box>
          </Pop>
        </div>
        {items.map((t, i) => {
          const ang = -Math.PI / 2 + (i * 2 * Math.PI) / items.length;
          return (
            <div key={t} style={{ position: "absolute", left: 600 + 470 * Math.cos(ang), top: 340 + 260 * Math.sin(ang), transform: "translate(-50%,-50%)" }}>
              <Pop at={around + i * 4}>
                <Chip color={C.red} size={34}>
                  {t}
                </Chip>
              </Pop>
            </div>
          );
        })}
      </div>
    </Full>
  );
};

const c4: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed
      file="checklist.md"
      lines={[
        { text: "# pra IA funcionar de verdade" },
        { text: "[ ] dados de 10 sistemas", at: cue("dados") },
        { text: "[ ] permissões", at: cue("permissão") },
        { text: "[ ] testes com casos reais", at: cue("testada") },
        { text: "[ ] medir se está acertando", at: cue("medir") },
      ]}
    />
    <Side gap={30}>
      <Pop at={cue("espalhados")}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 120px)", gap: 16 }}>
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} style={{ height: 70, borderRadius: 14, border: `2px solid ${C.func}`, background: `${C.func}1a`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_MONO, fontWeight: 700, fontSize: 28, color: C.func }}>
              {`db${i + 1}`}
            </div>
          ))}
        </div>
      </Pop>
      <Row at={cue("estagiário")} left="estagiário → salário" right="🔒 negado" ok={false} width={780} size={38} />
      <Row at={cue("reais")} left="3 perguntas de exemplo" right="✗" ok={false} width={780} size={38} />
      <Row at={cue("acertando")} left="acerto medido" right="✓" width={780} size={38} />
    </Side>
  </>
);

const c5: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={40}>
    <Row at={cue("tutorial")} left="📺 tutorial" right="não resolve ✗" ok={false} width={1100} size={50} />
    <Pop at={cue("alguém")}>
      <div style={{ display: "flex", gap: 24, marginTop: 20 }}>
        <Pop at={cue("IA")}>
          <Chip size={44}>entende de IA</Chip>
        </Pop>
        <Pop at={cue("software")}>
          <Chip size={44}>entende de software</Chip>
        </Pop>
        <Pop at={cue("sentado")}>
          <Chip size={44} color={C.number}>
            🪑 do lado do usuário
          </Chip>
        </Pop>
      </div>
    </Pop>
  </Full>
);

const c6: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={50}>
    <div style={{ display: "flex", gap: 22 }}>
      {["OpenAI", "Anthropic", "Google", "Meta"].map((n) => (
        <Pop key={n} at={cue(n)}>
          <Chip size={46}>{n}</Chip>
        </Pop>
      ))}
    </div>
    <Pop at={cue("times")}>
      <Label size={40} color={C.dim}>
        times inteiros de FDE
      </Label>
    </Pop>
    <div style={{ display: "flex", gap: 100, marginTop: 20 }}>
      <Pop at={cue("Amazon")}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 40, color: C.dim }}>Amazon (AWS) · 2026</div>
          <Big size={110}>{"US$ 1 bi"}</Big>
        </div>
      </Pop>
      <Pop at={cue("Salesforce")}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 40, color: C.dim }}>Salesforce</div>
          <Big size={110}>~1.000 FDEs</Big>
        </div>
      </Pop>
    </div>
  </Full>
);

const c7: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={60}>
    <Pop at={cue("dinheiro")}>
      <Label size={50}>💰 só vira dinheiro com uso todo dia</Label>
    </Pop>
    <Flow
      width={420}
      size={44}
      steps={[
        { label: "🧪 piloto", at: cue("piloto"), color: C.dim },
        { label: "🧑 FDE", at: cue("FDE") },
        { label: "📅 uso diário", at: cue("FDE") + 12 },
      ]}
    />
  </Full>
);

export const P3: ReelDef = {
  id: "FDE-P3",
  title: "Por que explodiu agora",
  script,
  scenes: { c1, c2, c3, c4, c5, c6, c7 },
  timings: TIMINGS,
};
