/**
 * Safe routines / scheduled agents for Control Studio.
 *
 * A routine is a small, bounded job: it either notifies the user or asks the
 * configured AI model for a short answer (optionally notifying afterwards).
 * There is no shell command execution and no arbitrary script entry point.
 * Every run is recorded; runs are de-duplicated and skipped while paused.
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { readJsonFile, writeJsonFile } from "../shared/jsonFile";

export type RoutineTriggerKind = "manual" | "interval" | "daily" | "weekdays";
export type RoutineActionKind = "notify" | "prompt" | "prompt+notify";

export interface RoutineTrigger {
  kind: RoutineTriggerKind;
  /** interval only: 5..10080 minutes. */
  everyMinutes?: number;
  /** daily / weekdays only: local "HH:MM" (24h). */
  time?: string;
}

export interface RoutineAction {
  kind: RoutineActionKind;
  prompt?: string;
  title?: string;
}

export interface RoutineRun {
  at: string;
  ok: boolean;
  summary: string;
}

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

interface RoutineFile {
  version: 1;
  routines: Routine[];
}

const MAX_ROUTINES = 50;
const MAX_RUN_HISTORY = 20;
const TRIGGER_KINDS: readonly RoutineTriggerKind[] = ["manual", "interval", "daily", "weekdays"];
const ACTION_KINDS: readonly RoutineActionKind[] = ["notify", "prompt", "prompt+notify"];

export function parseClock(time: unknown): { hours: number; minutes: number } | null {
  if (typeof time !== "string") return null;
  const match = time.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes };
}

/** Next due time in local time; `manual` never schedules itself. */
export function computeNextRun(trigger: RoutineTrigger, fromMs: number): number | null {
  if (trigger.kind === "manual") return null;
  if (trigger.kind === "interval") {
    const minutes = Math.max(5, Math.round(Number(trigger.everyMinutes) || 60));
    return fromMs + minutes * 60_000;
  }
  const clock = parseClock(trigger.time);
  if (!clock) return null;
  const next = new Date(fromMs);
  next.setSeconds(0, 0);
  next.setHours(clock.hours, clock.minutes, 0, 0);
  if (next.getTime() <= fromMs) next.setDate(next.getDate() + 1);
  if (trigger.kind === "weekdays") {
    while (next.getDay() === 0 || next.getDay() === 6) next.setDate(next.getDate() + 1);
  }
  return next.getTime();
}

function normalizeTrigger(input: unknown): RoutineTrigger {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const kind = TRIGGER_KINDS.includes(raw.kind as RoutineTriggerKind) ? (raw.kind as RoutineTriggerKind) : "manual";
  if (kind === "interval") {
    const every = Number(raw.everyMinutes);
    if (!Number.isFinite(every) || every < 5 || every > 10_080) throw new Error("Interval must be between 5 minutes and 7 days.");
    return { kind, everyMinutes: Math.round(every) };
  }
  if (kind === "daily" || kind === "weekdays") {
    const clock = parseClock(raw.time);
    if (!clock) throw new Error("Time must be in HH:MM (24-hour) format.");
    return { kind, time: `${String(clock.hours).padStart(2, "0")}:${String(clock.minutes).padStart(2, "0")}` };
  }
  return { kind: "manual" };
}

function normalizeAction(input: unknown, fallbackTitle: string): RoutineAction {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const kind = ACTION_KINDS.includes(raw.kind as RoutineActionKind) ? (raw.kind as RoutineActionKind) : "notify";
  const title = (typeof raw.title === "string" ? raw.title : fallbackTitle).trim().slice(0, 120) || fallbackTitle;
  if (kind === "notify") return { kind, title };
  const prompt = (typeof raw.prompt === "string" ? raw.prompt : "").trim().slice(0, 4_000);
  if (!prompt) throw new Error("A prompt is required for AI routine actions.");
  return { kind, title, prompt };
}

export function normalizeRoutineInput(input: unknown, existing?: Routine, now = Date.now()): Routine {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const name = (typeof raw.name === "string" ? raw.name : existing?.name ?? "").trim().slice(0, 80);
  if (!name) throw new Error("Routine name is required.");
  const description = (typeof raw.description === "string" ? raw.description : existing?.description ?? "").trim().slice(0, 400);
  const trigger = normalizeTrigger(raw.trigger ?? existing?.trigger);
  const action = normalizeAction(raw.action ?? existing?.action, name);
  const enabled = typeof raw.enabled === "boolean" ? raw.enabled : existing?.enabled ?? true;
  const paused = typeof raw.paused === "boolean" ? raw.paused : existing?.paused ?? false;
  const timestamp = new Date(now).toISOString();
  const scheduleActive = enabled && !paused;
  const nextRunAt = scheduleActive ? computeNextRun(trigger, now) : null;
  return {
    id: existing?.id ?? `routine_${randomUUID().slice(0, 8)}`,
    name,
    description,
    trigger,
    action,
    enabled,
    paused,
    nextRunAt,
    createdAt: existing?.createdAt ?? timestamp,
    updatedAt: timestamp,
    lastRun: existing?.lastRun ?? null,
    runs: existing?.runs ?? [],
  };
}

export type RoutineExecutor = (routine: Routine) => Promise<string>;

export class RoutineStore {
  readonly file: string;
  private routines: Routine[] = [];
  private loaded = false;
  private readonly running = new Set<string>();

