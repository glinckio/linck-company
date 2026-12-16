# ADR-0011 — Prédio de 2 andares e cofres de credenciais por andar

- Status: aceita (Fase 4.2, 2026-12-15)
- Decisores: diretor (Gabriel Linck) + Claude Code

## Contexto

O diretor quer separar a vida dele em dois contextos que **não se misturam**:

- **1º andar · Pessoal**: a recepcionista Danielly Laise, as agendas (Google pessoal e
  Teams do trabalho), eventos manuais, almoço e o dia do diretor; projetos de **freela** e
  **pessoais**, com o GitHub pessoal.
- **2º andar · Trabalho**: a empresa onde o diretor trabalha. Projetos e GitHub do trabalho
  ficam **só** aqui. As reuniões do trabalho continuam com a recepcionista (1º andar).

"Um andar não acessa o outro" serve para o futuro: os agentes de desenvolvimento de um andar
nunca devem ler código nem usar credenciais do outro.

Decisões do diretor (2026-12-15):
- A recepcionista fica só no 1º andar e lê o Teams do trabalho, o Google pessoal e os eventos
  manuais.
- **Sem servidor**: tudo fica no navegador, em chaves separadas por andar (isolamento lógico).
- GitHub por **token fine-grained** (só leitura), um por andar.
- Cena com **um andar por vez**.

## Decisão

### Domínio (`packages/core`)
- O layout vira `office.v3` com `floors` (`floor.1`, `floor.2`), e cada sala tem `floorId`.
  O 1º andar mantém todos os ids do `office.v2` (saves antigas continuam válidas). O 2º andar
  usa ids `f2.*`.
- Os andares se ligam por um **elevador**: dois waypoints na mesma posição X/Z (`wp.elevator`
  e `f2.wp.elevator`). `pushPoint` mantém esse segmento de comprimento zero, e é ao cruzá-lo
  que a pessoa troca de sala e, portanto, de andar.
- `Project.floorId` (padrão `floor.1`). O andar de uma pessoa é o andar da mesa dela.
- **Regra de isolamento** (`FLOOR_MISMATCH`), aplicada quando a ação é criada ou atribuída:
  - tarefa de projeto do andar X só vai para quem tem mesa no andar X (comando e distribuição
    automática);
  - dependências entre tarefas não cruzam andares;
  - quem muda de mesa para outro andar larga o trabalho aberto do andar antigo.
- Schema do estado **v5**; a migração v4→v5 põe `floorId: 'floor.1'` nos projetos e troca
  `office.v2` por `office.v3`.

### Web (`apps/web`)
- `ui-store.floor` guarda o andar exibido (persistido). A troca é pelo seletor da barra
  superior ou pela tecla **F**. A cena (salas, paredes, móveis, rótulos, debug, câmera) usa
  `FLOOR_LAYOUTS[floor]`; avatares de outro andar ficam escondidos.
- As abas **Equipe**, **Projetos** e **Contratação** (mesas livres) seguem o andar exibido.
  **Meu dia** é do diretor e aparece nos dois.
- **Cofre por andar** (`vault/vault.ts`): `floorVault(floorId)` grava em
  `empresa-virtual/vault/<floor>/<chave>`. O código de um andar só recebe o cofre daquele
  andar.
  - As conexões de agenda foram para o cofre do 1º andar (migra a chave antiga
    `empresa-virtual/calendars`).
  - O GitHub guarda `github.token` e `github.account` (login e lista de repositórios) no
    cofre do seu andar. O token nunca volta para a interface.
- **GitHub** (`github/github.ts`): REST direto do navegador (a API aceita CORS), com
  `GET /user` e `GET /user/repos?sort=pushed` (até 300). Os repositórios aparecem em
  Projetos, no andar dono do token.
- O modal **Conexões** mostra só o andar em questão:
  - 1º andar: agendas da recepcionista + GitHub pessoal;
  - 2º andar: GitHub do trabalho + aviso de que as reuniões do trabalho ficam com a
    recepcionista.

## Consequências

- O isolamento é **lógico, não criptográfico**: quem tem acesso a este navegador lê o
  localStorage. Por isso os tokens são só de leitura. O MSAL (Teams) mantém o cache dele no
  localStorage com as chaves próprias da biblioteca.
- Quando houver agentes reais (só com pedido do diretor), cada um recebe o `floorVault` e os
  projetos do seu andar. Isolamento forte (processos separados, segredos fora do navegador)
  pede um servidor e fica para essa hora.
- O elevador é instantâneo (sem animação de cabine).
- A organização do trabalho pode exigir aprovação do token fine-grained.

## Alternativas descartadas

- **Servidor local com cofre criptografado**: o diretor preferiu sem servidor por enquanto.
- **OAuth/device flow do GitHub**: exige registrar um OAuth App, e a organização do trabalho
  pode bloquear.
- **Prédio em corte** (dois andares visíveis): mais poluído e mais pesado.
