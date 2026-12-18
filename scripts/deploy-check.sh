#!/usr/bin/env bash
# Pre-flight checks to run before deploying Carbon Ledger to a server.
#
#   make deploy-check
#
# Catches the mistakes that are cheap to find here and expensive to find in
# production: secrets committed to the repository, a weak admin password, code
# that does not compile or pass its tests, stale data files.

set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR" || exit 1
# shellcheck disable=SC1091
source scripts/lib.sh

GREEN=$'\033[0;32m'; RED=$'\033[0;31m'; YELLOW=$'\033[1;33m'; NC=$'\033[0m'

errors=0
warnings=0

ok()   { echo "  ${GREEN}[OK]${NC}    $1"; }
bad()  { echo "  ${RED}[BLOCK]${NC} $1"; errors=$((errors + 1)); }
warn() { echo "  ${YELLOW}[WARN]${NC}  $1"; warnings=$((warnings + 1)); }

in_git=0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 && in_git=1

echo ""
echo "Carbon Ledger deploy pre-flight"
echo "==============================="

# ---------------------------------------------------------------- secrets
echo ""
echo "1. Secrets"

if (( in_git )); then
  if git ls-files --error-unmatch .env.prod >/dev/null 2>&1; then
    bad ".env.prod is tracked by git — it contains the admin password (fix: git rm --cached .env.prod)"
  else
    ok ".env.prod is not tracked"
  fi
else
  ok "not a git checkout; skipping tracked-file checks"
fi

if [[ -f .env.prod ]]; then
  pw="$(env_get .env.prod ADMIN_PASSWORD)"
  if [[ -z "$pw" || "$pw" == "CHANGE_ME" ]]; then
    bad "ADMIN_PASSWORD in .env.prod is unset or still CHANGE_ME"
  elif (( ${#pw} < 12 )); then
    warn "ADMIN_PASSWORD is shorter than 12 characters"
  else
    ok "ADMIN_PASSWORD is set"
  fi
  [[ "$(env_get .env.prod SESSION_SECRET)" == "CHANGE_ME" ]] && bad "SESSION_SECRET is still CHANGE_ME"
else
  ok "no .env.prod yet (bootstrap-vps.sh creates it with generated secrets)"
fi

# ------------------------------------------------------------------ code
echo ""
echo "2. Server (Go)"
if command -v go >/dev/null 2>&1; then
  if (cd server && go vet ./... >/dev/null 2>&1); then ok "go vet is clean"; else bad "go vet reports problems (cd server && go vet ./...)"; fi
  if (cd server && go test ./... >/dev/null 2>&1); then ok "server tests pass"; else bad "server tests FAIL (cd server && go test ./...)"; fi
else
  warn "go is not installed here; skipped vet/test (the Docker build compiles it anyway)"
fi

echo ""
echo "3. Web app"
if command -v npm >/dev/null 2>&1 && [[ -d web/node_modules ]]; then
  if (cd web && npx tsc --noEmit >/dev/null 2>&1); then ok "TypeScript type-check passes"; else bad "TypeScript errors (cd web && npm run typecheck)"; fi
  if (cd web && npx vitest run >/dev/null 2>&1); then ok "web unit tests pass"; else bad "web unit tests FAIL (cd web && npm test)"; fi
else
  warn "web/node_modules missing; skipped type-check and tests (run: cd web && npm ci)"
fi

if command -v docker >/dev/null 2>&1 && [[ -f .env.prod ]]; then
  if docker compose --env-file .env.prod -f docker-compose.prod.yml config >/dev/null 2>&1; then
    ok "docker-compose.prod.yml is valid"
  else
    bad "docker-compose.prod.yml does not validate"
  fi
fi

# ------------------------------------------------------------------- data
echo ""
echo "4. Data"
for f in meta insights world groups panel trajectories; do
  [[ -s "web/public/data/${f}.json" ]] || bad "web/public/data/${f}.json is missing (run: make data)"
done
[[ $errors -eq 0 ]] && ok "all six data files are present"
if command -v python3 >/dev/null 2>&1 || command -v python >/dev/null 2>&1; then
  PY="$(command -v python3 || command -v python)"
  if "$PY" -m unittest discover -s preprocessing/tests -t . >/dev/null 2>&1; then ok "preprocessing tests pass"; else bad "preprocessing tests FAIL"; fi
fi

# ----------------------------------------------------------------- hygiene
echo ""
echo "5. Repository hygiene"
if (( in_git )); then
  if [[ -n "$(git status --porcelain 2>/dev/null)" ]]; then
    warn "uncommitted changes — a deploy copies the working tree, not the last commit"
  else
    ok "working tree is clean"
  fi
fi
if [[ -f .gitignore ]] && grep -q '^\.env\.prod$' .gitignore; then ok ".env.prod is git-ignored"; else warn ".gitignore does not list .env.prod"; fi

# ----------------------------------------------------------------- summary
echo ""
echo "==============================="
if (( errors > 0 )); then
  echo "${RED}$errors blocker(s)${NC}, $warnings warning(s) — do not deploy yet"
  exit 1
fi
echo "${GREEN}No blockers${NC}, $warnings warning(s)"
echo ""
echo "Next:"
echo "  from your own machine:   ./scripts/deploy-remote.sh root@YOUR_VPS -p 22"
echo "  or on the server itself: DOMAIN=... LETSENCRYPT_EMAIL=... ./scripts/bootstrap-vps.sh"
