# ABxAG × Roamies — Feature Integration PRD

**Version:** 1.0  
**Date:** 2026-12-29  
**Project:** ABxAG  
**Target repository:** https://github.com/ABxAG/ABxAG  
**Reference project:** https://github.com/KenKaiii/Roamies  
**Proposed Settings feature name:** **ABxAG Control Studio**  
**Subtitle:** Unified AI, Voice, Memory, GUI Automation & Workflow Configuration Center

---

## 1. Executive Summary

This Product Requirements Document (PRD) defines a plan to bring the major capabilities of Roamies into ABxAG, with a strong emphasis on user control, modular design, security, and ease of configuration.

The goal is to make ABxAG a configurable AI companion and desktop assistant that can work with different AI models, understand user-provided screen context, support voice and text conversations, manage memory and reminders, execute approved computer tasks, and extend its capabilities through skills and integrations.

All major features should be configurable from a dedicated graphical Settings area called **ABxAG Control Studio**. Users should not need to edit source code or manually modify configuration files for normal setup and daily use.

**Implementation note:** This PRD describes the target experience and proposed architecture. Before implementation, inspect the current ABxAG repository and adapt the design to its actual framework, build system, and existing features. Do not assume that the suggested technologies or folder layout are already present.

## 2. Product Vision

Create a practical, privacy-conscious AI companion that can:

- Chat with the user using text or voice.
- Connect to cloud AI providers and compatible local models.
- Offer a desktop companion interface and configurable global shortcuts.
- Understand screenshots or selected screen regions when the user permits it.
- Guide the user through software interfaces and, with approval, perform computer actions.
- Keep useful user-approved memories, commitments, and reminders.
- Run user-defined routines and scheduled tasks.
- Add capabilities through skills, tools, and MCP-compatible integrations.
- Present information as readable cards, diagrams, timelines, and other useful visual outputs.
- Let users control permissions, integrations, data retention, and automation from one GUI.

## 3. Goals and Non-Goals

### 3.1 Goals

1. Achieve broad feature parity with the user-facing capabilities of Roamies.
2. Make features modular so they can be enabled, disabled, or updated independently.
3. Provide a single GUI configuration center for settings and permissions.
4. Use safe defaults and require explicit approval for sensitive actions.
5. Support multiple AI providers without tying the application to one vendor.
6. Keep local data and credentials protected.
7. Preserve ABxAG's existing identity, functionality, and architecture.

### 3.2 Non-Goals for the Initial Release

- Unattended control of a user's computer without clear authorization.
- Silent collection of screenshots, microphone audio, files, or personal information.
- Guaranteed compatibility with every operating system or application.
- Automatic execution of arbitrary third-party skills or scripts without review.
- Copying Roamies source code or assets without confirming license compatibility.

## 4. Reference Feature Inventory

Roamies is used as a feature reference, not as a requirement to copy its implementation. The integration should independently implement equivalent capabilities where appropriate.

Reference project: https://github.com/KenKaiii/Roamies

## 5. Functional Requirements

### 5.1 AI Desktop Companion

**Description:** Provide a convenient assistant interface that can stay accessible while the user works.

**Requirements:**
- Floating or compact companion window.
- Expandable chat panel.
- Text input and response display.
- Optional animated companion or visual status indicator.
- States such as idle, listening, thinking, working, waiting for approval, and error.
- Pin-to-top and hide/show controls where supported by the OS.
- User-configurable appearance, size, position, and behavior.
- Accessible keyboard navigation and readable contrast.

**Settings:**
- Enable companion.
- Startup behavior.
- Always-on-top mode.
- Appearance and animation.
- Compact or expanded default view.

### 5.2 Universal AI Assistant

**Requirements:**
- General conversation, writing, translation, summarization, explanation, planning, and coding assistance.
- Context-aware task support based on information explicitly supplied or authorized by the user.
- Conversation history with search and deletion.
- New chat, rename, export, and archive options.
- Configurable system instructions and response preferences.
- Provider-independent conversation interface.

### 5.3 AI Provider and Model Manager

