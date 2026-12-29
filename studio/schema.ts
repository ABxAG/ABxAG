/**
 * ABxAG Control Studio — versioned configuration schema.
 *
 * Every user-facing toggle from the Roamies feature-parity PRD lives here so
 * the GUI (Settings → Control Studio) is the single place to configure the
 * assistant. Nothing in this file can hold a secret: credentials are stored
 * separately in the OS-protected SecretStore (see providers.ts).
 *
 * `normalizeStudioConfig` is intentionally forgiving: unknown keys are dropped,
 * values are clamped, and any partial/stale document is merged over defaults,
 * so an older file always loads after an upgrade.
 */
import { redact } from "../shared/redact";

export const STUDIO_VERSION = 1 as const;

export type StudioTheme = "system" | "dark" | "light";

export interface StudioConfig {
  version: 1;
  onboarding: {
    completed: boolean;
    wizardStep: number;
    language: "en" | "bn";
    appearance: StudioTheme;
  };
  assistant: {
    enabled: boolean;
    startupBehavior: "manual" | "startup";
    alwaysOnTop: boolean;
    compact: boolean;
    animations: boolean;
    reducedMotion: boolean;
  };
  ai: {
    defaultProviderId: string | null;
    defaultModel: string;
    visionModel: string;
    backgroundModel: string;
    fallbackEnabled: boolean;
    localOnly: boolean;
    timeoutMs: number;
    retries: number;
  };
  voice: {
    enabled: boolean;
    pushToTalk: boolean;
    handsFree: boolean;
    wakeWordEnabled: boolean;
    wakeWord: string;
    language: string;
    ttsProvider: "gemini" | "fish" | "voicestudio" | "system";
    ttsVoice: string;
    rate: number;
    volume: number;
    confirmBeforeSend: boolean;
  };
  screen: {
    enabled: boolean;
    captureMode: "userInitiated" | "askEachTime" | "auto";
    saveScreenshots: boolean;
    retentionDays: number;
    quality: "low" | "balanced" | "high";
    regionMode: boolean;
    ocr: boolean;
    visionModel: string;
  };
  guiAutomation: {
    enabled: boolean;
    approvalPolicy: "confirmSensitiveActions" | "confirmAll" | "confirmNever";
    maxSteps: number;
    emergencyStopEnabled: boolean;
    allowedDirectories: string[];
    allowShellCommands: boolean;
    logActions: boolean;
  };
  memory: {
    enabled: boolean;
    autoSuggest: boolean;
    requireSaveApproval: boolean;
    storageMode: "local" | "sync";
    retentionDays: number;
    syncFolder: string;
  };
  reminders: {
    enabled: boolean;
    notifications: boolean;
    sound: boolean;
    defaultSnoozeMin: number;
  };
  routines: {
    enabled: boolean;
    requireApproval: boolean;
    maxPerDay: number;
    maxRunMinutes: number;
  };
  skills: {
    enabled: boolean;
    autoLearn: boolean;
    allowRemote: boolean;
  };
  mcp: {
    enabled: boolean;
    requireApproval: boolean;
  };
  appearance: {
    theme: StudioTheme;
    companionStyle: "default" | "small" | "cursor";
    companionAnimation: boolean;
    panelPosition: "cursor" | "capsule" | "notch";
  };
  privacy: {
    analyticsEnabled: boolean;
    diagnosticUpload: "ask" | "never" | "auto";
    logRetentionDays: number;
    sendScreenshotsToCloud: boolean;
  };
  shortcuts: {
    openAssistant: string;
    startVoice: string;
    typeToAssistant: string;
    captureRegion: string;
    stopTask: string;
  };
  storage: {
    backupDir: string;
    lastBackupAt: string | null;
  };
  logs: {
    level: "error" | "warn" | "info" | "debug";
    redactSensitive: boolean;
  };
}

