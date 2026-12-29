/**
 * MCP (Model Context Protocol) server registry for Control Studio.
 *
 * Adding a server stores its address/command only. Environment values travel
 * to the SecretStore (`studio:mcp:env:<id>`) and are never returned to the
 * renderer. "Test" performs a real JSON-RPC `initialize` + `tools/list`
 * handshake — over Streamable HTTP or a directly-spawned stdio process (no
 * shell, sanitised environment, hard timeout and guaranteed kill).
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { readJsonFile, writeJsonFile } from "../shared/jsonFile";
import { assertSafeExternalUrl } from "../shared/netSafety";

export type McpTransport = "http" | "stdio";

export interface McpTool {
  name: string;
  description?: string;
}

export interface McpServerView {
  id: string;
  name: string;
  transport: McpTransport;
  url: string;
  command: string;
  args: string[];
  envKeys: string[];
  enabled: boolean;
  approvedTools: string[];
  tools: McpTool[];
  lastStatus: "unknown" | "ok" | "error";
  lastMessage: string;
  lastCheckedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface StoredMcp extends Omit<McpServerView, "envKeys"> {
  envKeys: string[];
}

interface McpFile {
  version: 1;
  servers: StoredMcp[];
}

export interface McpTestResult {
  ok: boolean;
  message: string;
  tools: McpTool[];
  latencyMs: number;
  at: string;
}

export interface McpStoreOptions {
  getSecret: (name: string) => string | undefined;
  setSecret: (name: string, value: string) => void;
  deleteSecret?: (name: string) => void;
  fetchImpl?: typeof fetch;
  /** Injectable spawn for tests. */
  spawnImpl?: typeof spawn;
}

const MAX_SERVERS = 50;
const envSecretName = (id: string) => `studio:mcp:env:${id}`;
const BLOCKED_ENV_KEYS = new Set(["NODE_OPTIONS", "ELECTRON_RUN_AS_NODE", "LD_PRELOAD", "LD_LIBRARY_PATH", "DYLD_INSERT_LIBRARIES", "DYLD_LIBRARY_PATH"]);

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host === "::1") return true;
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

function cleanStringList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
}

function cleanEnv(value: unknown): Record<string, string> {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const env: Record<string, string> = {};
  for (const [key, item] of Object.entries(raw).slice(0, 20)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(key)) throw new Error(`Invalid environment variable name: ${key}`);
    if (BLOCKED_ENV_KEYS.has(key.toUpperCase())) throw new Error(`Environment variable ${key} is not allowed.`);
    if (typeof item !== "string" || !item.trim()) continue;
    env[key] = item.slice(0, 2_000);
  }
  return env;
}

interface NormalizedMcpInput {
  id?: string;
  name: string;
  transport: McpTransport;
  url: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  enabled: boolean;
}

function normalizeInput(input: Record<string, unknown>, existing?: StoredMcp): NormalizedMcpInput {
  const name = (typeof input.name === "string" ? input.name : existing?.name ?? "").trim().slice(0, 80);
  if (!name) throw new Error("MCP server name is required.");
  const transport: McpTransport = input.transport === "stdio" ? "stdio" : input.transport === "http" ? "http" : (existing?.transport ?? "http");
  let url = typeof input.url === "string" ? input.url.trim().slice(0, 500) : existing?.url ?? "";
  let command = typeof input.command === "string" ? input.command.trim().slice(0, 300) : existing?.command ?? "";
  const args = input.args !== undefined ? cleanStringList(input.args, 30, 300) : [...(existing?.args ?? [])];
  if (transport === "http") {
    if (!url) throw new Error("MCP server URL is required for an HTTP connection.");
    let parsed: URL;
    try { parsed = new URL(url); } catch { throw new Error("MCP server URL is not valid."); }
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("MCP server URL must be http or https.");
    if (parsed.username || parsed.password) throw new Error("MCP server URL must not contain credentials.");
    if (!isLocalHostname(parsed.hostname) && parsed.protocol !== "https:") throw new Error("Remote MCP servers must use HTTPS.");
    url = parsed.toString();
    command = "";
  } else {
    if (!command || command.includes("\0")) throw new Error("A command is required for a stdio MCP server.");
    url = "";
  }
  return {
    id: existing?.id ?? `mcp_${randomUUID().slice(0, 8)}`,
    name,
    transport,
    url,
    command,
    args,
    env: input.env !== undefined ? cleanEnv(input.env) : {},
    enabled: typeof input.enabled === "boolean" ? input.enabled : existing?.enabled ?? true,
  };
}

