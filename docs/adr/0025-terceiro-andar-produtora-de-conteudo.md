# ADR-0025 — Terceiro andar: produtora de conteúdo

- Status: **aceita** (2026-12-22). Etapa 1 feita e aprovada pelo diretor. Etapa 2 feita e aprovada pelo diretor (2026-12-22).
  Etapa 3 aprovada em 2026-12-23 (versão 4 do 1º vídeo). Etapa 4: canal real conectado em 2026-12-23; 1º vídeo da equipe publicado no mesmo dia.
  Etapa 5 programada em 2026-12-23, em checkpoint; agenda desligada. 3º andar publicado na VPS em 2026-12-23.
- Decisores: diretor (Gabriel Linck) + Claude Code
- Base: `terceiro_andar_producao_de_conteudo.md` (documento do diretor)
- Estende: ADR-0011 (andares), 0014 (agentes), 0020 (voz), 0024 (VPS)

## Diagnóstico

### Como os vídeos são feitos hoje

- Os vídeos não estão neste repositório. Foram feitos em 17–19/11/2026, numa sessão avulsa do
  Claude Code, em um projeto `reels` com **Remotion 4 + React 19** e FFmpeg.
- O código (cerca de 6.700 linhas) só existe na pasta temporária daquela sessão, que o app apaga
  junto com a sessão. Não há Git nem backup.
- São 21 Shorts (3 ainda sem narração) e 1 vídeo longo de 9min40.
- **Narração manual**: o diretor colava o texto no site do ElevenLabs e devolvia o MP3.
- **Tempo das palavras é estimado**: `scripts/sync.mjs` acha as pausas do áudio e distribui as
  palavras pelo tamanho. Não usa os tempos reais do ElevenLabs.
- Canal: `@nansentido`, com 9 inscritos e 9 vídeos em 2026-12-22.

### Por que parece robotizado

Conferido no código e em quadros extraídos de 4 Shorts e do vídeo longo:

1. **Um template só.** Todo Short tem título fixo no topo, janela de código, bloco central e legenda,
   nas mesmas posições do começo ao fim.
2. **Uma animação só.** Quase tudo entra com o mesmo "pop" (`<Pop`: 207 usos). `<Editor` aparece 102
   vezes e `<Row` 100. Há 1 `<svg>` no projeto inteiro e nenhuma imagem ou gravação de tela.
3. **Câmera parada.** Sem zoom, enquadramento ou transição entre cenas: as cenas trocam em corte seco.
4. **Tela vazia.** No longo, 62 de 580 segundos (11%) têm só título e legenda. Em "baNaNa", 7 de 35
   segundos ficam sem nada no bloco central. (Amostra de 1 quadro por segundo.)
5. **O visual repete a fala** em texto ou cartão, em vez de mostrar a coisa acontecendo.
6. **Código minúsculo** no Short e janela quase sempre meio vazia.
7. **Sem som além da voz**: nenhuma trilha ou efeito.
8. **Sincronia aproximada**, por causa do tempo estimado.

Conclusão: o problema é direção e biblioteca visual, não o motor.

## Decisão proposta

### Motor: manter o Remotion

| Opção | A favor | Contra |
| --- | --- | --- |
| **Manter Remotion, refazer a camada visual** | código e áudios reaproveitados; grátis para pessoa física ou equipe de até 3, inclusive uso comercial e automação | exige Chrome e dependências na VPS |
| Trocar por outro motor | — | refaz tudo e não resolve a causa |
| Vídeo gerado por IA | — | pago por minuto; o documento veda como padrão |

### Onde cada parte roda

- **`apps/studio` (novo)**: Remotion, biblioteca visual, FFmpeg. Imagem Docker própria, para o runner
  continuar sem dependências.
  - Contêiner `linck-studio` em rede privada com o runner, fora da rede `s2t-edge`.
  - Sem segredos e sem acesso à internet. É ali que rodam os exemplos de código e as cenas escritas
    por agente, com limite de tempo.
  - No máximo 2 dos 4 núcleos e 3 GB, um render por vez, para não afetar o S2T. A VPS tem hoje
    6,1 GB de memória disponível e 125 GB de disco livres.
