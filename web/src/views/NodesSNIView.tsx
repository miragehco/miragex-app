import * as React from "react";
import {
  Check,
  Copy,
  Gauge,
  Globe,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  ServerCog,
  Trash2,
  Zap,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import {
  api,
  type MirageXNodeView,
  type ProxyGroupInfo,
  type SNIPoolEntry,
} from "@/lib/api";
import { SPRING_PILL_SNAPPY, cardEnterProps } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

interface NodesSNIViewProps {
  nodes: MirageXNodeView[];
  groups: ProxyGroupInfo[];
  onRefresh: () => void;
}

export function NodesSNIView({ nodes, groups, onRefresh }: NodesSNIViewProps) {
  const [selectedName, setSelectedName] = React.useState<string>(
    () => nodes.find((n) => n.active)?.name || nodes[0]?.name || ""
  );
  const [importOpen, setImportOpen] = React.useState(false);
  const [importText, setImportText] = React.useState("");
  const [importUrl, setImportUrl] = React.useState("");
  const [importing, setImporting] = React.useState(false);

  // Structured Create / Edit Node Dialog
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingOldName, setEditingOldName] = React.useState<string>("");
  const [formName, setFormName] = React.useState("");
  const [formServer, setFormServer] = React.useState("");
  const [formPort, setFormPort] = React.useState("443");
  const [formUID, setFormUID] = React.useState("1");
  const [formSecret, setFormSecret] = React.useState("");
  const [formPubKey, setFormPubKey] = React.useState("");
  const [formMode, setFormMode] = React.useState("direct");
  const [formSNIs, setFormSNIs] = React.useState("www.cloudflare.com, aws.amazon.com");
  const [savingNode, setSavingNode] = React.useState(false);

  const [newSNI, setNewSNI] = React.useState("");
  const [newDecoy, setNewDecoy] = React.useState("");
  const [newFP, setNewFP] = React.useState("chrome");
  const [newWeight, setNewWeight] = React.useState("10");
  const [busyNode, setBusyNode] = React.useState<string | null>(null);
  const [testingAll, setTestingAll] = React.useState(false);
  const [copiedNode, setCopiedNode] = React.useState<string | null>(null);
  const [exitProbeMap, setExitProbeMap] = React.useState<
    Record<string, { delay: number; exit_ip?: string; active_sni?: string; error?: string }>
  >({});

  React.useEffect(() => {
    if (!nodes.some((n) => n.name === selectedName)) {
      setSelectedName(nodes.find((n) => n.active)?.name || nodes[0]?.name || "");
    }
  }, [nodes, selectedName]);

  const selected = nodes.find((n) => n.name === selectedName) || null;
  const primaryGroup = groups.find((g) => g.name === "PROXY") || groups[0];

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importText.trim() && !importUrl.trim()) {
      toast.error("请粘贴 miragex:// 链接、YAML 或填写订阅地址");
      return;
    }
    setImporting(true);
    try {
      const res = await api.importNodes({
        payload: importText.trim() || undefined,
        url: importUrl.trim() || undefined,
      });
      toast.success(`已导入 ${res.imported.length} 个节点`);
      setImportText("");
      setImportUrl("");
      setImportOpen(false);
      if (res.imported[0]) setSelectedName(res.imported[0]);
      onRefresh();
    } catch (err) {
      toast.error(`导入失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setImporting(false);
    }
  };

  const handleSelectProxy = async (group: string, target: string) => {
    await toast.promise(api.selectGroupProxy(group, target), {
      loading: `切换 ${group} → ${target}...`,
      success: () => {
        onRefresh();
        return `${group} 已切换至 ${target}`;
      },
      error: (err) => `切换失败: ${err.message}`,
    });
  };

  const handleRotate = async (name: string) => {
    setBusyNode(name);
    try {
      await toast.promise(api.rotateNode(name), {
        loading: "轮换 SNI...",
        success: (res) => {
          onRefresh();
          return `当前 SNI: ${res.snapshot.active_sni || "新载体"}`;
        },
        error: (err) => `轮换失败: ${err.message}`,
      });
    } finally {
      setBusyNode(null);
    }
  };

  const openCreateDialog = () => {
    setEditingOldName("");
    setFormName("");
    setFormServer("");
    setFormPort("443");
    setFormUID("1");
    setFormSecret("");
    setFormPubKey("");
    setFormMode("direct");
    setFormSNIs("www.cloudflare.com, aws.amazon.com");
    setEditorOpen(true);
  };

  const openEditDialog = (node: MirageXNodeView) => {
    setEditingOldName(node.name);
    setFormName(node.name);
    setFormServer(node.server);
    setFormPort(String(node.port));
    setFormUID(String(node.user_id || 1));
    // Extract user secret from share_link if available (miragex://uid:secret@...)
    let secret = "";
    if (node.share_link) {
      const m = node.share_link.match(/^miragex:\/\/[^:]+:([^@]+)@/);
      if (m) secret = m[1];
    }
    setFormSecret(secret);
    setFormPubKey(node.server_public_key || "");
    setFormMode(node.mode || "direct");
    setFormSNIs(node.sni_pool.map((s) => s.sni).join(", "));
    setEditorOpen(true);
  };

  const handleSaveManualNode = async (e: React.FormEvent) => {
    e.preventDefault();
    const portNum = parseInt(formPort, 10);
    const uidNum = parseInt(formUID, 10);
    if (!formName.trim() || !formServer.trim()) {
      toast.error("请填写节点名称与服务器地址");
      return;
    }
    if (Number.isNaN(portNum) || portNum < 1 || portNum > 65535) {
      toast.error("端口必须在 1–65535 之间");
      return;
    }
    if (Number.isNaN(uidNum) || uidNum <= 0) {
      toast.error("用户 ID 必须为正整数");
      return;
    }
    if (!formSecret.trim() || !formPubKey.trim()) {
      toast.error("请填写 64 位十六进制用户密钥与服务端公钥");
      return;
    }
    const sniList = formSNIs
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setSavingNode(true);
    try {
      const res = await api.upsertManualNode({
        old_name: editingOldName || undefined,
        name: formName.trim(),
        server: formServer.trim(),
        port: portNum,
        user_id: uidNum,
        user_secret: formSecret.trim(),
        server_public_key: formPubKey.trim(),
        mode: formMode,
        sni_list: sniList,
      });
      toast.success(editingOldName ? `已更新节点 ${formName.trim()}` : `已新建节点 ${formName.trim()}`);
      setEditorOpen(false);
      if (res.saved[0]) setSelectedName(res.saved[0]);
      onRefresh();
    } catch (err) {
      toast.error(`保存节点失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingNode(false);
    }
  };

  const handleTestAll = async () => {
    if (nodes.length === 0) return;
    setTestingAll(true);
    try {
      await toast.promise(api.testAllNodes(), {
        loading: `并发测速 ${nodes.length} 个节点...`,
        success: (res) => {
          setExitProbeMap((prev) => {
            const next = { ...prev };
            for (const [k, v] of Object.entries(res.results)) {
              next[k] = {
                delay: v.delay,
                exit_ip: prev[k]?.exit_ip,
                active_sni: v.active_sni,
                error: v.error,
              };
            }
            return next;
          });
          onRefresh();
          const okCount = Object.values(res.results).filter((r) => !r.error && r.delay > 0).length;
          return `测速完成：${okCount} / ${nodes.length} 个节点可用`;
        },
        error: (err) => `批量测速失败: ${err.message}`,
      });
    } finally {
      setTestingAll(false);
    }
  };

  const handleTest = async (name: string) => {
    setBusyNode(name);
    try {
      await toast.promise(api.testNode(name), {
        loading: `测速并验证 ${name} 出口 IP...`,
        success: (res) => {
          setExitProbeMap((prev) => ({ ...prev, [name]: res }));
          onRefresh();
          return `${name}: ${res.delay} ms${res.exit_ip ? ` · 出口 ${res.exit_ip}` : ""}`;
        },
        error: (err) => `测速失败: ${err.message}`,
      });
    } finally {
      setBusyNode(null);
    }
  };

  const handleCopyShareLink = async (node: MirageXNodeView) => {
    if (!node.share_link) return;
    await navigator.clipboard.writeText(node.share_link);
    setCopiedNode(node.name);
    toast.success(`已复制 ${node.name} 的分享链接`);
    setTimeout(() => setCopiedNode(null), 1800);
  };

  const handleDeleteNode = async (name: string) => {
    await toast.promise(api.deleteNode(name), {
      loading: `删除 ${name}...`,
      success: () => {
        onRefresh();
        return `已删除 ${name}`;
      },
      error: (err) => `删除失败: ${err.message}`,
    });
  };

  const handleAddSNI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const host = newSNI.trim();
    if (!host) {
      toast.error("请输入伪装 SNI 域名");
      return;
    }
    const weight = Math.max(1, parseInt(newWeight, 10) || 10);
    const entry: SNIPoolEntry = {
      sni: host,
      decoy_addr: newDecoy.trim() || `${host}:443`,
      weight,
      utls_fingerprint: newFP,
      enabled: true,
    };
    await toast.promise(api.upsertSNI(selected.name, entry), {
      loading: "写入 SNI...",
      success: () => {
        setNewSNI("");
        setNewDecoy("");
        setNewWeight("10");
        onRefresh();
        return `已加入 ${host}`;
      },
      error: (err) => `写入失败: ${err.message}`,
    });
  };

  const handleToggleSNI = async (entry: SNIPoolEntry, enabled: boolean) => {
    if (!selected) return;
    await toast.promise(api.upsertSNI(selected.name, { ...entry, enabled }), {
      loading: "更新状态...",
      success: () => {
        onRefresh();
        return `${entry.sni} 已${enabled ? "启用" : "停用"}`;
      },
      error: (err) => `更新失败: ${err.message}`,
    });
  };

  const handleDeleteSNI = async (sni: string) => {
    if (!selected) return;
    await toast.promise(api.deleteSNI(selected.name, sni), {
      loading: `移除 ${sni}...`,
      success: () => {
        onRefresh();
        return `已移除 ${sni}`;
      },
      error: (err) => `移除失败: ${err.message}`,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Top Toolbar: Strategy Group Selector + Import */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {primaryGroup && primaryGroup.all && primaryGroup.all.length > 0 ? (
            <>
              <span className="mr-1 text-xs font-semibold text-muted-foreground">
                {primaryGroup.name}
              </span>
              {primaryGroup.all.map((member) => {
                const isNow = primaryGroup.now === member;
                return (
                  <button
                    key={member}
                    type="button"
                    onClick={() => void handleSelectProxy(primaryGroup.name, member)}
                    className={cn(
                      "pressable relative cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isNow
                        ? "border-transparent text-white"
                        : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    )}
                  >
                    {isNow && (
                      <motion.span
                        layoutId="proxy-group-pill"
                        transition={SPRING_PILL_SNAPPY}
                        className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-br from-[#8B62FF] to-[#6B42FA] shadow-[0_6px_14px_rgba(115,75,255,0.28)]"
                      />
                    )}
                    <span className="relative z-10">{member}</span>
                  </button>
                );
              })}
            </>
          ) : (
            <span className="text-xs text-muted-foreground">Mirage-X 节点列表</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {nodes.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={testingAll}
              onClick={() => void handleTestAll()}
            >
              <Gauge aria-hidden="true" />
              {testingAll ? "测速中..." : "全部测速"}
            </Button>
          )}
          {selected && (
            <Button
              variant="primary"
              size="sm"
              disabled={busyNode === selected.name}
              onClick={() => void handleTest(selected.name)}
            >
              <Zap aria-hidden="true" />
              {busyNode === selected.name ? "测速中..." : "测试出口"}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={openCreateDialog}>
            <ServerCog aria-hidden="true" />
            新建节点
          </Button>
          <Dialog open={importOpen} onOpenChange={setImportOpen}>
            <DialogTrigger asChild>
              <Button variant="default" size="sm">
                <Plus aria-hidden="true" />
                导入节点
              </Button>
            </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>导入 Mirage-X 节点</DialogTitle>
              <DialogDescription>
                支持 miragex:// 链接、Base64 订阅、YAML 或订阅地址。
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleImport} className="mt-4 flex flex-col gap-3">
              <Textarea
                id="mx-import-payload"
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="miragex://uid:secret@host:443?pub=...&sni=www.cloudflare.com:chrome#Tokyo"
                className="font-mono text-xs"
              />
              <Input
                id="mx-import-url"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="或填写订阅 URL（可选）"
              />
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setImportOpen(false)}
                >
                  取消
                </Button>
                <Button type="submit" variant="default" disabled={importing}>
                  {importing ? "导入中..." : "立即导入"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* Structured Create / Edit Node Dialog */}
        <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingOldName ? `编辑节点 · ${editingOldName}` : "手动新建 Mirage-X 节点"}</DialogTitle>
              <DialogDescription>
                填写服务端地址、X25519 公钥与用户密钥，保存后自动热重载并持久化。
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSaveManualNode} className="mt-3 flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="flex flex-col gap-1 sm:col-span-5">
                  <label htmlFor="node-name" className="text-[11px] font-medium text-muted-foreground">节点名称</label>
                  <Input id="node-name" value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="如 Tokyo-01" className="h-9 text-xs" />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-4">
                  <label htmlFor="node-server" className="text-[11px] font-medium text-muted-foreground">服务器 IP / 域名</label>
                  <Input id="node-server" value={formServer} onChange={(e) => setFormServer(e.target.value)} placeholder="1.2.3.4" className="h-9 font-mono text-xs" />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-3">
                  <label htmlFor="node-port" className="text-[11px] font-medium text-muted-foreground">端口</label>
                  <Input id="node-port" type="number" min={1} max={65535} value={formPort} onChange={(e) => setFormPort(e.target.value)} className="h-9 font-mono text-xs tabular-nums" />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="flex flex-col gap-1 sm:col-span-4">
                  <label htmlFor="node-uid" className="text-[11px] font-medium text-muted-foreground">用户 ID</label>
                  <Input id="node-uid" type="number" min={1} value={formUID} onChange={(e) => setFormUID(e.target.value)} className="h-9 font-mono text-xs tabular-nums" />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-4">
                  <label htmlFor="node-mode" className="text-[11px] font-medium text-muted-foreground">传输模式</label>
                  <select
                    id="node-mode"
                    value={formMode}
                    onChange={(e) => setFormMode(e.target.value)}
                    className="h-9 box-border w-full cursor-pointer rounded-xl border border-input bg-surface-subtle px-2.5 py-0 text-xs leading-9 text-foreground outline-none focus-visible:border-primary"
                  >
                    <option value="direct">direct (Mode A)</option>
                    <option value="cdn">cdn (Mode B)</option>
                    <option value="split">split (Mode C)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1 sm:col-span-4">
                  <label htmlFor="node-snis" className="text-[11px] font-medium text-muted-foreground">初始 SNI（逗号分隔）</label>
                  <Input id="node-snis" value={formSNIs} onChange={(e) => setFormSNIs(e.target.value)} placeholder="www.cloudflare.com" className="h-9 font-mono text-xs" />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="node-secret" className="text-[11px] font-medium text-muted-foreground">用户密钥 (32 位 Hex)</label>
                <Input id="node-secret" value={formSecret} onChange={(e) => setFormSecret(e.target.value)} placeholder="32 字符十六进制 user-secret" className="h-9 font-mono text-xs" />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="node-pub" className="text-[11px] font-medium text-muted-foreground">服务端 X25519 公钥</label>
                <Input id="node-pub" value={formPubKey} onChange={(e) => setFormPubKey(e.target.value)} placeholder="64 字符十六进制 server-public-key" className="h-9 font-mono text-xs" />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="ghost" onClick={() => setEditorOpen(false)}>
                  取消
                </Button>
                <Button type="submit" variant="default" disabled={savingNode}>
                  {savingNode ? "保存中..." : "保存并热重载"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
        </div>
      </div>

      {/* Node Cards Grid */}
      {nodes.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <Server className="size-7 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-semibold text-foreground">暂无节点</p>
            <p className="text-xs text-muted-foreground">
              点击上方「导入节点」添加 miragex:// 链接或订阅。
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-3.5">
          {nodes.map((node, nodeIdx) => {
            const isSelected = node.name === selected?.name;
            const probe = exitProbeMap[node.name];
            const latestDelay =
              probe && !probe.error && probe.delay > 0
                ? probe.delay
                : node.history.length > 0
                  ? node.history[node.history.length - 1].delay
                  : null;
            const probeErr = probe?.error;
            const exitIP = probe?.exit_ip;
            return (
              <motion.div
                key={node.name}
                {...cardEnterProps(nodeIdx)}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedName(node.name)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedName(node.name);
                  }
                }}
                className={cn(
                  "soft-card card-spring flex min-w-0 cursor-pointer flex-col justify-between gap-3 overflow-hidden rounded-[20px] border p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "border-primary/55 bg-card ring-2 ring-primary/15"
                    : "border-border bg-card hover:border-primary/35"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          node.active ? "live-pulse bg-emerald-500" : "bg-muted-foreground/35"
                        )}
                      />
                      <span className="truncate text-sm font-bold text-foreground">
                        {node.name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                      {node.server}:{node.port}
                      {exitIP ? ` · 出口 ${exitIP}` : ""}
                    </p>
                  </div>
                  <Badge
                    variant={
                      probeErr
                        ? "destructive"
                        : latestDelay === null
                          ? "secondary"
                          : latestDelay < 350
                            ? "live"
                            : "warning"
                    }
                  >
                    {probeErr ? "超时" : latestDelay !== null ? `${latestDelay} ms` : "未测速"}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 pt-2.5 text-[11px]">
                  <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">
                    {node.snapshot.active_sni || "待握手"}
                  </span>
                  <div
                    className="flex shrink-0 items-center gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!node.active && primaryGroup && (
                      <Button
                        size="sm"
                        variant="primary"
                        className="mr-1 h-6 rounded-full px-2 text-[10px]"
                        onClick={() => void handleSelectProxy(primaryGroup.name, node.name)}
                      >
                        启用
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label={`编辑 ${node.name}`}
                      onClick={() => openEditDialog(node)}
                    >
                      <Pencil className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label={`测速 ${node.name}`}
                      disabled={busyNode === node.name}
                      onClick={() => void handleTest(node.name)}
                    >
                      <Zap className="size-3.5 text-[#FF5B8C]" aria-hidden="true" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label={`轮换 ${node.name} SNI`}
                      disabled={busyNode === node.name}
                      onClick={() => void handleRotate(node.name)}
                    >
                      <RefreshCw
                        className={cn("size-3.5 text-[#FFA434]", busyNode === node.name && "animate-spin")}
                        aria-hidden="true"
                      />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label={`复制 ${node.name} 分享链接`}
                      onClick={() => void handleCopyShareLink(node)}
                    >
                      {copiedNode === node.name ? (
                        <Check className="size-3.5 text-emerald-500" aria-hidden="true" />
                      ) : (
                        <Link2 className="size-3.5 text-primary" aria-hidden="true" />
                      )}
                    </Button>
                    {nodes.length > 1 && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label={`删除 ${node.name}`}
                        onClick={() => void handleDeleteNode(node.name)}
                      >
                        <Trash2 className="size-3.5 text-rose-500" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Selected Node's Dynamic SNI Rotation Pool */}
      {selected && (
        <Card>
          <CardHeader className="flex-wrap items-center">
            <CardTitle className="flex items-center gap-2">
              <Globe className="size-4 text-primary" aria-hidden="true" />
              SNI 轮换池 · {selected.name}
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleCopyShareLink(selected)}
              >
                <Copy aria-hidden="true" />
                miragex://
              </Button>
              <Button
                size="sm"
                variant="default"
                disabled={busyNode === selected.name}
                onClick={() => void handleRotate(selected.name)}
              >
                <RefreshCw
                  className={cn(busyNode === selected.name && "animate-spin")}
                  aria-hidden="true"
                />
                切换 SNI
              </Button>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-3.5">
            {/* Wide Clean Table (auto-switches to cards below 640px canvas) */}
            <div className="hidden overflow-x-auto rounded-2xl border border-border @[640px]/main:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border bg-surface-subtle text-muted-foreground">
                    <th className="px-4 py-2.5 font-semibold">伪装域名</th>
                    <th className="px-3 py-2.5 font-semibold">指纹</th>
                    <th className="px-3 py-2.5 font-semibold">权重</th>
                    <th className="px-3 py-2.5 font-semibold">启用</th>
                    <th className="px-4 py-2.5 text-right font-semibold">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.sni_pool.map((item) => {
                    const isCurrent = selected.snapshot.active_sni === item.sni;
                    return (
                      <tr
                        key={item.sni}
                        className={cn(
                          "border-b border-border/70 last:border-b-0 transition-colors",
                          isCurrent ? "bg-surface-active" : "hover:bg-surface-hover"
                        )}
                      >
                        <td className="px-4 py-2.5 font-mono font-medium text-foreground">
                          <div className="flex items-center gap-2">
                            <span>{item.sni}</span>
                            {isCurrent && <Badge variant="default">当前</Badge>}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant="outline">{item.utls_fingerprint}</Badge>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-muted-foreground tabular-nums">
                          {item.weight}
                        </td>
                        <td className="px-3 py-2.5">
                          <Switch
                            checked={item.enabled}
                            aria-label={`切换 ${item.sni}`}
                            onCheckedChange={(v) => void handleToggleSNI(item, v)}
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`删除 ${item.sni}`}
                            onClick={() => void handleDeleteSNI(item.sni)}
                          >
                            <Trash2 className="text-rose-500" aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Compact Stacked Cards on narrow canvas */}
            <div className="flex flex-col gap-2 @[640px]/main:hidden">
              {selected.sni_pool.map((item) => {
                const isCurrent = selected.snapshot.active_sni === item.sni;
                return (
                  <div
                    key={item.sni}
                    className={cn(
                      "flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5",
                      isCurrent
                        ? "border-primary/35 bg-surface-active"
                        : "border-border bg-surface-subtle"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-mono text-xs font-semibold text-foreground">
                          {item.sni}
                        </span>
                        {isCurrent && <Badge variant="default">当前</Badge>}
                      </div>
                      <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                        <span>{item.utls_fingerprint}</span>
                        <span>·</span>
                        <span>权重 {item.weight}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Switch
                        checked={item.enabled}
                        aria-label={`切换 ${item.sni}`}
                        onCheckedChange={(v) => void handleToggleSNI(item, v)}
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label={`删除 ${item.sni}`}
                        onClick={() => void handleDeleteSNI(item.sni)}
                      >
                        <Trash2 className="size-3.5 text-rose-500" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Compact Add SNI Form (container-query adaptive) */}
            <form
              onSubmit={handleAddSNI}
              className="grid grid-cols-2 items-center gap-2 rounded-2xl border border-border bg-surface-subtle p-2.5 @[760px]/main:grid-cols-12"
            >
              <div className="col-span-2 @[760px]/main:col-span-4">
                <label htmlFor="sni-host" className="sr-only">
                  新增 SNI 域名
                </label>
                <Input
                  id="sni-host"
                  value={newSNI}
                  onChange={(e) => setNewSNI(e.target.value)}
                  placeholder="域名，如 cdn-apple.com"
                  className="h-8 bg-card font-mono text-xs"
                />
              </div>
              <div className="col-span-2 @[760px]/main:col-span-3">
                <label htmlFor="sni-decoy" className="sr-only">
                  回落地址
                </label>
                <Input
                  id="sni-decoy"
                  value={newDecoy}
                  onChange={(e) => setNewDecoy(e.target.value)}
                  placeholder="回落地址（默认 :443）"
                  className="h-8 bg-card font-mono text-xs"
                />
              </div>
              <div className="col-span-1 @[760px]/main:col-span-2">
                <label htmlFor="sni-fp" className="sr-only">
                  uTLS 指纹
                </label>
                <select
                  id="sni-fp"
                  value={newFP}
                  onChange={(e) => setNewFP(e.target.value)}
                  className="h-8 box-border w-full cursor-pointer rounded-xl border border-input bg-card px-2.5 py-0 text-xs leading-8 text-foreground outline-none focus-visible:border-primary"
                >
                  <option value="chrome">chrome</option>
                  <option value="firefox">firefox</option>
                  <option value="safari">safari</option>
                  <option value="randomized">randomized</option>
                </select>
              </div>
              <div className="col-span-1 @[760px]/main:col-span-1">
                <label htmlFor="sni-weight" className="sr-only">
                  权重
                </label>
                <Input
                  id="sni-weight"
                  type="number"
                  min={1}
                  max={100}
                  value={newWeight}
                  onChange={(e) => setNewWeight(e.target.value)}
                  className="h-8 bg-card px-2 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="col-span-2 @[760px]/main:col-span-2">
                <Button type="submit" variant="primary" size="sm" className="w-full">
                  <Plus aria-hidden="true" />
                  加入池
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
