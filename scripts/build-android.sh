#!/usr/bin/env bash
set -euo pipefail

# Build Mirage-X Android ARM64 APK:
#   1. Builds the React mobile Dock Web UI into cmd/miragex-desk/dist
#   2. Cross-compiles cmd/miragex-desk (embedded UI + gVisor TCP/UDP TUN + MX-Morph v2) as libmiragexcore.so
#   3. Invokes Gradle to assemble the signed Android APK
#
# Requires: Go 1.27+, Node 20+/pnpm, JDK 17+, Android SDK (API 35), and Gradle 8.11+

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${MIRAGEX_VERSION:-v1.1.0}"
LDFLAGS="-s -w -X github.com/miragehco/miragex-core/core/api.CoreVersion=${VERSION}-miragex-core"
JNI_DIR="${ROOT_DIR}/android/app/src/main/jniLibs/arm64-v8a"
OUT_DIR="${ROOT_DIR}/dist"

echo "=== [1/3] Building Responsive Mobile Web UI ==="
bash "${ROOT_DIR}/scripts/build-web.sh"

echo "=== [2/3] Compiling Embedded Android ARM64 Core (libmiragexcore.so) ==="
mkdir -p "${JNI_DIR}" "${OUT_DIR}"
cd "${ROOT_DIR}"
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath -ldflags="${LDFLAGS}" \
  -o "${JNI_DIR}/libmiragexcore.so" ./cmd/miragex-desk
chmod 0755 "${JNI_DIR}/libmiragexcore.so"
ls -lh "${JNI_DIR}/libmiragexcore.so"

echo "=== [3/3] Assembling Android APK via Gradle ==="
cd "${ROOT_DIR}/android"
GRADLE_BIN="${GRADLE_BIN:-$(command -v gradle || true)}"
if [[ -z "${GRADLE_BIN}" ]]; then
  echo "Error: gradle not found on PATH. Install Gradle 8.11+ or build via GitHub Actions." >&2
  exit 1
fi

if [[ -n "${ANDROID_KEYSTORE_PATH:-}" && -f "${ANDROID_KEYSTORE_PATH}" ]]; then
  MIRAGEX_VERSION="${VERSION}" "${GRADLE_BIN}" assembleRelease --no-daemon
  cp app/build/outputs/apk/release/app-release.apk "${OUT_DIR}/MirageX-Android-${VERSION}-arm64.apk"
else
  MIRAGEX_VERSION="${VERSION}" "${GRADLE_BIN}" assembleDebug --no-daemon
  cp app/build/outputs/apk/debug/app-debug.apk "${OUT_DIR}/MirageX-Android-${VERSION}-arm64-debug.apk"
fi
ls -lh "${OUT_DIR}"/*.apk