function extractJsonRpc(payload: unknown, id: number): Record<string, unknown> | null {
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const hit = extractJsonRpc(item, id);
      if (hit) return hit;
    }
    return null;
  }
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (record.id === id && ("result" in record || "error" in record)) return record;
  }
  return null;
}

/** Parse a Streamable-HTTP body that may be plain JSON or an SSE stream. */
function parseMcpHttpBody(text: string, id: number): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    const hit = extractJsonRpc(JSON.parse(trimmed), id);
    if (hit) return hit;
  } catch {
    /* maybe SSE */
  }
  for (const block of trimmed.split(/\r?\n\r?\n/)) {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data) continue;
    try {
      const hit = extractJsonRpc(JSON.parse(data), id);
      if (hit) return hit;
    } catch {
      /* ignore malformed event */
    }
  }
  return null;
}

function toolsFromResult(hit: Record<string, unknown> | null): McpTool[] {
  const result = hit?.result as { tools?: unknown } | undefined;
  if (!result || !Array.isArray(result.tools)) return [];
  return result.tools.slice(0, 100).map((tool) => {
    const record = (tool && typeof tool === "object" ? tool : {}) as Record<string, unknown>;
    return {
      name: String(record.name || "").slice(0, 120),
      ...(typeof record.description === "string" ? { description: record.description.slice(0, 300) } : {}),
    };
  }).filter((tool) => tool.name);
}

const INIT_PARAMS = {
  protocolVersion: "2024-11-05",
  capabilities: {},
  clientInfo: { name: "ABxAG-Control-Studio", version: "1.0.0" },
};

async function probeHttp(url: string, fetchImpl: typeof fetch, timeoutMs: number): Promise<{ tools: McpTool[]; message: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  try {
    const initialized = await fetchImpl(url, {
      method: "POST",
      headers,
      signal: controller.signal,
      redirect: "error",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: INIT_PARAMS }),
    });
    if (!initialized.ok) throw new Error(`MCP server answered HTTP ${initialized.status}.`);
    const initText = await initialized.text();
    const initHit = parseMcpHttpBody(initText, 1);
    if (initHit?.error) throw new Error(`MCP initialize error: ${JSON.stringify((initHit.error as { message?: string }).message || initHit.error)}`);
    if (!initHit) throw new Error("MCP server did not return a JSON-RPC initialize response.");
    // Notify initialized (best-effort; servers may ignore it).
    await fetchImpl(url, {
      method: "POST",
      headers,
      signal: controller.signal,
      redirect: "error",
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} }),
    }).catch(() => undefined);
    const listed = await fetchImpl(url, {
      method: "POST",
      headers,
      signal: controller.signal,
      redirect: "error",
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    });
    if (!listed.ok) throw new Error(`MCP tools/list answered HTTP ${listed.status}.`);
    const tools = toolsFromResult(parseMcpHttpBody(await listed.text(), 2));
    return { tools, message: tools.length ? `Connected — ${tools.length} tool${tools.length === 1 ? "" : "s"} exposed.` : "Connected." };
  } finally {
    clearTimeout(timer);
  }
}

