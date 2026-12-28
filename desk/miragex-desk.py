#!/usr/bin/env python3
"""
Mirage-X Desk — Native Linux Desktop Window Wrapper (GTK3 + WebKit2 4.1)
Spawns the standalone miragex-core kernel (with embedded React Desk UI) and opens
a dedicated chromeless desktop window without Electron bloat or Clash Verge hacks.
"""
import argparse
import os
import signal
import subprocess
import sys
import time
import urllib.request

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gdk, Gtk, WebKit2  # noqa: E402


def wait_for_kernel(url: str, timeout: float = 8.0) -> bool:
    deadline = time.monotonic() + timeout
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    while time.monotonic() < deadline:
        try:
            with opener.open(f"{url}/version", timeout=0.6) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.15)
    return False


def main() -> int:
    parser = argparse.ArgumentParser(description="Mirage-X Desk Native Desktop App")
    parser.add_argument("--core", required=True, help="Path to miragex-core binary")
    parser.add_argument("--config", required=True, help="Path to YAML profile")
    parser.add_argument("--ctl", default="127.0.0.1:19097", help="Controller/UI TCP address")
    parser.add_argument("--secret", default="", help="Optional API secret")
    parser.add_argument("--ext-ui", default="", help="Optional external built Web UI dist directory")
    args = parser.parse_args()

    work_dir = os.path.dirname(os.path.abspath(args.config))
    env = os.environ.copy()
    # Prevent parent shell proxy vars from hijacking miragex-core's direct server connection.
    for k in ("http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "all_proxy"):
        env.pop(k, None)

    cmd = [args.core, "-d", work_dir, "-f", args.config, "-ext-ctl", args.ctl]
    if args.secret:
        cmd += ["-secret", args.secret]
    if args.ext_ui:
        cmd += ["-ext-ui", args.ext_ui]

    proc = subprocess.Popen(cmd, env=env)

    def cleanup(*_a):
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()

    signal.signal(signal.SIGTERM, lambda *_: (cleanup(), Gtk.main_quit()))
    signal.signal(signal.SIGINT, lambda *_: (cleanup(), Gtk.main_quit()))

    base_url = f"http://{args.ctl}"
    if not wait_for_kernel(base_url, timeout=8.0):
        print(f"[miragex-desk] kernel did not become ready at {base_url}", file=sys.stderr)
        cleanup()
        return 1

    ui_url = f"{base_url}/"
    if args.secret:
        ui_url = f"{base_url}/?token={args.secret}"

    win = Gtk.Window(title="Mirage-X Desk")
    win.set_default_size(1280, 820)
    win.set_size_request(390, 560)
    win.set_position(Gtk.WindowPosition.CENTER)

    rgba = Gdk.RGBA()
    prefer_dark = False
    try:
        gtk_settings = Gtk.Settings.get_default()
        if gtk_settings is not None:
            if gtk_settings.get_property("gtk-application-prefer-dark-theme"):
                prefer_dark = True
            theme_name = str(gtk_settings.get_property("gtk-theme-name") or "").lower()
            if "dark" in theme_name:
                prefer_dark = True
    except Exception:
        pass
    rgba.parse("#0E1220" if prefer_dark else "#F4F5FC")

    webview = WebKit2.WebView()
    webview.set_background_color(rgba)
    settings = webview.get_settings()
    settings.set_enable_developer_extras(True)
    settings.set_javascript_can_access_clipboard(True)
    settings.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ON_DEMAND)

    webview.load_uri(ui_url)
    win.add(webview)

    def on_destroy(*_a):
        cleanup()
        Gtk.main_quit()

    win.connect("destroy", on_destroy)
    win.show_all()
    Gtk.main()
    cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
