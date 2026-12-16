# ADR-0014 — Agentes reais com Claude Code, uma equipe por andar

- Status: aceita (2026-12-16) — etapas 1–3 e avatar da 4 implementados; painel ao vivo (4) e deploy (5) planejados
- Decisores: diretor (Gabriel Linck) + Claude Code

## Contexto

O diretor deu a ordem para começar os agentes reais (Fase 5 da spec, junto com a trilha de
código da Fase 6): quando houver um projeto novo ou existente, uma equipe cuida dele.

Respostas do diretor às perguntas:

- **Equipe:** a completa da spec — PO, Arquiteto, Tech Lead, Dev, QA e Revisor.
- **Andares:** duas equipes, uma no 1º andar (freelas e pessoais) e outra no 2º (trabalho).
  Os agentes só são ligados quando recebem uma tarefa; ninguém fica rodando à toa.
- **Autonomia:** até abrir o PR. O merge é sempre do diretor.
- **Motor:** Claude Code em modo automático (`claude -p`), pago pela **assinatura** do
  diretor (token de `claude setup-token`), e não por API key.
- **Onde roda:** num servidor, não no PC do diretor. Ele vai contratar uma VPS na Hostinger.

### Por que `claude -p` e não Agent SDK, Managed Agents ou Claude Code na web

O que as docs oficiais dizem (consulta em 2026-12-16):

- **Agent SDK:** a documentação manda usar API key, cobrada por token. Ela proíbe "terceiros
  oferecerem login do claude.ai" em produtos feitos com o SDK.
- **Managed Agents:** os tokens custam o mesmo e ainda há US$ 0,08 por hora de sessão. Exige
  API key e está em beta.
- **Claude Code na web** (`claude --cloud`): usa a assinatura, mas não há forma documentada
  de o app acompanhar o trabalho ao vivo.
- **`claude -p`:** sai com `--output-format stream-json`, então o avatar mostra cada passo.
  Para scripts e CI, as docs indicam o token da assinatura (`CLAUDE_CODE_OAUTH_TOKEN`).

Ressalva: as docs falam em "CI e scripts". Um servidor pessoal, usado só pelo diretor, é o
mesmo tipo de uso, mas não aparece citado com essas palavras. O motor fica atrás de uma
interface, para trocar por API key se for preciso.

## Decisão

### Etapa 1 — equipes no 3D (feita, schema 8)

- `Employee.agent: { engine: 'CLAUDE_CODE' } | null` marca quem é a cara de um agente real.
  O avatar não é o agente; ele só mostra o estado.
- Cargo novo `CODE_REVIEWER` (Revisão de código).
- `AGENT_TEAMS`: 6 agentes por andar, em mesas do próprio andar:

  | Cargo | 1º andar · Pessoal | 2º andar · Trabalho |
  | --- | --- | --- |
  | Product Owner | Bruno Carvalho (`ws.prd.1`) | Vinícius Ramos (`f2.ws.prd.1`) |
  | Arquiteto(a) | Fernanda Rocha (`ws.eng.1`) | Juliana Teixeira (`f2.ws.eng.1`) |
  | Tech Lead | Igor Batista (`ws.eng.2`) | André Pacheco (`f2.ws.eng.2`) |
  | Dev Full Stack | Natália Freitas (`ws.eng.3`) | Letícia Nunes (`f2.ws.eng.3`) |
  | QA | Caio Martins (`ws.eng.4`) | Mateus Correia (`f2.ws.eng.4`) |
  | Revisor(a) | Renata Dias (`ws.eng.5`) | Patrícia Lemos (`f2.ws.eng.5`) |

- `seedCompany` cria as equipes. Saves antigos ganham as equipes uma vez, por
  `ensureAgentTeams`, com a marca `empresa-virtual/seeded/agent-teams` no navegador. Se o
  diretor desligar alguém depois, essa pessoa não volta.
