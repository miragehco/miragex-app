#!/usr/bin/env bash
set -euo pipefail

# Launch Mirage-X Desk on Linux (GTK3 + WebKit2 native window when available, or browser fallback).
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
DESK_BIN="${ROOT_DIR}/dist/miragex-desk"
CFG_PATH="${1:-${SCRIPT_DIR}/config.yaml}"
CTL_ADDR="${MIRAGEX_CTL:-127.0.0.1:19097}"

if [[ ! -f "${CFG_PATH}" ]]; then
  cp "${SCRIPT_DIR}/config.example.yaml" "${CFG_PATH}"
fi

if [[ ! -x "${DESK_BIN}" ]]; then
  echo "Building Mirage-X Desk first (dist/miragex-desk not found)..."
  bash "${ROOT_DIR}/scripts/build-desktop.sh"
fi

unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY ALL_PROXY all_proxy
export WEBKIT_DISABLE_DMABUF_RENDERER="${WEBKIT_DISABLE_DMABUF_RENDERER:-1}"

if python3 -c "import gi; gi.require_version('Gtk', '3.0'); gi.require_version('WebKit2', '4.1')" 2>/dev/null; then
  exec python3 "${SCRIPT_DIR}/miragex-desk.py" \
    --core "${DESK_BIN}" \
    --config "${CFG_PATH}" \
    --ctl "${CTL_ADDR}"
else
  echo "[Mirage-X Desk] GTK3/WebKit2 not installed; starting embedded Web UI at http://${CTL_ADDR}/"
  exec "${DESK_BIN}" -f "${CFG_PATH}" -ext-ctl "${CTL_ADDR}"
fi
