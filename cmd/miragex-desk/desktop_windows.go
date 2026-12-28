//go:build windows

package main

import (
	"context"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"github.com/miragehco/miragex-core/core/api"
	"github.com/miragehco/miragex-core/core/kernel"
	"golang.org/x/sys/windows"
)

const (
	wmDestroy       = 0x0002
	wmCommand       = 0x0111
	wmUser          = 0x0400
	wmTrayCallback  = wmUser + 1
	wmLButtonUp     = 0x0202
	wmLButtonDblClk = 0x0203
	wmRButtonUp     = 0x0205

	nimAdd    = 0x00000000
	nimDelete = 0x00000002

	nifMessage = 0x00000001
	nifIcon    = 0x00000002
	nifTip     = 0x00000004

	mfString    = 0x00000000
	mfChecked   = 0x00000008
	mfSeparator = 0x00000800

	tpmRightButton = 0x0002
	tpmBottomAlign = 0x0020

	menuOpenDesk   = 1001
	menuSysProxy   = 1002
	menuRotateSNI  = 1003
	menuExitDesk   = 1004
	mbOK           = 0x00000000
	mbIconError    = 0x00000010
	idiApplication = 32512
)

var (
	modUser32   = windows.NewLazySystemDLL("user32.dll")
	modShell32  = windows.NewLazySystemDLL("shell32.dll")
	modKernel32 = windows.NewLazySystemDLL("kernel32.dll")

	procRegisterClassExW        = modUser32.NewProc("RegisterClassExW")
	procCreateWindowExW         = modUser32.NewProc("CreateWindowExW")
	procDefWindowProcW          = modUser32.NewProc("DefWindowProcW")
	procGetMessageW             = modUser32.NewProc("GetMessageW")
	procTranslateMessage        = modUser32.NewProc("TranslateMessage")
	procDispatchMessageW        = modUser32.NewProc("DispatchMessageW")
	procPostQuitMessage         = modUser32.NewProc("PostQuitMessage")
	procDestroyWindow           = modUser32.NewProc("DestroyWindow")
	procCreatePopupMenu         = modUser32.NewProc("CreatePopupMenu")
	procAppendMenuW             = modUser32.NewProc("AppendMenuW")
	procTrackPopupMenu          = modUser32.NewProc("TrackPopupMenu")
	procDestroyMenu             = modUser32.NewProc("DestroyMenu")
	procGetCursorPos            = modUser32.NewProc("GetCursorPos")
	procSetForegroundWindow     = modUser32.NewProc("SetForegroundWindow")
	procPostMessageW            = modUser32.NewProc("PostMessageW")
	procMessageBoxW             = modUser32.NewProc("MessageBoxW")
	procLoadIconW               = modUser32.NewProc("LoadIconW")
	procCreateIconFromResEx     = modUser32.NewProc("CreateIconFromResourceEx")
	procDestroyIcon             = modUser32.NewProc("DestroyIcon")
	procShellNotifyIconW        = modShell32.NewProc("Shell_NotifyIconW")
	procGetModuleHandleW        = modKernel32.NewProc("GetModuleHandleW")
)

type wndClassExW struct {
	Size       uint32
	Style      uint32
	WndProc    uintptr
	ClsExtra   int32
	WndExtra   int32
	Instance   uintptr
	Icon       uintptr
	Cursor     uintptr
	Background uintptr
	MenuName   *uint16
	ClassName  *uint16
	IconSm     uintptr
}

type point struct {
	X, Y int32
}

type msg struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      point
}

type notifyIconDataW struct {
	CbSize           uint32
	Hwnd             uintptr
	UID              uint32
	UFlags           uint32
	UCallbackMessage uint32
	HIcon            uintptr
	SzTip            [128]uint16
	DwState          uint32
	DwStateMask      uint32
	SzInfo           [256]uint16
	UVersion         uint32
	SzInfoTitle      [64]uint16
	DwInfoFlags      uint32
	GuidItem         windows.GUID
	HBalloonIcon     uintptr
}

var (
	trayMu       sync.Mutex
	trayKernel   *kernel.Kernel
	trayUIURL    string
	trayHwnd     uintptr
	trayIcon     uintptr
	traySysOwned bool
)

