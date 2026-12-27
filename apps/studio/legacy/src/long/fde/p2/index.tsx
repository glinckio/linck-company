import React from "react";
import { Big, Label, Pop, Row } from "../../../components/kit";
import type { ReelDef, SceneProps } from "../../../components/ReelVideo";
import { C, FONT_MONO, FONT_TITLE } from "../../../theme";
import { Box, Ed, Full, Mover, Person, Side } from "../../kit";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "b1",
    caption:
      "Forward Deployed Engineer, ou FDE, quer dizer algo como engenheiro implantado na linha de frente. O nome vem do vocabulário militar, e faz sentido.",
    tts: "",
  },
  {
    id: "b2",
    caption:
      "Um dev comum trabalha dentro da empresa, construindo o produto pra todo mundo. O FDE vai pra dentro do cliente. Ele senta junto com a equipe do cliente, entende o problema de verdade, e escreve o código que faz o produto funcionar naquele lugar específico.",
    tts: "",
  },
  {
    id: "b3",
    caption:
      "Não é vendedor, e não é suporte. É programador. Só que um programador que escreve código no meio da bagunça real de uma empresa: sistema antigo, banco de dados sem documentação, planilha que ninguém sabe quem criou, e uma regra de negócio que só existe na cabeça de um funcionário.",
    tts: "",
  },
  {
    id: "b4",
    caption:
      "Quem inventou esse cargo foi a Palantir, uns quinze anos atrás. Ela vendia software de análise de dados pra governos e grandes empresas, e percebeu que o software sozinho não resolvia nada. Precisava de alguém lá dentro, adaptando tudo.",
    tts: "",
  },
  { id: "b5", caption: "Por muito tempo, isso foi meio que uma esquisitice da Palantir. Até a IA generativa aparecer.", tts: "" },
];

const Word: React.FC<{ en: string; pt: string; at: number; ptAt: number }> = ({ en, pt, at, ptAt }) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 520 }}>
    <Pop at={at}>
      <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 84, color: C.accent }}>{en}</div>
    </Pop>
    <Pop at={ptAt}>
      <div style={{ fontFamily: FONT_MONO, fontSize: 40, color: C.text }}>{pt}</div>
    </Pop>
  </div>
);

const b1: React.FC<SceneProps> = ({ cue }) => {
  const tr = cue("engenheiro");
  return (
    <Full gap={60}>
      <div style={{ display: "flex", gap: 10 }}>
        <Word en="Forward" pt="na linha de frente" at={cue("Forward")} ptAt={cue("linha")} />
        <Word en="Deployed" pt="implantado" at={cue("Deployed")} ptAt={cue("implantado")} />
        <Word en="Engineer" pt="engenheiro" at={cue("Engineer")} ptAt={tr} />
      </div>
      <Pop at={cue("FDE")}>
        <Big size={120}>= FDE</Big>
      </Pop>
      <Pop at={cue("militar")}>
        <Label color={C.dim} size={44}>
          🎖️ termo de origem militar
        </Label>
      </Pop>
    </Full>
  );
};

const b2: React.FC<SceneProps> = ({ cue }) => {
  const go = cue("FDE");
  return (
    <Full>
      <div style={{ position: "relative", width: 1600, height: 680 }}>
        <div style={{ position: "absolute", left: 0, top: 120, width: 620, height: 440 }}>
          <Pop at={0}>
            <Box color={C.func} width={620} size={44} style={{ height: 440, paddingTop: 30 }}>
              🏢 empresa de IA
            </Box>
          </Pop>
        </div>
        <div style={{ position: "absolute", right: 0, top: 120, width: 620, height: 440 }}>
          <Pop at={cue("cliente")}>
            <Box color={C.number} width={620} size={44} style={{ height: 440, paddingTop: 30 }}>
              🏦 cliente
            </Box>
          </Pop>
        </div>
        <div style={{ position: "absolute", left: 160, top: 380, transform: "translate(-50%,-50%)" }}>
          <Pop at={cue("comum")}>
            <Person label="dev" color={C.func} emoji="💻" />
          </Pop>
        </div>
        <Mover at={go} from={[460, 380]} to={[1300, 380]} dur={40}>
          <Pop at={go - 4}>
            <Person label="FDE" />
          </Pop>
        </Mover>
        <div style={{ position: "absolute", left: 1420, top: 300, display: "flex", gap: 12 }}>
          <Pop at={cue("equipe")}>
            <Person label="equipe" color={C.number} emoji="👩‍💼" />
          </Pop>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 610, textAlign: "center" }}>
          <Pop at={cue("código")}>
            <Label size={44}>escreve o código que faz funcionar ali</Label>
          </Pop>
        </div>
        <div style={{ position: "absolute", left: 0, width: 620, top: 480, textAlign: "center" }}>
          <Pop at={cue("produto")}>
            <Label size={34} color={C.dim}>
              produto pra todo mundo
            </Label>
          </Pop>
        </div>
      </div>
    </Full>
  );
};

const b3: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed
      file="cliente/"
      lines={[
        { text: "📁 sistema_antigo_2009/", at: cue("antigo") },
        { text: "💾 banco.sql        // sem documentação", at: cue("banco") },
        { text: "📊 planilha_FINAL_v3_agoravai.xlsx", at: cue("planilha") },
        { text: "🧠 regra_de_negocio  // só na cabeça do Zé", at: cue("regra") },
      ]}
    />
    <Side gap={22}>
      <Row at={cue("vendedor")} left="vendedor" right="✗" ok={false} width={800} size={48} />
      <Row at={cue("suporte")} left="suporte" right="✗" ok={false} width={800} size={48} />
      <Row at={cue("programador")} left="programador" right="✓" width={800} size={48} />
      <Pop at={cue("bagunça")}>
        <div style={{ marginTop: 30 }}>
          <Big size={70} color={C.number}>
            na bagunça real 🌪️
          </Big>
        </div>
      </Pop>
    </Side>
  </>
);

const b4: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={40}>
    <Pop at={cue("Palantir")}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 30 }}>
        <Big size={110}>Palantir</Big>
        <span style={{ fontFamily: FONT_MONO, fontSize: 48, color: C.dim }}>~15 anos atrás</span>
      </div>
    </Pop>
    <Pop at={cue("governos")}>
      <Label size={40} color={C.dim}>
        software de análise de dados → governos e grandes empresas
      </Label>
    </Pop>
    <Row at={cue("sozinho")} left="software sozinho" right="não resolvia ✗" ok={false} width={1100} size={48} />
    <Row at={cue("dentro")} left="+ alguém lá dentro" right="adaptando tudo ✓" width={1100} size={48} />
  </Full>
);

const b5: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={40}>
    <Pop at={cue("esquisitice")}>
      <Label size={56} color={C.dim}>
        uma esquisitice da Palantir 🤷
      </Label>
    </Pop>
    <Pop at={cue("generativa")}>
      <Big size={130}>até a IA generativa ⚡</Big>
    </Pop>
  </Full>
);

export const P2: ReelDef = {
  id: "FDE-P2",
  title: "O que é um FDE",
  script,
  scenes: { b1, b2, b3, b4, b5 },
  timings: TIMINGS,
};
