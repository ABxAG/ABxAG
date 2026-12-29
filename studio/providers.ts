/**
 * Roamies-style "AI Provider and Model Manager" for ABxAG Control Studio.
 *
 * Providers are ordinary JSON (no secrets). API keys live in the OS-protected
 * SecretStore under `studio:provider:<id>` and are only ever sent to the
 * provider endpoint during a connection test. Cloud endpoints must pass
 * `assertSafeExternalUrl`; local servers (Ollama, LM Studio, a LAN llama.cpp)
 * are allowed for the local kinds only.
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { readJsonFile, writeJsonFile } from "../shared/jsonFile";
import { assertSafeExternalUrl } from "../shared/netSafety";

export type ProviderKind = "openai" | "anthropic" | "gemini" | "ollama" | "lmstudio" | "custom";

export interface ProviderTestResult {
  ok: boolean;
  message: string;
  latencyMs: number;
  at: string;
  models?: string[];
}

export interface StudioProvider {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  enabled: boolean;
  isDefault: boolean;
  vision: boolean;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  hasKey: boolean;
  lastTest: ProviderTestResult | null;
  createdAt: string;
  updatedAt: string;
}

interface StoredProvider extends Omit<StudioProvider, "hasKey"> {}

interface ProviderFile {
  version: 1;
  providers: StoredProvider[];
}

export interface ProviderStoreOptions {
  getSecret: (name: string) => string | undefined;
  setSecret: (name: string, value: string) => void;
  deleteSecret?: (name: string) => void;
  /** Injectable fetch for tests. */
  fetchImpl?: typeof fetch;
}

const KINDS: readonly ProviderKind[] = ["openai", "anthropic", "gemini", "ollama", "lmstudio", "custom"];
export const PROVIDER_KINDS = KINDS;

export const DEFAULT_BASE_URLS: Record<ProviderKind, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  gemini: "https://generativelanguage.googleapis.com",
  ollama: "http://127.0.0.1:11434",
  lmstudio: "http://127.0.0.1:1234/v1",
  custom: "http://127.0.0.1:8080/v1",
};

