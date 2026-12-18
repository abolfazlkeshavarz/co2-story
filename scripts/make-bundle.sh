#!/usr/bin/env bash
#
# Builds the website and packs it into a release bundle plus its SHA-256
# checksum. The same script runs in CI (release workflow) and on a developer
# machine, so a local bundle is byte-for-byte what a release would contain.
#
#   ./scripts/make-bundle.sh                # version from package.json
#   VERSION=1.2.0 ./scripts/make-bundle.sh
#
# Output (dist-bundle/):
#   carbon-ledger-site-<version>.tar.gz     upload this in the admin tab
#   carbon-ledger-site-<version>.tar.gz.sha256   `sha256sum` format
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION="${VERSION:-$(node -p "require('./web/package.json').version")}"
COMMIT="${GITHUB_SHA:-$(git rev-parse HEAD 2>/dev/null || echo local)}"
OUT_DIR="dist-bundle"
NAME="carbon-ledger-site-${VERSION}.tar.gz"

echo "==> Building web app ${VERSION} (${COMMIT:0:12})"
(
  cd web
  if [[ ! -d node_modules ]]; then npm ci --no-audit --no-fund; fi
  APP_VERSION="$VERSION" APP_COMMIT="$COMMIT" npm run build
)

echo "==> Packing ${OUT_DIR}/${NAME}"
rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"
# Sorted names, fixed owner and mtime from the commit: the archive does not
# depend on who builds it or when (the version.json inside carries the build time).
TAR_OPTS=(--sort=name --owner=0 --group=0 --numeric-owner)
if tar --version 2>/dev/null | grep -qi 'gnu tar'; then
  tar "${TAR_OPTS[@]}" -C web/dist -czf "${OUT_DIR}/${NAME}" .
else
  tar -C web/dist -czf "${OUT_DIR}/${NAME}" .
fi

(cd "$OUT_DIR" && sha256sum "$NAME" > "${NAME}.sha256")

echo ""
echo "================================================================"
echo " Bundle:   ${OUT_DIR}/${NAME}  ($(du -h "${OUT_DIR}/${NAME}" | cut -f1))"
echo " SHA-256:  $(cut -d' ' -f1 "${OUT_DIR}/${NAME}.sha256")"
echo "================================================================"
echo "Deploy it: open https://ledger.geekliam.space/#/admin, upload the .tar.gz and paste the SHA-256."