func acquireSingleInstance() (func(), bool) {
	for _, mutexName := range []string{`Global\MirageXDeskSingleInstance`, `Local\MirageXDeskSingleInstance`} {
		name, err := windows.UTF16PtrFromString(mutexName)
		if err != nil {
			continue
		}
		h, err := windows.CreateMutex(nil, false, name)
		if err == windows.ERROR_ALREADY_EXISTS {
			if h != 0 {
				_ = windows.CloseHandle(h)
			}
			return func() {}, true
		}
		if err == nil && h != 0 {
			return func() {
				_ = windows.CloseHandle(h)
			}, false
		}
	}
	return func() {}, false
}

func showFatalError(title, body string) {
	t, _ := syscall.UTF16PtrFromString(title)
	b, _ := syscall.UTF16PtrFromString(body)
	_, _, _ = procMessageBoxW.Call(0, uintptr(unsafe.Pointer(b)), uintptr(unsafe.Pointer(t)), mbOK|mbIconError)
}

func createTrayIcon() uintptr {
	if len(trayIconPNG) > 0 {
		h, _, _ := procCreateIconFromResEx.Call(
			uintptr(unsafe.Pointer(&trayIconPNG[0])),
			uintptr(len(trayIconPNG)),
			1,          // fIcon = TRUE
			0x00030000, // dwVer
			32, 32,
			0,
		)
		if h != 0 {
			return h
		}
	}
	h, _, _ := procLoadIconW.Call(0, uintptr(idiApplication))
	return h
}

