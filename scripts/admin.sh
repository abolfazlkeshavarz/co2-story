#!/usr/bin/env bash
#
# Command-line client for the server's admin API. Signs in with the admin
# password, runs one command and signs out. The production image has no shell,
# so this talks to the API over HTTP instead of running inside the container.
#
#   scripts/admin.sh status              what the server reports (version, active release)
#   scripts/admin.sh releases            list releases
#   scripts/admin.sh activate <id>       make a release live (rollback)
#   scripts/admin.sh delete <id>         delete an inactive release
#   scripts/admin.sh live                live-data collector status (sources, last check, errors)
#   scripts/admin.sh live-refresh        fetch the live sources now
#
# Which server: API_URL, or automatically
#   * the production stack on this machine, if .env.prod exists (127.0.0.1:HTTP_PORT), or
#   * the development server (make run) on http://127.0.0.1:8080 with password devpassword.
# The password comes from ADMIN_PASSWORD or .env.prod.
#
# Normally invoked through the Makefile: make admin-releases
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
# shellcheck disable=SC1091
source scripts/lib.sh

cmd="${1:-}"
arg="${2:-}"
usage() { sed -n '2,/^set -euo/p' "$0" | sed 's/^# \{0,1\}//' | head -n -1; }
[[ -n "$cmd" && "$cmd" != "-h" && "$cmd" != "--help" ]] || { usage; exit 1; }

if [[ -z "${API_URL:-}" ]]; then
  if [[ -f .env.prod ]]; then
    API_URL="http://127.0.0.1:$(env_get .env.prod HTTP_PORT)"
    API_URL="${API_URL%:}"; [[ "$API_URL" == "http://127.0.0.1" ]] && API_URL="http://127.0.0.1:8090"
  else
    API_URL="http://127.0.0.1:8080"
  fi
fi
API_URL="${API_URL%/}"
PASSWORD="${ADMIN_PASSWORD:-$(env_get .env.prod ADMIN_PASSWORD)}"
PASSWORD="${PASSWORD:-devpassword}"

PY="$(command -v python3 || command -v python || true)"
pretty() { if [[ -n "$PY" ]]; then "$PY" -m json.tool; else cat; fi; }

jar="$(mktemp)"
trap 'rm -f "$jar"' EXIT
code_and_body() { curl -sS --max-time 90 -w $'\n%{http_code}' -b "$jar" -H "Origin: ${API_URL}" "$@"; }

# public commands need no sign-in
if [[ "$cmd" == "status" ]]; then
  curl -sS --max-time 15 "$API_URL/api/status" | pretty
  exit 0
fi

resp="$(curl -sS --max-time 15 -c "$jar" -X POST -H 'Content-Type: application/json' -H "Origin: ${API_URL}" \
  -d "{\"password\":\"${PASSWORD}\"}" -w $'\n%{http_code}' "$API_URL/api/admin/login" 2>/dev/null || printf '\n000')"
status="${resp##*$'\n'}"
if [[ "$status" != "200" ]]; then
  echo "Sign-in failed (HTTP ${status}) at ${API_URL}." >&2
  [[ "$status" == "000" ]] && echo "The server is not reachable. Start it (make run, or make prod-up) or set API_URL." >&2
  [[ "$status" == "401" ]] && echo "Wrong password: set ADMIN_PASSWORD or check .env.prod." >&2
  [[ "$status" == "429" ]] && echo "Too many failed sign-ins from this address; wait 15 minutes." >&2
  exit 1
fi

run() {  # run METHOD PATH [json-body]
  local out body code
  if [[ -n "${3:-}" ]]; then
    out="$(code_and_body -X "$1" -H 'Content-Type: application/json' -d "$3" "$API_URL$2")"
  else
    out="$(code_and_body -X "$1" "$API_URL$2")"
  fi
  code="${out##*$'\n'}"; body="${out%$'\n'*}"
  if [[ "$code" =~ ^2 ]]; then printf '%s' "$body" | pretty; else echo "HTTP ${code}: ${body}" >&2; return 1; fi
}

case "$cmd" in
  releases)      run GET /api/admin/releases ;;
  activate)      [[ -n "$arg" ]] || { echo "usage: admin.sh activate <release id>" >&2; exit 1; }
                 run POST /api/admin/activate "{\"id\":\"${arg}\"}" ;;
  delete)        [[ -n "$arg" ]] || { echo "usage: admin.sh delete <release id>" >&2; exit 1; }
                 run DELETE "/api/admin/releases/${arg}" ;;
  live)          data="$(run GET /api/live)" || exit 1
                 if [[ -n "$PY" ]]; then
                   "$PY" -c 'import json,sys; d=json.load(sys.stdin); print(json.dumps({"mode":d.get("mode"),"status":d.get("status"),"co2_points":len((d.get("co2") or {}).get("monthly",[])),"grid_points":len((d.get("grid") or {}).get("points",[]))},indent=2))' <<<"$data"
                 else printf '%s\n' "$data"; fi ;;
  live-refresh)  run POST /api/admin/live/refresh ;;
  *)             echo "Unknown command: ${cmd}" >&2; usage; exit 1 ;;
esac
curl -sS --max-time 10 -b "$jar" -X POST -H "Origin: ${API_URL}" "$API_URL/api/admin/logout" >/dev/null 2>&1 || true
