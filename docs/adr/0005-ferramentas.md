# ADR-0005 — Ferramentas: TS 6.0 + Biome, Vite fixado, E2E serial

- Status: aceito · 2026-12-15

## TypeScript 6.0 (não 7.0)
`typescript@latest` é 7.0, mas `typescript-eslint` aceita apenas `<6.1`. Fixamos `~6.0.3` e
usamos **Biome 2.6** (lint + format, não depende do `tsc`). Migração para TS 7 é uma tarefa
futura isolada. Flags relevantes: `strict`, `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`, `erasableSyntaxOnly` (permite rodar `.ts` direto no Node 22).

## Vite 8.4.3 via `overrides`
O pnpm 11 recusa versões publicadas há menos de um dia (`minimumReleaseAge`). Pedir `vite@8.4.4`
(publicada no mesmo dia) fez o pnpm criar uma exceção automaticamente. Removemos a exceção e
fixamos `vite: 8.4.3` em `pnpm-workspace.yaml` (também usada pelo Vitest). **Não** adicionar
entradas em `minimumReleaseAgeExclude` sem revisão.

## Biome
- `css.parser.tailwindDirectives: true` para `@theme` do Tailwind 4.
- `a11y/noStaticElementInteractions` desligada só em `apps/web/src/world3d/**`: `<mesh>` e
  `<group>` do R3F não são DOM. A acessibilidade fica garantida pelos painéis, que oferecem
  as mesmas ações por botões.

## E2E serial
Com 6 workers, os vários contextos WebGL simultâneos derrubaram o Chromium headless nesta
máquina (RTX 4060, 2026-12-15). Em série a suíte passa de forma estável (~28 s). Reavaliar
quando a suíte crescer (ex.: `--use-angle=swiftshader` + paralelismo).
