import * as React from "react";
import {
  Activity,
  Check,
  Copy,
  GitBranch,
  Globe,
  Home,
  KeyRound,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Sun,
  Terminal,
  WifiOff,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Toaster, toast } from "sonner";
import {
  SPRING_ICON,
  SPRING_JELLY,
  SPRING_PILL_SNAPPY,
  SPRING_POP,
} from "@/lib/motion";
import {
  api,
  getAuthToken,
  setAuthToken,
  wsURL,
  type ConnectionsSnapshot,
  type LogEntry,
  type MirageXNodeView,
  type OverviewSnapshot,
  type ProxyGroupInfo,
  type RuleInfo,
} from "@/lib/api";
import { useThemeMode } from "@/lib/theme";
import { cn, formatRate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { SafeFloatingMenu } from "@/components/ui/floating-menu";
import { OverviewView, type TrafficPoint } from "@/views/OverviewView";
import { NodesSNIView } from "@/views/NodesSNIView";
import { ConnectionsView } from "@/views/ConnectionsView";
import { RulesView } from "@/views/RulesView";
import { SettingsView } from "@/views/SettingsView";

export type TabId = "overview" | "nodes" | "connections" | "rules" | "settings";

const NAV_ITEMS: {
  id: TabId;
  label: string;
  pageTitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "overview", label: "首页", pageTitle: "仪表盘", icon: Home },
  { id: "nodes", label: "代理", pageTitle: "代理", icon: Globe },
  { id: "connections", label: "连接", pageTitle: "连接", icon: Activity },
  { id: "rules", label: "规则", pageTitle: "规则", icon: GitBranch },
  { id: "settings", label: "设置", pageTitle: "设置", icon: Settings },
];

const ROUTE_MODES = [
  { id: "rule", label: "规则" },
  { id: "global", label: "全局" },
  { id: "direct", label: "直连" },
] as const;

const SIDEBAR_STORAGE_KEY = "miragex_desk_sidebar_collapsed";

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = React.useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 768px)").matches : true
  );
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isDesktop;
}

