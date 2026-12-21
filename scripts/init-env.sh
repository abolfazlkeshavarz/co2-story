#!/usr/bin/env bash
#
# Creates .env.prod from .env.prod.example with freshly generated secrets, so a
# new install never ships a placeholder password.
#
#   make env
#   DOMAIN=ledger.example.com LETSENCRYPT_EMAIL=me@example.com make env
#
# Options (environment variables):
#   DOMAIN, LETSENCRYPT_EMAIL   written into .env.prod
#   HTTP_PORT                   private port the container publishes on 127.0.0.1
#   ADMIN_PASSWORD              choose it yourself (at least 12 characters)
#
# Never overwrites an existing .env.prod: delete it yourself if you really want
# a new one. (Uploaded releases live in a Docker volume and are not affected.)
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source scripts/lib.sh

if [[ -f .env.prod ]]; then
  echo ".env.prod already exists — leaving it untouched."
  exit 0
fi

password="${ADMIN_PASSWORD:-$(rand_secret 12)}"
if [[ ${#password} -lt 12 ]]; then
  echo "ADMIN_PASSWORD must be at least 12 characters." >&2
  exit 1
fi

cp .env.prod.example .env.prod
set_env_value .env.prod ADMIN_PASSWORD "$password"
set_env_value .env.prod SESSION_SECRET "$(rand_secret 48)"
if [[ -n "${DOMAIN:-}" ]]; then
  set_env_value .env.prod APP_DOMAIN "$DOMAIN"
  set_env_value .env.prod PUBLIC_URL "https://${DOMAIN}"
fi
[[ -n "${LETSENCRYPT_EMAIL:-}" ]] && set_env_value .env.prod LETSENCRYPT_EMAIL "$LETSENCRYPT_EMAIL"
[[ -n "${HTTP_PORT:-}" ]] && set_env_value .env.prod HTTP_PORT "$HTTP_PORT"
chmod 600 .env.prod 2>/dev/null || true

echo "Created .env.prod with generated secrets."
echo "  Admin password: ${password}   (stored in .env.prod; sign in at /#/admin)"
