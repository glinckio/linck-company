#!/usr/bin/env bash
# Packs what goes to production (web/, runner/, studio/) into one .tar.gz, for the automatic
# deploy. Run after `pnpm build`: bash deploy/package.sh <file.tar.gz>
set -euo pipefail
out="${1:?usage: package.sh <file.tar.gz>}"
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
mkdir "$dir/web" "$dir/runner" "$dir/studio"
cp -R apps/web/dist/. "$dir/web/"
# Caddy serves the .gz copies of the 3D models (not compressed by default).
find "$dir/web/models" -name '*.glb' -exec gzip -9 -k -f {} \;
tar cf - -C apps/runner Dockerfile package.json src | tar xf - -C "$dir/runner"
tar cf - -C apps/studio --exclude=public/voice --exclude=public/fonts \
  Dockerfile .dockerignore package.json src server scripts public | tar xf - -C "$dir/studio"
tar czf "$out" -C "$dir" web runner studio