- **`apps/runner/src/content/`**: ciclo, estados, agenda, limites, aprovação, YouTube e narração.
  Reaproveita `JsonStore`, `RunManager`, `/activity`, o livro de gastos e a chave do ElevenLabs.
- **`packages/core`**: `floor.3` (prefixo `f3.`), cargos novos, equipe e migração do estado (v10).
  O 1º e o 2º andar não mudam.
- **`apps/web`**: botão do 3º andar, salas e janela **Estúdio**.

### Andar

Salas: Redação (pesquisa, roteiro, gerente), Estúdio (direção, edição, thumbnail), Revisão e
Publicação (QA, publicador, analista), sala de Exibição (onde o diretor assiste e aprova) e Copa.

Nove avatares, mas poucas chamadas de IA por vídeo:

| Etapa | Avatar | Quem faz |
| --- | --- | --- |
| Coleta de tendências | Pesquisador | código (YouTube Data API) |
| Escolha da pauta | Pesquisador | IA, modelo econômico, só com o resumo da coleta |
| Roteiro e exemplos | Roteirista | IA, modelo mais capaz |
| Storyboard e cenas | Diretor criativo + Motion designer | IA, modelo mais capaz |
| Narração, legenda, render | Motion designer | código |
| Thumbnail | Designer | IA para pesquisa e conceito; código para a imagem |
| QA objetivo | Revisor | código |
| QA editorial | Revisor | IA, modelo econômico |
| Upload e agendamento | Publicador | código |
| Métricas | Analista | código; IA só para um resumo curto |
| Coordenação | Gerente editorial | código (máquina de estados) |

### Direção visual

- **Roteiro vira storyboard antes de virar vídeo.** Cada cena declara o que ensina, o que se move e
  por que a tela muda. Cena que só repete a fala é recusada.
- **Biblioteca por função, não por template**: código com foco e zoom na linha, terminal com saída
  real, pilha/fila, memória e ponteiros, fluxo de rede, linha do tempo, comparação, interface de
  demonstração, gráfico.
- **Câmera e transições** ligadas ao assunto: o elemento de uma cena continua na próxima.
- **Uma cena exclusiva por vídeo**, escrita para aquela pauta.
- **Saída de código sempre executada de verdade** antes de ir para a tela.
- **Tempo real das palavras** pelo endpoint `with-timestamps` do ElevenLabs.
- Mantém a identidade do canal (fundo escuro, verde-limão, Poppins e JetBrains Mono).
- **Barreiras automáticas**: tempo máximo de tela vazia ou parada, tamanho mínimo de texto, número
  mínimo de tipos de cena e sequência diferente da dos últimos vídeos.

### Fluxo até a publicação

1. A agenda dispara (dia sim, dia não, America/Sao_Paulo) só se não houver vídeo ativo.
2. Pauta → roteiro → storyboard → narração → render → thumbnail → QA. No máximo 2 correções.
3. O vídeo espera o diretor na janela Estúdio e na faixa "Precisa de você".
4. A aprovação grava o hash de vídeo, thumbnail, título e descrição. Qualquer mudança a invalida.
5. **Só depois da aprovação** o vídeo sobe, sempre com `private` explícito, e recebe `publishAt`.
   A API usa **público** quando a visibilidade não é informada; por isso o campo é obrigatório no
   código e coberto por teste.
6. O ID remoto é gravado. Com retorno incerto, o runner consulta o canal antes de tentar de novo.
7. "Publicado" só após confirmação do YouTube. Intervalo mínimo de 2 dias, contando posts manuais.

### Contra loop, lote e gasto extra

- Uma trava persistida: um vídeo ativo, incluindo o que espera aprovação.
- Limites por ciclo: chamadas de IA, correções, caracteres de voz, minutos e US$ estimado. Ao atingir
  um deles, o ciclo para, avisa e guarda o que já fez.
- Esperar aprovação não usa IA. Narração e cenas sem mudança são reaproveitadas por hash.
- Reiniciar o servidor retoma da última etapa concluída.

## O que o diretor precisa fornecer

