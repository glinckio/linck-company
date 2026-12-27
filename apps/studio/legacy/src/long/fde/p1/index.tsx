import React from "react";
import { Big, Chip, Label, Pop, Row } from "../../../components/kit";
import type { ReelDef, SceneProps } from "../../../components/ReelVideo";
import { C } from "../../../theme";
import { Ed, Full, HBars, Side } from "../../kit";
import { TIMINGS } from "./timings";

const script = [
  {
    id: "a1",
    caption:
      "Em abril de 2025, o Indeed tinha pouco mais de seiscentas vagas com um nome de cargo bem estranho: Forward Deployed Engineer. Um ano depois, em abril de 2026, eram mais de cinco mil.",
    tts: "",
  },
  { id: "a2", caption: "Enquanto isso, o número de vagas de programador no geral continua abaixo do que era antes da pandemia.", tts: "" },
  {
    id: "a3",
    caption:
      "Então, ao mesmo tempo que muita gente diz que a IA vai acabar com o trabalho de dev, tem um cargo de dev crescendo mais rápido que quase qualquer outro. E ele existe justamente por causa da IA.",
    tts: "",
  },
  {
    id: "a4",
    caption:
      "Neste vídeo, eu vou te explicar o que esse profissional faz, por que as empresas de IA estão desesperadas atrás dele, quanto paga, e o que você precisa saber pra chegar lá.",
    tts: "",
  },
];

const a1: React.FC<SceneProps> = ({ cue }) => (
  <>
    <Ed
      file="vagas.sql"
      lines={[
        { text: "SELECT count(*) FROM vagas" },
        { text: "WHERE cargo = 'Forward Deployed Engineer'", at: cue("Forward") },
        { text: "" },
        { text: "-- abr/2025:   643", at: cue("seiscentas"), color: C.dim },
        { text: "-- abr/2026: 5.330", at: cue("cinco"), color: C.accent },
      ]}
    />
    <Side gap={50}>
      <HBars
        max={5330}
        labelW={170}
        width={820}
        bars={[
          { label: "2025", value: 643, at: cue("seiscentas"), color: C.dim, text: "643" },
          { label: "2026", value: 5330, at: cue("cinco"), text: "5.330" },
        ]}
      />
      <Pop at={cue("mil")}>
        <Big size={90}>~8x em 1 ano</Big>
      </Pop>
      <Pop at={cue("seiscentas")}>
        <Label color={C.dim} size={30}>
          vagas no Indeed com "Forward Deployed" no cargo
        </Label>
      </Pop>
    </Side>
  </>
);

const a2: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={50}>
    <Pop at={cue("vagas")}>
      <Label size={52}>vagas de dev no geral (Indeed)</Label>
    </Pop>
    <HBars
      max={100}
      width={1300}
      labelW={330}
      size={44}
      bars={[
        { label: "antes de 2020", value: 100, at: cue("antes") },
        { label: "hoje", value: 74, at: cue("abaixo"), color: C.red },
      ]}
    />
  </Full>
);

const a3: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={50}>
    <div style={{ position: "relative" }}>
      <Pop at={cue("acabar")}>
        <Chip size={52} color={C.red}>
          "a IA vai acabar com o dev"
        </Chip>
      </Pop>
    </div>
    <Pop at={cue("crescendo")}>
      <Big size={130}>FDE 🚀</Big>
    </Pop>
    <Pop at={cue("justamente")}>
      <Label size={50}>existe por causa da IA</Label>
    </Pop>
  </Full>
);

const a4: React.FC<SceneProps> = ({ cue }) => (
  <Full gap={34}>
    {[
      ["o que faz", "faz"],
      ["por que todo mundo quer", "desesperadas"],
      ["quanto paga", "paga"],
      ["o que estudar", "saber"],
    ].map(([t, w], i) => (
      <Row key={t} at={cue(w)} left={`${i + 1}. ${t}`} right="→" size={50} width={1100} />
    ))}
  </Full>
);

export const P1: ReelDef = {
  id: "FDE-P1",
  title: "O cargo que mais cresce",
  script,
  scenes: { a1, a2, a3, a4 },
  timings: TIMINGS,
};