export const DEFAULT_STUDIO_CONFIG: StudioConfig = {
  version: STUDIO_VERSION,
  onboarding: { completed: false, wizardStep: 0, language: "en", appearance: "system" },
  assistant: {
    enabled: true,
    startupBehavior: "manual",
    alwaysOnTop: false,
    compact: false,
    animations: true,
    reducedMotion: false,
  },
  ai: {
    defaultProviderId: null,
    defaultModel: "",
    visionModel: "",
    backgroundModel: "",
    fallbackEnabled: true,
    localOnly: false,
    timeoutMs: 60_000,
    retries: 2,
  },
  voice: {
    enabled: false,
    pushToTalk: true,
    handsFree: false,
    wakeWordEnabled: false,
    wakeWord: "hey ab",
    language: "auto",
    ttsProvider: "gemini",
    ttsVoice: "Aoede",
    rate: 1,
    volume: 0.9,
    confirmBeforeSend: false,
  },
  screen: {
    enabled: false,
    captureMode: "userInitiated",
    saveScreenshots: false,
    retentionDays: 0,
    quality: "balanced",
    regionMode: true,
    ocr: false,
    visionModel: "",
  },
  guiAutomation: {
    enabled: false,
    approvalPolicy: "confirmSensitiveActions",
    maxSteps: 30,
    emergencyStopEnabled: true,
    allowedDirectories: [],
    allowShellCommands: false,
    logActions: true,
  },
  memory: {
    enabled: true,
    autoSuggest: false,
    requireSaveApproval: true,
    storageMode: "local",
    retentionDays: 365,
    syncFolder: "",
  },
  reminders: { enabled: true, notifications: true, sound: true, defaultSnoozeMin: 5 },
  routines: { enabled: false, requireApproval: true, maxPerDay: 24, maxRunMinutes: 10 },
  skills: { enabled: true, autoLearn: false, allowRemote: false },
  mcp: { enabled: false, requireApproval: true },
  appearance: {
    theme: "system",
    companionStyle: "default",
    companionAnimation: true,
    panelPosition: "cursor",
  },
  privacy: {
    analyticsEnabled: false,
    diagnosticUpload: "ask",
    logRetentionDays: 14,
    sendScreenshotsToCloud: false,
  },
  shortcuts: {
    openAssistant: "Control+Alt+Space",
    startVoice: "Control+Alt",
    typeToAssistant: "Control+Shift",
    captureRegion: "Control+Shift+A",
    stopTask: "Escape",
  },
  storage: { backupDir: "", lastBackupAt: null },
  logs: { level: "info", redactSensitive: true },
};

export type StudioSectionId =
  | "overview"
  | "ai"
  | "voice"
  | "screen"
  | "memory"
  | "reminders"
  | "skills"
  | "mcp"
  | "appearance"
  | "privacy"
  | "shortcuts"
  | "storage"
  | "logs"
  | "about";

export interface StudioSectionMeta {
  id: StudioSectionId;
  title: string;
  description: string;
}

/** The 14 Control Studio pages, in sidebar order. */
export const STUDIO_SECTIONS: readonly StudioSectionMeta[] = [
  { id: "overview", title: "Overview", description: "Feature status, setup checklist, health and quick toggles." },
  { id: "ai", title: "AI & Models", description: "Providers, credentials, models, defaults, routing and connection tests." },
  { id: "voice", title: "Voice & Speech", description: "Microphone, speech recognition, TTS voice, language and push-to-talk." },
  { id: "screen", title: "Screen & GUI Agent", description: "Capture settings, automation level, approvals and emergency stop." },
  { id: "memory", title: "Memory & Context", description: "Memory controls, review, retention, local storage and deletion." },
  { id: "reminders", title: "Reminders & Routines", description: "Reminders, schedules, routine builder, notifications and run limits." },
  { id: "skills", title: "Skills & Extensions", description: "Installed skills, permissions, updates and diagnostics." },
  { id: "mcp", title: "Connections & MCP", description: "MCP servers, external tools, connection tests and access controls." },
  { id: "appearance", title: "Appearance & Companion", description: "Theme, companion style, window behaviour and animations." },
  { id: "privacy", title: "Permissions & Privacy", description: "Microphone, screen, files, automation, network, telemetry and retention." },
  { id: "shortcuts", title: "Shortcuts & Commands", description: "Global hotkeys, quick actions, command policy and emergency stop." },
  { id: "storage", title: "Storage & Sync", description: "Data location, backups, export, import and cleanup." },
  { id: "logs", title: "Logs & Diagnostics", description: "System status, task history, redacted logs and support export." },
  { id: "about", title: "About & Updates", description: "Version, licenses, update channel and component information." },
];

