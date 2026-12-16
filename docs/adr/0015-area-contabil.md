# ADR-0015 — Área contábil: gasto de tokens dos agentes

- Status: aceita (2026-12-16)
- Decisores: diretor (Gabriel Linck) + Claude Code

## Contexto

Antes de o runner (ADR-0014) fazer a primeira execução real, o diretor pediu uma área contábil:
"alguém que cuide da contabilidade, começando pelo gasto de tokens dos agentes".

Decisões do diretor:

- **Onde:** sala **Financeiro** nova no 1º andar. O espaço veio da Copa.
- **Quem:** **Marcos Oliveira**, contador, **agente de IA** (selo IA), como as equipes.
- **Teto por execução:** não por enquanto. Só mostrar.
- **Andares:** os **dois** entram no cálculo. A assinatura é uma só.

O que as docs do Claude Code dizem (consulta em 2026-12-16):

- A mensagem `result` de `claude -p` traz `modelUsage` por modelo, já com subagentes:
  `inputTokens`, `outputTokens`, `cacheReadInputTokens`, `cacheCreationInputTokens` e `costUSD`.
  O `usage` (snake_case) conta só o loop principal.
- `total_cost_usd` e `costUSD` são **estimativas a preço de API**, feitas pelo próprio Claude Code.
  Na assinatura não existe cobrança por token: o limite é por janela de uso (5 h e semanal).

## Decisão

### Runner

- Cada execução grava `result.usage` (tokens: entrada, saída, cache lido e cache gravado) e
  `result.models` (tokens e US$ estimado por modelo). Prefere `modelUsage`; se ele não vier,
  usa `usage`. Execução sem dados (crash, cancelada) conta como "sem dados".
- Rota nova `GET /ledger?days=30&tzOffset=-180`, com token. Soma as execuções terminadas no
  período e quebra por andar, por agente (do mais caro ao mais barato), por dia local do diretor
  e por modelo.

### Core (schema continua 8)

- Cargo `ACCOUNTANT` (Contabilidade), departamento `FINANCE` (Financeiro) e tipo de sala `FINANCE`.
- Sala `room.finance` (4 m × 10 m) com a mesa `ws.finance`, uma estante, um painel na parede e
  uma planta. A Copa do 1º andar ficou com 5 m e foi rearrumada: sofá a oeste, mesa e cadeiras a
  leste, porta nova em x = 3,5. O teste de caminhos garante que ninguém atravessa móvel.
- O layout continua `office.v3`. Os ids antigos existem, então os saves continuam válidos.
- `ensureAccountant(engine)` cria o departamento, se faltar, e o Marcos, se não houver contador
  e a mesa estiver livre. Saves antigos ganham o Marcos uma vez, pela marca
  `empresa-virtual/seeded/accountant`. Se o diretor demitir, ele não volta.
- Como agente, o Marcos não recebe tarefa simulada (regra do ADR-0014).

### App

- Cartão **Gastos dos agentes** no inspetor do Marcos e no da sala Financeiro:
  - totais (execuções, tokens, US$ estimado);
  - quebra por andar, ranking de agentes, barras por dia e lista por modelo;
  - períodos de 7, 30 e 90 dias.
- O diretor informa o endereço do runner e o `RUNNER_API_TOKEN`:
  - o par fica no **cofre do 1º andar**, onde o Marcos trabalha;
  - o token vai só no cabeçalho, nunca na URL;
  - endereço aceito: `https://`, ou `http://` apenas em localhost.
- O texto deixa claro que o US$ é estimativa e que a assinatura não cobra por token.

## Consequências

- **Exceção à regra de andares:** a contabilidade do 1º andar enxerga números do 2º (tokens,
  US$, nome do agente). Nunca vê código nem credenciais do 2º andar. Justificativa: a
  assinatura é uma só.
- O Marcos ainda não usa o Claude. A análise escrita por IA (onde economizar, quem gasta mais)
  fica para depois. Ela precisa de um modo do runner sem repositório e vai gastar assinatura.
- A % do limite da assinatura (janelas de 5 h e semanal) ainda não aparece. Não está
  confirmado como obtê-la pelo runner headless.
- Sem teto por execução. Se for preciso, `--max-budget-usd` existe no Claude Code.