| Quando | O quê |
| --- | --- |
| Etapa 3 | A voz do canal (o plano Starter do diretor já permite uso comercial) |
| Etapa 4 | Projeto no Google Cloud com YouTube Data API e Analytics API, e o consentimento do canal |
| Etapa 4 | Canal verificado por telefone, para thumbnail personalizada |

O app OAuth precisa estar "Em produção". Em "Teste", o Google expira a conexão a cada 7 dias.

## Recursos e limites verificados em 2026-12-22

- **Cota do YouTube**: por dia, 100 buscas, 100 uploads e 10.000 unidades para o resto (thumbnail e
  atualização de vídeo custam 50 cada). Sobra para um vídeo a cada dois dias.
- **Projeto não verificado** pode publicar desde 2026-11-02 (histórico de revisões da API).
- **Thumbnail em Short**: a documentação de `thumbnails.set` já trata de Shorts e exige esperar o fim
  do processamento. Fontes de terceiros dizem que a capa não aparece no feed de rolagem, só na busca e
  na página do canal.
- **Voz**: um Short usa de 650 a 850 caracteres; o vídeo longo usou cerca de 8.700. Em 15 vídeos por
  mês: 10 a 13 mil caracteres em Shorts, ou cerca de 130 mil em longos.
- **Serviço pago novo**: nenhum previsto, além do plano do ElevenLabs que o diretor já usa.

Ainda sem medição: tempo de render na VPS, custo de IA por vídeo, `with-timestamps` com o modelo
v4 Turbo, e acesso de busca permitido em Pinterest e Dribbble. Se os dois últimos não permitirem, a
pesquisa visual usa YouTube e o acervo do canal, e registra a falta.

## Riscos

- Perder o código dos vídeos se a sessão antiga for apagada: resgatar é o primeiro passo.
- Render longo na mesma máquina do S2T: limites do contêiner e teste medido antes de ligar a agenda.
- Conteúdo repetitivo perde monetização: barreiras de variedade e aprovação humana.
- Dados de tendência fracos em pt-BR: pauta atemporal, sem inventar assunto em alta.

## Etapas

1. **Resgate e prova visual**: trazer o projeto para `apps/studio`; refazer um Short já existente
   (mesmo áudio) com a nova direção. O diretor compara antes e depois. **Checkpoint.**
2. **Andar e ciclo**: `floor.3`, equipe, estados, trava, limites e janela Estúdio, com motor falso
   nos testes.
3. **Produção real**: roteiro, storyboard, narração, render na VPS, QA e thumbnail. Um vídeo inédito
   de ponta a ponta, com custo e tempo medidos. **Checkpoint.**
4. **YouTube**: OAuth, tendências, upload privado de teste. Publicação automática só com autorização.
5. **Operação**: Analytics, aprendizados e agenda dia sim, dia não.

## Etapa 2: como ficou

- **Core**: planta `office.v4` (schema 10). 1º e 2º andar iguais; o elevador ganhou uma parada. O 3º
  andar não aceita projeto de software (`PROJECT_FLOOR_IDS`). Equipe em `CONTENT_TEAM`; saves antigos
  a recebem uma vez (`ensureContentTeam`).
- **Runner** (`apps/runner/src/content/`): `ContentManager` cuida da ordem das etapas, da trava, dos
  limites, da agenda e da decisão; quem faz o vídeo é um `ContentProducer`. Tudo fica em disco
  (`content-cycles`, `content-settings`, `content-files`).
- **Produtor**: a produção real entra na etapa 3. Até lá existe só o **ensaio** (`CONTENT_DEMO_DIR`,
  desligado por padrão): passa pelas etapas com um vídeo pronto, sem IA, sem voz e sem custo. Ensaio
  termina na aprovação, nunca publica e não entra na agenda.
- **Limites**: o produtor reserva o gasto antes de fazê-lo; o que passaria do limite não acontece. O
  ciclo fica "Parado" e só ganha outra rodada quando o diretor libera ou pede ajuste.
- **Aprovação**: o app manda o hash que o diretor viu; o runner relê os arquivos do disco e recusa se
  algo mudou. Editar título ou descrição derruba a aprovação.
- **Trava**: vídeo parado, com falha ou aprovado ainda ocupa a vaga. Só concluído, rejeitado ou
  cancelado a libera.