export default function App() {
  const isDesktop = useIsDesktop();
  const { themeMode, resolvedTheme, setThemeMode, cycleTheme } = useThemeMode();
  const [tab, setTab] = React.useState<TabId>("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [overview, setOverview] = React.useState<OverviewSnapshot | null>(null);
  const [nodes, setNodes] = React.useState<MirageXNodeView[]>([]);
  const [groups, setGroups] = React.useState<ProxyGroupInfo[]>([]);
  const [connections, setConnections] = React.useState<ConnectionsSnapshot | null>(null);
  const [rules, setRules] = React.useState<RuleInfo[]>([]);
  const [rawRules, setRawRules] = React.useState<string[]>([]);
  const [logs, setLogs] = React.useState<LogEntry[]>([]);
  const [logsPaused, setLogsPaused] = React.useState(false);
  const [trafficHistory, setTrafficHistory] = React.useState<TrafficPoint[]>(() =>
    Array.from({ length: 24 }, () => ({ time: "", up: 0, down: 0 }))
  );
  const [wsConnected, setWsConnected] = React.useState(false);
  const [needsAuth, setNeedsAuth] = React.useState(false);
  const [tokenInput, setTokenInput] = React.useState(getAuthToken());
  const [copiedCmd, setCopiedCmd] = React.useState(false);

  // Quick Import Dialog
  const [quickImportOpen, setQuickImportOpen] = React.useState(false);
  const [quickPayload, setQuickPayload] = React.useState("");
  const [quickUrl, setQuickUrl] = React.useState("");
  const [quickImporting, setQuickImporting] = React.useState(false);

  const mainRef = React.useRef<HTMLElement | null>(null);
  const logsPausedRef = React.useRef(logsPaused);
  logsPausedRef.current = logsPaused;

  const switchTab = React.useCallback((next: TabId) => {
    setTab(next);
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, []);

  const toggleSidebar = React.useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, []);

  const refreshAll = React.useCallback(async () => {
    try {
      const [ov, nd, gr, rl, cnSnap, rcLogs] = await Promise.all([
        api.getOverview(),
        api.getNodes(),
        api.getGroups(),
        api.getRules(),
        api.getConnections(),
        api.getRecentLogs(),
      ]);
      setNeedsAuth(false);
      setOverview(ov);
      setNodes(nd.nodes ?? []);
      setGroups(gr.proxies ?? []);
      setRules(rl.rules ?? []);
      setRawRules(rl.raw ?? []);
      setConnections(cnSnap);
      setLogs((prev) => (prev.length === 0 ? rcLogs.logs ?? [] : prev));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes("unauthorized")) {
        setNeedsAuth(true);
      }
    }
  }, []);

  React.useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // Keyboard shortcuts: Ctrl/Cmd+B toggles desktop sidebar; Alt+1..5 switches primary navigation tabs cleanly.
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
        return;
      }
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < NAV_ITEMS.length) {
        e.preventDefault();
        switchTab(NAV_ITEMS[idx].id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [switchTab, toggleSidebar]);

  // Multiplexed 1Hz Mirage-X Desk telemetry stream
  React.useEffect(() => {
    if (needsAuth) return;
    let alive = true;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;

    const connect = () => {
      if (!alive) return;
      try {
        ws = new WebSocket(wsURL("/api/miragex/stream"));
        ws.onopen = () => {
          if (alive) setWsConnected(true);
        };
        ws.onmessage = (ev) => {
          if (!alive) return;
          try {
            const msg = JSON.parse(ev.data) as {
              overview?: OverviewSnapshot;
              nodes?: MirageXNodeView[];
            };
            if (msg.overview) {
              setOverview(msg.overview);
              const nowLabel = new Date().toLocaleTimeString("zh-CN", {
                hour12: false,
                minute: "2-digit",
                second: "2-digit",
              });
              setTrafficHistory((prev) => [
                ...prev.slice(-59),
                {
                  time: nowLabel,
                  up: msg.overview?.traffic.up ?? 0,
                  down: msg.overview?.traffic.down ?? 0,
                },
              ]);
            }
            if (msg.nodes) {
              setNodes(msg.nodes);
            }
          } catch {
            // ignore malformed frame
          }
        };
        ws.onclose = () => {
          if (!alive) return;
          setWsConnected(false);
          retryTimer = window.setTimeout(connect, 2000);
        };
        ws.onerror = () => ws?.close();
      } catch {
        retryTimer = window.setTimeout(connect, 2500);
      }
    };

    connect();
    return () => {
      alive = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, [needsAuth]);

  // Live Connections polling when on connections tab
  React.useEffect(() => {
    if (needsAuth || tab !== "connections") return;
    const load = () => {
      void api.getConnections().then(setConnections).catch(() => {});
    };
    load();
    const id = window.setInterval(load, 1500);
    return () => window.clearInterval(id);
  }, [tab, needsAuth]);

  // Live Kernel Log WebSocket
  React.useEffect(() => {
    if (needsAuth) return;
    let alive = true;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;

    const connect = () => {
      if (!alive) return;
      try {
        ws = new WebSocket(wsURL("/logs"));
        ws.onmessage = (ev) => {
          if (!alive || logsPausedRef.current) return;
          try {
            const entry = JSON.parse(ev.data) as LogEntry;
            setLogs((prev) => [...prev.slice(-249), entry]);
          } catch {
            // ignore
          }
        };
        ws.onclose = () => {
          if (!alive) return;
          retryTimer = window.setTimeout(connect, 3000);
        };
        ws.onerror = () => ws?.close();
      } catch {
        retryTimer = window.setTimeout(connect, 3000);
      }
    };
    connect();
    return () => {
      alive = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, [needsAuth]);

  const handleModeChange = async (mode: "rule" | "global" | "direct") => {
    if (!overview || overview.mode === mode) return;
    await toast.promise(api.patchConfig({ mode }), {
      loading: "切换路由模式...",
      success: () => {
        void refreshAll();
        return `已切换至${mode === "rule" ? "规则" : mode === "global" ? "全局" : "直连"}模式`;
      },
      error: (err) => `切换失败: ${err.message}`,
    });
  };

  const handleQuickImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPayload.trim() && !quickUrl.trim()) {
      toast.error("请粘贴 miragex:// 链接、YAML 或填写订阅地址");
      return;
    }
    setQuickImporting(true);
    try {
      const res = await api.importNodes({
        payload: quickPayload.trim() || undefined,
        url: quickUrl.trim() || undefined,
      });
      toast.success(`已导入 ${res.imported.length} 个节点`);
      setQuickPayload("");
      setQuickUrl("");
      setQuickImportOpen(false);
      void refreshAll();
    } catch (err) {
      toast.error(`导入失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setQuickImporting(false);
    }
  };

  const copyShellEnv = async () => {
    const snippet =
      overview?.sysproxy.shell_snippet ||
      `export http_proxy=http://127.0.0.1:${overview?.mixed_port || 17897} https_proxy=http://127.0.0.1:${overview?.mixed_port || 17897}`;
    await navigator.clipboard.writeText(snippet);
    setCopiedCmd(true);
    toast.success("已复制终端代理命令");
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  const handleClearLogs = async () => {
    try {
      await api.clearLogs();
      setLogs([]);
      toast.success("运行日志已清空");
    } catch (err) {
      toast.error(`清空失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthToken(tokenInput.trim());
    try {
      await api.getOverview();
      setNeedsAuth(false);
      toast.success("已连接至 miragex-core 内核");
      void refreshAll();
    } catch {
      toast.error("密钥校验失败，请检查 secret");
    }
  };

  const navMeta = NAV_ITEMS.find((i) => i.id === tab);
  const activeNavIndex = Math.max(0, NAV_ITEMS.findIndex((i) => i.id === tab));
  const currentTitle = navMeta?.pageTitle ?? "仪表盘";
  const activeNode = overview?.active_node;
  const themeLabel =
    themeMode === "system" ? "主题：跟随系统" : themeMode === "dark" ? "主题：深色" : "主题：浅色";
  const ThemeIcon = themeMode === "system" ? Monitor : themeMode === "dark" ? Moon : Sun;

  if (needsAuth) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="flex min-h-screen items-center justify-center bg-background p-4">
          <Toaster
            theme={resolvedTheme}
            position={isDesktop ? "bottom-right" : "top-center"}
            richColors
          />
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="size-4 text-primary" aria-hidden="true" />
                连接受保护的 Mirage-X 内核
              </CardTitle>
              <CardDescription>
                请输入配置中的控制器 secret 解锁面板。
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleUnlock} className="flex flex-col gap-3">
                <Input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="输入控制器 secret..."
                />
                <Button type="submit" variant="default" className="w-full">
                  验证并进入
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col bg-background text-foreground md:h-dvh md:flex-row md:overflow-hidden">
        <Toaster
          theme={resolvedTheme}
          position={isDesktop ? "bottom-right" : "top-center"}
          richColors
        />

        {/* Quick Import Dialog */}
        <Dialog open={quickImportOpen} onOpenChange={setQuickImportOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>导入 Mirage-X 节点</DialogTitle>
              <DialogDescription>
                支持 miragex:// 分享链接、Base64 订阅、YAML 或远端订阅 URL。
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleQuickImport} className="mt-4 flex flex-col gap-3">
              <Textarea
                value={quickPayload}
                onChange={(e) => setQuickPayload(e.target.value)}
                placeholder="miragex://uid:secret@host:443?pub=...&sni=www.cloudflare.com:chrome#Tokyo"
                className="font-mono text-xs"
              />
              <Input
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="或填写远端订阅 URL（可选）"
              />
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="ghost" onClick={() => setQuickImportOpen(false)}>
                  取消
                </Button>
                <Button type="submit" variant="default" disabled={quickImporting}>
                  <Plus aria-hidden="true" />
                  {quickImporting ? "导入中..." : "立即导入"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* ============================================================
            DESKTOP SHELL (FlClash-inspired collapsible single-column rail)
            Fixed left rail axis (15px padding + 44px icon column):
            Logo, nav icons, status icon, and bottom-left toggle stay at the
            exact same (x, y) coordinates in both expanded & collapsed states.
           ============================================================ */}
        <aside
          data-collapsed={sidebarCollapsed ? "true" : "false"}
          className={cn(
            "hidden shrink-0 flex-col justify-between overflow-hidden border-r border-border bg-sidebar px-[15px] py-4 transition-[width] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:h-dvh",
            sidebarCollapsed ? "w-[75px]" : "w-[224px]"
          )}
        >
          <div className="flex w-full flex-col gap-5">
            {/* Brand Header (logo fixed on x=15..59 rail axis) */}
            <div className="flex h-11 w-full items-center overflow-hidden">
              <span className="flex size-11 shrink-0 items-center justify-center">
                <img
                  src="/favicon.svg"
                  alt="Mirage-X"
                  className="logo-jelly size-8 shrink-0 rounded-xl shadow-[0_6px_14px_rgba(115,75,255,0.28)]"
                />
              </span>
              <div
                aria-hidden={sidebarCollapsed}
                className={cn(
                  "flex min-w-0 items-center gap-1.5 pl-1 transition-opacity duration-150",
                  sidebarCollapsed ? "pointer-events-none opacity-0" : "opacity-100"
                )}
              >
                <span className="whitespace-nowrap text-[15px] font-bold tracking-tight text-foreground">
                  Mirage-X
                </span>
                <span className="shrink-0 rounded-full bg-surface-active px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#6B42FA] dark:text-[#C4B2FF]">
                  v2.1
                </span>
              </div>
            </div>

            {/* Single-Column Vertical Navigation (Q-bounce sliding indicator via pure translateY, zero collapse squash) */}
            <nav aria-label="主导航" className="relative flex w-full flex-col gap-1.5">
              <motion.div
                aria-hidden="true"
                initial={false}
                animate={{ y: activeNavIndex * 50 }}
                transition={SPRING_JELLY}
                className="pointer-events-none absolute inset-x-0 top-0 h-11 rounded-2xl bg-gradient-to-br from-[#8B62FF] to-[#6B42FA] shadow-[0_8px_18px_rgba(115,75,255,0.3)]"
              />
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchTab(item.id)}
                    aria-current={active ? "page" : undefined}
                    aria-label={item.label}
                    title={sidebarCollapsed ? item.label : undefined}
                    className={cn(
                      "pressable relative z-10 flex h-11 w-full cursor-pointer items-center overflow-hidden rounded-2xl text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "text-white"
                        : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                    )}
                  >
                    <motion.span
                      animate={{ scale: active ? 1.1 : 1 }}
                      transition={SPRING_ICON}
                      className="relative flex size-11 shrink-0 items-center justify-center"
                    >
                      <Icon
                        className={cn(
                          "size-[18px] shrink-0 transition-colors duration-150",
                          active ? "text-white" : "text-muted-foreground"
                        )}
                        aria-hidden="true"
                      />
                      {sidebarCollapsed &&
                        item.id === "connections" &&
                        (overview?.connections_count ?? 0) > 0 && (
                          <span
                            className={cn(
                              "absolute top-2.5 right-2.5 size-2 rounded-full",
                              active ? "bg-amber-300" : "bg-primary"
                            )}
                          />
                        )}
                    </motion.span>
                    <span
                      aria-hidden={sidebarCollapsed}
                      className={cn(
                        "whitespace-nowrap pr-2 transition-opacity duration-150",
                        sidebarCollapsed ? "pointer-events-none opacity-0" : "opacity-100"
                      )}
                    >
                      {item.label}
                    </span>
                    {!sidebarCollapsed &&
                      item.id === "connections" &&
                      (overview?.connections_count ?? 0) > 0 && (
                        <span
                          className={cn(
                            "ml-auto mr-3 shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
                            active
                              ? "bg-white/25 text-white"
                              : "bg-surface-active text-[#6B42FA] dark:text-[#C4B2FF]"
                          )}
                        >
                          {overview?.connections_count}
                        </span>
                      )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Bottom Section: Live Status Card + Fixed-Position Collapse Toggle */}
          <div className="flex w-full flex-col gap-2.5 pt-3">
            <div className="flex h-[52px] w-full items-center">
              <button
                type="button"
                onClick={() => switchTab("nodes")}
                title={`${activeNode?.name || "Mirage-X"} · :${overview?.mixed_port ?? 17897} · ↓ ${formatRate(overview?.traffic.down ?? 0)}`}
                aria-label="当前节点状态"
                className={cn(
                  "pressable relative flex cursor-pointer items-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#8D62FF] to-[#673FF8] text-left text-white shadow-[0_10px_22px_rgba(115,75,255,0.28)] transition-[height] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
                  sidebarCollapsed ? "h-11 w-11" : "h-[52px] w-full"
                )}
              >
                <span className="relative flex size-11 shrink-0 items-center justify-center">
                  <span
                    className={cn(
                      "flex items-center justify-center rounded-xl transition-colors duration-150",
                      sidebarCollapsed ? "size-9" : "size-8 bg-white/20 backdrop-blur-xs"
                    )}
                  >
                    <Shield className="size-4 text-white" aria-hidden="true" />
                  </span>
                  {sidebarCollapsed && (
                    <span
                      className={cn(
                        "absolute right-1.5 bottom-1.5 size-2 rounded-full border border-[#6B42FA]",
                        wsConnected ? "bg-emerald-300" : "bg-amber-300"
                      )}
                    />
                  )}
                </span>
                <div
                  aria-hidden={sidebarCollapsed}
                  className={cn(
                    "min-w-0 flex-1 pr-3 transition-opacity duration-150",
                    sidebarCollapsed ? "pointer-events-none opacity-0" : "opacity-100"
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold">
                      {activeNode?.name || "Mirage-X"}
                    </span>
                    <span
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        wsConnected ? "live-pulse bg-emerald-300" : "bg-amber-300"
                      )}
                    />
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10px] text-white/85 tabular-nums">
                    :{overview?.mixed_port ?? 17897} · ↓ {formatRate(overview?.traffic.down ?? 0)}
                  </div>
                </div>
              </button>
            </div>

            {/* Stationary Collapse/Expand Toggle (exact same x/y/size in both states) */}
            <div className="flex h-10 w-full items-center justify-between overflow-hidden">
              <button
                type="button"
                data-testid="sidebar-toggle"
                onClick={toggleSidebar}
                aria-label={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
                aria-expanded={!sidebarCollapsed}
                title={sidebarCollapsed ? "展开侧边栏 (Ctrl+B)" : "收起侧边栏 (Ctrl+B)"}
                className="pressable inline-flex h-10 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border/80 bg-surface-subtle/80 text-muted-foreground transition-colors hover:border-border hover:bg-surface-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={sidebarCollapsed ? "open" : "close"}
                    initial={{ opacity: 0, scale: 0.72 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.72 }}
                    transition={SPRING_ICON}
                    className="inline-flex items-center justify-center"
                  >
                    {sidebarCollapsed ? (
                      <PanelLeftOpen className="size-4" aria-hidden="true" />
                    ) : (
                      <PanelLeftClose className="size-4" aria-hidden="true" />
                    )}
                  </motion.span>
                </AnimatePresence>
              </button>
              <kbd
                aria-hidden={sidebarCollapsed}
                className={cn(
                  "select-none whitespace-nowrap rounded-md border border-border/70 bg-surface-subtle/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground/80 transition-opacity duration-150",
                  sidebarCollapsed ? "pointer-events-none opacity-0" : "opacity-100"
                )}
              >
                Ctrl+B
              </kbd>
            </div>
          </div>
        </aside>

        {/* ============================================================
            MOBILE TOP BAR (Adaptive light/dark translucent bar)
           ============================================================ */}
        <header className="sticky top-0 z-30 flex h-13 items-center justify-between border-b border-border bg-[var(--topbar-bg)] px-4 backdrop-blur-md md:hidden">
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.svg"
              alt="Mirage-X"
              className="size-7 shrink-0 rounded-lg shadow-xs"
            />
            <span className="text-[15px] font-bold tracking-tight text-foreground">
              {tab === "overview" ? "Mirage-X" : currentTitle}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-2.5 py-1 font-mono text-[11px] font-medium text-foreground tabular-nums">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  wsConnected ? "live-pulse bg-emerald-500" : "bg-amber-500"
                )}
              />
              :{overview?.mixed_port ?? 17897}
            </span>
            <Button
              size="icon"
              variant="ghost"
              aria-label={themeLabel}
              title={themeLabel}
              onClick={cycleTheme}
            >
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={themeMode}
                  initial={{ opacity: 0, rotate: -65, scale: 0.6 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: 65, scale: 0.6 }}
                  transition={SPRING_POP}
                  className="inline-flex items-center justify-center"
                >
                  <ThemeIcon className="size-4" aria-hidden="true" />
                </motion.span>
              </AnimatePresence>
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="刷新状态"
              onClick={() => void refreshAll()}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </header>

        {/* ============================================================
            MAIN WORKSPACE CANVAS (stable scrollbar-gutter -> ZERO width jump!)
           ============================================================ */}
        <main
          ref={mainRef}
          className={cn(
            "stable-scroll min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 pt-4 pb-28 transition-[margin-left] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] md:h-dvh md:px-6 md:py-6 lg:px-7",
            sidebarCollapsed ? "md:ml-[75px]" : "md:ml-[224px]"
          )}
        >
          <div className="@container/main mx-auto flex w-full min-w-0 max-w-[1120px] flex-col gap-5">
            {/* Desktop Clean Header (auto-wraps gracefully on narrow panes without squeezing) */}
            <div className="hidden min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2 md:flex">
              <h1 className="shrink-0 text-[22px] leading-none font-bold tracking-tight text-foreground">
                {currentTitle}
              </h1>

              <div className="flex flex-wrap items-center gap-2">
                {/* Q-Bounce Pill Mode Switcher (interruptible shared layoutId spring) */}
                <div
                  role="radiogroup"
                  aria-label="路由模式"
                  className="soft-card inline-flex items-center rounded-full border border-border bg-card p-1"
                >
                  {ROUTE_MODES.map((m) => {
                    const active = overview?.mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => void handleModeChange(m.id)}
                        className={cn(
                          "pressable relative cursor-pointer rounded-full px-4 py-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          active
                            ? "text-white"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {active && (
                          <motion.span
                            layoutId="desktop-route-pill"
                            transition={SPRING_PILL_SNAPPY}
                            className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-br from-[#8B62FF] to-[#6B42FA] shadow-[0_4px_12px_rgba(115,75,255,0.3)]"
                          />
                        )}
                        <span className="relative z-10">{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                <Button
                  size="icon"
                  variant="outline"
                  className="size-9 rounded-full"
                  aria-label={themeLabel}
                  title={`${themeLabel}（点击切换）`}
                  onClick={cycleTheme}
                >
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                      key={themeMode}
                      initial={{ opacity: 0, rotate: -65, scale: 0.6 }}
                      animate={{ opacity: 1, rotate: 0, scale: 1 }}
                      exit={{ opacity: 0, rotate: 65, scale: 0.6 }}
                      transition={SPRING_POP}
                      className="inline-flex items-center justify-center"
                    >
                      <ThemeIcon className="size-4" aria-hidden="true" />
                    </motion.span>
                  </AnimatePresence>
                </Button>

                <SafeFloatingMenu
                  trigger={
                    <Button
                      size="icon"
                      variant="outline"
                      className="size-9 rounded-full"
                      aria-label="终端代理命令"
                    >
                      <Terminal className="size-3.5" aria-hidden="true" />
                    </Button>
                  }
                >
                  {(close) => (
                    <div className="flex flex-col gap-2 p-1.5">
                      <code className="block max-w-xs break-all rounded-xl bg-surface-subtle px-2.5 py-2 font-mono text-[11px] text-foreground">
                        {overview?.sysproxy.shell_snippet ||
                          `export http_proxy=http://127.0.0.1:${overview?.mixed_port || 17897}`}
                      </code>
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => {
                          void copyShellEnv();
                          close();
                        }}
                      >
                        {copiedCmd ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                        复制终端命令
                      </Button>
                    </div>
                  )}
                </SafeFloatingMenu>

                <Button
                  size="icon"
                  variant="outline"
                  className="size-9 rounded-full"
                  aria-label="同步状态"
                  onClick={() => void refreshAll()}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Non-intrusive offline reconnect banner if kernel WebSocket drops */}
            {overview !== null && !wsConnected && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-700 dark:text-amber-300"
              >
                <div className="flex items-center gap-2">
                  <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>实时遥测连接已断开，正在自动重连内核…</span>
                </div>
                <Button size="sm" variant="outline" className="h-7 px-2.5 text-[11px]" onClick={() => void refreshAll()}>
                  立即重试
                </Button>
              </div>
            )}

            {/* Instant-mount zero-jitter view panel (opacity-only, zero Y bounce, zero mode=wait stall) */}
            <div key={tab} className="view-panel">
              {tab === "overview" && (
                <OverviewView
                  isDesktop={isDesktop}
                  resolvedTheme={resolvedTheme}
                  overview={overview}
                  history={trafficHistory}
                  onRefresh={() => void refreshAll()}
                  onModeChange={handleModeChange}
                  onNavigate={(next) => switchTab(next as TabId)}
                  onOpenImport={() => setQuickImportOpen(true)}
                />
              )}
              {tab === "nodes" && (
                <NodesSNIView
                  nodes={nodes}
                  groups={groups}
                  onRefresh={() => void refreshAll()}
                />
              )}
              {tab === "connections" && (
                <ConnectionsView
                  snapshot={connections}
                  onRefresh={() => void refreshAll()}
                />
              )}
              {tab === "rules" && (
                <RulesView
                  rules={rules}
                  rawRules={rawRules}
                  onRefresh={() => void refreshAll()}
                />
              )}
              {tab === "settings" && (
                <SettingsView
                  overview={overview}
                  logs={logs}
                  logsPaused={logsPaused}
                  themeMode={themeMode}
                  resolvedTheme={resolvedTheme}
                  onChangeTheme={setThemeMode}
                  onToggleLogsPause={() => setLogsPaused((p) => !p)}
                  onClearLogs={() => void handleClearLogs()}
                  onRefresh={() => void refreshAll()}
                  onNavigate={(next) => switchTab(next as TabId)}
                />
              )}
            </div>
          </div>
        </main>

        {/* ============================================================
            MOBILE FLOATING BOTTOM DOCK (Adaptive frosted light/dark glass)
           ============================================================ */}
        <nav
          aria-label="移动端底部悬浮导航"
          className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto max-w-[400px] md:hidden"
        >
          <div className="grid grid-cols-5 items-center gap-0.5 rounded-[24px] border border-border bg-[var(--dock-bg)] p-1.5 shadow-[0_14px_36px_rgba(107,66,250,0.16),0_2px_8px_rgba(0,0,0,0.12)] backdrop-blur-xl">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "pressable relative flex h-[50px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[18px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "text-white"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-dock-pill"
                      transition={SPRING_JELLY}
                      className="pointer-events-none absolute inset-0 rounded-[18px] bg-gradient-to-br from-[#8B62FF] to-[#6B42FA] shadow-[0_6px_16px_rgba(115,75,255,0.34)]"
                    />
                  )}
                  <motion.span
                    animate={{ y: active ? -1.5 : 0, scale: active ? 1.12 : 1 }}
                    transition={SPRING_ICON}
                    className="relative z-10 flex items-center justify-center"
                  >
                    <Icon className="size-[18px]" aria-hidden="true" />
                    {item.id === "connections" &&
                      (overview?.connections_count ?? 0) > 0 && (
                        <span
                          className={cn(
                            "absolute -top-0.5 -right-1.5 size-1.5 rounded-full",
                            active ? "bg-amber-300" : "bg-primary"
                          )}
                        />
                      )}
                  </motion.span>
                  <span className="relative z-10 text-[10px] leading-none font-medium whitespace-nowrap">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </MotionConfig>
  );
}
