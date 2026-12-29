# PRD — ABxAG Control Studio

**ট্র্যাক:** `conductor/tracks/control-studio/`
**পূর্ণ ইংরেজি PRD:** `docs/PRD/ABxAG_Roamies_Feature_Integration_PRD.md`
**রেফারেন্স:** Roamies (github.com/KenKaiii/Roamies, AGPL-3.0) — শুধু ফিচার-তালিকা,
কোড/অ্যাসেট কপি করা হয়নি।

## ১. সারসংক্ষেপ

Roamies-এর ব্যবহারকারী-দৃশ্যমান ক্ষমতাগুলো ABxAG-এ स्वतন্ত্রভাবে (clean-room)
নিয়ে আসা এবং সেটিংসের ভিতরে **ABxAG Control Studio** নামের একটি GUI সেন্টার
দেওয়া। এখান থেকে কোড বা JSON এডিট না করেই সব ফিচার চালু/বন্ধ, কনফিগার, টেস্ট ও
মুছে ফেলা যাবে।

## ২. মূল নীতি

- সুরক্ষিত ডিফল্ট: মাইক, স্ক্রিন, ফাইল, GUI automation, routines, MCP ডিফল্টে বন্ধ।
- সিক্রেট কখনো UI/export/log-এ প্লেইনটেক্সটে যাবে না (DPAPI SecretStore)।
- ঝুঁকিপূর্ণ কাজে স্পষ্ট অনুমতি + emergency stop সবসময় সক্রিয়।
- একক vendor-এ বাঁধা নয়: provider adapter গুলো প্লাগ-ইন।
- বিদ্যমান ABxAG অভিজ্ঞতা (3D companion, Gemini Live, desktop agent) অটুট।

## ৩. ফিচার তালিকা (Roamies → ABxAG ম্যাপিং)

| Roamies ফিচার | ABxAG Control Studio সেকশন | অবস্থা (এই increment) |
| --- | --- | --- |
| Desktop companion, looks, notch, game mode | Appearance & Companion | বিদ্যমান + ব্রিজ |
| Push-to-talk, wake word, live talk, spoken replies | Voice & Speech | বিদ্যমান + নতুন সেটিংস |
| Circle to ask, type to ask | Screen & GUI Agent / Shortcuts | সেটিংস (পরবর্তী phase-এ OS hook) |
| Sidekick chat, models & backups | AI & Models | provider manager নতুন |
| Use your apps, safety checks | Screen & GUI Agent + Permissions | বিদ্যমান + সেটিংস |
| Draw on screen, research card | Memory/Visual (পরবর্তী phase) | সেটিংস |
| Background agents, scheduled jobs | Reminders & Routines | routine builder নতুন |
| Skills | Skills & Extensions | manifest store নতুন |
| App connections (MCP) | Connections & MCP | registry + test নতুন |
| Memory & reminders, sync, briefing, focus | Memory & Reminders | ব্রিজ + নতুন সেটিংস |
| Setup guide | Overview / Setup Wizard | নতুন |
| Settings panel | Control Studio (১৪ সেকশন) | নতুন |
| Diagnostics report | Logs & Diagnostics | নতুন (redacted) |
| Updates & what's new | About & Updates | বিদ্যমান আপডেটার ব্রিজ |

## ৪. আর্কিটেকচার

- `studio/*.ts` — schema/store/providers/routines/skills/mcp/diagnostics + facade।
- REST `/api/studio/*` — runtime-এর `registerRoutes` এ ওয়্যার।
- `src/components/studio/*` — React GUI (full-screen overlay, sidebar, search)।
- `SettingsPanel` → নতুন "Control Studio" নেভ আইটেম।

## ৫. নিরাপত্তা

- Provider URL: ক্লাউডের জন্য `assertSafeExternalUrl`; লোকাল (loopback/LAN) শুধু
  provider-এর নিজস্ব test-এ।
- MCP stdio: shell ছাড়া সরাসরি spawn, sanitizado env, কঠোর timeout + kill।
- Routine: per-day limit, max runtime, approval; শেল/কমান্ড সরাসরি নয়।
- Permissions: locked capability (`EXECUTE_DOWNLOAD`, `INSTALL_SOFTWARE`,
  `PURCHASE`, `ACCOUNT_CHANGE`, `POWER_CONTROL`) কখনো allow করা যায় না।
- Export/diagnostics: `redact()` প্রয়োগ; import স্কিমা-ভ্যালিডেটেড।

## ৬. চলমান পর্ব

- Phase 1 (এই increment): Control Studio কোর + ১৪ সেকশন GUI + provider/routine/
  skill/MCP/diagnostics।
- Phase 2: OS-global hotkeys, push-to-talk state machine, TTS adapter, wizard।
- Phase 3: Region capture overlay, OCR, walkthrough highlight।
- Phase 4: GUI agent approval/preview UI, action log, policy limits।
- Phase 5: Memory approval queue, رویটিন builder পূর্ণতা, sync।
- Phase 6: Skill catalog/MCP approval UI, visual response renderer।
- Phase 7: Hardening, accessibility, docs, release।