- **Agenda**: já existe, desligada, e não liga sem produtor real. Horário perdido há mais de 1 hora é
  pulado, nunca recuperado.
- **Web**: painel "Vídeo do canal" nas salas e na equipe do andar, janela **Estúdio**
  (`ui/modals/StudioModal.tsx`), aviso em "Precisa de você" e na sala de Exibição. O resumo do vídeo
  vem junto do `/activity`; vídeo e thumbnail são baixados com o token no cabeçalho.
- **Fica para depois**: upload sem duplicar e visibilidade obrigatória (etapa 4), métricas e intervalo
  entre publicações contando posts manuais (etapas 4 e 5).

## Etapa 3: como ficou

- **O vídeo é dado, não código.** O diretor de criação devolve um JSON (`apps/studio/src/board/`): peças,
  movimentos presos ao número da palavra falada, câmera e sons. A biblioteca desenha. Isto muda a proposta
  ("cenas escritas por agente rodam no contêiner"): nenhum código de agente chega ao renderizador, e o
  vídeo é conferido em milissegundos, antes de gastar render.
- **Conferência** (`board/check.ts`): formato, texto cortado, invadindo a legenda ou empilhado, tela vazia,
  mais de 2,2 s sem nada mudar, variedade de cenas, cena exclusiva. Os problemas voltam ao agente, no máximo
  3 vezes por etapa.
- **Exemplos de código**: só JavaScript puro, executado em três travas: contexto sem objetos do
  processo, `node --permission` sem arquivos nem ambiente e, na VPS, contêiner sem rede. O terminal do vídeo só
  mostra a saída que aconteceu; se difere da esperada, o roteiro volta.
- **Estúdio** (`apps/studio/server`): serviço com um render por vez. Na VPS, contêiner `linck-studio` em rede
  `internal` só com o runner, sem segredos, 2 núcleos e 3 GB. Navegador e fontes vão dentro da imagem.
- **Produtor** (`apps/runner/src/content/studio-producer.ts`): cada produto é um arquivo na pasta do ciclo;
  reinício ou ajuste refaz só o que mudou, e o mesmo texto nunca é narrado duas vezes.
  - Pauta (Sonnet, só busca na web) com referências de documentação oficial que o runner abre para conferir.
  - Roteiro, storyboard e a conferência visual dos quadros (Opus); revisão editorial (Sonnet).
  - Nenhum agente tem ferramenta que execute ou altere algo; quem lê a web não lê arquivos.
- **Narração**: `with-timestamps` com `eleven_multilingual_v2`, o modelo padrão desse endpoint.
- **Rascunho mudo** (`CONTENT_DRAFT=1`): tudo real, menos a voz. É ensaio: nunca é publicado.
- **Thumbnail**: quadro mais forte do vídeo com uma frase. Pesquisa de referências visuais ficou para depois.
- **Créditos do ElevenLabs** (`content/credits.ts`): a janela Estúdio mostra o saldo da conta, os créditos e o
  custo por vídeo, para quantos vídeos dá e quando renova. O gasto vem do cabeçalho `character-cost` de cada
  narração; o custo por vídeo é a média real dos últimos 10 e, até o primeiro com voz, a estimativa de 350
  créditos. Com saldo para menos de 3 vídeos, aparece um aviso em "Precisa de você". Conversas e reuniões
  gastam o mesmo saldo.
- **Limites por vídeo**, elevados a pedido do diretor (a IA roda na assinatura dele): 20 chamadas, US$ 20
  estimados, 180 min, 6.000 caracteres de voz e 2 correções.
- **Tendências**: sem o canal conectado, não há dados. A pauta é atemporal e o prompt proíbe dizer que algo está em alta.

### Primeiro rascunho real (2026-12-22, computador do diretor, sem voz)

"O zero negativo que JavaScript esconde de você", 58,4 s: 37 min de trabalho, 7 chamadas de IA e US$ 4,80
estimados. O storyboard levou 28 min; o render, 192 s. Passou na revisão técnica.

- A conferência deixou passar três defeitos, corrigidos depois: mudança de "size" no meio da animação (o
  desenho ignorava sem avisar), caixa sem texto cortada na borda e um "1" esquecido no canto por duas cenas.
  Conferido de novo, o mesmo storyboard agora é recusado por esses três motivos.
