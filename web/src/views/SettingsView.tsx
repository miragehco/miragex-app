import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Monitor,
  Moon,
  Network,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Shield,
  Sliders,
  Stethoscope,
  Sun,
  XCircle,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import {
  api,
  type DiagnosticReport,
  type LogEntry,
  type OverviewSnapshot,
} from "@/lib/api";
import { SPRING_PILL_SNAPPY, cardEnterProps } from "@/lib/motion";
import type { ResolvedTheme, ThemeMode } from "@/lib/theme";
import { cn, formatBytes, formatDuration } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DNSView } from "@/views/DNSView";
import { LogsConfigView } from "@/views/LogsConfigView";

interface SettingsViewProps {
  overview: OverviewSnapshot | null;
  logs: LogEntry[];
  logsPaused: boolean;
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  onChangeTheme: (mode: ThemeMode) => void;
  onToggleLogsPause: () => void;
  onClearLogs: () => void;
  onRefresh: () => void;
  onNavigate: (tab: string) => void;
}

const SNI_CHIP_BG = [
  "bg-blue-500/12 text-blue-600 dark:text-sky-300",
  "bg-amber-500/12 text-amber-700 dark:text-amber-300",
  "bg-rose-500/12 text-rose-600 dark:text-rose-300",
  "bg-surface-active text-[#6B42FA] dark:text-[#C4B2FF]",
];

function TunnelArcGauge({
  ratio,
  label,
  sublabel,
}: {
  ratio: number;
  label: string;
  sublabel: string;
}) {
  const clamped = Math.max(0, Math.min(100, ratio));
  const arcLen = Math.PI * 84;
  const visibleFill = clamped <= 0 ? 0 : Math.max(2, clamped);
  const dashOffset = arcLen * (1 - visibleFill / 100);

  return (
    <div className="relative mx-auto flex w-full max-w-[240px] flex-col items-center pt-1 pb-2">
      <svg
        viewBox="0 0 210 118"
        className="w-full overflow-visible"
        aria-label={`发送数据已传 ${Math.round(clamped)}%`}
      >
        <defs>
          <linearGradient id="mxSettingsArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#7C52FF" />
            <stop offset="38%" stopColor="#FF6F9C" />
            <stop offset="72%" stopColor="#FFB648" />
            <stop offset="100%" stopColor="#4F8BFF" />
          </linearGradient>
        </defs>
        <path
          d="M 21 104 A 84 84 0 0 1 189 104"
          fill="none"
          stroke="var(--arc-track)"
          strokeWidth="16"
          strokeLinecap="round"
        />
        {visibleFill > 0 && (
          <path
            d="M 21 104 A 84 84 0 0 1 189 104"
            fill="none"
            stroke="url(#mxSettingsArcGrad)"
            strokeWidth="16"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
            style={{
              transition: "stroke-dashoffset 450ms cubic-bezier(0.23, 1, 0.32, 1)",
            }}
          />
        )}
      </svg>
      <div className="soft-card -mt-12 flex flex-col items-center rounded-2xl border border-border bg-card px-4 py-2 text-center">
        <span className="font-mono text-sm font-bold text-foreground tabular-nums">
          {label}
        </span>
        <span className="text-[10px] font-medium text-muted-foreground">
          {sublabel}
        </span>
      </div>
    </div>
  );
}

