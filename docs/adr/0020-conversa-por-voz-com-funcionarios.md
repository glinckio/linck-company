# ADR-0020 — Conversa por voz com funcionários (videochamada com avatar 2D)

- Status: aceita (2026-12-20). MVP implementado com a recepcionista Danielly Laise.
- Decisores: diretor (Gabriel Linck) + Claude Code

## Contexto

O diretor pediu uma conversa por voz com os funcionários, numa janela parecida com uma
videochamada. Nela ele vê uma versão 2D, levemente cartunizada, do funcionário falando. A
pedida completa está em `videochamadas_empresa_virtual.md`. A primeira pessoa é a
recepcionista.

Restrições:

- sem GPU, sem vídeo gerado por IA e sem nova API paga de transcrição ou animação (a voz
  ElevenLabs entrou depois, a pedido do diretor — ver "Voz ElevenLabs" abaixo);
- nenhum agente rodando fora de uma conversa iniciada pelo diretor;
- o mesmo componente precisa servir aos próximos funcionários;
- funcionar no navegador, inclusive no celular.

Um ponto mudou o desenho: a Danielly ainda era **simulada**. O runner não tinha agente dela,
e a agenda fica no navegador (Google só leitura + agenda do escritório no motor).

## Decisão

### Fluxo

Inspetor do funcionário → **Iniciar conversa** → janela de chamada (`ui-store` `Modal`
`{ kind: 'call' }`). A janela é carregada sob demanda num chunk próprio (~35 kB). Enquanto ela
está aberta, o 3D para de desenhar (`frameloop="never"`).

Um turno funciona assim:

1. O diretor fala (o botão Falar liga o microfone para uma frase) ou digita.
2. Só a transcrição final vai, uma vez, para `POST /conversations/turn` no runner.
3. O runner roda um `claude -p` curto na fila rápida (a mesma das reuniões).
4. A resposta volta como texto falado e, se houver, uma lista de propostas.
5. A voz (ElevenLabs pelo runner; a do navegador se faltar) lê a resposta e a boca da
   personagem anima pelo volume do áudio.

### Agent Gateway (runner, `apps/runner/src/conversation/`)

- **Perfis no backend** (`profiles.ts`). O navegador só manda `profileId`; prompt, modelo,
  ferramentas e andar ficam no servidor.
  - Recepcionista: Haiku, nenhuma ferramenta, 1º andar, 2 min de limite.
  - Campos desconhecidos no corpo, como `allowedTools` ou `model`, são descartados.
- **Contexto vem do navegador** (`web/src/conversation/context.ts`): data e hora, a agenda
  de hoje e dos próximos 6 dias (Google + escritório) e as tarefas abertas do diretor, em
  texto. Até 12 mil caracteres.
- **Continuidade:** cada turno leva os últimos 12 turnos da chamada. O `--resume` não serve,
  porque a pasta de trabalho é recriada a cada execução.
- **Execução efêmera** (`RunRequest.ephemeral`). A execução fica no livro do Marcos
  (tokens, US$, agente). No disco ficam só quem e quando, com o prompt trocado por
  "(conversa — não guardada)". Nem os arquivos, nem o texto do agente, nem os eventos de
  texto são gravados. A resposta fica em memória até o gateway lê-la.
- **Cancelar:** se o navegador fecha a requisição (Interromper ou Encerrar), o runner cancela
  a execução.
- **Ações sensíveis:** a recepcionista **não muda nada**. Para marcar um compromisso ou anotar
  uma tarefa, ela devolve uma proposta (bloco `json`, validado no runner). A janela mostra
  **Confirmar / Descartar**. Só o clique do diretor roda o comando (`AddAgendaItem` /
  `AddDirectorTask`), o mesmo dos formulários.

### Sessão (navegador, `web/src/conversation/session.ts`)

