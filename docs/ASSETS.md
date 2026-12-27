# Assets 3D e licenças

Móveis, paredes e salas continuam procedurais (`apps/web/src/world3d/objects/library.tsx`).
Desde a Fase 2 as pessoas usam modelos GLB riggados externos, listados abaixo.

| Arquivo (em `apps/web/public/models/characters/`) | Origem (URL) | Autor | Licença | Verificado em | Observações |
|---|---|---|---|---|---|
| `body_m_light.glb`, `body_m_dark.glb`, `body_f_light.glb`, `body_f_dark.glb` | https://quaternius.itch.io/universal-base-characters (pacote **Standard**, `UBC_Standard.zip`) | Quaternius | CC0 1.0 (`License.txt` do pacote) | 2026-12-15 | Corpos masculino/feminino; variantes claro/escuro trocam a textura base pela `T_*_Light`. Texturas recomprimidas para WebP. |
| `hair_simpleparted.glb`, `hair_buzzed.glb`, `hair_buzzedfemale.glb`, `hair_long.glb`, `hair_buns.glb`, `hair_beard.glb` | mesmo pacote acima | Quaternius | CC0 1.0 | 2026-12-15 | Cabelos/barba; no app são religados ao esqueleto do corpo. |
| `animations.glb` | https://quaternius.itch.io/universal-animation-library (pacote **Standard**, `UAL_Standard.zip`, arquivo `UAL1_Standard.glb`) | Quaternius | CC0 1.0 (`License.txt` do pacote) | 2026-12-15 | Só 9 clipes mantidos (Idle_Loop, Idle_Talking_Loop, Walk_Loop, Walk_Formal_Loop, Sitting_Enter, Sitting_Exit, Sitting_Idle_Loop, Sitting_Talking_Loop, Interact); malhas removidas. |

Total servido: ~8,5 MB (animações 4,9 MB; corpos ~0,7 MB cada; cabelos 0,1–0,3 MB).

## Pipeline

Os GLBs são gerados offline por [`tools/assets/build-characters.mjs`](../tools/assets/build-characters.mjs)
(glTF Transform 4 + sharp). As dependências do script **não** entram no `package.json` do
projeto: instale-as numa pasta de ferramentas separada (instruções no cabeçalho do script).
Os zips originais não são versionados; baixe-os das URLs acima.

Observações:
- Os corpos base vêm só com roupa íntima. A roupa (camisa na cor do departamento, calça,
  sapato) é pintada por shader no app, usando pesos por vértice derivados dos pesos de skin
  (`world3d/characters/character-kit.ts`). Nenhuma textura de roupa externa.
- Animação de digitar não existe no pacote: é uma pose procedural somada após o mixer
  (`world3d/characters/typing.ts`).

Regras: preferir CC0; Mixamo não pode ser redistribuído em bruto (ver plano §6); nunca
baixar sem aprovação do diretor.

## Vídeos do canal (`apps/studio`, ADR-0025)

| Recurso | Origem | Licença |
|---|---|---|
| Fontes Poppins, JetBrains Mono e Lora | Google Fonts, pelo pacote `@remotion/google-fonts` (baixadas no render, não versionadas) | SIL OFL 1.1 |
| `public/sfx/*.wav` | sintetizados por `scripts/make-sfx.ts`, sem amostras | próprios |
| `public/voice`, `legacy/public` | narração gerada pelo diretor no ElevenLabs | conforme o plano dele (uso comercial a confirmar) |