export function SettingsView({
  overview,
  logs,
  logsPaused,
  themeMode,
  resolvedTheme,
  onChangeTheme,
  onToggleLogsPause,
  onClearLogs,
  onRefresh,
  onNavigate,
}: SettingsViewProps) {
  const [rotating, setRotating] = React.useState(false);
  const [diagRunning, setDiagRunning] = React.useState(false);
  const [diagReport, setDiagReport] = React.useState<DiagnosticReport | null>(null);

  // Core inbound/network settings draft
  const [mixedPort, setMixedPort] = React.useState("17897");
  const [httpPort, setHttpPort] = React.useState("0");
  const [socksPort, setSocksPort] = React.useState("0");
  const [bindAddress, setBindAddress] = React.useState("127.0.0.1");
  const [allowLan, setAllowLan] = React.useState(false);
  const [ipv6, setIpv6] = React.useState(true);
  const [logLevel, setLogLevel] = React.useState("info");
  const [coreInit, setCoreInit] = React.useState(false);
  const [savingCore, setSavingCore] = React.useState(false);

  // Mirage-X node L3 shaping & L4 rotation policy draft
  const [shapingEnabled, setShapingEnabled] = React.useState(true);
  const [handshakeFrames, setHandshakeFrames] = React.useState("8");
  const [minJitterMs, setMinJitterMs] = React.useState("1");
  const [maxJitterMs, setMaxJitterMs] = React.useState("6");
  const [steadyPadPct, setSteadyPadPct] = React.useState("3");
  const [rotEnabled, setRotEnabled] = React.useState(true);
  const [minBytesMB, setMinBytesMB] = React.useState("20");
  const [maxBytesMB, setMaxBytesMB] = React.useState("120");
  const [minDurSec, setMinDurSec] = React.useState("180");
  const [maxDurSec, setMaxDurSec] = React.useState("720");
  const [failoverThreshold, setFailoverThreshold] = React.useState("2");
  const [policyNodeName, setPolicyNodeName] = React.useState("");
  const [savingPolicy, setSavingPolicy] = React.useState(false);

  const activeNode = overview?.active_node;
  const snap = activeNode?.snapshot;

  React.useEffect(() => {
    if (!overview || coreInit) return;
    setMixedPort(String(overview.mixed_port ?? 17897));
    setHttpPort(String(overview.port ?? 0));
    setSocksPort(String(overview.socks_port ?? 0));
    setBindAddress(overview.bind_address || "127.0.0.1");
    setAllowLan(Boolean(overview.allow_lan));
    setIpv6(Boolean(overview.ipv6));
    setLogLevel(overview.log_level || "info");
    setCoreInit(true);
  }, [overview, coreInit]);

  React.useEffect(() => {
    if (!activeNode || activeNode.name === policyNodeName) return;
    setPolicyNodeName(activeNode.name);
    setShapingEnabled(Boolean(activeNode.shaping?.enabled));
    setHandshakeFrames(String(activeNode.shaping?.["handshake-frames"] ?? 8));
    setMinJitterMs(String(activeNode.shaping?.["min-jitter-ms"] ?? 1));
    setMaxJitterMs(String(activeNode.shaping?.["max-jitter-ms"] ?? 6));
    setSteadyPadPct(String(activeNode.shaping?.["steady-pad-max-pct"] ?? 3));
    setRotEnabled(Boolean(activeNode.rotation?.enabled));
    setMinBytesMB(
      String(Math.max(1, Math.round((activeNode.rotation?.["min-bytes"] ?? 20971520) / (1024 * 1024))))
    );
    setMaxBytesMB(
      String(Math.max(1, Math.round((activeNode.rotation?.["max-bytes"] ?? 125829120) / (1024 * 1024))))
    );
    setMinDurSec(String(activeNode.rotation?.["min-duration-sec"] ?? 180));
    setMaxDurSec(String(activeNode.rotation?.["max-duration-sec"] ?? 720));
    setFailoverThreshold(String(activeNode.failover_threshold || 2));
  }, [activeNode, policyNodeName]);

  const byteRatioExact =
    snap && snap.byte_limit > 0
      ? Math.min(100, (snap.carrier_bytes / snap.byte_limit) * 100)
      : 0;
  const byteRatio = Math.round(byteRatioExact);
  const remainingBytes =
    snap && snap.byte_limit > 0
      ? Math.max(0, snap.byte_limit - snap.carrier_bytes)
      : 0;
  const ageRatio =
    snap && snap.dur_limit_sec > 0
      ? Math.min(100, Math.round((snap.carrier_age_sec / snap.dur_limit_sec) * 100))
      : 0;

  const handleRotate = async () => {
    if (!activeNode) return;
    setRotating(true);
    try {
      await toast.promise(api.rotateNode(activeNode.name), {
        loading: "轮换伪装载体...",
        success: (res) => {
          onRefresh();
          return `已切换至 ${res.snapshot.active_sni || "新载体"}`;
        },
        error: (err) => `轮换失败: ${err.message}`,
      });
    } finally {
      setRotating(false);
    }
  };

  const resetCoreDraftFromOverview = () => {
    if (!overview) return;
    setMixedPort(String(overview.mixed_port ?? 17897));
    setHttpPort(String(overview.port ?? 0));
    setSocksPort(String(overview.socks_port ?? 0));
    setBindAddress(overview.bind_address || "127.0.0.1");
    setAllowLan(Boolean(overview.allow_lan));
    setIpv6(Boolean(overview.ipv6));
    setLogLevel(overview.log_level || "info");
    toast.info("已恢复为当前运行配置");
  };

  const handleRunDiagnostics = async () => {
    setDiagRunning(true);
    try {
      const report = await api.runDiagnostics();
      setDiagReport(report);
      const errCnt = report.checks.filter((c) => c.status === "error").length;
      if (errCnt === 0) {
        toast.success("全链路自检完成：核心链路正常");
      } else {
        toast.warning(`全链路自检完成：发现 ${errCnt} 项异常`);
      }
    } catch (err) {
      toast.error(`诊断请求失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDiagRunning(false);
    }
  };

  const handleSaveCoreSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const mp = parseInt(mixedPort, 10);
    const hp = parseInt(httpPort, 10);
    const sp = parseInt(socksPort, 10);
    if (Number.isNaN(mp) || mp < 0 || mp > 65535) {
      toast.error("混合端口必须在 0–65535 之间");
      return;
    }
    if (Number.isNaN(hp) || hp < 0 || hp > 65535 || Number.isNaN(sp) || sp < 0 || sp > 65535) {
      toast.error("HTTP / SOCKS5 端口必须在 0–65535 之间");
      return;
    }
    setSavingCore(true);
    try {
      await api.patchConfig({
        "mixed-port": mp,
        port: hp,
        "socks-port": sp,
        "bind-address": bindAddress.trim() || "127.0.0.1",
        "allow-lan": allowLan,
        ipv6,
        "log-level": logLevel,
      });
      toast.success("内核设置已热应用并写入配置文件");
      onRefresh();
    } catch (err) {
      toast.error(`保存失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingCore(false);
    }
  };

  const handleSaveNodePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNode) return;
    const minJ = Math.max(0, parseInt(minJitterMs, 10) || 0);
    const maxJ = Math.max(minJ, parseInt(maxJitterMs, 10) || minJ);
    const padPct = Math.min(50, Math.max(0, parseInt(steadyPadPct, 10) || 0));
    const minB = Math.max(1, parseInt(minBytesMB, 10) || 20) * 1024 * 1024;
    const maxB = Math.max(minB, (parseInt(maxBytesMB, 10) || 120) * 1024 * 1024);
    const minD = Math.max(10, parseInt(minDurSec, 10) || 180);
    const maxD = Math.max(minD, parseInt(maxDurSec, 10) || 720);
    const fo = Math.max(1, parseInt(failoverThreshold, 10) || 2);

    setSavingPolicy(true);
    try {
      await api.updateNodePolicy(activeNode.name, {
        shaping: {
          enabled: shapingEnabled,
          "handshake-frames": Math.max(1, parseInt(handshakeFrames, 10) || 8),
          "min-jitter-ms": minJ,
          "max-jitter-ms": maxJ,
          "min-dummy-frames": activeNode.shaping?.["min-dummy-frames"] ?? 1,
          "max-dummy-frames": activeNode.shaping?.["max-dummy-frames"] ?? 2,
          "steady-pad-max-pct": padPct,
          "bypass-ports": activeNode.shaping?.["bypass-ports"] ?? [53, 3478],
        },
        rotation: {
          enabled: rotEnabled,
          "min-bytes": minB,
          "max-bytes": maxB,
          "min-duration-sec": minD,
          "max-duration-sec": maxD,
        },
        failover_threshold: fo,
      });
      toast.success(`已热更新 ${activeNode.name} 的 L3 整形与 L4 轮换策略`);
      onRefresh();
    } catch (err) {
      toast.error(`策略更新失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingPolicy(false);
    }
  };

  return (
    <Tabs defaultValue="kernel" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList className="flex-wrap">
          <TabsTrigger value="kernel">
            <Sliders className="size-3.5" aria-hidden="true" />
            内核设置
          </TabsTrigger>
          <TabsTrigger value="tunnel">
            <Shield className="size-3.5" aria-hidden="true" />
            隧道载体
          </TabsTrigger>
          <TabsTrigger value="dns">
            <Network className="size-3.5" aria-hidden="true" />
            分流 DNS
          </TabsTrigger>
          <TabsTrigger value="diagnostics">
            <Stethoscope className="size-3.5" aria-hidden="true" />
            诊断与关于
          </TabsTrigger>
          <TabsTrigger value="logs">
            <ScrollText className="size-3.5" aria-hidden="true" />
            日志与配置
          </TabsTrigger>
        </TabsList>
      </div>

      {/* Tab 1: Kernel Settings + Adaptive Theme + Mirage-X Protocol Policy */}
      <TabsContent value="kernel" className="flex flex-col gap-4">
        {/* Appearance & Adaptive Dark Mode Card */}
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4 pb-4">
            <div>
              <div className="text-sm font-semibold text-foreground">外观主题</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                默认自动跟随系统深浅色切换（当前生效：{resolvedTheme === "dark" ? "深色模式" : "浅色模式"}）
              </div>
            </div>

            <div
              role="radiogroup"
              aria-label="外观主题"
              className="inline-flex items-center gap-1 rounded-2xl border border-border bg-surface-subtle p-1"
            >
              {(
                [
                  { id: "system", label: "跟随系统", icon: Monitor },
                  { id: "light", label: "浅色", icon: Sun },
                  { id: "dark", label: "深色", icon: Moon },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = themeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChangeTheme(opt.id)}
                    className={cn(
                      "pressable relative inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "text-white"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="settings-theme-pill"
                        transition={SPRING_PILL_SNAPPY}
                        className="pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-br from-[#8B62FF] to-[#6B42FA] shadow-xs"
                      />
                    )}
                    <Icon className="relative z-10 size-3.5" aria-hidden="true" />
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <div className="grid min-w-0 grid-cols-1 gap-4 @[920px]/main:grid-cols-2">
          {/* Inbound Ports, LAN, IPv6 & Log Level */}
          <Card className="min-w-0 overflow-hidden">
            <CardHeader className="pb-3">
              <div>
                <CardTitle>入站端口与运行参数</CardTitle>
                <CardDescription>修改后即时热重启监听端口并原子写入本地 YAML</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveCoreSettings} className="flex flex-col gap-3.5">
                <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-2.5">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cfg-mixed-port" className="text-[11px] font-medium text-muted-foreground">
                      混合端口
                    </label>
                    <Input
                      id="cfg-mixed-port"
                      type="number"
                      min={0}
                      max={65535}
                      value={mixedPort}
                      onChange={(e) => setMixedPort(e.target.value)}
                      className="h-9 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cfg-http-port" className="text-[11px] font-medium text-muted-foreground">
                      HTTP 端口 (0关)
                    </label>
                    <Input
                      id="cfg-http-port"
                      type="number"
                      min={0}
                      max={65535}
                      value={httpPort}
                      onChange={(e) => setHttpPort(e.target.value)}
                      className="h-9 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cfg-socks-port" className="text-[11px] font-medium text-muted-foreground">
                      SOCKS5 (0关)
                    </label>
                    <Input
                      id="cfg-socks-port"
                      type="number"
                      min={0}
                      max={65535}
                      value={socksPort}
                      onChange={(e) => setSocksPort(e.target.value)}
                      className="h-9 font-mono text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-2.5">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cfg-bind-addr" className="text-[11px] font-medium text-muted-foreground">
                      绑定地址
                    </label>
                    <Input
                      id="cfg-bind-addr"
                      value={bindAddress}
                      onChange={(e) => setBindAddress(e.target.value)}
                      placeholder="127.0.0.1 或 *"
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cfg-log-level" className="text-[11px] font-medium text-muted-foreground">
                      日志级别
                    </label>
                    <select
                      id="cfg-log-level"
                      value={logLevel}
                      onChange={(e) => setLogLevel(e.target.value)}
                      className="h-9 box-border w-full cursor-pointer rounded-xl border border-input bg-surface-subtle px-2.5 py-0 text-xs leading-9 text-foreground outline-none focus-visible:border-primary"
                    >
                      <option value="debug">debug</option>
                      <option value="info">info</option>
                      <option value="warning">warning</option>
                      <option value="error">error</option>
                      <option value="silent">silent</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface-subtle px-3.5">
                  <label className="flex cursor-pointer items-center justify-between py-2.5 text-xs">
                    <div>
                      <div className="font-medium text-foreground">允许局域网连接 (Allow LAN)</div>
                      <div className="text-[11px] text-muted-foreground">允许同局域网设备通过本机端口接入</div>
                    </div>
                    <Switch checked={allowLan} onCheckedChange={setAllowLan} />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between py-2.5 text-xs">
                    <div>
                      <div className="font-medium text-foreground">启用 IPv6 协议栈</div>
                      <div className="text-[11px] text-muted-foreground">允许入站与隧道转发 IPv6 目标地址</div>
                    </div>
                    <Switch checked={ipv6} onCheckedChange={setIpv6} />
                  </label>
                </div>

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={resetCoreDraftFromOverview}>
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    还原
                  </Button>
                  <Button type="submit" variant="default" size="sm" disabled={savingCore}>
                    <Save className="size-3.5" aria-hidden="true" />
                    {savingCore ? "应用中..." : "保存并热应用"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Mirage-X L3 Anti-Detection Shaping & L4 Carrier Rotation Policy */}
          <Card className="min-w-0 overflow-hidden">
            <CardHeader className="pb-3">
              <div>
                <CardTitle>Mirage-X 抗检测与轮换策略</CardTitle>
                <CardDescription>
                  当前节点：{activeNode?.name || "未配置"} · 调整 L3 整形与 L4 大象流自动轮换
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {activeNode ? (
                <form onSubmit={handleSaveNodePolicy} className="flex flex-col gap-3.5">
                  {/* L3 Shaping Section */}
                  <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface-subtle p-3.5">
                    <label className="flex cursor-pointer items-center justify-between text-xs font-semibold text-foreground">
                      <span>L3 抗特征流量整形</span>
                      <Switch checked={shapingEnabled} onCheckedChange={setShapingEnabled} />
                    </label>
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(92px,1fr))] gap-2">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="pol-hs" className="text-[10px] text-muted-foreground">握手帧</label>
                        <Input
                          id="pol-hs"
                          type="number"
                          min={1}
                          max={32}
                          value={handshakeFrames}
                          onChange={(e) => setHandshakeFrames(e.target.value)}
                          className="h-8 bg-card px-2 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="pol-jmin" className="text-[10px] text-muted-foreground">最小抖动ms</label>
                        <Input
                          id="pol-jmin"
                          type="number"
                          min={0}
                          max={200}
                          value={minJitterMs}
                          onChange={(e) => setMinJitterMs(e.target.value)}
                          className="h-8 bg-card px-2 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="pol-jmax" className="text-[10px] text-muted-foreground">最大抖动ms</label>
                        <Input
                          id="pol-jmax"
                          type="number"
                          min={0}
                          max={500}
                          value={maxJitterMs}
                          onChange={(e) => setMaxJitterMs(e.target.value)}
                          className="h-8 bg-card px-2 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="pol-pad" className="text-[10px] text-muted-foreground">填充上限%</label>
                        <Input
                          id="pol-pad"
                          type="number"
                          min={0}
                          max={50}
                          value={steadyPadPct}
                          onChange={(e) => setSteadyPadPct(e.target.value)}
                          className="h-8 bg-card px-2 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  {/* L4 Rotation Section */}
                  <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface-subtle p-3.5">
                    <label className="flex cursor-pointer items-center justify-between text-xs font-semibold text-foreground">
                      <span>L4 大象流自动载体轮换</span>
                      <Switch checked={rotEnabled} onCheckedChange={setRotEnabled} />
                    </label>
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(88px,1fr))] gap-2">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="pol-bmin" className="text-[10px] text-muted-foreground">下限MB</label>
                        <Input
                          id="pol-bmin"
                          type="number"
                          min={1}
                          value={minBytesMB}
                          onChange={(e) => setMinBytesMB(e.target.value)}
                          className="h-8 bg-card px-2 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="pol-bmax" className="text-[10px] text-muted-foreground">上限MB</label>
                        <Input
                          id="pol-bmax"
                          type="number"
                          min={1}
                          value={maxBytesMB}
                          onChange={(e) => setMaxBytesMB(e.target.value)}
                          className="h-8 bg-card px-2 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="pol-dmin" className="text-[10px] text-muted-foreground">寿命下限s</label>
                        <Input
                          id="pol-dmin"
                          type="number"
                          min={10}
                          value={minDurSec}
                          onChange={(e) => setMinDurSec(e.target.value)}
                          className="h-8 bg-card px-2 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="pol-dmax" className="text-[10px] text-muted-foreground">寿命上限s</label>
                        <Input
                          id="pol-dmax"
                          type="number"
                          min={10}
                          value={maxDurSec}
                          onChange={(e) => setMaxDurSec(e.target.value)}
                          className="h-8 bg-card px-2 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="pol-fo" className="text-[10px] text-muted-foreground">回退阈值</label>
                        <Input
                          id="pol-fo"
                          type="number"
                          min={1}
                          max={20}
                          value={failoverThreshold}
                          onChange={(e) => setFailoverThreshold(e.target.value)}
                          className="h-8 bg-card px-2 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button type="submit" variant="default" size="sm" disabled={savingPolicy}>
                      <Save className="size-3.5" aria-hidden="true" />
                      {savingPolicy ? "热重载中..." : "保存协议策略"}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  暂无活动 Mirage-X 节点，请先在「代理」导入节点。
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      {/* Tab 2: Mirage-X Tunnel Carrier Telemetry */}
      <TabsContent value="tunnel" className="flex flex-col gap-4">
        <div className="grid min-w-0 grid-cols-1 gap-4 @[820px]/main:grid-cols-12">
          <Card className="min-w-0 overflow-hidden @[820px]/main:col-span-5">
            <CardHeader className="items-center pb-2">
              <CardTitle className="flex items-center gap-2">
                <Lock className="size-4 text-primary" aria-hidden="true" />
                隧道载体预算
              </CardTitle>
              <Badge variant={snap?.connected ? "live" : "warning"}>
                {snap?.connected ? "已建立" : "待命"}
              </Badge>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-[11px] text-muted-foreground">载体上限</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-foreground tabular-nums">
                    {formatBytes(snap?.byte_limit ?? 0)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">当前已传</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-primary tabular-nums">
                    {formatBytes(snap?.carrier_bytes ?? 0)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">剩余额度</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-foreground tabular-nums">
                    {formatBytes(remainingBytes)}
                  </div>
                </div>
              </div>

              <TunnelArcGauge
                ratio={byteRatioExact}
                label={formatDuration(snap?.carrier_age_sec ?? 0)}
                sublabel="存活时长"
              />

              <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(activeNode?.sni_pool ?? []).slice(0, 3).map((entry, idx) => (
                    <button
                      key={entry.sni}
                      type="button"
                      onClick={() => onNavigate("nodes")}
                      className={cn(
                        "pressable cursor-pointer rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold",
                        SNI_CHIP_BG[idx % SNI_CHIP_BG.length]
                      )}
                    >
                      {entry.sni.replace(/^www\./, "")}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("nodes")}
                  className="shrink-0 cursor-pointer text-[11px] font-semibold text-primary hover:underline"
                >
                  管理池 →
                </button>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0 overflow-hidden @[820px]/main:col-span-7">
            <CardHeader className="flex-wrap items-center pb-3">
              <CardTitle>Mirage-X 协议栈详情</CardTitle>
              <Button
                size="sm"
                variant="default"
                disabled={rotating || !activeNode}
                onClick={() => void handleRotate()}
              >
                <RefreshCw
                  className={cn(rotating && "animate-spin")}
                  aria-hidden="true"
                />
                立即轮换载体
              </Button>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid grid-cols-[repeat(auto-fit,minmax(145px,1fr))] gap-3 rounded-2xl border border-border bg-surface-subtle p-4 text-xs">
                <div>
                  <div className="text-[11px] text-muted-foreground">当前伪装 SNI</div>
                  <div className="mt-1 truncate font-mono font-semibold text-primary">
                    {snap?.active_sni || "待握手"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">封装算法</div>
                  <div className="mt-1 font-mono font-semibold text-foreground">
                    MX-Morph v2
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">棘轮纪元 (W/R)</div>
                  <div className="mt-1 font-mono font-semibold text-foreground tabular-nums">
                    E{snap?.write_epoch ?? 0} / E{snap?.read_epoch ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">活跃物理载体</div>
                  <div className="mt-1 font-mono font-semibold text-foreground tabular-nums">
                    {snap?.active_carriers ?? 0} 条 · L2 流 {snap?.active_streams ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">累计轮换 / 回退</div>
                  <div className="mt-1 font-mono font-semibold text-foreground tabular-nums">
                    {snap?.rotations ?? 0} 次 / {snap?.failovers ?? 0} 次
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">L3 整形抖动</div>
                  <div className="mt-1 font-mono font-semibold text-foreground tabular-nums">
                    {snap?.shaping_enabled && activeNode
                      ? `${activeNode.shaping["min-jitter-ms"]}-${activeNode.shaping["max-jitter-ms"]} ms`
                      : "已关闭"}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-subtle p-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
                    <span>载体字节预算</span>
                    <span>
                      {formatBytes(snap?.carrier_bytes ?? 0)} / {formatBytes(snap?.byte_limit ?? 0)} ({byteRatio}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--arc-track)]">
                    <div
                      className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#8B62FF] to-[#6B42FA] transition-transform duration-300 ease-[var(--ease-spring-snappy)]"
                      style={{ transform: `scaleX(${byteRatio / 100})` }}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
                    <span>载体寿命预算</span>
                    <span>
                      {formatDuration(snap?.carrier_age_sec ?? 0)} / {formatDuration(snap?.dur_limit_sec ?? 0)} ({ageRatio}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--arc-track)]">
                    <div
                      className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#5BA2FF] to-[#3B7EFF] transition-transform duration-300 ease-[var(--ease-spring-snappy)]"
                      style={{ transform: `scaleX(${ageRatio / 100})` }}
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      {/* Tab 3: Split DNS */}
      <TabsContent value="dns">
        <DNSView dns={overview?.dns ?? null} onRefresh={onRefresh} />
      </TabsContent>

      {/* Tab 4: Diagnostics & About */}
      <TabsContent value="diagnostics" className="flex flex-col gap-4">
        <Card>
          <CardHeader className="flex-wrap items-center pb-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Stethoscope className="size-4 text-primary" aria-hidden="true" />
                全链路健康自检与运行环境
              </CardTitle>
              <CardDescription>
                一键核验本地监听端口、分流 DNS、Mirage-X 隧道载体及端到端出口连通性
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="default"
              disabled={diagRunning}
              onClick={() => void handleRunDiagnostics()}
            >
              <RefreshCw className={cn(diagRunning && "animate-spin")} aria-hidden="true" />
              {diagRunning ? "正在自检..." : "运行全链路自检"}
            </Button>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {/* Runtime Info Strip */}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3 rounded-2xl border border-border bg-surface-subtle p-4 text-xs">
              <div>
                <div className="text-[11px] text-muted-foreground">内核版本</div>
                <div className="mt-1 truncate font-mono font-semibold text-foreground">
                  {diagReport?.version || overview?.version || "v2.1.0-miragex-core"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">运行平台 / Go</div>
                <div className="mt-1 truncate font-mono font-semibold text-foreground">
                  {diagReport ? `${diagReport.platform} · ${diagReport.go_version}` : "运行自检查看"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">堆内存 / 协程</div>
                <div className="mt-1 font-mono font-semibold text-foreground tabular-nums">
                  {formatBytes(diagReport?.heap_bytes ?? overview?.memory.inuse ?? 0)}
                  {diagReport ? ` · ${diagReport.goroutines} G` : ""}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">配置文件路径</div>
                <div
                  title={diagReport?.config_path || overview?.config_path || "内存配置"}
                  className="mt-1 truncate font-mono font-semibold text-foreground"
                >
                  {diagReport?.config_path || overview?.config_path || "内存配置"}
                </div>
              </div>
            </div>

            {diagReport ? (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-3">
                {diagReport.checks.map((chk, chkIdx) => (
                  <motion.div
                    key={chk.id}
                    {...cardEnterProps(chkIdx)}
                    className="card-spring flex items-start gap-3 rounded-2xl border border-border bg-surface-subtle p-3.5"
                  >
                    <span className="mt-0.5 shrink-0">
                      {chk.status === "ok" ? (
                        <CheckCircle2 className="size-4.5 text-emerald-500" aria-hidden="true" />
                      ) : chk.status === "warn" ? (
                        <AlertTriangle className="size-4.5 text-amber-500" aria-hidden="true" />
                      ) : (
                        <XCircle className="size-4.5 text-rose-500" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">{chk.label}</span>
                        {chk.latency_ms > 0 && (
                          <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                            {chk.latency_ms} ms
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
                        {chk.detail}
                      </p>
                    </div>
                  </motion.div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-border bg-surface-subtle/60 px-4 py-8 text-center text-xs text-muted-foreground">
                点击右上角「运行全链路自检」，即时检测入站端口、Split DNS、L1-L4 载体与远端出口延迟。
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      {/* Tab 5: Logs & Raw YAML */}
      <TabsContent value="logs">
        <LogsConfigView
          logs={logs}
          paused={logsPaused}
          onTogglePause={onToggleLogsPause}
          onClearLogs={onClearLogs}
          onRefresh={onRefresh}
        />
      </TabsContent>
    </Tabs>
  );
}