// ---- normalization helpers ---------------------------------------------------------------

const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
};
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : fallback;
const text = (value: unknown, fallback: string, maxLength = 300) =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : fallback;
const shortcut = (value: unknown, fallback: string) => {
  const normalized = typeof value === "string" ? value.trim().slice(0, 40) : "";
  return /^[A-Za-z0-9+ ]{1,40}$/.test(normalized) ? normalized : fallback;
};
const dirList = (value: unknown, fallback: string[]) => {
  if (!Array.isArray(value)) return [...fallback];
  return [...new Set(value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, 260))
    .filter(Boolean))].slice(0, 20);
};
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/**
 * Merge a possibly-partial or stale document over defaults, validating every
 * field. Any version ≤ STUDIO_VERSION is accepted; unknown keys are dropped.
 */
export function normalizeStudioConfig(input: unknown, base: StudioConfig = DEFAULT_STUDIO_CONFIG): StudioConfig {
  const raw = object(input);
  const d = base;
  const on = object(raw.onboarding), a = object(raw.assistant), ai = object(raw.ai);
  const v = object(raw.voice), s = object(raw.screen), g = object(raw.guiAutomation);
  const m = object(raw.memory), r = object(raw.reminders), ro = object(raw.routines);
  const sk = object(raw.skills), mc = object(raw.mcp), ap = object(raw.appearance);
  const pr = object(raw.privacy), sc = object(raw.shortcuts), st = object(raw.storage), lg = object(raw.logs);

  return {
    version: STUDIO_VERSION,
    onboarding: {
      completed: bool(on.completed, d.onboarding.completed),
      wizardStep: Math.round(clamp(on.wizardStep, 0, 10, d.onboarding.wizardStep)),
      language: oneOf(on.language, ["en", "bn"] as const, d.onboarding.language),
      appearance: oneOf(on.appearance, ["system", "dark", "light"] as const, d.onboarding.appearance),
    },
    assistant: {
      enabled: bool(a.enabled, d.assistant.enabled),
      startupBehavior: oneOf(a.startupBehavior, ["manual", "startup"] as const, d.assistant.startupBehavior),
      alwaysOnTop: bool(a.alwaysOnTop, d.assistant.alwaysOnTop),
      compact: bool(a.compact, d.assistant.compact),
      animations: bool(a.animations, d.assistant.animations),
      reducedMotion: bool(a.reducedMotion, d.assistant.reducedMotion),
    },
    ai: {
      defaultProviderId: typeof ai.defaultProviderId === "string" && /^[a-z0-9_-]{1,64}$/i.test(ai.defaultProviderId)
        ? ai.defaultProviderId : ai.defaultProviderId === null ? null : d.ai.defaultProviderId,
      defaultModel: text(ai.defaultModel, d.ai.defaultModel, 120),
      visionModel: text(ai.visionModel, d.ai.visionModel, 120),
      backgroundModel: text(ai.backgroundModel, d.ai.backgroundModel, 120),
      fallbackEnabled: bool(ai.fallbackEnabled, d.ai.fallbackEnabled),
      localOnly: bool(ai.localOnly, d.ai.localOnly),
      timeoutMs: Math.round(clamp(ai.timeoutMs, 5_000, 300_000, d.ai.timeoutMs)),
      retries: Math.round(clamp(ai.retries, 0, 5, d.ai.retries)),
    },
    voice: {
      enabled: bool(v.enabled, d.voice.enabled),
      pushToTalk: bool(v.pushToTalk, d.voice.pushToTalk),
      handsFree: bool(v.handsFree, d.voice.handsFree),
      wakeWordEnabled: bool(v.wakeWordEnabled, d.voice.wakeWordEnabled),
      wakeWord: text(v.wakeWord, d.voice.wakeWord, 60) || d.voice.wakeWord,
      language: text(v.language, d.voice.language, 24) || d.voice.language,
      ttsProvider: oneOf(v.ttsProvider, ["gemini", "fish", "voicestudio", "system"] as const, d.voice.ttsProvider),
      ttsVoice: text(v.ttsVoice, d.voice.ttsVoice, 40) || d.voice.ttsVoice,
      rate: clamp(v.rate, 0.5, 2, d.voice.rate),
      volume: clamp(v.volume, 0, 1, d.voice.volume),
      confirmBeforeSend: bool(v.confirmBeforeSend, d.voice.confirmBeforeSend),
    },
    screen: {
      enabled: bool(s.enabled, d.screen.enabled),
      captureMode: oneOf(s.captureMode, ["userInitiated", "askEachTime", "auto"] as const, d.screen.captureMode),
      saveScreenshots: bool(s.saveScreenshots, d.screen.saveScreenshots),
      retentionDays: Math.round(clamp(s.retentionDays, 0, 90, d.screen.retentionDays)),
      quality: oneOf(s.quality, ["low", "balanced", "high"] as const, d.screen.quality),
      regionMode: bool(s.regionMode, d.screen.regionMode),
      ocr: bool(s.ocr, d.screen.ocr),
      visionModel: text(s.visionModel, d.screen.visionModel, 120),
    },
    guiAutomation: {
      enabled: bool(g.enabled, d.guiAutomation.enabled),
      approvalPolicy: oneOf(g.approvalPolicy, ["confirmSensitiveActions", "confirmAll", "confirmNever"] as const, d.guiAutomation.approvalPolicy),
      maxSteps: Math.round(clamp(g.maxSteps, 1, 80, d.guiAutomation.maxSteps)),
      emergencyStopEnabled: bool(g.emergencyStopEnabled, d.guiAutomation.emergencyStopEnabled),
      allowedDirectories: dirList(g.allowedDirectories, d.guiAutomation.allowedDirectories),
      allowShellCommands: bool(g.allowShellCommands, d.guiAutomation.allowShellCommands),
      logActions: bool(g.logActions, d.guiAutomation.logActions),
    },
    memory: {
      enabled: bool(m.enabled, d.memory.enabled),
      autoSuggest: bool(m.autoSuggest, d.memory.autoSuggest),
      requireSaveApproval: bool(m.requireSaveApproval, d.memory.requireSaveApproval),
      storageMode: oneOf(m.storageMode, ["local", "sync"] as const, d.memory.storageMode),
      retentionDays: Math.round(clamp(m.retentionDays, 0, 3650, d.memory.retentionDays)),
      syncFolder: text(m.syncFolder, d.memory.syncFolder, 400),
    },
    reminders: {
      enabled: bool(r.enabled, d.reminders.enabled),
      notifications: bool(r.notifications, d.reminders.notifications),
      sound: bool(r.sound, d.reminders.sound),
      defaultSnoozeMin: Math.round(clamp(r.defaultSnoozeMin, 1, 120, d.reminders.defaultSnoozeMin)),
    },
    routines: {
      enabled: bool(ro.enabled, d.routines.enabled),
      requireApproval: bool(ro.requireApproval, d.routines.requireApproval),
      maxPerDay: Math.round(clamp(ro.maxPerDay, 1, 200, d.routines.maxPerDay)),
      maxRunMinutes: Math.round(clamp(ro.maxRunMinutes, 1, 240, d.routines.maxRunMinutes)),
    },
    skills: {
      enabled: bool(sk.enabled, d.skills.enabled),
      autoLearn: bool(sk.autoLearn, d.skills.autoLearn),
      allowRemote: bool(sk.allowRemote, d.skills.allowRemote),
    },
    mcp: {
      enabled: bool(mc.enabled, d.mcp.enabled),
      requireApproval: bool(mc.requireApproval, d.mcp.requireApproval),
    },
    appearance: {
      theme: oneOf(ap.theme, ["system", "dark", "light"] as const, d.appearance.theme),
      companionStyle: oneOf(ap.companionStyle, ["default", "small", "cursor"] as const, d.appearance.companionStyle),
      companionAnimation: bool(ap.companionAnimation, d.appearance.companionAnimation),
      panelPosition: oneOf(ap.panelPosition, ["cursor", "capsule", "notch"] as const, d.appearance.panelPosition),
    },
    privacy: {
      analyticsEnabled: bool(pr.analyticsEnabled, d.privacy.analyticsEnabled),
      diagnosticUpload: oneOf(pr.diagnosticUpload, ["ask", "never", "auto"] as const, d.privacy.diagnosticUpload),
      logRetentionDays: Math.round(clamp(pr.logRetentionDays, 1, 365, d.privacy.logRetentionDays)),
      sendScreenshotsToCloud: bool(pr.sendScreenshotsToCloud, d.privacy.sendScreenshotsToCloud),
    },
    shortcuts: {
      openAssistant: shortcut(sc.openAssistant, d.shortcuts.openAssistant),
      startVoice: shortcut(sc.startVoice, d.shortcuts.startVoice),
      typeToAssistant: shortcut(sc.typeToAssistant, d.shortcuts.typeToAssistant),
      captureRegion: shortcut(sc.captureRegion, d.shortcuts.captureRegion),
      stopTask: shortcut(sc.stopTask, d.shortcuts.stopTask),
    },
    storage: {
      backupDir: text(st.backupDir, d.storage.backupDir, 400),
      lastBackupAt: typeof st.lastBackupAt === "string" ? st.lastBackupAt.slice(0, 40) : st.lastBackupAt === null ? null : d.storage.lastBackupAt,
    },
    logs: {
      level: oneOf(lg.level, ["error", "warn", "info", "debug"] as const, d.logs.level),
      redactSensitive: bool(lg.redactSensitive, d.logs.redactSensitive),
    },
  };
}

