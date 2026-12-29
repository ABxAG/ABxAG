/**
 * Typed client for the Control Studio REST API (`studio/index.ts`).
 *
 * Renderer-safe: the backend never returns API keys or MCP environment
 * values — providers only expose `hasKey` and MCP servers only `envKeys`.
 */

export type StudioTheme = "system" | "dark" | "light";

export interface StudioConfig {
  version: 1;
  onboarding: { completed: boolean; wizardStep: number; language: "en" | "bn"; appearance: StudioTheme };
  assistant: { enabled: boolean; startupBehavior: "manual" | "startup"; alwaysOnTop: boolean; compact: boolean; animations: boolean; reducedMotion: boolean };
  ai: { defaultProviderId: string | null; defaultModel: string; visionModel: string; backgroundModel: string; fallbackEnabled: boolean; localOnly: boolean; timeoutMs: number; retries: number };
  voice: {
    enabled: boolean; pushToTalk: boolean; handsFree: boolean; wakeWordEnabled: boolean; wakeWord: string; language: string;
    ttsProvider: "gemini" | "fish" | "voicestudio" | "system"; ttsVoice: string; rate: number; volume: number; confirmBeforeSend: boolean;
  };
  screen: { enabled: boolean; captureMode: "userInitiated" | "askEachTime" | "auto"; saveScreenshots: boolean; retentionDays: number; quality: "low" | "balanced" | "high"; regionMode: boolean; ocr: boolean; visionModel: string };
  guiAutomation: { enabled: boolean; approvalPolicy: "confirmSensitiveActions" | "confirmAll" | "confirmNever"; maxSteps: number; emergencyStopEnabled: boolean; allowedDirectories: string[]; allowShellCommands: boolean; logActions: boolean };
  memory: { enabled: boolean; autoSuggest: boolean; requireSaveApproval: boolean; storageMode: "local" | "sync"; retentionDays: number; syncFolder: string };
  reminders: { enabled: boolean; notifications: boolean; sound: boolean; defaultSnoozeMin: number };
  routines: { enabled: boolean; requireApproval: boolean; maxPerDay: number; maxRunMinutes: number };
  skills: { enabled: boolean; autoLearn: boolean; allowRemote: boolean };
  mcp: { enabled: boolean; requireApproval: boolean };
  appearance: { theme: StudioTheme; companionStyle: "default" | "small" | "cursor"; companionAnimation: boolean; panelPosition: "cursor" | "capsule" | "notch" };
  privacy: { analyticsEnabled: boolean; diagnosticUpload: "ask" | "never" | "auto"; logRetentionDays: number; sendScreenshotsToCloud: boolean };
  shortcuts: { openAssistant: string; startVoice: string; typeToAssistant: string; captureRegion: string; stopTask: string };
  storage: { backupDir: string; lastBackupAt: string | null };
  logs: { level: "error" | "warn" | "info" | "debug"; redactSensitive: boolean };
}

export type StudioSectionId =
  | "overview" | "ai" | "voice" | "screen" | "memory" | "reminders" | "skills" | "mcp"
  | "appearance" | "privacy" | "shortcuts" | "storage" | "logs" | "about";

export interface StudioSectionMeta { id: StudioSectionId; title: string; description: string }

export interface StudioProvider {
  id: string;
  name: string;
  kind: "openai" | "anthropic" | "gemini" | "ollama" | "lmstudio" | "custom";
  baseUrl: string;
  model: string;
  enabled: boolean;
  isDefault: boolean;
  vision: boolean;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  hasKey: boolean;
  lastTest: { ok: boolean; message: string; latencyMs: number; at: string; models?: string[] } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderInput {
  name?: string;
  kind?: StudioProvider["kind"];
  baseUrl?: string;
  model?: string;
  enabled?: boolean;
  isDefault?: boolean;
  vision?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  apiKey?: string;
}

export interface ProviderTestResult { ok: boolean; message: string; latencyMs: number; at: string; models?: string[] }

export interface RoutineTrigger { kind: "manual" | "interval" | "daily" | "weekdays"; everyMinutes?: number; time?: string }
export interface RoutineAction { kind: "notify" | "prompt" | "prompt+notify"; prompt?: string; title?: string }
export interface RoutineRun { at: string; ok: boolean; summary: string }
export interface Routine {
  id: string;
  name: string;
  description: string;
  trigger: RoutineTrigger;
  action: RoutineAction;
  enabled: boolean;
  paused: boolean;
  nextRunAt: number | null;
  createdAt: string;
  updatedAt: string;
  lastRun: RoutineRun | null;
  runs: RoutineRun[];
}

export interface StudioSkill {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  instructions: string[];
  permissions: string[];
  enabled: boolean;
  installedAt: string;
  updatedAt: string;
}

export interface McpTool { name: string; description?: string }
export interface McpServer {
  id: string;
  name: string;
  transport: "http" | "stdio";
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

export interface StudioStatus {
  version: number;
  appVersion: string;
  platform: string;
  dataDir: string;
  startedAt: string;
  onboarding: StudioConfig["onboarding"];
  counts: { providers: number; routines: number; skills: number; mcpServers: number };
  features: { providerConfigured: boolean; voice: boolean; screen: boolean; guiAutomation: boolean; memory: boolean; routines: boolean; skills: boolean; mcp: boolean };
  shortcutConflicts: Array<{ keys: string; actions: string[] }>;
}

export interface DiagnosticsReport {
  generatedAt: string;
  app: { version: string; platform: string; arch: string; node: string };
  backend: { dataDir: string; uptimeSec: number };
  counts: StudioStatus["counts"];
  health: Record<string, unknown>;
  studio: StudioConfig;
  logs: { errors: string[]; startup: string[] };
}

export interface StudioSnapshot {
  config: StudioConfig;
  sections: StudioSectionMeta[];
  providers: StudioProvider[];
  routines: Routine[];
  skills: StudioSkill[];
  mcp: McpServer[];
  conflicts: Array<{ keys: string; actions: string[] }>;
  status: StudioStatus;
}

export interface StudioExport {
  format: "abxag-control-studio";
  configVersion: number;
  exportedAt: string;
  config: StudioConfig;
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error("ABxAG backend returned an invalid response.");
  }
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error || `Request failed (${res.status}).`);
  return data as T;
}

