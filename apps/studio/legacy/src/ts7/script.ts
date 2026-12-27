// Roteiro do Reel "TypeScript 7 — 10x mais rápido".
// `caption` = texto exibido na legenda. `tts` = texto para colar no ElevenLabs
// (números e siglas por extenso para a pronúncia sair certa).

export type SceneId = "hook" | "rewrite" | "bench" | "why" | "howto" | "cta";

export type ScriptScene = {
  id: SceneId;
  caption: string;
  tts: string;
};

export const SCRIPT: ScriptScene[] = [
  {
    id: "hook",
    caption: "O TypeScript ficou 10x mais rápido. E não foi otimização.",
    tts: "O TypeScript ficou dez vezes mais rápido. E não foi otimização.",
  },
  {
    id: "rewrite",
    caption:
      "Até a versão 6, o compilador do TypeScript era escrito em TypeScript. Na versão 7, a Microsoft reescreveu tudo em Go.",
    tts: "Até a versão seis, o compilador do TypeScript era escrito em TypeScript. Na versão sete, a Microsoft reescreveu tudo em Gô.",
  },
  {
    id: "bench",
    caption:
      "No código do VS Code, com 1,5 milhão de linhas, a checagem caiu de quase 78 segundos para 7 e meio.",
    tts: "No código do Vê Ésse Code, com um milhão e meio de linhas, a checagem caiu de quase setenta e oito segundos para sete e meio.",
  },
  {
    id: "why",
    caption:
      "Por quê? Go vira código nativo e roda em vários núcleos do processador ao mesmo tempo. O compilador antigo usava praticamente um só.",
    tts: "Por quê? Gô vira código nativo e roda em vários núcleos do processador ao mesmo tempo. O compilador antigo usava praticamente um só.",
  },
  {
    id: "howto",
    caption:
      "Pra usar, é só atualizar o pacote typescript. O comando continua o mesmo: tsc. Só cuidado com plugins que usam a API do compilador.",
    tts: "Pra usar, é só atualizar o pacote TypeScript. O comando continua o mesmo: tê ésse cê. Só cuidado com plugins que usam a A P I do compilador.",
  },
  {
    id: "cta",
    caption: "Segue pra mais programação explicada em menos de um minuto.",
    tts: "Segue pra mais programação explicada em menos de um minuto.",
  },
];
