# Runner dos agentes

> Etapa 2 do [ADR-0014](adr/0014-agentes-reais-com-claude-code.md). Código em `apps/runner`.

O runner é o servidor onde os agentes de IA trabalham de verdade. O app 3D pede uma execução,
o runner clona o repositório do andar, roda o Claude Code (`claude -p`) numa branch
`agents/...`, faz push só dessa branch e devolve o log ao vivo. Merge é sempre do diretor.

## O que precisa

| Segredo | Para quê | Como conseguir |
| --- | --- | --- |
| `RUNNER_API_TOKEN` | o app se autentica no runner | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `CLAUDE_CODE_OAUTH_TOKEN` | Claude Code pela assinatura | rodar `claude setup-token` no seu PC e copiar o token |
| `GITHUB_TOKEN_FLOOR_1` | repositórios do 1º andar (pessoal/freelas) | GitHub → Settings → Developer settings → Fine-grained token, só os repos pessoais, *Contents* e *Pull requests* em leitura e escrita |
| `GITHUB_CREATE_TOKEN_FLOOR_1` (opcional) | criar repositório de projeto novo (ADR-0017) | fine-grained, *All repositories*, *Administration* escrita. Sem ele, o runner usa o `GITHUB_TOKEN_FLOOR_1` (que então precisa dessa permissão) |
| `GITHUB_TOKEN_FLOOR_2` | repositórios do 2º andar (trabalho) | igual, só nos repos do trabalho (confirme antes que a empresa permite IA no código) |

Esses valores ficam **só** no `.env` do servidor. Nunca no navegador, nunca no git.

## Rodar com Docker (local ou VPS)

```
cd apps/runner
cp .env.example .env      # preencha os segredos
docker compose up -d --build
curl http://127.0.0.1:8787/health
```

O compose publica a porta só em `127.0.0.1`. Na VPS, o acesso de fora passa por um proxy com
HTTPS (etapa 5). Dados (estado, logs, login do Claude por andar) ficam no volume `runner-data`.
Para fixar a versão do Claude Code: `docker compose build --build-arg CLAUDE_CODE_VERSION=x.y.z`.

## Rodar sem Docker

```
cd apps/runner
RUNNER_API_TOKEN=... RUNNER_ENGINE=fake node src/main.ts
```

`RUNNER_ENGINE=fake` usa um motor falso (espera 2 s e faz um commit): serve para testar a API
sem gastar a assinatura. Sem ele, o runner chama o `claude` instalado.

## API

Todas as rotas, menos `/health`, pedem `Authorization: Bearer <RUNNER_API_TOKEN>`.

