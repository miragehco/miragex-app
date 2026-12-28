import * as React from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Clock,
  Globe,
  HardDrive,
  Plus,
  RefreshCw,
  Shield,
  Terminal,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { api, type OverviewSnapshot } from "@/lib/api";
import { SPRING_PILL_SNAPPY, SPRING_POP, cardEnterProps } from "@/lib/motion";
import type { ResolvedTheme } from "@/lib/theme";
import { cn, formatBytes, formatDuration, formatRate, formatRateCompact } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

declare global {
  interface Window {
    MirageXAndroid?: {
      isVpnRunning: () => boolean;
      toggleVpn: (enable: boolean) => void;
      getAppVersion?: () => string;
    };
  }
}

export interface TrafficPoint {
  time: string;
  up: number;
  down: number;
}

interface OverviewViewProps {
  isDesktop: boolean;
  resolvedTheme: ResolvedTheme;
  overview: OverviewSnapshot | null;
  history: TrafficPoint[];
  onRefresh: () => void;
  onModeChange: (mode: "rule" | "global" | "direct") => Promise<void>;
  onNavigate: (tab: string) => void;
  onOpenImport: () => void;
}

const ROUTE_MODES = [
  { id: "rule", label: "规则" },
  { id: "global", label: "全局" },
  { id: "direct", label: "直连" },
] as const;

