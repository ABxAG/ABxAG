/**
 * Persistent store for the Control Studio configuration.
 *
 * Writes are atomic (`shared/jsonFile`), so a crash cannot leave a truncated
 * document. The store keeps an in-memory copy and notifies listeners after
 * every change so the runtime can react (fan-out to the renderer, companion).
 */
import path from "node:path";
import { readJsonFile, writeJsonFile } from "../shared/jsonFile";
import {
  DEFAULT_STUDIO_CONFIG,
  STUDIO_VERSION,
  exportStudioConfig,
  findShortcutConflicts,
  importStudioConfig,
  normalizeStudioConfig,
  patchStudioConfig,
  type StudioConfig,
  type StudioSectionId,
} from "./schema";

const SECTION_KEYS: Record<Exclude<StudioSectionId, "about">, Array<keyof StudioConfig>> = {
  overview: ["onboarding"],
  ai: ["ai"],
  voice: ["voice"],
  screen: ["screen", "guiAutomation"],
  memory: ["memory"],
  reminders: ["reminders", "routines"],
  skills: ["skills"],
  mcp: ["mcp"],
  appearance: ["appearance", "assistant"],
  privacy: ["privacy"],
  shortcuts: ["shortcuts"],
  storage: ["storage"],
  logs: ["logs"],
};

export class StudioStore {
  private readonly file: string;
  private config: StudioConfig = normalizeStudioConfig(DEFAULT_STUDIO_CONFIG);
  private readonly listeners = new Set<(config: StudioConfig, previous: StudioConfig) => void>();
  private loaded = false;

  constructor(private readonly dataDir: string) {
    this.file = path.join(dataDir, "control-studio.v1.json");
  }

  async initialize(): Promise<StudioConfig> {
    if (this.loaded) return this.get();
    const raw = await readJsonFile<unknown>(this.file, null);
    this.config = raw ? normalizeStudioConfig(raw) : normalizeStudioConfig(DEFAULT_STUDIO_CONFIG);
    this.loaded = true;
    // Persist the normalized document so a stale/corrupt file is healed once.
    if (!raw) await this.persist();
    return this.get();
  }

  get(): StudioConfig {
    return structuredClone(this.config);
  }

  onChange(listener: (config: StudioConfig, previous: StudioConfig) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async update(patch: unknown): Promise<StudioConfig> {
    const previous = this.config;
    const next = patchStudioConfig(previous, patch);
    this.config = next;
    await this.persist();
    if (JSON.stringify(previous) !== JSON.stringify(next)) {
      for (const listener of this.listeners) {
        try {
          listener(this.get(), structuredClone(previous));
        } catch {
          /* a listener failure must not break saving */
        }
      }
    }
    return this.get();
  }

  async resetSection(section: string): Promise<StudioConfig> {
    if (section === "all") return this.resetAll();
    const keys = SECTION_KEYS[section as Exclude<StudioSectionId, "about">];
    if (!keys) return this.get();
    const previous = this.config;
    const defaults = normalizeStudioConfig(DEFAULT_STUDIO_CONFIG);
    const next: Record<string, unknown> = { ...previous };
    for (const key of keys) next[key] = (defaults as unknown as Record<string, unknown>)[key];
    next.version = STUDIO_VERSION;
    this.config = normalizeStudioConfig(next);
    await this.persist();
    for (const listener of this.listeners) {
      try {
        listener(this.get(), structuredClone(previous));
      } catch {
        /* ignore */
      }
    }
    return this.get();
  }

  async resetAll(): Promise<StudioConfig> {
    const previous = this.config;
    this.config = normalizeStudioConfig(DEFAULT_STUDIO_CONFIG);
    await this.persist();
    for (const listener of this.listeners) {
      try {
        listener(this.get(), structuredClone(previous));
      } catch {
        /* ignore */
      }
    }
    return this.get();
  }

  /** Export config with metadata; secrets are never part of the config. */
  export(): ReturnType<typeof exportStudioConfig> {
    return exportStudioConfig(this.config);
  }

  async import(input: unknown): Promise<StudioConfig> {
    const previous = this.config;
    this.config = importStudioConfig(input);
    await this.persist();
    for (const listener of this.listeners) {
      try {
        listener(this.get(), structuredClone(previous));
      } catch {
        /* ignore */
      }
    }
    return this.get();
  }

  conflicts(): ReturnType<typeof findShortcutConflicts> {
    return findShortcutConflicts(this.config.shortcuts);
  }

  private async persist(): Promise<void> {
    await writeJsonFile(this.file, this.config);
  }
}
