# Plano técnico — Fase 0 (Fundação) e Fase 1 (Ambiente 3D)

> Status: **aprovado em 2026-12-15** (histórico; status atual em [ROADMAP.md](ROADMAP.md)). Fases 0 e 1 concluídas. **Checkpoint visual aprovado pelo diretor em 2026-12-15** (visual procedural; refinamentos futuros previstos). Projeção padrão segue perspectiva, com alternância para isométrica.
> Data: 2026-12-15

---

## 1. Ambiente analisado

| Item | Encontrado |
|---|---|
| SO | Windows 10 Pro |
| Node | 22.23.2 |
| pnpm / npm | 11.8.0 / 10.9.8 |
| Git | 2.51.2 |
| GPU | NVIDIA RTX 4060 (dispositivo de teste presumido) |
| Repositório existente | nenhum, projeto começa do zero |
| Eartrack | existe um servidor MCP conectado (`search_meetings`, `get_technical_decisions`, `get_project_context`, `list_open_questions`…). **Não será usado agora.** Fica registrado como interface real para avaliação na Fase 8. |

Versões atuais consultadas no registro npm em 2026-12-15:

| Pacote | Versão | Observação |
|---|---|---|
| react / react-dom | 19.3.1 | R3F 9 exige `>=19 <19.4` → compatível |
| three | 0.187.0 | |
| @react-three/fiber | 9.8.2 | |
| @react-three/drei | 10.7.9 | requer fiber ^9 |
| zustand | 5.1.0 | |
| vite | 8.4.4 | bundler Rolldown |
| @vitejs/plugin-react | 6.3.1 | requer vite ^8 |
| vitest | 5.1.2 | aceita vite 6–8 |
| typescript | 7.0.2 (latest) / 6.0.3 | **ver risco R1** |
| @biomejs/biome | 2.6.11 | lint + format |
| tailwindcss | 4.3.5 | |
| @playwright/test | 1.66.0 | |

---

## 2. Stack recomendada

| Camada | Escolha | Justificativa |
|---|---|---|
| Linguagem | **TypeScript 6.0.x (fixado)** | Estável e compatível com todo o ecossistema. TS 7 (compilador nativo) fica para migração posterior, registrada em ADR. |
| Gerenciador | **pnpm workspaces** | Separa fisicamente o motor de simulação da renderização (ver §3). Já instalado. |
| Build/dev | **Vite 8** + `@vitejs/plugin-react` | HMR rápido, padrão de fato para React SPA. Next.js não traz benefício: não há SSR/SEO, e o canvas é 100% client-side. |
| UI | **React 19** | Exigido pelo R3F. |
| 3D | **three + @react-three/fiber + @react-three/drei** | Cena declarativa em componentes. drei fornece `CameraControls`, `Bounds`, `useGLTF`, `useAnimations`, `Instances`, `Outlines`, `ContactShadows`, `Html`, `AdaptiveDpr`. |
| Estado de UI | **Zustand 5** | Mesmo ecossistema (pmndrs). Permite leitura sem re-render dentro de `useFrame` via `getState()`, que é o padrão recomendado na doc do R3F. |
| Estilo dos painéis | **Tailwind 4** | Painéis sobrepostos à cena. Identidade visual própria via tokens (não usar kit de dashboard pronto). |
| Lint + format | **Biome 2** | Uma dependência substitui ESLint + Prettier. Regra `noRestrictedImports` impõe fronteiras entre camadas. |
| Testes unitários/integração | **Vitest 5** | Mesmo pipeline do Vite. O motor roda em ambiente `node` puro. |
| Testes E2E | **Playwright** | Smoke da cena (canvas renderiza, sem erros de console, seleção funciona). |
| Validação de schema | **nenhuma na Fase 0–1** | Zod entra na Fase 3 (persistência/snapshots), onde há dado externo a validar. |

**Não incluído deliberadamente:** física (Rapier), navmesh (Recast), router, backend, banco, qualquer SDK de IA, `r3f-perf` como dependência fixa (só em dev, se necessário).

