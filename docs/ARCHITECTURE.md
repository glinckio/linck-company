# Arquitetura

> Documento vivo. Última atualização: 2026-12-15 (Fases 3 e 4 prontas — checkpoint do MVP).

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
   └── domain (employees, work, meetings, director, hiring, world layout) — regras puras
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
| `core/src/domain/employees` | tipos, cargos, senioridade, **máquina de estados** de status, rotina diária (`routine.ts`) |
| `core/src/domain/work` | projetos e tarefas (ciclo de vida, prioridades, disciplinas) |
| `core/src/domain/meetings` | reuniões e reuniões recorrentes, janelas de reunião |
| `core/src/domain/director` | agenda e tarefas do diretor |
| `core/src/domain/hiring` | vagas e candidatos |
| `core/src/domain/departments`, `company` | entidades |
| `core/src/domain/world` | planta como dados: salas, objetos, slots, waypoints, estações; validação; `resolveSlot` |
| `core/src/simulation/clock` | tempo virtual (`sim-time`), `FixedStepClock` (acumulador) |
| `core/src/simulation/rng` | PRNG com seed (mulberry32), estado no snapshot |
| `core/src/simulation/engine` | `SimulationEngine`, `SimState` (schema v3), migrações, histórico de atividades, ocupação de slots, contexto de handlers |
| `core/src/simulation/movement` | navegação (Dijkstra em waypoints, pontos de pé por slot) e movimento passo a passo com reserva de assento |
| `core/src/simulation/behaviors` | regras por tick (`defaultBehaviors`): movement → presence → recurringMeetings → meetings → routine → work → assistant (ADR-0008) |
| `core/src/application` | comandos, handlers, serviços (`services/`: trabalho, rotina, reuniões, presença, diretor, contratação, equipe), queries, seed da empresa inicial |
| `web/src/bridge` | host do motor (empresa real em tempo real ou `?demo`), projeção para UI, stores Zustand, persistência em `localStorage` |
| `web/src/calendar` | conexão só leitura com Google Agenda (GIS), conversão data real ↔ minuto da simulação, sincronização |
| `web/src/vault` | cofre de credenciais por andar (`floorVault`, chaves `empresa-virtual/vault/<andar>/…`) — ADR-0011 |
| `web/src/theme` | temas visuais (paleta da cena, pisos, luzes, decoração, tokens da UI) e `applyTheme` — ADR-0012 |
| `web/src/world3d/decor` | decoração 3D por tema: pontos livres do layout (`anchors`), peças e animações (`kit`), malhas estáticas fundidas (`Baked`) — ADR-0012 |
| `web/src/github` | GitHub só leitura por token fine-grained (conta e repositórios), um por andar |
| `web/src/world3d` | cena R3F: luzes, salas, paredes (`computeWalls`), móveis procedurais (registro por `kind`), personagens GLB riggados (`characters/`: kit, animator, estado visual, digitação), câmera (`camera-api`, `framing`), rótulos (`labels/`), camada de debug |
| `web/src/ui` | painéis (topo, abas Equipe / Meu dia / Projetos / Contratação, inspetor com gestão, eventos, câmera), overlay de rótulos, tema e textos pt-BR |
| `apps/runner` | servidor dos agentes reais (ADR-0014): API HTTP com token, fila de execuções, clone e branch `agents/*` por execução, motor `claude -p` em stream-json, push só da branch de trabalho, fluxo da equipe até o PR (`/flows`, etapa 3), planos de projeto em etapas (`/plans`, ADR-0016), livro de gastos (`/ledger`, ADR-0015); roda em Docker, sem dependências. Ver [RUNNER.md](RUNNER.md) |
| `apps/runner/src/content` | produtora de conteúdo do 3º andar (ADR-0025): ciclo de um vídeo por vez, trava, limites, agenda e aprovação por hash; `ContentProducer` faz o vídeo |
| `apps/studio` | estúdio de vídeo (ADR-0025): serviço HTTP que executa exemplos, confere e renderiza vídeos descritos em JSON com Remotion; `legacy/` guarda os de novembro |

## Regras invioláveis