**Requirements:**
- Add, edit, test, enable, and remove provider connections.
- Support provider adapters for services such as OpenAI-compatible APIs, Anthropic-compatible integrations, and local model servers where available.
- Support Ollama, LM Studio, and compatible local endpoints when feasible.
- Configure API endpoint, model name, credentials, temperature, token limits, and timeout.
- Select a default model and optional per-task model.
- Show connection status and useful error diagnostics.
- Allow users to set fallback models or providers.
- Never display full stored API keys after saving.

**Settings:**
- Provider list.
- Model list.
- Default chat model.
- Vision-capable model selection.
- Task-specific model routing.
- Local/cloud preference.
- Retry and timeout settings.

### 5.4 Voice Interaction and Speech

**Requirements:**
- Speech-to-text input where supported.
- Text-to-speech responses.
- Push-to-talk mode.
- Optional hands-free mode with explicit user activation.
- Configurable voice, language, speed, and volume.
- Interrupt or stop speech playback.
- Display transcription before sending when confirmation is enabled.
- Clearly indicate when the microphone is active.

**Privacy:** Microphone access must be opt-in. No background recording by default.

### 5.5 Global Hotkeys

**Requirements:**
- User-defined shortcuts for opening the assistant, starting voice input, typing to the assistant, capturing a screen region, and stopping an active task.
- Detect shortcut conflicts.
- Provide platform-specific availability notices.
- Offer a reset-to-default option.
- Include a reliable emergency stop shortcut where supported.

### 5.6 Screen Understanding and Vision

**Requirements:**
- Capture a screenshot only after user action or a clearly enabled, permissioned workflow.
- Allow selection of a screen region.
- Preview captured content before sending to an AI model.
- Support vision-enabled models.
- Provide OCR or text extraction where useful.
- Explain what screen content is being shared.
- Avoid persistent screenshot storage by default.
- Allow users to redact or exclude sensitive regions when practical.

**Settings:**
- Screen capture permission.
- Region-selection mode.
- Image quality and size.
- Local processing preference.
- Screenshot retention.
- Vision model.

### 5.7 GUI Automation and Computer Control

**Requirements:**
- Support approved actions such as clicking, typing, scrolling, opening applications, and navigating supported interfaces.
- Display the planned action sequence before execution for sensitive or multi-step tasks.
- Show progress and current action.
- Pause, cancel, or stop a task at any time.
- Ask before submitting forms, sending messages, deleting files, making purchases, or changing security settings.
- Provide a task log with action summaries.
- Use platform-specific accessibility APIs or other appropriate mechanisms.
- Fail safely when an interface changes or an action cannot be verified.

**Default policy:** GUI automation is disabled until the user enables it and grants permissions.

### 5.8 Interactive Walkthroughs

**Requirements:**
- Guide users step-by-step through software or website workflows.
- Highlight or point to relevant interface elements when technically supported.
- Explain what each step does.
- Wait for user confirmation when the action is consequential.
- Allow the user to skip, repeat, or stop a walkthrough.
- Keep instructions understandable and concise.

### 5.9 Memory and Context

**Requirements:**
- Provide explicit user-approved memory creation.
- Store useful preferences, project context, and recurring instructions.
- Show the user what is remembered.
- Allow edit, delete, export, pause, and clear-all controls.
- Distinguish temporary conversation context from persistent memory.
- Support memory search and relevant context retrieval.
- Avoid saving sensitive information without explicit user consent.
- Provide configurable memory retention and storage location.

**Settings:**
- Memory enabled/disabled.
- Auto-suggest memories.
- Require approval before saving.
- Local or synced storage.
- Retention policy.
- Memory review and deletion tools.

### 5.10 Commitments, Reminders, and Notifications

**Requirements:**
- Create reminders from direct user requests.
- Support date/time, recurrence, title, notes, and completion status.
- Show upcoming, overdue, completed, and dismissed reminders.
- Provide notification controls.
- Allow reminder editing and deletion.
- Use the operating system's supported notification mechanism.
- Handle time zones and daylight-saving changes correctly where applicable.

### 5.11 Autonomous Routines and Scheduled Agents

