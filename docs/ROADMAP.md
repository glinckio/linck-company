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
| 4.1 | Empresa real (só Danielly), tempo real, agendas Google/Teams, modal de eventos, interface recolhível, tema neon | ✅ concluída — `c1a1aba`, ADR-0010 |
| 4.2 | Prédio de 2 andares (1º pessoal, 2º trabalho), isolamento entre andares, cofre de credenciais por andar, GitHub por andar (token fine-grained) | ✅ implementada — ADR-0011 (aguarda checkpoint visual) |
| 4.3 | Temas visuais (Neon padrão, Halloween, Futurista) com decoração 3D própria em cada tema, botão Tema e tecla T | ✅ implementada — ADR-0012 |
| 4.4 | RH autônomo (Luana Lima contrata sozinha), barra de ícones, Meu dia novo, Projetos na sala Desenvolvimento | ✅ implementada — ADR-0013 |
| 5.1 | Agentes reais: equipes por andar (PO, Arquiteto, TL, Dev, QA, Revisor), repositório no projeto | ✅ etapa 1 — ADR-0014 |
| 5.2 | Runner em Docker com `claude -p` (assinatura) — `apps/runner` | ✅ etapa 2 — ADR-0014, [RUNNER.md](RUNNER.md) |
| 5.3 | Área contábil: Marcos Oliveira (IA), sala Financeiro, gasto de tokens dos agentes | ✅ ADR-0015 |
| 5.4 | Fluxo da equipe até o PR (PO → Arquiteto com aprovação → TL → Dev → QA → Revisor → PR) | ✅ etapa 3 — ADR-0014 (Claude real ainda não testado) |
| 5.5 | Avatar do agente trabalhando (mesa, digitando, balão) + caminhada no tempo real | ✅ etapa 4 (parte 1) — ADR-0014, schema 9 |
| 5.6 | Painel de execução ao vivo, retomar fluxo, deploy na VPS Hostinger | ⏳ etapas 4–5 — ADR-0014 |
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
- Modal "Novo evento" e agenda Google (só leitura) — precisa do Client ID em `apps/web/.env.local`. O Teams saiu em 2026-12-16 (schema v7).
- Dock para esconder painéis (P/E/C), modo foco (H); tema escuro neon.

### Ajustes de interface (2026-12-16)
- Barra superior da empresa real: só dia, hora e pausar. Velocidades, avançar tempo e
  recomeçar ficam só na demo (`?demo`). Sem botão "+ Evento" nem tecla N: novos eventos
  serão pedidos à recepcionista. Até ela virar agente, o "+ Evento" fica no painel **Meu dia**.
- Painel do funcionário mais resumido: cabeçalho com status e local, cartões **Trabalho**
  (tarefa com barra de progresso e fila) e **Rotina** (linha do dia 07h–19h com almoço,
  pausas e agora). Detalhes e Gestão ficam recolhidos. Saíram Histórico, "Enviar para",
  "Voltar à mesa" e Aparência.

### Reuniões com clientes — parte A (2026-12-17, ADR-0019)
- Sala de Reuniões (1º andar) → **+ Reunião**: projeto escolhido = projeto existente; nenhum =
  cliente novo. Dia, horário, duração, objetivo, contexto e pauta (botão **Sugerir pauta**).
- A recepcionista marca no Google Agenda (escopo `calendar.events`; reconectar) ou na agenda do
  escritório; cancelar tira do Google.
- **Começar a escutar**: microfone + aba do Meet/Teams; ElevenLabs transcreve ao vivo (falas
  "Você" e "Cliente"); a transcrição fica no runner. Áudio não é gravado.
- Falta testar com a chave real do ElevenLabs e uma chamada de verdade.

### Reuniões com clientes — parte B (2026-12-17, ADR-0019)
- Coluna **Assistente** na janela da reunião: **Briefing** (botão Preparar: Sonnet lê objetivo,
  contexto e, se houver, o repositório), **Falta para o objetivo** e **Dicas ao vivo**.
