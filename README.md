<div align="center">

# Mirage-X App (`Mirage-X Desk`)

**Modern Desktop & Mobile-Adaptive Client for Mirage-X**

[English](./README.md) · [简体中文](./README.zh-CN.md)

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38BDF8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Go](https://img.shields.io/badge/Go-1.24+-00ADD8?logo=go&logoColor=white)](https://go.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

</div>

---

## What Is Mirage-X App?

**Mirage-X App** (`Mirage-X Desk`) is the dedicated graphical client for the Mirage-X ecosystem. It embeds **[miragex-core](https://github.com/miragehco/miragex-core)** into a single lightweight binary — **no Electron bloat**, native system tray on Windows, and native GTK3/WebKit2 window on Linux.

### Mirage-X Repositories

| Repository | Role |
| :--- | :--- |
| **[miragex-core](https://github.com/miragehco/miragex-core)** | Four-layer protocol library & independent proxy kernel |
| **[miragex-server](https://github.com/miragehco/miragex-server)** | Multi-user exit server, Docker, systemd installer, and ops scripts |
| **[miragex-app](https://github.com/miragehco/miragex-app)** *(this repo)* | Responsive desktop & mobile UI, Windows standalone `.exe` & Linux GTK3/WebKit2 launcher |

---

## Interface Highlights

- **Desktop & Mobile Adaptive Layouts**:
  - **Desktop**: Clean single-column collapsible sidebar (icon-rail mode with stationary bottom-left toggle and `Ctrl+B` / `Cmd+B` shortcut) + fluid container-query auto-layout across every view.
  - **Mobile / Narrow Viewports**: Switches automatically to a floating bottom glass dock with thumb-friendly controls.
- **Tactile Spring Motion & Dark Mode**: Built with `motion/react` interruptible spring physics (`prefers-reduced-motion` aware) and automatic Light / Dark / System theme switching.
- **Full Mirage-X Control**:
  - Real-time throughput chart, active carrier age & byte budget progress, one-click SNI rotation, and node latency testing.
  - One-click **System Proxy** toggle (Windows Registry, Linux KDE `kioslaverc` + GNOME `gsettings`) and optional TUN mode.
  - Import nodes via `miragex://` share links or YAML, live connection inspector, Split DNS manager, routing rules viewer, and real-time logs.

---

## Prebuilt Downloads (No Build Required)

Download ready-to-run packages directly from **[GitHub Releases](https://github.com/miragehco/miragex-app/releases/latest)**:

| Platform | Package | How to Run |
| :--- | :--- | :--- |
| **Android (ARM64, Android 8.0+)** | `MirageX-Android-*-arm64.apk` | Tap to install, import node (`miragex://` link or YAML), flip **VPN 全局代理** |
| **Windows (x64)** | `MirageX-Desk-*-windows-amd64.zip` | Unzip and double-click `MirageX-Desk.exe` (system tray + app window) |
| **Linux (x64)** | `MirageX-Desk-*-linux-amd64.tar.gz` | Extract and run `./start-desk.sh` (native GTK3/WebKit2 or browser UI) |
| **macOS (Apple Silicon)** | `MirageX-Desk-*-darwin-arm64.tar.gz` | Extract and run `./miragex-desk` |

---

## Android Client Features

The native Android client (`android/`) runs **without root**:

- **Device-Wide `VpnService` + Pure-Go gVisor TCP/UDP TUN**: Captures all IPv4 TCP/UDP & DNS traffic on the phone and routes it through `miragex-core`'s rule engine, Split DNS, and MX-Morph v2 tunnel — with TLS SNI & HTTP Host sniffing so domestic direct rules work automatically.
- **Zero Routing Loop**: Uses `VpnService.Builder.addDisallowedApplication(packageName)` and transfers the live TUN FD cleanly to the embedded ARM64 core (`libmiragexcore.so`) over `LocalSocket` (`SCM_RIGHTS`).
- **Native Mobile Dock UI + Quick Settings Tile**: Renders the adaptive floating bottom glass dock in a full-screen WebView bridged to `VpnService`, supports `miragex://` one-tap deep-link import, and includes an Android Quick Settings pull-down tile.

---

## Quick Start (Build from Source)

### Prerequisites

- **Node.js 20+** and **pnpm 9+** (for building the React UI)
- **Go 1.24+** (for building the standalone desktop binary)
- *(Linux optional)* `python3-gobject` + `webkit2gtk-4.1` for the native GTK3 desktop window

### 1. Build the All-in-One Desktop App

```bash
git clone https://github.com/miragehco/miragex-app.git
cd miragex-app

# Build Web UI + native desktop binary into ./dist/miragex-desk
./scripts/build-desktop.sh
```

Cross-compile for Windows (`MirageX-Desk-windows-amd64.exe`), Linux (`amd64`/`arm64`), and macOS (`arm64`):

```bash
./scripts/build-desktop.sh --all
```

### 2. Launch

- **Linux (native GTK3/WebKit2 window or browser fallback)**:
  ```bash
  ./desk/launch-miragex-desk.sh
  ```
- **Windows**: Double-click `MirageX-Desk-windows-amd64.exe`. It runs quietly in the system tray, launches a chromeless Edge/Chrome app window, and creates a starter `config.yaml` automatically in `%APPDATA%\MirageX-Desk\` (or reads a portable `config.yaml` next to the `.exe`).
- **Default local ports**:
  - Web UI / Control API: `http://127.0.0.1:19097/`
  - Mixed Proxy (HTTP + SOCKS5): `127.0.0.1:17897`
  - Split DNS: `127.0.0.1:1053`

### 3. Add Your Mirage-X Server

Open **Proxies (`代理`)** -> **Import Node (`导入节点`)** and paste a `miragex://...` link or YAML exported from **[miragex-server](https://github.com/miragehco/miragex-server)** (`miragex-manage clash-yaml`), then turn on **System Proxy (`系统代理`)** on the Dashboard.

---

## Repository Structure

```text
miragex-app/
├── web/                  # React 19 + TypeScript + Vite + Tailwind v4 + shadcn/ui + Motion
│   └── src/
│       ├── views/        # Overview, Proxies & SNI, Connections, Rules, DNS, Settings, Logs
│       ├── components/   # Reusable UI primitives (Switch, Dialog, FloatingMenu, etc.)
│       └── lib/          # API client & shared spring motion presets
├── cmd/miragex-desk/     # All-in-one Go launcher embedding web/dist + miragex-core
│   ├── main.go           # Config bootstrap, single-instance lock, API/UI server
│   ├── embed.go          # Registers embedded web/dist into miragex-core/core/webui
│   ├── desktop_windows.go# Native Win32 system tray + Edge/Chrome --app window
│   └── desktop_other.go  # Linux/macOS launcher entrypoint
├── desk/                 # Linux native GTK3 + WebKit2 wrapper & starter config
├── android/              # Native Android Kotlin app (VpnService + LocalSocket FD bridge + QS Tile)
└── scripts/              # dev.sh, build-web.sh, build-desktop.sh, build-android.sh, test.sh
```

---

## Frontend Development & Verification

Start a live-reloading UI dev server (`http://127.0.0.1:5179`) proxying API calls to a running `miragex-core` / `miragex-desk` backend (`127.0.0.1:19097`):

```bash
./scripts/dev.sh
```

Run full TypeScript check, Vite build, `go vet` (native + Windows), and cross-platform compile check:

```bash
./scripts/test.sh
```

## License

Released under the [MIT License](./LICENSE).
