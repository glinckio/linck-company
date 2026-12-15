# Roadmap e status

> Atualizado em 2026-12-15. Fonte das fases: [ESPECIFICACAO.md](ESPECIFICACAO.md) +
> [VISAO-AGENTES.md](VISAO-AGENTES.md) (adendo do diretor).

| Fase | Tema | Status |
|---|---|---|
| 0 | Fundação (motor, eventos, app 3D mínimo) | ✅ concluída — commit `dee2891` |
| 1 | Ambiente 3D (salas, móveis, câmera, seleção) | ✅ concluída, visual aprovado — `4b318d7` |
| 2 | Avatares e movimentação | ✅ concluída — `055eadd`. Diretor pediu commit/merge e disse que "está ficando bom"; melhorias visuais futuras ficam abertas. |
| 3 | Motor empresarial simulado + **agenda/tarefas do diretor e secretária (simulada)** | ⏭ próxima |
| 4 | Gestão e contratação | pendente — fim do MVP |
| 5 | Arquitetura de agentes (Claude Agent SDK candidato) + secretária real | futura — **não iniciar sem pedido do diretor** |
| 6 | Trabalho real: **agentes dev nos freelas** + **trilha de design** | futura |
| 7 | Memória corporativa / RAG | futura |
| 8 | Integração Eartrack | futura |
| 9 | Gerentes inteligentes (conversa com o diretor) | futura |
| 10 | Múltiplos projetos (clientes de freela isolados) | futura |

## Fase 3 — escopo proposto (validar com o diretor antes de implementar)

Da especificação:
- Rotina diária: chegada, trabalho, almoço/pausas, saída (relógio virtual já existe).
- Agendas por funcionário; reuniões agendadas (sala reservada, conflito de horário e
  capacidade validados); tarefas fictícias com ciclo de vida.
- Máquinas de estado; histórico de atividades.
- Persistência inicial (local, com versão de schema e migração — estado já é JSON, schema v2).
- Substituir `placeholderActivity` e `placeholderBreaks`.

Do adendo (novo):
- Cargo `EXECUTIVE_ASSISTANT` (Diretoria), mesa perto da sala da diretoria, no seed.
- `core`: agenda do diretor (compromissos) e tarefas do diretor, com comandos e eventos.
- `Project` com `client` (freela) para tarefas fictícias já terem o formato final.
- UI: painel "Meu dia" (agenda + tarefas do diretor + pendências de aprovação).
- 3D: secretária vai chamar participantes quando a reunião do diretor está para começar.

Critérios de aceite da spec (Fase 3) + agenda do diretor visível, editável e persistida.

## Pendências e limitações herdadas da Fase 2

- Digitação é pose procedural; algum clipping braço/mesa.
- Roupa pintada por shader (corpo base CC0 vem só de roupa íntima).
- Pessoas não desviam umas das outras no corredor.
- Warning `THREE.Clock deprecated` vem do R3F; inofensivo.
