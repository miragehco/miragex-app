import * as React from "react";
import { FlaskConical, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { api, type RuleInfo, type RuleTestResult } from "@/lib/api";
import { SPRING_POP } from "@/lib/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface RulesViewProps {
  rules: RuleInfo[];
  rawRules: string[];
  onRefresh: () => void;
}

const RULE_PRESETS: { id: string; label: string; lines: string[] }[] = [
  {
    id: "ai-proxy",
    label: "常用 AI 走代理",
    lines: [
      "DOMAIN-SUFFIX,openai.com,PROXY",
      "DOMAIN-SUFFIX,chatgpt.com,PROXY",
      "DOMAIN-SUFFIX,claude.ai,PROXY",
      "DOMAIN-SUFFIX,anthropic.com,PROXY",
      "DOMAIN-SUFFIX,gemini.google.com,PROXY",
    ],
  },
  {
    id: "cn-direct",
    label: "常见国内直连",
    lines: [
      "DOMAIN-SUFFIX,cn,DIRECT",
      "DOMAIN-SUFFIX,baidu.com,DIRECT",
      "DOMAIN-SUFFIX,qq.com,DIRECT",
      "DOMAIN-SUFFIX,bilibili.com,DIRECT",
      "DOMAIN-SUFFIX,taobao.com,DIRECT",
    ],
  },
];

