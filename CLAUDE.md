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

1. [docs/ROADMAP.md](docs/ROADMAP.md) — status das fases e próximo passo (checkpoint do MVP).
2. [docs/VISAO-AGENTES.md](docs/VISAO-AGENTES.md) — adendo do diretor (secretária, freelas, design). Prevalece sobre a spec.
3. [docs/ESPECIFICACAO.md](docs/ESPECIFICACAO.md) — especificação original completa (fases 0–10, regras §20, instruções §21).
4. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) e [docs/adr/](docs/adr/) — arquitetura e decisões (ADR 0001–0019).
5. [docs/ASSETS.md](docs/ASSETS.md) — assets 3D e licenças.

## Onde paramos

Fases 0–4 e 4.1 em `main` (MVP aprovado). Fase 4.1 (ADR-0010): empresa real só
com a recepcionista Danielly Laise (diretor = Gabriel Linck), tempo real, modal de eventos,
agenda Google só leitura (Teams removido), painéis recolhíveis, tema escuro neon. Fase 4.2 (ADR-0011):
prédio de 2 andares — 1º pessoal (recepcionista, agendas, freelas/pessoais, GitHub pessoal),
2º trabalho (projetos e GitHub do trabalho); trabalho e pessoas não cruzam andares; cofre
de credenciais por andar no navegador. Temas visuais (ADR-0012): 3 temas trocáveis (Neon, Halloween, Futurista) no botão
Tema / tecla T.
RH (ADR-0013): recrutadora Luana Lima (1º andar, mesa `ws.people`) contrata sozinha — o diretor só
abre a vaga no inspetor dela. Lateral = ícones Equipe e Meu dia; Projetos ficam no inspetor da sala Desenvolvimento.
Agentes reais (ADR-0014, diretor mandou em 2026-12-16): duas equipes de 6 (PO, Arquiteto, TL, Dev, QA,
Revisor), uma por andar, marcadas `Employee.agent`; projeto tem `repository`. Motor = `claude -p` pela
assinatura, num runner em Docker que vai para a VPS Hostinger do diretor. Etapas 1–3 feitas (runner em `apps/runner`, ver
`docs/RUNNER.md`; etapa 3 = `/flows`: PO→Arquiteto→aprovação do diretor→TL→Dev→QA→Revisor→PR, UI mínima
em `ui/modals/TeamTasksModal.tsx`, aberta pelo cartão do projeto); etapa 4 parte 1 = avatar trabalhando via `/activity` + `SetAgentActivity` (schema 9); "Tentar novamente" = `POST /flows/:id/retry`; próximo: painel ao vivo, deploy. Agente não recebe nem avança tarefa simulada.
Planos (ADR-0016): objetivo grande → PO quebra em etapas → diretor aprova plano e cada arquitetura →
cada etapa = fluxo + PR; a próxima só começa depois do merge dele (runner lê o PR a cada 60 s); limite em US$ por plano
pausa. Código em `apps/runner/src/plan/` e `ui/modals/PlanView.tsx`.
Repositório novo (ADR-0017): `POST /repos` do runner cria repo privado com README, só 1º andar; opção no "+ Projeto".
Finanças pessoais (ADR-0018): livro do diretor no runner (`/finance`, `apps/runner/src/finance/`), janela
`ui/modals/FinanceModal.tsx` (abas; botão "Abrir Financeiro" no Marcos); Marcos analisa o mês sem repositório (só `Read`).
HTTPS obrigatório antes da VPS.
Reuniões com clientes (ADR-0019, base = ideias do Eartrack em `E:\Code\eartrack`): sala de Reuniões do 1º andar →
"+ Reunião" (`ui/modals/MeetingModal.tsx`, `src/meeting/`); mic + aba → ElevenLabs direto do navegador (token de uso único
`POST /stt/token`), falas no runner (`apps/runner/src/meeting/`). Partes A, B e C feitas: B = briefing Sonnet + dicas ao vivo
Haiku (`meeting/live.ts`, coluna Assistente); C = ata Sonnet ao encerrar (`meeting/minutes.ts`) → plano
preenchido (projeto existente ou repositório novo) ou proposta. Tudo `claude -p`, sem SDK.
Contabilidade (ADR-0015): Marcos Oliveira (IA) na sala Financeiro (`ws.finance`, 1º andar, tirada da Copa)
lê o `/ledger` do runner — tokens e US$ estimado dos dois andares; conexão do runner no cofre do 1º andar.
Google: diretor ainda libera a conta de teste no OAuth.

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
pnpm dev          # http://localhost:5173 (empresa real) · /?demo = empresa fictícia (dev/E2E)
pnpm check        # Biome + typecheck + Vitest (deve ficar verde)
pnpm e2e          # Playwright (serial; ~5 min). Porta ocupada? E2E_PORT=5180 + servidor em 5180. 1ª vez: pnpm --filter @empresa/web exec playwright install chromium
pnpm build
pnpm demo [min] [seed]   # simulação sem navegador
pnpm --filter @empresa/runner start   # runner dos agentes (precisa de .env; ver docs/RUNNER.md)
docker compose -f apps/runner/compose.yaml up -d --build   # runner em Docker
```

Último resultado conhecido (reuniões parte C, 2026-12-17): `pnpm check` 319 testes OK; E2E 42/42 OK; build OK. 1º fluxo real: PO e Arquiteta OK, push 403 (token). FPS não remedido (Fase 2: ~158).
Agendas: Client IDs em `apps/web/.env.local` (ver `.env.example`); conexão real ainda não testada.

## Arquitetura em uma linha por pacote

- `packages/core` — domínio + motor determinístico (passo fixo, 1 passo = 1 min virtual,
  RNG com seed no estado, estado JSON, snapshots, eventos tipados). **Zero dependências;
  não importa React/three/DOM** (Biome + teste `boundary.test.ts` garantem).
- `apps/web` — React 19 + R3F 9 + drei + three + Zustand + Tailwind 4 + Vite 8. Só importa
  `@empresa/core` pela API pública (`core/src/index.ts`).
- `apps/runner` — servidor dos agentes (Node 22, zero deps, TS direto no Node). Segredos só aqui;
  agente nunca recebe token do GitHub, nunca faz push fora de `agents/*` nem merge.
- Comandos validam tudo antes de mutar; erro não muda estado nem emite evento.
- Painéis atualizam por `revision` do motor; cena lê `engine.getState()` em `useFrame`.
  Nada de `setState` por frame.

## Armadilhas conhecidas

- TS 6 com `erasableSyntaxOnly`: **sem** parameter properties em construtores.
- `Animator.dispose()` não pode chamar `mixer.uncacheRoot` (quebra no StrictMode → T-pose).
- `q.slerpQuaternions(identity, q, w)` com alvo igual a `q` faz aliasing; use quaternion separado.
- Interpolação de posição usa `engine.stepAlpha`; com o jogo pausado, alfa = 1.
- E2E roda serial (ADR-0005) e abre via `e2e/setup.ts` (`openApp`: `?demo` + todos os painéis visíveis). Testes E2E não devem assumir status exato de quem está na
  mesa (o behavior de trabalho alterna WORKING/FOCUSED/AVAILABLE). Testes que movem gente
  à mão limpam o calendário semeado (dailies/reunião com cliente) no `beforeEach`.
- Andares (ADR-0011): ids do 1º andar = `office.v2`; 2º andar usa prefixo `f2.`. Cena e painéis
  filtram por `useUiStore.floor` (`world3d/floors.ts`). Segredos só via `floorVault(andar)`;
  E2E do GitHub responde a API por `page.route` (nunca chama o GitHub real).
- Temas (ADR-0012): cores da cena vêm de `theme/palette.ts` (mutável, aplicado por `applyTheme`);
  não use cor fixa em componente 3D — use `PALETTE.*`. Novo tema = objeto em `theme/themes.ts`
  + decoração em `world3d/decor/themes/`. Peças paradas vão dentro de `<Baked>`; peça que mexe precisa
  estar dentro de `Bob`/`Orbit`/`Flicker`/`Flap` (marcados `userData.live`), senão é congelada no bake.
- Mudar o formato do estado → subir `SIM_STATE_SCHEMA_VERSION` (hoje 9) e escrever migração em `simulation/engine/migrations.ts`.
- GLBs de personagem são gerados por `tools/assets/build-characters.mjs` com deps instaladas
  **fora** do repo; os zips originais não estão versionados (URLs em `docs/ASSETS.md`).
- Em dev, `window.__scene` e `window.__gl` ficam expostos para inspeção/E2E.
