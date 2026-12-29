/**
 * ABxAG Control Studio — unified configuration center.
 *
 * Wires the studio stores (config, providers, routines, skills, MCP) and
 * exposes the `/api/studio/*` REST surface. The runtime owns one instance and
 * calls `tick()` every 30 s so scheduled routines can fire.
 */
import type { Express, Request, Response } from "express";
import { buildDiagnostics, readLogTail, type DiagnosticsReport } from "./diagnostics";
import { McpStore, type McpStoreOptions, type McpTestResult, type McpServerView } from "./mcp";
import { ProviderStore, type ProviderStoreOptions, type ProviderTestResult, type StudioProvider } from "./providers";
import { RoutineStore, type Routine, type RoutineExecutor } from "./routines";
import { STUDIO_SECTIONS, type StudioConfig, type StudioSectionId } from "./schema";
import { SkillStore, type StudioSkill } from "./skills";
import { StudioStore } from "./store";
import { redact } from "../shared/redact";

export interface ControlStudioOptions {
  dataDir: string;
  appVersion: string;
  getSecret: (name: string) => string | undefined;
  setSecret: (name: string, value: string) => void;
  deleteSecret?: (name: string) => void;
  notify: (title: string, body: string) => void;
  /** Ask the configured model for a short answer (routines). */
  runPrompt?: (prompt: string, purpose: string) => Promise<string>;
  fetchImpl?: typeof fetch;
  spawnImpl?: McpStoreOptions["spawnImpl"];
  now?: () => number;
}

export interface StudioStatus {
  version: number;
  appVersion: string;
  platform: string;
  dataDir: string;
  startedAt: string;
  onboarding: StudioConfig["onboarding"];
  counts: { providers: number; routines: number; skills: number; mcpServers: number };
  features: {
    providerConfigured: boolean;
    voice: boolean;
    screen: boolean;
    guiAutomation: boolean;
    memory: boolean;
    routines: boolean;
    skills: boolean;
    mcp: boolean;
  };
  shortcutConflicts: ReturnType<StudioStore["conflicts"]>;
}

type Wrapper = (handler: (req: Request, res: Response) => Promise<unknown> | unknown) => (req: Request, res: Response) => Promise<void>;

export class ControlStudio {
  readonly store: StudioStore;
  readonly providers: ProviderStore;
  readonly routines: RoutineStore;
  readonly skills: SkillStore;
  readonly mcp: McpStore;
  private readonly startedAt = new Date().toISOString();
  private readonly now: () => number;

  constructor(private readonly options: ControlStudioOptions) {
    this.now = options.now ?? Date.now;
    this.store = new StudioStore(options.dataDir);
    const secrets: ProviderStoreOptions = {
      getSecret: options.getSecret,
      setSecret: options.setSecret,
      deleteSecret: options.deleteSecret,
      fetchImpl: options.fetchImpl,
    };
    this.providers = new ProviderStore(options.dataDir, secrets);
    this.routines = new RoutineStore(options.dataDir, this.now);
    this.skills = new SkillStore(options.dataDir, this.now);
    this.mcp = new McpStore(options.dataDir, {
      getSecret: options.getSecret,
      setSecret: options.setSecret,
      deleteSecret: options.deleteSecret,
      fetchImpl: options.fetchImpl,
      spawnImpl: options.spawnImpl,
    });
  }

  async initialize(): Promise<void> {
    await Promise.all([
      this.store.initialize(),
      this.providers.initialize(),
      this.routines.initialize(),
      this.skills.initialize(),
      this.mcp.initialize(),
    ]);
  }

  // ---- status & diagnostics ------------------------------------------------------------

