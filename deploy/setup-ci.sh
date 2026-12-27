#!/usr/bin/env bash
# One-time setup of the automatic deploy (ADR-0026). Run from the repo root, on the director's
# computer: bash deploy/setup-ci.sh
# Needs: ssh root@VPS with your key and `gh` logged in as the repository's admin.
# Creates a new SSH key that can only run linck-deploy on the VPS, stores it in the GitHub
# environment "production" (only the main branch reads it) and turns the deploy on.
# Run again to replace the key.
set -euo pipefail
HOST="${VPS_HOST:-2.29.32.232}"
VPS="root@$HOST"
REPO="$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
MARK=linck-company-ci

known="$(ssh-keygen -F "$HOST" | grep -v '^#' || true)"
[[ -n "$known" ]] || { echo "✖ connect once with: ssh $VPS"; exit 1; }
google_id="$(sed -n 's/^VITE_GOOGLE_CLIENT_ID=//p' apps/web/.env | tr -d '\r"')"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
ssh-keygen -q -t ed25519 -N '' -C "$MARK" -f "$tmp/key"

echo "▶ VPS: receiver script and restricted key"
ssh "$VPS" "cat > /usr/local/sbin/linck-deploy.new && chmod 755 /usr/local/sbin/linck-deploy.new && bash -n /usr/local/sbin/linck-deploy.new && mv /usr/local/sbin/linck-deploy.new /usr/local/sbin/linck-deploy" < deploy/ci-receive.sh
# Only the line marked linck-company-ci changes; every other key stays (backup beside it).
printf 'restrict,command="/usr/local/sbin/linck-deploy" %s\n' "$(cat "$tmp/key.pub")" \
  | ssh "$VPS" "set -e; umask 077; f=/root/.ssh/authorized_keys; cp -p \$f \$f.bak-$MARK; { sed '/ $MARK\$/d' \$f; echo; cat; } | sed '/^\$/d' > \$f.new; chmod 600 \$f.new; mv \$f.new \$f"
ssh "$VPS" true || { echo "✖ your own access broke; restore authorized_keys.bak-$MARK on the VPS"; exit 1; }

echo "▶ GitHub: environment, secrets and variables"
gh api -X PUT "repos/$REPO/environments/production" --input - >/dev/null <<'J'
{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
J
gh api "repos/$REPO/environments/production/deployment-branch-policies" --jq '.branch_policies[].name' \
  | grep -qx main || gh api -X POST "repos/$REPO/environments/production/deployment-branch-policies" -f name=main >/dev/null
gh secret set VPS_SSH_KEY --env production --repo "$REPO" < "$tmp/key"
printf '%s\n' "$known" | gh secret set VPS_KNOWN_HOSTS --env production --repo "$REPO"
[[ -z "$google_id" ]] || gh variable set VITE_GOOGLE_CLIENT_ID --repo "$REPO" --body "$google_id"
gh variable set DEPLOY_ENABLED --repo "$REPO" --body true
echo "✔ ready: every push or merge to main is tested and published"
