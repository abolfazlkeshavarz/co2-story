#!/usr/bin/env bash
# End-to-end smoke test against a running Carbon Ledger server.
#
#   make run                                   # in one terminal (password: devpassword)
#   ADMIN_PASSWORD=devpassword make smoke      # in another
#
#   API_URL=https://ledger.geekliam.space ADMIN_PASSWORD=... make smoke   # a deployed server
#
# Checks the website, the security headers, the admin authorisation rules and,
# most importantly, that a release bundle with a WRONG checksum is refused.
# It never installs a release, so it is safe to run against production.
# Exits non-zero on any failure, so it works as a deploy gate.
#
# Optional: SMOKE_RATELIMIT=1 also hammers the login endpoint to prove it is
# throttled. Off by default because it locks YOUR IP out of the admin login
# for 15 minutes.

set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck disable=SC1091
source "$ROOT_DIR/scripts/lib.sh"

API_URL="${API_URL:-http://127.0.0.1:8080}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-$(env_get "$ROOT_DIR/.env.prod" ADMIN_PASSWORD)}"

if [[ -z "$ADMIN_PASSWORD" ]]; then
  echo "ADMIN_PASSWORD is required (env var, or present in .env.prod)." >&2
  exit 2
fi

GREEN=$'\033[0;32m'; RED=$'\033[0;31m'; YELLOW=$'\033[1;33m'; NC=$'\033[0m'
passed=0
failed=0

pass() { echo "  ${GREEN}[PASS]${NC} $1"; passed=$((passed + 1)); }
fail() { echo "  ${RED}[FAIL]${NC} $1"; failed=$((failed + 1)); }
info() { echo "  ${YELLOW}[..]${NC}   $1"; }
expect_status() {
  if [[ "$2" == "$3" ]]; then pass "$1 (HTTP $3)"; else fail "$1 — expected HTTP $2, got $3"; fi
}
code_of() { curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "$@" 2>/dev/null || echo 000; }

WORK="$(mktemp -d)"
JAR="$WORK/jar"
trap 'rm -rf "$WORK"' EXIT

echo ""
echo "Carbon Ledger smoke test"
echo "========================"
echo "Target: $API_URL"

# ------------------------------------------------------------- reachability
echo ""
echo "1. Website"
expect_status "GET /health" 200 "$(code_of "$API_URL/health")"
expect_status "home page served" 200 "$(code_of "$API_URL/")"
expect_status "data file served" 200 "$(code_of "$API_URL/data/meta.json")"
expect_status "internal release.json hidden" 404 "$(code_of "$API_URL/release.json")"

hdrs=$(curl -sS -D - -o /dev/null --max-time 10 "$API_URL/" 2>/dev/null | tr -d '\r')
if grep -qi '^x-content-type-options: nosniff' <<<"$hdrs" && grep -qi '^content-security-policy:' <<<"$hdrs"; then
  pass "security headers present"
else
  fail "security headers missing"
fi

body=$(curl -sS --max-time 10 "$API_URL/api/status" 2>/dev/null)
if grep -q '"selfHosted":true' <<<"$body"; then pass "/api/status identifies the self-hosted server"; else fail "/api/status unexpected: $body"; fi

# ----------------------------------------------------------- authentication
echo ""
echo "2. Admin authentication"
expect_status "live data endpoint answers" 200 "$(code_of "$API_URL/api/live")"
expect_status "anonymous release list rejected" 401 "$(code_of "$API_URL/api/admin/releases")"
expect_status "forged session cookie rejected" 401 "$(code_of -H 'Cookie: cl_session=9999999999.forged' "$API_URL/api/admin/releases")"
expect_status "wrong password rejected" 401 "$(code_of -X POST -H 'Content-Type: application/json' -d '{"password":"definitely-wrong"}' "$API_URL/api/admin/login")"
expect_status "correct password accepted" 200 "$(code_of -c "$JAR" -X POST -H 'Content-Type: application/json' -d "{\"password\":\"$ADMIN_PASSWORD\"}" "$API_URL/api/admin/login")"
if ! grep -q cl_session "$JAR"; then echo "${RED}No session cookie issued — cannot continue.${NC}"; exit 1; fi
expect_status "signed-in release list works" 200 "$(code_of -b "$JAR" "$API_URL/api/admin/releases")"
expect_status "cross-site request refused" 403 "$(code_of -b "$JAR" -X POST -H 'Origin: https://evil.example' -H 'Content-Type: application/json' -d '{"id":"x"}' "$API_URL/api/admin/activate")"

# ----------------------------------------------------------- bundle checksum
echo ""
echo "3. Release upload safeguards (nothing is installed)"
mkdir -p "$WORK/site"
echo '<!doctype html><title>smoke</title>' > "$WORK/site/index.html"
tar -C "$WORK/site" -czf "$WORK/bundle.tar.gz" .
real_sum="$(sha256sum "$WORK/bundle.tar.gz" | cut -d' ' -f1)"
wrong_sum="$(printf '0%.0s' $(seq 1 64))"

resp=$(curl -sS -b "$JAR" --max-time 30 -w $'\n%{http_code}' -F "sha256=$wrong_sum" -F "bundle=@$WORK/bundle.tar.gz" "$API_URL/api/admin/upload" 2>/dev/null || echo $'\n000')
expect_status "bundle with a WRONG checksum is refused" 422 "$(tail -n1 <<<"$resp")"
if grep -q "\"actual\":\"$real_sum\"" <<<"$resp"; then pass "server computed the true SHA-256"; else fail "server did not report the expected SHA-256"; fi

resp=$(curl -sS -b "$JAR" --max-time 30 -w $'\n%{http_code}' -F "bundle=@$WORK/bundle.tar.gz" "$API_URL/api/admin/upload" 2>/dev/null || echo $'\n000')
expect_status "bundle without any checksum is refused" 400 "$(tail -n1 <<<"$resp")"

expect_status "upload without a session is refused" 401 "$(code_of -F "sha256=$real_sum" -F "bundle=@$WORK/bundle.tar.gz" "$API_URL/api/admin/upload")"

# ------------------------------------------------------------ rate limiting
if [[ "${SMOKE_RATELIMIT:-0}" == "1" ]]; then
  echo ""
  echo "4. Login rate limiting"
  limited=0
  for _ in $(seq 1 12); do
    code=$(code_of -X POST -H 'Content-Type: application/json' -d '{"password":"wrong"}' "$API_URL/api/admin/login")
    [[ "$code" == "429" ]] && { limited=1; break; }
  done
  if [[ $limited == 1 ]]; then pass "repeated failed logins are throttled (429)"; else fail "12 failed logins were never throttled"; fi
else
  info "skipping the login rate-limit check (SMOKE_RATELIMIT=1 to run it)"
fi

# ----------------------------------------------------------------- summary
echo ""
echo "========================"
echo "Passed: ${GREEN}$passed${NC}   Failed: ${RED}$failed${NC}"
echo ""
if (( failed > 0 )); then
  echo "${RED}Smoke test FAILED${NC}"
  exit 1
fi
echo "${GREEN}Smoke test PASSED${NC}"
