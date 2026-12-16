# ADR-0014 — Agentes reais com Claude Code, uma equipe por andar

- Status: aceita (2026-12-16) — etapa 1 implementada; etapas 2–5 planejadas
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

### Etapas seguintes (planejadas, não implementadas)

2. **Runner (`apps/runner`) em Docker**, pronto para a VPS:
   - imagem com Node, git, gh e Claude Code, e um disco permanente para os clones e o
     histórico;
   - login só do diretor, com HTTPS;
   - segredos ficam no servidor, nunca no navegador: o token do Claude e um token do GitHub
     por andar, com escrita em *Contents* e *Pull requests* só nos repos daquele andar;
   - cada tarefa usa uma pasta isolada e uma branch própria;
   - nunca faz push na branch principal nem merge;
   - tem tempo limite e cancelamento, e registra tempo e volume de cada execução.
3. **Fluxo da spec:**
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
- Até a etapa 3, os agentes ficam na mesa "aguardando tarefa": não produzem nada.
- A assinatura não dá cota por tarefa, só o limite do plano. O runner vai registrar o tempo
  e o volume de cada execução.
- 2º andar: o diretor precisa confirmar que a empresa onde trabalha permite IA no código.
