# ADR-0022 — Gerente de Projetos com poderes de projeto, base de conhecimento (RAG) e Luana só RH

- Status: aceita (2026-12-21). Implementada.
- Decisores: diretor (Gabriel Linck) + Claude Code
- Estende: ADR-0021 (equipe e balcões), ADR-0016 (planos), ADR-0017 (repositório novo), ADR-0020 (voz)

## Contexto

Depois da ADR-0021, o diretor corrigiu os papéis:

- **Luana é recrutamento e seleção.** Ela não mexe em projeto nem em repositório. O papel dela é
  contratar e explicar a equipe.
- **Sobre qualquer projeto, ele fala só com o Gerente de Projetos (Eduardo).** O Eduardo "pode
  fazer tudo referente ao projeto":
  - ler o código, no GitHub ou na pasta;
  - entender as regras de negócio;
  - criar repositório;
  - começar trabalho.
- O Eduardo deve ter um **conhecimento que cresce** com o tempo. O diretor falou em "RAG e fine
  tuning".

Respostas do diretor:

- **Código.** O Eduardo não escreve código: manda a equipe. Ele lê tudo; mudança no código vira
  tarefa ou plano, com PR.
- **Confirmação.** Criar repositório e começar plano pedem "Confirmar". Abrir projeto e passar
  tarefa pequena acontecem na hora, com Desfazer.
- **Conhecimento.** RAG com embeddings da Voyage AI: uma API paga nova, aceita.
- **Luana.** Informa e abre vaga; nada de projeto.

Fine-tuning não existe pelo `claude -p` e não é a ferramenta certa aqui. O conhecimento que
cresce é uma base por projeto, lida por similaridade a cada conversa.

## Decisão

### Luana (RH)

- O balcão `RecruiterDesk` só aceita `{"tipo": "vaga", "cargo", "senioridade", "habilidades"}`
  e devolve `position_requested`. Qualquer outra ação é recusada com "projetos são com o gerente
  de projetos".
- O navegador faz `OpenJobPosition` na hora:
  - o departamento sai do cargo (design, produto, qualidade, RH, finanças; o resto vai para
    engenharia);
  - `recruiterId` = Luana;
  - o cartão mostra "Fechar vaga" (`CloseJobPosition`).
- O contexto dela tem a equipe e as vagas abertas.

### Eduardo (Gerente de Projetos)

O balcão `ProjectsDesk` monta o contexto:

- tarefas e planos do 1º andar;
- os repositórios da conta do GitHub do 1º andar (`GET /user/repos`, até 500, cache de 5 min): total,
  privados/públicos e os 60 mais recentes. Vem com o token de criação do 1º andar (ou o do andar);
- um aviso no prompt de que o reconhecimento de voz pode trocar "GitHub" por palavras parecidas;
- os repositórios que a base conhece, e se já foram estudados;
- os 6 trechos da base mais próximos do que o diretor acabou de dizer.

Ações:

| `tipo` | O que faz | Quando |
|---|---|---|
| `projeto` | abre o projeto no 1º andar (`CreateProject`) | na hora; Desfazer = encerra |
| `tarefa` | `POST /flows` com a equipe do 1º andar (o projeto precisa de repositório) | na hora; Desfazer = cancela |
| `repositorio` | `POST /repos` (privado) e depois `CreateProject` com ele | botão **Confirmar** |
| `plano` | `POST /plans` (limite em US$; padrão 5, máximo 1000) | botão **Confirmar**; Desfazer = cancela |
| `consultar` | lê o código durante o turno; a resposta entra na fala dele | na hora (até ~5 min) |
| `estudar` | estuda o repositório inteiro em segundo plano | na hora |

- Projeto, tarefa, repositório e plano são validados no runner e executados no navegador. Projetos
  e equipe vivem na simulação; o runner não confia em dado do navegador para isso.