- **Voz do canal**: Alice (voz padrão do ElevenLabs), escolhida pelo diretor. O vídeo só será refeito, com
  voz, quando não faltar mais nada: ele não quer gastar créditos em tentativas.
- **Contêiner testado** no computador do diretor com as travas da VPS (sem internet, 2 núcleos, 3 GB, sem
  privilégios): imagem de 2,57 GB montada em 3 min; exemplo mudo de 34,5 s renderizado em 166 s, com pico de
  1,3 GB de memória; fontes locais corretas; nenhuma saída de rede nem segredo; laço infinito cortado em 2 s.
- **Não testado**: tempo de render na VPS.

### Primeiro vídeo com voz (2026-12-23, computador do diretor)

"-0 === 0 é true, mas Object.is(-0, 0) é false", 57,3 s: 69 min de trabalho, 13 chamadas de IA, US$ 9,43
estimados e 568 créditos (duas narrações de ~284; cerca de 0,4 crédito por caractere). Aprovado pelo diretor na versão 4.

- A revisão técnica reprovou a 1ª versão com razão: a narração dizia que `Object.is` é a "única forma" nativa,
  e o próprio vídeo mostrava `1 / -0`. Refez do roteiro em diante, por isso dobrou o tempo e a voz.
- Etapas mais lentas da 2ª versão: storyboard 17 min e conferência dos quadros 11 min; render 192 s.
- Volume -14,4 LUFS, pico -1,3 dBFS, sem silêncio longo antes do encerramento.
- A conferência deixou passar quatro defeitos, porque só media texto parado contra texto parado: `===`
  coberto pelos círculos, círculo na legenda, dois códigos sobrepostos na troca de cena e moldura cortando o
  `false`. Viraram regras do programa (círculo × texto e legenda, moldura × letras, seta × texto, troca de cena); o mesmo
  vídeo agora é recusado por esses motivos. O diretor pediu o ajuste a partir de "Narração e cenas".
- **Versão 3** (só visuais): 33 min, 6 chamadas de IA, mais US$ 4,65 estimados e nenhum crédito de voz; os
  quatro defeitos sumiram, conferido nos quadros do arquivo final.
- **Versão 4** (seta riscava o "-0"): 15 min, 4 chamadas, mais US$ 1,89 estimados, nenhum crédito de voz.
  Total do vídeo: 117 min de trabalho, 23 chamadas, US$ 15,97 estimados e 568 créditos.

## Etapa 4: como ficou

- **Permissões mínimas**: `youtube.upload`, `youtube.readonly` e `yt-analytics.readonly`. A empresa não consegue
  apagar, editar nem mudar a visibilidade depois do envio. Isto muda a proposta: em vez de `publishAt` automático,
  **o diretor escolhe privado ou público a cada envio** (pedido dele em 2026-12-23; antes era só privado). Agendar a publicação pelo app fica para a etapa 5.
- **Conexão** (`apps/runner/src/youtube/account.ts`): OAuth no runner, `state` de uso único por 10 min. O refresh token fica
  cifrado (AES-256-GCM, chave derivada do client secret); o access token só em memória. Agente não recebe nenhum.
- **Leitura** (`insights.ts`): números do canal e Shorts de programação mais vistos no Brasil, guardados por 30 min.
  Entram na escolha da pauta como dados.
- **Envio** (`publisher.ts`): só a versão aprovada, com o hash conferido de novo no disco; a visibilidade é obrigatória e
  sem valor padrão; segunda confirmação na tela. Upload retomável; se a resposta se perde, o runner procura o vídeo no canal antes de
  reenviar.
- **Resumo no Estúdio** (pedido do diretor): inscritos, vídeos, visualizações e último vídeo no topo; aba Canal com a
  capa e os números de cada vídeo; capa do vídeo atual e do histórico. Capas públicas vêm de `i.ytimg.com`.
- **Vaga**: o vídeo público conclui sozinho quando a capa entra; o vídeo privado no canal ainda ocupa a única vaga, até ficar público (conferido a cada 10 min) ou o
  diretor encerrar.