- `ConversationSession` não depende da tela nem do funcionário. Ela controla:
  - os estados `idle` (pronta), `listening` (ouvindo), `thinking` (pensando), `speaking`
    (falando), `interrupted` (interrompida) e `error` (erro);
  - um id por turno: resposta atrasada, ou que chega depois de uma interrupção ou do fim da
    chamada, é **descartada**;
  - um turno novo cancela o anterior;
  - durante a fala o microfone não liga: apertar Falar primeiro interrompe a voz;
  - o estado só vira **falando** quando a voz começa de verdade;
  - Encerrar cancela reconhecimento, síntese, requisição e timers.
- Métricas: só o tempo até a resposta e até a voz começar, mostrados na janela. Nada é
  enviado.

### Voz (`speech.ts`)

- **Fala → texto:** `SpeechRecognition` / `webkitSpeechRecognition` em pt-BR, uma frase por
  vez.
  - No Chrome, o áudio vai para o serviço online do navegador. Por isso a janela **pede
    permissão uma vez por chamada** antes de ligar o microfone.
  - O reconhecimento local (`processLocally`, `SpeechRecognition.available()`) **não é usado**:
    nos testes ele derrubou a aba inteira do Chromium.
  - Microfone negado ou sem API → fica só o texto.
- **Texto → fala:** `SpeechSynthesis`.
  - A voz é escolhida por perfil: nomes preferidos, depois pt-BR, depois qualquer pt; vozes
    locais e do gênero indicado primeiro.
  - A resposta é dividida em frases, porque o Chrome corta falas longas.
  - Há um vigia para engines que não disparam `end`.
  - Se nenhuma voz pt existir, a voz falhar ou terminar sem tocar, a janela avisa e a
    resposta fica na legenda.

### Voz ElevenLabs (2026-12-21)

O diretor achou a voz do navegador robótica e pediu ElevenLabs, aceitando o gasto de créditos.

- **Runner** (`runner/src/conversation/speech.ts`): `POST /conversations/speech` recebe
  `{ profileId, text }` (até 1500 caracteres), chama `text-to-speech` com a chave do `.env`
  (`ELEVENLABS_API_KEY`, a mesma das reuniões) e devolve MP3 (`audio/mpeg`, `no-store`). A
  chave nunca vai ao navegador. Modelo **Flash v2.5** (`eleven_flash_v2_5`, baixa latência e
  metade do preço por caractere), `language_code: pt`, `mp3_44100_64`.
- **Voz por perfil:** `voiceId` no perfil do backend (recepcionista = Sarah, voz pronta da
  biblioteca); `ELEVENLABS_VOICE_<PERFIL>` no `.env` troca sem mexer no código.
- **Navegador** (`web/src/conversation/eleven-voice.ts`): toca o MP3 num `Audio`; um
  `AnalyserNode` mede o volume (RMS) e a boca segue esse volume. O `AudioContext` é criado no
  clique (Falar/Enviar) por causa da política de autoplay.
- **Reserva:** sem chave (503), sem créditos (402), chave recusada ou voz inexistente → aviso
  na janela e a voz do navegador assume até o fim da chamada. Falha passageira só pula aquela
  fala.
- Nada de áudio é guardado: nem no runner, nem no navegador (URL do blob liberada no fim).
- **Custo:** cobrado por caractere da resposta. Respostas curtas (o prompt pede 1–3 frases)
  gastam pouco; não entra no livro do Marcos (é crédito do ElevenLabs, não token do Claude).

### Avatar (`web/src/conversation/avatar/`)

- **SVG em camadas, desenhado em código** (sem asset, sem licença, sem dependência): fundo
  (recepção ou escritório), corpo com blazer, pescoço, cabeça, olhos (íris e pálpebra),
  sobrancelhas, 3 poses de boca e cabelo (atrás e na frente).
- **Mesmos dados do avatar 3D:** tipo de corpo, tom de pele, penteado, cor do cabelo e cor do
  departamento (escurecida para o blazer). Todo funcionário ganha um avatar sem arte nova.
- `AvatarRenderer` (interface) e `SvgAvatarRenderer`, só com atributos `data-state` e
  `data-mouth` e uma classe de piscada:
  - respiração e balanço em CSS;
  - piscada por timer (2,5–6 s, às vezes dupla);
  - boca por timer durante a fala, abrindo mais depois de cada evento `boundary` da síntese.
  - Nenhuma chamada de IA para animar. O renderer pode ser trocado (Rive, Live2D, 3D) sem
    mexer na sessão.
