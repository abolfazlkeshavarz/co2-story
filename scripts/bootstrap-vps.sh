#!/usr/bin/env bash
#
# Full zero-to-deployed setup on a brand-new Ubuntu/Debian VPS: installs
# Docker, creates .env.prod (with a generated admin password), builds and
# starts the container, and configures this server's nginx + an SSL
# certificate — all in one run.
#
# This app runs fine alongside OTHER projects on the same VPS, each on its
# own (sub)domain: only this project's Docker container is installed by this
# script, and the SSL/reverse-proxy step (make ssl) reuses the host's single
# nginx + certbot rather than trying to own port 443 itself — see
# scripts/deploy-host-nginx.sh. If nginx/certbot are already installed for
# another project, this leaves them and every other project's config alone.
#
# Usage (from the project root, after copying/cloning it to the server):
#   ./scripts/bootstrap-vps.sh
#
# You can supply the domain and email up front so nothing is prompted:
#   DOMAIN=ledger.geekliam.space LETSENCRYPT_EMAIL=you@example.com ./scripts/bootstrap-vps.sh
#
# If this is not the first project on this VPS, a free local port is picked
# automatically (default start: 8090). To choose one yourself:
#   APP_HTTP_PORT=8095 ./scripts/bootstrap-vps.sh
#
# To choose the admin password instead of getting a generated one:
#   ADMIN_PASSWORD='something long' ./scripts/bootstrap-vps.sh
#
# Safe to re-run: an existing .env.prod, certificate and data volume are kept.
set -euo pipefail

cd "$(dirname "$0")/.."

# shellcheck disable=SC1091
source scripts/lib.sh

# ------------------------------------------------------------- elevate to root
if [[ "$(id -u)" != "0" ]]; then
  echo "==> Root access is required to install Docker; re-running with sudo"
  exec sudo -E bash "$0" "$@"
fi

REAL_USER="${SUDO_USER:-root}"

if ! command -v apt-get >/dev/null 2>&1; then
  echo "This script is written only for Ubuntu/Debian (apt)." >&2
  exit 1
fi

# --------------------------------------------------------- base packages
echo "==> Installing base packages"
apt-get update
apt-get install -y --no-install-recommends \
  ca-certificates curl gnupg make openssl git

# --------------------------------------------------------------- Docker Engine
if ! command -v docker >/dev/null 2>&1; then
  echo "==> Installing Docker Engine"
  # shellcheck disable=SC1091
  . /etc/os-release
  DOCKER_DISTRO="$ID"
  [[ "$DOCKER_DISTRO" == "ubuntu" || "$DOCKER_DISTRO" == "debian" ]] || DOCKER_DISTRO="${ID_LIKE%% *}"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/${DOCKER_DISTRO}/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${DOCKER_DISTRO} ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
  echo "    Docker installed."
else
  echo "==> Docker is already installed"
fi

if [[ "$REAL_USER" != "root" ]] && ! id -nG "$REAL_USER" | grep -qw docker; then
  echo "==> Adding user $REAL_USER to the docker group"
  usermod -aG docker "$REAL_USER"
  echo "    Note: you must log out/in again to run docker without sudo."
fi

# --------------------------------------------------------------- domain and email
# On a re-run, reuse what the first run saved instead of asking again.
DOMAIN="${DOMAIN:-$(env_get .env.prod APP_DOMAIN)}"
LETSENCRYPT_EMAIL="${LETSENCRYPT_EMAIL:-$(env_get .env.prod LETSENCRYPT_EMAIL)}"

if [[ -z "${DOMAIN:-}" ]]; then
  read -r -p "Domain whose A record points to this server's IP [ledger.geekliam.space]: " DOMAIN
  DOMAIN="${DOMAIN:-ledger.geekliam.space}"
fi
if [[ -z "${LETSENCRYPT_EMAIL:-}" ]]; then
  read -r -p "Email for Let's Encrypt expiry warnings: " LETSENCRYPT_EMAIL