---

## 3. Arquitetura proposta

### 3.1 Decisão central: motor independente como pacote separado

```
empresa-virtual/
  packages/
    core/          ← domínio + simulação + eventos. Zero dependências de React/three/DOM.
  apps/
    web/           ← React + R3F + painéis. Consome @empresa/core.
```

Por quê:
- A separação "motor ≠ renderização" (premissa §8 do documento) vira **fronteira física**: `core` não tem React/three no `package.json`, então não consegue importá-los.
- Na Fase 5 o orquestrador de agentes provavelmente roda em Node (servidor). O mesmo `core` poderá rodar lá sem reescrita.
- O `core` é testável em Node puro, rápido e determinístico.

Alternativa considerada: app único com pastas e regra de lint. É mais simples, mas a fronteira depende de disciplina. Diferença de custo hoje: pequena (um `pnpm-workspace.yaml` + um `tsconfig` a mais).

### 3.2 Fluxo

```
UI (painel ou clique na cena)
   │  comando tipado: { type: 'SelectEntity', ... } / { type: 'SetSimSpeed', ... }
   ▼
apps/web/src/bridge  ── SimulationHost (dono do loop)
   ▼
core/application     ── handlers de comando (validam via domínio)
   ▼
core/simulation      ── engine.tick(dt): aplica regras, muda estado
   ▼
core/events          ── EventBus tipado publica eventos
   ▼
bridge → Zustand (projeção p/ painéis, baixa frequência)
       → world3d lê posições via getState() dentro de useFrame (sem re-render)
```

### 3.3 Motor de simulação (Fase 0: mínimo funcional)

- **Passo fixo de simulação** (ex.: 1 tick = 1 minuto virtual), com acumulador. O loop de render (60 fps) e o loop de simulação são independentes. Pausa e velocidade (1×, 2×, 4×) mudam só o acumulador.
- **Relógio injetado** (`Clock` interface). Testes usam relógio manual, sem timers reais.
- **RNG com seed** injetado. Mesma seed + mesmos comandos = mesmo resultado (testes reproduzíveis, replay futuro).
- **Estado serializável** (objetos simples, sem classes com referências circulares). Snapshot via `structuredClone` desde já; persistência real fica para a Fase 3.
- **Sem Event Sourcing completo.** Estado é a fonte da verdade. Eventos são notificações + log de observabilidade (ring buffer dos últimos N).

### 3.4 Eventos

```ts
interface DomainEvent<T extends string, P> {
  id: string;            // uuid
  type: T;
  occurredAt: string;    // tempo virtual ISO
  recordedAt: string;    // tempo real ISO
  entityId: string;
  correlationId: string; // comando de origem
  causationId?: string;  // evento que causou este
  schemaVersion: number;
  payload: P;
}
type CoreEvent =
  | DomainEvent<'EmployeeCreated', {...}>
  | DomainEvent<'EmployeeStatusChanged', { from: EmployeeStatus; to: EmployeeStatus }>
  | ...;               // união discriminada → `switch(e.type)` com exaustividade checada
```

- `EventBus` síncrono, em memória, `subscribe(type | '*', handler)`, retorna `unsubscribe`.
- Erro em um handler não derruba os outros (é isolado e registrado).
- Na Fase 0 existem só os eventos necessários para provar o fluxo: `CompanyCreated`, `DepartmentCreated`, `EmployeeCreated`, `EmployeeStatusChanged`, `SimulationClockTicked` (amostrado), `SimulationPaused/Resumed`.

### 3.5 Mundo como dado (chave para Fase 2+)

A planta do escritório é **definida em dados no `core`**, não em JSX:

```ts
// core/world/layout.ts
rooms:     [{ id: 'room.dev', kind: 'development', bounds, doorIds, capacity }]
objects:   [{ id: 'chair.dev.03', kind: 'chair', roomId, position, rotation,
              slots: [{ id: 'seat', kind: 'sit', occupiedBy: null }] }]
waypoints: [{ id: 'wp.hall.2', position, links: ['wp.hall.1', 'wp.dev.door'] }]
```