const MAX_PROVIDERS = 20;
const secretName = (id: string) => `studio:provider:${id}`;

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host === "::1") return true;
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Validate and normalize a provider base URL; local hosts are only for local kinds. */
export function normalizeProviderBaseUrl(kind: ProviderKind, value: string): string {
  let raw = (value || "").trim();
  if (!raw) raw = DEFAULT_BASE_URLS[kind];
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    if (!/^https?:\/\//i.test(raw)) throw new Error("Only http and https provider addresses are supported.");
  } else {
    const host = raw.split(/[/:]/)[0];
    raw = `${isLocalHostname(host) ? "http" : "https"}://${raw}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Provider address is not a valid URL.");
  }
  if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Only http and https provider addresses are supported.");
  if (parsed.username || parsed.password) throw new Error("Provider address must not contain credentials.");
  if (isLocalHostname(parsed.hostname)) {
    if (!["ollama", "lmstudio", "custom"].includes(kind)) {
      throw new Error(`${kind} must use a public HTTPS endpoint, not a local address.`);
    }
  } else if (parsed.protocol !== "https:") {
    throw new Error("Remote provider addresses must use HTTPS.");
  }
  const clean = `${parsed.protocol}//${parsed.host}${parsed.pathname}`.replace(/\/+$/, "");
  return clean;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

function normalizeInput(input: Record<string, unknown>, existing?: StoredProvider): StoredProvider {
  const kind = KINDS.includes(input.kind as ProviderKind) ? (input.kind as ProviderKind) : (existing?.kind ?? "custom");
  const name = (typeof input.name === "string" ? input.name : existing?.name ?? "").trim().slice(0, 80);
  if (!name) throw new Error("Provider name is required.");
  const baseUrl = normalizeProviderBaseUrl(kind, typeof input.baseUrl === "string" ? input.baseUrl : existing?.baseUrl ?? "");
  const timestamp = new Date().toISOString();
  return {
    id: existing?.id ?? `prov_${randomUUID().slice(0, 8)}`,
    name,
    kind,
    baseUrl,
    model: (typeof input.model === "string" ? input.model : existing?.model ?? "").trim().slice(0, 120),
    enabled: typeof input.enabled === "boolean" ? input.enabled : existing?.enabled ?? true,
    isDefault: typeof input.isDefault === "boolean" ? input.isDefault : existing?.isDefault ?? false,
    vision: typeof input.vision === "boolean" ? input.vision : existing?.vision ?? false,
    temperature: clamp(input.temperature, 0, 2, existing?.temperature ?? 0.7),
    maxTokens: Math.round(clamp(input.maxTokens, 64, 131_072, existing?.maxTokens ?? 2_048)),
    timeoutMs: Math.round(clamp(input.timeoutMs, 2_000, 300_000, existing?.timeoutMs ?? 30_000)),
    lastTest: existing?.lastTest ?? null,
    createdAt: existing?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };
}

interface Probe {
  url: string;
  headers: Record<string, string>;
  parseModels: (body: unknown) => string[];
  /** When the API key travels in the query string (Gemini). */
  headersSafe: boolean;
}

function buildProbe(provider: Pick<StudioProvider, "kind" | "baseUrl">, key: string | undefined, timeoutMs: number): Probe {
  const base = provider.baseUrl.replace(/\/+$/, "");
  const auth = key ? `Bearer ${key}` : "";
  const json = { Accept: "application/json" };
  switch (provider.kind) {
    case "openai":
    case "custom":
      return {
        url: `${base}/models`,
        headers: { ...json, ...(auth ? { Authorization: auth } : {}) },
        parseModels: (body: any) => Array.isArray(body?.data) ? body.data.map((m: any) => String(m?.id || "")).filter(Boolean) : [],
        headersSafe: true,
      };
    case "lmstudio":
      return {
        url: `${base}/models`,
        headers: { ...json, ...(auth ? { Authorization: auth } : {}) },
        parseModels: (body: any) => Array.isArray(body?.data) ? body.data.map((m: any) => String(m?.id || "")).filter(Boolean) : [],
        headersSafe: true,
      };
    case "ollama":
      return {
        url: `${base}/api/tags`,
        headers: { ...json, ...(auth ? { Authorization: auth } : {}) },
        parseModels: (body: any) => Array.isArray(body?.models) ? body.models.map((m: any) => String(m?.name || "")).filter(Boolean) : [],
        headersSafe: true,
      };
    case "anthropic":
      return {
        url: `${/\/v\d+$/.test(base) ? base : `${base}/v1`}/models`,
        headers: { ...json, ...(key ? { "x-api-key": key } : {}), "anthropic-version": "2023-06-01" },
        parseModels: (body: any) => Array.isArray(body?.data) ? body.data.map((m: any) => String(m?.id || "")).filter(Boolean) : [],
        headersSafe: true,
      };
    case "gemini":
    default:
      return {
        url: `${/\/v\d+(beta)?$/.test(base) ? base : `${base}/v1beta`}/models${key ? `?key=${encodeURIComponent(key)}` : ""}`,
        headers: { ...json },
        parseModels: (body: any) => Array.isArray(body?.models) ? body.models.map((m: any) => String(m?.name || "").replace(/^models\//, "")).filter(Boolean) : [],
        headersSafe: true,
      };
  }
}

function safeMessage(error: unknown, secret?: string): string {
  let message = error instanceof Error ? error.message : String(error);
  if (secret) message = message.split(secret).join("[REDACTED]");
  return message.slice(0, 240);
}

export class ProviderStore {
  readonly file: string;
  private providers: StoredProvider[] = [];
  private loaded = false;

  constructor(private readonly dataDir: string, private readonly options: ProviderStoreOptions) {
    this.file = path.join(dataDir, "studio-providers.v1.json");
  }

  async initialize(): Promise<void> {
    if (this.loaded) return;
    const raw = await readJsonFile<ProviderFile | null>(this.file, null);
    if (raw && Array.isArray(raw.providers)) {
      this.providers = raw.providers
        .filter((item) => item && typeof item.id === "string" && KINDS.includes(item.kind))
        .slice(0, MAX_PROVIDERS);
    }
    this.loaded = true;
  }

  private async persist(): Promise<void> {
    await writeJsonFile(this.file, { version: 1, providers: this.providers } satisfies ProviderFile);
  }

  private key(id: string): string | undefined {
    try {
      return this.options.getSecret(secretName(id)) || undefined;
    } catch {
      return undefined;
    }
  }

  private publicView(provider: StoredProvider): StudioProvider {
    return { ...provider, hasKey: Boolean(this.key(provider.id)) };
  }

  list(): StudioProvider[] {
    return this.providers.map((provider) => this.publicView(provider));
  }

  find(id: string): StudioProvider | null {
    const provider = this.providers.find((item) => item.id === id);
    return provider ? this.publicView(provider) : null;
  }

  /** Internal: raw API key for the runtime adapters (never returned to the renderer). */
  getKey(id: string): string | undefined {
    return this.key(id);
  }

  async add(input: Record<string, unknown>): Promise<StudioProvider> {
    if (this.providers.length >= MAX_PROVIDERS) throw new Error(`At most ${MAX_PROVIDERS} providers can be stored.`);
    const provider = normalizeInput(input || {});
    if (input?.isDefault || this.providers.length === 0) {
      for (const item of this.providers) item.isDefault = false;
      provider.isDefault = true;
    }
    this.providers.push(provider);
    if (typeof input?.apiKey === "string" && input.apiKey.trim()) this.options.setSecret(secretName(provider.id), input.apiKey);
    await this.persist();
    return this.publicView(provider);
  }

  async update(id: string, patch: Record<string, unknown>): Promise<StudioProvider> {
    const index = this.providers.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Unknown provider.");
    const next = normalizeInput(patch || {}, this.providers[index]);
    if (patch?.isDefault === true) {
      for (const item of this.providers) item.isDefault = false;
      next.isDefault = true;
    }
    this.providers[index] = next;
    if (typeof patch?.apiKey === "string" && patch.apiKey.trim()) {
      this.options.setSecret(secretName(id), patch.apiKey);
    }
    await this.persist();
    return this.publicView(next);
  }

  async remove(id: string): Promise<boolean> {
    const index = this.providers.findIndex((item) => item.id === id);
    if (index < 0) return false;
    const [removed] = this.providers.splice(index, 1);
    try {
      if (this.options.deleteSecret) this.options.deleteSecret(secretName(id));
    } catch {
      /* secret may already be absent */
    }
    if (removed.isDefault && this.providers.length) this.providers[0].isDefault = true;
    await this.persist();
    return true;
  }

  async setKey(id: string, apiKey: string): Promise<StudioProvider> {
    const index = this.providers.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Unknown provider.");
    const trimmed = (apiKey || "").trim();
    if (!trimmed) throw new Error("API key must not be empty.");
    if (trimmed.length > 400) throw new Error("API key is too long.");
    this.options.setSecret(secretName(id), trimmed);
    this.providers[index].updatedAt = new Date().toISOString();
    await this.persist();
    return this.publicView(this.providers[index]);
  }

  async clearKey(id: string): Promise<StudioProvider> {
    const index = this.providers.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Unknown provider.");
    try {
      this.options.deleteSecret?.(secretName(id));
    } catch {
      /* ignore */
    }
    this.providers[index].updatedAt = new Date().toISOString();
    await this.persist();
    return this.publicView(this.providers[index]);
  }

  async setDefault(id: string): Promise<StudioProvider> {
    const index = this.providers.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Unknown provider.");
    for (const item of this.providers) item.isDefault = false;
    this.providers[index].isDefault = true;
    this.providers[index].updatedAt = new Date().toISOString();
    await this.persist();
    return this.publicView(this.providers[index]);
  }

  /**
   * Probe an endpoint without persisting a provider. Used by "Test" in the
   * add form and by `testConnection` for saved providers.
   */
  async probe(
    provider: Pick<StudioProvider, "kind" | "baseUrl" | "timeoutMs">,
    apiKey: string | undefined,
  ): Promise<ProviderTestResult> {
    const started = Date.now();
    const at = new Date().toISOString();
    let probe: Probe;
    try {
      const host = new URL(provider.baseUrl).hostname;
      if (!isLocalHostname(host)) await assertSafeExternalUrl(provider.baseUrl);
      probe = buildProbe(provider, apiKey, provider.timeoutMs);
    } catch (error) {
      return { ok: false, message: safeMessage(error, apiKey), latencyMs: Date.now() - started, at };
    }
    const fetchImpl = this.options.fetchImpl || fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1_500, Math.min(provider.timeoutMs || 30_000, 15_000)));
    try {
      const response = await fetchImpl(probe.url, {
        method: "GET",
        headers: probe.headers,
        signal: controller.signal,
        redirect: "error",
      });
      const latencyMs = Date.now() - started;
      if (!response.ok) {
        let detail = "";
        try {
          const text = await response.text();
          detail = text.replace(/\s+/g, " ").slice(0, 120);
        } catch {
          /* ignore */
        }
        const message = response.status === 401 || response.status === 403
          ? `Authentication failed (${response.status}). Check the API key.`
          : `Connection failed (${response.status})${detail ? `: ${detail}` : ""}`;
        return { ok: false, message, latencyMs, at };
      }
      let models: string[] = [];
      try {
        models = probe.parseModels(await response.json());
      } catch {
        models = [];
      }
      return {
        ok: true,
        message: models.length ? `Connected — ${models.length} model${models.length === 1 ? "" : "s"} available.` : "Connected.",
        latencyMs,
        at,
        models: models.slice(0, 100),
      };
    } catch (error) {
      const name = (error as { name?: string })?.name;
      const message = name === "AbortError" ? "Connection timed out." : safeMessage(error, apiKey);
      return { ok: false, message, latencyMs: Date.now() - started, at };
    } finally {
      clearTimeout(timer);
    }
  }

  async testInput(input: Record<string, unknown>): Promise<ProviderTestResult> {
    const kind = KINDS.includes(input.kind as ProviderKind) ? (input.kind as ProviderKind) : "custom";
    const baseUrl = normalizeProviderBaseUrl(kind, typeof input.baseUrl === "string" ? input.baseUrl : "");
    const timeoutMs = Math.round(clamp(input.timeoutMs, 2_000, 300_000, 30_000));
    const apiKey = typeof input.apiKey === "string" && input.apiKey.trim()
      ? input.apiKey.trim()
      : typeof input.id === "string" ? this.key(input.id) : undefined;
    return this.probe({ kind, baseUrl, timeoutMs }, apiKey);
  }

  async testConnection(id: string): Promise<ProviderTestResult> {
    const index = this.providers.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Unknown provider.");
    const provider = this.providers[index];
    const result = await this.probe(provider, this.key(id));
    this.providers[index].lastTest = result;
    await this.persist();
    return result;
  }
}

export { buildProbe, isLocalHostname, secretName as providerSecretName };
