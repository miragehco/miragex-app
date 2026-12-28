import * as React from "react";
import { Eraser, Save, Search } from "lucide-react";
import { toast } from "sonner";
import { api, type DNSQueryRecord, type DNSStats } from "@/lib/api";
import { formatTimeShort } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

interface DNSViewProps {
  dns: DNSStats | null;
  onRefresh: () => void;
}

function parseList(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function DNSView({ dns, onRefresh }: DNSViewProps) {
  const [domain, setDomain] = React.useState("www.google.com");
  const [testing, setTesting] = React.useState(false);
  const [savingDNS, setSavingDNS] = React.useState(false);
  const [lastResult, setLastResult] = React.useState<DNSQueryRecord | null>(null);

  const [listenAddr, setListenAddr] = React.useState(dns?.listen || "127.0.0.1:1053");
  const [enhancedMode, setEnhancedMode] = React.useState(dns?.enhanced_mode || "redir-host");
  const [nameserversText, setNameserversText] = React.useState(
    (dns?.nameservers || ["223.5.5.5:53", "119.29.29.29:53"]).join(", ")
  );
  const [fallbacksText, setFallbacksText] = React.useState(
    (dns?.fallbacks || ["1.1.1.1:53", "8.8.8.8:53"]).join(", ")
  );

  const dnsSyncKey = [
    dns?.listen || "",
    dns?.enhanced_mode || "",
    (dns?.nameservers || []).join(","),
    (dns?.fallbacks || []).join(","),
  ].join("|");

  React.useEffect(() => {
    if (!dns) return;
    setListenAddr(dns.listen || "127.0.0.1:1053");
    setEnhancedMode(dns.enhanced_mode || "redir-host");
    if (dns.nameservers?.length) {
      setNameserversText(dns.nameservers.join(", "));
    }
    if (dns.fallbacks?.length) {
      setFallbacksText(dns.fallbacks.join(", "));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dnsSyncKey]);

  const handleToggleDNS = async (enable: boolean) => {
    await toast.promise(
      api.updateDNS({
        enable,
        listen: listenAddr.trim() || dns?.listen || "127.0.0.1:1053",
        "enhanced-mode": enhancedMode || dns?.enhanced_mode || "redir-host",
        nameserver: parseList(nameserversText),
        fallback: parseList(fallbacksText),
      }),
      {
        loading: enable ? "启动分流 DNS..." : "停止分流 DNS...",
        success: () => {
          onRefresh();
          return enable ? `已监听 ${listenAddr.trim() || dns?.listen || "127.0.0.1:1053"}` : "已关闭分流 DNS";
        },
        error: (err) => `设置失败: ${err.message}`,
      }
    );
  };

  const handleSaveDNSConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const ns = parseList(nameserversText);
    const fb = parseList(fallbacksText);
    if (ns.length === 0) {
      toast.error("请至少填写一个国内直连上游 DNS");
      return;
    }
    if (fb.length === 0) {
      toast.error("请至少填写一个海外代理上游 DNS");
      return;
    }
    setSavingDNS(true);
    try {
      await api.updateDNS({
        enable: Boolean(dns?.enabled),
        listen: listenAddr.trim() || "127.0.0.1:1053",
        "enhanced-mode": enhancedMode || "redir-host",
        nameserver: ns,
        fallback: fb,
      });
      toast.success("分流 DNS 上游与监听已更新");
      onRefresh();
    } catch (err) {
      toast.error(`保存失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingDNS(false);
    }
  };

  const handleFlush = async () => {
    await toast.promise(api.flushDNS(), {
      loading: "清空缓存...",
      success: () => {
        onRefresh();
        return "缓存已清空";
      },
      error: (err) => `清空失败: ${err.message}`,
    });
  };

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = domain.trim();
    if (!target) return;
    setTesting(true);
    try {
      const rec = await api.resolveDNS(target, "A");
      setLastResult(rec);
      onRefresh();
      if (rec.error) {
        toast.error(`解析失败: ${rec.error}`);
      } else {
        toast.success(
          `${rec.domain} → [${rec.route}] ${rec.answers.join(", ") || "无记录"} (${rec.latency_ms} ms)`
        );
      }
    } catch (err) {
      toast.error(`请求失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTesting(false);
    }
  };

  const recent = [...(dns?.recent ?? [])].reverse();

  return (
    <div className="flex flex-col gap-3.5">
      {/* Top Control Bar */}
      <Card>
        <CardContent className="flex flex-col gap-3.5 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-foreground">
              <Switch
                checked={Boolean(dns?.enabled)}
                onCheckedChange={(v) => void handleToggleDNS(v)}
              />
              <span>分流 DNS</span>
              <span className="font-mono text-[11px] font-normal text-muted-foreground">
                {dns?.enabled ? dns.listen : "已关闭"}
              </span>
            </label>
            <Button size="sm" variant="outline" onClick={() => void handleFlush()}>
              <Eraser aria-hidden="true" />
              清缓存 ({dns?.cache_entries ?? 0})
            </Button>
          </div>

          {/* Unified 4-metric pastel-accent strip (auto-reflows 2x2 -> 4x1) */}
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border text-center @[480px]/main:grid-cols-4">
            <div className="bg-surface-subtle px-2 py-3">
              <div className="text-[10px] text-muted-foreground">总查询</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-foreground tabular-nums">
                {dns?.total_queries ?? 0}
              </div>
            </div>
            <div className="bg-surface-subtle px-2 py-3">
              <div className="text-[10px] text-muted-foreground">代理</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-primary tabular-nums">
                {dns?.proxied_count ?? 0}
              </div>
            </div>
            <div className="bg-surface-subtle px-2 py-3">
              <div className="text-[10px] text-muted-foreground">直连</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-[#3B7EFF] tabular-nums">
                {dns?.direct_count ?? 0}
              </div>
            </div>
            <div className="bg-surface-subtle px-2 py-3">
              <div className="text-[10px] text-muted-foreground">缓存</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-[#FF5B8C] tabular-nums">
                {dns?.cache_hits ?? 0}
              </div>
            </div>
          </div>

          {/* Inline Split DNS Upstream & Listener Configuration (container-query adaptive) */}
          <form
            onSubmit={handleSaveDNSConfig}
            className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-surface-subtle p-3.5 @[520px]/main:grid-cols-2 @[880px]/main:grid-cols-12"
          >
            <div className="min-w-0 @[880px]/main:col-span-2">
              <label
                htmlFor="dns-listen"
                className="mb-1 block text-[11px] font-medium text-muted-foreground"
              >
                监听地址
              </label>
              <Input
                id="dns-listen"
                value={listenAddr}
                onChange={(e) => setListenAddr(e.target.value)}
                placeholder="127.0.0.1:1053"
                className="h-8 bg-card font-mono text-xs tabular-nums"
              />
            </div>
            <div className="min-w-0 @[880px]/main:col-span-2">
              <label
                htmlFor="dns-mode"
                className="mb-1 block text-[11px] font-medium text-muted-foreground"
              >
                增强模式
              </label>
              <select
                id="dns-mode"
                value={enhancedMode}
                onChange={(e) => setEnhancedMode(e.target.value)}
                className="h-8 box-border w-full cursor-pointer rounded-xl border border-input bg-card px-2.5 py-0 text-xs leading-8 text-foreground outline-none focus-visible:border-primary"
              >
                <option value="redir-host">redir-host</option>
                <option value="fake-ip">fake-ip</option>
              </select>
            </div>
            <div className="min-w-0 @[880px]/main:col-span-3">
              <label
                htmlFor="dns-nameservers"
                className="mb-1 block text-[11px] font-medium text-muted-foreground"
              >
                国内直连上游（逗号分隔）
              </label>
              <Input
                id="dns-nameservers"
                value={nameserversText}
                onChange={(e) => setNameserversText(e.target.value)}
                placeholder="223.5.5.5:53, 119.29.29.29:53"
                className="h-8 bg-card font-mono text-xs"
              />
            </div>
            <div className="min-w-0 @[880px]/main:col-span-3">
              <label
                htmlFor="dns-fallbacks"
                className="mb-1 block text-[11px] font-medium text-muted-foreground"
              >
                海外代理上游（逗号分隔）
              </label>
              <Input
                id="dns-fallbacks"
                value={fallbacksText}
                onChange={(e) => setFallbacksText(e.target.value)}
                placeholder="1.1.1.1:53, 8.8.8.8:53"
                className="h-8 bg-card font-mono text-xs"
              />
            </div>
            <div className="flex items-end @[520px]/main:col-span-2 @[880px]/main:col-span-2">
              <Button
                type="submit"
                variant="default"
                size="sm"
                className="h-8 w-full px-2.5"
                disabled={savingDNS}
              >
                <Save aria-hidden="true" />
                <span>{savingDNS ? "保存中..." : "保存"}</span>
              </Button>
            </div>
          </form>

          {/* Domain Lookup Tester */}
          <form onSubmit={handleResolve} className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="输入域名测试分流路径..."
                className="pl-9 font-mono text-xs"
              />
            </div>
            <Button type="submit" variant="default" size="sm" className="h-9 shrink-0" disabled={testing}>
              {testing ? "解析中..." : "实测"}
            </Button>
          </form>

          {lastResult && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/30 bg-surface-active px-3.5 py-2.5 text-xs">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Badge variant={lastResult.route === "PROXY" ? "default" : "live"}>
                  {lastResult.route}
                </Badge>
                <span className="truncate font-mono font-semibold text-foreground">
                  {lastResult.domain}
                </span>
                <span className="truncate font-mono text-muted-foreground">
                  → {lastResult.error || lastResult.answers.join(", ") || "空应答"}
                </span>
              </div>
              <span className="shrink-0 font-mono font-medium text-primary tabular-nums">
                {lastResult.latency_ms} ms
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent Queries */}
      {recent.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-xs text-muted-foreground">
            暂无 DNS 解析记录
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Wide Table (auto-switches to compact cards below 640px canvas) */}
          <Card className="hidden overflow-hidden @[640px]/main:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-surface-subtle text-muted-foreground">
                    <th className="px-4 py-2.5 font-semibold">时间</th>
                    <th className="px-3 py-2.5 font-semibold">域名</th>
                    <th className="px-3 py-2.5 font-semibold">路径</th>
                    <th className="px-3 py-2.5 font-semibold">应答</th>
                    <th className="px-4 py-2.5 text-right font-semibold">耗时</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.slice(0, 40).map((r, i) => (
                    <tr
                      key={`${r.time}-${r.domain}-${i}`}
                      className="border-b border-border/70 last:border-b-0 hover:bg-surface-hover"
                    >
                      <td className="px-4 py-2 font-mono text-muted-foreground tabular-nums">
                        {formatTimeShort(r.time)}
                      </td>
                      <td className="px-3 py-2 font-mono font-medium text-foreground">{r.domain}</td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            r.route === "PROXY"
                              ? "default"
                              : r.route === "HOSTS"
                                ? "live"
                                : "secondary"
                          }
                        >
                          {r.route}
                          {r.cached ? " · 缓存" : ""}
                        </Badge>
                      </td>
                      <td className="max-w-[260px] truncate px-3 py-2 font-mono text-muted-foreground">
                        {r.error ? r.error : r.answers.join(", ") || "-"}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-muted-foreground tabular-nums">
                        {r.latency_ms} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Compact List on narrow & mobile panes */}
          <div className="flex flex-col gap-2 @[640px]/main:hidden">
            {recent.slice(0, 25).map((r, i) => (
              <div
                key={`${r.time}-${r.domain}-${i}`}
                className="soft-card flex items-start justify-between gap-2 rounded-2xl border border-border bg-card px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-xs font-semibold text-foreground">
                    {r.domain}
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                    {r.error ? r.error : r.answers.join(", ") || "-"}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge variant={r.route === "PROXY" ? "default" : "secondary"}>
                    {r.route}
                  </Badge>
                  <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                    {r.latency_ms} ms
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
