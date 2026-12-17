# ADR-0019 — Reuniões com clientes: o sistema escuta, transcreve e (depois) planeja

- Status: aceita (2026-12-17) — partes A (reunião, captura e transcrição ao vivo), B (briefing e
  dicas ao vivo) e C (ata e próximo passo) implementadas
- Decisores: diretor (Gabriel Linck) + Claude Code

## Contexto

O núcleo do projeto, nas palavras do diretor: os agentes trabalham planejando e ele só fala
com o cliente. Ele já tem o **Eartrack** (`E:\Code\eartrack`), que escuta chamadas e gera
insights e planos. Pediu para usar esse projeto como base, com o **ElevenLabs** para a
transcrição e a **conta do Claude Code** (`claude -p`) para tudo, sem SDK.

Do Eartrack aproveitamos as ideias. O código ele não traz porque usa `@anthropic-ai/sdk`,
Next.js e Postgres:

- captura do microfone mais a aba do Meet/Teams;
- ElevenLabs Scribe v3 em tempo real;
- insights curtos (perguntas e alertas) com o objetivo como guia;
- extração do que foi acordado e plano em etapas.

Escolhas do diretor:

- reuniões só no **1º andar**;
- chamadas no **Meet/Teams pelo navegador**;
- **Haiku ao vivo e Sonnet no fim**;
- **nenhum avatar** entra na reunião: o sistema só escuta.

## Decisão

### Marcar a reunião (sala de Reuniões do 1º andar → "+ Reunião")

- **Projeto**: escolher um projeto do 1º andar faz da reunião uma reunião de **projeto
  existente** (`PROJECT`). No fim, ela gera um plano (ADR-0016).
- **Nenhum projeto** faz dela uma reunião com um **cliente novo** (`LEAD`). Não há um tipo
  "apresentação" ou "levantamento": o **objetivo** diz o rumo, e a conversa pode virar outra
  coisa (ajuste do diretor).
- **Dia, horário e duração** são obrigatórios.
- **Objetivo** é obrigatório e guia os agentes. **Contexto** é opcional.
- **Pauta**: o diretor escreve, ou clica em **Sugerir pauta**. O runner roda um `claude -p`
  rápido (Haiku, só `Read`, numa pasta com o objetivo e o contexto) e devolve de 3 a 8 tópicos
  que o diretor edita (`POST /meetings/agenda`).
- A **recepcionista** põe a reunião na agenda:
  - Google conectado: cria o evento no **Google Agenda** do diretor. O escopo passou de
    `calendar.readonly` para `calendar.events`, e quem conectou antes precisa reconectar.
  - Sem Google, ou se o Google falhar: põe na agenda do escritório (simulação, tipo `CLIENT`).
  - Onde ficou é gravado na reunião (`POST /meetings/:id/calendar`).
  - Cancelar a reunião também tira o evento do Google.
- Os ajudantes de reunião rodam numa **fila própria** do runner (até 2 ao mesmo tempo), que
  não espera tarefa da equipe.
- A reunião fica no runner (`data/meetings/`) com o estado `SCHEDULED → LIVE → ENDED` (ou
  `CANCELLED`).

### Áudio e transcrição

- O navegador (Chrome/Edge) captura o **microfone** ("Você") e o **áudio da aba** da chamada
  ("Cliente", via `getDisplayMedia`), cada um como PCM 16 kHz mono num AudioWorklet
  (`public/worklets/pcm-capture.js`).
- Cada faixa abre um WebSocket **direto com o ElevenLabs** (`scribe_v3_live`, `pt`, commit por
  VAD; diarização só na faixa do cliente). O runner gera um **token de uso único**
  (`POST /stt/token`), e a chave `ELEVENLABS_API_KEY` nunca sai dele. O áudio não passa pelo
  runner nem pela VPS e **não é gravado**.
- As falas fechadas vão para o runner em lotes a cada 1,5 s (`POST /meetings/:id/segments`).
  As falas parciais aparecem só na tela.

### Assistente: briefing e dicas ao vivo (parte B)

- **Briefing** (`POST /meetings/:id/briefing`, antes ou durante a chamada): `claude -p` Sonnet
  escreve em segundo plano um briefing curto em markdown (em uma frase, o que já sabemos,
  perguntas, cuidados, como fechar). Em reunião de projeto com repositório, ele clona e lê o
  repositório (só `Read`, `Glob` e `Grep`, sem push); sem repositório, não usa ferramenta nenhuma.
  Ele roda um de cada vez por reunião e fica gravado na reunião.
