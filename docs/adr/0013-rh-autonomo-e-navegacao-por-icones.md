# ADR-0013 — RH que contrata sozinho e navegação por ícones

- Status: aceita (2026-12-16)
- Decisores: diretor (Gabriel Linck) + Claude Code

## Contexto

A barra lateral tinha quatro abas: Equipe, Meu dia, Projetos e Contratação. O diretor pediu:

- trocar as abas por ícones, com o nome aparecendo ao passar o mouse;
- deixar só Equipe e Meu dia na lateral;
- deixar o Meu dia maior e mais direto;
- tirar Painel, Eventos e Câmera da barra superior e melhorar Tema e Conexões;
- passar a contratação para um funcionário de RH. Ele entrevista os candidatos numa sala e,
  depois de um tempo, a pessoa escolhida começa a trabalhar.

Respostas dele às perguntas:

- **RH:** a recrutadora **Luana Lima** fica no 1º andar.
- **Decisão de contratar:** o RH decide sozinho.
- **Projetos:** ficam na sala Desenvolvimento.
- **Meu dia:** painel lateral largo.

## Decisão

### Núcleo (schema 6)

- **Mesa nova** `ws.people` na Sala de Entrevistas, com o waypoint `wp.interview.desk`.
- **Seed:** `seedCompany` contrata a Luana (`RECRUITER`, departamento Pessoas).
- **Saves antigos** ganham a Luana uma vez, por `ensureRecruiter`. O navegador grava a marca
  `empresa-virtual/seeded/recruiter`, então se o diretor desligar a Luana depois, ela não volta.
- **Vaga com recrutador:** `JobPosition.recruiterId`. Quem tem recrutador é conduzida pelo
  `recruitingBehavior`, que roda a cada 5 minutos:
  1. Durante o expediente do RH, agenda **uma entrevista por vez** na Sala de Entrevistas, com
     15 minutos de antecedência e 30 de duração. Conflitos (sala ou RH ocupados) só esperam a
     próxima rodada.
  2. Quando todos os candidatos foram entrevistados, espera 30 minutos e contrata o de **maior
     nota**, desde que seja ≥ 50.
  3. A mesa é uma livre no andar do RH, de preferência na sala do departamento da vaga.
  4. Se ninguém passa de 50, chama uma segunda rodada de 3 candidatos. Se a segunda também não
     der, a vaga fecha. Sem mesa livre, ela também fecha.
- **Vaga sem recrutador** continua manual, para a demo e para os testes antigos do núcleo.
- **Migração v5 → v6:** vagas existentes ficam com `recruiterId = null`.

### Interface

- **Coluna da esquerda:** barra de ícones com Equipe e Meu dia (rótulo no hover, classe
  `tip`). Clicar no ícone aberto esconde o painel; a tecla P continua funcionando.
- **Meu dia** (26 rem de largura):
  - saudação e quem cuida da agenda;
  - cartões **Agora** e **Próximo** (com "em X min" e link para entrar);
  - aprovações, só quando existem;
  - agenda com linha "agora", barra de cor por origem (manual, Google, Teams) e eventos
    anteriores recolhidos;
  - tarefas do diretor.
  - Saíram do painel: contagem de atrasos da equipe e a decisão sobre candidatos.
- **Contratação** fica no inspetor de quem tem cargo de Recrutador. O diretor só abre a vaga
  (cargo, departamento, senioridade, competências) e acompanha o processo:
  - situação de cada candidato: na fila, horário da entrevista, nota ou contratado;
  - pode encerrar a vaga.
- **Projetos** ficam no inspetor das salas de Desenvolvimento de cada andar. Ali aparecem os
  projetos e os repositórios do GitHub daquele andar.
- **Barra superior:**
  - Conexões é um ícone de tomada com um ponto de status: cinza se nada está conectado,
    acento se parte está, verde se tudo está, vermelho se há erro;
  - Tema é um ícone de paleta que abre cartões com uma prévia de cada tema;
  - Painel, Eventos e Câmera saíram. As teclas P, E e C continuam funcionando.

## Consequências

- Contratar não exige mais nenhum clique do diretor depois de abrir a vaga. O processo leva
  umas 2–3 horas de expediente (três entrevistas de 30 minutos, mais as esperas).
- O fluxo manual (`ScheduleInterview` e `HireCandidate` pelo diretor) continua no núcleo e
  nos testes, mas a interface não o mostra mais.
- Os projetos ficaram um clique mais longe: é preciso selecionar a sala Desenvolvimento, pela
  cena ou por "Ir para sala".
