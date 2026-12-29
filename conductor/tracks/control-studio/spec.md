# Spec — control-studio

## লক্ষ্য (Goal)

ABxAG-এ Roamies-এর সমতুল্য (feature parity) ক্ষমতাগুলো নিয়ে আসা এবং সেটিংসের
ভিতরে **ABxAG Control Studio** নামের একটি GUI কন্ট্রোল সেন্টার দেওয়া, যেখান
থেকে কোড/JSON না ছুঁয়ে সব কিছু কনফিগার করা যায়।

## মূল নীতি

1. **GUI-ই প্রধান কনফিগ:** সাধারণ সেটআপের জন্য JSON/YAML/সোর্স এডিট লাগবে না।
2. **নিরাপদ ডিফল্ট:** মাইক, স্ক্রিন, ফাইল, GUI automation, routines, MCP —
   সব ডিফল্টে বন্ধ; চালু না করা পর্যন্ত কিছুই কল হয় না।
3. **সিক্রেট আলাদা:** API key গুলো OS-protected `SecretStore` (DPAPI) এ থাকে;
   Studio config/export/log-এ কখনো প্লেইনটেক্সট সিক্রেট যায় না।
4. **স্পষ্ট অনুমতি:** ঝুঁকিপূর্ণ কাজে confirmation, MCP/server/permission
   approval, emergency stop সবসময় কাজ করবে।
5. **ABxAG-এর পরিচয় অটুট:** বিদ্যমান Gemini Live, 3D companion, desktop agent,
   cognition ও Electron shell অক্ষুণ্ণ থাকবে।
6. **কপি নয়:** Roamies (AGPL-3.0) শুধু রেফারেন্স; স্বতন্ত্র বাস্তবায়ন।

## ফাংশনাল স্কোপ (Control Studio-র ১৪টি সেকশন)

1. **Overview** — ফিচার স্টেটাস, সেটআপ চেকলিস্ট, দ্রুত টগল, স্বাগত উইজার্ড।
2. **AI & Models** — provider যোগ/সম্পাদনা/টেস্ট/মুছে ফেলা (OpenAI-compatible,
   Anthropic-compatible, Gemini, Ollama, LM Studio, custom), key সেভ (masked),
   ডিফল্ট/ভিশন মডেল, fallback, timeout/retry, local-only।
3. **Voice & Speech** — voice on/off, push-to-talk, hands-free, wake word,
   ভাষা, TTS provider/voice/rate/volume, পাঠানোর আগে ট্রান্সক্রিপ্ট নিশ্চিতকরণ;
   বিদ্যমান ABxAG ভয়েস সেটিংসের সাথে ব্রিজ।
4. **Screen & GUI Agent** — স্ক্রিন ক্যাপচার অনুমতি, capture mode, region,
   quality, OCR, retention; automation master switch, approval policy, max steps,
   allowed directories, emergency stop।
5. **Memory & Context** — memory on/off, approval, retention, storage mode;
   মেমোরি লিস্ট/সার্চ/মুছে ফেলা।
6. **Reminders & Routines** — রিমাইন্ডার (বিদ্যমান scheduler) + নতুন routine
   builder (manual/interval/daily/weekdays), run-now, pause/resume, history।
7. **Skills & Extensions** — নিরাপদ skill manifest (manifest validation, কোনো
   অবাধ কোড এক্সিকিউশন নয়), enable/disable/remove + শেখা skill-এর তালিকা।
8. **Connections & MCP** — MCP server যোগ/টেস্ট/tools/permission/remove।
9. **Appearance & Companion** — companion/overlay/graphics/character সেটিংসের
   সাথে ব্রিজ + স্টুডিও appearance।
10. **Permissions & Privacy** — capability matrix (locked capability কখনো
    "ask"-এর নিচে নয়), message confirmation mode, privacy টগল, telemetry =
    ডিফল্ট বন্ধ।
