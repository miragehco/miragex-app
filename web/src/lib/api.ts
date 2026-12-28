export interface SNIPoolEntry {
  sni: string;
  decoy_addr: string;
  weight: number;
  alpn?: string[];
  utls_fingerprint: string;
  enabled: boolean;
}

export interface ManagerSnapshot {
  mode: string;
  active_sni: string;
  using_cdn: boolean;
  rotations: number;
  failovers: number;
  active_carriers: number;
  active_streams: number;
  write_epoch: number;
  read_epoch: number;
  carrier_label: string;
  carrier_bytes: number;
  byte_limit: number;
  carrier_age_sec: number;
  dur_limit_sec: number;
  rotation_enabled: boolean;
  shaping_enabled: boolean;
  encapsulation: string;
  connected: boolean;
}

export interface DelayEntry {
  time: string;
  delay: number;
}

export interface ShapingConfig {
  enabled: boolean;
  "handshake-frames": number;
  "min-jitter-ms": number;
  "max-jitter-ms": number;
  "min-dummy-frames": number;
  "max-dummy-frames": number;
  "steady-pad-max-pct": number;
  "bypass-ports"?: number[];
}

export interface RotationConfig {
  enabled: boolean;
  "min-bytes": number;
  "max-bytes": number;
  "min-duration-sec": number;
  "max-duration-sec": number;
}

export interface MirageXNodeView {
  name: string;
  server: string;
  port: number;
  mode: string;
  user_id: number;
  server_public_key: string;
  active: boolean;
  share_link: string;
  sni_pool: SNIPoolEntry[];
  shaping: ShapingConfig;
  rotation: RotationConfig;
  failover_threshold: number;
  snapshot: ManagerSnapshot;
  history: DelayEntry[];
}

export interface DNSQueryRecord {
  time: string;
  domain: string;
  qtype: string;
  route: string;
  answers: string[];
  latency_ms: number;
  cached: boolean;
  error?: string;
}

export interface DNSStats {
  enabled: boolean;
  listen: string;
  enhanced_mode: string;
  nameservers: string[];
  fallbacks: string[];
  total_queries: number;
  cache_hits: number;
  proxied_count: number;
  direct_count: number;
  cache_entries: number;
  recent: DNSQueryRecord[];
}

export interface TUNStatus {
  supported: boolean;
  privileged: boolean;
  running: boolean;
  device: string;
  address: string;
  mtu: number;
  packets_in: number;
  packets_out: number;
  udp_intercepted: number;
  last_error?: string;
  setup_hint?: string;
}

export interface SysProxyState {
  enabled: boolean;
  host: string;
  port: number;
  desktop_env: string;
  supported: boolean;
  shell_snippet: string;
  note?: string;
}

export interface OverviewSnapshot {
  version: string;
  mode: "rule" | "global" | "direct";
  uptime_sec: number;
  mixed_port: number;
  port: number;
  socks_port: number;
  allow_lan: boolean;
  bind_address: string;
  log_level: string;
  ipv6: boolean;
  config_path: string;
  active_group: string;
  active_proxy: string;
  active_leaf: string;
  active_node?: MirageXNodeView;
  node_count: number;
  rule_count: number;
  connections_count: number;
  traffic: { up: number; down: number };
  upload_total: number;
  download_total: number;
  memory: { inuse: number; oslimit: number };
  dns: DNSStats;
  tun: TUNStatus;
  sysproxy: SysProxyState;
}

export interface ProxyGroupInfo {
  name: string;
  type: string;
  now?: string;
  all?: string[];
  udp: boolean;
  alive: boolean;
  history: DelayEntry[];
}

export interface ConnInfo {
  id: string;
  metadata: {
    network: string;
    type: string;
    sourceIP: string;
    destinationIP: string;
    sourcePort: string;
    destinationPort: string;
    host: string;
    dnsMode: string;
    processPath: string;
  };
  upload: number;
  download: number;
  start: string;
  chains: string[];
  rule: string;
  rulePayload: string;
}

export interface ConnectionsSnapshot {
  downloadTotal: number;
  uploadTotal: number;
  connections: ConnInfo[];
  memory: number;
}

export interface RuleInfo {
  type: string;
  payload: string;
  proxy: string;
}

export interface LogEntry {
  time?: string;
  type: string;
  payload: string;
}

export interface NodeTestResult {
  name: string;
  delay: number;
  exit_ip?: string;
  active_sni?: string;
  error?: string;
}

export interface ManualNodeInput {
  old_name?: string;
  name: string;
  server: string;
  port: number;
  user_id: number;
  user_secret: string;
  server_public_key: string;
  mode: string;
  sni_list?: string[];
  cdn_url?: string;
  cdn_mode?: string;
}

export interface RuleTestResult {
  host: string;
  port: number;
  network: string;
  mode: string;
  matched_index: number;
  rule_type: string;
  rule_payload: string;
  adapter: string;
  chain: string[];
}

export interface DiagnosticCheck {
  id: string;
  label: string;
  status: "ok" | "warn" | "error";
  latency_ms: number;
  detail: string;
}

export interface DiagnosticReport {
  version: string;
  platform: string;
  go_version: string;
  goroutines: number;
  heap_bytes: number;
  uptime_sec: number;
  config_path: string;
  listeners: string[];
  checks: DiagnosticCheck[];
}

let authToken = new URLSearchParams(window.location.search).get("token") || "";

export function setAuthToken(t: string) {
  authToken = t;
}

export function getAuthToken(): string {
  return authToken;
}

function buildHeaders(extra?: HeadersInit): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (authToken) {
    h["Authorization"] = `Bearer ${authToken}`;
  }
  return { ...h, ...(extra as Record<string, string>) };
}