fi
: "${DOMAIN:?DOMAIN is required}"
: "${LETSENCRYPT_EMAIL:?LETSENCRYPT_EMAIL is required}"

if [[ -z "${APP_HTTP_PORT:-}" ]]; then
  APP_HTTP_PORT="$(env_get .env.prod HTTP_PORT)"
fi
if [[ -z "${APP_HTTP_PORT:-}" ]]; then
  # Pick the first free loopback port automatically instead of making the
  # operator guess one — the container only needs a private port for the
  # host nginx to proxy to (see scripts/deploy-host-nginx.sh).
  APP_HTTP_PORT="$(find_free_port 8090)"
  if [[ -d /etc/nginx || -x /usr/sbin/nginx ]]; then
    echo ""
    echo "nginx is already on this server (another project is likely deployed"
    echo "here). This app will publish its local port on 127.0.0.1:${APP_HTTP_PORT}"
    echo "(auto-picked as free). Press Enter to accept, or type another number:"
    read -r -p "Local port for this app [${APP_HTTP_PORT}]: " reply
    APP_HTTP_PORT="${reply:-$APP_HTTP_PORT}"
  fi
fi

# ------------------------------------------------------------------- .env.prod
echo "==> Creating .env.prod"
NEW_PASSWORD=""
if [[ ! -f .env.prod ]]; then
  cp .env.prod.example .env.prod

  NEW_PASSWORD="${ADMIN_PASSWORD:-$(rand_secret 12)}"
  SESSION_SECRET="$(rand_secret 48)"

  sed -i \
    -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=${NEW_PASSWORD}|" \
    -e "s|^SESSION_SECRET=.*|SESSION_SECRET=${SESSION_SECRET}|" \
    -e "s|^HTTP_PORT=.*|HTTP_PORT=${APP_HTTP_PORT}|" \
    -e "s|^APP_DOMAIN=.*|APP_DOMAIN=${DOMAIN}|" \
    -e "s|^PUBLIC_URL=.*|PUBLIC_URL=https://${DOMAIN}|" \
    -e "s|^LETSENCRYPT_EMAIL=.*|LETSENCRYPT_EMAIL=${LETSENCRYPT_EMAIL}|" \
    .env.prod

  echo "    Generated a fresh admin password and session secret."
else
  echo "    .env.prod already exists — leaving it as is."
fi

if [[ "$REAL_USER" != "root" ]]; then
  chown "$REAL_USER":"$REAL_USER" .env.prod
fi
chmod 600 .env.prod

load_env .env.prod

# --------------------------------------------------------------- image
#
# If the image is already here — loaded from a tarball built on a bigger
# machine (scripts/load-images.sh) — don't rebuild it.
if docker image inspect "carbon-ledger:${VERSION:-latest}" >/dev/null 2>&1; then
  echo "==> Prebuilt image found; skipping the build"
else
  echo "==> Building the image (takes a minute or two the first time)"
  echo "    If the server cannot reach Docker Hub, build elsewhere instead:"
  echo "    ./scripts/build-images.sh, then scp + ./scripts/load-images.sh"
  make prod-build
fi

# ----------------------------------------------------------------- bring up
echo "==> Starting the stack"
make prod-up

echo "==> Obtaining SSL certificate and configuring host nginx"
make ssl

echo ""
echo "================================================================"
echo " Carbon Ledger is up:  https://${DOMAIN}"
echo "================================================================"
if [[ -n "$NEW_PASSWORD" ]]; then
  echo " Admin password:  ${NEW_PASSWORD}   (sign in at https://${DOMAIN}/#/admin)"
  echo " (saved in .env.prod on this server; change it there, then: make prod-up)"
else
  echo " Admin password: unchanged (see ADMIN_PASSWORD in .env.prod)"
fi
echo ""
echo " Check it with:  make deploy-health HOST=https://${DOMAIN}"