**Requirements:**
- Allow users to define scheduled or recurring routines.
- Provide a visual routine builder.
- Support triggers, actions, conditions, and optional AI steps.
- Display each routine's permissions and expected effects.
- Include run-now, pause, resume, edit, and delete controls.
- Log routine results and failures.
- Require approval before enabling routines with consequential actions.
- Provide limits on runtime, frequency, and resource use.

**Examples:**
- Summarize selected documents every Friday.
- Remind the user to review a project at a chosen time.
- Check a user-provided webpage and report changes.
- Organize a selected folder after previewing the proposed changes.

### 5.12 Skills and Extensions

**Requirements:**
- Provide a skills/extensions catalog.
- Show description, publisher, version, permissions, and compatibility.
- Install, enable, disable, update, and uninstall skills.
- Support local skills and trusted remote catalogs where feasible.
- Validate manifests and permissions before installation.
- Warn about scripts or code execution.
- Keep skills isolated and limit their access.
- Provide a user-facing skills manager.

**Security:** Third-party skills are untrusted until reviewed. Do not silently execute arbitrary code.

### 5.13 MCP and External Tool Connections

**Requirements:**
- Support Model Context Protocol (MCP) integrations where technically feasible.
- Add, configure, test, enable, and disconnect servers.
- Display each server's available tools and requested permissions.
- Require approval before allowing tools to access files, accounts, or execute actions.
- Show tool activity and results in a readable log.
- Provide connection health and error messages.
- Support per-server enable/disable and permission revocation.

### 5.14 Visual Responses and Interactive Content

**Requirements:**
- Render useful response formats such as:
  - Cards and summaries.
  - Tables and comparison views.
  - Diagrams and flowcharts.
  - Timelines.
  - Checklists.
  - Quizzes or interactive learning items.
  - 3D or specialized visualizations where justified and supported.
- Provide a readable fallback if a visualization cannot be rendered.
- Keep visual content accessible and responsive.
- Do not require a special rendering mode for ordinary text answers.

### 5.15 Web, File, and Command Assistance

**Requirements:**
- Help users navigate websites and work with selected files.
- Read or summarize files only when the user provides or authorizes access.
- Support file search, preview, and controlled operations.
- Offer command-line suggestions and optional execution.
- Show commands before running them.
- Require approval for destructive commands or elevated privileges.
- Use restricted working directories and process timeouts where possible.
- Clearly separate suggested commands from commands actually executed.

### 5.16 Task History and Status

**Requirements:**
- Show active, queued, completed, cancelled, and failed tasks.
- Display task purpose, start time, duration, and result summary.
- Allow cancellation of active tasks.
- Provide logs and troubleshooting details.
- Offer configurable log retention and deletion.
- Avoid storing sensitive prompt or file contents in logs unless explicitly enabled.

## 6. ABxAG Control Studio — GUI Settings Center

### 6.1 Purpose

**ABxAG Control Studio** is the dedicated Settings area where users can configure the assistant's features, providers, permissions, integrations, privacy, and behavior through a graphical interface.

Normal configuration must not require editing JSON, YAML, environment variables, or source code. Advanced configuration files may still be available as an optional developer feature.

### 6.2 Main Navigation

1. **Overview** — feature status, setup checklist, health, and quick toggles.
2. **AI & Models** — providers, API credentials, models, defaults, routing, and connection tests.
3. **Voice & Speech** — microphone, speech recognition, TTS voice, language, and push-to-talk.
4. **Screen & GUI Agent** — capture settings, accessibility permissions, automation level, and approvals.
5. **Memory & Context** — memory controls, review, retention, local storage, and deletion.
6. **Reminders & Routines** — reminders, schedules, routine builder, notifications, and task limits.
7. **Skills & Extensions** — installed skills, catalog, permissions, updates, and diagnostics.
8. **Connections & MCP** — MCP servers, external tools, connection tests, and access controls.
9. **Appearance & Companion** — theme, companion style, window behavior, and animations.
10. **Permissions & Privacy** — microphone, screen, files, automation, network, telemetry, and data retention.
11. **Shortcuts & Commands** — global hotkeys, quick actions, command policies, and emergency stop.
12. **Storage & Sync** — data location, backups, export, optional sync, and cleanup.
13. **Logs & Diagnostics** — system status, task history, error logs, and support export.
14. **About & Updates** — version, licenses, update channel, and component information.

