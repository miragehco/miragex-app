import * as React from "react";
import { Copy, Download, Pause, Play, RotateCcw, Save, Search, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { api, type LogEntry } from "@/lib/api";
import { SPRING_PILL_SNAPPY } from "@/lib/motion";
import { cn, formatTimeShort } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface LogsConfigViewProps {
  logs: LogEntry[];
  paused: boolean;
  onTogglePause: () => void;
  onClearLogs: () => void;
  onRefresh: () => void;
}

export function LogsConfigView({
  logs,
  paused,
  onTogglePause,
  onClearLogs,
  onRefresh,
}: LogsConfigViewProps) {
  const [level, setLevel] = React.useState<"all" | "info" | "warning" | "error">("all");
  const [query, setQuery] = React.useState("");

  const [yamlPath, setYamlPath] = React.useState("");
  const [yamlDraft, setYamlDraft] = React.useState("");
  const [yamlLoaded, setYamlLoaded] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const loadConfig = React.useCallback(async () => {
    try {
      const res = await api.getRawConfig();
      setYamlPath(res.path);
      setYamlDraft(res.content);
      setYamlLoaded(true);
    } catch (err) {
      toast.error(`读取配置失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, []);

  React.useEffect(() => {
    if (!yamlLoaded) void loadConfig();
  }, [yamlLoaded, loadConfig]);

  const handleSaveYAML = async () => {
    setSaving(true);
    try {
      await api.saveRawConfig(yamlDraft);
      toast.success("YAML 已校验并热重载");
      onRefresh();
    } catch (err) {
      toast.error(`保存被拒绝: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyYAML = async () => {
    if (!yamlDraft) return;
    await navigator.clipboard.writeText(yamlDraft);
    toast.success("已复制 YAML 配置内容");
  };

  const handleDownloadYAML = () => {
    if (!yamlDraft) return;
    const blob = new Blob([yamlDraft], { type: "application/x-yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "miragex-config.yaml";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("已导出 miragex-config.yaml");
  };

  const q = query.trim().toLowerCase();
  const filteredLogs = React.useMemo(() => {
    return [...logs]
      .reverse()
      .filter((l) => {
        if (level !== "all" && l.type.toLowerCase() !== level) return false;
        if (q && !l.payload.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [logs, level, q]);

  return (
    <Tabs defaultValue="logs" className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList>
          <TabsTrigger value="logs">运行日志</TabsTrigger>
          <TabsTrigger value="yaml">YAML 配置</TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="logs" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-full border border-border bg-card p-1 shadow-2xs">
            {(["all", "info", "warning", "error"] as const).map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setLevel(lv)}
                className={cn(
                  "pressable relative cursor-pointer rounded-full px-3 py-1 text-[11px] font-medium uppercase",
                  level === lv
                    ? "text-white"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {level === lv && (
                  <motion.span
                    layoutId="logs-level-pill"
                    transition={SPRING_PILL_SNAPPY}
                    className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-br from-[#8B62FF] to-[#6B42FA] shadow-xs"
                  />
                )}
                <span className="relative z-10">{lv}</span>
              </button>
            ))}
          </div>

          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
            <div className="relative min-w-[150px] flex-1 sm:max-w-[210px]">
              <Search
                className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索日志..."
                className="rounded-full bg-card pl-9 text-xs shadow-2xs"
              />
            </div>
            <Button size="sm" variant="outline" onClick={onTogglePause}>
              {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
              {paused ? "继续" : "暂停"}
            </Button>
            <Button size="sm" variant="outline" onClick={onClearLogs} disabled={logs.length === 0}>
              <Trash2 aria-hidden="true" />
              清空
            </Button>
          </div>
        </div>

        <Card>
          <CardContent className="p-3">
            <div className="max-h-[460px] overflow-y-auto rounded-2xl border border-border/70 bg-surface-subtle p-2.5 font-mono text-xs">
              {filteredLogs.length === 0 ? (
                <div className="py-10 text-center text-muted-foreground">暂无日志</div>
              ) : (
                filteredLogs.map((l, idx) => (
                  <div
                    key={`${l.time ?? idx}-${idx}`}
                    className="flex items-start gap-2.5 border-b border-border/60 px-2 py-1.5 last:border-b-0"
                  >
                    <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                      {formatTimeShort(l.time)}
                    </span>
                    <Badge
                      variant={
                        l.type === "error"
                          ? "destructive"
                          : l.type === "warning"
                            ? "warning"
                            : "default"
                      }
                      className="shrink-0 uppercase"
                    >
                      {l.type}
                    </Badge>
                    <span className="min-w-0 break-all text-foreground">
                      {l.payload}
                    </span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="yaml" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="truncate font-mono text-xs text-muted-foreground">
            {yamlPath || "内存配置"}
          </span>
          <div className="flex flex-wrap shrink-0 items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void handleCopyYAML()}>
              <Copy aria-hidden="true" />
              复制
            </Button>
            <Button size="sm" variant="outline" onClick={handleDownloadYAML}>
              <Download aria-hidden="true" />
              导出
            </Button>
            <Button size="sm" variant="outline" onClick={() => void loadConfig()}>
              <RotateCcw aria-hidden="true" />
              重读
            </Button>
            <Button
              size="sm"
              variant="default"
              disabled={saving}
              onClick={() => void handleSaveYAML()}
            >
              <Save aria-hidden="true" />
              {saving ? "保存中..." : "校验并保存"}
            </Button>
          </div>
        </div>

        <Card>
          <CardContent className="p-3">
            <Textarea
              value={yamlDraft}
              onChange={(e) => setYamlDraft(e.target.value)}
              spellCheck={false}
              className="min-h-[420px] rounded-2xl border border-border/70 bg-surface-subtle font-mono text-xs leading-relaxed text-foreground"
            />
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
