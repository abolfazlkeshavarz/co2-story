#!/usr/bin/env bash
#
# Builds the site + server image HERE (a development machine) and packs it into a
# tarball to carry to the VPS, so the server never has to build anything or
# pull the Node and Go base images.
#
# Why this exists: some servers (small VPSes, or ones with restricted access
# to Docker Hub) are painful to build on. Build where the resources and the
# network are, ship the result. The image is only a few MB: one static Go binary plus the built site.
#
# Usage (on your own machine, from the project root):
#   ./scripts/build-images.sh
#   make images-bundle
#
# Options (environment variables):
#   PLATFORM=linux/arm64          target architecture, if the server is not x86-64
#   VERSION=1.2.0                 image tag (default: latest)
#   OUT=path/to/file.tar.gz       where to write the bundle
#   GO_IMAGE=...                  Go builder image (e.g. a registry mirror)
set -euo pipefail

cd "$(dirname "$0")/.."

PLATFORM="${PLATFORM:-linux/amd64}"
VERSION="${VERSION:-latest}"
OUT="${OUT:-dist/carbon-ledger-image.tar.gz}"
IMG="carbon-ledger:${VERSION}"

BUILD_ARGS=()
[[ -n "${GO_IMAGE:-}" ]] && BUILD_ARGS+=(--build-arg "GO_IMAGE=${GO_IMAGE}")

echo "==> Building ${IMG} for ${PLATFORM}"
DOCKER_DEFAULT_PLATFORM="$PLATFORM" docker build \
  -t "$IMG" \
  -f Dockerfile \
  "${BUILD_ARGS[@]}" \
  .

echo ""
echo "==> Verifying the built image really is ${PLATFORM}"
# A mismatch here does not fail the build; it produces an image that loads fine
# on the server and then dies at startup with a bare "exec format error" — a
# confusing symptom to debug remotely. Cheaper to catch it now.
want_os="${PLATFORM%%/*}"
want_arch="${PLATFORM##*/}"
got="$(docker image inspect "$IMG" --format '{{.Os}}/{{.Architecture}}')"
if [[ "$got" != "${want_os}/${want_arch}" ]]; then
  echo "Error: ${IMG} is ${got}, but ${PLATFORM} was requested." >&2
  echo "       Loading this on the server would fail at runtime with" >&2
  echo "       \"exec format error\". Check your Docker buildx setup." >&2
  exit 1
fi
echo "    ${IMG}: ${got}"

echo ""
echo "==> Packing into ${OUT}"
mkdir -p "$(dirname "$OUT")"
docker save "$IMG" | gzip -1 > "$OUT"

size="$(du -h "$OUT" | cut -f1)"
echo ""
echo "================================================================"
echo " Built: ${size}  ->  ${OUT}"
echo "================================================================"
echo ""
echo "Next, copy it to the server and load it there:"
echo ""
echo "  scp -P <ssh-port> ${OUT} <user>@<server>:/opt/carbon-ledger/"
echo "  ssh -p <ssh-port> <user>@<server>"
echo "  cd /opt/carbon-ledger && ./scripts/load-images.sh"
