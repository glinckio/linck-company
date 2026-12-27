import React from "react";
import { Big, Chip, Label, Pop, Row } from "../../../components/kit";
import type { ReelDef, SceneProps } from "../../../components/ReelVideo";
import { C } from "../../../theme";
import { Ed, Full, HBars, Side } from "../../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "g1", caption: "Mas não é só coisa boa, e vale falar disso.", tts: "" },
  {
    id: "g2",
    caption:
      "Tem gente que diz que FDE é só consultoria com nome bonito. E tem um pouco de verdade nisso. Muito do trabalho é específico de um cliente, e quando você vai pra outro, começa quase do zero.",
    tts: "",
  },
  {
    id: "g3",
    caption:
      "O ritmo também é puxado. Você está na frente do cliente, com prazo, com expectativa alta, e muitas vezes com o próprio produto ainda imaturo. Quando algo dá errado, você está lá.",
    tts: "",
  },
  {
    id: "g4",
    caption:
      "E como todo cargo que vira moda, tem empresa usando o nome FDE pra vaga que, no fundo, é suporte técnico ou pré-venda. Lê a descrição da vaga com calma antes de se animar.",
    tts: "",
  },
  {
    id: "g5",
    caption:
      "Mesmo assim, o motivo pelo qual esse cargo existe é real. A IA ficou muito boa, mas colocar ela pra funcionar dentro de uma empresa de verdade continua sendo trabalho de gente.",
    tts: "",
  },
];

const g1: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={20}>
    <Pop at={0}>
      <Big size={170} color={C.red}>
        ⚠️
      </Big>
    </Pop>
    <Pop at={cue("boa")}>
      <Big size={120} color={C.red}>
        o lado ruim
      </Big>
    </Pop>
  </Full>
);

const g2: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={50}>
    <Pop at={cue("consultoria")}>
      <Big size={96} color={C.number}>
        {"\"consultoria com nome bonito\""}
      </Big>
    </Pop>
    <Pop at={cue("verdade")}>
      <Label size={44} color={C.dim}>
        um pouco de verdade 🤏
      </Label>
    </Pop>
    <HBars
      max={100}
      width={1200}
      labelW={260}
      size={42}
      bars={[
        { label: "cliente A", value: 100, at: cue("específico"), text: "100%" },
        { label: "cliente B", value: 4, at: cue("zero"), color: C.red, text: "quase do zero" },
      ]}
    />
  </Full>
);

const g3: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={50}>
    <Pop at={cue("puxado")}>
      <Big size={100}>ritmo puxado 🏃</Big>
    </Pop>
    <div style={{ display: "flex", gap: 24 }}>
      <Pop at={cue("prazo")}>
        <Chip size={44}>⏰ prazo</Chip>
      </Pop>
      <Pop at={cue("expectativa")}>
        <Chip size={44}>📈 expectativa alta</Chip>
      </Pop>
      <Pop at={cue("imaturo")}>
        <Chip size={44} color={C.red}>
          🧪 produto imaturo
        </Chip>
      </Pop>
    </div>
    <Pop at={cue("errado")}>
      <Label size={52}>🔥 deu errado? você está lá</Label>
    </Pop>
  </Full>
);

const g4: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed
      file="vaga.txt"
      lines={[
        { text: "Cargo: Forward Deployed Engineer", at: cue("nome") },
        { text: "- atender chamados dos clientes", at: cue("suporte") },
        { text: "- fazer demos para vendas", at: cue("pré-venda") },
        { text: "- código: quase nenhum", at: cue("pré-venda") + 20 },
        { text: "" },
        { text: "// isso é suporte / pré-venda 🚩", at: cue("descrição"), color: C.red },
      ]}
    />
    <Side gap={30}>
      <Pop at={cue("moda")}>
        <Big size={150}>🚩</Big>
      </Pop>
      <Row at={cue("suporte")} left="suporte técnico" right="✗" ok={false} width={760} size={42} />
      <Row at={cue("pré-venda")} left="pré-venda" right="✗" ok={false} width={760} size={42} />
      <Pop at={cue("calma")}>
        <Label size={44}>lê a descrição com calma</Label>
      </Pop>
    </Side>
  </>
);

const g5: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={40}>
    <Row at={cue("boa")} left="🤖 a IA" right="ficou muito boa ✓" width={1400} size={46} />
    <Row at={cue("colocar")} left="⚙️ colocar pra funcionar" right="trabalho de gente" width={1400} size={46} rightColor={C.number} />
  </Full>
);

export const P7: ReelDef = {
  id: "FDE-P7",
  title: "O lado ruim",
  script,
  scenes: { g1, g2, g3, g4, g5 },
  timings: TIMINGS,
};
