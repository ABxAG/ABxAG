/**
 * ABxAG Control Studio — the 14-section settings center.
 *
 * Rendered inside the Settings overlay when the "Control Studio" section is
 * selected. Everything talks to `/api/studio/*` (studio/index.ts); provider
 * API keys and MCP environment values are write-only (masked, never read back).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Activity, AlertTriangle, Bell, Brain, Check, Database, Download, Eye, FileText, Info, Keyboard,
  KeyRound, Loader2, Lock, Mic, Monitor, Pause, Play, Plug, Plus, Power, RefreshCw, Search, Server,
  Settings, ShieldCheck, SlidersHorizontal, Sparkles, Trash2, Upload, Volume2, Wrench, X,
} from "lucide-react";
import {
  studioApi,
  type DiagnosticsReport, type McpServer, type ProviderInput, type ProviderTestResult,
  type Routine, type StudioConfig, type StudioProvider, type StudioSectionId, type StudioSectionMeta,
  type StudioSkill, type StudioSnapshot,
} from "../../lib/studioApi";

const SECTION_ICONS: Record<StudioSectionId, typeof Power> = {
  overview: Activity,
  ai: Brain,
  voice: Mic,
  screen: Monitor,
  memory: Database,
  reminders: Bell,
  skills: Wrench,
  mcp: Plug,
  appearance: Sparkles,
  privacy: ShieldCheck,
  shortcuts: Keyboard,
  storage: Database,
  logs: FileText,
  about: Info,
};

const FALLBACK_SECTIONS: StudioSectionMeta[] = [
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

// ---- primitives ------------------------------------------------------------------------

function Panel({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div>
        <h4 className="text-[10px] font-mono uppercase tracking-widest text-slate-400">{title}</h4>
        {hint && <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>}
      </div>
      <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-white/[0.03]">{children}</div>
    </section>
  );
}

function Row({ label, description, children }: { label: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <div className="text-xs text-slate-100">{label}</div>
        {description && <div className="mt-0.5 text-[11px] leading-snug text-slate-500">{description}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`h-5 w-10 rounded-full p-0.5 transition-colors duration-200 cursor-pointer ${checked ? "bg-cyan-500" : "bg-white/10"}`}>
      <div className={`h-4 w-4 transform rounded-full bg-white shadow-md transition duration-200 ${checked ? "translate-x-5" : "translate-x-0"}`} />
    </button>
  );
}

function ToggleRow({ label, description, checked, onChange }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <Row label={label} description={description}><Toggle checked={checked} onChange={onChange} label={label} /></Row>;
}

const inputClass = "rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-cyan-400/50";

function TextRow({ label, description, value, onChange, placeholder, type = "text", width = "w-56" }: {
  key?: string | number; label: string; description?: string; value: string | number; onChange: (v: string) => void; placeholder?: string; type?: string; width?: string;
}) {
  return (
    <Row label={label} description={description}>
      <input type={type} aria-label={label} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)}
        className={`${inputClass} ${width}`} />
    </Row>
  );
}

function SelectRow<T extends string>({ label, description, value, options, onChange }: {
  label: string; description?: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void;
}) {
  return (
    <Row label={label} description={description}>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)} className={`${inputClass} cursor-pointer`}>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
    </Row>
  );
}

function NumberRow({ label, description, value, min, max, step = 1, onChange, unit }: {
  label: string; description?: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string;
}) {
  return (
    <Row label={label} description={description}>
      <div className="flex items-center gap-1.5">
        <input type="number" aria-label={label} value={value} min={min} max={max} step={step}
          onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n))); }}
          className={`${inputClass} w-24`} />
        {unit && <span className="text-[11px] text-slate-500">{unit}</span>}
      </div>
    </Row>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="flex items-start gap-1.5 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2 text-[11px] leading-snug text-slate-500">
    <Info size={12} className="mt-0.5 shrink-0" /><span>{children}</span>
  </p>;
}

function Badge({ tone, children }: { key?: string | number; tone: "ok" | "warn" | "bad" | "muted"; children: ReactNode }) {
  const cls = tone === "ok" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
    : tone === "warn" ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
    : tone === "bad" ? "border-rose-400/30 bg-rose-400/10 text-rose-200"
    : "border-white/10 bg-white/5 text-slate-300";
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${cls}`}>{children}</span>;
}

function tinyBtn(extra = "") {
  return `inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${extra}`;
}

const primaryBtn = "inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/20 px-3 py-1.5 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer";

// ---- main component --------------------------------------------------------------------

export interface ControlStudioProps {
  onClose: () => void;
}

export function ControlStudio({ onClose }: ControlStudioProps) {
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [section, setSection] = useState<StudioSectionId>("overview");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const mounted = useRef(true);

  const flash = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => { if (mounted.current) setToast((current) => current === message ? null : current); }, 2600);
  }, []);

  const reload = useCallback(async () => {
    try {
      const next = await studioApi.snapshot();
      if (mounted.current) setSnapshot(next);
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => { mounted.current = false; };
  }, [reload]);

  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [onClose]);

  const sections = snapshot?.sections?.length ? snapshot.sections : FALLBACK_SECTIONS;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sections;
    return sections.filter((item) => `${item.title} ${item.description}`.toLowerCase().includes(q));
  }, [sections, query]);
  const activeMeta = sections.find((item) => item.id === section) || FALLBACK_SECTIONS[0];

  const run = useCallback(async (task: () => Promise<unknown>, success?: string | ((result: unknown) => string)) => {
    setBusy(true);
    setError(null);
    try {
      const result = await task();
      if (success) flash(typeof success === "function" ? success(result) : success);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [flash]);

  const patchConfig = useCallback(async (patch: Record<string, unknown>) => {
    setError(null);
    try {
      const config = await studioApi.updateSettings(patch);
      setSnapshot((current) => {
        if (!current) return current;
        const providers = current.providers;
        return {
          ...current,
          config,
          status: {
            ...current.status,
            onboarding: config.onboarding,
            features: {
              ...current.status.features,
              voice: config.voice.enabled,
              screen: config.screen.enabled,
              guiAutomation: config.guiAutomation.enabled,
              memory: config.memory.enabled,
              routines: config.routines.enabled,
              skills: config.skills.enabled,
              mcp: config.mcp.enabled,
            },
          },
          conflicts: conflictList(config.shortcuts),
          providers,
        };
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    }
  }, []);

  // The portal escapes the Settings dialog's transformed container so the
  // studio really covers the whole window instead of only the side panel.
  const overlay = (node: ReactNode) => createPortal(node, document.body);

  if (!snapshot) {
    return overlay(
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 backdrop-blur-xl" role="dialog" aria-modal="true" aria-label="ABxAG Control Studio">
        <div className="flex flex-col items-center gap-3 text-slate-400">
          {error ? <AlertTriangle size={22} className="text-rose-300" /> : <Loader2 size={22} className="animate-spin" />}
          <p className="text-xs">{error || "Loading Control Studio…"}</p>
          {error && <>
            <button type="button" className={tinyBtn()} onClick={() => { setError(null); void reload(); }}><RefreshCw size={12} /> Retry</button>
            <button type="button" className={tinyBtn()} onClick={onClose}>Close</button>
          </>}
        </div>
      </div>,
    );
  }

  const { config, providers, routines, skills, mcp, status } = snapshot;

  return overlay(
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#020206]/97 backdrop-blur-2xl" role="dialog" aria-modal="true" aria-label="ABxAG Control Studio">
      {/* header */}
      <header className="flex items-center gap-3 border-b border-white/10 px-5 py-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/10 text-cyan-200">
          <SlidersHorizontal size={16} />
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-base font-medium tracking-tight text-white">ABxAG Control Studio</h2>
          <p className="text-[10px] text-slate-500">Everything ABxAG can do — configured safely in one place.</p>
        </div>
        <div className="relative ml-auto hidden w-56 md:block">
          <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search settings…" aria-label="Search Control Studio"
            className="w-full rounded-lg border border-white/10 bg-black/40 py-1.5 pl-7 pr-2 text-[11px] text-white outline-none placeholder:text-slate-600 focus:border-cyan-400/50" />
        </div>
        <button type="button" className={tinyBtn()} onClick={() => run(reload)} disabled={busy} title="Reload">
          <RefreshCw size={12} className={busy ? "animate-spin" : ""} />
        </button>
        <button type="button" onClick={onClose} aria-label="Close Control Studio" className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer">
          <X size={16} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* sidebar */}
        <nav aria-label="Control Studio sections" className="w-44 shrink-0 space-y-0.5 overflow-y-auto border-r border-white/5 p-2.5 sm:w-52">
          {filtered.map((item) => {
            const Icon = SECTION_ICONS[item.id] || Settings;
            const active = section === item.id;
            return (
              <button key={item.id} type="button" onClick={() => setSection(item.id)} aria-current={active ? "page" : undefined}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] transition cursor-pointer ${active ? "bg-cyan-500/15 text-cyan-100" : "text-slate-400 hover:bg-white/5 hover:text-slate-200"}`}>
                <Icon size={13} className={active ? "text-cyan-200" : ""} />
                <span className="truncate">{item.title}</span>
              </button>
            );
          })}
          {filtered.length === 0 && <p className="px-2 py-3 text-[11px] text-slate-500">No section matches “{query}”.</p>}
        </nav>

        {/* content */}
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-4xl space-y-5 p-5">
            <div>
              <h3 className="text-sm font-medium text-white">{activeMeta.title}</h3>
              <p className="mt-0.5 text-[11px] text-slate-500">{activeMeta.description}</p>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span className="min-w-0 flex-1 break-words">{error}</span>
                <button type="button" onClick={() => setError(null)} aria-label="Dismiss error" className="cursor-pointer"><X size={12} /></button>
              </div>
            )}

            {section === "overview" && <OverviewSection snapshot={snapshot} status={status} busy={busy} run={run} patchConfig={patchConfig} go={setSection} />}
            {section === "ai" && <AiSection config={config} providers={providers} busy={busy} run={run} patchConfig={patchConfig} reload={reload} />}
            {section === "voice" && <VoiceSection config={config} patchConfig={patchConfig} />}
            {section === "screen" && <ScreenSection config={config} patchConfig={patchConfig} />}
            {section === "memory" && <MemorySection config={config} busy={busy} patchConfig={patchConfig} run={run} />}
            {section === "reminders" && <RemindersSection config={config} routines={routines} busy={busy} run={run} patchConfig={patchConfig} reload={reload} />}
            {section === "skills" && <SkillsSection config={config} skills={skills} busy={busy} run={run} patchConfig={patchConfig} reload={reload} />}
            {section === "mcp" && <McpSection config={config} servers={mcp} busy={busy} run={run} patchConfig={patchConfig} reload={reload} />}
            {section === "appearance" && <AppearanceSection config={config} patchConfig={patchConfig} />}
            {section === "privacy" && <PrivacySection config={config} patchConfig={patchConfig} />}
            {section === "shortcuts" && <ShortcutsSection config={config} conflicts={snapshot.conflicts} busy={busy} patchConfig={patchConfig} run={run} reload={reload} />}
            {section === "storage" && <StorageSection config={config} snapshot={snapshot} busy={busy} patchConfig={patchConfig} run={run} reload={reload} />}
            {section === "logs" && <LogsSection snapshot={snapshot} busy={busy} run={run} />}
            {section === "about" && <AboutSection snapshot={snapshot} />}
          </div>
        </main>
      </div>

      {toast && (
        <div className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-4 py-1.5 text-[11px] text-emerald-100 shadow-lg backdrop-blur">
          {toast}
        </div>
      )}
    </div>,
  );
}

function conflictList(shortcuts: StudioConfig["shortcuts"]) {
  const keys = Object.keys(shortcuts) as Array<keyof StudioConfig["shortcuts"]>;
  const byKey = new Map<string, string[]>();
  for (const key of keys) {
    const value = shortcuts[key].trim().toLowerCase();
    if (!value) continue;
    byKey.set(value, [...(byKey.get(value) || []), key]);
  }
  const out: Array<{ keys: string; actions: string[] }> = [];
  for (const [value, actions] of byKey) if (actions.length > 1) out.push({ keys: value, actions });
  return out;
}

// ---- Overview --------------------------------------------------------------------------

function OverviewSection({ snapshot, status, busy, run, patchConfig, go }: {
  snapshot: StudioSnapshot; status: StudioSnapshot["status"]; busy: boolean;
  run: (task: () => Promise<unknown>, success?: string) => Promise<void>;
  patchConfig: (patch: Record<string, unknown>) => Promise<void>;
  go: (id: StudioSectionId) => void;
}) {
  const config = snapshot.config;
  const checklist: Array<{ label: string; done: boolean; section: StudioSectionId }> = [
    { label: "Add an AI provider", done: status.counts.providers > 0, section: "ai" },
    { label: "Choose default model", done: Boolean(config.ai.defaultModel || snapshot.providers.some((p) => p.isDefault && p.model)), section: "ai" },
    { label: "Review permissions & privacy", done: config.onboarding.completed, section: "privacy" },
    { label: "Voice (optional, off by default)", done: config.voice.enabled, section: "voice" },
    { label: "Screen & GUI agent (off by default)", done: config.guiAutomation.enabled, section: "screen" },
  ];
  const features: Array<[string, boolean, StudioSectionId]> = [
    ["Voice", status.features.voice, "voice"],
    ["Screen", status.features.screen, "screen"],
    ["GUI automation", status.features.guiAutomation, "screen"],
    ["Memory", status.features.memory, "memory"],
    ["Routines", status.features.routines, "reminders"],
    ["Skills", status.features.skills, "skills"],
    ["MCP", status.features.mcp, "mcp"],
  ];
  return (
    <>
      {!config.onboarding.completed && (
        <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-cyan-100"><Sparkles size={14} /> Welcome to Control Studio</div>
          <p className="mt-1 text-[11px] leading-snug text-cyan-100/70">
            ABxAG works out of the box with your Gemini key. Everything else — additional providers, voice, screen
            understanding, GUI automation, routines, skills and MCP connections — is off until you enable it here.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={primaryBtn} onClick={() => go("ai")}><KeyRound size={12} /> Set up AI provider</button>
            <button type="button" className={tinyBtn()} disabled={busy}
              onClick={() => run(() => patchConfig({ onboarding: { completed: true, wizardStep: 10 } }), "Setup completed")}>
              <Check size={12} /> Mark setup complete
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="text-[10px] uppercase tracking-widest text-slate-500">App version</div>
          <div className="mt-1 text-sm text-white">v{status.appVersion}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="text-[10px] uppercase tracking-widest text-slate-500">Providers</div>
          <div className="mt-1 text-sm text-white">{status.counts.providers}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="text-[10px] uppercase tracking-widest text-slate-500">Routines</div>
          <div className="mt-1 text-sm text-white">{status.counts.routines}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="text-[10px] uppercase tracking-widest text-slate-500">Skills · MCP</div>
          <div className="mt-1 text-sm text-white">{status.counts.skills} · {status.counts.mcpServers}</div>
        </div>
      </div>

      <Panel title="Setup checklist" hint="Click a line to open its section.">
        {checklist.map((item) => (
          <button key={item.label} type="button" onClick={() => go(item.section)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-white/[0.03] cursor-pointer">
            <span className="text-xs text-slate-200">{item.label}</span>
            {item.done ? <Badge tone="ok"><Check size={10} /> Done</Badge> : <Badge tone="warn">To do</Badge>}
          </button>
        ))}
      </Panel>

      <Panel title="Quick toggles" hint="Main feature switches. Safe defaults keep everything off until chosen.">
        <ToggleRow label="Voice & speech" description="Microphone, wake word and spoken replies." checked={config.voice.enabled}
          onChange={(v) => void patchConfig({ voice: { enabled: v } })} />
        <ToggleRow label="Screen capture" description="Let ABxAG see your screen when asked." checked={config.screen.enabled}
          onChange={(v) => void patchConfig({ screen: { enabled: v } })} />
        <ToggleRow label="GUI automation" description="Master switch for controlling your PC's apps." checked={config.guiAutomation.enabled}
          onChange={(v) => void patchConfig({ guiAutomation: { enabled: v } })} />
        <ToggleRow label="Memory" description="Remember useful facts across chats." checked={config.memory.enabled}
          onChange={(v) => void patchConfig({ memory: { enabled: v } })} />
        <ToggleRow label="Routines (scheduled agents)" checked={config.routines.enabled}
          onChange={(v) => void patchConfig({ routines: { enabled: v } })} />
        <ToggleRow label="MCP connections" description="Allow approved external tool servers." checked={config.mcp.enabled}
          onChange={(v) => void patchConfig({ mcp: { enabled: v } })} />
      </Panel>

      <Panel title="Feature status">
        <div className="flex flex-wrap gap-2 px-4 py-3">
          {features.map(([label, on]) => (
            <Badge key={label} tone={on ? "ok" : "muted"}>{on ? <Check size={10} /> : <X size={10} />} {label}</Badge>
          ))}
          <Badge tone={status.features.providerConfigured ? "ok" : "warn"}>
            {status.features.providerConfigured ? "AI provider ready" : "AI provider not configured"}
          </Badge>
        </div>
      </Panel>

      {snapshot.conflicts.length > 0 && (
        <Note>Shortcut conflicts detected: {snapshot.conflicts.map((c) => `${c.keys} (${c.actions.join(", ")})`).join("; ")}.</Note>
      )}
    </>
  );
}

// ---- AI & Models -----------------------------------------------------------------------

const KIND_OPTIONS: Array<[StudioProvider["kind"], string]> = [
  ["openai", "OpenAI (or OpenAI-compatible)"],
  ["anthropic", "Anthropic"],
  ["gemini", "Google Gemini"],
  ["ollama", "Ollama (local)"],
  ["lmstudio", "LM Studio (local)"],
  ["custom", "Custom endpoint"],
];

const DEFAULT_URLS: Record<StudioProvider["kind"], string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  gemini: "https://generativelanguage.googleapis.com",
  ollama: "http://127.0.0.1:11434",
  lmstudio: "http://127.0.0.1:1234/v1",
  custom: "http://127.0.0.1:8080/v1",
};

function ProviderCard({ provider, busy, run, reload }: {
  key?: string | number;
  provider: StudioProvider; busy: boolean;
  run: (task: () => Promise<unknown>, success?: string) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [key, setKey] = useState("");
  const [test, setTest] = useState<ProviderTestResult | null>(null);
  const [model, setModel] = useState(provider.model);
  useEffect(() => { setModel(provider.model); }, [provider.model]);
  const last = test || provider.lastTest;

  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-white">{provider.name}</span>
        <Badge tone="muted">{provider.kind}</Badge>
        {provider.isDefault && <Badge tone="ok">Default</Badge>}
        {provider.hasKey && <Badge tone="ok"><KeyRound size={10} /> Key saved</Badge>}
        {provider.vision && <Badge tone="muted">Vision</Badge>}
        {!provider.enabled && <Badge tone="warn">Disabled</Badge>}
      </div>
      <div className="text-[11px] text-slate-500 break-all">{provider.baseUrl}</div>

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-[11px] text-slate-400">
          <span className="w-14 shrink-0">Model</span>
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. gpt-4o-mini" className={`${inputClass} flex-1 min-w-0`} />
          <button type="button" className={tinyBtn()} disabled={busy || model === provider.model}
            onClick={() => run(async () => { await studioApi.updateProvider(provider.id, { model }); await reload(); }, "Model saved")}>Save</button>
        </label>
        <label className="flex items-center gap-2 text-[11px] text-slate-400">
          <span className="w-14 shrink-0">API key</span>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={provider.hasKey ? "•••••••• (saved)" : "Paste key"}
            autoComplete="off" className={`${inputClass} flex-1 min-w-0`} />
          <button type="button" className={tinyBtn()} disabled={busy || !key.trim()}
            onClick={() => run(async () => { await studioApi.saveProviderKey(provider.id, key.trim()); setKey(""); await reload(); }, "API key saved securely")}>Save</button>
        </label>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={tinyBtn()} disabled={busy}
          onClick={() => run(async () => { const result = await studioApi.testProvider(provider.id); setTest(result); await reload(); }, undefined)}>
          <Activity size={12} /> Test connection
        </button>
        <button type="button" className={tinyBtn()} disabled={busy || provider.isDefault}
          onClick={() => run(async () => { await studioApi.setDefaultProvider(provider.id); await reload(); }, "Default provider updated")}>
          <Check size={12} /> Make default
        </button>
        <button type="button" className={tinyBtn()} disabled={busy}
          onClick={() => run(async () => { await studioApi.updateProvider(provider.id, { enabled: !provider.enabled }); await reload(); }, provider.enabled ? "Provider disabled" : "Provider enabled")}>
          <Power size={12} /> {provider.enabled ? "Disable" : "Enable"}
        </button>
        {provider.hasKey && (
          <button type="button" className={tinyBtn()} disabled={busy}
            onClick={() => run(async () => { await studioApi.clearProviderKey(provider.id); await reload(); }, "API key removed")}>
            <Lock size={12} /> Remove key
          </button>
        )}
        <button type="button" className={tinyBtn("text-rose-200 hover:bg-rose-500/10")} disabled={busy}
          onClick={() => run(async () => { await studioApi.removeProvider(provider.id); await reload(); }, "Provider removed")}>
          <Trash2 size={12} /> Remove
        </button>
      </div>

      {last && (
        <div className={`flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${last.ok ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200" : "border-rose-400/25 bg-rose-400/10 text-rose-200"}`}>
          {last.ok ? <Check size={12} className="mt-0.5 shrink-0" /> : <AlertTriangle size={12} className="mt-0.5 shrink-0" />}
          <span className="min-w-0 break-words">{last.message} <span className="text-slate-400">({last.latencyMs} ms)</span></span>
        </div>
      )}
    </div>
  );
}