- **Dicas ao vivo**: um laço no runner (`meeting/live.ts`) olha as reuniões `LIVE` a cada 2 s.
  - Roda `claude -p --model haiku`, sem ferramentas, quando há fala nova com ≥120 caracteres ou
    com 8 s de pausa, no máximo a cada 20 s por reunião (60 s depois de uma falha).
  - O prompt leva o objetivo, o contexto, a pauta, as últimas 60 falas (as novas marcadas com `*`),
    os insights abertos (com id) e os resolvidos (para não repetir).
  - A resposta é um JSON com `pendente`, `resolvidos` e `insights` (`pergunta`/`alerta`, título
    ≤80, texto, falas de origem).
  - O runner aceita no máximo 3 insights novos por rodada e 60 por reunião, ignora títulos
    repetidos e grava o que falta para o objetivo. Lista vazia = "Objetivo da chamada cumprido".
- Tudo roda na fila rápida (até 2 ao mesmo tempo) e conta no livro de gastos como "Assistente de
  reuniões". A janela consulta a reunião a cada 3 s enquanto ela está ao vivo ou o briefing está
  sendo escrito.
- Ao reiniciar, o runner libera o assistente que estava ocupado e marca o briefing interrompido
  como falho.

### Fim da reunião: ata e próximo passo (parte C)

- Ao **encerrar** uma reunião com conversa, o runner começa a ata sozinho
  (`meeting/minutes.ts`). O diretor pode pedir de novo com `POST /meetings/:id/minutes`.
- O `claude -p` usa Sonnet, numa pasta sem repositório, só com `Read`. A conversa vai em
  `transcricao.txt` (pode ser longa) e os dados, as dicas e o que faltava vão em `reuniao.json`.
- Seções da ata: resumo, o que foi acordado, pendências e próximos passos. Ela termina com um
  JSON `{"resultado": "PLANO", "objetivoDoPlano": …}` ou `{"resultado": "PROPOSTA"}`.
- **Projeto existente** → `PLAN`: o botão **Criar plano com isto** abre o "Novo plano" do projeto
  (ADR-0016) com o objetivo preenchido. O diretor edita, põe o limite e inicia; o PO quebra em
  etapas e o diretor aprova, como em qualquer plano. Nada começa sozinho.
- **Cliente novo com escopo acordado** → `PLAN`: **Criar projeto e plano** cria o repositório
  privado (ADR-0017, nome sugerido a partir do cliente), cria o projeto `FREELANCE` no 1º andar e
  abre o plano preenchido.
- **Cliente novo sem escopo** → `PROPOSAL`: a ata traz **como fechar este cliente** e um
  **rascunho de proposta** (sem preço: o diretor define), com o botão **Copiar ata**.
- Uma reunião de projeto nunca vira proposta. Se o plano vier sem objetivo, a ata aparece sem
  botão de próximo passo.

## Consequências

- O diretor precisa de uma chave do ElevenLabs no `.env` do runner. A transcrição gasta do
  plano dele no ElevenLabs.
- O texto da conversa com o cliente fica no runner. Antes da VPS, **HTTPS** (como na
  ADR-0018). O diretor deve **avisar o cliente** de que a conversa é transcrita (LGPD).
- O app só cria eventos que ele mesmo marcou: não edita nem apaga outros eventos do diretor.
  Não convida o cliente (sem envio de e-mail); o diretor manda o link da chamada.
- Teams ou Zoom em app de desktop não funcionam (só aba do navegador). Um app de desktop fica
  para depois.
- Testes: runner com validação, gerente e rotas, mais o token com um ElevenLabs falso; web com
  a URL, as mensagens e o PCM do Scribe; E2E com runner falso e uma captura de teste.
  Parte B: runner com leitura da resposta, regras de repetição/limite, ritmo (relógio falso) e
  briefing pela rota; E2E com dicas e briefing vindos do runner falso. Prompt e ritmo com o Claude
  de verdade **ainda não foram testados**.
  Parte C: leitura da ata e da decisão, arquivos da transcrição, início automático ao encerrar e
  refazer pela rota; E2E do cliente novo com escopo acordado (ata → repositório → projeto → plano
  preenchido). A ata real com o Claude **ainda não foi testada**.
  A transcrição real com o ElevenLabs **ainda não foi testada** (falta a chave). A gravação do
  evento no Google também não: o E2E cobre só a agenda do escritório.
