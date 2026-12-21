#!/usr/bin/env bash
# Health check for the Carbon Ledger server.
#
#   bash scripts/health.sh                          # on the VPS: container + local port
#   REMOTE=1 API_URL=https://ledger.geekliam.space bash scripts/health.sh
#                                                   # from anywhere: public endpoints + certificate
#
# Exits non-zero if anything required is down, so it is usable as a CI or
# post-deploy gate.

set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck disable=SC1091
source "$ROOT_DIR/scripts/lib.sh"

CONTAINER="${CONTAINER:-carbon-ledger}"
HTTP_PORT="${HTTP_PORT:-$(env_get "$ROOT_DIR/.env.prod" HTTP_PORT)}"
HTTP_PORT="${HTTP_PORT:-8090}"
API_URL="${API_URL:-http://127.0.0.1:${HTTP_PORT}}"
REMOTE="${REMOTE:-}"

GREEN=$'\033[0;32m'; RED=$'\033[0;31m'; YELLOW=$'\033[1;33m'; NC=$'\033[0m'
failures=0
warnings=0

ok()   { echo "  ${GREEN}[OK]${NC}   $1"; }
bad()  { echo "  ${RED}[FAIL]${NC} $1"; failures=$((failures + 1)); }
warn() { echo "  ${YELLOW}[WARN]${NC} $1"; warnings=$((warnings + 1)); }

http_code() { curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "$@" 2>/dev/null || echo 000; }

echo ""
echo "Carbon Ledger health check"
echo "=============================="

# --------------------------------------------------------------- container
if [[ -z "$REMOTE" ]]; then
  echo ""
  echo "Container"
  if ! command -v docker >/dev/null 2>&1; then
    warn "docker not found; skipping container checks"
  else
    status=$(docker inspect -f '{{.State.Status}}' "$CONTAINER" 2>/dev/null || echo missing)
    health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$CONTAINER" 2>/dev/null || echo none)
    if [[ "$status" == "running" && ( "$health" == "healthy" || "$health" == "none" ) ]]; then
      ok "$CONTAINER ($status, health: $health)"
    elif [[ "$status" == "running" ]]; then
      warn "$CONTAINER running but health=$health"
    else
      bad "$CONTAINER is $status (try: make prod-up)"
    fi
  fi
fi

# --------------------------------------------------------------------- API
echo ""
echo "Server ($API_URL)"

code=$(http_code "$API_URL/health")
if [[ "$code" == "200" ]]; then ok "GET /health -> 200"; else bad "GET /health -> $code"; fi

code=$(http_code "$API_URL/")
if [[ "$code" == "200" ]]; then ok "website page served"; else bad "GET / -> $code"; fi

for n in 1 4; do
  code=$(http_code "$API_URL/phase-${n}.html")
  if [[ "$code" == "200" ]]; then ok "phase page phase-${n}.html served"; else bad "GET /phase-${n}.html -> $code (is this a multi-page build?)"; fi
done

# The self-hosting API must identify itself; the admin API must refuse anonymous callers.
body=$(curl -sS --max-time 10 "$API_URL/api/status" 2>/dev/null || true)
if grep -q '"selfHosted":true' <<<"$body"; then ok "GET /api/status reports the self-hosted server"; else bad "GET /api/status did not answer as expected: ${body:0:80}"; fi

code=$(http_code "$API_URL/api/admin/releases")
if [[ "$code" == "401" ]]; then ok "admin API rejects anonymous requests"; else bad "GET /api/admin/releases without a session -> $code (expected 401)"; fi

code=$(http_code "$API_URL/data/insights.json")
if [[ "$code" == "200" ]]; then ok "data files are served"; else bad "GET /data/insights.json -> $code"; fi

code=$(http_code "$API_URL/release.json")
if [[ "$code" == "404" ]]; then ok "internal release metadata is not public"; else bad "GET /release.json -> $code (expected 404)"; fi

# ------------------------------------------------------------- certificate
if [[ -n "$REMOTE" && "$API_URL" == https://* ]]; then
  echo ""
  echo "TLS certificate"
  hostport="${API_URL#https://}"; hostport="${hostport%%/*}"
  host="${hostport%%:*}"
  port=443; [[ "$hostport" == *:* ]] && port="${hostport##*:}"
  end=$(openssl s_client -servername "$host" -connect "${host}:${port}" 2>/dev/null </dev/null \
        | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
  if [[ -z "$end" ]]; then
    warn "could not read the certificate (openssl missing, or port closed)"
  else
    end_s=$(date -d "$end" +%s 2>/dev/null || echo 0)
    days=$(( (end_s - $(date +%s)) / 86400 ))
    if (( days < 0 )); then bad "certificate EXPIRED ($end)";
    elif (( days < 14 )); then warn "certificate expires in $days days ($end) — check certbot renewal";
    else ok "certificate valid for $days more days"; fi
  fi
fi

# ----------------------------------------------------------------- nginx
if [[ -z "$REMOTE" && -d /etc/nginx/sites-enabled ]]; then
  echo ""
  echo "Host nginx"
  domain="$(env_get "$ROOT_DIR/.env.prod" APP_DOMAIN)"
  if [[ -n "$domain" && -e "/etc/nginx/sites-enabled/${domain}.conf" ]]; then
    ok "vhost for ${domain} is enabled"
  else
    warn "no nginx vhost for this app yet (run: make ssl)"
  fi
fi

# ----------------------------------------------------------------- summary
echo ""
echo "=============================="
if [[ $failures -gt 0 ]]; then
  echo "${RED}$failures failed${NC}, $warnings warning(s)"
  exit 1
fi
echo "${GREEN}All required checks passed${NC}, $warnings warning(s)"
