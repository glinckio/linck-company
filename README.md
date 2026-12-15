# Empresa Virtual — Laboratório 3D

Empresa de tecnologia simulada em um escritório 3D interativo. Fase atual: **2 (avatares e movimentação)**.
Nenhuma IA é usada nesta fase; todo comportamento é simulado de forma determinística.

## Requisitos

- Node ≥ 22.18 (executa `.ts` nativamente no script de demo)
- pnpm 11

## Comandos

| Comando | O que faz |
|---|---|
| `pnpm install` | instala dependências |
| `pnpm dev` | abre o escritório 3D em http://localhost:5173 |
| `pnpm check` | lint (Biome) + typecheck + testes unitários |
| `pnpm test` | só testes unitários (Vitest) |
| `pnpm coverage` | testes com cobertura |
| `pnpm e2e` | smoke E2E (Playwright, Chromium). 1ª vez: `pnpm --filter @empresa/web exec playwright install chromium` |
| `pnpm demo [minutos] [seed]` | roda a simulação **sem navegador** e imprime os eventos |

Modelos de personagem: `apps/web/public/models/characters` (CC0, ver [docs/ASSETS.md](docs/ASSETS.md); gerados por `tools/assets/build-characters.mjs`).

## Estrutura

```
packages/core   domínio + motor de simulação + eventos (sem React/three/DOM)
apps/web        React + React Three Fiber + painéis; consome @empresa/core
docs/           plano, arquitetura, ADRs
```

Comece por [CLAUDE.md](CLAUDE.md) e [docs/ROADMAP.md](docs/ROADMAP.md). Visão: [especificação](docs/ESPECIFICACAO.md) + [adendo do diretor](docs/VISAO-AGENTES.md) (secretária, agentes de dev e de design). Arquitetura: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) e [docs/adr/](docs/adr/).
