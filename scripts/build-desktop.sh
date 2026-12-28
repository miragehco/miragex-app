#!/usr/bin/env bash
set -euo pipefail

# Build complete Mirage-X Desk desktop binaries (embeds compiled React Web UI + miragex-core).
# Usage:
#   ./scripts/build-desktop.sh          # build native binary into ./dist/miragex-desk
#   ./scripts/build-desktop.sh --all    # build Linux amd64/arm64, macOS arm64, and Windows GUI .exe

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${MIRAGEX_VERSION:-v1.1.0}"
OUT_DIR="${ROOT_DIR}/dist"
LDFLAGS="-s -w -X github.com/miragehco/miragex-core/core/api.CoreVersion=${VERSION}-miragex-core"
LDFLAGS_WIN="${LDFLAGS} -H=windowsgui"

bash "${ROOT_DIR}/scripts/build-web.sh"

mkdir -p "${OUT_DIR}"
cd "${ROOT_DIR}"

if [[ "${1:-}" == "--all" ]]; then
  echo "Cross-compiling Mirage-X Desk (${VERSION}) for Windows, Linux, and macOS..."
  CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="${LDFLAGS_WIN}" -o "${OUT_DIR}/MirageX-Desk-windows-amd64.exe" ./cmd/miragex-desk
  CGO_ENABLED=0 GOOS=linux   GOARCH=amd64 go build -trimpath -ldflags="${LDFLAGS}"     -o "${OUT_DIR}/miragex-desk-linux-amd64" ./cmd/miragex-desk
  CGO_ENABLED=0 GOOS=linux   GOARCH=arm64 go build -trimpath -ldflags="${LDFLAGS}"     -o "${OUT_DIR}/miragex-desk-linux-arm64" ./cmd/miragex-desk
  CGO_ENABLED=0 GOOS=darwin  GOARCH=arm64 go build -trimpath -ldflags="${LDFLAGS}"     -o "${OUT_DIR}/miragex-desk-darwin-arm64" ./cmd/miragex-desk
  ls -lh "${OUT_DIR}"
else
  echo "Building native Mirage-X Desk (${VERSION})..."
  CGO_ENABLED=0 go build -trimpath -ldflags="${LDFLAGS}" -o "${OUT_DIR}/miragex-desk" ./cmd/miragex-desk
  ls -lh "${OUT_DIR}/miragex-desk"
fi
