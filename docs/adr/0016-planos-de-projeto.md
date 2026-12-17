# ADR-0016 — Planos de projeto auto-gerenciados pela equipe de agentes

- Status: aceita (2026-12-16)
- Decisores: diretor (Gabriel Linck) + Claude Code

## Contexto

Com o fluxo da equipe (ADR-0014, etapa 3), cada pedido do diretor vira **uma tarefa**: PO →
Arquiteto → aprovação → Tech Lead → Dev → QA → Revisor → PR. Funciona para coisas pequenas,
mas o diretor não quer quebrar à mão um trabalho grande em várias tarefas pequenas:

> "se eu tiver um projeto novo ou um projeto que ja exista e eu precise fazer algo que leve
> tempo e não seja só uma tarefa, eu preciso que o sistema tome conta disso […] eu precisaria
> traçar um plano"

Decisões do diretor (2026-12-16):

- **Próxima etapa:** só começa depois que **ele faz o merge** do PR da etapa anterior. Os agentes
  continuam sem fazer merge.
- **Aprovações:** ele aprova **o plano e a arquitetura de cada etapa**.
- **Falha:** o plano **pausa e avisa**; ele retoma, pula a etapa ou cancela.
- **Gasto:** cada plano tem um **limite em US$** (estimado, como na Contabilidade); ao passar
  dele, o plano pausa.

## Decisão

### Runner (`apps/runner/src/plan/`)

- **Plano** = objetivo do diretor + lista de etapas (no máximo 15), guardado em
  `<dataDir>/plans` (mesmo store em disco dos fluxos, agora genérico: `json-store.ts`).
- **Planejamento:** uma execução do **PO** só com leitura (`Read`, `Glob`, `Grep`, `git log/diff/
  status/show`). Ele lê o repositório e responde um resumo + um bloco ```` ```json ```` com
  `[{ title, description }]`. Sem lista válida, o plano pausa com o motivo.
- **Aprovação do plano:** o diretor pode trocar a lista (`/items`: editar, reordenar, remover,
  adicionar), pedir outro plano ao PO (`/revise`, com o plano anterior e o ajuste no prompt) ou
  aprovar (`/approve`).
- **Etapas:** cada etapa vira um **fluxo normal** (`FlowManager.start`), com título
  "Etapa n/N: …" e, na descrição, o objetivo e a lista de etapas (feitas marcadas). O fluxo para
  na arquitetura para o diretor, como qualquer tarefa.
- **Merge:** com o PR aberto, a etapa fica *esperando seu merge*. O runner lê o PR no GitHub
  (`GET /repos/:repo/pulls/:n`, token do andar, só leitura): `merged` → etapa feita e a próxima
  começa (a partir da branch base já atualizada); `closed` sem merge → plano pausa.
- **Relógio:** `PlanManager.tick()` roda a cada `RUNNER_PLAN_POLL_SECONDS` (padrão 60 s) e depois
  de cada ação do diretor. Os ticks são em fila (nunca dois ao mesmo tempo).
- **Pausa:** etapa que falhou ou foi cancelada, PR fechado sem merge, limite de gasto, PO sem
  lista, reinício do runner durante o planejamento. **Retomar** (`/retry`): planeja de novo (se
  não havia lista), tenta de novo o fluxo da etapa (mesmo fluxo, aproveita o que foi feito) ou,
  se o PR foi fechado, começa a etapa de novo. Se o diretor usar "Tentar novamente" direto na
  tarefa, o plano volta a andar sozinho. **Pular** (`/skip`) cancela o fluxo da etapa atual e
  segue. **Cancelar** (`/cancel`) para tudo.
- **Limite:** `spentUsd` = soma do `costUsd` das execuções do plano (planejamento + todas as etapas
  de todos os fluxos). É checado **antes de começar cada etapa** (uma etapa em andamento não é
  interrompida). `/budget` muda o limite.
- Rotas: `GET/POST /plans`, `GET /plans/:id`, `POST /plans/:id/{approve,revise,items,retry,skip,
  budget,cancel}`. `/activity` mostra o PO como "Planejando · objetivo".

### App

- Janela do projeto ("Equipe de agentes"): coluna esquerda com **Planos** e **Tarefas avulsas**
  (as tarefas de um plano aparecem dentro dele, não na lista avulsa). À direita, o plano: objetivo,
  progresso, gasto/limite (com "mudar limite"), análise do PO, lista editável para aprovar, depois
  as etapas com status, PR e "Ver tarefa" (abre a tarefa da etapa, com "Voltar ao plano").
- Cartão do projeto na sala Desenvolvimento mostra o plano aberto: "Etapa 2/5 · PR #3 espera seu
  merge", "Plano espera sua aprovação", "Plano pausado · motivo".
- Atualiza a cada 5 s enquanto o PO planeja ou uma tarefa anda; senão a cada 30 s.

## Consequências

- O diretor descreve o trabalho uma vez e acompanha; ainda aprova o plano, cada arquitetura e cada
  merge. PRs continuam pequenos (um por etapa).
- O ritmo do plano é o dos merges do diretor. Até 1 min (intervalo do runner) entre o merge e a
  etapa seguinte começar.
- O PO não replaneja sozinho depois de cada etapa: o próximo fluxo recebe o plano com as etapas
  feitas, e o diretor pode pular etapas ou cancelar e pedir um plano novo. Replanejamento
  automático fica para depois, se fizer falta.
- O limite é por plano e estimado (preço de API); não limita a janela de uso da assinatura.
- Testado com motor falso e GitHub falso (runner) e com runner de mentira no navegador (E2E).
  Ainda sem plano real.