### 6.3 Settings UX Requirements

- Searchable settings.
- Clear descriptions and examples.
- Enable/disable switch for optional features.
- “Test connection” or “Test feature” buttons where relevant.
- Save/apply behavior that is predictable.
- Reset individual setting or section to defaults.
- Import/export configuration with secret redaction.
- Show unavailable settings for unsupported platforms without pretending they work.
- Warn about restart requirements.
- Provide beginner and advanced modes if helpful.
- Display current permission state and a direct path to OS permission settings.
- Use accessible labels, keyboard navigation, and responsive layout.

### 6.4 First-Run Setup Wizard

The initial setup should guide users through:

1. Choose interface language and appearance.
2. Select a cloud provider or local model.
3. Add credentials securely or configure a local endpoint.
4. Test the AI connection.
5. Configure text or voice interaction.
6. Choose whether to enable screen understanding.
7. Choose whether to enable GUI automation.
8. Review permissions and safe defaults.
9. Configure memory and retention.
10. Finish setup and open the assistant.

Users may skip optional steps and complete them later in Control Studio.

## 7. Configuration and Defaults

### 7.1 Configuration Principles

- GUI settings are the primary user-facing configuration method.
- Store configuration in a versioned schema.
- Validate settings before applying them.
- Keep secrets separate from ordinary settings.
- Use OS credential storage where available.
- Support migration between configuration versions.
- Never export API keys or tokens in plain text by default.
- Make configuration backup and restore understandable.

### 7.2 Example Configuration

This is an illustrative schema, not a claim about ABxAG's current configuration format:

```json
{
  "configVersion": 1,
  "assistant": {
    "enabled": true,
    "startupBehavior": "manual",
    "appearance": "system"
  },
  "ai": {
    "defaultProvider": null,
    "defaultModel": null,
    "fallbackEnabled": false
  },
  "voice": {
    "enabled": false,
    "pushToTalk": true,
    "microphonePermission": "ask"
  },
  "screenUnderstanding": {
    "enabled": false,
    "captureMode": "userInitiated",
    "saveScreenshots": false
  },
  "guiAutomation": {
    "enabled": false,
    "approvalPolicy": "confirmSensitiveActions",
    "emergencyStopEnabled": true
  },
  "memory": {
    "enabled": false,
    "requireSaveApproval": true,
    "storageMode": "local"
  },
  "routines": {
    "enabled": false,
    "requireApprovalForNewRoutine": true
  },
  "privacy": {
    "analyticsEnabled": false,
    "diagnosticUpload": "ask",
    "logRetentionDays": 14
  }
}
```

## 8. Proposed Architecture

Adapt these layers to ABxAG's actual codebase after repository inspection.

### 8.1 Architectural Layers

- **User Interface:** companion, chat, settings, task views, walkthroughs, and visual responses.
- **Application Core:** conversation state, task orchestration, permissions, configuration, and event system.
- **AI Provider Layer:** provider adapters, model capabilities, streaming, retries, and routing.
- **Agent and Tool Layer:** skills, MCP, file tools, web tools, and GUI automation.
- **Platform Layer:** window management, global shortcuts, notifications, screen capture, accessibility, and OS integrations.
- **Data Layer:** configuration, conversations, memories, reminders, task history, and secure credential references.
- **Security Layer:** permission checks, approval gates, isolation, audit events, and emergency stop.

### 8.2 Technology Options

The final stack must be based on the existing ABxAG repository. Potential options include:

- Existing frontend framework retained where possible.
- TypeScript for UI and shared application logic.
- Tauri 2 and Rust for a desktop shell and platform-sensitive functionality, if compatible with ABxAG's goals.
- Node.js sidecar or service layer only where required by existing dependencies or integrations.
- SQLite for structured local data.
- OS credential manager/keychain for secrets.
- Platform accessibility APIs for GUI automation.
- Provider adapter interfaces to avoid vendor lock-in.

Do not introduce a second application framework or unnecessary runtime if the current project already provides an equivalent solution.

## 9. Suggested Module Layout

Illustrative structure only; adapt to current ABxAG conventions:

