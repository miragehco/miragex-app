package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/miragehco/miragex-core/core/api"
	"github.com/miragehco/miragex-core/core/config"
	"github.com/miragehco/miragex-core/core/kernel"
)

func ensureFallbackDNS() {
	if runtime.GOOS != "linux" && runtime.GOOS != "android" {
		return
	}
	if _, err := os.Stat("/etc/resolv.conf"); err == nil {
		return
	}
	net.DefaultResolver = &net.Resolver{
		PreferGo: true,
		Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
			d := &net.Dialer{Timeout: 4 * time.Second}
			if c, err := d.DialContext(ctx, network, "223.5.5.5:53"); err == nil {
				return c, nil
			}
			return d.DialContext(ctx, network, "1.1.1.1:53")
		},
	}
}

const defaultStarterYAML = `mixed-port: 17897
allow-lan: false
bind-address: 127.0.0.1
mode: rule
log-level: info
ipv6: true
external-controller: 127.0.0.1:19097
secret: ""

dns:
  enable: true
  listen: 127.0.0.1:1053
  enhanced-mode: redir-host
  nameserver:
    - 223.5.5.5:53
    - 119.29.29.29:53
  fallback:
    - 1.1.1.1:53
    - 8.8.8.8:53

proxies: []
proxy-groups:
  - name: PROXY
    type: select
    proxies:
      - DIRECT

rules:
  - GEOIP,LAN,DIRECT,no-resolve
  - IP-CIDR,127.0.0.0/8,DIRECT,no-resolve
  - IP-CIDR,10.0.0.0/8,DIRECT,no-resolve
  - IP-CIDR,172.16.0.0/12,DIRECT,no-resolve
  - IP-CIDR,192.168.0.0/16,DIRECT,no-resolve
  - DOMAIN-SUFFIX,cn,DIRECT
  - DOMAIN-SUFFIX,baidu.com,DIRECT
  - DOMAIN-SUFFIX,qq.com,DIRECT
  - DOMAIN-SUFFIX,bilibili.com,DIRECT
  - DOMAIN-SUFFIX,taobao.com,DIRECT
  - DOMAIN-SUFFIX,tmall.com,DIRECT
  - DOMAIN-SUFFIX,jd.com,DIRECT
  - DOMAIN-SUFFIX,163.com,DIRECT
  - DOMAIN-SUFFIX,zhihu.com,DIRECT
  - DOMAIN-SUFFIX,weibo.com,DIRECT
  - DOMAIN-SUFFIX,douyin.com,DIRECT
  - DOMAIN-SUFFIX,aliyun.com,DIRECT
  - MATCH,PROXY
`

func resolveDefaultPaths() (homeDir string, configPath string) {
	exePath, _ := os.Executable()
	exeDir := filepath.Dir(exePath)

	// 1. Prefer portable config.yaml placed alongside MirageX-Desk.exe
	for _, candidate := range []string{"config.yaml"} {
		p := filepath.Join(exeDir, candidate)
		if _, err := os.Stat(p); err == nil {
			return exeDir, p
		}
	}

	// 2. Otherwise use OS user config dir (%APPDATA%\MirageX-Desk on Windows)
	baseDir, err := os.UserConfigDir()
	if err != nil || baseDir == "" {
		baseDir = exeDir
	}
	appDir := filepath.Join(baseDir, "MirageX-Desk")
	_ = os.MkdirAll(appDir, 0o755)
	cfgPath := filepath.Join(appDir, "config.yaml")
	if _, err := os.Stat(cfgPath); os.IsNotExist(err) {
		_ = os.WriteFile(cfgPath, []byte(defaultStarterYAML), 0o600)
	}
	return appDir, cfgPath
}

func setupFileLogger(logDir string) *os.File {
	_ = os.MkdirAll(logDir, 0o755)
	logPath := filepath.Join(logDir, "miragex-desk.log")
	f, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
	if err != nil {
		return nil
	}
	log.SetOutput(io.MultiWriter(os.Stderr, f))
	return f
}

