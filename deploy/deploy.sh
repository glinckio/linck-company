#!/usr/bin/env bash
# Publishes the current working tree to the VPS (ADR-0024). Run from the repo root:
#   bash deploy/deploy.sh
# Needs: ssh root@VPS with your key, apps/runner/.env (secrets, never committed).
# Touches only /srv/linck-company and /srv/edge-sites/linck-company.caddy; reloads the shared
# Caddy only after validating the whole config (S2T keeps serving).
set -euo pipefail
VPS="${VPS:-root@2.29.32.232}"
APP=/srv/linck-company
WEB_ORIGIN="${WEB_ORIGIN:-https://empresa.2-29-32-232.sslip.io}"
RUNNER_URL="${RUNNER_URL:-https://runner-empresa.2-29-32-232.sslip.io}"

[[ -f apps/runner/.env ]] || { echo "✖ apps/runner/.env missing"; exit 1; }

echo "▶ building the web app (runner: $RUNNER_URL)"
VITE_RUNNER_URL="$RUNNER_URL" pnpm --filter @empresa/web build >/dev/null
# 3D models are most of the download and are not compressed by default: ship .gz copies
# (gzip cuts the animations from 4.9 MB to 2.0 MB); Caddy serves them when the browser accepts.
find apps/web/dist/models -name '*.glb' -exec gzip -9 -k -f {} \;

echo "▶ shipping files"
ssh "$VPS" "mkdir -p $APP/web $APP/runner $APP/studio && rm -rf $APP/web/* $APP/runner/src $APP/studio/*"
tar czf - -C apps/web/dist . | ssh "$VPS" "tar xzf - -C $APP/web"
tar czf - -C apps/runner Dockerfile package.json src | ssh "$VPS" "tar xzf - -C $APP/runner"
tar czf - -C apps/studio --exclude=public/voice --exclude=public/fonts Dockerfile .dockerignore package.json src server scripts public | ssh "$VPS" "tar xzf - -C $APP/studio"
tar czf - -C deploy compose.yaml web.Caddyfile | ssh "$VPS" "tar xzf - -C $APP"
# Secrets: the local runner .env, with this site as the allowed browser origin and the public
# runner as Google's return address. The YouTube stand-in never ships.
grep -vE '^(RUNNER_ALLOWED_ORIGINS|YOUTUBE_REDIRECT_URL|RUNNER_YOUTUBE_FAKE_URL)=' apps/runner/.env \
  | { cat; echo; echo "RUNNER_ALLOWED_ORIGINS=$WEB_ORIGIN"; echo "YOUTUBE_REDIRECT_URL=$RUNNER_URL/youtube/callback"; } \
  | ssh "$VPS" "umask 077 && cat > $APP/runner.env"

echo "▶ starting containers"
ssh "$VPS" "cd $APP && docker compose up -d --build --remove-orphans 2>&1 | tail -5 && docker compose restart linck-web >/dev/null"

echo "▶ site on the shared Caddy"
ssh "$VPS" "cat > /srv/edge-sites/linck-company.caddy" < deploy/edge-site.caddy
# A config Caddy rejects is taken back out, so the next reload of S2T never trips on it.
ssh "$VPS" "if docker exec s2t-edge-caddy-1 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1; then \
  docker exec s2t-edge-caddy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; \
  else rm -f /srv/edge-sites/linck-company.caddy; echo '✖ Caddy rejected the site; removed it'; exit 1; fi"
echo "✔ $WEB_ORIGIN  ·  runner $RUNNER_URL"
