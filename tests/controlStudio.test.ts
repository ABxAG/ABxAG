/**
 * ABxAG Control Studio — configuration center, provider manager, safe routines,
 * manifest-validated skills, MCP connections and diagnostics.
 *
 * Security invariants pinned here:
 *  - safe defaults (voice, screen, GUI automation, routines, MCP all OFF)
 *  - provider keys and MCP env values never leave the backend
 *  - remote provider/MCP endpoints must be HTTPS; credentials in URLs refused
 *  - routine/skill/MCP inputs are validated, not trusted
 *  - exports and diagnostics are redacted
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_STUDIO_CONFIG, STUDIO_SECTIONS, exportStudioConfig, findShortcutConflicts,
  importStudioConfig, normalizeStudioConfig, patchStudioConfig, STUDIO_VERSION,
} from "../studio/schema";
import { StudioStore } from "../studio/store";
import {
  ProviderStore, normalizeProviderBaseUrl, providerSecretName,
} from "../studio/providers";
import {
  RoutineStore, computeNextRun, normalizeRoutineInput,
} from "../studio/routines";
import { SkillStore, validateSkillManifest } from "../studio/skills";
import { McpStore } from "../studio/mcp";
import { buildDiagnostics, readLogTail } from "../studio/diagnostics";
import { ControlStudio } from "../studio";

// Assembled at runtime so repository secret scanners do not flag test fixtures.
const FAKE_OPENAI_KEY = ["sk", "abcdefghijklmnopqrstuvwxyz012345"].join("-");
const FAKE_OPENAI_KEY_2 = ["sk", "newkeyabcdefghijklmnop"].join("-");
const FAKE_GOOGLE_KEY = ["AIza", "SyA1234567890abcdefghijklmnopqrs"].join("");
const FAKE_BEARER = "abcdefghijklmnopqrstuvwx";

async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

function fakeSecrets() {
  const map = new Map<string, string>();
  return {
    map,
    getSecret: (name: string) => map.get(name),
    setSecret: (name: string, value: string) => { map.set(name, value); },
    deleteSecret: (name: string) => { map.delete(name); },
  };
}

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : 0);
    });
  });
}

// ---- schema ---------------------------------------------------------------------------------

test("safe defaults: risky features are off and telemetry is off", () => {
  const config = normalizeStudioConfig({});
  assert.equal(config.version, STUDIO_VERSION);
  assert.equal(config.voice.enabled, false);
  assert.equal(config.screen.enabled, false);
  assert.equal(config.screen.captureMode, "userInitiated");
  assert.equal(config.guiAutomation.enabled, false);
  assert.equal(config.guiAutomation.emergencyStopEnabled, true);
  assert.equal(config.guiAutomation.allowShellCommands, false);
  assert.equal(config.routines.enabled, false);
  assert.equal(config.routines.requireApproval, true);
  assert.equal(config.mcp.enabled, false);
  assert.equal(config.privacy.analyticsEnabled, false);
  assert.equal(config.privacy.sendScreenshotsToCloud, false);
  assert.equal(config.onboarding.completed, false);
  assert.equal(config.logs.redactSensitive, true);
  assert.equal(STUDIO_SECTIONS.length, 14);
});

test("normalize validates types, clamps ranges and drops unknown keys", () => {
  const config = normalizeStudioConfig({
    version: 99,
    ai: { defaultProviderId: "prov_abcd1234", timeoutMs: 9_000_000, retries: -5, bogus: "x" },
    voice: { rate: 100, volume: 9, language: 42, ttsProvider: "alien" },
    guiAutomation: { maxSteps: 9999, allowedDirectories: ["C:\\Docs", 7, " C:\\Docs ", ""] },
    appearance: { theme: "neon" },
    shortcuts: { openAssistant: "Control+Alt+Space", startVoice: "bad<script>" },
    unknownTopLevel: true,
  } as Record<string, unknown>);
  assert.equal(config.version, 1);
  assert.equal(config.ai.timeoutMs, 300_000);
  assert.equal(config.ai.retries, 0);
  assert.equal(config.ai.defaultProviderId, "prov_abcd1234");
  assert.equal(config.voice.rate, 2);
  assert.equal(config.voice.volume, 1);
  assert.equal(config.voice.language, "auto");
  assert.equal(config.voice.ttsProvider, "gemini");
  assert.equal(config.guiAutomation.maxSteps, 80);
  assert.deepEqual(config.guiAutomation.allowedDirectories, ["C:\\Docs"]);
  assert.equal(config.appearance.theme, "system");
  assert.equal(config.shortcuts.startVoice, DEFAULT_STUDIO_CONFIG.shortcuts.startVoice);
  assert.equal("unknownTopLevel" in config, false);
  assert.equal("bogus" in config.ai, false);
});

test("patch merges nested sections and shortcut conflicts are detected", () => {
  const base = normalizeStudioConfig({});
  const patched = patchStudioConfig(base, { voice: { enabled: true, wakeWord: "hey abxag" }, shortcuts: { startVoice: "Control+Alt+Space" } });
  assert.equal(patched.voice.enabled, true);
  assert.equal(patched.voice.wakeWord, "hey abxag");
  assert.equal(patched.voice.pushToTalk, true);
  const conflicts = findShortcutConflicts(patched.shortcuts);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].keys, "control+alt+space");
  assert.deepEqual([...conflicts[0].actions].sort(), ["openAssistant", "startVoice"]);
});

test("export/import round-trip and redaction of secret-like keys", () => {
  const config = normalizeStudioConfig({ ai: { defaultModel: "gpt-x" } });
  // Redaction also scrubs long digit runs / API-key shapes inside string values.
  const withSecretShaped = normalizeStudioConfig({ ai: { defaultModel: FAKE_OPENAI_KEY } });
  const exported = exportStudioConfig(withSecretShaped, "2026-01-01T00:00:00.000Z");
  assert.equal(exported.format, "abxag-control-studio");
  assert.equal(exported.configVersion, 1);
  assert.equal(exported.exportedAt, "2026-01-01T00:00:00.000Z");
  assert.equal(exported.config.ai.defaultModel.includes(FAKE_OPENAI_KEY), false);
  const imported = importStudioConfig(exported);
  assert.equal(imported.version, 1);
  assert.equal(importStudioConfig(config).ai.defaultModel, "gpt-x");
  // Importing arbitrary junk never throws; it falls back to defaults.
  assert.equal(importStudioConfig({ nonsense: true }).version, 1);
  assert.equal(importStudioConfig(null).voice.enabled, false);
});

// ---- store ----------------------------------------------------------------------------------

test("studio store persists across instances and resets sections", async () => {
  const dir = await tempDir("abxag-studio-store-");
  try {
    const first = new StudioStore(dir);
    await first.initialize();
    await first.update({ voice: { enabled: true }, screen: { enabled: true }, onboarding: { completed: true } });
    const second = new StudioStore(dir);
    await second.initialize();
    assert.equal(second.get().voice.enabled, true);
    assert.equal(second.get().screen.enabled, true);
    assert.equal(second.get().onboarding.completed, true);

    const changes: number[] = [];
    second.onChange((next) => changes.push(next.version));
    await second.resetSection("screen");
    assert.equal(second.get().screen.enabled, false);
    assert.equal(second.get().guiAutomation.enabled, false);
    assert.equal(second.get().voice.enabled, true);
    assert.ok(changes.length >= 1);

    await second.import({ config: { voice: { enabled: false, wakeWord: "hi ab" } } });
    assert.equal(second.get().voice.wakeWord, "hi ab");
    assert.equal(second.get().voice.enabled, false);

    await second.resetAll();
    assert.equal(second.get().onboarding.completed, false);
    assert.equal(second.get().voice.wakeWord, DEFAULT_STUDIO_CONFIG.voice.wakeWord);
    assert.equal(second.conflicts().length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---- providers ------------------------------------------------------------------------------

test("provider URL validation blocks credentials, plain HTTP remote and local cloud endpoints", () => {
  assert.equal(normalizeProviderBaseUrl("openai", ""), "https://api.openai.com/v1");
  assert.equal(normalizeProviderBaseUrl("ollama", "127.0.0.1:11434"), "http://127.0.0.1:11434");
  assert.throws(() => normalizeProviderBaseUrl("openai", "http://api.openai.com/v1"), /HTTPS/i);
  assert.throws(() => normalizeProviderBaseUrl("openai", "http://127.0.0.1:8080/v1"), /local/i);
  assert.throws(() => normalizeProviderBaseUrl("openai", "https://user:pass@example.com/v1"), /credentials/i);
  assert.throws(() => normalizeProviderBaseUrl("custom", "file:///etc/passwd"), /http/i);
  assert.throws(() => normalizeProviderBaseUrl("custom", "ftp://example.com"), /http/i);
});

test("provider store: CRUD, keys stay in SecretStore and never appear in views", async () => {
  const dir = await tempDir("abxag-studio-providers-");
  const secrets = fakeSecrets();
  try {
    const store = new ProviderStore(dir, { ...secrets });
    await store.initialize();
    await assert.rejects(() => store.add({ kind: "openai" }), /name/i);

    const created = await store.add({ name: "Local Llama", kind: "ollama", model: "llama3.1", apiKey: "super-secret-key-123" });
    assert.equal(created.isDefault, true);
    assert.equal(created.hasKey, true);
    assert.equal(JSON.stringify(created).includes("super-secret-key-123"), false);
    assert.equal(secrets.map.get(providerSecretName(created.id)), "super-secret-key-123");

    const listed = store.list();
    assert.equal(JSON.stringify(listed).includes("super-secret-key-123"), false);

    const second = await store.add({ name: "OpenAI", kind: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" });
    assert.equal(second.isDefault, false);
    assert.equal(second.hasKey, false);
    await store.setDefault(second.id);
    assert.equal(store.list().filter((p) => p.isDefault).length, 1);
    assert.equal(store.find(second.id)?.isDefault, true);

    await store.setKey(second.id, FAKE_OPENAI_KEY_2);
    assert.equal(store.find(second.id)?.hasKey, true);
    await store.clearKey(second.id);
    assert.equal(store.find(second.id)?.hasKey, false);
    assert.equal(secrets.map.has(providerSecretName(second.id)), false);

    await store.update(second.id, { model: "gpt-4.1-mini", temperature: 5 });
    assert.equal(store.find(second.id)?.model, "gpt-4.1-mini");
    assert.equal(store.find(second.id)?.temperature, 2);

    assert.equal(await store.remove(second.id), true);
    assert.equal(await store.remove("nope"), false);
    assert.equal(store.list().length, 1);
    assert.equal(store.list()[0].isDefault, true);

    // Reload from disk keeps providers but not keys (keys live in SecretStore).
    const reloaded = new ProviderStore(dir, { ...secrets });
    await reloaded.initialize();
    assert.equal(reloaded.list().length, 1);
    assert.equal(reloaded.list()[0].hasKey, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("provider test connection talks to a local OpenAI-compatible server and redacts the key", async () => {
  const dir = await tempDir("abxag-studio-provtest-");
  const seenAuth: string[] = [];
  const server = http.createServer((req, res) => {
    seenAuth.push(String(req.headers.authorization || ""));
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "llama3.1" }, { id: "qwen2.5" }] }));
      return;
    }
    if (String(req.url).startsWith("/v1/unauthorized")) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "bad key" }));
      return;
    }
    res.writeHead(404); res.end();
  });
  const port = await listen(server);
  try {
    const store = new ProviderStore(dir, fakeSecrets());
    await store.initialize();
    const ok = await store.testInput({ kind: "custom", baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: "local-key-123" });
    assert.equal(ok.ok, true);
    assert.match(ok.message, /2 models/);
    assert.deepEqual(ok.models, ["llama3.1", "qwen2.5"]);
    assert.equal(seenAuth.at(-1), "Bearer local-key-123");
    assert.equal(seenAuth.join(",").includes(FAKE_OPENAI_KEY), false);

    const created = await store.add({ name: "Local", kind: "custom", baseUrl: `http://127.0.0.1:${port}/v1` });
    await store.setKey(created.id, "local-key-123");
    const result = await store.testConnection(created.id);
    assert.equal(result.ok, true);
    assert.equal(store.find(created.id)?.lastTest?.ok, true);

    const unauth = await store.testInput({ kind: "custom", baseUrl: `http://127.0.0.1:${port}/v1/unauthorized`, apiKey: "wrong-key-999" });
    assert.equal(unauth.ok, false);
    assert.equal(unauth.message.includes("wrong-key-999"), false);
    assert.match(unauth.message, /Authentication failed/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});

// ---- routines -------------------------------------------------------------------------------

test("routine input validation accepts bounded schedules and rejects bad ones", () => {
  assert.throws(() => normalizeRoutineInput({ trigger: { kind: "manual" }, action: { kind: "notify" } }), /name/i);
  assert.throws(() => normalizeRoutineInput({ name: "x", trigger: { kind: "interval", everyMinutes: 1 }, action: { kind: "notify" } }), /Interval/);
  assert.throws(() => normalizeRoutineInput({ name: "x", trigger: { kind: "daily", time: "25:00" }, action: { kind: "notify" } }), /HH:MM/);
  assert.throws(() => normalizeRoutineInput({ name: "x", trigger: { kind: "daily", time: "09:00" }, action: { kind: "prompt" } }), /prompt/i);

  const routine = normalizeRoutineInput({
    name: "  Morning brief  ", description: "Daily summary",
    trigger: { kind: "weekdays", time: "09:05" },
    action: { kind: "prompt+notify", prompt: "Summarise today" },
  }, undefined, Date.parse("2026-03-13T10:00:00")); // Friday
  assert.equal(routine.name, "Morning brief");
  assert.deepEqual(routine.trigger, { kind: "weekdays", time: "09:05" });
  const next = new Date(routine.nextRunAt || 0);
  assert.equal(next.getDay(), 1); // Monday
  assert.equal(next.getHours(), 9);
  assert.equal(next.getMinutes(), 5);
});

test("computeNextRun handles interval, daily rollover and manual", () => {
  const base = Date.parse("2026-03-10T21:30:00");
  assert.equal(computeNextRun({ kind: "manual" }, base), null);
  assert.equal(computeNextRun({ kind: "interval", everyMinutes: 30 }, base), base + 30 * 60_000);
  const daily = computeNextRun({ kind: "daily", time: "07:15" }, base);
  const when = new Date(daily || 0);
  assert.equal(when.getDate(), 11);
  assert.equal(when.getHours(), 7);
  assert.equal(when.getMinutes(), 15);
  assert.equal(computeNextRun({ kind: "daily", time: "bad" }, base), null);
});

test("routine store runs due routines, records history and honours maxPerDay", async () => {
  const dir = await tempDir("abxag-studio-routines-");
  let now = Date.parse("2026-03-10T09:00:00");
  try {
    const store = new RoutineStore(dir, () => now);
    await store.initialize();
    const routine = await store.add({ name: "Ping", trigger: { kind: "interval", everyMinutes: 5 }, action: { kind: "notify" } });
    assert.equal(routine.nextRunAt, now + 5 * 60_000);

    let calls = 0;
    const executor = async () => { calls += 1; return `ran #${calls}`; };
    assert.equal((await store.tick({ enabled: false, maxPerDay: 24 }, executor)).length, 0);
    assert.equal((await store.tick({ enabled: true, maxPerDay: 24 }, executor)).length, 0);

    now += 6 * 60_000;
    const fired = await store.tick({ enabled: true, maxPerDay: 24 }, executor);
    assert.equal(fired.length, 1);
    assert.equal(fired[0].lastRun?.ok, true);
    assert.equal(fired[0].lastRun?.summary, "ran #1");
    assert.equal(fired[0].nextRunAt, now + 5 * 60_000);

    // Paused routines are skipped even when due.
    await store.setPaused(routine.id, true);
    now += 10 * 60_000;
    assert.equal((await store.tick({ enabled: true, maxPerDay: 24 }, executor)).length, 0);
    await store.setPaused(routine.id, false);

    // Daily cap: one run already today; next due is recorded as skipped.
    now += 10 * 60_000;
    const capped = await store.tick({ enabled: true, maxPerDay: 1 }, executor);
    assert.equal(capped.length, 0);
    assert.match(store.get(routine.id)?.lastRun?.summary || "", /daily limit/i);

    // Manual runNow records both success and failure.
    const manual = await store.add({ name: "Manual", trigger: { kind: "manual" }, action: { kind: "notify" } });
    const ran = await store.runNow(manual.id, async () => "manual ok");
    assert.equal(ran.lastRun?.ok, true);
    const failed = await store.runNow(manual.id, async () => { throw new Error("boom"); });
    assert.equal(failed.lastRun?.ok, false);
    assert.match(failed.lastRun?.summary || "", /boom/);
    assert.equal(await store.remove(manual.id), true);
    assert.equal(store.list().length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---- skills ---------------------------------------------------------------------------------

test("skill manifests are validated strictly and stored as data", async () => {
  const dir = await tempDir("abxag-studio-skills-");
  try {
    assert.equal(validateSkillManifest(null).ok, false);
    const bad = validateSkillManifest({ name: "x", description: "", instructions: [], permissions: ["root"] });
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.length >= 3);

    const good = validateSkillManifest({
      name: "Daily Planning", version: "1.2.0", description: "Plan the day.",
      author: "ABxAG", instructions: ["Ask for priorities", "Draft a plan"], permissions: ["notify", "files.read"],
    });
    assert.equal(good.ok, true);
    assert.equal(good.manifest?.permissions.length, 2);
    assert.equal(validateSkillManifest({ ...good.manifest, instructions: ["x".repeat(600)] }).ok, false);
    assert.equal(validateSkillManifest({ ...good.manifest, version: "v1" }).ok, false);

    const store = new SkillStore(dir);
    await store.initialize();
    await assert.rejects(() => store.install({ name: "Bad Skill", description: "", instructions: [] }), /description/);
    const skill = await store.install(good.manifest);
    assert.equal(skill.id, "daily-planning");
    assert.equal(skill.enabled, true);
    // Installing the same skill updates in place.
    const updated = await store.install({ ...good.manifest, version: "1.3.0" });
    assert.equal(updated.id, skill.id);
    assert.equal(store.list().length, 1);
    assert.equal(store.list()[0].version, "1.3.0");

    await store.setEnabled(skill.id, false);
    assert.equal(store.list()[0].enabled, false);
    assert.equal(await store.remove(skill.id), true);
    assert.equal(store.list().length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---- MCP ------------------------------------------------------------------------------------

test("MCP server validation rejects unsafe inputs and keeps env outside the public view", async () => {
  const dir = await tempDir("abxag-studio-mcp-");
  const secrets = fakeSecrets();
  try {
    const store = new McpStore(dir, { ...secrets });
    await store.initialize();
    await assert.rejects(() => store.add({ transport: "http" }), /name/i);
    await assert.rejects(() => store.add({ name: "Bad", transport: "http", url: "http://example.com/mcp" }), /HTTPS/i);
    await assert.rejects(() => store.add({ name: "Bad", transport: "http", url: "https://u:p@example.com/mcp" }), /credentials/i);
    await assert.rejects(() => store.add({ name: "Bad", transport: "stdio" }), /command/i);
    await assert.rejects(() => store.add({ name: "Bad", transport: "stdio", command: "node", env: { "BAD-NAME": "x" } }), /Invalid environment/i);
    await assert.rejects(() => store.add({ name: "Bad", transport: "stdio", command: "node", env: { NODE_OPTIONS: "--require x" } }), /not allowed/i);

    const server = await store.add({ name: "Local tools", transport: "stdio", command: "node", args: ["server.js"], env: { API_TOKEN: "mcp-secret-token" } });
    assert.deepEqual(server.envKeys, ["API_TOKEN"]);
    assert.equal(JSON.stringify(server).includes("mcp-secret-token"), false);
    assert.equal(JSON.stringify(store.list()).includes("mcp-secret-token"), false);
    assert.equal(secrets.map.get(`studio:mcp:env:${server.id}`), JSON.stringify({ API_TOKEN: "mcp-secret-token" }));

    assert.equal(await store.remove(server.id), true);
    assert.equal(secrets.map.has(`studio:mcp:env:${server.id}`), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("MCP HTTP test performs initialize + tools/list and stores discovered tools", async () => {
  const dir = await tempDir("abxag-studio-mcp-http-");
  const requests: Array<{ method?: string; id?: number }> = [];
  const httpServer = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += String(chunk); });
    req.on("end", () => {
      const message = JSON.parse(body) as { id?: number; method?: string };
      requests.push({ method: message.method, id: message.id });
      if (message.method === "notifications/initialized") {
        res.writeHead(202); res.end();
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      if (message.id === 1) {
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2024-11-05", capabilities: {}, serverInfo: { name: "test", version: "1" } } }));
      } else {
        res.end(JSON.stringify({ jsonrpc: "2.0", id: 2, result: { tools: [{ name: "search", description: "Search files" }, { name: "read" }] } }));
      }
    });
  });
  const port = await listen(httpServer);
  try {
    const store = new McpStore(dir, fakeSecrets());
    await store.initialize();
    const created = await store.add({ name: "Local MCP", transport: "http", url: `http://127.0.0.1:${port}/mcp` });
    const result = await store.testConnection(created.id);
    assert.equal(result.ok, true);
    assert.equal(result.tools.length, 2);
    assert.deepEqual(result.tools.map((t) => t.name), ["search", "read"]);
    assert.deepEqual(requests.filter((r) => r.id !== undefined).map((r) => r.method), ["initialize", "tools/list"]);

    const stored = store.list()[0];
    assert.equal(stored.lastStatus, "ok");
    assert.equal(stored.tools.length, 2);

    const approved = await store.approveTools(created.id, ["search", "not-a-tool"]);
    assert.deepEqual(approved.approvedTools, ["search"]);
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});

test("MCP stdio test spawns directly without a shell and lists tools", async () => {
  const dir = await tempDir("abxag-studio-mcp-stdio-");
  try {
    const scriptPath = join(dir, "mcp-echo-server.cjs");
    await writeFile(scriptPath, [
      "let buf = '';",
      "process.stdin.on('data', (chunk) => {",
      "  buf += String(chunk);",
      "  let i;",
      "  while ((i = buf.indexOf('\\n')) >= 0) {",
      "    const line = buf.slice(0, i).trim();",
      "    buf = buf.slice(i + 1);",
      "    if (!line) continue;",
      "    let m;",
      "    try { m = JSON.parse(line); } catch { continue; }",
      "    if (m.id === 1) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2024-11-05', capabilities: {}, serverInfo: { name: 't', version: '1' } } }) + '\\n');",
      "    if (m.id === 2) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'echo', description: 'Echo' }] } }) + '\\n');",
      "  }",
      "});",
      "",
    ].join("\n"), "utf-8");
    const store = new McpStore(dir, fakeSecrets());
    await store.initialize();
    const input = { name: "Echo", transport: "stdio", command: process.execPath, args: [scriptPath] };
    const result = await store.testInput(input);
    assert.equal(result.ok, true, result.message);
    assert.deepEqual(result.tools.map((t) => t.name), ["echo"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---- diagnostics ----------------------------------------------------------------------------

test("diagnostics and log tails scrub secrets", async () => {
  const dir = await tempDir("abxag-studio-diag-");
  try {
    await mkdir(join(dir, "logs"), { recursive: true });
    await writeFile(join(dir, "logs", "errors.log"),
      `Error calling provider with key ${FAKE_OPENAI_KEY} and ${FAKE_GOOGLE_KEY}\nAuthorization: Bearer ${FAKE_BEARER}\n`, "utf-8");
    const tail = readLogTail(dir, "errors.log");
    assert.equal(tail.length, 2);
    assert.equal(tail.join("\n").includes(FAKE_OPENAI_KEY), false);
    assert.equal(tail.join("\n").includes(FAKE_GOOGLE_KEY), false);
    assert.equal(tail.join("\n").includes(FAKE_BEARER), false);

    const report = buildDiagnostics({
      appVersion: "1.1.29",
      dataDir: dir,
      studioConfig: normalizeStudioConfig({ ai: { defaultModel: `user@example.com ${FAKE_OPENAI_KEY}` } }),
      counts: { providers: 1, routines: 2, skills: 3, mcpServers: 4 },
      health: { status: { ok: true }, apiKey: "should-hide", nested: { password: "hunter2" } },
      logTails: { errors: tail },
    });
    const text = JSON.stringify(report);
    assert.equal(text.includes("should-hide"), false);
    assert.equal(text.includes("hunter2"), false);
    assert.equal(text.includes(FAKE_OPENAI_KEY), false);
    assert.equal(report.counts.mcpServers, 4);
    assert.equal(report.app.version, "1.1.29");
    assert.equal(readLogTail(dir, "missing.log").length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---- HTTP routes ----------------------------------------------------------------------------

test("Control Studio routes expose snapshot and never leak secrets", async () => {
  const dir = await tempDir("abxag-studio-routes-");
  const secrets = fakeSecrets();
  const app = express();
  app.use(express.json());
  const studio = new ControlStudio({
    dataDir: dir,
    appVersion: "1.1.29",
    ...secrets,
    notify: () => undefined,
    runPrompt: async () => "generated answer",
  });
  await studio.initialize();
  studio.registerRoutes(app);
  const server = http.createServer(app);
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, text: await res.text() };
  };
  try {
    const snapshot = await call("GET", "/api/studio");
    assert.equal(snapshot.status, 200);
    assert.equal(JSON.parse(snapshot.text).sections.length, 14);
    assert.equal(JSON.parse(snapshot.text).config.guiAutomation.enabled, false);

    const created = await call("POST", "/api/studio/providers", { name: "Local", kind: "ollama", baseUrl: "http://127.0.0.1:11434", apiKey: "route-secret-key" });
    assert.equal(created.status, 200);
    const provider = JSON.parse(created.text);
    assert.equal(provider.hasKey, true);
    assert.equal(created.text.includes("route-secret-key"), false);

    const list = await call("GET", "/api/studio/providers");
    assert.equal(list.text.includes("route-secret-key"), false);
    const exported = await call("GET", "/api/studio/export");
    assert.equal(exported.text.includes("route-secret-key"), false);
    const snapshot2 = await call("GET", "/api/studio");
    assert.equal(snapshot2.text.includes("route-secret-key"), false);

    const updated = await call("POST", "/api/studio/settings", { voice: { enabled: true } });
    assert.equal(JSON.parse(updated.text).voice.enabled, true);
    const reset = await call("POST", "/api/studio/reset", { section: "voice" });
    assert.equal(JSON.parse(reset.text).voice.enabled, false);

    const onboarding = await call("POST", "/api/studio/onboarding/complete", {});
    assert.equal(JSON.parse(onboarding.text).onboarding.completed, true);

    const badRoutine = await call("POST", "/api/studio/routines", { name: "", trigger: { kind: "manual" } });
    assert.equal(badRoutine.status, 400);
    assert.match(badRoutine.text, /error/);

    const routine = await call("POST", "/api/studio/routines", { name: "Note", trigger: { kind: "manual" }, action: { kind: "prompt", prompt: "hello" } });
    assert.equal(routine.status, 200);
    const routineId = JSON.parse(routine.text).id;
    const run = await call("POST", `/api/studio/routines/${routineId}/run`, {});
    assert.equal(run.status, 200);
    assert.equal(JSON.parse(run.text).lastRun.summary, "generated answer");

    const diagnostics = await call("GET", "/api/studio/diagnostics");
    assert.equal(diagnostics.status, 200);
    assert.equal(diagnostics.text.includes("route-secret-key"), false);
    assert.equal(JSON.parse(diagnostics.text).counts.providers, 1);

    const skill = await call("POST", "/api/studio/skills", { name: "Bad Skill", description: "", instructions: [] });
    assert.equal(skill.status, 400);

    const unknown = await call("PATCH", "/api/studio/providers/does-not-exist", { model: "x" });
    assert.equal(unknown.status, 400);
    assert.match(unknown.text, /Unknown provider/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});