func findAppBrowser() string {
	candidates := []string{
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("LocalAppData"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Google", "Chrome", "Application", "chrome.exe"),
	}
	for _, p := range candidates {
		if p != "" {
			if _, err := os.Stat(p); err == nil {
				return p
			}
		}
	}
	for _, name := range []string{"msedge.exe", "chrome.exe"} {
		if p, err := exec.LookPath(name); err == nil {
			return p
		}
	}
	return ""
}

func openAppWindow(uiURL string) {
	browser := findAppBrowser()
	if browser != "" {
		profileDir := filepath.Join(os.Getenv("LocalAppData"), "MirageX-Desk", "AppWindowProfile")
		_ = os.MkdirAll(profileDir, 0o755)
		// Do NOT set HideWindow:true on GUI browsers; SW_HIDE hides Edge's main window!
		cmd := exec.Command(
			browser,
			"--app="+uiURL,
			"--window-size=1180,760",
			"--user-data-dir="+profileDir,
			"--no-first-run",
			"--no-default-browser-check",
			"--disable-features=msEdgeSidebarV2",
		)
		if err := cmd.Start(); err == nil {
			log.Printf("[miragex-desk] opened app window via %s (pid=%d)", browser, cmd.Process.Pid)
			go func() { _ = cmd.Wait() }()
			return
		} else {
			log.Printf("[miragex-desk] app window launch error: %v", err)
		}
	}
	// Fallback to default OS browser handler.
	cmd := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", uiURL)
	if err := cmd.Start(); err != nil {
		log.Printf("[miragex-desk] fallback browser error: %v", err)
	}
}

func showTrayMenu(hwnd uintptr) {
	hMenu, _, _ := procCreatePopupMenu.Call()
	if hMenu == 0 {
		return
	}
	defer procDestroyMenu.Call(hMenu)

	var sysProxyEnabled bool
	if trayKernel != nil {
		sysProxyEnabled = trayKernel.Overview(api.CoreVersion).SysProxy.Enabled
	}

	appendItem := func(flags uintptr, id uintptr, label string) {
		if label == "" {
			_, _, _ = procAppendMenuW.Call(hMenu, flags, id, 0)
			return
		}
		ptr, _ := syscall.UTF16PtrFromString(label)
		_, _, _ = procAppendMenuW.Call(hMenu, flags, id, uintptr(unsafe.Pointer(ptr)))
	}

	appendItem(mfString, menuOpenDesk, "打开 Mirage-X Desk")
	spFlags := uintptr(mfString)
	if sysProxyEnabled {
		spFlags |= mfChecked
	}
	appendItem(spFlags, menuSysProxy, "Windows 系统代理")
	appendItem(mfString, menuRotateSNI, "立即轮换伪装 SNI")
	appendItem(mfSeparator, 0, "")
	appendItem(mfString, menuExitDesk, "退出 Mirage-X Desk")

	var pt point
	_, _, _ = procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	_, _, _ = procSetForegroundWindow.Call(hwnd)
	_, _, _ = procTrackPopupMenu.Call(hMenu, tpmRightButton|tpmBottomAlign, uintptr(pt.X), uintptr(pt.Y), 0, hwnd, 0)
	_, _, _ = procPostMessageW.Call(hwnd, 0, 0, 0)
}

func wndProc(hwnd uintptr, message uint32, wParam, lParam uintptr) uintptr {
	switch message {
	case wmTrayCallback:
		switch uint32(lParam) {
		case wmLButtonUp, wmLButtonDblClk:
			go openAppWindow(trayUIURL)
		case wmRButtonUp:
			showTrayMenu(hwnd)
		}
		return 0

	case wmCommand:
		switch uint32(wParam & 0xffff) {
		case menuOpenDesk:
			go openAppWindow(trayUIURL)
		case menuSysProxy:
			go func() {
				if trayKernel == nil {
					return
				}
				cur := trayKernel.Overview(api.CoreVersion).SysProxy.Enabled
				next := !cur
				if _, err := trayKernel.ToggleSysProxy(next); err != nil {
					log.Printf("[miragex-desk] toggle sysproxy(%v) error: %v", next, err)
				} else {
					trayMu.Lock()
					traySysOwned = next
					trayMu.Unlock()
				}
			}()
		case menuRotateSNI:
			go func() {
				if trayKernel == nil {
					return
				}
				ov := trayKernel.Overview(api.CoreVersion)
				if ov.ActiveNode == nil {
					return
				}
				ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
				defer cancel()
				if _, err := trayKernel.RotateNode(ctx, ov.ActiveNode.Name); err != nil {
					log.Printf("[miragex-desk] tray rotate error: %v", err)
				}
			}()
		case menuExitDesk:
			_, _, _ = procDestroyWindow.Call(hwnd)
		}
		return 0

	case wmDestroy:
		trayMu.Lock()
		owned := traySysOwned
		trayMu.Unlock()
		if owned && trayKernel != nil {
			_, _ = trayKernel.ToggleSysProxy(false)
		}
		var nid notifyIconDataW
		nid.CbSize = uint32(unsafe.Sizeof(nid))
		nid.Hwnd = hwnd
		nid.UID = 1
		_, _, _ = procShellNotifyIconW.Call(nimDelete, uintptr(unsafe.Pointer(&nid)))
		_, _, _ = procPostQuitMessage.Call(0)
		return 0
	}

	ret, _, _ := procDefWindowProcW.Call(hwnd, uintptr(message), wParam, lParam)
	return ret
}

func runDesktopApp(k *kernel.Kernel, uiURL string, openWindowOnStart bool) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	trayKernel = k
	trayUIURL = uiURL

	hInst, _, _ := procGetModuleHandleW.Call(0)
	className, _ := syscall.UTF16PtrFromString("MirageXDeskTrayClass")
	winTitle, _ := syscall.UTF16PtrFromString("Mirage-X Desk")

	icon := createTrayIcon()
	trayIcon = icon
	if icon != 0 {
		defer procDestroyIcon.Call(icon)
	}

	wc := wndClassExW{
		Size:      uint32(unsafe.Sizeof(wndClassExW{})),
		WndProc:   syscall.NewCallback(wndProc),
		Instance:  hInst,
		Icon:      icon,
		ClassName: className,
		IconSm:    icon,
	}
	_, _, _ = procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))

	hwnd, _, _ := procCreateWindowExW.Call(
		0,
		uintptr(unsafe.Pointer(className)),
		uintptr(unsafe.Pointer(winTitle)),
		0,
		0, 0, 0, 0,
		0, 0, hInst, 0,
	)
	trayHwnd = hwnd

	if hwnd != 0 {
		var nid notifyIconDataW
		nid.CbSize = uint32(unsafe.Sizeof(nid))
		nid.Hwnd = hwnd
		nid.UID = 1
		nid.UFlags = nifMessage | nifIcon | nifTip
		nid.UCallbackMessage = wmTrayCallback
		nid.HIcon = icon
		tip, _ := syscall.UTF16FromString("Mirage-X Desk (点击打开控制面板)")
		copy(nid.SzTip[:], tip)
		ok, _, err := procShellNotifyIconW.Call(nimAdd, uintptr(unsafe.Pointer(&nid)))
		log.Printf("[miragex-desk] tray icon added: ok=%v icon=0x%x err=%v", ok != 0, icon, err)
	}

	if openWindowOnStart {
		go func() {
			time.Sleep(250 * time.Millisecond)
			openAppWindow(uiURL)
		}()
	}

	var m msg
	for {
		ret, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(ret) <= 0 {
			break
		}
		_, _, _ = procTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		_, _, _ = procDispatchMessageW.Call(uintptr(unsafe.Pointer(&m)))
	}
}
