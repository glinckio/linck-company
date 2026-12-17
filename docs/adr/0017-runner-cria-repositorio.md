# ADR-0017 — O runner cria o repositório de um projeto novo (só 1º andar)

- Status: aceita (2026-12-17)
- Decisores: diretor (Gabriel Linck) + Claude Code

## Contexto

Um plano (ADR-0016) precisa de um repositório com pelo menos um commit: o runner clona, cria a
branch `agents/*` a partir da principal e abre o PR contra ela. Para um projeto que ainda não
existe, o diretor teria de criar o repositório no GitHub à mão. Ele pediu que o sistema faça
isso ("vamos de 2"), entre três opções:

1. o diretor cria (como era);
2. **o runner cria**, com um token que pode criar repositórios, só no 1º andar;
3. o mesmo, nunca no 2º andar (trabalho).

Riscos discutidos:

- criar repositório exige *Administration* com escrita no token fine-grained, a mesma permissão
  que apaga repositórios;
- um token "Only select repositories" não alcança um repositório recém-criado: o token que faz
  push precisa valer para "All repositories" (ou o diretor inclui o repositório nele).

## Decisão

- Rota `POST /repos` `{ floorId, name, description?, private? }`, com o token do runner.
  - Só `floor.1`; `floor.2` recebe 409 "só o 1º andar cria repositórios".
  - Nome: letras, números, `.`, `_`, `-`, até 100, sem começar com `.` ou `-` nem terminar em `.git`.
  - Privado por padrão.
- Chamada única do runner ao GitHub: `POST /user/repos` com `auto_init: true` (um README na
  branch principal). O **agente nunca recebe** esse token nem chama a API.
- Token: `GITHUB_CREATE_TOKEN_FLOOR_1` se existir (recomendado, separado do de push); senão o
  `GITHUB_TOKEN_FLOOR_1` (o diretor disse que o dele já permite).
- Erros claros: 422 → "já existe um repositório chamado X"; 401/403/404 → "o token do 1º andar não
  pode criar repositórios (precisa de Administration: escrita em All repositories)".
- App, formulário "+ Projeto" (pedido do diretor em 2026-12-17): projeto = repositório.
  - Sem campo de nome: o projeto leva o nome do repositório. Sem Freela/Interno: só **Cliente
    (opcional)** (internamente, com cliente = freela).
  - **Repositório existente** (dono/nome, botão "Adicionar projeto") ou, no 1º andar com o runner
    conectado, **Criar repositório novo** (nome, "Privado" marcado, botão "Criar projeto"; nome com
    acento vira `padaria-pao-quente`).
  - A busca some enquanto o formulário está aberto.
  - Se o projeto falhar depois de criado o repositório, o app avisa e preenche o campo com ele.

## Consequências

- Projeto novo do zero: "+ Projeto" → "Criar repositório novo" → "+ Novo plano". A 1ª etapa do PO
  costuma ser a base do projeto.
- O token guardado no servidor pode criar (e, com a mesma permissão, apagar) repositórios do
  diretor. Mitigação: só o código do runner usa, numa rota; nenhuma rota apaga; token separado
  recomendado. Reavaliar no deploy da VPS.
- Testado com GitHub falso (runner) e runner de mentira (E2E). Criação real ainda não testada.