- O motor sabe que a cadeira existe e se está ocupada (premissa §4.3) sem saber como ela é desenhada.
- `world3d` mapeia `kind` → componente/modelo. Trocar placeholder por GLB não toca no motor.
- Os waypoints já ficam definidos na Fase 1 (só visualizados em modo debug). A movimentação usa esses dados na Fase 2.

### 3.6 Estado visual ≠ estado de negócio

- O motor diz **onde logicamente** o funcionário está (sala/waypoint + progresso no segmento) e **o que faz** (`EmployeeStatus`).
- `world3d` decide **como mostrar**: interpolação de posição, rotação suave, qual animação. Mapeamento `status → VisualState` explícito (`WORKING`, `FOCUSED` e, no futuro, `USING_TOOL` → animação "digitando").
- A lógica de negócio nunca espera uma animação terminar (premissa §7.1).

---

## 4. Estrutura de diretórios

```
empresa-virtual/
  package.json                 scripts raiz: dev, build, test, lint, typecheck, e2e
  pnpm-workspace.yaml
  biome.json                   inclui fronteiras de import
  tsconfig.base.json
  docs/
    PLANO-FASE-0-1.md
    ARCHITECTURE.md            visão geral viva
    adr/                       0001-monorepo-core-web.md, 0002-motor-passo-fixo.md, ...
    ASSETS.md                  origem + licença de cada asset
  packages/core/
    src/
      domain/
        employees/             tipos, EmployeeStatus, regras de transição
        departments/
        world/                 layout, rooms, objects, slots, waypoints
      events/                  DomainEvent, CoreEvent, EventBus
      simulation/
        engine/                SimulationEngine (tick, comandos)
        clock/                 Clock, SimClock (tempo virtual, velocidade, pausa)
        rng/
      application/
        commands/              tipos de comando + handlers
        queries/               seletores puros sobre o estado
      shared/                  ids, Result<T,E>, tipos utilitários
      index.ts                 API pública (apps/web só importa daqui)
    test/
  apps/web/
    index.html
    src/
      main.tsx
      app/                     App, layout (cena + painéis)
      bridge/                  SimulationHost, store Zustand (projeção), hooks
      world3d/
        scene/                 <OfficeScene/>, Canvas config, luzes, ambiente
        camera/                CameraRig (CameraControls), presets, follow, focus
        environments/          Floor, Walls (cutaway), Room por kind
        objects/               Desk, Chair, Monitor, Plant... (registro kind→componente)
        characters/            EmployeeAvatar (placeholder → GLB na fase 1b/2)
        interactions/          seleção, hover, outline
        debug/                 waypoints, grade, stats (só dev)
      ui/
        panels/                InspectorPanel, DepartmentList, EventLog
        controls/              TimeControls (pausa/velocidade), CameraControls UI
        theme/                 tokens de cor/tipografia
    public/models/             GLB otimizados (fase 1b)
    e2e/                       Playwright
```

Pastas listadas no documento original para fases futuras (`recruitment`, `meetings`, `persistence`, `integrations`, …) **não serão criadas vazias**. Entram quando houver código.

---

## 5. Estratégia de renderização