- **Agente não faz trabalho de mentira.** A simulação nunca distribui tarefa para agente,
  nunca avança o progresso de uma tarefa dele e não inventa backlog fictício por causa dele.
  Tarefa de agente só anda com trabalho real (etapa 3). Isso segue a regra da spec: "nunca
  declarar concluído só por resposta textual".
- `Project.repository` (`dono/nome` do GitHub) e o comando `SetProjectRepository`, com o
  evento `ProjectRepositoryChanged`. Na UI, o repositório entra na criação do projeto e no
  projeto aberto (inspetor da sala Desenvolvimento), com sugestões dos repositórios do GitHub
  do andar.
- Na UI, o agente aparece com o selo **IA** na lista Equipe e com o cartão "Agente de IA ·
  Claude Code" no inspetor.
- Migração v7→v8: `agent = null` em todos e `repository = null` em todos os projetos.

### Etapa 2 — runner em Docker (feita)

`apps/runner`: servidor HTTP em Node 22, **sem dependências** (Node roda o TypeScript direto).
Guia de uso em [docs/RUNNER.md](../RUNNER.md).

- **API** (JSON, `Authorization: Bearer RUNNER_API_TOKEN`, CORS só para as origens liberadas):
  `GET /health` (público), `POST /runs`, `GET /runs`, `GET /runs/:id`,
  `POST /runs/:id/cancel`, `GET /runs/:id/events` (JSON ou SSE ao vivo).
- **Execução:** fila com limite de concorrência. Estados QUEUED → PREPARING → RUNNING →
  SUCCEEDED / FAILED / CANCELLED / TIMED_OUT. Cada execução clona o repo numa pasta própria,
  trabalha numa branch `agents/...`, roda o motor, conta os commits e faz push só da branch de
  trabalho. A pasta é apagada no fim. Estado e log ficam em disco (`/data`); se o runner
  reiniciar no meio, a execução vira FAILED.
- **Motor `claude -p`:** `--output-format stream-json --verbose`, `--permission-mode dontAsk`
  com `--allowedTools` do pedido, e sempre bloqueia `git push`, `git remote`, `git config` e
  `gh`. Pedidos com Bash livre, `curl`, `ssh`, `sudo` etc. são recusados. Não usa `--bare`
  (ignora o token da assinatura). Para o repo não ligar hooks nem MCP próprios:
  `--setting-sources user --strict-mcp-config --mcp-config '{"mcpServers":{}}'`. O processo do
  agente recebe um ambiente mínimo: o token do Claude sim, o token do GitHub **nunca**.
  Cancelar manda SIGINT, depois SIGTERM e SIGKILL.
- **Git:** o token do andar vai por variável de ambiente (`http.extraHeader`), nunca na URL
  nem em disco; erros saem com o token apagado. Push recusa branch fora de `agents/`. Autor
  do commit = nome do agente.
- **Segredos:** `RUNNER_API_TOKEN` (≥ 32 caracteres), `CLAUDE_CODE_OAUTH_TOKEN`,
  `GITHUB_TOKEN_FLOOR_1` e `GITHUB_TOKEN_FLOOR_2`, só no `.env` do servidor.
- **Docker:** `node:22-slim` + git + Claude Code (npm), usuário sem root, volume `/data`,
  healthcheck, auto-update do Claude desligado. O compose publica só em `127.0.0.1`; HTTPS
  fica para o proxy da etapa 5. `gh` ficou fora: o PR será aberto pela API REST (etapa 3).
- `RUNNER_ENGINE=fake` troca o Claude por um motor falso que faz um commit, para testar sem
  gastar a assinatura.

### Etapa 3 — fluxo da equipe até o PR (feita)

- O runner guarda cada fluxo (`<dados>/flows/*.json`) e roda um cargo por vez, cada um como uma
  execução comum (`claude -p`) na mesma branch `agents/flow_<id>`.