- **Leitura de código** (`knowledge/scholar.ts`):
  - roda Sonnet num clone novo, com `Read`, `Glob`, `Grep` e `git log/show/ls-files` apenas;
  - nada de escrita, commit ou push; o motor já bloqueia o resto;
  - a consulta roda na pista rápida (timeout 5 min); o estudo roda na pista normal (20 min);
  - um estudo por repositório de cada vez, e uma consulta por turno.
- O Eduardo nunca altera código. Mudança é sempre tarefa ou plano da equipe, que termina em PR, e
  o merge é do diretor.

### Base de conhecimento (`apps/runner/src/knowledge/`)

- **Armazenamento.**
  - Uma `RepoKnowledge` por repositório em `<dataDir>/knowledge/<dono>__<nome>.json`.
  - Os trechos vêm de documentos Markdown cortados por título, até 1600 caracteres.
  - Máximo de 4000 trechos por repositório.
  - Cada trecho guarda a fonte: `flow:<id>`, `study:<runId>` ou `qa:<runId>`. Adicionar a mesma
    fonte de novo substitui os trechos antigos.
- **Embeddings.**
  - Voyage `voyage-4` com 512 dimensões (`input_type` `document` ou `query`).
  - Vetores arredondados em 5 casas.
  - Busca por cosseno.
  - Sem `VOYAGE_API_KEY`, ou se a Voyage falhar, a busca cai para sobreposição de palavras: a base
    continua funcionando, só pior.
- **O que entra.**
  - Toda tarefa do 1º andar que termina com sucesso, pelo gancho `FlowManager.onFinished`: título,
    descrição, requisitos, arquitetura, design, plano, implementação, revisão e link do PR.
  - Cada estudo de repositório: visão geral, regras de negócio, módulos, dados, como rodar e
    dívidas.
  - Cada resposta de consulta ao código.
- **Isolamento.** O 2º andar não entra na base, porque trabalho e pessoal não cruzam.

### Privacidade e custo

- A chamada continua efêmera (ADR-0020). O que fica em disco:
  - a pergunta de uma consulta ao código e a resposta, porque são conhecimento do projeto, a
    pedido do diretor;
  - o registro da execução de leitura (tokens).
- A chave da Voyage fica só no runner (`VOYAGE_API_KEY`), como as outras chaves.
- Custo da Voyage: centavos por milhões de tokens. Uma tarefa gera poucos trechos.
- Consulta e estudo gastam assinatura Claude (Sonnet) e aparecem no `/ledger` como execuções do
  Eduardo.

## Consequências

- O diretor fala de projeto com uma pessoa só. A Luana não "abre projeto" por engano.
- A base melhora sozinha a cada PR. "Estudar" acelera o começo num repositório antigo.
- Limitações:
  - a consulta ao código segura o turno até a leitura acabar (até alguns minutos, com o avatar
    "pensando");
  - repositórios grandes podem passar do tempo do estudo;
  - não há tela para ver ou apagar a base (apagar = remover o arquivo em
    `<dataDir>/knowledge/`);
  - "pasta local" não existe: o runner lê do GitHub do 1º andar.
- Claude real ainda não foi testado nessas ações. Os testes usam o motor falso e um runner falso no
  E2E.

## Adendo (2026-12-21): projeto novo não pega repositório antigo

Numa demonstração, o diretor pediu "um projeto de uma calculadora que usa IA". O Eduardo então ligou o projeto a um
repositório antigo do GitHub, uma calculadora de gorjeta, porque o nome era parecido. Regra a partir daqui:

- Projeto novo = ação `repositorio`: cria um repositório novo e depois o projeto, com Confirmar.
- Para ligar um repositório existente (ação `projeto` com `repositorio`), o diretor precisa ter dito qual é.
- O prompt manda o Eduardo perguntar antes. O balcão (`team-desks.ts`, `directorNamed`) recusa sem a menção, mesmo que o modelo erre.
- O balcão aceita a menção quando:
  - o nome do repositório (ou todas as palavras dele) aparece numa fala do diretor; ou
  - o Eduardo perguntou "é o X?" e o diretor respondeu "sim/esse/pode".
