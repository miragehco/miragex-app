#!/usr/bin/env bash
set -euo pipefail

# Build the React + Vite Mirage-X Desk UI into cmd/miragex-desk/dist
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}/web"

if [[ ! -x node_modules/.bin/vite ]]; then
  CI=true pnpm install --frozen-lockfile
fi
./node_modules/.bin/tsc -b
./node_modules/.bin/vite build
echo "Web UI built into cmd/miragex-desk/dist"