async function probeStdio(
  command: string,
  args: string[],
  env: Record<string, string>,
  spawnImpl: typeof spawn,
  timeoutMs: number,
): Promise<{ tools: McpTool[]; message: string }> {
  return new Promise((resolve, reject) => {
    const safeEnv: Record<string, string> = {
      PATH: process.env.PATH || "",
      SystemRoot: process.env.SystemRoot || "",
      USERPROFILE: process.env.USERPROFILE || "",
      TEMP: process.env.TEMP || "",
      TMP: process.env.TMP || "",
      ...env,
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawnImpl(command, args, { env: safeEnv, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: false });
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    let settled = false;
    let buffer = "";
    let stderr = "";
    const finish = (error: Error | null, result?: { tools: McpTool[]; message: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.kill(); } catch { /* already gone */ }
      if (error) reject(error);
      else resolve(result!);
    };
    const timer = setTimeout(() => finish(new Error("MCP server did not answer in time.")), timeoutMs);
    const send = (message: Record<string, unknown>) => {
      try {
        child.stdin?.write(`${JSON.stringify(message)}\n`);
      } catch {
        finish(new Error("Could not write to the MCP server process."));
      }
    };
    child.stderr?.on("data", (chunk) => { stderr = (stderr + String(chunk)).slice(-500); });
    child.on("error", (error) => finish(new Error(`Could not start MCP server: ${error.message}`)));
    child.on("exit", (code) => finish(new Error(`MCP server exited early (code ${code ?? "?"})${stderr ? `: ${stderr.trim().split(/\r?\n/).at(-1)}` : ""}.`)));
    child.stdout?.on("data", (chunk) => {
      buffer += String(chunk);
      if (buffer.length > 512_000) {
        finish(new Error("MCP server produced too much output."));
        return;
      }
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) {
          try {
            const parsed = JSON.parse(line) as Record<string, unknown>;
            const initHit = extractJsonRpc(parsed, 1);
            if (initHit) {
              if (initHit.error) {
                finish(new Error(`MCP initialize error: ${String((initHit.error as { message?: string }).message || "unknown")}`));
                return;
              }
              send({ jsonrpc: "2.0", method: "notifications/initialized", params: {} });
              send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
            }
            const listHit = extractJsonRpc(parsed, 2);
            if (listHit) {
              if (listHit.error) {
                finish(new Error(`MCP tools/list error: ${String((listHit.error as { message?: string }).message || "unknown")}`));
                return;
              }
              const tools = toolsFromResult(listHit);
              finish(null, { tools, message: tools.length ? `Connected — ${tools.length} tool${tools.length === 1 ? "" : "s"} exposed.` : "Connected." });
              return;
            }
          } catch {
            /* non-JSON log line from the server: ignore */
          }
        }
        newline = buffer.indexOf("\n");
      }
    });
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: INIT_PARAMS });
  });
}

export class McpStore {
  readonly file: string;
  private servers: StoredMcp[] = [];
  private loaded = false;

  constructor(private readonly dataDir: string, private readonly options: McpStoreOptions) {
    this.file = path.join(dataDir, "studio-mcp.v1.json");
  }

  async initialize(): Promise<void> {
    if (this.loaded) return;
    const raw = await readJsonFile<McpFile | null>(this.file, null);
    if (raw && Array.isArray(raw.servers)) {
      this.servers = raw.servers.filter((item) => item && typeof item.id === "string").slice(0, MAX_SERVERS);
    }
    this.loaded = true;
  }

  private async persist(): Promise<void> {
    await writeJsonFile(this.file, { version: 1, servers: this.servers } satisfies McpFile);
  }

