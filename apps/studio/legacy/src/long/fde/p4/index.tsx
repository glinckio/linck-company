import React from "react";
import { Big, Label, Pop, Row, Stamp } from "../../../components/kit";
import type { ReelDef, SceneProps } from "../../../components/ReelVideo";
import { C } from "../../../theme";
import { Box, Ed, Full, HBars, Side } from "../../kit";
import { TIMINGS } from "./timings";

const script = [
  { id: "d1", caption: "Pra ficar mais concreto, imagina o seguinte.", tts: "" },
  {
    id: "d2",
    caption:
      "Um banco quer um assistente de IA que ajude os atendentes a responder dúvidas sobre os produtos do banco. Eles já testaram, e o resultado foi ruim: a IA respondia coisa genérica, às vezes errada, e ninguém confiava.",
    tts: "",
  },
  {
    id: "d3",
    caption:
      "O FDE chega e a primeira coisa que ele faz não é programar. É ouvir. Ele passa uns dias acompanhando os atendentes, vendo quais perguntas aparecem de verdade e onde ficam as respostas certas.",
    tts: "",
  },
  {
    id: "d4",
    caption:
      "Aí ele descobre que metade das regras está num sistema antigo que só tem uma API de dez anos atrás. Ele escreve a integração. Descobre que tem documento desatualizado misturado com documento novo. Ele cria um filtro. Descobre que o atendente precisa ver de onde veio a resposta, senão não confia. Ele muda a interface pra mostrar a fonte.",
    tts: "",
  },
  {
    id: "d5",
    caption: "Depois ele monta uma bateria de testes com centenas de perguntas reais, e roda toda vez que muda alguma coisa, pra saber se melhorou ou piorou.",
    tts: "",
  },
  {
    id: "d6",
    caption:
      "E tem uma parte que pouca gente fala: tudo que ele aprende ali volta pra empresa de IA. Se ele teve que construir a mesma gambiarra em três clientes diferentes, isso vira uma funcionalidade do produto. O FDE é o sensor da empresa no mundo real.",
    tts: "",
  },
];

const d1: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={30}>
    <Pop at={0}>
      <Big size={150}>🏦</Big>
    </Pop>
    <Pop at={cue("imagina")}>
      <Big size={110}>um exemplo</Big>
    </Pop>
  </Full>
);

const d2: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed
      file="assistente-banco"
      lines={[
        { text: "> qual a anuidade do cartão gold?", at: cue("testaram") },
        { text: "IA: As tarifas podem variar de acordo", at: cue("genérica"), color: C.dim, instant: true },
        { text: "    com diversos fatores...", at: cue("genérica"), color: C.dim, instant: true },
        { text: "// genérico ✗  às vezes errado ✗", at: cue("errada"), color: C.red },
      ]}
    />
    <Side gap={26}>
      <Pop at={cue("assistente")}>
        <Box color={C.func} width={700} size={42}>
          🤖 assistente pros atendentes
        </Box>
      </Pop>
      <Row at={cue("genérica")} left="resposta genérica" right="✗" ok={false} width={700} size={42} />
      <Row at={cue("errada")} left="às vezes errada" right="✗" ok={false} width={700} size={42} />
      <div style={{ position: "relative", width: 700, height: 160 }}>
        <Stamp at={cue("ninguém")} text="NÃO CONFIAM" />
      </div>
    </Side>
  </>
);

const d3: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed
      file="notas-da-visita.md"
      lines={[
        { text: "# dia 1: só observando", at: cue("acompanhando") },
        { text: "- 40% das perguntas: segunda via", at: cue("perguntas") },
        { text: "- tarifas: sistema antigo", at: cue("respostas") },
        { text: "- regras novas: PDF na intranet", at: cue("respostas") + 20 },
      ]}
    />
    <Side gap={30}>
      <Row at={cue("programar")} left="1º passo: programar" right="✗" ok={false} width={780} size={42} />
      <Pop at={cue("ouvir")}>
        <Big size={130}>ouvir 👂</Big>
      </Pop>
    </Side>
  </>
);

const d4: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed
      file="assistente.ts"
      fontSize={25}
      lines={[
        { text: "// API de 10 anos atrás", at: cue("API") },
        { text: "const regras = await legado.get(\"/v1/regras\")", at: cue("integração") },
        { text: "" },
        { text: "// só documento atualizado", at: cue("desatualizado") },
        { text: "const docs = todos.filter((d) => d.atual)", at: cue("filtro") },
        { text: "" },
        { text: "// atendente vê a fonte", at: cue("veio") },
        { text: "return { resposta, fonte }", at: cue("interface") },
      ]}
    />
    <Side gap={22}>
      <Row at={cue("integração")} left="API antiga" right="integração ✓" width={800} size={38} />
      <Row at={cue("filtro")} left="doc desatualizado" right="filtro ✓" width={800} size={38} />
      <Row at={cue("interface")} left="sem fonte" right="mostra a fonte ✓" width={800} size={38} />
    </Side>
  </>
);

const d5: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed
      file="terminal"
      lines={[
        { text: "$ npm run eval", at: cue("bateria") },
        { text: "rodando 300 perguntas reais...", at: cue("centenas"), instant: true, color: C.dim },
        { text: "antes:  61% de acerto", at: cue("muda"), instant: true, color: C.red },
        { text: "depois: 87% de acerto ✓", at: cue("melhorou"), instant: true, color: C.accent },
      ]}
    />
    <Side gap={40}>
      <Pop at={cue("centenas")}>
        <Label size={44}>🧪 centenas de perguntas reais</Label>
      </Pop>
      <HBars
        max={100}
        width={800}
        labelW={160}
        bars={[
          { label: "antes", value: 61, at: cue("muda"), color: C.red, text: "61%" },
          { label: "depois", value: 87, at: cue("melhorou"), text: "87%" },
        ]}
      />
      <Pop at={cue("muda")}>
        <Label size={30} color={C.dim}>
          (números ilustrativos)
        </Label>
      </Pop>
    </Side>
  </>
);

const d6: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={50}>
    <div style={{ display: "flex", gap: 40 }}>
      {["cliente A", "cliente B", "cliente C"].map((c, i) => (
        <Pop key={c} at={cue("três") + i * 6}>
          <Box color={C.number} width={360} size={38}>
            {`${c}\n🔧 mesma gambiarra`}
          </Box>
        </Pop>
      ))}
    </div>
    <Pop at={cue("funcionalidade")}>
      <Big size={60}>↓</Big>
    </Pop>
    <Pop at={cue("funcionalidade")}>
      <Box width={760} size={46}>
        ✨ vira funcionalidade do produto
      </Box>
    </Pop>
    <Pop at={cue("sensor")}>
      <Label size={46}>FDE = sensor da empresa no mundo real 📡</Label>
    </Pop>
  </Full>
);

export const P4: ReelDef = {
  id: "FDE-P4",
  title: "Um dia de trabalho",
  script,
  scenes: { d1, d2, d3, d4, d5, d6 },
  timings: TIMINGS,
};
