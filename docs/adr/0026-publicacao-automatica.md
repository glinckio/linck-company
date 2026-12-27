# ADR-0026 — Publicação automática pelo GitHub Actions

- Status: aceita (2026-12-27). Chave e segredos instalados; publica a partir do primeiro merge.
- Decisores: diretor (Gabriel Linck) + Claude Code
- Estende: ADR-0024 (publicação na VPS)

## Contexto

A publicação era só manual (`deploy/deploy.sh`), do computador do diretor. Ele pediu que ela
aconteça sozinha depois do merge. A VPS também roda o S2T, que ninguém toca, e o repositório é
público: a chave `root` do diretor não pode ir para o GitHub.

## Decisão

- **`.github/workflows/deploy.yml`:**
  - pull request para a `main`: Biome, typecheck e testes unitários. Não publica nem lê segredos;
  - push ou merge na `main`: os mesmos testes e, se passarem, a publicação. Uma por vez.
- **Chave própria e restrita.** No `authorized_keys` da VPS ela só executa
  `/usr/local/sbin/linck-deploy` (cópia de `deploy/ci-receive.sh`): sem terminal nem túnel. Fica no
  ambiente `production` do GitHub, que só a `main` lê.
- **O pacote só tem `web/`, `runner/` e `studio/`.** `runner.env`, `compose.yaml` e os arquivos do
  Caddy não passam pela pipeline: mudam só com `bash deploy/deploy.sh`.
- **O script da VPS:**
  - constrói as imagens com a versão atual no ar;
  - espera até 30 min os agentes terminarem antes de reiniciar. Se não terminarem, desiste sem
    mudar o que está no ar;
  - se a versão nova não ficar saudável em 3 min, volta para a anterior;
  - só então troca o site.
- **Ligar (uma vez):** `bash deploy/setup-ci.sh`. Rodar de novo troca a chave.
- **Desligar:** variável `DEPLOY_ENABLED` = `false` no repositório.

## Consequências

- Mudou segredo, compose, Caddy ou `ci-receive.sh`? A pipeline não leva. Use `deploy.sh`; para o
  `ci-receive.sh`, rode `setup-ci.sh`.
- Quem conseguir escrever na `main` publica código no runner, que tem os segredos dos agentes. A
  restrição da chave protege o S2T e a VPS, não os segredos do próprio runner.
- O E2E (~17 min, WebGL) fica fora da pipeline: continua manual.
- A espera conta execuções de agentes. Um vídeo pego entre etapas é interrompido e continua da
  última etapa concluída.