export function RulesView({ rules, rawRules, onRefresh }: RulesViewProps) {
  const [search, setSearch] = React.useState("");
  const [ruleType, setRuleType] = React.useState("DOMAIN-SUFFIX");
  const [payload, setPayload] = React.useState("");
  const [adapter, setAdapter] = React.useState("PROXY");
  const [saving, setSaving] = React.useState(false);

  const [testHost, setTestHost] = React.useState("openai.com");
  const [testingRule, setTestingRule] = React.useState(false);
  const [testResult, setTestResult] = React.useState<RuleTestResult | null>(null);

  const q = search.trim().toLowerCase();
  const filtered = React.useMemo(() => {
    return rules
      .map((r, idx) => ({ r, idx }))
      .filter(({ r }) => {
        if (!q) return true;
        return (
          r.type.toLowerCase().includes(q) ||
          r.payload.toLowerCase().includes(q) ||
          r.proxy.toLowerCase().includes(q)
        );
      });
  }, [rules, q]);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ruleType !== "MATCH" && !payload.trim()) {
      toast.error("请输入匹配项（如域名后缀、IP CIDR 或端口）");
      return;
    }
    const line =
      ruleType === "MATCH"
        ? `MATCH,${adapter}`
        : `${ruleType},${payload.trim()},${adapter}${ruleType === "IP-CIDR" || ruleType === "GEOIP" ? ",no-resolve" : ""}`;

    const next = [...rawRules];
    const matchIdx = next.findIndex((l) => l.trim().toUpperCase().startsWith("MATCH,"));
    if (matchIdx >= 0 && ruleType !== "MATCH") {
      next.splice(matchIdx, 0, line);
    } else {
      next.push(line);
    }

    setSaving(true);
    try {
      await api.updateRules(next);
      setPayload("");
      toast.success(`已添加规则：${line}`);
      onRefresh();
    } catch (err) {
      toast.error(`添加失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleTestRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const h = testHost.trim();
    if (!h) {
      toast.error("请输入需要测试分流命中的域名或 IP");
      return;
    }
    setTestingRule(true);
    try {
      const res = await api.testRule(h, 443, "tcp");
      setTestResult(res);
    } catch (err) {
      toast.error(`规则测试失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTestingRule(false);
    }
  };

  const handleApplyPreset = async (preset: (typeof RULE_PRESETS)[number]) => {
    const existing = new Set(rawRules.map((l) => l.trim().toLowerCase()));
    const toAdd = preset.lines.filter((l) => !existing.has(l.trim().toLowerCase()));
    if (toAdd.length === 0) {
      toast.info(`「${preset.label}」规则已全部存在`);
      return;
    }
    const next = [...rawRules];
    const matchIdx = next.findIndex((l) => l.trim().toUpperCase().startsWith("MATCH,"));
    if (matchIdx >= 0) {
      next.splice(matchIdx, 0, ...toAdd);
    } else {
      next.push(...toAdd);
    }
    setSaving(true);
    try {
      await api.updateRules(next);
      toast.success(`已补充 ${toAdd.length} 条「${preset.label}」规则`);
      onRefresh();
    } catch (err) {
      toast.error(`写入预设失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRule = async (index: number) => {
    const next = rawRules.filter((_, i) => i !== index);
    await toast.promise(api.updateRules(next), {
      loading: "更新规则...",
      success: () => {
        onRefresh();
        return "规则已移除";
      },
      error: (err) => `移除失败: ${err.message}`,
    });
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Compact Inline Add Rule Card */}
      <Card>
        <CardContent className="pt-4 pb-4">
          <form
            onSubmit={handleAddRule}
            className="grid grid-cols-2 items-center gap-2 @[720px]/main:grid-cols-12"
          >
            <div className="col-span-1 @[720px]/main:col-span-3">
              <label htmlFor="rule-type" className="sr-only">
                规则类型
              </label>
              <select
                id="rule-type"
                value={ruleType}
                onChange={(e) => setRuleType(e.target.value)}
                className="h-9 box-border w-full cursor-pointer rounded-xl border border-input bg-surface-subtle px-2.5 py-0 text-xs leading-9 text-foreground outline-none focus-visible:border-primary"
              >
                <option value="DOMAIN-SUFFIX">DOMAIN-SUFFIX</option>
                <option value="DOMAIN">DOMAIN</option>
                <option value="DOMAIN-KEYWORD">DOMAIN-KEYWORD</option>
                <option value="IP-CIDR">IP-CIDR</option>
                <option value="DST-PORT">DST-PORT</option>
                <option value="GEOIP">GEOIP</option>
              </select>
            </div>
            <div className="col-span-1 @[720px]/main:order-3 @[720px]/main:col-span-2">
              <label htmlFor="rule-adapter" className="sr-only">
                出口策略
              </label>
              <select
                id="rule-adapter"
                value={adapter}
                onChange={(e) => setAdapter(e.target.value)}
                className="h-9 box-border w-full cursor-pointer rounded-xl border border-input bg-surface-subtle px-2.5 py-0 text-xs leading-9 text-foreground outline-none focus-visible:border-primary"
              >
                <option value="PROXY">PROXY</option>
                <option value="DIRECT">DIRECT</option>
                <option value="REJECT">REJECT</option>
              </select>
            </div>
            <div className="col-span-2 @[720px]/main:order-2 @[720px]/main:col-span-5">
              <label htmlFor="rule-payload" className="sr-only">
                匹配内容
              </label>
              <Input
                id="rule-payload"
                value={payload}
                onChange={(e) => setPayload(e.target.value)}
                placeholder="匹配内容，如 openai.com / 443"
                className="h-9 font-mono text-xs"
              />
            </div>
            <div className="col-span-2 @[720px]/main:order-4 @[720px]/main:col-span-2">
              <Button type="submit" variant="default" className="w-full" disabled={saving}>
                <Plus aria-hidden="true" />
                添加规则
              </Button>
            </div>
          </form>

          {/* Rule Match Tester + One-Click Presets */}
          <div className="mt-3 flex flex-col gap-2.5 border-t border-border pt-3 @[720px]/main:flex-row @[720px]/main:items-center @[720px]/main:justify-between">
            <form onSubmit={handleTestRule} className="flex min-w-0 flex-1 items-center gap-2 @[720px]/main:max-w-md">
              <div className="relative min-w-0 flex-1">
                <FlaskConical
                  className="pointer-events-none absolute top-2.5 left-3 size-3.5 text-primary"
                  aria-hidden="true"
                />
                <Input
                  value={testHost}
                  onChange={(e) => setTestHost(e.target.value)}
                  placeholder="输入域名或 IP 验证命中规则，如 openai.com"
                  className="h-8 pl-8 font-mono text-xs"
                />
              </div>
              <Button type="submit" variant="primary" size="sm" className="h-8 shrink-0" disabled={testingRule}>
                {testingRule ? "匹配中..." : "测试命中"}
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              {RULE_PRESETS.map((p) => (
                <Button
                  key={p.id}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 rounded-full px-2.5 text-[11px]"
                  disabled={saving}
                  onClick={() => void handleApplyPreset(p)}
                >
                  <Sparkles className="size-3 text-primary" aria-hidden="true" />
                  {p.label}
                </Button>
              ))}
            </div>
          </div>

          <AnimatePresence>
            {testResult && (
              <motion.div
                key={`${testResult.host}-${testResult.matched_index}`}
                initial={{ opacity: 0, y: -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={SPRING_POP}
                className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/30 bg-surface-active px-3.5 py-2 text-xs"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-foreground">{testResult.host}</span>
                  <span className="text-muted-foreground">命中</span>
                  <Badge variant="outline">
                    {testResult.matched_index > 0 ? `#${testResult.matched_index} ` : ""}
                    {testResult.rule_type}
                    {testResult.rule_payload ? `(${testResult.rule_payload})` : ""}
                  </Badge>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">出口链:</span>
                  <Badge
                    variant={
                      testResult.adapter === "DIRECT"
                        ? "secondary"
                        : testResult.adapter === "REJECT"
                          ? "destructive"
                          : "default"
                    }
                  >
                    {testResult.chain?.length ? testResult.chain.join(" → ") : testResult.adapter}
                  </Badge>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>

      {/* Filter Bar */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索规则..."
            className="rounded-full bg-card pl-9 text-xs shadow-2xs"
          />
        </div>
        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
          {filtered.length} / {rules.length} 条
        </span>
      </div>

      {/* Wide Table (auto-switches to compact cards below 640px canvas) */}
      <Card className="hidden overflow-hidden @[640px]/main:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-muted-foreground">
                <th className="w-12 px-4 py-2.5 font-semibold">#</th>
                <th className="px-3 py-2.5 font-semibold">类型</th>
                <th className="px-3 py-2.5 font-semibold">匹配内容</th>
                <th className="px-3 py-2.5 font-semibold">策略</th>
                <th className="px-4 py-2.5 text-right font-semibold">操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ r, idx }) => (
                <tr
                  key={`${idx}-${r.type}-${r.payload}`}
                  className="border-b border-border/70 last:border-b-0 hover:bg-surface-hover"
                >
                  <td className="px-4 py-2 font-mono text-muted-foreground tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant="outline">{r.type}</Badge>
                  </td>
                  <td className="px-3 py-2 font-mono font-medium text-foreground">
                    {r.payload || "*"}
                  </td>
                  <td className="px-3 py-2">
                    <Badge
                      variant={
                        r.proxy === "DIRECT"
                          ? "secondary"
                          : r.proxy === "REJECT"
                            ? "destructive"
                            : "default"
                      }
                    >
                      {r.proxy}
                    </Badge>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`删除第 ${idx + 1} 条规则`}
                      disabled={r.type === "Match"}
                      onClick={() => void handleDeleteRule(idx)}
                    >
                      <Trash2 className="text-rose-500" aria-hidden="true" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Compact List on narrow & mobile panes */}
      <div className="flex flex-col gap-2 @[640px]/main:hidden">
        {filtered.map(({ r, idx }) => (
          <div
            key={`${idx}-${r.type}-${r.payload}`}
            className="soft-card flex items-center justify-between gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate font-mono text-xs font-semibold text-foreground">
                {r.payload || "*"}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="font-mono text-[10px] text-muted-foreground">
                  {r.type}
                </span>
                <Badge
                  variant={
                    r.proxy === "DIRECT"
                      ? "secondary"
                      : r.proxy === "REJECT"
                        ? "destructive"
                        : "default"
                  }
                >
                  {r.proxy}
                </Badge>
              </div>
            </div>
            <Button
              size="icon"
              variant="ghost"
              className="size-7 shrink-0"
              aria-label={`删除第 ${idx + 1} 条规则`}
              disabled={r.type === "Match"}
              onClick={() => void handleDeleteRule(idx)}
            >
              <Trash2 className="size-3.5 text-rose-500" aria-hidden="true" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
