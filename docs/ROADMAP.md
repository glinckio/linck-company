# Roadmap e status

> Atualizado em 2026-12-15. Fonte das fases: [ESPECIFICACAO.md](ESPECIFICACAO.md) +
> [VISAO-AGENTES.md](VISAO-AGENTES.md) (adendo do diretor).

| Fase | Tema | Status |
|---|---|---|
| 0 | Fundação (motor, eventos, app 3D mínimo) | ✅ concluída — commit `dee2891` |
| 1 | Ambiente 3D (salas, móveis, câmera, seleção) | ✅ concluída, visual aprovado — `4b318d7` |
| 2 | Avatares e movimentação | ✅ concluída — `055eadd`. Diretor pediu commit/merge e disse que "está ficando bom"; melhorias visuais futuras ficam abertas. |
| 3 | Motor empresarial simulado + **agenda/tarefas do diretor e secretária (simulada)** | ✅ concluída — ver [PLANO-FASE-3-4.md](PLANO-FASE-3-4.md), ADR-0008/0009 |
| 4 | Gestão e contratação | ✅ concluída — **aguarda checkpoint do MVP com o diretor** |
| 4.1 | Empresa real (só Danielly), tempo real, agendas Google/Teams, modal de eventos, interface recolhível, tema neon | ✅ implementada — ADR-0010 (aguarda checkpoint visual) |
| 5 | Arquitetura de agentes (Claude Agent SDK candidato) + secretária real | futura — **não iniciar sem pedido do diretor** |
| 6 | Trilha de design (protótipos) | futura |
| 7 | Memória corporativa / RAG | futura |
| 8 | Integração Eartrack | futura |
| 9 | Gerentes inteligentes (conversa com o diretor) | futura |
| 10 | Múltiplos projetos (clientes de freela isolados) | futura |

## Fases 3 e 4 — entregue

Plano e escopo detalhado: [PLANO-FASE-3-4.md](PLANO-FASE-3-4.md). Decisões: ADR-0008
(empresa simulada) e ADR-0009 (persistência, schema v3).

- Rotina diária por funcionário (chegada, pausas, almoço, saída; fora do prédio some).
- Projetos de freela/internos, tarefas com ciclo de vida, distribuição e revisão.
- Reuniões agendadas e dailies recorrentes com sala reservada e validação de conflitos.
- Secretária (simulada) na Diretoria: resumo do dia, lembretes, chama o pessoal.
- Aba **Meu dia** (agenda, tarefas do diretor, aprovações), **Projetos**, **Contratação**.
- Contratação completa (vaga → candidatos → entrevista no 3D → contratar/recusar) e gestão
  (departamento, gestor, mesa, desligar).
- Persistência local com migração v2→v3.

### Depois do MVP (Fase 4.1, ADR-0010)
- Empresa real: só a recepcionista Danielly Laise; diretor Gabriel Linck no topo.
- Tempo real por padrão; a empresa de demonstração fica em `?demo` (dev/testes).
- Modal "Novo evento" e agendas Google / Microsoft Teams (só leitura) — precisam de Client IDs em `apps/web/.env.local`.
- Dock para esconder painéis (P/E/C), modo foco (H), novo evento (N); tema escuro neon.

**Agentes de desenvolvimento nos freelas:** fora do roadmap por fase — ficam para o fim,
**só quando o diretor mandar**.

### Próximo passo
Checkpoint do MVP com o diretor (visual + funcional). Só depois: Fase 5 (agentes reais),
**apenas com pedido explícito**.

## Pendências e limitações

- Digitação é pose procedural; algum clipping braço/mesa.
- Roupa pintada por shader (corpo base CC0 vem só de roupa íntima).
- Pessoas não desviam umas das outras no corredor.
- Warning `THREE.Clock deprecated` vem do R3F; inofensivo.
- Caminhada lenta faz reuniões reunirem 40 min antes; log de eventos movimentado (sem filtro).
- Câmera segue quem saiu do prédio (avatar some).