- Decisões do diretor (2026-12-16): documentos ficam no runner e vão na descrição do PR; pausa só
  depois da arquitetura (aprovar ou pedir ajuste com comentário); QA/Revisor devolvem ao Dev até 2
  vezes e, na 3ª reprovação, o fluxo para; app mínimo nesta etapa.
- Ferramentas por cargo: só o Dev edita e faz `git add`/`git commit`; Dev e QA podem rodar os
  comandos de instalar/testar do pedido (lista de programas permitidos, sem metacaracteres de shell);
  os outros só leem. Push só na etapa do Dev, feito pelo runner.
- QA e Revisor terminam com `VEREDITO: APROVADO` ou `VEREDITO: MUDANÇAS`; sem veredito conta como
  mudanças.
- O PR é aberto pela API REST com o token do andar (`Pull requests: write`); se já existe PR aberto
  da branch, reaproveita. Sem commit do Dev, o fluxo falha em vez de abrir PR vazio.
- Runner reiniciado no meio: fluxo em andamento vira "Parou"; o que espera aprovação continua.
- **Tentar novamente** (pedido do diretor após o 1º teste real, push 403): `POST /flows/:id/retry`
  retoma da etapa que parou e mantém os documentos. Trabalho reprovado 3 vezes ganha nova rodada
  com o Dev; cancelado na aprovação volta a esperar o diretor. Botão no fluxo que parou.

### Etapa 4 (parte 1) — avatar trabalhando (feita, schema 9)

- Runner: `GET /activity` lista quem está trabalhando (nome, andar, etapa · título, última
  ferramenta). Nunca expõe prompt, documento nem token.
- App: a cada 5 s pergunta ao runner e manda `SetAgentActivity` para a simulação. Agente ocupado
  vai para a mesa (mesmo fora do horário), fica "Trabalhando" e digita; balão acima da cabeça com
  a etapa e a última ferramenta; inspetor mostra "Trabalhando agora". Sem trabalho, volta à rotina.
  Runner fora do ar 3 vezes seguidas = ninguém trabalhando.
- `AgentLink.activity` (schema 8 → 9, migração põe `null`). Evento `AgentActivityChanged` só quando
  começa ou termina (troca de etapa não gera evento).
- Correção junto: no tempo real (ADR-0010) as pessoas andavam 1,5 m por minuto de verdade e as
  pernas ficavam paradas. Agora o passo anda o equivalente a 1,5 m/s (`walkBudgetPerStep`) e a
  cena percorre o caminho no relógio da tela, sem atravessar paredes.

### Etapas seguintes (planejadas, não implementadas)

3. **Fluxo da spec (feito, ver acima):**
   1. o PO refina os critérios;
   2. o Arquiteto propõe e **o diretor aprova**;
   3. o Tech Lead quebra em passos;
   4. o Dev implementa;
   5. o QA roda os testes;
   6. o Revisor revisa;
   7. o PR é aberto e **o merge é do diretor**.

   Cada cargo é uma chamada de `claude -p`, com prompt e ferramentas próprios. Um andar nunca
   usa repositório nem credencial do outro.
4. **App:** o avatar mostra o trabalho real e cada execução tem um painel com log, tempo,
   cancelar e aprovar. O estado mora no servidor, então funciona com o PC desligado.
5. **Deploy na Hostinger** com `docker compose`, mais um passo a passo para o diretor.

## Consequências

- 14 pessoas na empresa real logo de início (2 humanas simuladas e 12 agentes). As equipes
  ocupam 5 das 8 mesas de engenharia e 1 de produto em cada andar. A Luana ainda tem mesas
  livres para contratar.
- Os agentes só produzem quando o diretor entrega uma tarefa à equipe (etapa 3); o avatar ainda
  não mostra isso (etapa 4).
- A assinatura não dá cota por tarefa, só o limite do plano. O runner vai registrar o tempo
  e o volume de cada execução.
- 2º andar: o diretor precisa confirmar que a empresa onde trabalha permite IA no código.
