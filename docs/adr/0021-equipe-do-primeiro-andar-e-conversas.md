# ADR-0021 — Equipe do 1º andar, Marcos/Luana/Gerente por voz e previsão até o salário

- Status: aceita (2026-12-21). Implementada.
- Decisores: diretor (Gabriel Linck) + Claude Code
- Estende: ADR-0014 (equipes e fluxo), ADR-0018 (finanças pessoais), ADR-0020 (conversa por voz)

## Contexto

O diretor gostou da chamada com a Danielly e pediu:

1. **Marcos.** Os gastos dos agentes saem do inspetor dele; lá fica só um botão para a janela do
   Financeiro. Por voz, o Marcos lança e apaga gastos e receitas e calcula quanto dá para gastar
   até o próximo salário, para o mês fechar sem surpresa.
2. **Luana.** Por voz, o diretor pede uma equipe para um projeto e ela resolve.
3. **Equipe nova do 1º andar:**
   - Gerente de Projetos: o único com quem ele conversa sobre projetos;
   - Tech Lead (parte técnica), Product Owner (regras de negócio) e um Dev;
   - um Designer de UI/UX e um Revisor de UI/UX.
4. O diretor escolheu que o que Marcos e Luana fazem **vale na hora**, sem cartão "Confirmar".
   A Danielly continua com confirmação.

Respostas dele:

- a equipe é fixa e atende todos os projetos do 1º andar: a Luana abre o projeto e põe a equipe
  nele;
- o 2º andar não muda por enquanto.

## Decisão

### Marcos (contador)

- **Inspetor:** o cartão mostra só a conexão do runner e **Abrir Financeiro**. Os gastos dos
  agentes (com os períodos de 7, 30 e 90 dias) ficam na aba **Agentes** da janela.
- **Previsão até o salário** (`runner/src/finance/forecast.ts`):
  - o cálculo é aritmética pura, feita no runner; o modelo não faz contas;
  - o **ciclo** vai do último salário ao próximo. O salário é o recorrente de receita ativo com
    categoria "Salário" (o maior, se houver vários). Sem salário cadastrado, o ciclo é o mês;
  - **disponível** = entradas do ciclo + receitas recorrentes ainda por vir − gastos do ciclo −
    recorrentes ainda por pagar antes do salário;
  - o disponível é dividido pelos dias que faltam (hoje incluído), por dia e por semana;
  - o ritmo dos gastos avulsos (média por dia) define a situação: **ok**, **apertado** (nesse
    ritmo não chega) ou **estourado** (já saiu mais do que entrou);
  - sem saldo informado, só conta o que foi lançado no ciclo (ver ampliação abaixo).
- A previsão aparece na **Visão geral** do Financeiro (cartão "Até o salário", só no mês atual)
  e vai para o Marcos em cada turno.
- **Chamada:**
  - o perfil `accountant` usa Haiku (Sonnet desde 2026-12-27), sem ferramentas, voz "Wellerson" (pt-BR, da biblioteca
    ElevenLabs do diretor);
  - o livro (previsão, mês, orçamentos, recorrentes, lançamentos com id) vem do **runner**. O
    navegador só manda data e hora (`context: 'clock'`) e o dia local (`today`);
  - as ações vêm no bloco `{"acoes": [...]}`: `gasto`, `receita`, `remover` (por id) e
    `recorrente`. O runner valida cada uma com as mesmas regras dos formulários e aplica na hora;
    as inválidas voltam como `rejected`;
  - a transcrição mostra cada ação com **Desfazer**: apaga o lançamento, devolve o apagado ou
    remove o recorrente.

**Ampliação (2026-12-27, pedido do diretor: "ele organiza o que eu falar"):**

- lançamento com data futura é **planejado**: já sai do disponível, mas não conta como gasto. O
  Marcos também recebe o que está planejado para depois do salário;
- novas ações por voz: `corrigir` (lançamento) e `mudar_recorrente` (valor, dia ou `ativo: false`),
  com **Desfazer**. `recorrente` aceita `inicio` (AAAA-MM);
- até 20 ações por fala (antes 5, com descarte silencioso); o que passar volta como `rejected`;
- lançamento de recorrente apagado ou movido de mês não é recriado (`skippedMonths`, opcional: o
  livro atual vale sem migração). Desfazer um recorrente apaga também o que ele já lançou;
- **previsto** (`expected`, opcional): o que pode ou deve entrar (ou ser gasto) é anotado na hora, com
  ou sem data, fora do saldo e do mês. A previsão mostra a margem: disponível sem e com o previsto.
  Quando o diretor diz que aconteceu, vira lançamento (com o valor real); se não vai acontecer, sai.
  Receita com data futura dita por voz sempre vira previsto. O Marcos não recusa nem manda esperar;
- **gastos de costume** (`usuals`): "por mês gasto X com fralda". Sem dia e sem lançamento: a previsão
  reserva a parte dos dias que faltam, menos o que já foi gasto neles (`usualId` no lançamento);
- **memória** (`notes`, até 60): fatos que valem entre conversas (viagem, quantas pessoas);
- **projeção** (`runner/src/finance/outlook.ts`): resto deste mês e os 3 seguintes, calculada no runner;
- o Marcos estima viagens (e diz que é estimativa), traz no máximo um insight por resposta e usa
  **Sonnet** no lugar do Haiku: melhor julgamento, resposta um pouco mais lenta;
- o livro segue sem parcelas;
- **saldo na conta** (`balances`, opcional): o diretor informa por voz (`saldo`) ou na Visão geral. O
  saldo de hoje = último informado ± lançamentos posteriores; os anteriores, e os do mesmo dia já
  lançados, estão dentro dele. Com saldo, o disponível parte dele. Não há ligação com o banco.