- Durante a escuta, o runner roda Haiku (fila própria) quando há ≥120 caracteres novos ou 8 s de
  pausa, no máximo a cada 20 s: até 3 perguntas/alertas novos por vez, sem repetir; resolve os
  antigos; "Objetivo da chamada cumprido" quando não falta nada.
- Falta testar com o Claude de verdade (prompt e ritmo podem precisar de ajuste).

### Reuniões com clientes — parte C (2026-12-17, ADR-0019)
- **Encerrar** gera a **Ata** (Sonnet, coluna do assistente): resumo, acordado, pendências,
  próximos passos.
- Projeto existente: **Criar plano com isto** abre o Novo plano preenchido. Cliente novo com escopo:
  **Criar projeto e plano** (repositório privado + projeto + plano preenchido). Sem escopo: como
  fechar o cliente + rascunho de proposta (**Copiar ata**).
- Falta testar a ata com o Claude de verdade.

### Finanças pessoais (2026-12-17, ADR-0018)
- **Abrir Financeiro** (Marcos / sala Financeiro, runner conectado): janela com abas Visão geral,
  Lançamentos, Recorrentes, Orçamento, Agentes e Marcos; navegação por mês.
- Lançado à mão, guardado no runner. Recorrentes viram lançamento no dia. Orçamento por categoria
  avisa quando passa.
- Marcos analisa o mês (resumo, alertas, sugestões) lendo só um JSON numa pasta sem repositório.
- Falta: análise real com o Claude; HTTPS antes da VPS; editar lançamento; importar extrato.

### Repositório novo pelo runner (2026-12-17, ADR-0017)
- "+ Projeto" no 1º andar, com o runner conectado: **Criar repositório novo** (privado, com README).
  O runner cria no GitHub com o token do 1º andar; o agente nunca recebe o token. 2º andar não cria.
- Formulário de projeto enxuto: projeto = repositório (nome vem dele), cliente opcional, sem
  Freela/Interno; "Adicionar projeto" (existente) ou "Criar projeto" (novo). Busca some no formulário.

### Planos de projeto (2026-12-16, ADR-0016)
- **+ Novo plano** na janela do projeto: o diretor escreve o objetivo e o limite em US$; o PO lê o
  repositório e quebra em etapas. O diretor edita/reordena e aprova; cada etapa vira uma tarefa da
  equipe (arquitetura aprovada por ele) e um PR. A próxima começa sozinha depois do merge.
- Pausa e avisa: etapa que parou, PR fechado sem merge, limite atingido. Retomar, pular, cancelar.
- Cartão do projeto mostra o plano ("Etapa 2/5 · PR #3 espera seu merge").
- Sem replanejamento automático entre etapas (o diretor pula ou pede novo plano).

### Janelas mais claras (2026-12-16)
- Sala Desenvolvimento: só projetos **em andamento**, em cartões (nome, cliente, repositório,
  linha da equipe). Busca acha projetos pausados/concluídos e repositórios do GitHub do andar.
- **Tarefas da equipe** em janela própria, grande, 2 colunas: lista de tarefas à esquerda;
  à direita o pedido, aprovação da arquitetura, PR e linha do tempo "Quem fez o quê" com
  documentos. Projeto pode ser pausado, concluído e reaberto (comando `SetProjectStatus`).
- Painel Equipe: nome, selo "IA" e etiqueta do que faz (Trabalhando, Parado, Andando, Em reunião,
  Pausa, Fora). Filtro "Trabalhando". Cores de status saíram.
- Tarefas simuladas de projeto saíram da interface (o motor ainda as tem).
- Sala: cabeçalho com quem está lá agora (clique seleciona a pessoa).

### Agentes reais — etapa 4, avatar (2026-12-16, ADR-0014)
- Runner `GET /activity`; app sincroniza a cada 5 s. Agente ocupado senta na mesa, digita e mostra
  balão (etapa · título + última ferramenta). Schema 9.
