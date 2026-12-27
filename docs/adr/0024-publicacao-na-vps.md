# ADR-0024 — Publicação na VPS (substitui o Eartrack)

- Status: aceita (2026-12-21). Publicada.
- Decisores: diretor (Gabriel Linck) + Claude Code
- Estende: ADR-0014 (runner em Docker na VPS)

## Contexto

O diretor quer a empresa virtual online para apresentar. A VPS (`2.29.32.232`, Ubuntu, Docker) já
roda dois projetos:

- **S2T** (torneio e outros): `/srv/s2t`, stacks `s2t-prod`, `s2t-staging`, `s2t-edge`. **Ninguém
  mexe.**
  - O Caddy do S2T (`s2t-edge-caddy-1`) segura as portas 80/443.
  - Ele importa `/srv/edge-sites/*.caddy`.
- **Eartrack**: `/srv/eartrack`. O diretor mandou apagar, sem backup, porque esta empresa virtual o
  substitui.

## Decisão

- **Eartrack apagado em 2026-12-21.** Saíram:
  - os containers;
  - os volumes `eartrack_*` (banco, gravações, repositórios);
  - as imagens;
  - `/srv/eartrack`;
  - `eartrack.caddy` e `ponto.caddy.disabled`.
  - O deploy automático do repositório `glinckio/eartrack` foi desligado (`DEPLOY_ENABLED=false`).
- **Empresa virtual em `/srv/linck-company`** (`deploy/compose.yaml`). Ela roda na rede `s2t-edge`,
  sem porta publicada:
  - `linck-web`: `caddy:2-alpine` servindo `apps/web/dist` como arquivos estáticos;
  - `linck-runner`: imagem do `apps/runner`. Os segredos ficam em `runner.env` (600), cópia do
    `.env` local com `RUNNER_ALLOWED_ORIGINS` = o site.
- **Endereços** (sslip.io, sem domínio próprio; certificados Let's Encrypt pelo Caddy do S2T):
  - site: `https://empresa.2-29-32-232.sslip.io`;
  - runner: `https://runner-empresa.2-29-32-232.sslip.io` (token próprio; SSE sem buffer).
- **Site no Caddy.** O site entra pelo arquivo `/srv/edge-sites/linck-company.caddy`. O reload só
  acontece depois de `caddy validate` da configuração inteira. Se o Caddy recusa o arquivo, ele é
  removido.
- O build da web aponta o formulário "Conectar" do Marcos para o runner publicado
  (`VITE_RUNNER_URL`).
- **Publicar de novo:** `bash deploy/deploy.sh`, da raiz. O script:
  - publica a árvore de trabalho atual;
  - reconstrói o runner;
  - mantém o volume de dados.
- **Dados do runner** (finanças, planos, tarefas, gastos, conhecimento) foram copiados uma vez do
  Docker local. Daqui em diante o runner da VPS é o que vale.

## Consequências

- **Estado do navegador não vem junto.** Empresa, agenda e projetos ficam no `localStorage` de cada
  endereço. Em `empresa.…` a empresa começa do zero:
  - reconectar o runner (token) e o Google;
  - recriar os projetos (os planos e as tarefas do runner continuam lá).
- **Google Agenda.** Precisa adicionar `https://empresa.2-29-32-232.sslip.io` às origens do OAuth
  Client no Google Cloud.
- **Login fixo (basic auth do Caddy).** O usuário é o e-mail do diretor. A senha não fica em
  arquivo do repositório: só o hash bcrypt, em `/srv/edge-sites/linck-company.auth` na VPS (o nome
  não termina em `.caddy`, então o Caddy do S2T não o carrega sozinho). O site importa esse arquivo.
  O runner continua com o próprio token.
  - **Trocar a senha:**
    1. `docker exec s2t-edge-caddy-1 caddy hash-password`.
    2. Troque o hash no `.auth`.
    3. Rode o `validate` e o `reload` (ver `deploy/deploy.sh`).
- O runner local e o da VPS não se sincronizam. Use um só (o da VPS).
- Publicação automática depois do merge: ver ADR-0026. O script continua valendo para segredos,
  compose e Caddy.