11. **Shortcuts & Commands** — গ্লোবাল শর্টকাট(Conflict detection সহ), reset,
    emergency stop shortcut।
12. **Storage & Sync** — ডেটা লোকেশন, redacted export/import, section/all
    reset, backup/sync folder।
13. **Logs & Diagnostics** — স্বাস্থ্য রিপোর্ট (redacted), ডাউনলোড, retention।
14. **About & Updates** — ভার্সন, লাইসেন্স/অ্যাট্রিবিউশন, লিংক, আপডেট মোড।

## আর্কিটেকচার

- **Backend `studio/`** (নতুন, `runtime/ABxAGRuntime.ts` এ ওয়্যার করা):
  - `schema.ts` — `StudioConfig` v1, validation/normalization/migration।
  - `store.ts` — atomic JSON persistence (`<data>/control-studio.v1.json`)।
  - `providers.ts` — provider registry + connection test (SSRF-safe)।
  - `routines.ts` — নিরাপদ routine scheduler + history।
  - `skills.ts` — manifest-validated local skills।
  - `mcp.ts` — MCP server registry + initialize/tools/list test।
  - `diagnostics.ts` — redacted health/log snapshot।
  - `index.ts` — `ControlStudio` facade + REST routes `/api/studio/*`।
- **Frontend**:
  - `src/lib/studioApi.ts` — টাইপড ক্লায়েন্ট।
  - `src/components/studio/*` — Control Studio GUI (overlay)।
  - `SettingsPanel.tsx` — নতুন "Control Studio" নেভ আইটেম (লাuncher)।
- **Routes**: `/api/studio`, `/api/studio/settings`, `/api/studio/reset`,
  `/api/studio/export`, `/api/studio/import`, `/api/studio/providers*`,
  `/api/studio/routines*`, `/api/studio/skills*`, `/api/studio/mcp*`,
  `/api/studio/diagnostics`, `/api/studio/status`, `/api/studio/onboarding/complete`।

## নিরাপত্তা ও গোপনীয়তা

- সব সিক্রেট `getSecret/setSecret` অ্যাবস্ট্রাকশনের মাধ্যমে; UI শুধু `hasKey` দেখে।
- Local provider URL (loopback/LAN) শুধু provider test-এ অনুমোদিত; cloud URL
  `assertSafeExternalUrl` দিয়ে যাচাই।
- MCP stdio: shell নয়, সরাসরি spawn; env sanitizado; strict timeout + kill।
- Routine: maxPerDay, maxRunMinutes, permission/approval; consequential action
  ডিফল্টে অনুমতি ছাড়া চলে না।
- Export/import ও diagnostics-এ `redact()`।
- Permission locked set (`EXECUTE_DOWNLOAD`, `INSTALL_SOFTWARE`, `PURCHASE`,
  `ACCOUNT_CHANGE`, `POWER_CONTROL`) কখনো "allow" করা যায় না।

## Acceptance Criteria (এই Increment)

- Settings → **Control Studio** খুললে ১৪টি সেকশনের GUI দেখা যায়, search কাজ করে।
- Provider GUI থেকে যোগ, key সেভ (masked), টেস্ট, ডিফল্ট সেট, মুছে ফেলা যায়।
- Routine তৈরি/run-now/pause/delete + history কাজ করে; scheduler tick চলে।
- Skill manifest validate হয়, MCP server যোগ/টেস্ট/remove হয়।
- সব সেটিংস restart-জুড়ে থাকে; section/all reset + redacted export/import।
- Unit/integration test: normalization, redaction, provider test (local HTTP),
  routine compute/validation, skill/manifest, MCP validation, diagnostics।
- `npm run lint` + `npm run test:agent` + `test:python` সবুজ।

## Verify

`npm run lint` · `npm run test:agent` (increment-এ নতুন `tests/controlStudio.test.ts`) ·
`npm run test:python` · secret scan · dev/UI smoke (Playwright)।
