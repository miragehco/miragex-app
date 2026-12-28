#!/usr/bin/env bash
set -euo pipefail

# Start Vite hot-reload dev server (http://127.0.0.1:5179) proxying API requests to miragex-core (127.0.0.1:19097).
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}/web"

if [[ ! -d node_modules ]]; then
  pnpm install --frozen-lockfile
fi
echo "Starting Mirage-X Desk UI dev server on http://127.0.0.1:5179 (expects miragex-core API on 127.0.0.1:19097)..."
exec pnpm dev
