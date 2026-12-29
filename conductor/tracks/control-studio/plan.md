# Plan — control-studio

## Phase 0 — অডিট ও ডিজাইন
1. ABxAG রিপো (React/Vite/Electron/Express + Python agent) ও Roamies
   feature-map অডিট। ✅
2. ট্র্যাক + PRD (`PRD/control-studio.md`, `docs/PRD/...`) তৈরি ও রেজিস্টার। ✅

## Phase 1 — Control Studio কোর (এই increment)
3. `studio/schema.ts` — `StudioConfig` v1 + normalize/validate/migrate + section
   metadata + secret-free guarantee। ✅
4. `studio/store.ts` — atomic persistence, update/reset/export/import। ✅
5. `studio/providers.ts` — provider CRUD + DPAPI key + SSRF-safe connection test। ✅
6. `studio/routines.ts` — routine CRUD + schedule compute + history + tick। ✅
7. `studio/skills.ts` — manifest validation + local skill store। ✅
8. `studio/mcp.ts` — server registry + initialize/tools-list test (http + stdio)। ✅
9. `studio/diagnostics.ts` — redacted health/log snapshot। ✅
10. `studio/index.ts` — `ControlStudio` facade + `/api/studio/*` routes। ✅
11. `runtime/ABxAGRuntime.ts` — construct, initialize, 30s tick, routes, shutdown। ✅
12. `src/lib/studioApi.ts` + `src/components/studio/*` — ১৪-সেকশন GUI। ✅
13. `SettingsPanel.tsx` — "Control Studio" নেভ আইটেম + launcher। ✅
14. `tests/controlStudio.test.ts` + `package.json` test:agent আপডেট। ✅
15. Verify — lint, test:agent, test:python, secret scan, UI smoke। ✅

## Phase 2 — Voice & Shortcuts (পরবর্তী)
- OS-global hotkeys (Electron globalShortcut) + conflict detection।
- Push-to-talk / hands-free state machine, TTS adapter interface।
- First-run wizard-এর পূর্ণ সংস্করণ (provider → test → voice → permissions)।

## Phase 3 — Screen Understanding & Walkthroughs
- Region selection overlay, consent preview, OCR (Windows.Media.Ocr)।
- ধাপে ধাপে walkthrough highlight + confirmation gate।

## Phase 4 — GUI Agent Hardening
- Action preview/approval UI, pause/cancel, action log, emergency stop UI,
  restricted command policies, allowed directories enforcement।

## Phase 5 — Memory, Reminders & Routines (পূর্ণ)
- Memory review/approval queue, export/delete-all, sync folder।
- Routine builder UI (triggers/conditions/AI steps), run limits, logs।

## Phase 6 — Skills/MCP/Visual Responses
- Skill catalog + signed/trusted remote, isolation, permission review।
- MCP tool approval UI + activity log; cards/diagrams/timeline renderer।

## Phase 7 — Hardening & Release
- Threat model review, accessibility, performance, docs, release notes।
