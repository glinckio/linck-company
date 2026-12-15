# ADR-0006 — Renderização da Fase 1: primitivas procedurais, rótulos próprios, realce por material

- Status: aceito · 2026-12-15

## Modelos procedurais (Fase 1a)
Móveis e pessoas são montados em código a partir de 7 geometrias unitárias compartilhadas
(`world3d/materials.ts`) escaladas por mesh, com cache de materiais por cor. Nenhum asset
externo → nenhuma questão de licença (`docs/ASSETS.md`). Registro `ObjectKind → componente`
em `objects/library.tsx`; trocar por GLB não toca no motor (ADR-0003).

## Rótulos sem `drei <Html>`
`<Html>` cria uma raiz React por rótulo e a desmonta durante o render; com React 19 +
StrictMode isso gera "Attempted to synchronously unmount a root…" (reproduzido no E2E).
Solução: rótulos são DOM comum fora do Canvas (`ui/overlays/SceneLabels.tsx`) registrados em
`labelRegistry`; um único `<LabelProjector>` projeta as âncoras a cada frame e muta
`style.transform`. Zero estado React por frame.

## Realce por material, não `<Outlines>`
`<Outlines screenspace>` com geometria unitária escalada gerou uma mancha sólida em vez de
contorno. Seleção/hover agora tingem o material (emissive) e mostram um anel no chão.

## Câmera
`CameraControls` com limite do alvo (`setBoundary`) dentro do prédio, `fitToBox` não é usado
(ele alinha a câmera ao eixo mais próximo e perde o ângulo). Foco = `moveTo` + `dollyTo`
(perspectiva) ou `zoomTo` (ortográfica), com matemática pura em `camera/framing.ts`.
Alternância perspectiva/isométrica para decisão no checkpoint.

## Code-splitting e Vite
Cena e rótulos via `React.lazy`. `camera-api` usa flags `isPerspectiveCamera` em vez de
`instanceof` para não arrastar three.js ao chunk dos painéis. Chunk inicial: 257 KB (81 KB gz).
`optimizeDeps.include` lista three/R3F/drei: sem isso o Vite re-otimizava deps ao carregar o
chunk lazy e criava duas cópias do React ("Invalid hook call").

## Desempenho medido (não estimado)
RTX 4060, 1920×1080, DPR 1, cena completa + 13 pessoas + nomes visíveis, painel visível,
5 s de rAF: média 158,8 FPS (provável limite de vsync), frame p50 6,1 ms, p95 6,2 ms, pico
isolado 42 ms ao alternar rótulos. 1261 draw calls, 41,5 mil triângulos, 6 geometrias.
Instancing não é necessário agora; reavaliar quando houver dezenas de pessoas (Fase 4).
