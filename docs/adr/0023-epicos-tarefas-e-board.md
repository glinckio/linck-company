# ADR-0023 — Épicos com tarefas pequenas, board da equipe e GitHub pelo runner

- Status: aceita (2026-12-21). Implementada.
- Decisores: diretor (Gabriel Linck) + Claude Code
- Estende: ADR-0016 (planos), ADR-0014 (fluxo da equipe), ADR-0021 (equipe do 1º andar), ADR-0011 (cofre por andar)

## Contexto

O diretor pediu:

- **Etapas menores, um PR por tarefa.** Cada etapa do plano vira um **épico**, com várias tarefas
  pequenas. Cada tarefa abre o próprio PR.
- **Donos.** O épico é do Product Owner. Cada tarefa tem um desenvolvedor.
- **Board na sala de Desenvolvimento.** Ele quer ver o que está feito sem abrir o GitHub nem
  perguntar ao Gerente de Projetos. Cada PR aberto aparece no board e abre de lá.
- **Plano aguardando aprovação mais legível.** Ele vê os números das etapas, uma etapa por vez.
  Pode remover uma etapa e adicionar outra com "+". "Subir/descer" saiu.
- **GitHub nas Conexões.** O token do GitHub já está no `.env` do runner. Não precisa colá-lo de
  novo no navegador.

Respostas do diretor:

- **Aprovação da arquitetura.** Uma vez por épico, não por tarefa.
- **Ritmo.** Uma tarefa que não depende de um PR em aberto pode seguir sem esperar o merge. Cada
  PR aberto precisa avisar na plataforma que ele tem algo para revisar.
- **Quem quebra o épico.** O Tech Lead, quando o épico começa (lendo o código de então, já com os
  épicos anteriores no main).

## Decisão

### Épicos (runner, `apps/runner/src/plan/`)

- Plano novo nasce com `request.mode = 'epics'`. Planos antigos não têm `mode` e seguem o modo de
  etapas (ADR-0016).
- O épico passa por estes estados:
  - **PENDING.**
  - **BREAKDOWN.** O Tech Lead roda só leitura (`Read`, `Glob`, `Grep`, `git log/diff/show`). Ele
    entrega a arquitetura do épico e um JSON de tarefas `{title, description, dependsOn:[n], ui}`.
  - **AWAITING_APPROVAL.**
  - **IN_PROGRESS.**
  - **DONE.**
  - Na 2ª equipe, sem Tech Lead, quem quebra o épico é o Arquiteto.
- Regras das tarefas (`plan/epics.ts`):
  - no máximo 10 por épico;
  - `dependsOn` só aponta para tarefas anteriores, então não há ciclo;
  - todas vão para o Dev Full-stack da equipe.
- O diretor aprova o épico em `POST /plans/:id/epics/:itemId/approve`. Pode mandar `tasks` editadas
  (por exemplo, sem as que ele removeu). Ou pede outra quebra em `.../revise` com `{comment}`.
- **Tarefa = fluxo da equipe.** A tarefa usa `FlowRequest.epic` (requisitos e arquitetura do
  épico). Ela pula o PO e a arquitetura e já começa aprovada:
  - na fase `DESIGN`, se for `product` com `ui`;
  - senão, na fase `PLAN`.
  - O PR leva as seções "Épico" e "Arquitetura do épico".
- **Ritmo.** Roda uma tarefa por vez, porque há um só desenvolvedor. Quando o PR de uma tarefa abre
  (`WAITING_MERGE`), começa a próxima tarefa `PENDING` cujas dependências já estão no main. As
  outras esperam. O runner lê cada PR a cada 60 s:
  - merge → `DONE`;
  - fechado sem merge → plano pausa; "Retomar" refaz a tarefa.
  - O épico termina quando todas as tarefas estão feitas ou puladas. Aí começa a quebra do próximo.
- Limite de gasto (ADR-0016) vale também para a quebra e para cada tarefa. O PO escreve épicos
  descritivos e não lista tarefas.

### Board e atenção (web)

- A janela da equipe ganhou a aba **Board**: cada épico é uma raia, com o PO como dono.
  - Colunas: A fazer / Em andamento / Esperando seu merge / Feito.
  - Cada cartão mostra:
    - o dev;
    - "tela", se mexe em UI;
    - "espera o merge de: …";
    - o link **PR #n ↗**;
    - "ver tarefa".
  - O cartão do projeto na sala Desenvolvimento tem o botão **Board**.
- No plano, o épico que espera aprovação mostra a arquitetura do Tech Lead e as tarefas com
  dependências ("depois de 1"). O diretor pode:
  - remover tarefas;
  - aprovar;
  - pedir outra quebra.
- A barra de atenção avisa "épico X para aprovar" e mostra **um aviso por PR aberto** de tarefa. O
  aviso de PR abre direto no board.

### GitHub pelo runner

- `GET /github/account?floorId=` lê a conta do andar com o token do `.env` e devolve login e
  repositórios. O token nunca sai do runner.
  - No 1º andar usa o token de criação, se houver; senão, o do andar.
- Com o runner conectado, o navegador usa só essa rota (ao abrir e ao conectar).
  - Ele **apaga** o token que tenha sido colado no cofre do andar.
  - As Conexões mostram "pelo runner" e escondem o campo de token.
  - Sem runner, o campo antigo continua valendo.
  - Andar sem token no `.env` fica como estava.

### Commit garantido do Dev (achado no teste real, 2026-12-21)

- No 1º teste real, a Dev teve um comando negado (`cat | xxd`). Depois disso não usou mais o
  Bash, e o README editado ficou sem commit. A revisão reprovou 3 vezes.
- Agora, em toda execução que publica a branch (só a implementação), o runner commita o que ficou
  alterado e só então envia. O commit sai como `chore: changes left uncommitted by <agente>`, com o
  agente como autor.
- O prompt do Dev diz quais comandos o Bash aceita.

## Consequências

- Mais PRs, menores. O diretor revisa mais vezes, mas cada revisão é curta.
- Tarefas independentes não ficam paradas esperando merge.
- Cada épico custa mais uma execução do Tech Lead, que entra no limite do plano.
- Tarefas paralelas não existem ainda (um dev por equipe). Dá para ter mais devs no futuro sem mudar
  o formato.
- Planos antigos não migram: continuam no modo etapas.
