# ADR-0001 — Monorepo com `core` isolado da renderização

- Status: aceito · 2026-12-15

## Contexto
O motor de simulação deve ser independente da interface 3D. Na Fase 5 o mesmo motor
provavelmente rodará em Node, junto do orquestrador de agentes.

## Decisão
pnpm workspaces com `packages/core` (domínio, simulação, eventos; zero dependências) e
`apps/web` (React, R3F, painéis). A fronteira é imposta por:
- `core/package.json` sem dependências;
- `core/tsconfig.json` sem lib DOM;
- Biome `noRestrictedImports` (react, three, zustand, @react-three/* proibidos em `core`;
  `apps/web` só importa `@empresa/core`);
- teste `boundary.test.ts`.

## Consequências
+ Motor testável em Node puro; `pnpm demo` roda sem navegador.
+ Reuso direto no servidor no futuro.
− Um `tsconfig`/`package.json` a mais. `core` é consumido como fonte TS (sem build), então
  imports relativos usam extensão `.ts` (`allowImportingTsExtensions`).
