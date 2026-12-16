# ADR-0008 — Fases 3–4: empresa simulada (rotina, tarefas, reuniões, diretor, contratação)

- Status: proposto · 2026-12-15 (aguarda checkpoint do MVP com o diretor)

## Pipeline de comportamentos
`defaultBehaviors()` roda, a cada passo, nesta ordem:
`movement → presence → recurringMeetings → meetings → routine → work → assistant`.
Substitui `placeholderActivity`/`placeholderBreaks` (removidos). A ordem importa: reunião
tem prioridade sobre rotina e trabalho (quem tem `meetingId` é ignorado por `routine`/`work`).

## Rotina por borda
Cada funcionário tem uma `Routine` determinística derivada do id (chegada 07:40–08:00,
saída 17:00–18:00, almoço de 60 min entre 11:45–12:45, duas pausas de 15 min). O behavior
calcula a intenção do minuto (`OUT/DESK/LUNCH/BREAK`) e **só age quando ela muda**
(`routineIntent`). Assim, uma ordem do diretor ("vá para a sala X") vale até a próxima
mudança de rotina, sem briga a cada passo. Fim de semana = fora.

## Fora do prédio
`location.roomId === null` significa fora do prédio: o avatar não é desenhado. Entrada e
saída usam o destino `EXIT`/waypoint da recepção e a flag `movement.exits`.

## Reuniões
`Meeting` com estados `SCHEDULED → GATHERING → IN_PROGRESS → DONE/CANCELLED`. A sala é
reservada no agendamento (conflito de sala, de participante, da agenda do diretor,
capacidade e horário no passado validados no comando). A caminhada é lenta (1,5 m/min,
ADR-0007), então GATHERING abre 40 min antes e cada participante sai conforme a estimativa
da própria caminhada (`ceil(dist/vel × 1,15) + 5`). Em reunião com o diretor, a secretária
sai ~45 min antes para chamar o pessoal no setor. Reuniões recorrentes (dailies) são modelos
que geram a instância do dia; participante ocupado é retirado daquela instância.

## Trabalho
Tarefas com ciclo `BACKLOG → TODO → IN_PROGRESS → IN_REVIEW → DONE` (+ `BLOCKED`,
`CANCELLED`), dependências com verificação de ciclo, esforço/progresso. Quem está na mesa
pega a próxima tarefa da sua disciplina (prioridade, prazo); concluir leva a revisão do
gestor ou à aprovação do diretor (`needsDirectorApproval`). Backlog fictício reabastecido
por disciplina (1 tarefa aberta por disciplina de folga).

## Diretor e secretária (simulada)
`AgendaItem` e `DirectorTask` no estado; comandos para criar, concluir e cancelar. A
secretária (`EXECUTIVE_ASSISTANT`) prepara o resumo do dia às 08:05 e emite lembrete 10 min
antes de cada compromisso. Na Fase 5 a mesma interface de comandos será operada por um
agente real.

## Contratação e gestão
Vaga gera 3 candidatos determinísticos. Entrevista é um `Meeting` INTERVIEW; o candidato é
um `Employee` com `employment: 'CANDIDATE'` (visitante: entra pela recepção, é entrevistado
e espera na recepção). Contratar converte em STAFF com mesa, gestor e rotina; rejeitar ou
desligar manda a pessoa para fora e a remove ao sair, liberando mesa e devolvendo tarefas
ao backlog.

## Consequências
- Todo o comportamento continua determinístico e testável sem navegador.
- Testes E2E que movem pessoas à mão precisam limpar o calendário semeado
  (`DeleteRecurringMeeting` + `CancelMeeting`), senão dailies puxam gente no meio do teste.
- O log de eventos ficou bem mais movimentado; filtros por tipo ficam para depois.
