# Plano — Fases 3 e 4 (fim do MVP) e visão das Fases 5–10

> Escrito em 2026-12-15. O diretor pediu: "faça o plano da fase 3 e das próximas e pode ir
> seguindo fazendo sem parar". Fases 3 e 4 são implementadas em sequência; as Fases 5+
> ficam **só planejadas**: a especificação exige que o diretor aprove o MVP (marco após a
> Fase 4) antes de qualquer fase com IA real.

## Fase 3 — Motor empresarial simulado + "Meu dia"

### Objetivo
A empresa funciona sozinha: rotina diária, tarefas fictícias com ciclo de vida, reuniões
agendadas, agenda/tarefas do diretor mantidas pela secretária (simulada), histórico e
persistência local.

### Modelo (packages/core) — estado sobe para schema v3 com migração v2→v3
| Entidade | Campos principais |
|---|---|
| `Employee` (+) | `employment` (STAFF/CANDIDATE), `routine` (chegada, saída, almoço, pausas), `routineIntent`, `currentTaskId`, `meetingId`, `skills`, `departing` |
| `Project` | nome, `client` (freela) ou interno, prazo, orçamento, status |
| `Task` | projeto, responsável, prioridade, estado (BACKLOG…CANCELLED), dependências, prazo, esforço/progresso, critérios de aceite, `needsDirectorApproval`, histórico |
| `Meeting` | tipo (daily, planning, cliente, entrevista…), sala, início, duração, participantes, `withDirector`, estado (SCHEDULED→GATHERING→IN_PROGRESS→DONE/CANCELLED) |
| `RecurringMeeting` | modelo que gera reuniões nos dias úteis (dailies) |
| `AgendaItem` | agenda do diretor: compromisso, reunião, cliente, lembrete; pode apontar para `Meeting` |
| `DirectorTask` | tarefas do dia do diretor (prioridade, prazo, estado) |
| `activity` | histórico de atividades por funcionário (últimos 40 eventos relevantes) |

Layout `office.v2`: +2 estações — mesa da secretária na Diretoria (`ws.board.assistant`) e
`ws.prd.5` em Produto; mesa do diretor marcada como reservada. Cargo novo
`EXECUTIVE_ASSISTANT`.

### Comportamentos (substituem `placeholderActivity`/`placeholderBreaks`)
1. **movement** (já existe).
2. **meetings**: a reunião entra em GATHERING 40 min antes; cada participante sai a tempo
   de chegar (estimativa da caminhada + folga — a caminhada é lenta, 1,5 m/min virtual);
   sala reservada e assentos garantidos. Em reuniões com o diretor a secretária sai ~45 min
   antes para chamar o pessoal no setor. Começa, termina e devolve cada um à rotina.
3. **routine** (por borda, dias úteis): chegada 07:40–08:00 pela entrada, pausas de café,
   almoço (copa ou fora do prédio), saída 17:00–18:00. Ordens do diretor valem até a
   próxima mudança da rotina.
4. **tasks**: quem está na mesa pega a próxima tarefa (prioridade/prazo, dependências →
   BLOCKED), trabalha (WORKING, ou FOCUSED se HIGH/URGENT), conclui → IN_REVIEW; gestor
   revisa em 30 min ou espera o diretor se `needsDirectorApproval`. Backlog fictício
   reabastecido nos dias úteis por modelos por disciplina; distribuição automática a quem
   está ocioso.
5. **secretary**: resumo diário às 08:05, lembretes 10 min antes dos compromissos do diretor.

Validações: conflito de sala, conflito de participante, conflito da agenda do diretor,
capacidade (assentos livres), horário no passado.

### UI (apps/web)
- Painel esquerdo com abas: **Equipe**, **Meu dia** (resumo da secretária, agenda, tarefas
  do diretor, pendências de aprovação), **Projetos** (projetos de freela/internos, tarefas
  por estado, criar/atribuir).
- Inspetor do funcionário: tarefa atual, rotina, próximas reuniões, histórico.
- Inspetor de sala: reuniões do dia na sala.
- Barra superior: "☀ 07:30" (pula para a próxima manhã), "↺" nova simulação (limpa o
  salvamento, com confirmação).
- 3D: quem está fora do prédio some; secretária anda até o setor para chamar.
- Persistência: snapshot no `localStorage` a cada 5 s e ao sair; restaura ao recarregar
  (com migração de schema).

### Aceite
Spec §Fase 3 (rotina, tarefas, estados, reuniões, descanso, eventos, pausa, restaurar após
recarregar) + agenda do diretor visível, editável e persistida. Testes unitários por
comportamento + E2E (reunião agendada, Meu dia, persistência).

## Fase 4 — Gestão e contratação (fim do MVP)

- Vagas (`JobPosition`) por cargo/departamento/senioridade/competências; 3 candidatos
  fictícios determinísticos por vaga (nome, skills, resumo, aderência).
- Entrevista = `Meeting` do tipo INTERVIEW na sala de entrevistas: o candidato (avatar
  visitante) entra pela recepção, entrevistador e candidato vão à sala, a entrevista
  acontece no 3D, sai com nota e parecer; candidato espera na recepção.
- Diretor contrata (mesa livre + gestor) → candidato vira funcionário, caminha até a mesa,
  ganha rotina e recebe tarefas. Rejeitar → candidato sai do prédio.
- Gestão da equipe: trocar departamento, gestor e mesa; desligar (sai do prédio, libera
  mesa, tarefas voltam ao backlog).
- Projetos e tarefas criados pelo diretor (já na Fase 3) + histórico consultável.
- UI: aba **Contratação**; ações de gestão no inspetor.

Aceite: os 9 passos da spec (abrir vaga → … → consultar histórico) cobertos por E2E.

## Marco do MVP
Ao fim da Fase 4: checkpoint visual e funcional com o diretor. **Nada de IA real antes da
aprovação.**

## Fases 5–10 (planejadas, não iniciadas)

| Fase | Entrega | Primeiros passos propostos |
|---|---|---|
| 5 | Arquitetura de agentes + secretária real | ADR comparando Claude Agent SDK × alternativas; processo "agent-runtime" separado do `core` (o `core` só recebe comandos/eventos); estados técnicos (QUEUED/THINKING/USING_TOOL/WAITING_APPROVAL…) mapeados para estados visuais; limites de custo/iterações; secretária real conversando em pt-BR e operando a agenda via os mesmos comandos do `core`. Calendário/e-mail reais só com aprovação e escopo mínimo. |
| 6 | Trabalho real: agentes dev nos freelas + trilha de design | Repositório por projeto, branch por tarefa, sandbox, PR com evidências (testes, screenshots), diretor aprova merge; designers entregam protótipos verificáveis (Figma MCP ou HTML + captura). |
| 7 | Memória corporativa / RAG | Conhecimento por camada (individual, departamento, projeto, empresa) isolado por cliente; pipeline de ingestão com metadados e governança. |
| 8 | Eartrack | Inspecionar as APIs reais antes; reuniões gravadas → atas, decisões e tarefas na agenda. |
| 9 | Gerentes inteligentes | Diretor pergunta "como está o projeto X?" e o gerente responde com base em eventos/tarefas/memória. |
| 10 | Múltiplos projetos | Clientes de freela isolados (dados, conhecimento, custos), visão de portfólio. |
