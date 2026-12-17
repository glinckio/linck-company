# ADR-0018 — Finanças pessoais do diretor no Financeiro (runner + Marcos)

- Status: aceita (2026-12-17)
- Decisores: diretor (Gabriel Linck) + Claude Code

## Contexto

A sala Financeiro (ADR-0015) só mostrava, num cartão pequeno, quanto os agentes gastaram em
tokens. O diretor lembrou que os agentes usam a assinatura dele (`claude -p`, não Agent SDK):
o US$ é estimativa e não é cobrado. Ele quer que o Financeiro cuide das **finanças pessoais**
dele (gastos, entradas, assinaturas, custos de IA) numa tela de verdade, com o Marcos ajudando.

Escolhas dele:

- dados **lançados à mão** (sem banco, sem Open Finance, sem importar extrato);
- **janela grande com abas**;
- guardados **no runner** (vai para a VPS), não no navegador;
- o Marcos (IA) **já analisa** o mês.

## Decisão

### Dados (runner, `apps/runner/src/finance/`)

- Um livro só (`data/finance.json`, `JsonStore`): lançamentos, recorrentes, orçamentos, análises.
- **Lançamento**: data, gasto/entrada, valor em centavos (inteiro, até R$ 10 milhões),
  categoria (até 40 letras), descrição (até 200).
- **Recorrente**: nome, valor, categoria, dia 1–28, ativo, mês de início. Vira lançamento
  sozinho no dia dele, uma vez por mês (`materialize`, idempotente, roda a cada leitura).
  Apagar o recorrente mantém os lançamentos que ele já fez.
- **Orçamento**: limite mensal por categoria de gasto (vale para todo mês; 0 tira o limite).
- Categorias sugeridas (Moradia, Alimentação, … Ferramentas e IA) + as que ele já usou.
- O app manda o **dia local** dele (`today`) para os recorrentes caírem no dia certo.

### Rotas

`GET /finance?month&today` (resumo do mês e do anterior, lançamentos, recorrentes, orçamentos,
análises do mês, categorias); `POST /finance/entries[/:id[/delete]]`,
`/finance/recurring[/:id[/delete]]`, `/finance/budgets`, `/finance/reports`. Tudo com o token
do runner; valores chegam em reais e são validados antes de mudar o livro.

### Análise do Marcos

- "Pedir análise do mês" cria uma execução **sem repositório** (`repository: null`): o runner
  monta uma pasta vazia só com `financas.json` (resumo do mês, mês anterior, lançamentos sem ids,
  recorrentes, orçamentos e o que os agentes gastaram), sem git, e apaga a pasta no fim.
- Ferramentas: só `Read`. Sem push, 15 min no máximo, uma análise por vez (409).
- O prompt pede Resumo, Para onde foi o dinheiro, Alertas, Sugestões, Agentes de IA; não inventar
  números; não é consultor de investimentos.
- O documento fica salvo no livro; o custo da análise entra no `/ledger` como qualquer execução.

### Interface (`ui/modals/FinanceModal.tsx`)

Botão **Abrir Financeiro** no cartão do Marcos (e da sala), com o runner conectado. Janela com
abas **Visão geral** (entradas, gastos, saldo, comparação com o mês anterior, barras por
categoria com marca do orçamento e aviso "passou do orçamento"), **Lançamentos**,
**Recorrentes** (pausar/retomar/apagar), **Orçamento**, **Agentes** (o livro de tokens da
ADR-0015, com o aviso de que não é cobrado) e **Marcos** (pedir análise, histórico). Navegação
por mês.

## Consequências

- Dado financeiro pessoal vai para o runner: **antes de subir para a VPS, HTTPS obrigatório**
  (proxy na frente) e backup do `data/`. O token do runner fica no cofre do 1º andar.
- A análise gasta a assinatura (pouco: lê um JSON). Os números mandados ao Claude são só os do
  mês, sem nomes de conta ou ids.
- Sem integração com banco, sem multi-moeda, sem editar lançamento (apaga e lança de novo),
  sem metas/investimentos. O Marcos não dá conselho de investimento.
- Testes: runner (livro, validação, gerente, rotas, análise com motor falso) e E2E com runner
  falso. A análise real com o Claude ainda não rodou.
