#!/usr/bin/env bash
#
# Starts the production image in a throw-away container and checks it end to end:
# health, the site, security headers, the live-data collector (which needs the CA
# certificates inside the image), the admin login and the admin CLI. The container
# is stopped and removed afterwards. Nothing on the host is touched except one free
# local port.
#
#   make docker-test                    uses carbon-ledger:latest
#   make docker-test VERSION=1.2.0
#   NO_LIVE=1 make docker-test          skip the live-data checks (no internet)
set -uo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
# shellcheck disable=SC1091
source scripts/lib.sh

IMAGE="carbon-ledger:${VERSION:-latest}"
NAME="carbon-ledger-test-$$"
PORT="$(find_free_port 18080)"
PASSWORD="test-password-$$-ok"

GREEN=$'\033[0;32m'; RED=$'\033[0;31m'; NC=$'\033[0m'
failed=0
pass() { echo "  ${GREEN}[PASS]${NC} $1"; }
fail() { echo "  ${RED}[FAIL]${NC} $1"; failed=$((failed + 1)); }

command -v docker >/dev/null 2>&1 || { echo "docker is required." >&2; exit 2; }
docker image inspect "$IMAGE" >/dev/null 2>&1 || { echo "Image $IMAGE not found. Build it first: make images-bundle" >&2; exit 2; }

cleanup() { docker stop "$NAME" >/dev/null 2>&1; docker container rm "$NAME" >/dev/null 2>&1; true; }
trap cleanup EXIT

echo "Image test: $IMAGE ($(docker image inspect "$IMAGE" --format '{{.Architecture}}'), port $PORT)"
live=true; [[ -n "${NO_LIVE:-}" ]] && live=false
docker run -d --name "$NAME" -p "127.0.0.1:${PORT}:8080" \
  -e ADMIN_PASSWORD="$PASSWORD" -e SESSION_SECRET="test-secret-$$-0123456789abcdef" \
  -e LIVE_ENABLED="$live" "$IMAGE" >/dev/null \
  || { echo "could not start the container" >&2; exit 2; }

BASE="http://127.0.0.1:${PORT}"
code() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$@" 2>/dev/null; }

for _ in $(seq 1 30); do
  [[ "$(code "$BASE/health")" == "200" ]] && break
  sleep 1
done

admin() { ADMIN_PASSWORD="$PASSWORD" API_URL="$BASE" bash scripts/admin.sh "$@"; }

[[ "$(code "$BASE/health")" == "200" ]] && pass "/health answers 200" || fail "/health"
[[ "$(code "$BASE/")" == "200" ]] && pass "the site is served" || fail "site /"
[[ "$(code "$BASE/phase-1.html")" == "200" && "$(code "$BASE/phase-4.html")" == "200" ]] \
  && pass "every phase has its own page" || fail "phase pages missing (single-page build?)"
curl -sI --max-time 10 "$BASE/" | tr -d '\r' | grep -qi '^content-security-policy:' \
  && pass "security headers are set" || fail "no Content-Security-Policy header"
[[ "$(code -X POST "$BASE/api/admin/live/refresh")" == "401" ]] \
  && pass "anonymous admin action is refused (401)" || fail "admin action without login"

if [[ -z "${NO_LIVE:-}" ]]; then
  admin live-refresh >/dev/null 2>&1
  out="$(admin live 2>/dev/null)"
  if grep -q '"co2_points": [1-9]' <<<"$out"; then pass "live CO2 collected (certificates are in the image)"
  else fail "live CO2 not collected: $(docker logs "$NAME" 2>&1 | grep -i 'x509\|live' | tail -2)"; fi
  grep -q '"grid_points": [1-9]' <<<"$out" && pass "live grid data collected" || fail "live grid data not collected"
fi

admin releases >/dev/null 2>&1 && pass "admin CLI signs in and lists releases" || fail "admin CLI"
if ADMIN_PASSWORD="wrong-password-123" API_URL="$BASE" bash scripts/admin.sh releases >/dev/null 2>&1; then
  fail "a wrong password was accepted"
else
  pass "a wrong password is rejected"
fi

echo ""
if (( failed > 0 )); then echo "${RED}${failed} check(s) failed${NC}"; exit 1; fi
echo "${GREEN}Image test passed${NC}"