  status(): StudioStatus {
    const config = this.store.get();
    const providers = this.providers.list();
    return {
      version: config.version,
      appVersion: this.options.appVersion,
      platform: process.platform,
      dataDir: this.options.dataDir,
      startedAt: this.startedAt,
      onboarding: config.onboarding,
      counts: {
        providers: providers.length,
        routines: this.routines.list().length,
        skills: this.skills.list().length,
        mcpServers: this.mcp.list().length,
      },
      features: {
        providerConfigured: providers.some((provider) => provider.enabled && (provider.hasKey || provider.kind === "ollama" || provider.kind === "lmstudio")),
        voice: config.voice.enabled,
        screen: config.screen.enabled,
        guiAutomation: config.guiAutomation.enabled,
        memory: config.memory.enabled,
        routines: config.routines.enabled,
        skills: config.skills.enabled,
        mcp: config.mcp.enabled,
      },
      shortcutConflicts: this.store.conflicts(),
    };
  }

  diagnostics(): DiagnosticsReport {
    const status = this.status();
    return buildDiagnostics({
      appVersion: this.options.appVersion,
      dataDir: this.options.dataDir,
      studioConfig: this.store.get(),
      counts: status.counts,
      health: {
        status,
        engine: "expression",
        mode: process.env.NODE_ENV === "production" ? "production" : "development",
      },
      logTails: {
        errors: readLogTail(this.options.dataDir, "errors.log"),
        startup: readLogTail(this.options.dataDir, "startup.log"),
      },
    });
  }

  // ---- routines ------------------------------------------------------------------------

  private readonly executeRoutine: RoutineExecutor = async (routine) => {
    const config = this.store.get();
    const title = (routine.action.title || routine.name).slice(0, 120);
    const kind = routine.action.kind;
    if (kind === "notify") {
      this.safeNotify(title, routine.description || "Scheduled routine ran.");
      return "Notification sent.";
    }
    if (!this.options.runPrompt) throw new Error("No AI model route is available for prompt routines.");
    const maxMinutes = Math.max(1, Math.min(config.routines.maxRunMinutes, 30));
    const answer = await Promise.race([
      this.options.runPrompt(routine.action.prompt || routine.name, `routine:${routine.name}`),
      new Promise<string>((_, reject) => {
        const timer = setTimeout(() => reject(new Error(`Routine exceeded ${maxMinutes} minute limit.`)), maxMinutes * 60_000);
        timer.unref?.();
      }),
    ]);
    const summary = String(answer || "").trim().slice(0, 400) || "(empty response)";
    if (kind === "prompt+notify") this.safeNotify(title, summary);
    return summary;
  };

  private safeNotify(title: string, body: string): void {
    try {
      this.options.notify(title, body);
    } catch {
      /* notifications are best-effort */
    }
  }

  async tick(): Promise<Routine[]> {
    const config = this.store.get();
    if (!config.routines.enabled) return [];
    try {
      return await this.routines.tick({ enabled: true, maxPerDay: config.routines.maxPerDay }, this.executeRoutine);
    } catch {
      return [];
    }
  }

  // ---- HTTP ----------------------------------------------------------------------------