  constructor(private readonly dataDir: string, private readonly now: () => number = Date.now) {
    this.file = path.join(dataDir, "studio-routines.v1.json");
  }

  async initialize(): Promise<void> {
    if (this.loaded) return;
    const raw = await readJsonFile<RoutineFile | null>(this.file, null);
    if (raw && Array.isArray(raw.routines)) {
      this.routines = raw.routines.filter((item) => item && typeof item.id === "string").slice(0, MAX_ROUTINES);
    }
    this.loaded = true;
  }

  private async persist(): Promise<void> {
    await writeJsonFile(this.file, { version: 1, routines: this.routines } satisfies RoutineFile);
  }

  list(): Routine[] {
    return this.routines
      .map((routine) => structuredClone(routine))
      .sort((a, b) => (a.nextRunAt ?? Number.MAX_SAFE_INTEGER) - (b.nextRunAt ?? Number.MAX_SAFE_INTEGER));
  }

  get(id: string): Routine | null {
    const routine = this.routines.find((item) => item.id === id);
    return routine ? structuredClone(routine) : null;
  }

  async add(input: unknown): Promise<Routine> {
    if (this.routines.length >= MAX_ROUTINES) throw new Error(`At most ${MAX_ROUTINES} routines can be stored.`);
    const routine = normalizeRoutineInput(input, undefined, this.now());
    this.routines.push(routine);
    await this.persist();
    return structuredClone(routine);
  }

  async update(id: string, patch: unknown): Promise<Routine> {
    const index = this.routines.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Unknown routine.");
    const next = normalizeRoutineInput({ ...this.routines[index], ...(patch as Record<string, unknown> || {}) }, this.routines[index], this.now());
    this.routines[index] = next;
    await this.persist();
    return structuredClone(next);
  }

  async remove(id: string): Promise<boolean> {
    const index = this.routines.findIndex((item) => item.id === id);
    if (index < 0) return false;
    this.routines.splice(index, 1);
    await this.persist();
    return true;
  }

  async setPaused(id: string, paused: boolean): Promise<Routine> {
    const index = this.routines.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Unknown routine.");
    const routine = this.routines[index];
    routine.paused = paused;
    routine.enabled = true;
    routine.updatedAt = new Date(this.now()).toISOString();
    routine.nextRunAt = paused ? null : computeNextRun(routine.trigger, this.now());
    await this.persist();
    return structuredClone(routine);
  }

  private recordRun(routine: Routine, run: RoutineRun): void {
    routine.lastRun = run;
    routine.runs = [run, ...routine.runs].slice(0, MAX_RUN_HISTORY);
  }

  /** Execute a routine immediately (manual "Run now"). */
  async runNow(id: string, executor: RoutineExecutor): Promise<Routine> {
    const index = this.routines.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Unknown routine.");
    if (this.running.has(id)) throw new Error("This routine is already running.");
    const routine = this.routines[index];
    this.running.add(id);
    try {
      const at = new Date(this.now()).toISOString();
      try {
        const summary = (await executor(structuredClone(routine))).slice(0, 500);
        this.recordRun(routine, { at, ok: true, summary });
      } catch (error) {
        const summary = (error instanceof Error ? error.message : String(error)).slice(0, 500);
        this.recordRun(routine, { at, ok: false, summary });
      }
      routine.updatedAt = new Date(this.now()).toISOString();
      routine.nextRunAt = routine.enabled && !routine.paused ? computeNextRun(routine.trigger, this.now()) : null;
      await this.persist();
      return structuredClone(routine);
    } finally {
      this.running.delete(id);
    }
  }

  /**
   * Fire every due routine. Respects the per-day cap (`maxPerDay`) and skips
   * routines that are paused, disabled or already running.
   */
  async tick(options: { enabled: boolean; maxPerDay: number }, executor: RoutineExecutor): Promise<Routine[]> {
    if (!options.enabled) return [];
    const now = this.now();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const maxPerDay = Math.max(1, Math.round(options.maxPerDay) || 24);
    const fired: Routine[] = [];
    let changed = false;
    for (const routine of this.routines) {
      if (!routine.enabled || routine.paused || routine.nextRunAt === null || routine.trigger.kind === "manual") continue;
      if (routine.nextRunAt > now) continue;
      if (this.running.has(routine.id)) continue;
      const todayRuns = routine.runs.filter((run) => Date.parse(run.at) >= startOfDay.getTime()).length;
      if (todayRuns >= maxPerDay) {
        this.recordRun(routine, {
          at: new Date(now).toISOString(),
          ok: false,
          summary: `Skipped — daily limit (${maxPerDay} runs) reached.`,
        });
        routine.nextRunAt = computeNextRun(routine.trigger, now);
        routine.updatedAt = new Date(now).toISOString();
        changed = true;
        continue;
      }
      this.running.add(routine.id);
      try {
        const at = new Date(now).toISOString();
        try {
          const summary = (await executor(structuredClone(routine))).slice(0, 500);
          this.recordRun(routine, { at, ok: true, summary });
        } catch (error) {
          this.recordRun(routine, { at, ok: false, summary: (error instanceof Error ? error.message : String(error)).slice(0, 500) });
        }
        routine.updatedAt = new Date(now).toISOString();
        routine.nextRunAt = computeNextRun(routine.trigger, now);
        changed = true;
        fired.push(structuredClone(routine));
      } finally {
        this.running.delete(routine.id);
      }
    }
    if (changed) await this.persist();
    return fired;
  }
}
