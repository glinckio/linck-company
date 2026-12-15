# ADR-0007 — Fase 2: movimento no core, personagens GLB riggados

- Status: proposto · 2026-12-15 (aguarda checkpoint visual do diretor)

## Movimento é regra de negócio, mora no `core`
Rota = Dijkstra sobre o grafo de waypoints da planta (empate resolvido por id → determinístico).
Cada `Employee` guarda `position`, `heading` e `movement` (caminho, segmento, progresso,
destino, status de chegada). Estado continua JSON-serializável; `SIM_STATE_SCHEMA_VERSION = 2`.
Snapshot no meio de uma caminhada restaura e continua idêntico (testado).

## Tempo comprimido
1 passo = 1 minuto virtual. Velocidade `WALK_SPEED_M_PER_MIN = 1.5` (m por minuto virtual), ou seja
travessias de ~15 m levam ~10 min de jogo / ~10 s reais a 1×. Valor escolhido para ser legível
na tela, não fisicamente realista. Levantar da cadeira custa 1 passo (`STAND_UP_STEPS`).

## Reserva de assento no início do movimento
`startMovement` valida tudo, depois reserva o slot de destino no mapa de ocupação. Dois
funcionários nunca disputam o mesmo assento, nem em chamadas simultâneas (teste de dia inteiro
verifica a invariante). Estação de trabalho de outra pessoa nunca é usável como assento livre.

## Geometria de aproximação
Ponto de pé `SIT_FORWARD_OFFSET = 0.33 m` à frente do assento. Cadeiras são abordadas pela
lateral (0,55 m), sofás pela frente (0,9 m). O ponto de acesso é o waypoint mais próximo da
sala. Teste verifica que nenhum caminho mesa → assento compartilhado cruza móveis; isso
forçou afastar cadeiras da sala de reunião e do café em 10 cm.

## Status de negócio × estado visual
O motor emite `WALKING` e, na chegada, um status pelo tipo de sala (mesa própria → `WORKING`,
reunião → `IN_MEETING`, entrevista → `IN_INTERVIEW`, café → `ON_BREAK`, senão `AVAILABLE`).
`world3d/characters/visual-state.ts` mapeia (status, movimento) → estado visual → clipe.
O render interpola entre os dois últimos passos (`engine.stepAlpha`; alfa = 1 em pausa) e
suaviza o heading pela velocidade. Troca de clipe com crossfade 0,25 s e intro `Sitting_Enter`.

## Personagens: pacotes CC0 da Quaternius
GLBs riggados (corpo + cabelo + biblioteca de animações compartilhada) — ver `docs/ASSETS.md`.
Alternativa Mixamo descartada (não redistribuível). Como os corpos vêm sem roupa, a roupa é
pintada por shader (`onBeforeCompile`) com pesos por vértice derivados dos ossos; cor da
camisa = departamento. Digitação = pose procedural somada após o mixer (não há clipe).

## Aparência no `core`
`appearance` (tipo de corpo, tom de pele, cabelo, cor do cabelo) faz parte do `Employee`, é
validada e alterada por comando (`UpdateEmployeeAppearance`) com evento próprio. O render só
traduz esses enums para URLs de GLB.

## Consequências
- +8,5 MB de modelos servidos (carregados sob demanda, cache do navegador).
- Pose de digitação simples; algum clipping de braço/mesa.
- Pausas para café são placeholder (`placeholderBreaks`), substituídas pela agenda na Fase 3.
