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
4. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) e [docs/adr/](docs/adr/) — arquitetura e decisões (ADR 0001–0025).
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
Conversa por voz (ADR-0020): inspetor da Danielly → "Iniciar conversa" → `src/conversation/` (janela de chamada,
sessão com id por turno, avatar 2D SVG gerado do `look`, Web Speech no navegador) → `POST /conversations/turn` no runner
(`apps/runner/src/conversation/`, Haiku sem ferramentas, execução `ephemeral`: só tokens vão pro disco). Propostas de
evento/tarefa só viram comando com "Confirmar". Voz = ElevenLabs v4 Turbo (fallback Flash v2.5; texto passa por `conversation/speakable.ts`) via `POST /conversations/speech`
(boca pelo volume; sem chave → voz do navegador).
Equipe do 1º andar + conversas (ADR-0021): Eduardo (Gerente de Projetos, só conversa), Bruno PO, Igor TL, Natália Dev,
Aline Designer UI/UX, Gustavo Revisor UI/UX; fluxo `product` (`runner/src/flow/pipeline.ts`; 2º andar = `classic`).
Marcos (Sonnet; previstos, costumes, memória, projeção: ADR-0021), Luana e Eduardo por voz com "balcões" no runner (`conversation/desk.ts`): Marcos lança na hora com Desfazer e
tem previsão até o salário (`finance/forecast.ts`); Luana abre projeto; Eduardo lê tarefas/planos. Danielly segue com Confirmar. ADR-0022: Luana só abre vaga; Eduardo abre projeto/tarefa na hora, repositório/plano com Confirmar,
só liga repositório existente se o diretor disser qual (senão cria novo); lê código só-leitura (`knowledge/scholar.ts`) e consulta a base RAG por repositório (`knowledge/`, Voyage `VOYAGE_API_KEY`, cai para palavras). Reconhecimento local (`processLocally`) derruba a aba no Chromium: não usar.
Épicos (ADR-0023): plano novo (`mode: 'epics'`) → cada etapa é épico do PO; Tech Lead quebra em tarefas (`plan/epics.ts`,
1 PR cada, `dependsOn`); diretor aprova por épico; tarefa independente segue sem esperar merge; aba Board
(`ui/modals/BoardView.tsx`) + aviso por PR aberto. GitHub das Conexões vem do runner (`GET /github/account`), sem token no navegador.
Publicado (ADR-0024): VPS `2.29.32.232`, `/srv/linck-company` (`deploy/`), site https://empresa.2-29-32-232.sslip.io,
runner https://runner-empresa.2-29-32-232.sslip.io, atrás do Caddy do S2T (`/srv/edge-sites/linck-company.caddy`). Publicar: `bash deploy/deploy.sh`.
**S2T (`/srv/s2t`, containers `s2t-*`, Caddyfile dele) é intocável.** Eartrack foi apagado. Cancelar plano apaga o plano e suas tarefas (ADR-0023).
3º andar (ADR-0025, aprovada): produtora de conteúdo do canal @nansentido. Etapa 1 = `apps/studio` (Remotion; ver o README de lá; `legacy/` = vídeos de
novembro). Etapa 2 = andar `f3.` (Redação, Estúdio, Revisão, Exibição, Copa), equipe `CONTENT_TEAM`, ciclo no runner
(aprovada em 2026-12-22; `apps/runner/src/content/`: trava de 1 vídeo, limites, aprovação por hash, agenda desligada) e janela `ui/modals/StudioModal.tsx`;
etapa 3 (aprovada em 2026-12-23) = agentes reais (`content/studio-producer.ts`) → vídeo em JSON (`apps/studio/src/board/`) → serviço `apps/studio/server` (8790, `CONTENT_STUDIO_URL`); `CONTENT_DRAFT=1` = sem voz; créditos do ElevenLabs em `content/credits.ts`; voz = Alice (`ELEVENLABS_VOICE_CHANNEL`); contêiner testado localmente (166 s para 34,5 s de vídeo, 1,3 GB). Vídeo com voz só com ordem do diretor (créditos). Vídeo só sobe com aprovação do diretor.
Etapa 4 (`apps/runner/src/youtube/`; telas `YouTubeCard`, `StudioUpload`, `StudioChannel`): canal real conectado no PC do diretor em 2026-12-23 (`docs/YOUTUBE.md`); testes usam `test/fake-youtube.ts` (`RUNNER_YOUTUBE_FAKE_URL`); 1º vídeo publicado em 2026-12-23. Todo envio exige ordem dele, com `visibility` explícito (privado ou público); a empresa não edita nem apaga. Resumo do canal com capas no topo do Estúdio.
Etapa 5 (em checkpoint): 2 dias entre publicações contando posts manuais, hora marcada (`publishAt`; estado `SCHEDULED` libera a vaga, máx. 2), aprendizado
sem IA (`youtube/lessons.ts`), agenda pronta e **desligada** até o diretor ligar.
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
bash deploy/deploy.sh   # publica na VPS à mão (ADR-0024); segredos, compose e Caddy só por aqui
bash deploy/setup-ci.sh # liga a publicação automática no merge da main (ADR-0026; já ligada, rodar de novo troca a chave)
docker compose -f apps/runner/compose.yaml up -d --build   # runner em Docker
```

Último resultado conhecido (ADR-0025 etapa 5, 2026-12-23): 500 testes unitários e E2E completo 53/53 em 17 min OK; render de 57 s na VPS em 161 s; 1º rascunho real sem voz em 37 min, US$ 4,80 estimados; 1º vídeo com voz (2026-12-23) em 69 min; com dois ajustes visuais, 117 min, US$ 15,97 e 568 créditos. E2E completo só na etapa 2: 50/51 em ~16 min (a falha foi corrigida e reexecutada OK). 3º andar publicado na VPS em 2026-12-23 (falta o diretor conectar o YouTube lá e ligar a agenda; use só o runner da VPS). Publicação anterior (ADR-0024): site, runner `/health`, CORS e S2T conferidos de fora. E2E real na produção (2026-12-21): repo novo → PO → Tech Lead quebrou o épico → Dev → revisão → PR #1 em `glinckio/e2e-empresa-virtual`, US$ 0,76; 1ª tentativa falhou porque o Dev não commitou (Bash negado) → runner agora commita o que o Dev deixar. Voz com chave real OK. 1º fluxo real: PO e Arquiteta OK, push 403 (token). FPS não remedido (Fase 2: ~158).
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
- Andares (ADR-0011): ids do 1º andar = `office.v2`; 2º andar usa prefixo `f2.`, 3º usa `f3.`. Cena e painéis
  filtram por `useUiStore.floor` (`world3d/floors.ts`). Segredos só via `floorVault(andar)`;
  E2E do GitHub responde a API por `page.route` (nunca chama o GitHub real).
- Temas (ADR-0012): cores da cena vêm de `theme/palette.ts` (mutável, aplicado por `applyTheme`);
  não use cor fixa em componente 3D — use `PALETTE.*`. Novo tema = objeto em `theme/themes.ts`
  + decoração em `world3d/decor/themes/`. Peças paradas vão dentro de `<Baked>`; peça que mexe precisa
  estar dentro de `Bob`/`Orbit`/`Flicker`/`Flap` (marcados `userData.live`), senão é congelada no bake.
- Mudar o formato do estado → subir `SIM_STATE_SCHEMA_VERSION` (hoje 10) e escrever migração em `simulation/engine/migrations.ts`.
- GLBs de personagem são gerados por `tools/assets/build-characters.mjs` com deps instaladas
  **fora** do repo; os zips originais não estão versionados (URLs em `docs/ASSETS.md`).
- Em dev, `window.__scene` e `window.__gl` ficam expostos para inspeção/E2E.