- **Estilo:** maquete/diorama low-poly. Paredes baixas ou em *cutaway* (paredes voltadas para a câmera ficam transparentes ou rebaixadas), piso com cor por departamento, paleta quente e própria. Nada de cinza corporativo.
- **Câmera:** `CameraControls` (drei) com ângulo polar limitado (≈35°–60°), zoom com limites, rotação horizontal livre ou em passos de 90°, pan com limites dentro da planta. Foco suave em sala/funcionário via `fitToBox`/`setLookAt`. Modo "seguir funcionário" lê a posição a cada frame.
- **Ortográfica × perspectiva:** a Fase 1 entrega as duas com um botão de troca, para decidir no checkpoint visual (ortográfica = maquete isométrica "pura"; perspectiva com FOV baixo ≈ 30° = mais profundidade).
- **Iluminação:** `hemisphereLight` + 1 `directionalLight` com sombra (shadow map 2048, frustum ajustado à planta), `ContactShadows` ou AO baked opcional. Ambiente HDRI leve ou sem HDRI. Testar antes de decidir.
- **Performance desde o início:**
  - geometrias e materiais compartilhados (um material por cor da paleta);
  - `Instances`/`InstancedMesh` para itens repetidos (cadeiras, mesas, monitores) quando a contagem justificar;
  - `frameloop="always"` (personagens se movem), com `AdaptiveDpr` e DPR máximo de 2;
  - nenhum `setState` dentro de `useFrame`. Posições vêm de `getState()` e são aplicadas por mutação de ref;
  - painéis React assinam a store com seletores estreitos e atualizam por tick de simulação, não por frame.
- **Seleção:** eventos de ponteiro do R3F (`onPointerOver/onClick`) com `userData.entityId`. Destaque com `Outlines` (drei) e cursor. A seleção também é acessível pelo painel (lista de funcionários/salas), atendendo à regra "ações também por painéis".

## 6. Estratégia de modelos 3D

| Fase | Abordagem |
|---|---|
| 1a | **Placeholders procedurais próprios** (primitivas estilizadas: mesa, cadeira, monitor, planta, personagem "peão" low-poly com cor por departamento). Zero risco de licença, valida layout, escala e câmera. |
| 1b | **Packs low-poly** após você escolher o estilo: candidatos **Kenney** (móveis/escritório) e **Quaternius** (personagens com rig e animações). Ambos publicam muitos packs como CC0, mas **a licença será verificada pack a pack** e registrada em `docs/ASSETS.md` antes de entrar no repo. |
| 2 | Personagens riggados + animações. |

Pipeline de assets (1b): GLB → `@gltf-transform/cli` (dedupe, compressão meshopt, redimensionamento de texturas) → `public/models/`. `gltfjsx` opcional para gerar componentes tipados. Escala-padrão: 1 unidade = 1 metro, personagem ≈ 1,7 m, Y para cima.

**Mixamo:** útil para animações, mas exige conta Adobe e tem restrição de redistribuição de arquivos brutos. Se o repositório for público, isso é um problema. Proposta: preferir animações que já vêm nos packs Quaternius e usar Mixamo só se faltar algo, registrando a decisão em ADR.

**Download de assets:** cada download de pack será solicitado a você antes (nome, origem, tamanho).

## 7. Estratégia de animações (preparação; implementação na Fase 2)

- Um **esqueleto-base único** para todos os funcionários → um conjunto de clips reaproveitado por todos.
- `useAnimations` (drei) + `AnimationMixer` por personagem, crossfade de 0,2–0,3 s.
- Tabela `VisualState → clip` (`idle`, `walk`, `sit`, `type`, `talk`…), sem lógica de negócio.
- Variação visual por troca de material/cor e acessórios anexados a ossos, não por modelos diferentes.
- Na Fase 1 os personagens ficam **estáticos** (ou com um "bob" procedural simples de idle).

## 8. Estratégia de estado

| Estado | Dono | Frequência | Consumidor |
|---|---|---|---|
| Regras de negócio (funcionários, departamentos, ocupação, relógio) | `core` engine | por tick | ninguém escreve direto |
| Projeção para UI (listas, status, relógio exibido, log de eventos) | Zustand `simStore` | atualizado pelo bridge a cada tick/evento | painéis |
| Estado de interação (seleção, hover, modo de câmera, debug on/off) | Zustand `uiStore` | por interação | cena + painéis |
| Estado de render (posição interpolada, mixer, tween de câmera) | refs dentro de `world3d` | por frame | só a cena |

Regra: **nada de estado de render na store**, e **nada de regra de negócio no `world3d`**.

## 9. Estratégia de testes