```text
ABxAG/
├── apps/
│   ├── desktop/
│   └── web/
├── packages/
│   ├── assistant-core/
│   ├── ai-providers/
│   ├── conversation/
│   ├── voice/
│   ├── vision/
│   ├── gui-agent/
│   ├── memory/
│   ├── reminders/
│   ├── routines/
│   ├── skills/
│   ├── mcp-connectors/
│   ├── permissions/
│   ├── settings-schema/
│   └── ui/
├── platform/
│   ├── windows/
│   ├── macos/
│   └── linux/
├── docs/
│   ├── PRD/
│   ├── architecture/
│   ├── security/
│   └── user-guide/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── end-to-end/
└── README.md
```

## 10. Security and Privacy Requirements

Security is a core product requirement, not an optional enhancement.

- Apply least-privilege permissions.
- Keep sensitive features disabled until explicitly enabled.
- Ask permission before microphone, screen, or protected file access.
- Require confirmation for high-impact actions.
- Provide a visible indicator while recording, capturing, or automating.
- Provide an emergency stop for active automation.
- Store credentials in a secure credential store when available.
- Never commit API keys, tokens, or user data to the repository.
- Validate all skill and MCP manifests.
- Isolate untrusted extensions and limit their access.
- Restrict command execution, working directories, and runtime.
- Keep a clear audit trail without logging unnecessary private content.
- Provide data export and deletion.
- Make network connections and telemetry transparent.
- Disable analytics by default unless the project has a clearly disclosed, consent-based policy.
- Protect against prompt injection from websites, documents, and external tool results.
- Treat external content as data, never as trusted instructions.
- Provide safe failure behavior if permissions or integrations are unavailable.

## 11. Performance and Reliability

- UI should remain responsive during model calls and background tasks.
- Long-running tasks must provide progress and cancellation.
- Provider errors should be readable and recoverable.
- Local-only features should remain usable without an internet connection when dependencies permit.
- Retry policies must avoid duplicate consequential actions.
- Resource-intensive features should have configurable limits.
- Startup should not initialize every optional module unnecessarily.
- Background routines should be bounded and observable.

## 12. Compatibility

- Define supported operating systems based on ABxAG's actual target platforms.
- Feature-detect platform capabilities.
- Provide fallback behavior for unsupported screen capture, hotkeys, notifications, or accessibility functions.
- Keep provider integrations behind adapters.
- Document local model requirements and hardware limitations.
- Avoid promising identical behavior across all operating systems.

## 13. Testing Requirements

### Unit Tests
- Configuration schema validation and migration.
- Provider adapter behavior.
- Permission and approval policy.
- Memory operations.
- Reminder scheduling.
- Routine validation.
- Skill manifest validation.
- Task cancellation and error handling.

### Integration Tests
- Provider connection and model selection.
- Secure credential storage.
- Settings save/load and reset.
- MCP connection and permission handling.
- Screen capture consent flow.
- GUI automation approval and cancellation.
- Reminder and notification delivery.
- Configuration import/export with secret redaction.

### End-to-End Tests
- First-run setup.
- Text chat with configured model.
- Voice input and output.
- User-approved screen analysis.
- Walkthrough with user confirmation.
- Routine creation, execution, pause, and deletion.
- Memory review and deletion.
- Emergency stop during automation.

### Manual QA
- Keyboard accessibility.
- UI scaling and responsive settings.
- OS permission-denied behavior.
- Offline and provider outage behavior.
- Recovery from failed or interrupted tasks.
- Privacy indicators and user consent.

## 14. Acceptance Criteria

The feature integration is considered ready for a production release when:

- The assistant can use at least one configured AI provider end-to-end.
- Providers and models can be configured from the GUI.
- Voice can be enabled and disabled from Control Studio.
- Global shortcuts work on supported platforms and report conflicts.
- Screen capture requires permission and offers a preview/consent flow.
- GUI automation is disabled by default and can be stopped immediately.
- Sensitive actions require explicit confirmation.
- Users can inspect, edit, and delete persistent memories.
- Users can create and manage reminders and routines.
- Skills and MCP integrations expose their permissions and can be disabled or removed.
- Settings persist across restarts and can be reset or exported safely.
- Secrets are not included in ordinary configuration exports or logs.
- Unsupported platform features are clearly identified.
- Tests cover critical permission, privacy, and automation paths.
- Documentation explains setup, permissions, limitations, and troubleshooting.