  registerRoutes(app: Express, providedWrap?: Wrapper): void {
    const wrap: Wrapper = providedWrap ?? (typeof providedWrap === "function" ? providedWrap : (handler) => async (req, res) => {
      try {
        const result = await handler(req, res);
        if (!res.headersSent) res.json(result ?? { ok: true });
      } catch (error) {
        const declared = (error as { status?: number })?.status;
        const status = typeof declared === "number" ? declared : 400;
        if (!res.headersSent) res.status(status).json({ error: error instanceof Error ? error.message : String(error) });
      }
    });

    // snapshot
    app.get("/api/studio", wrap(() => ({
      config: this.store.get(),
      sections: STUDIO_SECTIONS,
      providers: this.providers.list(),
      routines: this.routines.list(),
      skills: this.skills.list(),
      mcp: this.mcp.list(),
      conflicts: this.store.conflicts(),
      status: this.status(),
    })));
    app.get("/api/studio/status", wrap(() => this.status()));
    app.get("/api/studio/diagnostics", wrap(() => this.diagnostics()));

    // config
    app.post("/api/studio/settings", wrap((req) => this.store.update(req.body || {})));
    app.post("/api/studio/reset", wrap((req) => this.store.resetSection(String((req.body || {}).section || "all"))));
    app.get("/api/studio/export", wrap(() => this.store.export()));
    app.post("/api/studio/import", wrap((req) => this.store.import((req.body || {}).config ?? req.body)));
    app.post("/api/studio/onboarding/complete", wrap(() => this.store.update({ onboarding: { completed: true } })));

    // providers
    app.get("/api/studio/providers", wrap(() => this.providers.list()));
    app.post("/api/studio/providers", wrap((req) => this.providers.add(req.body || {})));
    app.post("/api/studio/providers/test", wrap((req) => this.providers.testInput(req.body || {})));
    app.patch("/api/studio/providers/:id", wrap((req) => this.providers.update(String(req.params.id), req.body || {})));
    app.delete("/api/studio/providers/:id", wrap(async (req) => ({ ok: await this.providers.remove(String(req.params.id)) })));
    app.post("/api/studio/providers/:id/key", wrap((req) => this.providers.setKey(String(req.params.id), String((req.body || {}).apiKey || ""))));
    app.delete("/api/studio/providers/:id/key", wrap((req) => this.providers.clearKey(String(req.params.id))));
    app.post("/api/studio/providers/:id/test", wrap((req) => this.providers.testConnection(String(req.params.id))));
    app.post("/api/studio/providers/:id/default", wrap((req) => this.providers.setDefault(String(req.params.id))));

    // routines
    app.get("/api/studio/routines", wrap(() => this.routines.list()));
    app.post("/api/studio/routines", wrap((req) => this.routines.add(req.body || {})));
    app.patch("/api/studio/routines/:id", wrap((req) => this.routines.update(String(req.params.id), req.body || {})));
    app.delete("/api/studio/routines/:id", wrap(async (req) => ({ ok: await this.routines.remove(String(req.params.id)) })));
    app.post("/api/studio/routines/:id/run", wrap((req) => this.routines.runNow(String(req.params.id), this.executeRoutine)));
    app.post("/api/studio/routines/:id/pause", wrap((req) => this.routines.setPaused(String(req.params.id), true)));
    app.post("/api/studio/routines/:id/resume", wrap((req) => this.routines.setPaused(String(req.params.id), false)));

    // skills
    app.get("/api/studio/skills", wrap(() => this.skills.list()));
    app.post("/api/studio/skills", wrap((req) => this.skills.install(req.body || {})));
    app.patch("/api/studio/skills/:id", wrap((req) => this.skills.setEnabled(String(req.params.id), (req.body || {}).enabled === true)));
    app.delete("/api/studio/skills/:id", wrap(async (req) => ({ ok: await this.skills.remove(String(req.params.id)) })));

    // MCP
    app.get("/api/studio/mcp", wrap(() => this.mcp.list()));
    app.post("/api/studio/mcp", wrap((req) => this.mcp.add(req.body || {})));
    app.post("/api/studio/mcp/test", wrap((req) => this.mcp.testInput(req.body || {})));
    app.patch("/api/studio/mcp/:id", wrap((req) => this.mcp.update(String(req.params.id), req.body || {})));
    app.delete("/api/studio/mcp/:id", wrap(async (req) => ({ ok: await this.mcp.remove(String(req.params.id)) })));
    app.post("/api/studio/mcp/:id/test", wrap((req) => this.mcp.testConnection(String(req.params.id))));
    app.post("/api/studio/mcp/:id/enabled", wrap((req) => this.mcp.setEnabled(String(req.params.id), (req.body || {}).enabled === true)));
    app.post("/api/studio/mcp/:id/approve", wrap((req) => this.mcp.approveTools(String(req.params.id), (req.body || {}).tools)));
  }
}

export type { StudioConfig, StudioSectionId, StudioProvider, ProviderTestResult, Routine, StudioSkill, McpServerView, McpTestResult };
export { STUDIO_SECTIONS };