/** Deep-merge a partial patch (raw object) into a config and normalize. */
export function patchStudioConfig(base: StudioConfig, patch: unknown): StudioConfig {
  const raw = object(patch);
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(raw)) {
    if (value && typeof value === "object" && !Array.isArray(value) && (base as unknown as Record<string, unknown>)[key] && typeof (base as unknown as Record<string, unknown>)[key] === "object") {
      merged[key] = { ...((base as unknown as Record<string, unknown>)[key] as Record<string, unknown>), ...(value as Record<string, unknown>) };
    } else {
      merged[key] = value;
    }
  }
  return normalizeStudioConfig(merged, base);
}

const SHORTCUT_KEYS = ["openAssistant", "startVoice", "typeToAssistant", "captureRegion", "stopTask"] as const;

/** Find conflicting shortcut bindings (two actions sharing the same keys). */
export function findShortcutConflicts(shortcuts: StudioConfig["shortcuts"]): Array<{ keys: string; actions: string[] }> {
  const byKey = new Map<string, string[]>();
  for (const key of SHORTCUT_KEYS) {
    const value = shortcuts[key].trim().toLowerCase();
    if (!value) continue;
    byKey.set(value, [...(byKey.get(value) || []), key]);
  }
  const conflicts: Array<{ keys: string; actions: string[] }> = [];
  for (const [keys, actions] of byKey) if (actions.length > 1) conflicts.push({ keys, actions });
  return conflicts;
}

export interface StudioExport {
  format: "abxag-control-studio";
  configVersion: number;
  exportedAt: string;
  /** Redacted copy — never contains credentials (none live in the config). */
  config: StudioConfig;
}

export function exportStudioConfig(config: StudioConfig, now = new Date().toISOString()): StudioExport {
  return {
    format: "abxag-control-studio",
    configVersion: STUDIO_VERSION,
    exportedAt: now,
    config: redact(config) as StudioConfig,
  };
}

/** Accept either a bare config object or a StudioExport payload from import. */
export function importStudioConfig(input: unknown): StudioConfig {
  const raw = object(input);
  if (raw.format === "abxag-control-studio" && raw.config && typeof raw.config === "object") {
    return normalizeStudioConfig(raw.config);
  }
  if (raw.config && typeof raw.config === "object" && !raw.ai && !raw.voice) {
    return normalizeStudioConfig(raw.config);
  }
  return normalizeStudioConfig(raw);
}