- **Conteúdo sintético**: o runner envia "não é para crianças" e não envia `containsSyntheticMedia`, que o YouTube
  reserva a conteúdo realista alterado. O diretor pode marcar no YouTube Studio.
- **Ensaio na tela** (2026-12-23, YouTube simulado, cópia dos dados): conectar, enviar o vídeo aprovado, ver os números;
  link de consentimento repetido e segundo envio foram recusados.
- **Conexão real** (2026-12-23, computador do diretor): canal `@nansentido` conectado, 9 vídeos e suas estatísticas lidos.
  A 1ª tentativa foi recusada e a mensagem do runner supunha a causa; agora ela traz o motivo do Google.
- **1º envio real** (2026-12-23, por ordem do diretor, público): `MpMh28dl0Pw`, um envio só, 3 s de upload; processado e com capa
  em 1 min; página pública conferida.
- **Não testado**: `sslip.io` como endereço de retorno.

## Etapa 5: como ficou

- **Intervalo** (`content/schedule.ts`): 2 dias entre duas publicações, contando o que o diretor posta à mão e o que já tem hora
  marcada. O runner relê o canal antes de aceitar; se não conseguir ler, não publica. Uma hora de folga, porque o YouTube
  publica com segundos de atraso. Vídeo privado não conta.
- **Hora marcada**: o vídeo sobe privado com `publishAt`, e o YouTube publica sozinho, mesmo com o runner desligado. O app sugere
  o próximo dia livre na hora usual (padrão 18:00). Se a hora passar antes de o envio terminar, nada sobe; se o YouTube
  não guardar a hora, o app avisa. Para mudar ou desistir, o diretor usa o YouTube Studio e o runner percebe.
- **Estado novo, `SCHEDULED`**: vídeo pronto no YouTube, só esperando a hora, **libera a vaga** para produzir o próximo; senão a
  cadência cairia para 4 dias. No máximo 2 marcados ao mesmo tempo, para não virar lote.
- **Aprendizado** (`youtube/lessons.ts`): conta feita por programa, sem IA. Mediana, destaques, retenção, inscritos e tendência; ignora
  vídeo com menos de 3 dias e retenção com menos de 50 visualizações, e diz quando a amostra é pequena. Aparece na aba
  Canal e entra na escolha da pauta.
- **Agenda**: só produz, e para na aprovação. Continua desligada até o diretor ligar. Depende do runner ligado na hora: no
  computador do diretor, dia com ele desligado é dia perdido.
- **Não testado**: hora marcada no YouTube real (a documentação do envio não cita `publishAt`) e um ciclo completo da agenda com agentes
  reais.

## Publicação na VPS (2026-12-23)

- Imagem do estúdio montada lá em 1min50. Medição com o vídeo real de 57,3 s, nas travas de produção (sem rede, 2 núcleos, 3 GB):
  **161 s**, pico de cerca de 1 GB, aprovado em todas as conferências. O S2T respondeu no mesmo tempo com e sem render
  (mediana de 1 a 2 ms, direto no contêiner).
- Conferido de fora: site pede senha, runner recusa sem token, CORS, vídeo e capa, retorno do Google apontando para a VPS, estúdio sem
  internet e sem segredos, contêineres do S2T os mesmos.
- O histórico do 1º vídeo foi copiado. Os ensaios ficaram no computador do diretor.
- Volta atrás em `/srv/linck-company`: `backup-data-*.tar`, `runner-before`, `web-before`, `runner.env.before`, `compose.before.yaml` e a
  imagem `linck-runner:before-floor3`. Apagar quando o diretor confirmar.
- **Falta**: o diretor conectar o YouTube no site publicado e ligar a agenda; um ciclo completo com agentes na VPS.

## Testes

- Core: layout, migração v9 → v10, 1º e 2º andar inalterados.
- Runner: trava de um vídeo, retomada após reinício, limites, aprovação invalidada por mudança, upload
  sem duplicar, nunca subir sem aprovação nem sem visibilidade.
- Studio: storyboard válido, barreiras de variedade, quadros vazios, duração e áudio do arquivo.
- E2E: abrir o andar, assistir, aprovar, pedir ajuste e pausar.
