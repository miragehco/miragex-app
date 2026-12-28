import * as React from "react";
import { ChevronDown, ChevronUp, Search, Trash2, XCircle } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { api, type ConnectionsSnapshot } from "@/lib/api";
import { SPRING_PILL_SNAPPY, SPRING_POP } from "@/lib/motion";
import { cn, formatBytes, formatDuration } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface ConnectionsViewProps {
  snapshot: ConnectionsSnapshot | null;
  onRefresh: () => void;
}

export function ConnectionsView({ snapshot, onRefresh }: ConnectionsViewProps) {
  const [query, setQuery] = React.useState("");
  const [routeFilter, setRouteFilter] = React.useState<"all" | "proxy" | "direct">("all");
  const [sortBy, setSortBy] = React.useState<"recent" | "traffic" | "host">("recent");
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const all = snapshot?.connections ?? [];
  const q = query.trim().toLowerCase();

  const filtered = React.useMemo(() => {
    const list = all.filter((c) => {
      const isDirect = c.chains.some((ch) => ch.toUpperCase() === "DIRECT");
      if (routeFilter === "direct" && !isDirect) return false;
      if (routeFilter === "proxy" && isDirect) return false;
      if (!q) return true;
      const target = `${c.metadata.host || c.metadata.destinationIP}:${c.metadata.destinationPort}`.toLowerCase();
      return (
        target.includes(q) ||
        c.chains.join(" ").toLowerCase().includes(q) ||
        c.rule.toLowerCase().includes(q) ||
        c.rulePayload.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === "traffic") {
        return b.download + b.upload - (a.download + a.upload);
      }
      if (sortBy === "host") {
        const ha = a.metadata.host || a.metadata.destinationIP || "";
        const hb = b.metadata.host || b.metadata.destinationIP || "";
        return ha.localeCompare(hb);
      }
      return new Date(b.start).getTime() - new Date(a.start).getTime();
    });
  }, [all, q, routeFilter, sortBy]);

  const handleClose = async (id: string) => {
    await api.closeConnection(id);
    toast.success("已断开连接");
    onRefresh();
  };

  const handleCloseAll = async () => {
    await api.closeAllConnections();
    toast.success("已断开全部连接");
    onRefresh();
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Compact Toolbar with Route Filter + Sort */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="过滤域名、规则、链路..."
              className="rounded-full bg-card pl-9 text-xs shadow-2xs"
            />
          </div>

          <div className="inline-flex items-center rounded-full border border-border bg-card p-0.5 text-[11px] shadow-2xs">
            {(
              [
                { id: "all", label: "全部" },
                { id: "proxy", label: "代理" },
                { id: "direct", label: "直连" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setRouteFilter(f.id)}
                className={cn(
                  "pressable relative cursor-pointer rounded-full px-2.5 py-1 font-medium",
                  routeFilter === f.id
                    ? "text-white"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {routeFilter === f.id && (
                  <motion.span
                    layoutId="conn-route-pill"
                    transition={SPRING_PILL_SNAPPY}
                    className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-br from-[#8B62FF] to-[#6B42FA] shadow-xs"
                  />
                )}
                <span className="relative z-10">{f.label}</span>
              </button>
            ))}
          </div>

          <select
            aria-label="连接排序方式"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "recent" | "traffic" | "host")}
            className="h-8 box-border cursor-pointer rounded-full border border-border bg-card px-3 py-0 text-xs leading-8 text-foreground shadow-2xs outline-none focus-visible:border-primary"
          >
            <option value="recent">按最新</option>
            <option value="traffic">按流量</option>
            <option value="host">按主机</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="hidden font-mono text-xs text-muted-foreground tabular-nums @[680px]/main:inline">
            {filtered.length} 条 · ↓ {formatBytes(snapshot?.downloadTotal ?? 0)} · ↑{" "}
            {formatBytes(snapshot?.uploadTotal ?? 0)}
          </span>
          <Button
            variant="destructive"
            size="sm"
            disabled={all.length === 0}
            onClick={() => void handleCloseAll()}
          >
            <XCircle aria-hidden="true" />
            全部断开
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-muted-foreground">
            {all.length === 0 ? "当前暂无活跃连接" : "无匹配连接"}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Wide Table (auto-switches to stacked cards below 780px canvas) */}
          <Card className="hidden overflow-hidden @[780px]/main:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-surface-subtle text-muted-foreground">
                    <th className="px-4 py-2.5 font-semibold">目标主机</th>
                    <th className="px-3 py-2.5 font-semibold">类型</th>
                    <th className="px-3 py-2.5 font-semibold">规则</th>
                    <th className="px-3 py-2.5 font-semibold">链路</th>
                    <th className="px-3 py-2.5 font-semibold">流量</th>
                    <th className="px-3 py-2.5 font-semibold">时长</th>
                    <th className="px-4 py-2.5 text-right font-semibold">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c) => {
                    const host = c.metadata.host || c.metadata.destinationIP || "-";
                    const age = Math.max(
                      0,
                      Math.floor((Date.now() - new Date(c.start).getTime()) / 1000)
                    );
                    const isExpanded = expandedId === c.id;
                    return (
                      <React.Fragment key={c.id}>
                        <tr
                          onClick={() => setExpandedId(isExpanded ? null : c.id)}
                          className="cursor-pointer border-b border-border/70 last:border-b-0 hover:bg-surface-hover"
                        >
                          <td className="max-w-[260px] truncate px-4 py-2.5 font-mono font-medium text-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              {isExpanded ? (
                                <ChevronUp className="size-3 shrink-0 text-primary" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                              )}
                              <span className="truncate">
                                {host}:{c.metadata.destinationPort}
                              </span>
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge variant="outline">
                              {c.metadata.network.toUpperCase()}
                            </Badge>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-muted-foreground">
                            {c.rule}
                            {c.rulePayload ? `(${c.rulePayload})` : ""}
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge variant="default">{c.chains.join(" → ")}</Badge>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-muted-foreground tabular-nums">
                            ↓ {formatBytes(c.download)} / ↑ {formatBytes(c.upload)}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-muted-foreground tabular-nums">
                            {formatDuration(age)}
                          </td>
                          <td
                            className="px-4 py-2.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={`断开 ${host}`}
                              onClick={() => void handleClose(c.id)}
                            >
                              <Trash2 className="text-rose-500" aria-hidden="true" />
                            </Button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="border-b border-border/70 bg-surface-subtle">
                            <td colSpan={7} className="px-6 py-3 font-mono text-[11px] text-muted-foreground">
                              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 lg:grid-cols-4">
                                <div>
                                  <span className="text-foreground/70">来源：</span>
                                  {c.metadata.sourceIP || "127.0.0.1"}:{c.metadata.sourcePort || "-"}
                                </div>
                                <div>
                                  <span className="text-foreground/70">入站协议：</span>
                                  {c.metadata.type || c.metadata.network}
                                </div>
                                <div>
                                  <span className="text-foreground/70">目标 IP：</span>
                                  {c.metadata.destinationIP || "远端解析"}
                                </div>
                                <div>
                                  <span className="text-foreground/70">连接 ID：</span>
                                  {c.id.slice(0, 12)}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Stacked Cards on narrow & mobile panes (supports click-to-expand details) */}
          <div className="flex flex-col gap-2 @[780px]/main:hidden">
            {filtered.map((c) => {
              const host = c.metadata.host || c.metadata.destinationIP || "-";
              const isExpanded = expandedId === c.id;
              return (
                <div
                  key={c.id}
                  onClick={() => setExpandedId(isExpanded ? null : c.id)}
                  className="soft-card cursor-pointer rounded-2xl border border-border bg-card p-3.5 transition-colors hover:border-primary/35"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground">
                        {isExpanded ? (
                          <ChevronUp className="size-3 shrink-0 text-primary" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {host}:{c.metadata.destinationPort}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge variant="default">{c.chains.join(" → ")}</Badge>
                        <Badge variant="outline">{c.metadata.network.toUpperCase()}</Badge>
                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          ↓ {formatBytes(c.download)} · ↑ {formatBytes(c.upload)}
                        </span>
                      </div>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 shrink-0"
                      aria-label={`断开 ${host}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleClose(c.id);
                      }}
                    >
                      <Trash2 className="size-3.5 text-rose-500" aria-hidden="true" />
                    </Button>
                  </div>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={SPRING_POP}
                      className="mt-2.5 grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-x-4 gap-y-1 border-t border-border/70 pt-2.5 font-mono text-[11px] text-muted-foreground"
                    >
                      <div>
                        <span className="text-foreground/70">规则：</span>
                        {c.rule}
                        {c.rulePayload ? `(${c.rulePayload})` : ""}
                      </div>
                      <div>
                        <span className="text-foreground/70">来源：</span>
                        {c.metadata.sourceIP || "127.0.0.1"}:{c.metadata.sourcePort || "-"}
                      </div>
                      <div>
                        <span className="text-foreground/70">目标 IP：</span>
                        {c.metadata.destinationIP || "远端解析"}
                      </div>
                      <div>
                        <span className="text-foreground/70">ID：</span>
                        {c.id.slice(0, 12)}
                      </div>
                    </motion.div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