function AiSection({ config, providers, busy, run, patchConfig, reload }: {
  config: StudioConfig; providers: StudioProvider[]; busy: boolean;
  run: (task: () => Promise<unknown>, success?: string) => Promise<void>;
  patchConfig: (patch: Record<string, unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [form, setForm] = useState<ProviderInput>({ kind: "openai", name: "", baseUrl: DEFAULT_URLS.openai, model: "", apiKey: "" });
  const [testResult, setTestResult] = useState<ProviderTestResult | null>(null);
  const set = (patch: Partial<ProviderInput>) => setForm((current) => ({ ...current, ...patch }));

  const addProvider = async () => {
    await studioApi.addProvider({ ...form, name: form.name?.trim() || `${form.kind} provider` });
    setForm({ kind: form.kind, name: "", baseUrl: DEFAULT_URLS[form.kind || "openai"], model: "", apiKey: "" });
    setTestResult(null);
    await reload();
  };

  return (
    <>
      <Panel title="Default behaviour" hint="Applies to routines and background work.">
        <TextRow label="Default model" description="Model name used when a request doesn't pick one." value={config.ai.defaultModel}
          onChange={(v) => void patchConfig({ ai: { defaultModel: v } })} placeholder="e.g. gemini-2.5-flash" />
        <TextRow label="Vision model" description="Used for screen understanding when set." value={config.ai.visionModel}
          onChange={(v) => void patchConfig({ ai: { visionModel: v } })} placeholder="Optional" />
        <TextRow label="Background model" description="Cheaper model for routines and summaries." value={config.ai.backgroundModel}
          onChange={(v) => void patchConfig({ ai: { backgroundModel: v } })} placeholder="Optional" />
        <ToggleRow label="Allow fallback model" description="Use another configured model if the chosen one fails." checked={config.ai.fallbackEnabled}
          onChange={(v) => void patchConfig({ ai: { fallbackEnabled: v } })} />
        <ToggleRow label="Local models only" description="Never send requests to cloud providers." checked={config.ai.localOnly}
          onChange={(v) => void patchConfig({ ai: { localOnly: v } })} />
        <NumberRow label="Request timeout" value={config.ai.timeoutMs} min={5000} max={300000} step={1000} unit="ms"
          onChange={(v) => void patchConfig({ ai: { timeoutMs: v } })} />
        <NumberRow label="Retries" description="Retry failed requests this many times." value={config.ai.retries} min={0} max={5}
          onChange={(v) => void patchConfig({ ai: { retries: v } })} />
      </Panel>

      <div className="space-y-2">
        <h4 className="text-[10px] font-mono uppercase tracking-widest text-slate-400">Configured providers</h4>
        {providers.length === 0 && <Note>No studio providers yet. ABxAG's built-in Gemini setup keeps working — add providers here to add or switch models.</Note>}
        {providers.map((provider) => <ProviderCard key={provider.id} provider={provider} busy={busy} run={run} reload={reload} />)}
      </div>

      <Panel title="Add a provider" hint="API keys are stored in the OS-protected SecretStore (DPAPI on Windows) and never shown again.">
        <div className="space-y-3 p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              Kind
              <select value={form.kind} onChange={(e) => { const kind = e.target.value as StudioProvider["kind"]; set({ kind, baseUrl: DEFAULT_URLS[kind] }); }}
                className={`${inputClass} cursor-pointer`}>
                {KIND_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              Display name
              <input value={form.name || ""} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Work OpenAI" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500 sm:col-span-2">
              Base URL
              <input value={form.baseUrl || ""} onChange={(e) => set({ baseUrl: e.target.value })} placeholder={DEFAULT_URLS[form.kind || "openai"]} className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              Default model (optional)
              <input value={form.model || ""} onChange={(e) => set({ model: e.target.value })} placeholder="e.g. llama3.1" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              API key {(form.kind === "ollama" || form.kind === "lmstudio") && <span className="normal-case tracking-normal">(usually not needed)</span>}
              <input type="password" value={form.apiKey || ""} onChange={(e) => set({ apiKey: e.target.value })} placeholder="Paste key — saved encrypted"
                autoComplete="off" className={inputClass} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryBtn} disabled={busy || !form.name?.trim()}
              onClick={() => run(addProvider, "Provider added")}>
              <Plus size={12} /> Add provider
            </button>
            <button type="button" className={tinyBtn()} disabled={busy}
              onClick={() => run(async () => { setTestResult(await studioApi.testProviderInput(form)); }, undefined)}>
              <Activity size={12} /> Test before saving
            </button>
          </div>
          {testResult && (
            <div className={`flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${testResult.ok ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200" : "border-rose-400/25 bg-rose-400/10 text-rose-200"}`}>
              {testResult.ok ? <Check size={12} className="mt-0.5 shrink-0" /> : <AlertTriangle size={12} className="mt-0.5 shrink-0" />}
              <span className="min-w-0 break-words">{testResult.message} <span className="text-slate-400">({testResult.latencyMs} ms)</span></span>
            </div>
          )}
        </div>
      </Panel>
    </>
  );
}

// ---- Voice & Speech ---------------------------------------------------------------------

function VoiceSection({ config, patchConfig }: {
  config: StudioConfig; patchConfig: (patch: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <>
      <Note>Voice stays off until you enable it here. The existing Voice page in Settings continues to control the Gemini Live voice itself.</Note>
      <Panel title="Voice input">
        <ToggleRow label="Enable voice" description="Allow ABxAG to listen and speak." checked={config.voice.enabled}
          onChange={(v) => void patchConfig({ voice: { enabled: v } })} />
        <ToggleRow label="Push-to-talk" description="Listen only while the shortcut is held." checked={config.voice.pushToTalk}
          onChange={(v) => void patchConfig({ voice: { pushToTalk: v } })} />
        <ToggleRow label="Hands-free" description="Keep listening after the wake word." checked={config.voice.handsFree}
          onChange={(v) => void patchConfig({ voice: { handsFree: v } })} />
        <ToggleRow label="Wake word" description="Listen for the wake phrase while idle." checked={config.voice.wakeWordEnabled}
          onChange={(v) => void patchConfig({ voice: { wakeWordEnabled: v } })} />
        <TextRow label="Wake phrase" value={config.voice.wakeWord} onChange={(v) => void patchConfig({ voice: { wakeWord: v } })} placeholder="hey ab" />
        <SelectRow label="Language" value={config.voice.language} onChange={(v) => void patchConfig({ voice: { language: v } })}
          options={[["auto", "Auto-detect"], ["en", "English"], ["bn", "বাংলা"]]} />
        <ToggleRow label="Confirm before sending" description="Show the transcript for approval before ABxAG acts on it." checked={config.voice.confirmBeforeSend}
          onChange={(v) => void patchConfig({ voice: { confirmBeforeSend: v } })} />
      </Panel>
      <Panel title="Spoken replies (TTS)">
        <SelectRow label="Voice engine" value={config.voice.ttsProvider} onChange={(v) => void patchConfig({ voice: { ttsProvider: v } })}
          options={[["gemini", "Gemini Live"], ["fish", "Fish Speech"], ["voicestudio", "Voice Studio"], ["system", "System voice"]]} />
        <TextRow label="Voice name" value={config.voice.ttsVoice} onChange={(v) => void patchConfig({ voice: { ttsVoice: v } })} placeholder="Aoede" />
        <NumberRow label="Speaking rate" value={config.voice.rate} min={0.5} max={2} step={0.05} onChange={(v) => void patchConfig({ voice: { rate: v } })} />
        <NumberRow label="Volume" value={config.voice.volume} min={0} max={1} step={0.05} onChange={(v) => void patchConfig({ voice: { volume: v } })} />
      </Panel>
    </>
  );
}

// ---- Screen & GUI Agent ----------------------------------------------------------------

function ScreenSection({ config, patchConfig }: {
  config: StudioConfig; patchConfig: (patch: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <>
      <Note>Screen capture and PC control are off by default. Sensitive actions always ask for approval unless you change that below; the emergency stop stays enabled.</Note>
      <Panel title="Screen understanding">
        <ToggleRow label="Allow screen capture" description="ABxAG may look at your screen only when you ask." checked={config.screen.enabled}
          onChange={(v) => void patchConfig({ screen: { enabled: v } })} />
        <SelectRow label="Capture mode" value={config.screen.captureMode} onChange={(v) => void patchConfig({ screen: { captureMode: v } })}
          options={[["userInitiated", "Only when I ask"], ["askEachTime", "Ask each time"], ["auto", "Automatic"]]} />
        <SelectRow label="Image quality" value={config.screen.quality} onChange={(v) => void patchConfig({ screen: { quality: v } })}
          options={[["low", "Low (faster)"], ["balanced", "Balanced"], ["high", "High (detailed)"]]} />
        <ToggleRow label="Region mode" description="Capture a selected region instead of the whole screen." checked={config.screen.regionMode}
          onChange={(v) => void patchConfig({ screen: { regionMode: v } })} />
        <ToggleRow label="Text recognition (OCR)" description="Read on-screen text locally." checked={config.screen.ocr}
          onChange={(v) => void patchConfig({ screen: { ocr: v } })} />
        <ToggleRow label="Save screenshots" checked={config.screen.saveScreenshots}
          onChange={(v) => void patchConfig({ screen: { saveScreenshots: v } })} />
        <NumberRow label="Screenshot retention" description="0 keeps nothing." value={config.screen.retentionDays} min={0} max={90} unit="days"
          onChange={(v) => void patchConfig({ screen: { retentionDays: v } })} />
        <TextRow label="Vision model override" value={config.screen.visionModel} onChange={(v) => void patchConfig({ screen: { visionModel: v } })} placeholder="Use AI & Models default" />
      </Panel>
      <Panel title="GUI automation (PC control)">
        <ToggleRow label="Allow GUI automation" description="Master switch for controlling apps on your PC. Keep off unless needed." checked={config.guiAutomation.enabled}
          onChange={(v) => void patchConfig({ guiAutomation: { enabled: v } })} />
        <SelectRow label="Approval policy" value={config.guiAutomation.approvalPolicy}
          onChange={(v) => void patchConfig({ guiAutomation: { approvalPolicy: v } })}
          options={[["confirmSensitiveActions", "Confirm sensitive actions"], ["confirmAll", "Confirm every action"], ["confirmNever", "Never confirm (not recommended)"]]} />
        <NumberRow label="Max steps per task" value={config.guiAutomation.maxSteps} min={1} max={80}
          onChange={(v) => void patchConfig({ guiAutomation: { maxSteps: v } })} />
        <ToggleRow label="Emergency stop" description="Halt all autonomous activity instantly. Keep enabled." checked={config.guiAutomation.emergencyStopEnabled}
          onChange={(v) => void patchConfig({ guiAutomation: { emergencyStopEnabled: v } })} />
        <ToggleRow label="Allow shell commands" description="Off by default — requires explicit approval when enabled." checked={config.guiAutomation.allowShellCommands}
          onChange={(v) => void patchConfig({ guiAutomation: { allowShellCommands: v } })} />
        <ToggleRow label="Log automation actions" checked={config.guiAutomation.logActions}
          onChange={(v) => void patchConfig({ guiAutomation: { logActions: v } })} />
        <Row label="Allowed folders" description="Folders ABxAG may read/write without asking (one per line, max 20).">
          <textarea aria-label="Allowed folders" defaultValue={config.guiAutomation.allowedDirectories.join("\n")}
            onBlur={(e) => {
              const allowedDirectories = e.target.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 20);
              void patchConfig({ guiAutomation: { allowedDirectories } });
            }}
            rows={3} placeholder={"D:\\Documents\nD:\\Projects"} className={`${inputClass} w-64 resize-y font-mono`} />
        </Row>
      </Panel>
    </>
  );
}

// ---- Memory & Context ------------------------------------------------------------------

function MemorySection({ config, patchConfig, busy, run }: {
  config: StudioConfig; patchConfig: (patch: Record<string, unknown>) => Promise<void>; busy: boolean;
  run: (task: () => Promise<unknown>, success?: string | ((result: unknown) => string)) => Promise<void>;
}) {
  return (
    <>
      <Panel title="Memory controls">
        <ToggleRow label="Enable memory" description="ABxAG remembers useful facts and preferences." checked={config.memory.enabled}
          onChange={(v) => void patchConfig({ memory: { enabled: v } })} />
        <ToggleRow label="Suggest memories automatically" description="Propose facts worth remembering during chats." checked={config.memory.autoSuggest}
          onChange={(v) => void patchConfig({ memory: { autoSuggest: v } })} />
        <ToggleRow label="Require approval to save" description="Ask before storing a new memory." checked={config.memory.requireSaveApproval}
          onChange={(v) => void patchConfig({ memory: { requireSaveApproval: v } })} />
        <SelectRow label="Storage mode" value={config.memory.storageMode} onChange={(v) => void patchConfig({ memory: { storageMode: v } })}
          options={[["local", "This PC only"], ["sync", "Sync to a folder"]]} />
        <TextRow label="Sync folder" description="Used when sync mode is selected." value={config.memory.syncFolder}
          onChange={(v) => void patchConfig({ memory: { syncFolder: v } })} placeholder="Optional folder path" />
        <NumberRow label="Retention" description="0 keeps memories forever." value={config.memory.retentionDays} min={0} max={3650} unit="days"
          onChange={(v) => void patchConfig({ memory: { retentionDays: v } })} />
      </Panel>
      <Note>Existing memories are managed from the Memory view (list, search, delete). Changing retention here only affects new clean-up runs.</Note>
      <Panel title="Maintenance">
        <Row label="Re-check memory store" description="Confirms the backend memory API is reachable.">
          <button type="button" className={tinyBtn()} disabled={busy}
            onClick={() => void run(async () => {
              const res = await fetch("/api/memories", { cache: "no-store" });
              if (!res.ok) throw new Error(`Memory API answered ${res.status}.`);
              const data = await res.json() as unknown;
              const list = Array.isArray(data) ? data : (data as { memories?: unknown[] } | null)?.memories;
              return Array.isArray(list) ? list.length : 0;
            }, (count) => `${Number(count) || 0} memories stored`)}>
            <Activity size={12} /> Check
          </button>
        </Row>
      </Panel>
    </>
  );
}

// ---- Reminders & Routines --------------------------------------------------------------

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatWhen(ms: number | null): string {
  if (!ms) return "—";
  const d = new Date(ms);
  return `${WEEKDAY[d.getDay()]} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function triggerLabel(routine: Routine): string {
  const t = routine.trigger;
  if (t.kind === "manual") return "Manual";
  if (t.kind === "interval") return `Every ${t.everyMinutes} min`;
  if (t.kind === "daily") return `Daily at ${t.time}`;
  return `Weekdays at ${t.time}`;
}

function RemindersSection({ config, routines, busy, run, patchConfig, reload }: {
  config: StudioConfig; routines: Routine[]; busy: boolean;
  run: (task: () => Promise<unknown>, success?: string) => Promise<void>;
  patchConfig: (patch: Record<string, unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Routine["trigger"]["kind"]>("daily");
  const [time, setTime] = useState("09:00");
  const [everyMinutes, setEveryMinutes] = useState(60);
  const [actionKind, setActionKind] = useState<Routine["action"]["kind"]>("notify");
  const [prompt, setPrompt] = useState("");

  const create = async () => {
    const result = await studioApi.addRoutine({
      name,
      trigger: kind === "interval" ? { kind, everyMinutes } : kind === "manual" ? { kind } : { kind, time },
      action: actionKind === "notify" ? { kind: actionKind } : { kind: actionKind, prompt },
    });
    setName(""); setPrompt("");
    void result;
    await reload();
  };

  return (
    <>
      {!config.routines.enabled && <Note>Routines are paused globally. Turn “Routines (scheduled agents)” on in Overview (or the switch below) for schedules to fire.</Note>}
      <Panel title="Reminders">
        <ToggleRow label="Enable reminders" checked={config.reminders.enabled}
          onChange={(v) => void patchConfig({ reminders: { enabled: v } })} />
        <ToggleRow label="Desktop notifications" checked={config.reminders.notifications}
          onChange={(v) => void patchConfig({ reminders: { notifications: v } })} />
        <ToggleRow label="Reminder sound" checked={config.reminders.sound}
          onChange={(v) => void patchConfig({ reminders: { sound: v } })} />
        <NumberRow label="Default snooze" value={config.reminders.defaultSnoozeMin} min={1} max={120} unit="min"
          onChange={(v) => void patchConfig({ reminders: { defaultSnoozeMin: v } })} />
      </Panel>

      <Panel title="Routine limits" hint="Routines run safely in the background: notifications or short AI answers only, never shell commands.">
        <ToggleRow label="Enable routines" checked={config.routines.enabled}
          onChange={(v) => void patchConfig({ routines: { enabled: v } })} />
        <ToggleRow label="Require approval for AI routines" checked={config.routines.requireApproval}
          onChange={(v) => void patchConfig({ routines: { requireApproval: v } })} />
        <NumberRow label="Max runs per day" value={config.routines.maxPerDay} min={1} max={200}
          onChange={(v) => void patchConfig({ routines: { maxPerDay: v } })} />
        <NumberRow label="Max run time" value={config.routines.maxRunMinutes} min={1} max={240} unit="min"
          onChange={(v) => void patchConfig({ routines: { maxRunMinutes: v } })} />
      </Panel>

      <div className="space-y-2">
        <h4 className="text-[10px] font-mono uppercase tracking-widest text-slate-400">Your routines ({routines.length})</h4>
        {routines.length === 0 && <Note>No routines yet. Create one below — e.g. a morning brief at 09:00.</Note>}
        {routines.map((routine) => (
          <div key={routine.id} className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-white">{routine.name}</span>
              <Badge tone="muted">{triggerLabel(routine)}</Badge>
              <Badge tone="muted">{routine.action.kind}</Badge>
              {routine.paused ? <Badge tone="warn">Paused</Badge> : <Badge tone="ok">Active · next {formatWhen(routine.nextRunAt)}</Badge>}
            </div>
            {routine.description && <div className="text-[11px] text-slate-400">{routine.description}</div>}
            {routine.action.prompt && <div className="rounded-lg bg-black/30 px-2.5 py-1.5 text-[11px] text-slate-300">“{routine.action.prompt}”</div>}
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={tinyBtn()} disabled={busy}
                onClick={() => run(async () => { await studioApi.runRoutine(routine.id); await reload(); }, "Routine ran")}>
                <Play size={12} /> Run now
              </button>
              <button type="button" className={tinyBtn()} disabled={busy}
                onClick={() => run(async () => {
                  if (routine.paused) await studioApi.resumeRoutine(routine.id); else await studioApi.pauseRoutine(routine.id);
                  await reload();
                }, routine.paused ? "Routine resumed" : "Routine paused")}>
                {routine.paused ? <Play size={12} /> : <Pause size={12} />} {routine.paused ? "Resume" : "Pause"}
              </button>
              <button type="button" className={tinyBtn("text-rose-200 hover:bg-rose-500/10")} disabled={busy}
                onClick={() => run(async () => { await studioApi.removeRoutine(routine.id); await reload(); }, "Routine deleted")}>
                <Trash2 size={12} /> Delete
              </button>
            </div>
            {routine.runs.length > 0 && (
              <details className="text-[11px] text-slate-400">
                <summary className="cursor-pointer select-none">History ({routine.runs.length})</summary>
                <ul className="mt-1.5 space-y-1">
                  {routine.runs.slice(0, 8).map((item, i) => (
                    <li key={i} className="flex gap-2">
                      <span className={item.ok ? "text-emerald-300" : "text-rose-300"}>{item.ok ? "✓" : "✕"}</span>
                      <span className="text-slate-500">{new Date(item.at).toLocaleString()}</span>
                      <span className="min-w-0 break-words text-slate-300">{item.summary}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        ))}
      </div>

      <Panel title="New routine">
        <div className="space-y-3 p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Morning brief" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              Schedule
              <select value={kind} onChange={(e) => setKind(e.target.value as Routine["trigger"]["kind"])} className={`${inputClass} cursor-pointer`}>
                <option value="manual">Manual (run only when I click)</option>
                <option value="daily">Every day</option>
                <option value="weekdays">Weekdays (Mon–Fri)</option>
                <option value="interval">Repeating interval</option>
              </select>
            </label>
            {(kind === "daily" || kind === "weekdays") && (
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
                Time (24h)
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} />
              </label>
            )}
            {kind === "interval" && (
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
                Every N minutes (min 5)
                <input type="number" min={5} max={10080} value={everyMinutes} onChange={(e) => setEveryMinutes(Math.max(5, Number(e.target.value) || 5))} className={inputClass} />
              </label>
            )}
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              Action
              <select value={actionKind} onChange={(e) => setActionKind(e.target.value as Routine["action"]["kind"])} className={`${inputClass} cursor-pointer`}>
                <option value="notify">Show a notification</option>
                <option value="prompt">Ask AI and keep the answer</option>
                <option value="prompt+notify">Ask AI and show the answer</option>
              </select>
            </label>
            {actionKind !== "notify" && (
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500 sm:col-span-2">
                Prompt
                <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} placeholder="Summarise what's on my plate today…"
                  className={`${inputClass} resize-y`} />
              </label>
            )}
          </div>
          <button type="button" className={primaryBtn} disabled={busy || !name.trim() || (actionKind !== "notify" && !prompt.trim())}
            onClick={() => run(create, "Routine created")}>
            <Plus size={12} /> Create routine
          </button>
        </div>
      </Panel>
    </>
  );
}

// ---- Skills & Extensions ---------------------------------------------------------------

const SKILL_PERMS = ["notify", "screen.read", "files.read", "files.write", "clipboard", "web", "automation"] as const;

function SkillsSection({ config, skills, busy, run, patchConfig, reload }: {
  config: StudioConfig; skills: StudioSkill[]; busy: boolean;
  run: (task: () => Promise<unknown>, success?: string) => Promise<void>;
  patchConfig: (patch: Record<string, unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [permissions, setPermissions] = useState<string[]>(["notify"]);
  const [importText, setImportText] = useState("");

  const togglePerm = (perm: string) => setPermissions((current) => current.includes(perm) ? current.filter((p) => p !== perm) : [...current, perm]);

  const install = async () => {
    await studioApi.addSkill({
      name,
      description,
      instructions: instructions.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
      permissions,
    });
    setName(""); setDescription(""); setInstructions(""); setPermissions(["notify"]);
    await reload();
  };

  const importManifest = async () => {
    const parsed = JSON.parse(importText) as Record<string, unknown>;
    await studioApi.addSkill(parsed);
    setImportText("");
    await reload();
  };

  return (
    <>
      <Note>Skills are reviewed <strong>instructions</strong> only — installing a skill never runs code. Each skill declares the permissions it may request.</Note>
      <Panel title="Skill settings">
        <ToggleRow label="Enable skills" checked={config.skills.enabled}
          onChange={(v) => void patchConfig({ skills: { enabled: v } })} />
        <ToggleRow label="Let ABxAG suggest new skills" description="Learn a reusable procedure from a task." checked={config.skills.autoLearn}
          onChange={(v) => void patchConfig({ skills: { autoLearn: v } })} />
        <ToggleRow label="Allow remote skills" description="Off by default — remote manifests are untrusted until reviewed." checked={config.skills.allowRemote}
          onChange={(v) => void patchConfig({ skills: { allowRemote: v } })} />
      </Panel>

      <div className="space-y-2">
        <h4 className="text-[10px] font-mono uppercase tracking-widest text-slate-400">Installed skills ({skills.length})</h4>
        {skills.length === 0 && <Note>No skills installed yet.</Note>}
        {skills.map((skill) => (
          <div key={skill.id} className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-white">{skill.name}</span>
              <Badge tone="muted">v{skill.version}</Badge>
              {skill.author && <Badge tone="muted">{skill.author}</Badge>}
              {skill.enabled ? <Badge tone="ok">Enabled</Badge> : <Badge tone="warn">Disabled</Badge>}
            </div>
            <div className="text-[11px] text-slate-400">{skill.description}</div>
            <ol className="list-decimal space-y-0.5 pl-4 text-[11px] text-slate-300">
              {skill.instructions.map((step, i) => <li key={i}>{step}</li>)}
            </ol>
            {skill.permissions.length > 0 && (
              <div className="flex flex-wrap gap-1">{skill.permissions.map((p) => <Badge key={p} tone="warn">{p}</Badge>)}</div>
            )}
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={tinyBtn()} disabled={busy}
                onClick={() => run(async () => { await studioApi.setSkillEnabled(skill.id, !skill.enabled); await reload(); }, skill.enabled ? "Skill disabled" : "Skill enabled")}>
                <Power size={12} /> {skill.enabled ? "Disable" : "Enable"}
              </button>
              <button type="button" className={tinyBtn("text-rose-200 hover:bg-rose-500/10")} disabled={busy}
                onClick={() => run(async () => { await studioApi.removeSkill(skill.id); await reload(); }, "Skill removed")}>
                <Trash2 size={12} /> Remove
              </button>
            </div>
          </div>
        ))}
      </div>

      <Panel title="Add a skill">
        <div className="space-y-3 p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Daily planning" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              Description
              <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this skill helps with" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500 sm:col-span-2">
              Instructions (one step per line)
              <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={3} placeholder={"Ask for today's top three priorities\nDraft a short plan"} className={`${inputClass} resize-y`} />
            </label>
          </div>
          <div>
            <div className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">Permissions this skill may request</div>
            <div className="flex flex-wrap gap-1.5">
              {SKILL_PERMS.map((perm) => {
                const on = permissions.includes(perm);
                return (
                  <button key={perm} type="button" onClick={() => togglePerm(perm)} aria-pressed={on}
                    className={`rounded-full border px-2 py-0.5 text-[10px] cursor-pointer ${on ? "border-cyan-400/40 bg-cyan-500/20 text-cyan-100" : "border-white/10 bg-white/5 text-slate-400 hover:text-slate-200"}`}>
                    {perm}
                  </button>
                );
              })}
            </div>
          </div>
          <button type="button" className={primaryBtn} disabled={busy || !name.trim() || !description.trim() || !instructions.trim()}
            onClick={() => run(install, "Skill installed")}>
            <Plus size={12} /> Install skill
          </button>
        </div>
      </Panel>

      <Panel title="Import skill manifest (JSON)">
        <div className="space-y-2 p-4">
          <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={4}
            placeholder={'{"name":"…","version":"1.0.0","description":"…","instructions":["…"],"permissions":["notify"]}'}
            className={`${inputClass} w-full resize-y font-mono`} />
          <button type="button" className={tinyBtn()} disabled={busy || !importText.trim()}
            onClick={() => run(importManifest, "Skill manifest validated and installed")}>
            <Upload size={12} /> Validate & install
          </button>
        </div>
      </Panel>
    </>
  );
}

// ---- Connections & MCP -----------------------------------------------------------------

function McpSection({ config, servers, busy, run, patchConfig, reload }: {
  config: StudioConfig; servers: McpServer[]; busy: boolean;
  run: (task: () => Promise<unknown>, success?: string) => Promise<void>;
  patchConfig: (patch: Record<string, unknown>) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [transport, setTransport] = useState<"http" | "stdio">("http");
  const [url, setUrl] = useState("");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [env, setEnv] = useState("");

  const add = async () => {
    const envObject: Record<string, string> = {};
    for (const line of env.split(/\r?\n/)) {
      const eq = line.indexOf("=");
      if (eq > 0) envObject[line.slice(0, eq).trim()] = line.slice(eq + 1);
    }
    await studioApi.addMcp({
      name,
      transport,
      url: transport === "http" ? url : "",
      command: transport === "stdio" ? command : "",
      args: transport === "stdio" ? args.split(/\s+/).filter(Boolean) : [],
      env: Object.keys(envObject).length ? envObject : undefined,
    });
    setName(""); setUrl(""); setCommand(""); setArgs(""); setEnv("");
    await reload();
  };

  return (
    <>
      <Note>MCP connections stay off until you enable them. Environment values (tokens) are stored encrypted and never shown again. Testing performs a real read-only initialize + tools/list handshake.</Note>
      <Panel title="MCP settings">
        <ToggleRow label="Enable MCP connections" checked={config.mcp.enabled}
          onChange={(v) => void patchConfig({ mcp: { enabled: v } })} />
        <ToggleRow label="Require approval per tool" description="Ask before a server's tool performs an action." checked={config.mcp.requireApproval}
          onChange={(v) => void patchConfig({ mcp: { requireApproval: v } })} />
      </Panel>

      <div className="space-y-2">
        <h4 className="text-[10px] font-mono uppercase tracking-widest text-slate-400">MCP servers ({servers.length})</h4>
        {servers.length === 0 && <Note>No MCP servers yet.</Note>}
        {servers.map((server) => (
          <div key={server.id} className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-white">{server.name}</span>
              <Badge tone="muted">{server.transport}</Badge>
              {server.enabled ? <Badge tone="ok">Enabled</Badge> : <Badge tone="warn">Disabled</Badge>}
              {server.lastStatus === "ok" && <Badge tone="ok"><Check size={10} /> Connected</Badge>}
              {server.lastStatus === "error" && <Badge tone="bad"><AlertTriangle size={10} /> Error</Badge>}
            </div>
            <div className="break-all text-[11px] text-slate-500">
              {server.transport === "http" ? server.url : `${server.command} ${server.args.join(" ")}`.trim()}
            </div>
            {server.envKeys.length > 0 && <div className="text-[11px] text-slate-500">Env vars: {server.envKeys.join(", ")}</div>}
            {server.lastMessage && (
              <div className={`text-[11px] ${server.lastStatus === "ok" ? "text-emerald-200" : "text-rose-200"}`}>{server.lastMessage}</div>
            )}
            {server.tools.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] uppercase tracking-widest text-slate-500">Tools ({server.tools.length})</div>
                <div className="flex flex-wrap gap-1.5">
                  {server.tools.map((tool) => {
                    const approved = server.approvedTools.includes(tool.name);
                    return (
                      <button key={tool.name} type="button" title={tool.description || tool.name}
                        className={`rounded-full border px-2 py-0.5 text-[10px] cursor-pointer ${approved ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-100" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"}`}
                        onClick={() => {
                          const next = approved ? server.approvedTools.filter((t) => t !== tool.name) : [...server.approvedTools, tool.name];
                          void run(async () => { await studioApi.approveMcpTools(server.id, next); await reload(); }, approved ? "Tool approval removed" : "Tool approved");
                        }}>
                        {approved ? "✓ " : ""}{tool.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={tinyBtn()} disabled={busy}
                onClick={() => run(async () => { await studioApi.testMcp(server.id); await reload(); }, "Connection test finished")}>
                <Activity size={12} /> Test
              </button>
              <button type="button" className={tinyBtn()} disabled={busy}
                onClick={() => run(async () => { await studioApi.setMcpEnabled(server.id, !server.enabled); await reload(); }, server.enabled ? "Server disabled" : "Server enabled")}>
                <Power size={12} /> {server.enabled ? "Disable" : "Enable"}
              </button>
              <button type="button" className={tinyBtn("text-rose-200 hover:bg-rose-500/10")} disabled={busy}
                onClick={() => run(async () => { await studioApi.removeMcp(server.id); await reload(); }, "Server removed")}>
                <Trash2 size={12} /> Remove
              </button>
            </div>
          </div>
        ))}
      </div>

      <Panel title="Add an MCP server">
        <div className="space-y-3 p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Filesystem tools" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
              Transport
              <select value={transport} onChange={(e) => setTransport(e.target.value as "http" | "stdio")} className={`${inputClass} cursor-pointer`}>
                <option value="http">Streamable HTTP</option>
                <option value="stdio">Local process (stdio)</option>
              </select>
            </label>
            {transport === "http" ? (
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500 sm:col-span-2">
                Server URL
                <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://127.0.0.1:3001/mcp" className={inputClass} />
              </label>
            ) : (
              <>
                <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
                  Command
                  <input value={command} onChange={(e) => setCommand(e.target.value)} placeholder="npx" className={`${inputClass} font-mono`} />
                </label>
                <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500">
                  Arguments (space-separated)
                  <input value={args} onChange={(e) => setArgs(e.target.value)} placeholder="-y @modelcontextprotocol/server-filesystem D:\Docs" className={`${inputClass} font-mono`} />
                </label>
              </>
            )}
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-widest text-slate-500 sm:col-span-2">
              Environment values (KEY=value per line, optional — stored encrypted)
              <textarea value={env} onChange={(e) => setEnv(e.target.value)} rows={2} placeholder="API_TOKEN=…" className={`${inputClass} resize-y font-mono`} />
            </label>
          </div>
          <Note>Local processes are started without a shell, with a clean environment and a hard timeout; they are stopped after the test.</Note>
          <button type="button" className={primaryBtn} disabled={busy || !name.trim() || (transport === "http" ? !url.trim() : !command.trim())}
            onClick={() => run(add, "MCP server added")}>
            <Plus size={12} /> Add server
          </button>
        </div>
      </Panel>
    </>
  );
}

// ---- Appearance & Companion ------------------------------------------------------------

function AppearanceSection({ config, patchConfig }: {
  config: StudioConfig; patchConfig: (patch: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <>
      <Panel title="Control Studio appearance">
        <SelectRow label="Theme" value={config.appearance.theme} onChange={(v) => void patchConfig({ appearance: { theme: v } })}
          options={[["system", "Match system"], ["dark", "Dark"], ["light", "Light"]]} />
        <SelectRow label="Companion style" value={config.appearance.companionStyle} onChange={(v) => void patchConfig({ appearance: { companionStyle: v } })}
          options={[["default", "Default"], ["small", "Small"], ["cursor", "Follow cursor"]]} />
        <ToggleRow label="Companion animations" checked={config.appearance.companionAnimation}
          onChange={(v) => void patchConfig({ appearance: { companionAnimation: v } })} />
        <SelectRow label="Panel position" value={config.appearance.panelPosition} onChange={(v) => void patchConfig({ appearance: { panelPosition: v } })}
          options={[["cursor", "Near cursor"], ["capsule", "Capsule"], ["notch", "Notch"]]} />
      </Panel>
      <Panel title="Assistant window">
        <ToggleRow label="Assistant enabled" checked={config.assistant.enabled}
          onChange={(v) => void patchConfig({ assistant: { enabled: v } })} />
        <SelectRow label="Startup behaviour" value={config.assistant.startupBehavior} onChange={(v) => void patchConfig({ assistant: { startupBehavior: v } })}
          options={[["manual", "Open manually"], ["startup", "Start with Windows"]]} />
        <ToggleRow label="Always on top" checked={config.assistant.alwaysOnTop}
          onChange={(v) => void patchConfig({ assistant: { alwaysOnTop: v } })} />
        <ToggleRow label="Compact mode" checked={config.assistant.compact}
          onChange={(v) => void patchConfig({ assistant: { compact: v } })} />
        <ToggleRow label="Interface animations" checked={config.assistant.animations}
          onChange={(v) => void patchConfig({ assistant: { animations: v } })} />
        <ToggleRow label="Reduce motion" checked={config.assistant.reducedMotion}
          onChange={(v) => void patchConfig({ assistant: { reducedMotion: v } })} />
      </Panel>
      <Note>Character, model, pose and outfit settings stay in Character Studio (Settings → Character & companion). This page stores studio-level preferences that new features read.</Note>
    </>
  );
}

// ---- Permissions & Privacy -------------------------------------------------------------

function PrivacySection({ config, patchConfig }: {
  config: StudioConfig; patchConfig: (patch: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <>
      <Panel title="Privacy">
        <ToggleRow label="Anonymous usage analytics" description="Off by default. ABxAG never sends analytics unless enabled." checked={config.privacy.analyticsEnabled}
          onChange={(v) => void patchConfig({ privacy: { analyticsEnabled: v } })} />
        <SelectRow label="Diagnostics upload" value={config.privacy.diagnosticUpload} onChange={(v) => void patchConfig({ privacy: { diagnosticUpload: v } })}
          options={[["ask", "Ask me first"], ["never", "Never"], ["auto", "Automatic (redacted)"]]} />
        <ToggleRow label="Send screenshots to cloud" description="Off by default — screenshots stay local and are only analysed when you allow it." checked={config.privacy.sendScreenshotsToCloud}
          onChange={(v) => void patchConfig({ privacy: { sendScreenshotsToCloud: v } })} />
        <NumberRow label="Log retention" value={config.privacy.logRetentionDays} min={1} max={365} unit="days"
          onChange={(v) => void patchConfig({ privacy: { logRetentionDays: v } })} />
      </Panel>
      <Panel title="Permission model" hint="ABxAG's capability policy is enforced by the agent. Locked capabilities can never be granted.">
        <Row label="Permission matrix" description="Allow / ask / block for each capability, including locked dangerous ones (downloads, installs, purchases, power control).">
          <Badge tone="muted">Managed below in Settings → PC control & safety</Badge>
        </Row>
        <Row label="Approval prompts" description="Sensitive actions always ask before running; this is enforced in the runtime.">
          <Badge tone="ok"><ShieldCheck size={10} /> Always enforced</Badge>
        </Row>
      </Panel>
      <Note>Secrets (API keys, MCP environment values) are stored in the OS-protected SecretStore and never included in exports or diagnostics.</Note>
    </>
  );
}

// ---- Shortcuts & Commands --------------------------------------------------------------

const SHORTCUT_FIELDS: Array<[keyof StudioConfig["shortcuts"], string, string]> = [
  ["openAssistant", "Open assistant", "Show or focus ABxAG."],
  ["startVoice", "Push-to-talk", "Hold to talk."],
  ["typeToAssistant", "Type to assistant", "Quick keyboard input."],
  ["captureRegion", "Capture region", "Ask about part of the screen."],
  ["stopTask", "Emergency stop", "Stop every autonomous action."],
];

function ShortcutsSection({ config, conflicts, busy, patchConfig, run, reload }: {
  config: StudioConfig; conflicts: Array<{ keys: string; actions: string[] }>; busy: boolean;
  patchConfig: (patch: Record<string, unknown>) => Promise<void>;
  run: (task: () => Promise<unknown>, success?: string) => Promise<void>;
  reload: () => Promise<void>;
}) {
  return (
    <>
      {conflicts.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          <span>Conflicting shortcuts: {conflicts.map((c) => `${c.keys} → ${c.actions.join(", ")}`).join("; ")}</span>
        </div>
      )}
      <Panel title="Global shortcuts" hint="Accelerator syntax such as Control+Alt+Space. Shortcuts are stored now and wired to the OS in the next update.">
        {SHORTCUT_FIELDS.map(([key, label, description]) => (
          <TextRow key={key} label={label} description={description} value={config.shortcuts[key]}
            onChange={(v) => void patchConfig({ shortcuts: { [key]: v } })} />
        ))}
      </Panel>
      <Panel title="Reset">
        <Row label="Restore default shortcuts" description="Resets only the Shortcuts section.">
          <button type="button" className={tinyBtn()} disabled={busy}
            onClick={() => run(async () => { await studioApi.reset("shortcuts"); await reload(); }, "Shortcuts reset")}>
            <RefreshCw size={12} /> Reset shortcuts
          </button>
        </Row>
      </Panel>
    </>
  );
}

// ---- Storage & Sync --------------------------------------------------------------------

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function StorageSection({ config, snapshot, busy, patchConfig, run, reload }: {
  config: StudioConfig; snapshot: StudioSnapshot; busy: boolean;
  patchConfig: (patch: Record<string, unknown>) => Promise<void>;
  run: (task: () => Promise<unknown>, success?: string) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [importText, setImportText] = useState("");
  return (
    <>
      <Panel title="Data location">
        <Row label="Data folder" description="All ABxAG data lives here on this PC."><span className="max-w-[22rem] break-all font-mono text-[10px] text-slate-400">{snapshot.status.dataDir}</span></Row>
        <TextRow label="Backup folder" description="Optional folder for scheduled backups." value={config.storage.backupDir}
          onChange={(v) => void patchConfig({ storage: { backupDir: v } })} placeholder="Optional folder path" />
        <Row label="Last backup"><span className="text-[11px] text-slate-400">{config.storage.lastBackupAt ? new Date(config.storage.lastBackupAt).toLocaleString() : "Never"}</span></Row>
      </Panel>

      <Panel title="Export & import" hint="Exports contain settings only — never API keys or tokens.">
        <Row label="Export settings" description="Download a redacted JSON backup of your Control Studio configuration.">
          <button type="button" className={tinyBtn()} disabled={busy}
            onClick={() => run(async () => {
              const data = await studioApi.exportConfig();
              downloadJson(`abxag-control-studio-${new Date().toISOString().slice(0, 10)}.json`, data);
            }, "Export downloaded")}>
            <Download size={12} /> Export
          </button>
        </Row>
        <div className="space-y-2 px-4 py-3">
          <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={4}
            placeholder="Paste an exported Control Studio JSON here…" className={`${inputClass} w-full resize-y font-mono`} />
          <button type="button" className={tinyBtn()} disabled={busy || !importText.trim()}
            onClick={() => run(async () => {
              const parsed = JSON.parse(importText) as Record<string, unknown>;
              await studioApi.importConfig(parsed.config ?? parsed);
              setImportText("");
              await reload();
            }, "Settings imported")}>
            <Upload size={12} /> Import settings
          </button>
        </div>
      </Panel>

      <Panel title="Reset">
        <Row label="Reset Storage section" description="Only this section's settings.">
          <button type="button" className={tinyBtn()} disabled={busy}
            onClick={() => run(async () => { await studioApi.reset("storage"); await reload(); }, "Storage section reset")}>
            <RefreshCw size={12} /> Reset
          </button>
        </Row>
        <Row label="Reset all studio settings" description="Restore every Control Studio setting to safe defaults. Providers, routines, skills and MCP servers are not deleted.">
          <button type="button" className={tinyBtn("text-rose-200 hover:bg-rose-500/10")} disabled={busy}
            onClick={() => run(async () => { await studioApi.reset("all"); await reload(); }, "All studio settings reset")}>
            <Trash2 size={12} /> Reset all
          </button>
        </Row>
      </Panel>
    </>
  );
}

// ---- Logs & Diagnostics ----------------------------------------------------------------

function LogsSection({ snapshot, busy, run }: {
  snapshot: StudioSnapshot; busy: boolean;
  run: (task: () => Promise<unknown>, success?: string) => Promise<void>;
}) {
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  return (
    <>
      <Panel title="Log settings">
        <div className="px-4 py-3 text-[11px] text-slate-400">
          Detailed log level and redaction are configured in the Privacy & Studio sections. Retention: {snapshot.config.privacy.logRetentionDays} days.
        </div>
      </Panel>
      <Panel title="Diagnostics report" hint="Generated locally, scrubbed with redaction rules (API keys, tokens, card-like numbers).">
        <div className="flex flex-wrap gap-2 p-4">
          <button type="button" className={primaryBtn} disabled={busy}
            onClick={() => run(async () => { setReport(await studioApi.diagnostics()); }, "Diagnostics ready")}>
            <Activity size={12} /> Generate report
          </button>
          {report && (
            <button type="button" className={tinyBtn()}
              onClick={() => downloadJson(`abxag-diagnostics-${new Date().toISOString().slice(0, 10)}.json`, report)}>
              <Download size={12} /> Download JSON
            </button>
          )}
        </div>
        {report && (
          <div className="space-y-3 px-4 pb-4">
            <div className="grid gap-2 text-[11px] text-slate-300 sm:grid-cols-2">
              <div>App: <span className="text-white">v{report.app.version}</span></div>
              <div>Platform: <span className="text-white">{report.app.platform} · {report.app.arch}</span></div>
              <div>Node: <span className="text-white">{report.app.node}</span></div>
              <div>Uptime: <span className="text-white">{report.backend.uptimeSec}s</span></div>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
              <div className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">Recent errors ({report.logs.errors.length})</div>
              {report.logs.errors.length === 0 ? <div className="text-[11px] text-slate-500">No errors logged.</div> : (
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] text-rose-200">{report.logs.errors.join("\n")}</pre>
              )}
            </div>
            <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
              <div className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">Startup log ({report.logs.startup.length})</div>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] text-slate-300">{report.logs.startup.join("\n") || "No startup log entries."}</pre>
            </div>
          </div>
        )}
      </Panel>
      <Note>Support exports never include secrets: providers only carry names/endpoints and the studio config has no credential fields.</Note>
    </>
  );
}

// ---- About & Updates -------------------------------------------------------------------

function AboutSection({ snapshot }: { snapshot: StudioSnapshot }) {
  return (
    <>
      <Panel title="ABxAG Control Studio">
        <Row label="Version"><span className="text-xs text-white">v{snapshot.status.appVersion}</span></Row>
        <Row label="Studio config schema"><span className="text-xs text-white">v{snapshot.config.version}</span></Row>
        <Row label="Platform"><span className="text-xs text-white">{snapshot.status.platform}</span></Row>
      </Panel>
      <Panel title="Licenses & attribution">
        <div className="space-y-1 px-4 py-3 text-[11px] leading-snug text-slate-400">
          <p>ABxAG is an independent application. Feature ideas in this Control Studio were inspired by the public feature list of Roamies (AGPL-3.0); no Roamies source code or assets are copied.</p>
          <p>Built-in components: React, Vite, Tailwind CSS, Three.js, Express, Electron, Google GenAI SDK.</p>
        </div>
      </Panel>
      <Panel title="Components">
        <div className="flex flex-wrap gap-2 px-4 py-3">
          <Badge tone="muted">Providers: {snapshot.status.counts.providers}</Badge>
          <Badge tone="muted">Routines: {snapshot.status.counts.routines}</Badge>
          <Badge tone="muted">Skills: {snapshot.status.counts.skills}</Badge>
          <Badge tone="muted">MCP servers: {snapshot.status.counts.mcpServers}</Badge>
          <Badge tone="muted"><Volume2 size={10} /> Voice engine: {snapshot.config.voice.ttsProvider}</Badge>
          <Badge tone="muted"><Eye size={10} /> Screen: {snapshot.config.screen.captureMode}</Badge>
          <Badge tone="muted"><Server size={10} /> Backend: local</Badge>
          <Badge tone="muted"><Sparkles size={10} /> Companion: {snapshot.config.appearance.companionStyle}</Badge>
        </div>
      </Panel>
      <Note>Application updates (Status, update channel, install) are managed from Settings → About.</Note>
    </>
  );
}

export default ControlStudio;
