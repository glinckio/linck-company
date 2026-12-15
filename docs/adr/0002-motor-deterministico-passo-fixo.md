# ADR-0002 — Motor determinístico de passo fixo; estado como fonte da verdade

- Status: aceito · 2026-12-15

## Decisão
- 1 passo = 1 minuto virtual. `FixedStepClock` converte tempo real × velocidade (1/2/4/8×)
  em passos inteiros; limita a 60 passos por chamada (aba em segundo plano não gera avalanche).
- Aleatoriedade só via PRNG com seed cujo estado vive em `SimState`. Ids são sequenciais e
  também ficam no estado. Mesma seed + mesmos comandos = mesmo estado e mesmos eventos (testado).
- **Sem Event Sourcing.** O estado é a fonte da verdade; eventos são notificações tipadas
  (`CoreEvent`), publicadas após o comando/tick terminar, e ficam num ring buffer para
  observabilidade. Evento de relógio é amostrado (1 por hora virtual).
- `recordedAt` (hora real) é o único campo não determinístico; relógio de parede é injetável.

## Alternativas
- Event Sourcing completo: replay e auditoria, mas custo alto agora (upcasting, projeções).
  Reavaliar se a Fase 5 exigir trilha de auditoria imutável de execuções de agentes.
- Simular dentro do `useFrame`: acopla resultado à taxa de quadros. Rejeitado.

## Consequências
+ Testes reproduzíveis; snapshot/restauração exata (base da persistência na Fase 3).
− Behaviors precisam usar só `ctx.random` e `ctx.nextId` (nunca `Math.random`/`Date.now`).
