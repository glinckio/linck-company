# ADR-0009 — Persistência local e schema v3 com migração

- Status: proposto · 2026-12-15

## Decisão
- `SIM_STATE_SCHEMA_VERSION = 3`. Estado ganhou projetos, tarefas, reuniões (e modelos
  recorrentes), agenda e tarefas do diretor, vagas, candidatos e histórico de atividades
  (`ACTIVITY_HISTORY_LIMIT = 40` por funcionário).
- `SimulationEngine.fromSnapshot` passa por `migrateState`: v2 → v3 adiciona os campos novos,
  gera rotinas e troca o layout `office.v1 → office.v2`. Versão desconhecida/futura é
  rejeitada (o app começa uma empresa nova e avisa no console).
- Layout `office.v2`: mesa do diretor marcada `reserved` (ninguém senta), mesa da secretária
  `ws.board.assistant` e `ws.prd.5` → 16 estações.
- No `apps/web`, `bridge/persistence.ts` salva o snapshot JSON no `localStorage`
  (`empresa-virtual/save`) a cada 5 s se mudou, e em `pagehide`/`visibilitychange`.
  Ao abrir, restaura. "↺" (com confirmação) apaga o save e recarrega.

## Por quê
Estado já era JSON (ADR-0002); snapshot completo é simples e suficiente para um jogador
local. Sem backend nem dependência nova.

## Limitações
- Um único save por navegador; sem slots nem exportação de arquivo.
- `localStorage` tem limite de alguns MB; o estado atual fica bem abaixo, mas o histórico de
  tarefas concluídas cresce com o tempo (há poda de tarefas antigas no behavior de trabalho).
