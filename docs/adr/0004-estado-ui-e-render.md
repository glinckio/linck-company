# ADR-0004 — Divisão de estado entre motor, projeção, UI e render

- Status: aceito · 2026-12-15

| Estado | Dono | Atualização |
|---|---|---|
| Regras de negócio | `SimulationEngine` | por passo/comando |
| Projeção para painéis | Zustand `useSimStore` | quando `engine.revision` muda |
| Interação (seleção, hover) | Zustand `useUiStore` | por interação |
| Render (interpolação, mixers, tween de câmera) | refs em `world3d` | por frame |

`SimulationHost` dirige o motor com `setInterval` próprio (50 ms), desacoplado do R3F.
`projectState` copia estruturas para que o React nunca observe objetos do motor sendo mutados.

Fase 2+: posições animadas serão lidas com `getState()` dentro de `useFrame` e aplicadas por
mutação de ref (padrão recomendado pela doc do R3F), nunca via `setState` por frame.
