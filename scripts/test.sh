#!/usr/bin/env bash
set -euo pipefail

# Verify frontend TypeScript compilation, Vite production bundle, and Go desktop launcher cross-compilation.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "=== [1/3] Frontend TypeScript & Vite build ==="
bash "${ROOT_DIR}/scripts/build-web.sh"

echo "=== [2/3] Go vet (native + Windows GUI target) ==="
cd "${ROOT_DIR}"
go vet ./...
GOOS=windows GOARCH=amd64 go vet ./...

echo "=== [3/3] Compile verification (Linux + Windows GUI .exe) ==="
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT
CGO_ENABLED=0 go build -trimpath -o "${TMP_DIR}/miragex-desk" ./cmd/miragex-desk
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w -H=windowsgui" -o "${TMP_DIR}/MirageX-Desk.exe" ./cmd/miragex-desk

echo "All Mirage-X App checks passed!"