**Fase 0 (`core`, Vitest, ambiente node):**
- `EventBus`: publicar/assinar, wildcard, unsubscribe, isolamento de erro em handler.
- `SimClock`: avanço por passo fixo, pausa, mudança de velocidade, acumulador sem drift.
- `EmployeeStatus`: transições válidas e inválidas (tabela de transição).
- `SimulationEngine`: determinismo (mesma seed + comandos → mesmo estado/eventos), engine roda sem DOM.
- Snapshot: `serialize → restore` produz estado idêntico.
- Teste de fronteira: `core` não importa `react`/`three` (verificado por Biome e por teste que lê o `package.json`).

**Fase 1 (`web`):**
- Unitário: mapeamento `layout → objetos de cena` (função pura), presets de câmera.
- Playwright E2E smoke: página carrega, `<canvas>` presente, zero erros de console, clicar em funcionário via painel → inspetor mostra dados. A interação via clique no canvas será testada por hook de teste exposto (`window.__sim` só em dev), porque clicar em pixel WebGL é frágil.
- Sem testes de snapshot visual na Fase 1 (o visual ainda vai mudar).

CI local: `pnpm check` = `biome check` + `tsc --noEmit` + `vitest run`. E2E separado (`pnpm e2e`).

## 10. Riscos

| # | Risco | Impacto | Mitigação |
|---|---|---|---|
| R1 | TypeScript 7 é o `latest`, mas `typescript-eslint` aceita só `<6.1`; ecossistema pode ter arestas com TS 7 | médio | Fixar TS 6.0.x + Biome (não depende do tsc). ADR para migrar a TS 7 depois. |
| R2 | Licenças de assets e redistribuição do Mixamo | alto | Fase 1a com placeholders próprios; `ASSETS.md` obrigatório; aprovação antes de baixar. |
| R3 | Personagens de packs diferentes com esqueletos incompatíveis | alto (Fase 2) | Escolher um único pack-base de personagens antes da Fase 2; testar retarget cedo. |
| R4 | Sombras e luz custam caro com muitos objetos | médio | Uma luz com sombra, frustum ajustado, instancing; medir antes de otimizar. |
| R5 | Re-render React por frame | alto | Regras do §8; revisar com React DevTools Profiler. |
| R6 | WebGL em Chromium headless (Playwright) | baixo/médio | Usar flags ANGLE/SwiftShader; se instável, E2E roda em modo headed localmente. |
| R7 | Escopo visual crescer antes da validação | alto | Checkpoint obrigatório no fim da Fase 1, com poucas salas. |
| R8 | R3F 9 limita React a `<19.4` | baixo | Fixar React 19.3.x; atualizar junto com R3F. |
| R9 | Vite 8 (Rolldown) é recente; plugins de terceiros podem falhar | baixo | Usar só o plugin oficial do React. |

## 11. Ordem de implementação

### Fase 0 — Fundação (≈ 9 incrementos pequenos)

| # | Incremento | Entrega verificável |
|---|---|---|
| 0.1 | Git init, pnpm workspace, `tsconfig.base`, Biome, scripts raiz | `pnpm check` passa em repo vazio |
| 0.2 | `packages/core`: `shared` (ids, Result), Vitest configurado | 1 teste trivial passa |
| 0.3 | `events`: `DomainEvent`, `CoreEvent`, `EventBus` + testes | testes verdes |
| 0.4 | `simulation/clock`: `SimClock` (passo fixo, pausa, velocidade) + testes | testes verdes |
| 0.5 | `domain`: Company, Department, Employee, `EmployeeStatus` + tabela de transições + testes | testes verdes |
| 0.6 | `domain/world`: tipos de layout + layout inicial (dados) | validação de integridade do layout (ids únicos, waypoints conectados) testada |
| 0.7 | `SimulationEngine`: seed, comandos mínimos, tick, snapshot + testes de determinismo | testes verdes, script `pnpm --filter core demo` imprime eventos no terminal (prova de independência da cena) |
| 0.8 | `apps/web`: Vite + R3F com cena mínima (piso + cubo + luz) + bridge + Zustand + painel mostrando relógio e eventos | `pnpm dev` abre cena; relógio virtual avança; pausa funciona |
| 0.9 | Playwright smoke + `docs/ARCHITECTURE.md` + ADRs 0001–0004 | `pnpm e2e` verde; docs commitados |