func pickControllerAddr(preferred string) string {
	if preferred == "" {
		preferred = "127.0.0.1:19097"
	}
	ln, err := net.Listen("tcp", preferred)
	if err == nil {
		_ = ln.Close()
		return preferred
	}
	// Preferred port busy -> pick an ephemeral loopback port so GUI still boots.
	ln, err = net.Listen("tcp", "127.0.0.1:0")
	if err == nil {
		addr := ln.Addr().String()
		_ = ln.Close()
		return addr
	}
	return preferred
}

func main() {
	ensureFallbackDNS()

	var (
		homeDir        string
		configFile     string
		extCtl         string
		androidTunSock string
		secret         string
		noWindow       bool
		headless       bool
	)

	flag.StringVar(&homeDir, "d", "", "set configuration directory")
	flag.StringVar(&configFile, "f", "", "specify configuration file")
	flag.StringVar(&extCtl, "ext-ctl", "", "override controller/Desk UI TCP address")
	flag.StringVar(&androidTunSock, "android-tun-sock", "", "Unix socket path for receiving Android VpnService TUN FD via SCM_RIGHTS")
	flag.StringVar(&secret, "secret", "", "override controller secret")
	flag.BoolVar(&noWindow, "no-window", false, "start minimized in tray without opening window")
	flag.BoolVar(&headless, "headless", false, "run without opening a browser window (for Android/Linux wrappers)")
	flag.Parse()

	defHome, defConfig := resolveDefaultPaths()
	if homeDir == "" {
		if configFile != "" {
			homeDir = filepath.Dir(configFile)
		} else {
			homeDir = defHome
		}
	}
	if configFile == "" {
		configFile = defConfig
	}

	logFile := setupFileLogger(homeDir)
	if logFile != nil {
		defer logFile.Close()
	}

	ctlHint := extCtl
	if ctlHint == "" {
		ctlHint = "127.0.0.1:19097"
	}

	// Single-instance check: if another MirageX-Desk is already running, surface its window and exit.
	releaseSingle, alreadyRunning := acquireSingleInstance()
	if alreadyRunning {
		openAppWindow("http://" + ctlHint + "/")
		return
	}
	defer releaseSingle()

	cfg, err := config.LoadFile(configFile, homeDir)
	if err != nil {
		showFatalError("Mirage-X Desk 启动失败", fmt.Sprintf("配置文件加载失败 (%s):\n%v", configFile, err))
		os.Exit(1)
	}

	k, err := kernel.New(cfg, homeDir)
	if err != nil {
		showFatalError("Mirage-X Desk 启动失败", fmt.Sprintf("内核初始化失败:\n%v", err))
		os.Exit(1)
	}
	k.SetConfigPath(configFile)
	defer k.Close()

	if err := k.Start(); err != nil {
		showFatalError("Mirage-X Desk 启动失败", fmt.Sprintf("本地端口监听失败 (mixed-port=%d):\n%v", cfg.MixedPort, err))
		os.Exit(1)
	}
	if androidTunSock != "" {
		stopSock, serr := k.ServeAndroidTunSocket(androidTunSock)
		if serr != nil {
			log.Printf("[miragex-desk] android TUN socket %s error: %v", androidTunSock, serr)
		} else {
			defer stopSock()
			log.Printf("[miragex-desk] Android VpnService TUN socket listening on %s", androidTunSock)
		}
	}

	ctlSecret := cfg.Secret
	if secret != "" {
		ctlSecret = secret
	}
	ctlAddr := cfg.ExternalController
	if extCtl != "" {
		ctlAddr = extCtl
	}
	ctlAddr = pickControllerAddr(ctlAddr)

	ctl := api.NewController(k, ctlSecret)
	defer ctl.Close()

	if err := ctl.StartTCP(ctlAddr); err != nil {
		showFatalError("Mirage-X Desk 启动失败", fmt.Sprintf("控制面板端口 %s 启动失败:\n%v", ctlAddr, err))
		os.Exit(1)
	}

	uiURL := "http://" + ctlAddr + "/"
	if ctlSecret != "" {
		uiURL += "?token=" + ctlSecret
	}

	log.Printf("[miragex-desk] %s started: ui=%s mixed-port=%d mode=%s config=%s",
		api.CoreVersion, uiURL, cfg.MixedPort, strings.ToLower(cfg.Mode), configFile)

	runDesktopApp(k, uiURL, !noWindow && !headless)
	log.Printf("[miragex-desk] exiting cleanly")
}
