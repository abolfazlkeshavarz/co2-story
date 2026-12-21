#!/usr/bin/env bash
#
# Generates a new admin password, stores it in .env.prod and restarts the server
# so it takes effect. Existing admin sessions stay valid until they expire (8 h);
# also change SESSION_SECRET in .env.prod if you need to cut them off at once.
#
#   make admin-password                       random password
#   make admin-password PASSWORD='...'        choose your own (at least 12 characters)
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source scripts/lib.sh

[[ -f .env.prod ]] || { echo ".env.prod not found — run: make env" >&2; exit 1; }

new="${PASSWORD:-$(rand_secret 12)}"
if [[ ${#new} -lt 12 ]]; then
  echo "The password must be at least 12 characters." >&2
  exit 1
fi

set_env_value .env.prod ADMIN_PASSWORD "$new"

COMPOSE=(docker compose --env-file .env.prod -f docker-compose.prod.yml)
if command -v docker >/dev/null 2>&1 && [[ -n "$("${COMPOSE[@]}" ps -q 2>/dev/null)" ]]; then
  echo "==> Restarting the server with the new password"
  "${COMPOSE[@]}" up -d --no-build >/dev/null
else
  echo "The server is not running here: .env.prod is updated and applies at the next start."
fi

echo ""
echo "Admin password: ${new}"
echo "(stored in .env.prod — keep that file private)"
