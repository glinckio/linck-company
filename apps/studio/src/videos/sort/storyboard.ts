import type { Shot } from '../../lib/storyboard.ts';

export const DURATION = 33.9;

/** `.sort()` retold as one continuous picture: the same three columns from start to end. */
export const SHOTS: readonly Shot[] = [
  {
    id: 'staircase',
    kind: 'data-structure',
    from: 0,
    to: 5.9,
    teaches: 'O tamanho da coluna é o valor; a ordem do JavaScript não forma uma escada.',
    moves: 'Os números saem do código e pousam nas colunas; depois elas trocam de lugar.',
  },
  {
    id: 'become-text',
    kind: 'signature',
    from: 5.9,
    to: 9.8,
    teaches: 'Ao virar texto, o número perde o tamanho.',
    moves: 'As colunas desabam e viram cartões iguais, com aspas.',
  },
  {
    id: 'dictionary',
    kind: 'metaphor',
    from: 9.8,
    to: 12.1,
    teaches: 'A ordem é a do dicionário: vale a letra em que a palavra começa.',
    moves: 'Uma página de dicionário sobe e os cartões viram verbetes.',
  },
  {
    id: 'first-letter',
    kind: 'comparison',
    from: 12.1,
    to: 17.1,
    teaches: 'Só o primeiro caractere decide; o zero nem é olhado.',
    moves: 'A lente desce na primeira coluna e a câmera chega perto.',
  },
  {
    id: 'comparator',
    kind: 'code',
    from: 17.1,
    to: 22,
    teaches: 'a - b compara tamanho: sobra positiva quer dizer "troca".',
    moves: 'A função é digitada no lugar vazio e a sobra cresce como coluna.',
  },
  {
    id: 'fixed',
    kind: 'data-structure',
    from: 22,
    to: 24.8,
    teaches: 'Agora as colunas formam uma escada.',
    moves: 'As mesmas colunas se reordenam e acendem uma a uma.',
  },
  {
    id: 'mutation',
    kind: 'comparison',
    from: 24.8,
    to: 30.7,
    teaches: 'sort mexe no original; toSorted deixa o original e entrega uma cópia.',
    moves: 'O original é bagunçado, volta, e uma cópia se separa dele.',
  },
  {
    id: 'brand',
    kind: 'brand',
    from: 30.7,
    to: DURATION,
    teaches: 'Quem fez o vídeo.',
    moves: 'As três colunas viram as letras N, a, N.',
  },
];
