# CLAUDE.md — Empresa Virtual 3D

Instruções para o Claude Code continuar este projeto. Leia antes de qualquer tarefa.

## O que é

Empresa de tecnologia virtual em 3D. **O usuário é o diretor**; os funcionários trabalham
para ele. Hoje tudo é simulação determinística. No futuro os funcionários serão agentes de IA
reais (provavelmente Claude Agent SDK): uma **secretária** que cuida da agenda e das tarefas
do dia do diretor, **agentes de desenvolvimento** para os projetos de freela dele e
**agentes de design** para telas e protótipos. O avatar 3D é só a representação visual do
agente.

## Leia nesta ordem

1. [docs/ROADMAP.md](docs/ROADMAP.md) — status das fases e **escopo da próxima (Fase 3)**.
2. [docs/VISAO-AGENTES.md](docs/VISAO-AGENTES.md) — adendo do diretor (secretária, freelas, design). Prevalece sobre a spec.
3. [docs/ESPECIFICACAO.md](docs/ESPECIFICACAO.md) — especificação original completa (fases 0–10, regras §20, instruções §21).
4. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) e [docs/adr/](docs/adr/) — arquitetura e decisões (ADR 0001–0007).
5. [docs/ASSETS.md](docs/ASSETS.md) — assets 3D e licenças.

## Onde paramos

Fases 0, 1 e 2 concluídas e em `main` (último commit `055eadd`). Próximo: **Fase 3** — propor
plano detalhado ao diretor e esperar aprovação antes de implementar.

## Forma de trabalhar (spec §20–21, combinado com o diretor)

- Conversar em **português (pt-BR)**. Docs e textos de UI em pt-BR; código e commits em inglês.
- A cada incremento: explicar objetivo → implementar → rodar testes → relatar resultados
  **reais** e limitações → explicar validação manual → atualizar docs/ADRs → próximos passos.
- Pedir aprovação para mudanças arquiteturais ou visuais relevantes. Checkpoint visual por fase.
- Nunca inventar resultado de teste; nunca declarar pronto sem teste.
- Não iniciar fases de IA (5+) nem usar agentes reais sem pedido explícito do diretor.
- Sem dependências desnecessárias. Assets: preferir CC0, registrar em `docs/ASSETS.md`,
  **pedir permissão antes de baixar qualquer coisa**. Mixamo não pode ser redistribuído.
- Não inventar APIs do Eartrack (inspecionar as reais na Fase 8).
- Commit/push só quando o diretor pedir.

## Comandos

```
pnpm install
pnpm dev          # http://localhost:5173
pnpm check        # Biome + typecheck + Vitest (deve ficar verde)
pnpm e2e          # Playwright (serial; ~4 min). 1ª vez: pnpm --filter @empresa/web exec playwright install chromium
pnpm build
pnpm demo [min] [seed]   # simulação sem navegador
```

Último resultado conhecido: `pnpm check` 112 testes OK; E2E 17/17 OK; build OK; ~158 FPS.

## Arquitetura em uma linha por pacote

- `packages/core` — domínio + motor determinístico (passo fixo, 1 passo = 1 min virtual,
  RNG com seed no estado, estado JSON, snapshots, eventos tipados). **Zero dependências;
  não importa React/three/DOM** (Biome + teste `boundary.test.ts` garantem).
- `apps/web` — React 19 + R3F 9 + drei + three + Zustand + Tailwind 4 + Vite 8. Só importa
  `@empresa/core` pela API pública (`core/src/index.ts`).
- Comandos validam tudo antes de mutar; erro não muda estado nem emite evento.
- Painéis atualizam por `revision` do motor; cena lê `engine.getState()` em `useFrame`.
  Nada de `setState` por frame.

## Armadilhas conhecidas

- TS 6 com `erasableSyntaxOnly`: **sem** parameter properties em construtores.
- `Animator.dispose()` não pode chamar `mixer.uncacheRoot` (quebra no StrictMode → T-pose).
- `q.slerpQuaternions(identity, q, w)` com alvo igual a `q` faz aliasing; use quaternion separado.
- Interpolação de posição usa `engine.stepAlpha`; com o jogo pausado, alfa = 1.
- E2E roda serial (ADR-0005). Testes E2E não devem assumir status exato de quem está na
  mesa (o comportamento placeholder alterna WORKING/FOCUSED/AVAILABLE).
- Mudar o formato do estado → subir `SIM_STATE_SCHEMA_VERSION` (hoje 2).
- GLBs de personagem são gerados por `tools/assets/build-characters.mjs` com deps instaladas
  **fora** do repo; os zips originais não estão versionados (URLs em `docs/ASSETS.md`).
- Em dev, `window.__scene` e `window.__gl` ficam expostos para inspeção/E2E.