| Rota | O que faz |
| --- | --- |
| `GET /health` | status do runner e do motor |
| `POST /runs` | cria uma execução (responde 202 com a execução na fila) |
| `GET /runs?limit=50` | lista as execuções, mais novas primeiro |
| `GET /runs/:id` | uma execução, com status e resultado |
| `POST /runs/:id/cancel` | cancela (o agente recebe SIGINT, depois SIGTERM/SIGKILL) |
| `GET /runs/:id/events?after=N` | log em JSON; com `Accept: text/event-stream` vira SSE ao vivo |
| `POST /conversations/turn` | um turno de conversa por voz (ADR-0020): `profileId`, texto, histórico e contexto; responde `{ reply, proposals }`. Efêmero: só tokens no livro. Fechar a requisição cancela |
| (turno, ADR-0021) | perfis com balcão: `accountant` (livro + previsão; `acoes` aplicadas na hora → `actions` com o resultado), `project_manager` (tarefas, planos e base de conhecimento do 1º andar; ADR-0022: `projeto`/`tarefa` na hora, `repositorio`/`plano` com Confirmar no navegador, `consultar` lê o código só-leitura durante o turno e a resposta entra no `reply`, `estudar` em segundo plano), `recruiter` (só `vaga`; o navegador abre). Corpo aceita `today` (AAAA-MM-DD) |
| `POST /conversations/speech` | voz da chamada (ADR-0020): `{ profileId, text }` → MP3 do ElevenLabs (padrão `eleven_v4_turbo`, `ELEVENLABS_TTS_MODEL`; cai para Flash v2.5 se a conta recusar). O texto é reescrito para a fala antes (`speakable`: US$/R$/%/PR #/dono/repo por extenso). 503 sem `ELEVENLABS_API_KEY`, 402 sem créditos. Nada é guardado |
| `POST /flows` | entrega uma tarefa à equipe do andar (fluxo PO → … → PR, etapa 3) |
| `GET /flows?projectId=…&limit=50` | lista os fluxos, mais novos primeiro |
| `GET /flows/:id` | um fluxo, com etapas e documentos |
| `POST /flows/:id/approve` | aprova a arquitetura (só quando espera aprovação) |
| `POST /flows/:id/revise` | `{ "comment": "..." }`: Arquiteto refaz com o ajuste |
| `POST /flows/:id/cancel` | cancela o fluxo e a execução em andamento |
| `POST /flows/:id/retry` | tenta de novo um fluxo que parou ou foi cancelado: retoma da etapa que parou, aproveita o que já foi feito |
| `POST /repos` | `{ floorId: "floor.1", name, description?, private? }`: cria repositório privado com README (só 1º andar, ADR-0017) |
| `POST /plans` | pede um plano ao PO: objetivo grande quebrado em etapas (ADR-0016) |
| `GET /plans?projectId=…&limit=50` | lista os planos, mais novos primeiro |
| `GET /plans/:id` | um plano, com etapas, PRs e gasto |
| `POST /plans/:id/items` | `{ "items": [{ "title", "description" }] }`: troca a lista antes de aprovar |
| `POST /plans/:id/revise` | `{ "comment": "..." }`: PO refaz o plano |
| `POST /plans/:id/approve` | aprova o plano; a 1ª etapa começa |
| `POST /plans/:id/retry` | retoma um plano pausado |
| `POST /plans/:id/skip` | pula a etapa atual (cancela a tarefa dela) |
| `POST /plans/:id/budget` | `{ "budgetUsd": 10 }`: muda o limite de gasto |
| `POST /plans/:id/cancel` | cancela o plano e a tarefa em andamento e **apaga** o plano e as tarefas dele (ADR-0023); runs ficam no livro de gastos |
| `POST /plans/:id/epics/:itemId/approve` | aprova o épico (arquitetura + tarefas do Tech Lead); `{ "tasks"?: [{ title, description, dependsOn:[n], ui }] }` troca as tarefas (ADR-0023) |
| `POST /plans/:id/epics/:itemId/revise` | `{ "comment": "..." }`: Tech Lead quebra o épico de novo |
| `GET /github/account?floorId=floor.1` | conta do GitHub do andar (login + repositórios), lida com o token do `.env`; o token não sai (ADR-0023) |
| `GET /finance?month=2026-12&today=2026-12-17` | finanças do diretor no mês: resumo, mês anterior, lançamentos, recorrentes, orçamentos, análises (ADR-0018) |
| `POST /finance/entries` | `{ date, kind: "EXPENSE"\|"INCOME", amount (reais), category, description }`; `/:id` troca, `/:id/delete` apaga |
| `POST /finance/recurring` | `{ name, kind, amount, category, dayOfMonth (1–28), active?, startMonth? }`; `/:id` troca, `/:id/delete` apaga (lançamentos feitos ficam). Lançamento de recorrente apagado não volta no mesmo mês |
| `POST /finance/usuals` | `{ name, amount, per?: "month"\|"week"\|"day", category }`: gasto de costume; `/:id` troca, `/:id/delete` tira |
| `POST /finance/notes` | `{ text }`: fato para o Marcos lembrar; `/:id/delete` tira |
| `POST /finance/expected` | `{ kind, amount, category, description, date (ou null) }`: previsto; `/:id` troca, `/:id/confirm` vira lançamento de hoje, `/:id/delete` tira |
| `POST /finance/balance` | `{ amount (reais, pode ser 0 ou negativo), today }`: saldo na conta agora; `/:id/delete` desfaz |
| `POST /finance/budgets` | `{ category, monthly }`: limite mensal (0 tira) |
| `POST /finance/reports` | `{ month, today, accountant: { employeeId, agentName } }`: o Marcos analisa o mês (só `Read`, sem repositório; 409 se já tem uma rodando) |
| `POST /meetings` | `{ floorId: "floor.1", kind: "PROJECT"\|"LEAD", title, objective, scheduledAt (ISO), durationMinutes?, context?, agenda?, projectId/projectName/repository (PROJECT), clientName (LEAD) }` (ADR-0019) |
| `POST /meetings/agenda` | `{ kind, objective, context?, projectName?, repository?, clientName? }`: sugere a pauta (`claude -p` Haiku, fila própria) |
| `POST /meetings/:id/calendar` | `{ source: "GOOGLE"\|"LOCAL", eventId?, link? }`: onde a recepcionista marcou |
| `GET /meetings?limit=50` | reuniões sem a transcrição (`segmentCount`) |
| `GET /meetings/:id?after=N` | uma reunião com as falas depois das N primeiras |
| `POST /meetings/:id/start` · `/end` · `/cancel` | começa a escutar, encerra, cancela (só preparada) |
| `POST /meetings/:id/segments` | `{ segments: [{ speaker: "ME"\|"CLIENT", label?, text, atMs }] }` (até 50): falas transcritas |
| `POST /meetings/:id/briefing` | 202: o assistente escreve o briefing em segundo plano (Sonnet; lê o repositório em reunião de projeto). `briefing.status` vai de `RUNNING` a `READY`/`FAILED` |
| `POST /meetings/:id/minutes` | 202: refaz a ata (Sonnet, só `Read`). Ela já começa sozinha ao encerrar uma reunião com conversa. `minutes.outcome` = `PLAN` (com `planGoal`) ou `PROPOSAL` |
| `POST /stt/token` | token de uso único do ElevenLabs para o navegador transcrever (503 sem `ELEVENLABS_API_KEY`) |
| `GET /activity` | quem está trabalhando agora (etapa · título, última ferramenta), para os avatares |
| `GET /ledger?days=30&tzOffset=-180` | gastos (tokens e US$ estimado) das execuções terminadas, por andar, agente, dia e modelo (ADR-0015) |

Corpo de `POST /runs`:

```json
{
  "floorId": "floor.1",
  "repository": "dono/repo",
  "employeeId": "emp.x",
  "agentName": "Natália Freitas",
  "role": "FULLSTACK_DEVELOPER",
  "prompt": "Implemente ...",
  "allowedTools": ["Read", "Edit", "Write", "Glob", "Grep", "Bash(pnpm test *)"],
  "baseBranch": "main",
  "push": true,
  "timeoutMinutes": 45
}
```

Opcionais: `systemPrompt`, `branch` (precisa começar com `agents/`), `model`. Com
`"repository": null` a execução roda numa pasta vazia, sem git, só com `files`
(`{ "nome.json": "conteúdo" }`) e `push: false` (análise do Marcos, ADR-0018).

Corpo de `POST /flows`: `floorId`, `repository`, `projectId`, `projectName`, `title`,
`description`, `team` (um `{ employeeId, agentName }` para cada cargo: `PRODUCT_OWNER`,
`SOFTWARE_ARCHITECT`, `TECH_LEAD`, `FULLSTACK_DEVELOPER`, `QA_ENGINEER`, `CODE_REVIEWER`).
Opcionais: `baseBranch` (padrão: a principal do repositório), `setupCommand` e `testCommand`
(ex.: `npm ci`, `npm test`; só programas conhecidos, sem `;`, `|`, `&&` etc.).

Corpo de `POST /plans`: os mesmos campos do fluxo, trocando `title`/`description` por `goal`
(o objetivo) e `budgetUsd` (limite estimado, até 1000). A etapa seguinte só começa depois do
merge do PR da anterior; o runner confere o PR a cada `RUNNER_PLAN_POLL_SECONDS` (padrão 60).

## Conectar no app (contabilidade)

No app, abra o **Marcos Oliveira** (sala Financeiro) e, em **Gastos dos agentes**, informe o
endereço do runner (`http://127.0.0.1:8787` no PC) e o `RUNNER_API_TOKEN`. O app precisa estar
em `RUNNER_ALLOWED_ORIGINS` (padrão `http://localhost:5173`). O US$ mostrado é estimativa a
preço de API; a assinatura não cobra por token.

A mesma conexão serve à equipe: na sala **Desenvolvimento**, abra um projeto com repositório e
use **+ Novo plano** (algo grande, em etapas) ou **+ Tarefa** (algo pequeno). O token do GitHub do andar precisa de **Contents** e **Pull
requests** com escrita, e o repositório precisa ter pelo menos um commit.

As **finanças pessoais** (ADR-0018) ficam no mesmo runner (`data/finance.json`): no Marcos,
**Abrir Financeiro**. Antes de levar o runner para a VPS, ponha HTTPS na frente: esses dados
passam a viajar pela internet.

As **reuniões com clientes** (ADR-0019) usam `ELEVENLABS_API_KEY` no `.env`: o runner só
entrega tokens de uso único; o áudio vai do navegador direto para o ElevenLabs e não é gravado.
Enquanto uma reunião está sendo escutada, o runner roda `claude -p --model haiku` (sem
ferramentas, fila própria de até 2) a cada ~20 s com fala nova, para as dicas ao vivo. Cada rodada
gasta da assinatura e aparece no Financeiro como "Assistente de reuniões".

A mesma chave dá voz às **conversas por voz** (ADR-0020): cada resposta vira MP3 no runner e
gasta créditos do ElevenLabs por caractere. `ELEVENLABS_VOICE_<PERFIL>` (ex.:
`ELEVENLABS_VOICE_RECEPTIONIST`) troca a voz de um perfil. Sem chave, a janela usa a voz do
navegador.

## Travas de segurança

- Ferramentas proibidas no pedido: Bash livre, `curl`, `wget`, `ssh`, `scp`, `sudo`, `su`, `gh`,
  `git push`, `git remote`, `git config`. As quatro últimas ficam bloqueadas sempre.
- O processo do Claude recebe um ambiente mínimo. Ele tem o token do Claude, mas **não** o token
  do GitHub; quem faz clone e push é o runner.
- Configurações do repositório (hooks em `.claude/settings.json`, `.mcp.json`) não são carregadas.
- Push só em branch `agents/*`, nunca na principal, nunca merge.
- Tempo limite por execução (padrão 45 min, máximo 120) e fila com 1 execução por vez.
- Tokens aparecem como `***` em qualquer erro ou log.

## Limitações conhecidas

- O motor real ainda não foi testado com a assinatura (falta o token do diretor). Os testes
  usam um `claude` falso e um "GitHub" local (repositório bare).
- Fluxo da equipe testado só com motor falso e GitHub falso. A imagem Docker tem só Node/npm:
  projetos em Python, Go etc. não conseguem rodar testes nela.
- `setupCommand` baixa pacotes da internet dentro do container.
- `RUNNER_GITHUB_API_URL` (opcional) troca o endereço da API do GitHub (testes).
- Sem HTTPS próprio: em produção fica atrás de proxy (etapa 5).

## Produtora de conteúdo (ADR-0025)

Um vídeo por vez, sempre parado na aprovação do diretor. Rotas (todas com o token):

| Rota | O que faz |
| --- | --- |
| `GET /content` | produtor, agenda, limites e os últimos 30 vídeos |
| `POST /content/cycles` | começa um vídeo (`team`, `topic` opcional); 409 se já houver um aberto |
| `POST /content/cycles/:id/approve` | aprova a versão do `hash` enviado; 409 se ela mudou |
| `POST /content/cycles/:id/revise` | pede ajuste (`comment`, `from` = etapa) |
| `POST /content/cycles/:id/metadata` | troca título e descrição (derruba a aprovação) |
| `POST /content/cycles/:id/reject`, `/pause`, `/resume`, `/cancel` | rejeita, pausa, continua, encerra |
| `GET /content/cycles/:id/video`, `/thumbnail` | arquivos da versão atual |
| `POST /content/cycles/:id/publish` | envia ao YouTube a versão aprovada do `hash`, com `visibility` = `private` ou `public` (obrigatório); `publishAt` opcional, só com `private`; 409 a menos de 2 dias de outra publicação |
| `POST /content/cycles/:id/finish` | encerra um vídeo que ficou privado no canal |
| `GET /content/release` | se dá para publicar agora e a próxima hora livre (relê o canal) |
| `POST /content/settings` | agenda (mínimo 2 dias) e limites por vídeo |

A produção real usa o estúdio de vídeo (`apps/studio`), um serviço à parte:

| Variável | Para quê |
| --- | --- |
| `CONTENT_STUDIO_URL` | endereço do estúdio; sem ele, começar um vídeo responde 409 |
| `ELEVENLABS_VOICE_CHANNEL` | voz do canal; sem ela, só rascunho |
| `ELEVENLABS_API_KEY` | narra e lê o saldo de créditos mostrado no Estúdio (consulta guardada por 10 min) |
| `CONTENT_TTS_MODEL` | modelo da narração (padrão `eleven_multilingual_v2`) |
| `CONTENT_DRAFT=1` | rascunho mudo: agentes e render reais, sem voz, nunca publicado |
| `CONTENT_DEMO_DIR` | ensaio com vídeo pronto, sem IA; vale antes de tudo |

Rodar aqui: `pnpm --filter @empresa/studio start` (porta 8790, só `127.0.0.1`) e o runner com
`CONTENT_STUDIO_URL=http://127.0.0.1:8790`. Na VPS, `deploy/compose.yaml` já liga os dois.

Para o ensaio local, ponha `video.mp4` e `thumbnail.jpg` em uma pasta e aponte `CONTENT_DEMO_DIR` para
ela. Não use em produção.

### Canal do YouTube

Passo a passo da credencial em [YOUTUBE.md](YOUTUBE.md).

| Rota | O que faz |
| --- | --- |
| `POST /youtube/connect` | devolve o endereço de consentimento do Google (vale 10 min, uso único) |
| `GET /youtube/callback` | volta do Google; única rota sem o token do app, protegida pelo `state` |
| `POST /youtube/disconnect` | revoga e apaga a conexão |
| `GET /youtube/channel` | números do canal e dos vídeos (guardados por 30 min; `?refresh=1` relê) |

`YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` e `YOUTUBE_REDIRECT_URL` ligam o canal. A conexão fica criptografada em
`<dataDir>/youtube/account.json`; trocar o client secret exige conectar de novo.

Para ensaiar sem o Google: `node apps/runner/test/fake-youtube.ts 8799` e o runner com
`RUNNER_YOUTUBE_FAKE_URL=http://127.0.0.1:8799` e qualquer id e secret. Só aceita endereço local.

## Base de conhecimento (ADR-0022)

`VOYAGE_API_KEY` no `.env` liga os embeddings (Voyage `voyage-4`, 512 dimensões). A base fica em
`<dataDir>/knowledge/<dono>__<nome>.json`, um arquivo por repositório, e cresce com:
toda tarefa do 1º andar que termina com PR, cada "estudar repositório" do Eduardo e cada resposta
dele lendo o código. Sem a chave tudo funciona com busca por palavras. Para apagar o que um
projeto aprendeu, apague o arquivo dele (com o runner parado). O log de partida mostra
`conhecimento=Voyage` ou `conhecimento=só texto`.
