#!/usr/bin/env bash
#
# One command from your own machine to a running server: copies this project
# to the VPS over SSH and runs the bootstrap there (Docker, .env.prod, build,
# start, nginx + SSL). Safe to re-run for every update — it keeps the server's
# .env.prod, certificate and data, and just rebuilds and restarts.
#
# Usage (from the project root, e.g. in Git Bash on Windows):
#   ./scripts/deploy-remote.sh root@203.0.113.10
#   ./scripts/deploy-remote.sh root@203.0.113.10 -p 9011
#   DOMAIN=ledger.geekliam.space LETSENCRYPT_EMAIL=you@example.com ./scripts/deploy-remote.sh root@203.0.113.10
#
# Environment:
#   REMOTE_DIR=/opt/carbon-ledger   where the project lives on the server
#   SSH_PORT=22                         (or pass -p PORT after the host)
#   DOMAIN, LETSENCRYPT_EMAIL           skip the questions on a first deploy
#   ADMIN_PASSWORD                      choose the admin password (first deploy)
#
# Needs only ssh and tar on your machine (both ship with Git for Windows).
set -euo pipefail

cd "$(dirname "$0")/.."

TARGET="${1:-}"
if [[ -z "$TARGET" || "$TARGET" == -* ]]; then
  sed -n '2,/^set -euo/p' "$0" | sed 's/^# \{0,1\}//' | head -n -1
  exit 1
fi
shift

SSH_PORT="${SSH_PORT:-22}"
while [[ $# -gt 0 ]]; do
  case "$1" in
    -p) SSH_PORT="$2"; shift 2 ;;
    *)  echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
done

REMOTE_DIR="${REMOTE_DIR:-/opt/carbon-ledger}"
SSH=(ssh -p "$SSH_PORT" -o ServerAliveInterval=30)

echo "==> Copying the project to ${TARGET}:${REMOTE_DIR}"
# The server's own state (.env.prod, data) and build leftovers are never touched
# or uploaded: tar only adds/overwrites files, it does not delete anything.
tar czf - \
  --exclude='./.git' --exclude='./dist' --exclude='./backups' \
  --exclude='./.env.prod' --exclude='./.env' \
  --exclude='./web/node_modules' --exclude='./web/dist' --exclude='./data/raw' \
  --exclude='./server/data' --exclude='./dist-bundle' --exclude='*.tar.gz' \
  . | "${SSH[@]}" "$TARGET" "mkdir -p '${REMOTE_DIR}' && tar xzf - -C '${REMOTE_DIR}' && chmod +x '${REMOTE_DIR}'/scripts/*.sh"

# Pass only the optional settings that were actually provided.
REMOTE_ENV=""
for var in DOMAIN LETSENCRYPT_EMAIL ADMIN_PASSWORD APP_HTTP_PORT; do
  if [[ -n "${!var:-}" ]]; then
    REMOTE_ENV+=" ${var}=$(printf '%q' "${!var}")"
  fi
done

echo "==> Running the bootstrap on the server (it asks only what it still needs)"
# (the bootstrap re-runs itself under sudo when needed; calling it directly also works for root)
"${SSH[@]}" -t "$TARGET" "cd '${REMOTE_DIR}' && env${REMOTE_ENV} ./scripts/bootstrap-vps.sh"

echo ""
echo "Done. Verify with:  make deploy-health HOST=https://${DOMAIN:-ledger.geekliam.space}"
