# Estúdio de vídeo (3º andar, ADR-0025)

Vídeos do canal em Remotion. Precisa de Chrome e FFmpeg instalados.

| Pasta | O que é |
| --- | --- |
| `src/lib` | biblioteca visual: movimento, legenda, coluna 3D, fundo, regras do storyboard |
| `src/videos/<nome>` | um vídeo: `storyboard.ts`, `facts.ts` (o que o código mostra), `words.json` (tempos da voz) |
| `public` | voz e efeitos sonoros |
| `scripts` | efeitos sonoros e verificação do vídeo pronto |
| `legacy` | os vídeos de novembro de 2026, como foram feitos (fora do lint e do typecheck) |
| `out` | renders (fora do Git) |

## Vídeos feitos pela equipe

`src/board` é o formato em JSON que os agentes escrevem (`guide.ts` explica, `check.ts` confere, `BoardVideo.tsx`
desenha, `sample.ts` é um exemplo completo). `server` é o serviço que o runner usa:

| Rota | O quê |
| --- | --- |
| `GET /health`, `/guide` | estado; regras do formato e exemplo |
| `POST /examples` | executa JavaScript na sandbox |
| `POST /check` | problemas de um vídeo em JSON |
| `POST /stills`, `/videos` | folha de quadros; vídeo final com capa e conferência |
| `GET` e `DELETE /jobs/:id` | andamento; interromper |

`node server/main.ts` sobe na porta 8790. O `Dockerfile` gera a imagem isolada da VPS.

## Comandos (dentro de `apps/studio`)

```
npx remotion studio src/index.ts            # prévia no navegador
bash draft.sh                               # rascunho: todos os quadros, pequenos, em out/f/all
bash sheet.sh a.png 0 30 60                 # folha com os quadros escolhidos, em out/f
bash render.sh Sort 1017 out/sort-v2.mp4    # vídeo final, volume em -14 LUFS
node scripts/check-video.ts out/sort-v2.mp4 33.9
node scripts/make-sfx.ts                    # refaz os efeitos sonoros
npx remotion render legacy/src/index.ts JSB07-Sort out/x.mp4 --public-dir=legacy/public
```

O caminho do Chrome vem de `CHROME`; `CHUNKS` e `CONCURRENCY` ajustam o `render.sh`.

## Regras de um vídeo novo

- O storyboard vem primeiro e passa em `problems()`: sem buraco, sem dois tipos de cena iguais em
  seguida, no máximo 8 s por cena e pelo menos uma cena exclusiva do assunto.
- Todo evento visual se prende a uma palavra falada (`cue`). Palavra que não existe na voz é erro.
- Todo resultado de código na tela é conferido por um teste que executa o código.
- Os elementos continuam de uma cena para outra em vez de sair e entrar.
- Nada importante abaixo de y = 1540 no Short: ali ficam os botões do YouTube.