- Corrigido: no tempo real ninguém parecia andar (1,5 m por minuto real, pernas congeladas).
- **Tentar novamente** no fluxo que parou: retoma da etapa que falhou, sem refazer as anteriores.
- 1º teste real: PO e Arquiteta rodaram; push do Dev falhou com 403 (token do 1º andar sem escrita
  no `test-repo`) — configuração do diretor, não do código.

### Agentes reais — etapa 3 (2026-12-16, ADR-0014)
- Runner encadeia a equipe do andar: PO (requisitos) → Arquiteto → **pausa para o diretor aprovar
  ou pedir ajuste** → Tech Lead (plano) → Dev (commits na branch `agents/flow_*`) → QA → Revisor → PR
  aberto pela API do GitHub. Documentos ficam no runner e vão na descrição do PR. Merge é do diretor.
- QA/Revisor devolvem ao Dev até 2 vezes; na 3ª reprovação o fluxo para e espera o diretor.
- Rotas `/flows` (criar, listar, aprovar, pedir ajuste, cancelar). Estado no servidor: sobrevive a
  PC desligado; se o runner reinicia no meio, o fluxo vira "Parou".
- App (mínimo): no projeto com repositório (sala Desenvolvimento) → **Nova tarefa para a equipe**,
  lista de etapas, aprovar/pedir ajuste na arquitetura, link do PR. Usa a conexão do runner salva no
  Marcos (cofre do 1º andar) para os dois andares.
- Próximo: primeira execução real em `glinckio/test-repo`; depois etapa 4 (painel ao vivo, avatar).

### Área contábil (2026-12-16, ADR-0015)
- Sala **Financeiro** no 1º andar (parte da Copa) com o contador **Marcos Oliveira**, agente de IA.
- Runner grava tokens e US$ estimado de cada execução; rota `GET /ledger`.
- Cartão **Gastos dos agentes** no inspetor do Marcos: totais, por andar (os dois), por agente,
  por dia e por modelo. US$ = estimativa a preço de API; a assinatura não cobra por token.
- Próximo: primeira execução real do runner; depois etapa 3 do ADR-0014.

### Agentes reais — etapa 1 (2026-12-16, ADR-0014)
- Duas equipes de agentes (uma por andar): PO, Arquiteto, Tech Lead, Dev Full Stack, QA e Revisor.
  Selo **IA** na lista e cartão no inspetor. A simulação não dá nem avança tarefa de agente.
- Projeto ganha repositório GitHub (`dono/nome`). Schema 8.
- Próximo: etapa 3 do ADR-0014 — fluxo da spec (PO → Arquiteto com aprovação → TL → Dev → QA → Revisor → PR) usando o runner; depois painel no app e deploy na VPS da Hostinger.

### RH e navegação (2026-12-16, ADR-0013)
- Recrutadora **Luana Lima** (1º andar, Sala de Entrevistas). O diretor abre a vaga no inspetor
  dela; ela entrevista um candidato por vez e contrata o melhor sozinha (nota ≥ 50, até 2 rodadas).
- Lateral vira barra de ícones (Equipe, Meu dia); Meu dia largo com Agora/Próximo e linha do tempo.
- Projetos no inspetor da sala Desenvolvimento; Contratação no inspetor do RH.
- Barra superior: Conexões com status, Tema com prévias; sem Painel/Eventos/Câmera.

### Fase 4.2 (ADR-0011)
- 1º andar · Pessoal: recepcionista, agenda Google pessoal, freelas e projetos pessoais, GitHub pessoal.
- 2º andar · Trabalho: projetos e GitHub da empresa onde o diretor trabalha. Andares ligados por elevador.
- Tarefas e pessoas não cruzam andares (`FLOOR_MISMATCH`); cada andar tem o seu cofre no navegador.
- Seletor de andar na barra superior e tecla F; modal **Conexões** por andar.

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
- Cofres por andar são isolamento lógico no navegador (não criptografado); conexão real ao GitHub ainda não testada com token do diretor.
- Elevador instantâneo; câmera não troca de andar sozinha ao seguir alguém no elevador.