1. `core` não importa React, three, Zustand nem usa globais de navegador. Garantido por Biome (`noRestrictedImports`), `tsconfig` sem lib DOM e teste `boundary.test.ts`.
2. `apps/web` importa só `@empresa/core` (API pública em `core/src/index.ts`).
3. Handlers validam tudo antes de mutar. Comando com erro não altera estado nem emite eventos (testado).
4. Estado do motor é JSON-serializável. Snapshot = round-trip JSON.
5. Simulação só conhece passos discretos. Tempo real entra apenas pelo `FixedStepClock`.
6. Nada de `setState` por frame. Painéis atualizam por `revision` do motor.
7. Segredos dos agentes (token do Claude, tokens do GitHub com escrita) ficam só no `apps/runner`, nunca no navegador nem no processo do agente.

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
| [0008](adr/0008-empresa-simulada.md) | Fases 3–4: rotina por borda, reuniões, tarefas, diretor/secretária, contratação |
| [0009](adr/0009-persistencia-e-schema-v3.md) | Persistência local e schema v3 com migração |
| [0010](adr/0010-empresa-real-agendas-e-interface.md) | Empresa real, tempo real, agendas Google/Teams, interface recolhível, tema neon (schema v4) |
| [0011](adr/0011-andares-e-cofres-por-andar.md) | Prédio de 2 andares, isolamento entre andares, cofre por andar, GitHub (schema v5) |
| [0012](adr/0012-temas-visuais.md) | Temas visuais trocáveis (cena + painéis) |
| [0013](adr/0013-rh-autonomo-e-navegacao-por-icones.md) | RH que contrata sozinho (schema 6) e navegação por ícones |
| [0014](adr/0014-agentes-reais-com-claude-code.md) | Agentes reais com Claude Code (`claude -p`, assinatura), uma equipe por andar, repositório no projeto (schema 8), avatar trabalhando via `/activity` (schema 9) |
| [0015](adr/0015-area-contabil.md) | Área contábil: contador (IA) na sala Financeiro, gasto de tokens dos agentes pelo `/ledger` do runner |
| [0017](adr/0017-runner-cria-repositorio.md) | Runner cria o repositório de projeto novo (`POST /repos`, só 1º andar, privado com README) |
| [0019](adr/0019-reunioes-com-clientes.md) | Reuniões com clientes (1º andar): captura mic + aba, ElevenLabs direto do navegador com token de uso único, transcrição no runner; insights e plano nas próximas partes |
| [0018](adr/0018-financas-pessoais.md) | Finanças pessoais do diretor no runner (`/finance`), janela Financeiro com abas e análise do Marcos sem repositório |
| [0020](adr/0020-conversa-por-voz-com-funcionarios.md) | Conversa por voz com funcionários: janela de videochamada, avatar 2D em SVG gerado da aparência, voz do navegador, `POST /conversations/turn` efêmero (Haiku, sem ferramentas), propostas confirmadas pelo diretor |
| [0022](adr/0022-gerente-de-projetos-e-base-de-conhecimento.md) | Gerente de Projetos abre projeto/tarefa na hora e repositório/plano com Confirmar, lê código só-leitura e estuda repositórios; base de conhecimento por repositório (Voyage + cosseno, cai para palavras); Luana só abre vagas |
| [0023](adr/0023-epicos-tarefas-e-board.md) | Etapa do plano = épico do PO; Tech Lead quebra em tarefas (1 PR cada, dependências); diretor aprova por épico; tarefa independente segue sem esperar merge; aba Board; aviso por PR aberto; GitHub das Conexões pelo runner (`GET /github/account`) |
| [0024](adr/0024-publicacao-na-vps.md) | Publicação na VPS no lugar do Eartrack: `linck-web` (estático) + `linck-runner` na rede `s2t-edge`, site pelo Caddy do S2T (validate antes do reload), `deploy/deploy.sh`; S2T intocável |
| [0025](adr/0025-terceiro-andar-produtora-de-conteudo.md) | 3º andar: produtora de conteúdo do canal (planta `office.v4`, schema 10), um vídeo por vez, só publica com aprovação da versão exata |
| [0021](adr/0021-equipe-do-primeiro-andar-e-conversas.md) | Equipe do 1º andar (Gerente de Projetos, PO, TL, Dev, Designer e Revisor de UI/UX) com fluxo `product`; Marcos, Luana e Gerente por voz com "balcões" no runner; ações sem confirmação com Desfazer; previsão até o salário |
| [0016](adr/0016-planos-de-projeto.md) | Planos de projeto: PO quebra objetivo em etapas; cada etapa = tarefa + PR; próxima após o merge do diretor; limite em US$ |
| [0026](adr/0026-publicacao-automatica.md) | Publicação automática: merge na `main` → testes → VPS, com chave restrita |

## Limitações conhecidas (Fase 4)

- Digitação é pose procedural (pacote não tem clipe); algum clipping braço/mesa.
- Roupa pintada por shader sobre corpo base; sem variação de modelo de roupa.
- ~8,5 MB de modelos (ver `docs/ASSETS.md`).
- Caminhada lenta (1,5 m/min virtual) faz reuniões começarem a reunir 40 min antes.
- Log de eventos muito movimentado; sem filtro por tipo.
- Câmera continua seguindo quem saiu do prédio (avatar some).
- Pessoas não desviam umas das outras no corredor (só assentos são exclusivos).
- Um save local por empresa (real / demo); sem slots nem exportação.
- Conexões de agenda não testadas com contas reais; token Google dura ~1 h.
- Rótulos não são ocluídos por paredes.
- Warning `THREE.Clock deprecated` vem de dentro do R3F 9.8; inofensivo.
- E2E roda serial (ADR-0005).