export const studioApi = {
  snapshot: () => request<StudioSnapshot>("GET", "/api/studio"),
  status: () => request<StudioStatus>("GET", "/api/studio/status"),
  updateSettings: (patch: Partial<StudioConfig> | Record<string, unknown>) => request<StudioConfig>("POST", "/api/studio/settings", patch),
  reset: (section: StudioSectionId | "all") => request<StudioConfig>("POST", "/api/studio/reset", { section }),
  exportConfig: () => request<StudioExport>("GET", "/api/studio/export"),
  importConfig: (config: unknown) => request<StudioConfig>("POST", "/api/studio/import", { config }),
  completeOnboarding: () => request<StudioConfig>("POST", "/api/studio/onboarding/complete", {}),
  diagnostics: () => request<DiagnosticsReport>("GET", "/api/studio/diagnostics"),

  addProvider: (input: ProviderInput) => request<StudioProvider>("POST", "/api/studio/providers", input),
  updateProvider: (id: string, patch: ProviderInput) => request<StudioProvider>("PATCH", `/api/studio/providers/${encodeURIComponent(id)}`, patch),
  removeProvider: (id: string) => request<{ ok: boolean }>("DELETE", `/api/studio/providers/${encodeURIComponent(id)}`),
  saveProviderKey: (id: string, apiKey: string) => request<StudioProvider>("POST", `/api/studio/providers/${encodeURIComponent(id)}/key`, { apiKey }),
  clearProviderKey: (id: string) => request<StudioProvider>("DELETE", `/api/studio/providers/${encodeURIComponent(id)}/key`),
  testProvider: (id: string) => request<ProviderTestResult>("POST", `/api/studio/providers/${encodeURIComponent(id)}/test`, {}),
  testProviderInput: (input: ProviderInput) => request<ProviderTestResult>("POST", "/api/studio/providers/test", input),
  setDefaultProvider: (id: string) => request<StudioProvider>("POST", `/api/studio/providers/${encodeURIComponent(id)}/default`, {}),

  addRoutine: (input: Record<string, unknown>) => request<Routine>("POST", "/api/studio/routines", input),
  updateRoutine: (id: string, patch: Record<string, unknown>) => request<Routine>("PATCH", `/api/studio/routines/${encodeURIComponent(id)}`, patch),
  removeRoutine: (id: string) => request<{ ok: boolean }>("DELETE", `/api/studio/routines/${encodeURIComponent(id)}`),
  runRoutine: (id: string) => request<Routine>("POST", `/api/studio/routines/${encodeURIComponent(id)}/run`, {}),
  pauseRoutine: (id: string) => request<Routine>("POST", `/api/studio/routines/${encodeURIComponent(id)}/pause`, {}),
  resumeRoutine: (id: string) => request<Routine>("POST", `/api/studio/routines/${encodeURIComponent(id)}/resume`, {}),

  addSkill: (input: Record<string, unknown>) => request<StudioSkill>("POST", "/api/studio/skills", input),
  setSkillEnabled: (id: string, enabled: boolean) => request<StudioSkill>("PATCH", `/api/studio/skills/${encodeURIComponent(id)}`, { enabled }),
  removeSkill: (id: string) => request<{ ok: boolean }>("DELETE", `/api/studio/skills/${encodeURIComponent(id)}`),

  addMcp: (input: Record<string, unknown>) => request<McpServer>("POST", "/api/studio/mcp", input),
  updateMcp: (id: string, patch: Record<string, unknown>) => request<McpServer>("PATCH", `/api/studio/mcp/${encodeURIComponent(id)}`, patch),
  removeMcp: (id: string) => request<{ ok: boolean }>("DELETE", `/api/studio/mcp/${encodeURIComponent(id)}`),
  testMcp: (id: string) => request<ProviderTestResult & { tools?: McpTool[] }>("POST", `/api/studio/mcp/${encodeURIComponent(id)}/test`, {}),
  testMcpInput: (input: Record<string, unknown>) => request<ProviderTestResult & { tools?: McpTool[] }>("POST", "/api/studio/mcp/test", input),
  setMcpEnabled: (id: string, enabled: boolean) => request<McpServer>("POST", `/api/studio/mcp/${encodeURIComponent(id)}/enabled`, { enabled }),
  approveMcpTools: (id: string, tools: string[]) => request<McpServer>("POST", `/api/studio/mcp/${encodeURIComponent(id)}/approve`, { tools }),
};
