<div align="center">

# Mirage-X App（Mirage-X Desk 桌面与移动端客户端）

**轻量、原生、桌面端与移动端自适应的 Mirage-X 图形客户端**

[English](./README.md) · [简体中文](./README.zh-CN.md)

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38BDF8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Go](https://img.shields.io/badge/Go-1.24+-00ADD8?logo=go&logoColor=white)](https://go.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

</div>

---

## 这是什么？

**Mirage-X App**（`Mirage-X Desk`）是专为 Mirage-X 打造的图形客户端。它将 **[miragex-core](https://github.com/miragehco/miragex-core)** 内核与现代 React 界面打包为单一轻量可执行程序——**不依赖笨重的 Electron**，Windows 提供原生系统托盘独立 `.exe`，Linux 提供原生 GTK3 / WebKit2 独立窗口。

### 生态三仓库一览

| 仓库 | 定位 |
| :--- | :--- |
| **[miragex-core](https://github.com/miragehco/miragex-core)** | 四层协议栈与独立客户端代理内核 |
| **[miragex-server](https://github.com/miragehco/miragex-server)** | 多用户服务端、Docker、一键安装与运维脚本 |
| **[miragex-app](https://github.com/miragehco/miragex-app)** *（本仓库）* | 桌面端与移动端响应式界面、Windows 独立托盘版与 Linux 原生桌面壳 |

---

## 界面与功能亮点

- **桌面端 / 移动端双形态自适应**：
  - **桌面端**：极简单栏可收起侧边栏（左下角原地收展按钮 + `Ctrl+B` / `Cmd+B` 快捷键），全站采用容器查询（Container Query）自动排布，任意窗口宽度零挤压、零溢出。
  - **移动端 / 窄屏**：自动切换为底部悬浮磨砂 Dock 导航栏，单手切换顺滑自然。
- **Q 弹物理动效与暗黑模式自适应**：基于 `motion/react` 可打断弹簧物理曲线（完整支持系统 `prefers-reduced-motion`），自动跟随系统浅色/深色主题或手动切换。
- **Mirage-X 专属能力全覆盖**：
  - 实时吞吐速率曲线、当前载体存活时长与流量预算进度条、一键手动轮换 SNI、批量出口测速。
  - 一键**系统代理**开关（同步适配 Windows 注册表、Linux KDE `kioslaverc` 与 GNOME `gsettings`）及可选 TUN 模式。
  - 支持 `miragex://` 分享链接或 YAML 一键导入节点，内置连接监控、分流 DNS、规则查看与实时日志。

---

## 快速上手

### 环境要求

- **Node.js 20+** 与 **pnpm 9+**（用于编译 React 前端）
- **Go 1.24+**（用于编译桌面整合版可执行文件）
- *（Linux 可选）* 安装 `python3-gobject` 与 `webkit2gtk-4.1` 即可启用原生独立窗口

### 1. 一键构建桌面端

```bash
git clone https://github.com/miragehco/miragex-app.git
cd miragex-app

# 编译前端并打包当前平台整合版到 ./dist/miragex-desk
./scripts/build-desktop.sh
```

一次交叉编译 Windows（`MirageX-Desk-windows-amd64.exe`）、Linux（`amd64`/`arm64`）与 macOS（`arm64`）：

```bash
./scripts/build-desktop.sh --all
```

### 2. 启动运行

- **Linux（自动启用 GTK3/WebKit2 原生窗口，无依赖时回退浏览器打开）**：
  ```bash
  ./desk/launch-miragex-desk.sh
  ```
- **Windows**：直接双击 `MirageX-Desk-windows-amd64.exe`。程序常驻系统托盘并自动以无边框应用窗口打开界面；首次运行会在 `%APPDATA%\MirageX-Desk\` 自动生成初始 `config.yaml`（若同目录放有 `config.yaml` 则进入便携模式）。
- **默认本地端口**：
  - 图形界面与控制 API：`http://127.0.0.1:19097/`
  - 本地混合代理（HTTP + SOCKS5）：`127.0.0.1:17897`
  - 本地分流 DNS：`127.0.0.1:1053`

### 3. 导入服务端节点

打开 **代理** -> **导入节点**，粘贴由 **[miragex-server](https://github.com/miragehco/miragex-server)** 导出的 YAML 或 `miragex://...` 链接，回到首页打开 **系统代理** 即可开始使用。

---

## 目录结构

```text
miragex-app/
├── web/                  # React 19 + TypeScript + Vite + Tailwind v4 + shadcn/ui + Motion 前端
│   └── src/
│       ├── views/        # 仪表盘、代理与 SNI、连接监控、分流规则、DNS、设置、日志配置
│       ├── components/   # 可复用动效基础组件（Switch、Dialog、FloatingMenu 等）
│       └── lib/          # 内核 REST/WS 客户端与弹簧物理动效预设
├── cmd/miragex-desk/     # 内嵌 web/dist 与 miragex-core 的一体化桌面启动器
│   ├── main.go           # 首次配置引导、单实例锁、内置 API 与页面托管
│   ├── embed.go          # 将编译后的前端静态资源注入 miragex-core/core/webui
│   ├── desktop_windows.go# Windows 原生托盘图标 + Edge/Chrome 无边框窗口
│   └── desktop_other.go  # Linux / macOS 启动入口
├── desk/                 # Linux GTK3 + WebKit2 原生窗口外壳与示例配置
└── scripts/              # dev.sh / build-web.sh / build-desktop.sh / test.sh
```

---

## 前端开发与测试验证

启动 Vite 热更新开发服务（`http://127.0.0.1:5179`，自动代理 API 至本地 `127.0.0.1:19097`）：

```bash
./scripts/dev.sh
```

运行 TypeScript 类型检查、Vite 生产构建、Go 静态检查（含 Windows 目标）与跨平台编译校验：

```bash
./scripts/test.sh
```

## 开源协议

基于 [MIT License](./LICENSE) 开源。
