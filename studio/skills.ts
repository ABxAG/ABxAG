/**
 * Manifest-validated local skills for Control Studio.
 *
 * A skill is data only: a name, description, a list of instruction steps and an
 * explicit permission list. Nothing is executed on install or load — scripts
 * or remote code are never run, which keeps the "untrusted until reviewed"
 * rule from the PRD.
 */
import path from "node:path";
import { readJsonFile, writeJsonFile } from "../shared/jsonFile";

export const SKILL_PERMISSIONS = [
  "notify",
  "screen.read",
  "files.read",
  "files.write",
  "clipboard",
  "web",
  "automation",
] as const;

export type SkillPermission = (typeof SKILL_PERMISSIONS)[number];

export interface SkillManifest {
  name: string;
  version: string;
  description: string;
  author?: string;
  instructions: string[];
  permissions: SkillPermission[];
}

export interface StudioSkill extends SkillManifest {
  id: string;
  enabled: boolean;
  installedAt: string;
  updatedAt: string;
}

interface SkillFile {
  version: 1;
  skills: StudioSkill[];
}

export interface SkillValidation {
  ok: boolean;
  errors: string[];
  manifest?: SkillManifest;
}

const MAX_SKILLS = 100;
const NAME_RE = /^[a-z0-9][a-z0-9 _-]{1,63}$/i;
const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:[-+][0-9A-Za-z.-]{1,20})?$/;

export function slugifySkillName(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "skill";
}

/** Validate an untrusted manifest. Returns readable errors instead of throwing. */
export function validateSkillManifest(input: unknown): SkillValidation {
  const errors: string[] = [];
  const raw = (input && typeof input === "object" && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!NAME_RE.test(name)) errors.push("name must be 2-64 characters (letters, digits, space, _ or -).");
  const version = raw.version === undefined ? "1.0.0" : typeof raw.version === "string" ? raw.version.trim() : "";
  if (!VERSION_RE.test(version)) errors.push("version must look like 1.0.0.");
  const description = typeof raw.description === "string" ? raw.description.trim() : "";
  if (!description) errors.push("description is required.");
  if (description.length > 400) errors.push("description must be at most 400 characters.");
  const author = raw.author === undefined ? undefined : typeof raw.author === "string" ? raw.author.trim().slice(0, 80) : "";
  if (raw.author !== undefined && typeof raw.author !== "string") errors.push("author must be a string.");
  if (!Array.isArray(raw.instructions)) errors.push("instructions must be an array of steps.");
  const instructions = Array.isArray(raw.instructions)
    ? raw.instructions.filter((step): step is string => typeof step === "string").map((step) => step.trim()).filter(Boolean)
    : [];
  if (Array.isArray(raw.instructions) && instructions.length === 0) errors.push("at least one instruction step is required.");
  if (instructions.length > 50) errors.push("a skill can have at most 50 steps.");
  if (instructions.some((step) => step.length > 500)) errors.push("each instruction step must be at most 500 characters.");
  const permissionsInput = raw.permissions === undefined ? [] : raw.permissions;
  const permissions: SkillPermission[] = [];
  if (!Array.isArray(permissionsInput)) {
    errors.push("permissions must be an array.");
  } else {
    for (const item of permissionsInput) {
      if (typeof item !== "string" || !(SKILL_PERMISSIONS as readonly string[]).includes(item)) {
        errors.push(`unknown permission "${String(item)}" (allowed: ${SKILL_PERMISSIONS.join(", ")}).`);
      } else if (!permissions.includes(item as SkillPermission)) {
        permissions.push(item as SkillPermission);
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    manifest: {
      name,
      version,
      description,
      ...(author ? { author } : {}),
      instructions,
      permissions,
    },
  };
}

export class SkillStore {
  readonly file: string;
  private skills: StudioSkill[] = [];
  private loaded = false;

  constructor(private readonly dataDir: string, private readonly now: () => number = Date.now) {
    this.file = path.join(dataDir, "studio-skills.v1.json");
  }

  async initialize(): Promise<void> {
    if (this.loaded) return;
    const raw = await readJsonFile<SkillFile | null>(this.file, null);
    if (raw && Array.isArray(raw.skills)) {
      this.skills = raw.skills.filter((item) => item && typeof item.id === "string").slice(0, MAX_SKILLS);
    }
    this.loaded = true;
  }

  private async persist(): Promise<void> {
    await writeJsonFile(this.file, { version: 1, skills: this.skills } satisfies SkillFile);
  }

  list(): StudioSkill[] {
    return this.skills.map((skill) => structuredClone(skill));
  }

  async install(input: unknown): Promise<StudioSkill> {
    const validation = validateSkillManifest(input);
    if (!validation.ok || !validation.manifest) throw new Error(validation.errors.join(" "));
    const manifest = validation.manifest;
    const id = slugifySkillName(manifest.name);
    if (this.skills.length >= MAX_SKILLS) throw new Error(`At most ${MAX_SKILLS} skills can be installed.`);
    const timestamp = new Date(this.now()).toISOString();
    const existing = this.skills.find((skill) => skill.id === id);
    if (existing) {
      existing.version = manifest.version;
      existing.description = manifest.description;
      existing.author = manifest.author;
      existing.instructions = manifest.instructions;
      existing.permissions = manifest.permissions;
      existing.updatedAt = timestamp;
      await this.persist();
      return structuredClone(existing);
    }
    const skill: StudioSkill = { ...manifest, id, enabled: true, installedAt: timestamp, updatedAt: timestamp };
    this.skills.push(skill);
    await this.persist();
    return structuredClone(skill);
  }

  async setEnabled(id: string, enabled: boolean): Promise<StudioSkill> {
    const skill = this.skills.find((item) => item.id === id);
    if (!skill) throw new Error("Unknown skill.");
    skill.enabled = Boolean(enabled);
    skill.updatedAt = new Date(this.now()).toISOString();
    await this.persist();
    return structuredClone(skill);
  }

  async remove(id: string): Promise<boolean> {
    const index = this.skills.findIndex((item) => item.id === id);
    if (index < 0) return false;
    this.skills.splice(index, 1);
    await this.persist();
    return true;
  }
}
