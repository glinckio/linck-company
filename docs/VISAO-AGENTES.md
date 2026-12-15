# Adendo do diretor — Secretária, agentes de desenvolvimento e de design

> Registrado em 2026-12-15, após a Fase 2. Complementa a [especificação original](ESPECIFICACAO.md);
> em caso de conflito, este adendo prevalece. **Nada aqui usa IA real antes da Fase 5.**
> O Claude Agent SDK (Anthropic) é o candidato preferido do diretor para os agentes reais,
> mas a escolha final continua sujeita à avaliação da Fase 5.

## Quem é quem

- **Diretor = o usuário.** Não é um avatar de funcionário; é quem dá ordens, aprova e
  acompanha. Os funcionários trabalham para ele.
- **Funcionários = representação visual de agentes.** Na simulação (Fases 0–4) são
  comportamentos determinísticos. A partir da Fase 5 cada cargo pode ser ligado a um agente
  real, e o avatar 3D passa a mostrar o que o agente está fazendo.

## 1. Secretária executiva (assistente do diretor)

Papel novo, ligado à Diretoria. É a "porta de entrada" do diretor na empresa.

Responsabilidades:
- **Agenda do dia do diretor**: reuniões (internas e com clientes de freela), horários,
  compromissos, eventos, lembretes.
- **Tarefas do dia do diretor**: lista priorizada, prazos, o que está atrasado.
- **Resumo diário**: o que aconteceu, o que vem a seguir, o que espera aprovação do diretor.
- **Encaminhamento**: transforma pedidos do diretor em tarefas para o departamento certo
  (dev, design, produto) e marca reuniões com os funcionários envolvidos.
- Avisar conflitos de horário e de sala.

Como entra no roadmap:
- **Fase 3 (simulada)**: cargo `EXECUTIVE_ASSISTANT` no departamento Diretoria, com mesa
  perto da sala da diretoria. Modelo de dados no `core` para *agenda do diretor*
  (compromissos com início/fim, local, participantes, tipo) e *tarefas do diretor*
  (título, prioridade, prazo, estado). Painel "Minha agenda / Meu dia" na UI. A secretária
  aparece no 3D indo chamar pessoas para reuniões marcadas.
- **Fase 4**: secretária agenda entrevistas e reuniões de contratação.
- **Fase 5+ (real)**: agente que conversa com o diretor em linguagem natural, mantém a
  agenda e as tarefas. Integração com calendário/e-mail reais **só com aprovação explícita
  e escopo mínimo** (avaliar Google Calendar etc. na hora; não inventar APIs). Ações que
  falam em nome do diretor (enviar convite, e-mail) exigem confirmação humana.
- **Fase 8 (Eartrack)**: reuniões gravadas viram atas, decisões e tarefas na agenda.

## 2. Agentes de desenvolvimento — projetos de freela

Os projetos reais da empresa são **os projetos de freela do diretor** (clientes externos).

- Cada projeto de freela = um `Project` com cliente, repositório, prazo, orçamento,
  equipe alocada e conhecimento isolado (nada vaza entre clientes).
- Fluxo: diretor (ou secretária, a pedido dele) cria o projeto → produto refina requisitos →
  arquiteto propõe → **diretor aprova** → tech lead quebra em tarefas → devs implementam em
  branch por tarefa → QA testa → revisão → PR → **diretor aprova o merge**.
- Detalhes de execução, segurança e evidências: Fases 5, 6 e 10 da especificação.
- Na simulação (Fase 3/4) já modelar `Project` com campo `client` e tarefas fictícias por
  projeto, para que a UI e os eventos já tenham o formato certo.

## 3. Agentes de design

Usados quando o diretor precisa de tela, protótipo, identidade visual ou qualquer coisa de
design — para um freela ou para a própria empresa.

- Cargos já existentes: `PRODUCT_DESIGNER`, `UX_DESIGNER`, `UI_DESIGNER`.
- Entregas esperadas: wireframes, telas, protótipos navegáveis, componentes, design system,
  revisões de UX de telas existentes.
- Ferramentas candidatas (avaliar na fase, não antes): Figma via MCP, geração de protótipos
  em código (HTML/React) com captura de tela como evidência.
- Mesmo princípio dos devs: entrega só conta com artefato verificável (arquivo, link,
  screenshot) e aprovação do diretor.
- Encaixe: junto com a Fase 6 (trabalho real), como trilha "design" paralela à trilha
  "código"; o designer pode entregar para os devs implementarem.

## Princípios que valem para todos os agentes

- Avatar ≠ agente: o avatar só mostra o estado da execução.
- Humano no circuito: o diretor aprova o que é sensível (merge, envio externo, gastos).
- Custo e tokens registrados por agente e por projeto.
- Permissões mínimas por cargo; segredos nunca em logs.
- Nunca declarar tarefa concluída só por resposta textual.