export function wsURL(path: string): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const base = `${proto}//${window.location.host}${path}`;
  if (!authToken) return base;
  const sep = path.includes("?") ? "&" : "?";
  return `${base}${sep}token=${encodeURIComponent(authToken)}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: buildHeaders(init?.headers),
  });
  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }
  if (!res.ok) {
    const msg =
      typeof data === "object" && data !== null && "message" in data
        ? String((data as { message: unknown }).message)
        : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export const api = {
  getOverview: () => request<OverviewSnapshot>("/api/miragex/overview"),
  getNodes: () => request<{ nodes: MirageXNodeView[] }>("/api/miragex/nodes"),
  getGroups: () => request<{ proxies: ProxyGroupInfo[] }>("/group"),
  selectGroupProxy: (group: string, name: string) =>
    request<void>(`/proxies/${encodeURIComponent(group)}`, {
      method: "PUT",
      body: JSON.stringify({ name }),
    }),
  patchConfig: (patch: Record<string, unknown>) =>
    request<void>("/configs", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  importNodes: (payload: { payload?: string; url?: string }) =>
    request<{ imported: string[]; nodes: MirageXNodeView[] }>("/api/miragex/nodes/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  upsertManualNode: (input: ManualNodeInput) =>
    request<{ saved: string[]; nodes: MirageXNodeView[] }>("/api/miragex/nodes", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  testAllNodes: (url?: string) =>
    request<{ results: Record<string, NodeTestResult> }>(
      url ? `/api/miragex/nodes/test-all?url=${encodeURIComponent(url)}` : "/api/miragex/nodes/test-all",
      { method: "POST" }
    ),
  deleteNode: (name: string) =>
    request<{ deleted: string; nodes: MirageXNodeView[] }>(
      `/api/miragex/nodes/${encodeURIComponent(name)}`,
      { method: "DELETE" }
    ),
  rotateNode: (name: string) =>
    request<{ snapshot: ManagerSnapshot }>(
      `/api/miragex/nodes/${encodeURIComponent(name)}/rotate`,
      { method: "POST" }
    ),
  testNode: (name: string) =>
    request<{ delay: number; exit_ip: string; active_sni: string }>(
      `/api/miragex/nodes/${encodeURIComponent(name)}/test`,
      { method: "POST" }
    ),
  updateNodePolicy: (
    name: string,
    body: {
      shaping: ShapingConfig;
      rotation: RotationConfig;
      failover_threshold: number;
    }
  ) =>
    request<{ nodes: MirageXNodeView[] }>(
      `/api/miragex/nodes/${encodeURIComponent(name)}/policy`,
      {
        method: "PUT",
        body: JSON.stringify(body),
      }
    ),
  upsertSNI: (nodeName: string, entry: SNIPoolEntry) =>
    request<{ sni_pool: SNIPoolEntry[] }>(
      `/api/miragex/sni-pool/${encodeURIComponent(nodeName)}`,
      {
        method: "POST",
        body: JSON.stringify(entry),
      }
    ),
  deleteSNI: (nodeName: string, sni: string) =>
    request<{ sni_pool: SNIPoolEntry[] }>(
      `/api/miragex/sni-pool/${encodeURIComponent(nodeName)}/${encodeURIComponent(sni)}`,
      { method: "DELETE" }
    ),
  getConnections: () => request<ConnectionsSnapshot>("/connections"),
  closeConnection: (id: string) =>
    request<void>(`/connections/${encodeURIComponent(id)}`, { method: "DELETE" }),
  closeAllConnections: () => request<void>("/connections", { method: "DELETE" }),
  getRules: () => request<{ rules: RuleInfo[]; raw: string[] }>("/api/miragex/rules"),
  updateRules: (rules: string[]) =>
    request<{ rules: RuleInfo[]; raw: string[] }>("/api/miragex/rules", {
      method: "PUT",
      body: JSON.stringify({ rules }),
    }),
  testRule: (host: string, port = 443, network = "tcp") =>
    request<RuleTestResult>("/api/miragex/rules/test", {
      method: "POST",
      body: JSON.stringify({ host, port, network }),
    }),
  runDiagnostics: () =>
    request<DiagnosticReport>("/api/miragex/diagnostics", { method: "POST" }),
  getDNS: () => request<DNSStats>("/api/miragex/dns"),
  updateDNS: (cfg: {
    enable: boolean;
    listen: string;
    "enhanced-mode"?: string;
    nameserver: string[];
    fallback: string[];
  }) =>
    request<DNSStats>("/api/miragex/dns", {
      method: "PUT",
      body: JSON.stringify(cfg),
    }),
  flushDNS: () => request<DNSStats>("/api/miragex/dns/flush", { method: "POST" }),
  resolveDNS: (name: string, type = "A") =>
    request<DNSQueryRecord>("/api/miragex/dns/resolve", {
      method: "POST",
      body: JSON.stringify({ name, type }),
    }),
  toggleTUN: (enable: boolean, device?: string, address?: string) =>
    request<TUNStatus>("/api/miragex/tun", {
      method: "POST",
      body: JSON.stringify({ enable, device, address }),
    }),
  toggleSysProxy: (enable: boolean) =>
    request<SysProxyState>("/api/miragex/sysproxy", {
      method: "POST",
      body: JSON.stringify({ enable }),
    }),
  getRecentLogs: () => request<{ logs: LogEntry[] }>("/api/miragex/logs/recent"),
  clearLogs: () => request<{ cleared: boolean }>("/api/miragex/logs", { method: "DELETE" }),
  getRawConfig: () => request<{ path: string; content: string }>("/api/miragex/config/raw"),
  saveRawConfig: (content: string) =>
    request<{ saved: boolean }>("/api/miragex/config/raw", {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),
};
