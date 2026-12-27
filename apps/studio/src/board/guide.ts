/** What the agent must know to write a board. Lives next to the validator so both agree. */
export const GUIDE = `# Formato do vídeo (JSON)

Short vertical, 1080 x 1920, 30 quadros por segundo. Origem no canto de cima à esquerda; x cresce para
a direita, y para baixo. Área útil: x de 40 a 1040, y de 130 a 1370. Abaixo fica a legenda, que é
automática. Não escreva legenda nem repita a fala na tela.

Todo momento é preso a uma palavra falada: {"at": número da palavra, "delay": segundos opcionais, pode
ser negativo}. As palavras chegam numeradas.

{
  "shots": [{"id", "kind", "at": palavra, "teaches", "moves", "paper"?: true}],
  "actors": [Peça],
  "camera": [{"at", "delay"?, "x"?, "y"?, "zoom"?, "dur"?}],
  "sounds": [{"at", "delay"?, "name"}],
  "brandAt": palavra em que entra o encerramento do canal (automático; 1,5 a 5 s até o fim),
  "thumbnail": {"at": palavra do quadro mais forte, "text": "2 a 4 palavras"}
}

Peça:
{
  "id": único, "type": tipo, "x", "y",
  "from"?: momento em que entra (sem ele, já está no primeiro quadro),
  "until"?: momento em que sai,
  "enter"?: "pop" | "rise" | "fall" | "left" | "right" | "fade" | "type" | "none",
  "w"?, "h"?, "x2"?, "y2"?, "scale"?, "rotate"?, "opacity"?, "color"?, "text"?, "line"?,
  "size"?: letra (mínimo 40), "font"?: "title" | "mono" | "serif",
  "icon"?, "example"?, "on"?: id da peça sobre a qual ela fica de propósito,
  "moves"?: [{"at", "delay"?, "dur"?: segundos (padrão 0.5), "ease"?, e o que muda: x, y, w, h, x2, y2,
             scale, rotate, opacity, color, text, line}]
}

Tipos (x, y é o centro, salvo quando dito):
- text: texto solto. "\\n" quebra a linha. Letra 90 cabe em ~18 caracteres.
- code: código colorido. Use "example" para o código executado, ou "text" para um trecho. "line" acende
  uma linha e apaga as outras. "enter": "type" digita. Letra 54 cabe em ~30 caracteres por linha.
- terminal: janela com a saída REAL do "example". Você não escreve a saída.
- block: coluna 3D em pé; y é a BASE, "h" é a altura (o valor), "w" a largura (padrão 190), "text" o rótulo
  em cima. Ótima para comparar tamanhos.
- card: retângulo arredondado com "text" dentro ("w", "h"). Serve de caixa de memória, item de fila,
  quadro da pilha, mensagem.
- circle: círculo com "text" dentro ("w" é o diâmetro). Pacote, nó, ponto que viaja.
- ring: contorno que destaca algo ("w", "h").
- arrow: seta de (x, y) até (x2, y2); desenha-se ao entrar.
- icon: check, cross, user, server, database, file, clock, lock, bolt, phone ("w" é o tamanho).
- browser: janela de navegador ("w", "h"), "text" é o endereço. Coloque peças por cima com "on".

Cores: lime (certo, foco), red (erro), blue, purple, orange, white, gray (apagado), dark, paper.
Facilidades (ease): out, in, inOut, over (passa e volta), drop (cai e quica), linear.
Sons: tick, whoosh, thud, paper, wrong, note1, note2, note3.
Tipos de cena (kind): code, terminal, metaphor, data-structure, comparison, interface, chart, signature.

Regras conferidas por programa:
- A primeira cena começa na palavra 0, com algo forte já na tela.
- Nenhuma cena passa de 8 s; duas seguidas não têm o mesmo kind; pelo menos 4 kinds.
- Uma cena é "signature": uma imagem que só faz sentido para este assunto.
- Algo muda na tela a cada 2,2 s, no máximo.
- Peça que já cumpriu o papel sai ("until"): nenhuma fica parada por duas cenas inteiras.
- Só existem os campos listados acima. "size" não muda em "moves"; para crescer ou encolher, use "scale".
- Com a câmera perto, caixas e textos continuam inteiros na tela.
- Texto não sai da tela, não invade a legenda e não fica em cima de outro texto (use "on" se for de
  propósito), nem durante a troca de cena: o antigo sai antes de o novo entrar no mesmo lugar.
- Círculo também não invade a legenda nem encosta em texto solto. Entre dois círculos, deixe o espaço do
  texto inteiro.
- Seta não passa por cima de texto, nem do texto dentro de um círculo ou card: ela para na borda.
- "ring" contorna a palavra inteira, sem cortar letras. Letra "mono" tem 0,6 × "size" de largura.
- As peças ficam desenhadas na ordem da lista: a última fica por cima.

O que separa um vídeo bom de uma apresentação de slides:
- As peças CONTINUAM de uma cena para outra: movem, crescem, mudam de cor, viram outra coisa. Evite
  apagar tudo e recomeçar.
- O movimento explica: o valor cresce, o item entra na fila, o ponteiro muda de alvo. Se a imagem só
  repete a fala com palavras, está errada.
- O espectador entende com o som desligado.
- Poucas peças grandes. Use o espaço todo entre y 130 e 1370.
- A câmera chega perto quando algo é decidido e abre para comparar.
`;