  private envFor(id: string): Record<string, string> {
    try {
      const raw = this.options.getSecret(envSecretName(id));
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const env: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed || {})) if (typeof value === "string") env[key] = value;
      return env;
    } catch {
      return {};
    }
  }

  private publicView(server: StoredMcp): McpServerView {
    return structuredClone(server);
  }

  list(): McpServerView[] {
    return this.servers.map((server) => this.publicView(server));
  }

  async add(input: Record<string, unknown>): Promise<McpServerView> {
    if (this.servers.length >= MAX_SERVERS) throw new Error(`At most ${MAX_SERVERS} MCP servers can be stored.`);
    const normalized = normalizeInput(input || {});
    const timestamp = new Date().toISOString();
    const server: StoredMcp = {
      id: normalized.id!,
      name: normalized.name,
      transport: normalized.transport,
      url: normalized.url,
      command: normalized.command,
      args: normalized.args,
      envKeys: Object.keys(normalized.env),
      enabled: normalized.enabled,
      approvedTools: [],
      tools: [],
      lastStatus: "unknown",
      lastMessage: "",
      lastCheckedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    if (Object.keys(normalized.env).length) this.options.setSecret(envSecretName(server.id), JSON.stringify(normalized.env));
    this.servers.push(server);
    await this.persist();
    return this.publicView(server);
  }

  async update(id: string, patch: Record<string, unknown>): Promise<McpServerView> {
    const index = this.servers.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Unknown MCP server.");
    const existing = this.servers[index];
    const normalized = normalizeInput(patch || {}, existing);
    if (Object.keys(normalized.env).length) {
      this.options.setSecret(envSecretName(id), JSON.stringify(normalized.env));
    }
    const next: StoredMcp = {
      ...existing,
      name: normalized.name,
      transport: normalized.transport,
      url: normalized.url,
      command: normalized.command,
      args: normalized.args,
      envKeys: Object.keys(normalized.env).length ? Object.keys(normalized.env) : existing.envKeys,
      enabled: normalized.enabled,
      updatedAt: new Date().toISOString(),
    };
    this.servers[index] = next;
    await this.persist();
    return this.publicView(next);
  }

  async remove(id: string): Promise<boolean> {
    const index = this.servers.findIndex((item) => item.id === id);
    if (index < 0) return false;
    this.servers.splice(index, 1);
    try { this.options.deleteSecret?.(envSecretName(id)); } catch { /* ignore */ }
    await this.persist();
    return true;
  }

  async setEnabled(id: string, enabled: boolean): Promise<McpServerView> {
    const server = this.servers.find((item) => item.id === id);
    if (!server) throw new Error("Unknown MCP server.");
    server.enabled = Boolean(enabled);
    server.updatedAt = new Date().toISOString();
    await this.persist();
    return this.publicView(server);
  }

  async approveTools(id: string, tools: unknown): Promise<McpServerView> {
    const server = this.servers.find((item) => item.id === id);
    if (!server) throw new Error("Unknown MCP server.");
    const known = new Set(server.tools.map((tool) => tool.name));
    server.approvedTools = cleanStringList(tools, 100, 120).filter((name) => known.has(name));
    server.updatedAt = new Date().toISOString();
    await this.persist();
    return this.publicView(server);
  }

  private async probeServer(
    target: { transport: McpTransport; url: string; command: string; args: string[]; env: Record<string, string> },
    timeoutMs = 8_000,
  ): Promise<McpTestResult> {
    const started = Date.now();
    const at = new Date().toISOString();
    try {
      let result: { tools: McpTool[]; message: string };
      if (target.transport === "http") {
        const host = new URL(target.url).hostname;
        if (!isLocalHostname(host)) await assertSafeExternalUrl(target.url);
        result = await probeHttp(target.url, this.options.fetchImpl || fetch, timeoutMs);
      } else {
        result = await probeStdio(target.command, target.args, target.env, this.options.spawnImpl || spawn, timeoutMs);
      }
      return { ok: true, message: result.message, tools: result.tools, latencyMs: Date.now() - started, at };
    } catch (error) {
      const name = (error as { name?: string })?.name;
      const message = name === "AbortError" ? "Connection timed out." : (error instanceof Error ? error.message : String(error)).slice(0, 240);
      return { ok: false, message, tools: [], latencyMs: Date.now() - started, at };
    }
  }

  async testConnection(id: string): Promise<McpTestResult> {
    const index = this.servers.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Unknown MCP server.");
    const server = this.servers[index];
    const result = await this.probeServer({
      transport: server.transport,
      url: server.url,
      command: server.command,
      args: server.args,
      env: this.envFor(id),
    });
    server.lastStatus = result.ok ? "ok" : "error";
    server.lastMessage = result.message.slice(0, 300);
    server.lastCheckedAt = result.at;
    server.tools = result.tools;
    // Keep only approvals for tools that still exist.
    const known = new Set(result.tools.map((tool) => tool.name));
    server.approvedTools = server.approvedTools.filter((name) => known.has(name));
    server.updatedAt = new Date().toISOString();
    await this.persist();
    return result;
  }

  async testInput(input: Record<string, unknown>): Promise<McpTestResult> {
    const normalized = normalizeInput(input || {});
    return this.probeServer(normalized);
  }
}