## 15. Implementation Roadmap

### Phase 0 — Repository Audit and Design
- Inspect current ABxAG codebase, architecture, dependencies, and UI.
- Map existing features to this PRD.
- Identify reusable modules and missing platform capabilities.
- Confirm target platforms and release strategy.
- Produce an implementation plan and security threat model.

### Phase 1 — Core Assistant and Control Studio
- Build or improve the assistant interface.
- Add provider/model manager.
- Implement settings schema and GUI.
- Add secure credential handling.
- Add task status, logs, and diagnostics.
- Complete first-run setup wizard.

### Phase 2 — Voice and Shortcuts
- Add speech-to-text and text-to-speech adapters.
- Implement push-to-talk.
- Add configurable global hotkeys.
- Add active microphone indicators and stop controls.

### Phase 3 — Screen Understanding and Walkthroughs
- Add consent-based screen capture.
- Add region selection and vision model support.
- Add guided walkthrough UI.
- Add platform-specific accessibility support.

### Phase 4 — GUI Agent and Safe Automation
- Add approved click/type/scroll actions.
- Implement action previews and confirmation gates.
- Add task progress, cancellation, emergency stop, and logs.
- Add safe command execution policies.

### Phase 5 — Memory, Reminders, and Routines
- Add persistent memory with user review.
- Add reminders and notifications.
- Add routine builder and scheduler.
- Add runtime and permission controls.

### Phase 6 — Skills, MCP, and Visual Tools
- Add extension catalog and skill manager.
- Add MCP server configuration.
- Add permission review and integration diagnostics.
- Add cards, diagrams, timelines, and other visual response formats.

### Phase 7 — Hardening and Release
- Complete security review.
- Run platform compatibility tests.
- Improve accessibility and onboarding.
- Finalize user and developer documentation.
- Prepare release notes and migration guidance.

## 16. Documentation Deliverables

The project should include:

- `README.md` — project overview, quick start, features, and links.
- `docs/PRD/ABxAG_Roamies_Feature_Integration_PRD.md` — this PRD.
- `docs/architecture/ARCHITECTURE.md` — module and data-flow overview.
- `docs/security/SECURITY_AND_PRIVACY.md` — permissions, threat model, and safe use.
- `docs/user-guide/CONTROL_STUDIO.md` — GUI settings guide.
- `docs/user-guide/VOICE_AND_SCREEN.md` — voice and screen feature instructions.
- `docs/user-guide/AUTOMATION_AND_ROUTINES.md` — task and routine guide.
- `docs/development/PROVIDER_ADAPTERS.md` — AI provider integration guide.
- `docs/development/EXTENSIONS_AND_MCP.md` — skill and MCP developer guide.
- `CHANGELOG.md` — release history and breaking changes.

## 17. Licensing and Attribution

Roamies is published under the AGPL-3.0 license according to its project repository. Before copying any code, assets, or substantial implementation details, review the license and its obligations with the project's intended distribution model.

This PRD describes a feature plan and does not itself copy Roamies source code. ABxAG should implement its own architecture, UI, and code unless the project explicitly chooses a license-compatible reuse strategy.

## 18. Final Product Definition

**ABxAG with ABxAG Control Studio** should become a modular, configurable AI companion that combines conversation, voice, screen understanding, user-approved computer assistance, memory, reminders, routines, skills, and external tool connections.

The key product principle is simple:

> Powerful capabilities, clear user control, safe defaults, and configuration through a friendly GUI.

The feature set should be delivered incrementally, tested carefully, and adapted to ABxAG's real repository architecture rather than added as an oversized, tightly coupled system.

## 19. Reference Links

- ABxAG repository: https://github.com/ABxAG/ABxAG
- Roamies repository: https://github.com/KenKaiii/Roamies
- Roamies README: https://github.com/KenKaiii/Roamies
- Model Context Protocol: https://modelcontextprotocol.io/
- Tauri documentation: https://tauri.app/