- **Por estado:** ouvindo = cabeça inclinada e sobrancelhas erguidas; pensando = olhar para o
  lado; interrompida e erro = postura neutra.
- `prefers-reduced-motion` desliga respiração, balanço e transições. A boca fica mais lenta.

### Próximos funcionários

São 2 linhas:

- um item em `BY_ROLE` (`web/src/conversation/profiles.ts`): voz e fundo;
- um perfil em `CONVERSATION_PROFILES` (`runner/src/conversation/profiles.ts`): prompt,
  modelo e ferramentas.

A janela, a sessão, a voz e o avatar são os mesmos.

## Consequências

- Cada turno abre um `claude -p` novo. A latência é de alguns segundos e ainda não foi medida
  com o Claude real. O motor `fake` responde em ~2 s.
- Com ElevenLabs, a voz gasta créditos por caractere e soma a latência da síntese (~0,1 s
  do modelo + rede). Sem chave, a qualidade da voz depende do navegador. O reconhecimento
  depende do navegador. Firefox não tem
  reconhecimento de fala (fica só o texto).
- No celular, o runner precisa estar em HTTPS e acessível. Isso depende da VPS e do HTTPS
  (ADR-0014).
- As propostas usam a agenda do escritório. O Google continua só leitura.
- Ajustes que vieram junto:
  - o motor `fake` não tenta mais `git commit` em execução sem repositório e tem uma fala de
    teste para conversas;
  - o painel lateral "Meu dia" não passa mais da largura da tela (celular).

## Atualização (2026-12-21)

- **Microfone sempre ligado.** A chamada não tem mais "Falar":
  - o microfone abre sozinho e volta a ouvir depois de cada resposta;
  - enquanto o funcionário fala, ele fica desligado (senão ouviria a própria voz); "Interromper"
    continua valendo;
  - o botão agora é **Mutar**;
  - silêncio não mostra aviso;
  - erro de rede ou de reconhecimento muta o microfone, para não ficar em loop.
- **Pausas não cortam a fala (2026-12-27).** Antes, o próprio navegador encerrava a fala na primeira
  pausa curta. Agora o reconhecimento é contínuo:
  - a fala só é enviada depois de 3 s sem palavras novas. O diretor escolhe 2, 3, 5 ou 8 s, ou só
    pelo botão (guardado no `localStorage`);
  - **Terminei de falar** envia na hora;
  - se o navegador parar de ouvir sozinho no meio, ele religa e junta o texto;
  - perto do limite de 2000 caracteres por turno, envia antes de perder algo.
- **Permissão lembrada.** A permissão do reconhecimento online do navegador é guardada no
  `localStorage` e não é pedida a cada chamada.
- **Voz.**
  - Modelo padrão `eleven_v4_turbo`: mais expressivo, tempo real. Se a conta recusar, cai para
    `eleven_flash_v2_5`.
  - Antes da voz, o runner reescreve o texto para a fala (`speakable.ts`): "US$ 5,00" vira "5
    dólares", e "glinckio/loja-ana" vira "loja ana".
  - O prompt pede números e símbolos por extenso.

## Adendo (2026-12-21): fala mais curta e tocada por frase

A demora vinha do caminho todo, não do modelo, que gera uma fala em 2–7 s em produção. O navegador esperava o MP3 da resposta
inteira antes de tocar, e resposta longa = mais síntese e mais download.

- O navegador (`eleven-voice.ts`, `speechChunks`) agora toca frase por frase. A primeira frase vai sozinha e as seguintes
  vão em pedaços de até ~220 caracteres.
- O áudio do pedaço seguinte é pedido enquanto o atual toca.
- Se um pedaço falhar no meio, o resto sai pela voz do navegador.
- Os prompts pedem de uma a três frases curtas, sem repetir nem resumir. A consulta ao código do Eduardo pede no máximo três frases.