### Balcões dos perfis (`runner/src/conversation/desk.ts`)

Um perfil pode ter um **balcão** no runner. O balcão tem dois papéis:

- `context(today)`: dados do servidor somados ao turno;
- `apply(acoes)`: ações validadas.

Só perfis com balcão agem. Um bloco `acoes` vindo de outro perfil é ignorado. O navegador nunca
envia ações nem ferramentas.

| Perfil | Balcão | O que o runner acrescenta | O que pode fazer |
|---|---|---|---|
| `receptionist` (Danielly) | — | — | propostas com Confirmar (ADR-0020) |
| `accountant` (Marcos) | `FinanceDesk` | livro e previsão | lançar, apagar, recorrente — na hora, com Desfazer |
| `project_manager` (Eduardo) | `ProjectsDesk` | tarefas e planos do 1º andar (status, etapa atual, PR, erro) | nada (só informa) |
| `recruiter` (Luana) | `RecruiterDesk` | — | pedir projeto (validado no runner, aberto no navegador) |

O Gerente de Projetos e a Luana recebem do navegador a lista de projetos e da equipe de IA do
1º andar (`context: 'team'`). Os projetos vivem na simulação.

A Luana abre o projeto na hora: `CreateProject` no 1º andar, FREELANCE se tiver cliente e INTERNAL
se não tiver, com o repositório se o diretor disser.

- Projeto com o mesmo nome já aberto vira `rejected`.
- O "desfazer" é **Encerrar projeto** (status DONE). A simulação não apaga projetos.

### Equipe e fluxo do 1º andar

- **Equipe:**

  | Pessoa | Cargo | Mesa |
  |---|---|---|
  | Eduardo Santana | Gerente de Projetos (`PROJECT_MANAGER`) | `ws.prd.2` |
  | Bruno Carvalho | PO | `ws.prd.1` |
  | Igor Batista | TL | `ws.eng.2` |
  | Natália Freitas | Dev | `ws.eng.3` |
  | Aline Moraes | Designer UI/UX (`UI_DESIGNER`, depto. Design) | `ws.prd.3` |
  | Gustavo Reis | Revisor de UI/UX (`DESIGN_REVIEWER`) | `ws.prd.4` |

  - Fernanda (Arquiteta), Caio (QA) e Renata (Revisora) saem do 1º andar.
  - Dois cargos novos no core. Cargo é texto no estado, então não há mudança de schema.
- **Saves antigos:** `reshapeAgentTeams` desliga os três aposentados e senta os novos. Roda uma
  vez, por flag no navegador (`agent-teams-v2`).
- **Fluxo por andar** (`runner/src/flow/pipeline.ts`):
  - `classic` (2º andar e fluxos antigos): PO → Arquiteto → aprovação → TL (plano) → Dev → QA →
    Revisor → PR;
  - `product` (1º andar): PO → TL (arquitetura) → aprovação → Designer → Revisor de UI/UX → TL
    (plano) → Dev → TL (revisão de código, roda os testes) → PR.
  - O runner escolhe o fluxo pelo andar ao validar o pedido e guarda em `request.pipeline`. Só
    exige da equipe os cargos desse fluxo.
  - Planos (ADR-0016) passam o fluxo adiante.
- **Design:**
  - o designer não altera arquivos. Ele entrega um documento: telas com wireframe em texto,
    estados, textos, versão para celular e acessibilidade;
  - o revisor de UI/UX dá veredito. MUDANÇAS volta para o designer com as notas, até 2 vezes, e
    a aprovação zera a conta para a parte do código;
  - o design aprovado vai para o plano, para o Dev, para a revisão do TL e para a descrição do PR.
- O **Gerente de Projetos** não entra no fluxo. Ele só conversa e não recebe tarefa simulada.

## Consequências

- O diretor fala com 4 pessoas: Danielly (agenda), Marcos (dinheiro), Luana (equipes) e Eduardo
  (projetos).
- Cada turno é um `claude -p` com Haiku.
- Lançar sem confirmar é mais rápido. Um erro de transcrição pode virar lançamento errado; o
  Desfazer e a janela do Financeiro corrigem.
- O 1º andar perde QA e revisor de código dedicados: o TL revisa e roda os testes. As etapas de
  design somam duas execuções por tarefa (o designer e o revisor só leem).
- O design é texto. Protótipo em Figma ou HTML fica para depois. Os agentes não têm MCP
  (`--strict-mcp-config`), então o Figma exigiria liberar isso de propósito.
- A voz do Gerente de Projetos é uma voz pronta em inglês que fala português (sotaque).
  `ELEVENLABS_VOICE_PROJECT_MANAGER` troca por uma voz brasileira da biblioteca do diretor.
- Skills e conectores do Claude Code pessoal do diretor **não** chegam aos agentes:
  - o container não monta `~/.claude`;
  - o MCP está vazio e é estrito.
  - Fora do Docker, `--setting-sources user` leria o `~/.claude` do diretor. Fechar isso com
    `CLAUDE_CONFIG_DIR` próprio fica como próximo passo.

### Velocidade das conversas (2026-12-27)

Agente sem ferramenta liberada roda com `--tools ""` (nem descreve ferramentas ao modelo) e o Marcos
usa `--effort low`. Medido com o Marcos real e dados fictícios: maioria dos turnos entre 4 e 7 s
(antes, 5 a 15 s); estimativa de viagem, até 18 s.
