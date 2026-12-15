# ADR-0003 — Planta do escritório como dados no `core`

- Status: aceito · 2026-12-15

## Decisão
Salas, objetos (com `id` estável), slots reserváveis (assento de cadeira, lugar no sofá,
máquina de café), waypoints e estações de trabalho são definidos em
`core/src/domain/world/initial-layout.ts`. O motor raciocina por `id`; a cena mapeia
`kind` → componente visual. `validateLayout` verifica ids únicos, limites, links simétricos,
conectividade a partir da entrada e estações coerentes.

Convenções: metros, plano X/Z, Y para cima, `rotation` = yaw; em 0 a frente do objeto aponta para +Z.

## Consequências
+ Ocupação ("cadeira reservada") é regra de negócio testável, sem depender do 3D.
+ Trocar placeholder por GLB não toca no motor.
+ Grafo de waypoints pronto para a movimentação da Fase 2.
− Editar a planta é editar código/dados (sem editor visual por enquanto).
