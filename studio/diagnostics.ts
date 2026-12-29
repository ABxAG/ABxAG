/**
 * Support diagnostics for Control Studio.
 *
 * The report is scrubbed with `shared/redact` before it ever leaves the
 * backend: API-key shapes, bearer tokens, JWTs and long digit runs are
 * replaced, and the studio config is exported without credentials (it never
 * holds any). Log tails are bounded so a giant log cannot bloat the report.
 */
import fs from "node:fs";
import path from "node:path";
import { redact, redactText } from "../shared/redact";
import type { StudioConfig } from "./schema";

export interface DiagnosticsInput {
  appVersion: string;
  dataDir: string;
  studioConfig: StudioConfig;
  counts: {
    providers: number;
    routines: number;
    skills: number;
    mcpServers: number;
  };
  health?: Record<string, unknown>;
  platform?: string;
  arch?: string;
  nodeVersion?: string;
  uptimeSec?: number;
  logTails?: { errors?: string[]; startup?: string[] };
}

export interface DiagnosticsReport {
  generatedAt: string;
  app: { version: string; platform: string; arch: string; node: string };
  backend: { dataDir: string; uptimeSec: number };
  counts: DiagnosticsInput["counts"];
  health: Record<string, unknown>;
  studio: StudioConfig;
  logs: { errors: string[]; startup: string[] };
}

const MAX_TAIL_LINES = 40;
const MAX_TAIL_CHARS = 400;

export function readLogTail(dataDir: string, name: string, lines = MAX_TAIL_LINES): string[] {
  try {
    const file = path.join(dataDir, "logs", name);
    if (!fs.existsSync(file)) return [];
    const stats = fs.statSync(file);
    if (!stats.isFile() || stats.size === 0) return [];
    const bytes = Math.min(stats.size, 64_000);
    const fd = fs.openSync(file, "r");
    try {
      const buffer = Buffer.alloc(bytes);
      fs.readSync(fd, buffer, 0, bytes, stats.size - bytes);
      return buffer
        .toString("utf8")
        .split(/\r?\n/)
        .filter(Boolean)
        .slice(-lines)
        .map((line) => redactText(line, MAX_TAIL_CHARS));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
}

export function buildDiagnostics(input: DiagnosticsInput): DiagnosticsReport {
  return {
    generatedAt: new Date().toISOString(),
    app: {
      version: input.appVersion,
      platform: input.platform ?? process.platform,
      arch: input.arch ?? process.arch,
      node: input.nodeVersion ?? process.version,
    },
    backend: {
      dataDir: input.dataDir,
      uptimeSec: Math.round(input.uptimeSec ?? process.uptime()),
    },
    counts: { ...input.counts },
    health: redact(input.health ?? {}) as Record<string, unknown>,
    studio: redact(input.studioConfig) as StudioConfig,
    logs: {
      errors: (input.logTails?.errors ?? []).slice(-MAX_TAIL_LINES).map((line) => redactText(line, MAX_TAIL_CHARS)),
      startup: (input.logTails?.startup ?? []).slice(-MAX_TAIL_LINES).map((line) => redactText(line, MAX_TAIL_CHARS)),
    },
  };
}