export function OverviewView({
  isDesktop,
  resolvedTheme,
  overview,
  history,
  onRefresh,
  onModeChange,
  onNavigate,
  onOpenImport,
}: OverviewViewProps) {
  const [rotating, setRotating] = React.useState(false);
  const [probing, setProbing] = React.useState(false);
  const [quickDelay, setQuickDelay] = React.useState<number | null>(null);
  const [copiedCmd, setCopiedCmd] = React.useState(false);

  const isAndroidApp =
    typeof window !== "undefined" && typeof window.MirageXAndroid !== "undefined";
  const [androidVpnOn, setAndroidVpnOn] = React.useState<boolean>(() =>
    isAndroidApp ? Boolean(window.MirageXAndroid?.isVpnRunning?.()) : false
  );

  React.useEffect(() => {
    if (!isAndroidApp) return;
    const sync = () => {
      setAndroidVpnOn(Boolean(window.MirageXAndroid?.isVpnRunning?.()));
    };
    const onNativeEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ running?: boolean }>).detail;
      if (typeof detail?.running === "boolean") {
        setAndroidVpnOn(detail.running);
      } else {
        sync();
      }
      onRefresh();
    };
    sync();
    window.addEventListener("miragex-android-vpn", onNativeEvent);
    return () => window.removeEventListener("miragex-android-vpn", onNativeEvent);
  }, [isAndroidApp, onRefresh]);

  const handleAndroidVpnToggle = (next: boolean) => {
    if (!window.MirageXAndroid) return;
    try {
      window.MirageXAndroid.toggleVpn(next);
      toast.info(next ? "正在请求启动 Android VPN..." : "正在停止 Android VPN...");
    } catch (err) {
      toast.error(`切换 VPN 失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const activeNode = overview?.active_node;
  const snap = activeNode?.snapshot;
  const displayDelay =
    quickDelay ??
    (activeNode && activeNode.history.length > 0
      ? activeNode.history[activeNode.history.length - 1].delay
      : null);

  const handleQuickProbe = async () => {
    if (!activeNode) {
      toast.error("当前没有可测速的活动节点");
      return;
    }
    setProbing(true);
    try {
      await toast.promise(api.testNode(activeNode.name), {
        loading: `测速 ${activeNode.name}...`,
        success: (res) => {
          setQuickDelay(res.delay);
          onRefresh();
          return `${activeNode.name}: ${res.delay} ms${res.exit_ip ? ` · 出口 ${res.exit_ip}` : ""}`;
        },
        error: (err) => `测速失败: ${err.message}`,
      });
    } finally {
      setProbing(false);
    }
  };

  const handleRotate = async () => {
    if (!activeNode) {
      toast.error("当前没有可轮换的 Mirage-X 节点");
      return;
    }
    setRotating(true);
    try {
      await toast.promise(api.rotateNode(activeNode.name), {
        loading: "切换伪装 SNI...",
        success: (res) => {
          onRefresh();
          return `已切换至 ${res.snapshot.active_sni || "新载体"}（累计 ${res.snapshot.rotations} 次）`;
        },
        error: (err) => `轮换失败: ${err.message}`,
      });
    } finally {
      setRotating(false);
    }
  };

  const handleSysProxyToggle = async (next: boolean) => {
    await toast.promise(api.toggleSysProxy(next), {
      loading: next ? "开启系统代理..." : "关闭系统代理...",
      success: () => {
        onRefresh();
        return next ? "系统代理已开启" : "系统代理已关闭";
      },
      error: (err) => `切换失败: ${err.message}`,
    });
  };

  const handleTUNToggle = async (next: boolean) => {
    try {
      const res = await api.toggleTUN(next, overview?.tun.device || "miragex0");
      onRefresh();
      toast.success(res.running ? `TUN ${res.device} 已启动` : "TUN 已停止");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(msg, {
        description: overview?.tun.setup_hint
          ? `授权命令：${overview.tun.setup_hint}`
          : undefined,
        duration: 7000,
      });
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

  const tooltipStyle =
    resolvedTheme === "dark"
      ? {
          backgroundColor: "#1B233C",
          color: "#F1F4FD",
          border: "1px solid rgba(167,179,224,0.18)",
          borderRadius: "12px",
          fontSize: "12px",
          boxShadow: "0 12px 30px rgba(0,0,0,0.45)",
        }
      : {
          backgroundColor: "#FFFFFF",
          color: "#1E2438",
          border: "1px solid #E6E9F6",
          borderRadius: "12px",
          fontSize: "12px",
          boxShadow: "0 12px 30px rgba(30,36,56,0.16)",
        };

  if (overview === null) {
    return (
      <div className="flex min-w-0 flex-col gap-5" aria-busy="true" aria-label="正在加载内核状态">
        <div className="grid min-w-0 grid-cols-1 gap-5 @[840px]/main:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-4 @[840px]/main:col-span-5">
            <div className="skeleton-block h-[146px] rounded-[22px]" />
            <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3.5">
              <div className="skeleton-block h-[132px] rounded-[20px]" />
              <div className="skeleton-block h-[132px] rounded-[20px]" />
            </div>
          </div>
          <div className="skeleton-block h-[296px] rounded-[24px] @[840px]/main:col-span-7" />
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-5 @[520px]/main:grid-cols-2 @[780px]/main:grid-cols-3">
          <div className="skeleton-block h-[84px] rounded-[20px]" />
          <div className="skeleton-block h-[84px] rounded-[20px]" />
          <div className="skeleton-block h-[84px] rounded-[20px] @[520px]/main:col-span-2 @[780px]/main:col-span-1" />
        </div>
      </div>
    );
  }

  if (isDesktop) {
    return (
      /* ============================================================
         DESKTOP DASHBOARD (Container-query auto-reflow: never squashes on narrow panes)
         ============================================================ */
      <div className="flex min-w-0 flex-col gap-5">
        <div className="grid min-w-0 grid-cols-1 gap-5 @[840px]/main:grid-cols-12">
          {/* Left 5 cols on wide canvas / full width stack on narrow panes */}
          <div className="flex min-w-0 flex-col gap-4 @[840px]/main:col-span-5">
            <motion.div
              {...cardEnterProps(0)}
              className="flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-[22px] bg-gradient-to-br from-[#5BA2FF] to-[#3B7EFF] p-5 text-white shadow-[0_14px_28px_rgba(59,126,255,0.26)]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/22 backdrop-blur-xs">
                    <Shield className="size-5 text-white" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-base font-bold">
                        {activeNode ? activeNode.name : "未配置节点"}
                      </span>
                      <span
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          snap?.connected ? "live-pulse bg-emerald-300" : "bg-amber-300"
                        )}
                      />
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-white/85">
                      {activeNode
                        ? `${activeNode.server}:${activeNode.port}`
                        : "请先导入节点"}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <AnimatePresence mode="popLayout">
                    {displayDelay !== null && (
                      <motion.span
                        key={displayDelay}
                        initial={{ opacity: 0, scale: 0.78 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.78 }}
                        transition={SPRING_POP}
                        className="rounded-full bg-black/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums"
                      >
                        {displayDelay} ms
                      </motion.span>
                    )}
                  </AnimatePresence>
                  <button
                    type="button"
                    onClick={() => onNavigate("nodes")}
                    className="pressable inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs hover:bg-white/30"
                  >
                    切换
                    <ChevronRight className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/15 px-3.5 py-2 text-xs">
                <div className="min-w-0 flex-1 overflow-hidden font-mono text-white/95">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                      key={snap?.active_sni || "idle"}
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      transition={SPRING_POP}
                      className="block truncate"
                    >
                      SNI · {snap?.active_sni || "待握手"}
                    </motion.span>
                  </AnimatePresence>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={probing || !activeNode}
                    onClick={() => void handleQuickProbe()}
                    className="pressable inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/30 disabled:opacity-60"
                  >
                    <Zap className="size-3" aria-hidden="true" />
                    {probing ? "测速中" : "测速"}
                  </button>
                  <button
                    type="button"
                    disabled={rotating || !activeNode}
                    onClick={() => void handleRotate()}
                    className="pressable inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-white px-2.5 py-1 text-[11px] font-semibold text-[#356FE8] shadow-xs hover:bg-white/95 disabled:opacity-60"
                  >
                    <RefreshCw
                      className={cn("size-3", rotating && "animate-spin")}
                      aria-hidden="true"
                    />
                    轮换
                  </button>
                </div>
              </div>
            </motion.div>

            <motion.div
              {...cardEnterProps(1)}
              className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3.5"
            >
              <Card className="card-spring flex min-w-0 flex-col justify-between overflow-hidden p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-blue-500/12 text-[#3B7EFF] dark:text-sky-400">
                    <Globe className="size-4.5" aria-hidden="true" />
                  </span>
                  <Switch
                    aria-label="切换系统代理"
                    checked={Boolean(overview?.sysproxy.enabled)}
                    disabled={!overview?.sysproxy.supported}
                    onCheckedChange={(v) => void handleSysProxyToggle(v)}
                  />
                </div>
                <div className="mt-4">
                  <div className="text-sm font-semibold text-foreground">系统代理</div>
                  <div className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                    {overview?.sysproxy.enabled
                      ? `已开启 · :${overview?.mixed_port ?? 17897}`
                      : `已关闭 · :${overview?.mixed_port ?? 17897}`}
                  </div>
                </div>
              </Card>

              <Card className="card-spring flex min-w-0 flex-col justify-between overflow-hidden p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-surface-active text-primary">
                    <HardDrive className="size-4.5" aria-hidden="true" />
                  </span>
                  <Switch
                    aria-label="切换 TUN 模式"
                    checked={Boolean(overview?.tun.running)}
                    disabled={!overview?.tun.supported}
                    onCheckedChange={(v) => void handleTUNToggle(v)}
                  />
                </div>
                <div className="mt-4">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <span>TUN 模式</span>
                    {overview && !overview.tun.supported ? (
                      <Badge variant="secondary">仅 Linux</Badge>
                    ) : overview && !overview.tun.privileged ? (
                      <Badge variant="warning">需授权</Badge>
                    ) : null}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                    {!overview?.tun.supported
                      ? "请使用系统代理"
                      : overview?.tun.running
                        ? overview.tun.device
                        : "虚拟网卡接管"}
                  </div>
                </div>
              </Card>
            </motion.div>
          </div>

          {/* Right 7 cols on wide canvas / full-width below on narrow panes */}
          <motion.div
            {...cardEnterProps(2)}
            data-testid="traffic-chart-card"
            className="flex min-w-0 flex-col justify-between overflow-hidden rounded-[24px] bg-gradient-to-br from-[#8D61FF] via-[#7448FC] to-[#5F3CF4] p-5 text-white shadow-[0_18px_40px_rgba(115,75,255,0.28)] @[840px]/main:col-span-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold tracking-wider text-white/80 uppercase">
                  网络速率
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-3">
                  <span className="min-w-[116px] font-mono text-2xl font-bold tabular-nums">
                    ↓ {formatRate(overview?.traffic.down ?? 0)}
                  </span>
                  <span className="min-w-[82px] font-mono text-xs text-white/85 tabular-nums">
                    ↑ {formatRate(overview?.traffic.up ?? 0)}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-3 text-[11px] whitespace-nowrap text-white/90">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-white" />
                  下行
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[#FFD166]" />
                  上行
                </span>
              </div>
            </div>

            <div
              data-testid="traffic-chart-box"
              className="relative mt-3 h-[215px] min-h-[215px] w-full min-w-0 overflow-hidden [contain:layout_paint]"
            >
              <div className="absolute inset-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <AreaChart
                    data={history}
                    margin={{ top: 10, right: 22, left: -4, bottom: 0 }}
                  >
                  <defs>
                    <linearGradient id="mxWhiteArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#FFFFFF" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="mxGoldArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FFD166" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#FFD166" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    stroke="rgba(255,255,255,0.14)"
                    strokeDasharray="3 4"
                  />
                  <XAxis
                    dataKey="time"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "rgba(255,255,255,0.75)", fontSize: 11 }}
                    minTickGap={30}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={68}
                    domain={[0, (dataMax: number) => Math.max(1024, Math.ceil(dataMax * 1.25))]}
                    tick={{ fill: "rgba(255,255,255,0.75)", fontSize: 11 }}
                    tickFormatter={(v: number) => formatRateCompact(v)}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(val, name) => [
                      formatRate(Number(val ?? 0)),
                      name === "down" ? "下行速率" : "上行速率",
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="down"
                    stroke="#FFFFFF"
                    strokeWidth={2.4}
                    fill="url(#mxWhiteArea)"
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="up"
                    stroke="#FFD166"
                    strokeWidth={2}
                    fill="url(#mxGoldArea)"
                    isAnimationActive={false}
                  />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Bottom Row: Auto-Reflow Summary Cards (3 cols wide, 2+1 balanced medium, 1 col narrow) */}
        <motion.div
          {...cardEnterProps(3)}
          className="grid min-w-0 grid-cols-1 gap-4 @[520px]/main:grid-cols-2 @[780px]/main:grid-cols-3 @[780px]/main:gap-5"
        >
          <Card className="card-spring min-w-0 overflow-hidden">
            <CardContent className="flex items-center justify-between gap-3 pt-4 pb-4">
              <div className="min-w-0">
                <div className="text-xs font-medium text-muted-foreground">流量统计</div>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 font-mono text-sm font-bold text-foreground tabular-nums">
                  <span>↓ {formatBytes(overview?.download_total ?? 0)}</span>
                  <span className="text-xs font-semibold text-muted-foreground">
                    ↑ {formatBytes(overview?.upload_total ?? 0)}
                  </span>
                </div>
              </div>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/14 text-amber-600 dark:text-amber-400">
                <ArrowDown className="size-4.5" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>

          <Card
            role="button"
            tabIndex={0}
            onClick={() => onNavigate("connections")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onNavigate("connections");
              }
            }}
            className="card-spring pressable min-w-0 cursor-pointer overflow-hidden hover:border-primary/40"
          >
            <CardContent className="flex items-center justify-between gap-3 pt-4 pb-4">
              <div className="min-w-0">
                <div className="text-xs font-medium text-muted-foreground">活跃连接 / 内存</div>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono text-sm font-bold text-foreground tabular-nums">
                  <span>{overview?.connections_count ?? 0} 条</span>
                  <span className="text-xs font-medium text-muted-foreground">
                    · {formatBytes(overview?.memory.inuse ?? 0)}
                  </span>
                </div>
              </div>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-rose-500/14 text-rose-500 dark:text-rose-400">
                <Activity className="size-4.5" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>

          <Card className="card-spring min-w-0 overflow-hidden @[520px]/main:col-span-2 @[780px]/main:col-span-1">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4 pb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground tabular-nums">
                  <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">运行 {formatDuration(overview?.uptime_sec ?? 0)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="primary" onClick={onOpenImport}>
                    <Plus className="size-3.5" aria-hidden="true" />
                    导入节点
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void copyShellEnv()}>
                    {copiedCmd ? (
                      <Check className="size-3.5 text-emerald-500" aria-hidden="true" />
                    ) : (
                      <Terminal className="size-3.5" aria-hidden="true" />
                    )}
                    终端
                  </Button>
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold text-primary tabular-nums @[780px]/main:hidden @[960px]/main:inline">
                :{overview?.mixed_port ?? 17897}
              </span>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    );
  }

  /* ============================================================
     MOBILE HOME
     ============================================================ */
  return (
    <div className="flex min-w-0 flex-col gap-3.5">
      <motion.div
        {...cardEnterProps(0)}
        className="min-w-0 overflow-hidden rounded-[24px] bg-gradient-to-br from-[#8D61FF] via-[#7448FC] to-[#5F3CF4] p-4 text-white shadow-[0_16px_34px_rgba(115,75,255,0.28)]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/20 backdrop-blur-xs">
              <Shield className="size-4.5 text-white" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold">
                  {activeNode?.name || "未配置节点"}
                </span>
                <span
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    snap?.connected ? "live-pulse bg-emerald-300" : "bg-amber-300"
                  )}
                />
              </div>
              <div className="truncate font-mono text-[11px] text-white/80">
                SNI · {snap?.active_sni || "待握手"}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("nodes")}
            className="pressable shrink-0 cursor-pointer rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            切节点
          </button>
        </div>

        <div
          role="radiogroup"
          aria-label="移动端路由模式"
          className="mt-3.5 grid grid-cols-3 gap-1 rounded-2xl bg-black/18 p-1"
        >
          {ROUTE_MODES.map((m) => {
            const active = overview?.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => void onModeChange(m.id)}
                className={cn(
                  "pressable relative cursor-pointer rounded-xl py-1.5 text-xs font-semibold",
                  active ? "text-[#6B42FA]" : "text-white/80"
                )}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-route-pill"
                    transition={SPRING_PILL_SNAPPY}
                    className="pointer-events-none absolute inset-0 rounded-xl bg-white shadow-xs"
                  />
                )}
                <span className="relative z-10">{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-4">
            <div className="min-w-[74px]">
              <div className="flex items-center gap-1 text-[10px] text-white/75">
                <ArrowDown className="size-3" aria-hidden="true" />
                下行
              </div>
              <div className="font-mono text-sm font-bold tabular-nums">
                {formatRate(overview?.traffic.down ?? 0)}
              </div>
            </div>
            <div className="h-6 w-px bg-white/20" />
            <div className="min-w-[74px]">
              <div className="flex items-center gap-1 text-[10px] text-white/75">
                <ArrowUp className="size-3 text-[#FFD166]" aria-hidden="true" />
                上行
              </div>
              <div className="font-mono text-sm font-bold tabular-nums">
                {formatRate(overview?.traffic.up ?? 0)}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 text-[10px] whitespace-nowrap text-white/85">
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
              <span className="size-1.5 shrink-0 rounded-full bg-white" />
              下行
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
              <span className="size-1.5 shrink-0 rounded-full bg-[#FFD166]" />
              上行
            </span>
          </div>
        </div>

        <div className="relative mt-2 h-[100px] min-h-[100px] w-full min-w-0 overflow-hidden [contain:layout_paint]">
          <div className="absolute inset-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart
                data={history}
                margin={{ top: 4, right: 8, left: -2, bottom: 0 }}
              >
              <defs>
                <linearGradient id="mxDownMobClean" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.32} />
                  <stop offset="100%" stopColor="#FFFFFF" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <YAxis
                axisLine={false}
                tickLine={false}
                width={64}
                domain={[0, (dataMax: number) => Math.max(1024, Math.ceil(dataMax * 1.25))]}
                tick={{ fill: "rgba(255,255,255,0.75)", fontSize: 10 }}
                tickFormatter={(v: number) => formatRateCompact(v)}
              />
              <Area
                type="monotone"
                dataKey="down"
                stroke="#FFFFFF"
                strokeWidth={2}
                fill="url(#mxDownMobClean)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="up"
                stroke="#FFD166"
                strokeWidth={1.6}
                fill="none"
                isAnimationActive={false}
              />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </motion.div>

      <motion.div {...cardEnterProps(1)} className="grid grid-cols-2 gap-3">
        <div className="flex flex-col justify-between gap-3 rounded-[20px] bg-gradient-to-br from-[#5BA2FF] to-[#3B7EFF] p-3.5 text-white shadow-[0_10px_22px_rgba(59,126,255,0.22)]">
          <div className="flex items-center justify-between">
            <Globe className="size-4.5 text-white" aria-hidden="true" />
            {isAndroidApp ? (
              <Switch
                aria-label="切换 Android VPN"
                checked={androidVpnOn || Boolean(overview?.tun.running)}
                onCheckedChange={(v) => handleAndroidVpnToggle(v)}
                className="bg-white/30 data-[state=checked]:bg-emerald-400"
              />
            ) : (
              <Switch
                aria-label="切换系统代理"
                checked={Boolean(overview?.sysproxy.enabled)}
                disabled={!overview?.sysproxy.supported}
                onCheckedChange={(v) => void handleSysProxyToggle(v)}
                className="bg-white/30 data-[state=checked]:bg-emerald-400"
              />
            )}
          </div>
          <div>
            <div className="text-xs font-semibold">
              {isAndroidApp ? "VPN 全局代理" : "系统代理"}
            </div>
            <div className="font-mono text-[10px] text-white/85 tabular-nums">
              {isAndroidApp
                ? androidVpnOn || overview?.tun.running
                  ? "TUN 已接管"
                  : "点击开启"
                : `:${overview?.mixed_port ?? 17897}`}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={rotating || !activeNode}
          onClick={() => void handleRotate()}
          className="pressable flex cursor-pointer flex-col justify-between gap-3 rounded-[20px] bg-gradient-to-br from-[#F6B038] to-[#EB8315] p-3.5 text-left text-white shadow-[0_10px_22px_rgba(235,131,21,0.24)]"
        >
          <RefreshCw
            className={cn("size-4.5 text-white", rotating && "animate-spin")}
            aria-hidden="true"
          />
          <div>
            <div className="text-xs font-semibold">轮换 SNI</div>
            <div className="truncate font-mono text-[10px] text-white/90 tabular-nums">
              已换 {snap?.rotations ?? 0} 次
            </div>
          </div>
        </button>
      </motion.div>

      <Card>
        <CardContent className="flex items-center justify-between gap-3 pt-3.5 pb-3.5">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-xl bg-surface-active text-primary">
              <HardDrive className="size-4" aria-hidden="true" />
            </span>
            <div>
              <div className="text-xs font-semibold text-foreground">TUN 虚拟网卡</div>
              <div className="font-mono text-[11px] text-muted-foreground">
                {!overview?.tun.supported
                  ? "仅 Linux 支持"
                  : overview?.tun.running
                    ? overview.tun.device
                    : overview?.tun.privileged
                      ? "待开启"
                      : "需 CAP_NET_ADMIN"}
              </div>
            </div>
          </div>
          <Switch
            aria-label="切换 TUN 模式"
            checked={Boolean(overview?.tun.running)}
            disabled={!overview?.tun.supported}
            onCheckedChange={(v) => void handleTUNToggle(v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid grid-cols-3 divide-x divide-border pt-3 pb-3 text-center">
          <div className="px-2">
            <div className="text-[10px] text-muted-foreground">累计下行</div>
            <div className="mt-0.5 font-mono text-xs font-bold text-foreground tabular-nums">
              {formatBytes(overview?.download_total ?? 0)}
            </div>
          </div>
          <div className="px-2">
            <div className="text-[10px] text-muted-foreground">活跃连接</div>
            <div className="mt-0.5 font-mono text-xs font-bold text-primary tabular-nums">
              {overview?.connections_count ?? 0} 条
            </div>
          </div>
          <div className="px-2">
            <div className="text-[10px] text-muted-foreground">内核内存</div>
            <div className="mt-0.5 font-mono text-xs font-bold text-foreground tabular-nums">
              {formatBytes(overview?.memory.inuse ?? 0)}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-2.5">
        <Button variant="primary" size="sm" className="h-10 w-full rounded-2xl" onClick={onOpenImport}>
          <Plus className="size-3.5" aria-hidden="true" />
          导入节点
        </Button>
        <Button variant="outline" size="sm" className="h-10 w-full rounded-2xl" onClick={() => void copyShellEnv()}>
          {copiedCmd ? (
            <Check className="size-3.5 text-emerald-500" aria-hidden="true" />
          ) : (
            <Terminal className="size-3.5" aria-hidden="true" />
          )}
          复制终端代理
        </Button>
      </div>
    </div>
  );
}
