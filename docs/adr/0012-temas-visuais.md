# ADR-0012 — Temas visuais da empresa

- Status: aceita (2026-12-15)
- Decisores: diretor (Gabriel Linck) + Claude Code

## Contexto

O diretor quer alternar o visual da empresa quando enjoar de ver sempre o mesmo: o padrão
atual mais uns cinco estilos (exemplos dele: Halloween, futurista, colorido, anime e um
clima de jogo de estratégia). Trocar o tema não pode mexer na planta nem na simulação.

## Decisão

- Três temas em `apps/web/src/theme/themes.ts`:

  | Tema | Visual | Decoração 3D |
  |---|---|---|
  | **Neon (padrão)** | o visual atual | — |
  | **Halloween** | noite roxa, laranja | cemitérios, pilhas de abóboras, fantasmas e morcegos voando, velas nas mesas, teias, caldeirão na copa, pisca-pisca, brasas |
  | **Futurista** | laboratório branco, azul | robôs, drones, telas holográficas nas mesas, globo holográfico nas reuniões, faixas de luz, partículas de dados |

  São estilos **originais**: lembram o clima pedido sem copiar personagens, arte ou nomes de
  jogos ou franquias (um tema "LoL" literal não entra).
- Cada tema define:
  - `ui`: os tokens das cores do Tailwind e o `color-scheme`;
  - `palette`: as cores dos móveis e paredes;
  - `rooms`: o piso de cada tipo de sala;
  - `background` e `fog`;
  - `lights`;
  - `decor`: o que fica onde o layout tem `PLANT`.
- **Aplicação** (`theme/apply.ts`):
  - copia o tema para os objetos vivos `PALETTE`, `ROOM_FLOOR_COLOR` e `SCENE_STYLE` (em
    `theme/palette.ts`, sem three.js);
  - sobrescreve as variáveis `--color-*` e `--scheme` no `<html>`; os utilitários do
    Tailwind 4 leem essas variáveis em tempo de execução.
- **Cena:** salas, paredes e móveis ficam num `<group key={themeId}>`. Trocar o tema remonta
  esse grupo, e cada peça relê a paleta. Luzes, fundo e névoa vêm do tema por props. Os
  avatares não remontam; só o brilho de seleção usa o acento do tema.
- **Camada de decoração** (`apps/web/src/world3d/decor/`), montada depois da sala, com
  `key` = tema + andar:
  - `anchors.ts` calcula do layout os pontos livres: cantos, piso fora dos caminhos
    (≥ 0,9 m dos waypoints, espaçados 2,4 m), paredes, tampos de mesa, mesas de reunião,
    trechos de parede e corredor. O teste garante que nada cai em cima de um caminho;
  - `kit.tsx` traz as peças: `M` (primitiva com material em cache), `At`, animações leves
    (`Bob`, `Orbit`, `Flicker`, `Flap`, por ref em `useFrame`), `Particles` e `Garland`
    (instanciadas) e `Baked`;
  - `Baked` funde, depois de montar, todas as malhas estáticas do mesmo material numa só e
    deixa as animadas e instanciadas como estão. Com isso os draw calls ficam em
    ~1100 (Halloween) e ~1210 (Futurista), contra 882 do Neon. Sem o `Baked` passavam de 2100;
  - um arquivo por tema em `decor/themes/`.
- **Escolha:** botão **Tema** na barra superior, com amostras de cor, ou tecla **T** para
  alternar. Fica salva nas preferências de UI (`themeId`).

## Consequências

- Adicionar um tema = um objeto novo em `themes.ts` (o teste garante que todas as cores
  existem).
- Paleta mutável é uma exceção consciente ao "estado só no store": é estado de render, não de
  negócio, e só muda junto com a remontagem.
- Decorações são primitivas (sem assets novos, nada baixado). Mudar a planta reposiciona tudo
  sozinho, porque os pontos saem do layout.
- Colorido, Anime e Arena de fantasia chegaram a ser feitos e foram retirados a pedido do
  diretor (2026-12-15). Tema salvo que não existe mais volta para o Neon.
- Custo: mais draw calls que o Neon (acima). O FPS real com decoração não foi medido; se
  pesar, dá para reduzir a densidade em `every(...)` de cada tema.
- As cores das roupas dos funcionários continuam vindo dos departamentos, não do tema.
