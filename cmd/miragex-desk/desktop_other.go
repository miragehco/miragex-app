//go:build !windows

package main

import (
	"log"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"syscall"

	"github.com/miragehco/miragex-core/core/kernel"
)

func acquireSingleInstance() (func(), bool) { return func() {}, false }

func showFatalError(title, body string) {
	log.Printf("[%s] %s", title, body)
}

func openAppWindow(uiURL string) {
	var cmd *exec.Cmd
	if runtime.GOOS == "darwin" {
		cmd = exec.Command("open", uiURL)
	} else {
		cmd = exec.Command("xdg-open", uiURL)
	}
	_ = cmd.Start()
}

func runDesktopApp(_ *kernel.Kernel, uiURL string, openWindowOnStart bool) {
	if openWindowOnStart {
		openAppWindow(uiURL)
	}
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh
}