### Fase 1 — Ambiente 3D

| # | Incremento |
|---|---|
| 1.1 | Planta inicial em dados: recepção, desenvolvimento, sala de reuniões, sala de entrevistas, copa/descanso, diretoria, corredores (≈ 6–7 ambientes, poucos de propósito) |
| 1.2 | Render de piso por sala + paredes cutaway + portas, paleta e tokens visuais |
| 1.3 | Iluminação + sombras + ambiente de fundo |
| 1.4 | `CameraRig`: zoom, rotação, pan com limites, presets por departamento, troca ortográfica/perspectiva |
| 1.5 | Móveis placeholder procedurais via registro `kind → componente` (mesa, cadeira, monitor, sofá, TV, planta, máquina de café, quadro) com ids do layout |
| 1.6 | Estações de trabalho (mesa + cadeira + monitor) instanciadas e associadas a slots |
| 1.7 | ~8–12 funcionários placeholder posicionados em estações, cor por departamento, rótulo de nome (`Html` ou sprite) |
| 1.8 | Seleção: hover, clique, outline, painel inspetor (funcionário/sala/objeto), seleção também pela lista lateral |
| 1.9 | "Seguir funcionário" e "focar departamento" |
| 1.10 | Modo debug (waypoints, slots, stats de fps) + medição de desempenho |
| **CP** | **Checkpoint visual com você**: estilo, iluminação, perspectiva, escala, distribuição, navegação |
| 1.11 | (após aprovação) Fase 1b: trocar placeholders pelos packs escolhidos e licenciados |

A cada incremento: objetivo → implementação → testes executados com resultado real → limitações → como validar manualmente → docs/ADR → próximo passo.

## 12. Critérios de aceite

### Fase 0
- [ ] `pnpm install && pnpm dev` executa localmente no Windows.
- [ ] Cena 3D mínima renderiza no navegador.
- [ ] `core` roda e emite eventos **sem** navegador (`pnpm --filter core demo`).
- [ ] `core` não depende de React/three/DOM (garantido por lint + teste).
- [ ] Eventos publicados são consumidos pela UI (painel de log).
- [ ] Relógio virtual avança, pausa e muda de velocidade.
- [ ] `pnpm check` verde: lint, typecheck e testes unitários (≥ 90% de cobertura em `core/events`, `clock` e transições de status).
- [ ] `ARCHITECTURE.md` + ADRs iniciais escritos.

### Fase 1
- [ ] Navegação: zoom, rotação, pan com limites; não é possível "perder" a empresa.
- [ ] 6–7 ambientes distinguíveis visualmente, com identidade própria (não aparenta dashboard).
- [ ] Funcionários placeholder renderizados em escala coerente com móveis e portas.
- [ ] Clicar em funcionário, sala ou objeto seleciona e mostra no inspetor; o mesmo funciona pela lista no painel.
- [ ] Seguir funcionário e focar departamento funcionam.
- [ ] Todo objeto interativo tem `id` vindo do layout do `core`.
- [ ] **Desempenho:** ≥ 60 fps estáveis a 1080p na RTX 4060 com a cena completa + 12 personagens; tempo de frame medido e relatado (não estimado).
- [ ] E2E smoke verde.
- [ ] Checkpoint visual aprovado por você.

## 13. Decisões que preciso de você

1. **Aprovar o plano** (ou ajustar) para eu iniciar a Fase 0.
2. **Monorepo `core` + `web`** (recomendado) ou app único.
3. **TS 6.0 + Biome** (recomendado) ou TS 7 desde já.
4. **Dispositivo-alvo:** só desktop com RTX 4060, ou também notebooks com GPU integrada? Isso muda a meta de fps e o orçamento de sombras.
5. **Repositório público ou privado?** Afeta a política de assets (Mixamo).
