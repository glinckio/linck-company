#!/usr/bin/env bash
# Runs ON THE VPS as the only command the GitHub Actions key may run (ADR-0026). Installed as
# /usr/local/sbin/linck-deploy by deploy/setup-ci.sh. Reads a .tar.gz on stdin with exactly
# web/, runner/ and studio/. Never takes compose, Caddy or secret files: those only change
# through deploy/deploy.sh, by hand. Never touches the S2T stack.
set -euo pipefail
umask 022
APP="${LINCK_APP:-/srv/linck-company}"
MAX_BYTES=$((300 * 1024 * 1024))
IDLE_TRIES="${LINCK_IDLE_TRIES:-120}"     # x 15 s = 30 min
HEALTH_TRIES="${LINCK_HEALTH_TRIES:-36}"  # x 5 s = 3 min
SERVICES=(linck-runner linck-studio)

fail() { echo "✖ $*" >&2; exit 1; }

cd "$APP"
[[ -f runner.env && -f compose.yaml ]] || fail "first publication is manual: bash deploy/deploy.sh"
exec 9>"$APP/.deploy.lock"
flock -n 9 || fail "another deploy is running"

staging="$(mktemp -d "$APP/.incoming.XXXXXX")"
trap 'rm -rf "$staging"' EXIT

echo "▶ receiving"
head -c "$MAX_BYTES" | tar xzf - -C "$staging" --no-same-owner --no-same-permissions
[[ "$(ls -A "$staging" | sort | tr '\n' ' ')" == "runner studio web " ]] || fail "unexpected package"
[[ -z "$(find "$staging" ! -type f ! -type d -print -quit)" ]] || fail "links are not accepted"
[[ -f "$staging/web/index.html" && -f "$staging/runner/src/main.ts" && -f "$staging/studio/server/main.ts" ]] \
  || fail "incomplete package"

running_image() {
  local id
  id="$(docker compose ps -q "$1")"
  [[ -z "$id" ]] || docker inspect -f '{{.Image}}' "$id"
}

echo "▶ building images (the current version keeps serving)"
declare -A before
for s in "${SERVICES[@]}"; do
  before[$s]="$(running_image "$s")"
  [[ -z "${before[$s]}" ]] || docker tag "${before[$s]}" "$s:previous"
done
for part in runner studio; do
  find "$APP/$part" -mindepth 1 -delete
  cp -R "$staging/$part/." "$APP/$part/"
done
restore_images() {
  for s in "${SERVICES[@]}"; do
    [[ -z "${before[$s]}" ]] || docker tag "$s:previous" "$s:latest"
  done
}
docker compose build "${SERVICES[@]}" 2>&1 | tail -15 || { restore_images; fail "build failed; nothing changed"; }

changed=0
for s in "${SERVICES[@]}"; do
  [[ "$(docker image inspect -f '{{.Id}}' "$s:latest")" == "${before[$s]}" ]] || changed=1
done

if [[ "$changed" == 1 ]]; then
  # A restart would kill an agent in the middle of its work.
  for ((i = 0; ; i++)); do
    busy="$(docker compose exec -T linck-runner node -e \
      "fetch('http://127.0.0.1:'+(process.env.RUNNER_PORT||8787)+'/health').then(r=>r.json()).then(h=>console.log(h.running))" \
      </dev/null 2>/dev/null || echo down)"
    [[ "$busy" == 0 || "$busy" == down ]] && break
    ((i < IDLE_TRIES)) || { restore_images; fail "agents still working; nothing changed. Run the deploy again later"; }
    ((i % 4)) || echo "  $busy agent(s) working; waiting…"
    sleep 15
  done

  echo "▶ starting containers"
  docker compose up -d --no-build "${SERVICES[@]}" 2>&1 | tail -5
  healthy() {
    local s
    for s in "${SERVICES[@]}"; do
      [[ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q "$s")")" == healthy ]] || return 1
    done
  }
  for ((i = 0; ; i++)); do
    healthy && break
    if ((i >= HEALTH_TRIES)); then
      docker compose logs --tail 5 linck-studio >&2 || true
      restore_images
      docker compose up -d --no-build "${SERVICES[@]}" 2>&1 | tail -5
      fail "the new version did not become healthy; went back to the previous one"
    fi
    sleep 5
  done
else
  echo "▶ runner and studio unchanged"
fi

echo "▶ site"
# New files first, stale ones after: nobody gets a page whose assets are missing.
cp -R "$staging/web/." "$APP/web/"
(cd "$APP/web" && find . -type f -print0) | while IFS= read -r -d '' f; do
  [[ -e "$staging/web/$f" ]] || rm -f "$APP/web/$f"
done
docker image prune -f --filter label=com.docker.compose.project=linck-company >/dev/null || true
echo "✔ published"
