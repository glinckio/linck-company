# Arquitetura

> Documento vivo. Última atualização: 2026-12-15 (Fase 2 pronta para checkpoint visual).

## Visão geral

```
UI (painel / clique na cena)
   │ Command (união discriminada tipada)
   ▼
apps/web/bridge/SimulationHost ── setInterval próprio, independente do render
   │ engine.dispatch(cmd) / engine.advance(Δms)
   ▼
packages/core
   application/commands  → handleCommand: valida, depois muta
   simulation/engine     → SimulationEngine: estado, passo fixo, behaviors
   events                → CoreEvent publicado após o comando/tick concluir
   ▲
   └── domain (employees, departments, world layout) — regras puras
   │
   ▼ eventos + revision
bridge → projectState() → Zustand useSimStore (painéis, ≤ alguns Hz)
                         → cena lê engine.getState() + stepAlpha em useFrame (interpolação)
```

## Módulos

| Pasta | Responsabilidade |
|---|---|
| `core/src/shared` | `Result`, ids determinísticos, `DeepReadonly`, `assertNever` |
| `core/src/events` | envelope `DomainEvent`, união `CoreEvent`, `EventBus`, `EventLog` (ring buffer) |
| `core/src/domain/employees` | tipos, cargos, senioridade, **máquina de estados** de status |
| `core/src/domain/departments`, `company` | entidades |
| `core/src/domain/world` | planta como dados: salas, objetos, slots, waypoints, estações; validação; `resolveSlot` |
| `core/src/simulation/clock` | tempo virtual (`sim-time`), `FixedStepClock` (acumulador) |
| `core/src/simulation/rng` | PRNG com seed (mulberry32), estado no snapshot |
| `core/src/simulation/engine` | `SimulationEngine`, `SimState`, ocupação de slots, contexto de handlers |
| `core/src/simulation/movement` | navegação (Dijkstra em waypoints, pontos de pé por slot) e movimento passo a passo com reserva de assento |
| `core/src/simulation/behaviors` | regras por tick: `movementBehavior`, `placeholderActivity`, `placeholderBreaks` (placeholders substituídos na Fase 3) |
| `core/src/application` | comandos, handlers, queries, seed da empresa inicial |
| `web/src/bridge` | host do motor, projeção para UI, stores Zustand |
| `web/src/world3d` | cena R3F: luzes, salas, paredes (`computeWalls`), móveis procedurais (registro por `kind`), personagens GLB riggados (`characters/`: kit, animator, estado visual, digitação), câmera (`camera-api`, `framing`), rótulos (`labels/`), camada de debug |
| `web/src/ui` | painéis (topo, equipe, inspetor, eventos, câmera), overlay de rótulos, tema e textos pt-BR |

## Regras invioláveis

1. `core` não importa React, three, Zustand nem usa globais de navegador. Garantido por Biome (`noRestrictedImports`), `tsconfig` sem lib DOM e teste `boundary.test.ts`.
2. `apps/web` importa só `@empresa/core` (API pública em `core/src/index.ts`).
3. Handlers validam tudo antes de mutar. Comando com erro não altera estado nem emite eventos (testado).
4. Estado do motor é JSON-serializável. Snapshot = round-trip JSON.
5. Simulação só conhece passos discretos. Tempo real entra apenas pelo `FixedStepClock`.
6. Nada de `setState` por frame. Painéis atualizam por `revision` do motor.

## Decisões

| ADR | Tema |
|---|---|
| [0001](adr/0001-monorepo-core-web.md) | Monorepo com `core` isolado |
| [0002](adr/0002-motor-deterministico-passo-fixo.md) | Motor determinístico de passo fixo, sem Event Sourcing |
| [0003](adr/0003-mundo-como-dados.md) | Planta do escritório como dados no `core` |
| [0004](adr/0004-estado-ui-e-render.md) | Divisão de estado: motor / projeção / UI / render |
| [0005](adr/0005-ferramentas.md) | TS 6.0 + Biome, Vite fixado, E2E serial |
| [0006](adr/0006-render-fase-1.md) | Render da Fase 1: primitivas, rótulos próprios, realce, câmera, desempenho |
| [0007](adr/0007-movimento-e-personagens.md) | Fase 2: movimento no core, reservas, personagens GLB CC0, roupa por shader |

## Limitações conhecidas (Fase 2)

- Digitação é pose procedural (pacote não tem clipe); algum clipping braço/mesa.
- Roupa pintada por shader sobre corpo base; sem variação de modelo de roupa.
- ~8,5 MB de modelos (ver `docs/ASSETS.md`).
- Pausas para café e alternância trabalho/foco são placeholders até a agenda da Fase 3.
- Pessoas não desviam umas das outras no corredor (só assentos são exclusivos).
- Sem persistência entre recarregamentos (Fase 3).
- Rótulos não são ocluídos por paredes.
- Warning `THREE.Clock deprecated` vem de dentro do R3F 9.8; inofensivo.
- E2E roda serial (ADR-0005).
