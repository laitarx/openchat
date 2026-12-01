# OpenChat product scope — application, not a model

Product direction confirmed 2026-12-01: build a comfortable, general-purpose application on the existing OpenCode engine. Users supply their own providers/models or choose available OpenCode models. Do not develop, train, benchmark or optimize foundation models as a product completion requirement. Preserve the existing OpenCode licensing, provider authorization, quota/billing and permission controls. The UI should make capabilities easy to find, connect, configure, use and recover from failure.

## Application acceptance rubric (100 points)

This replaces the earlier parity floor as the primary project completion target. The old OPENCHAT-PARITY.md remains a historical acceptance record; do not convert its score to this one by extrapolation. Score each row only against recorded application evidence, not source-code size or the intelligence/quality of a model. A deterministic fixture may establish UI behavior, but the underlying connector must have at least one actual smoke test before claiming a working live integration. Do not require a GPU benchmark or evaluate media artistic quality.

| Area | Points | Definition of done |
|---|---:|---|
| Conversation experience | 20 | Comfortable chat-first navigation, accessible Arabic/English responsive interface, streaming/cancel/retry, editing, history, files, clear loading/errors and settings. |
| Model routing and providers | 15 | Connect native OpenCode and user-authorized local/external providers. Save/apply models by task; show selected provider and available capabilities/cost/limits. Never silently select a paid fallback. Allow optional task-specific engine configuration for non-chat media. |
| Device, browser and files | 20 | Explicitly authorized device/terminal/file operations; browser navigation, interaction and observation; configurable scope; visible task status, confirmation, stop and errors; a GUI computer-use bridge may be optional but must be clearly distinguished from shell execution. No unrestricted default control. |
| Extensions | 15 | Searchable directory of popular official/maintained plugins and MCP servers, safe setup, native install/connect/auth, scoped permissions, disable/revoke, manual custom integration and failure recovery. Directory entries alone are not installed or connected integrations. |
| Documents, research and media | 10 | Working creation/read/preview/download and usable controls around existing engines. Clearly report missing tools, model restrictions, and connector errors. |
| Memory, projects and settings | 10 | Editable opt-in memory, project separation, assistant presets, privacy controls and usable configuration UI. |
| Agents and workflows | 5 | User-visible multi-step tool execution, approval/stop and recoverable scheduled workflows, using existing engine facilities. |
| Installation and reliability | 5 | Branded install/upgrade/uninstall, data preservation, safe release/update path, regression and smoke tests, clear setup and support. |
| **Total** | **100** | All relevant application workflows are usable and verified. |

## Current implementation decisions

- Task model preferences are explicit, server-scoped, and stored on the client. Use the native model selector to apply a preferred model. No automatic intent classifier, background model switching, hidden paid fallback, or claim that a text model generates media directly. Next: task activation from shortcuts, per-media engine routing, settings management, and end-to-end tests proving the selected provider receives the intended request.
- Integration directory initially provides vetted documentation entries and, where a known remote URL is supported, a copyable disabled native MCP configuration fragment. It does not automatically install packages, grant credentials, overwrite settings, or claim provider compatibility. Next: native in-app add/enable and OAuth onboarding, secure custom MCP forms, registry discovery with review, connection health, permissions and revocation.
- Reuse existing OpenCode workspace file/shell tools, approved Playwright MCP browser and device integrations. Local tools execute with the server user's privileges; remote servers may run on another machine. Clearly display the target and scopes. Screen/mouse/keyboard desktop automation is a separate feature; implement a dedicated user-authorized bridge, with visible activity and stop, rather than pretending a shell is full computer use.
- Existing image/video/audio generation tests establish the integration works. Model downloads, VRAM, image aesthetics, word-error rate and comparative inference performance are user/model concerns, not mandatory application completion gates.
- Keep test evidence tied to actual commits and runs; report code coverage vs verified application workflows separately. Do not merge dev or publish a release before the application acceptance and security gates.

## Prior evidence

The prior 33/100 score tracked a different rubric, not application development percentage. CPU/GPU ComfyUI round-trips, actual voice input/output, Windows separate-engine install/upgrade and local model requests are accepted evidence for their respective app integration paths. Do not ask the field agent to repeat model-quality benchmarking. Establish a new application score only after auditing each row against current source and test evidence.

## Application-first implementation batch

- Added an Arabic/English composer panel for ten named task-model preferences using the native model catalog and selection. Saved choices are client-local and server-scoped; apply is explicit and does not send a prompt. An unavailable preferred model is shown as unavailable, not silently substituted. Provider/model capability checks and media engine preference selection remain future work.
- Added a searchable directory of 21 integrations and registry/documentation entries. Eleven have a known remote MCP URL, with an explicit disabled runtime add through the native experimental MCP API or a copyable disabled configuration for manual persistence. Other providers require their documented application credentials/setup. Runtime entries are not persisted, not automatically connected, and may be lost on restart. A prior server-name collision is rejected; the native add API is not atomic create-if-absent, so do not perform concurrent same-name configuration mutations. Official provider authentication and operation have not been tested against all services.
- Added the experimental [Windows device MCP](integrations/device/README.md): user-configured screen region, screenshot, one click and short ASCII typing/navigation keys, local consent subprocess per action with timeout, foreground-window recheck, no default enabling. The native engine's own tool permission checks must remain on. It is not a sandbox; it may interact with any visible eligible application in the allowed region. No background/unattended control. Actual Windows GUI acceptance is pending; no training/model performance test is needed.
- Regression tests for the UI and configuration/scope validation added; new CI pending. No new application score is claimed until these checks and the new rubric audit are complete.

Custom HTTPS MCP endpoints can now be reviewed/registered disabled or copied as a configuration fragment. Names are isolated under openchat_custom_ and URLs containing userinfo/query/fragment are refused to avoid accidental secret handling. Local executable MCPs still require reviewed native configuration. The directory checks that a runtime registration is reported disabled before claiming success.

## Expanded feature scope

The user-provided 30-section, 382-row guide is now tracked in [OPENCHAT-FEATURE-AUDIT.md](OPENCHAT-FEATURE-AUDIT.md). This is the gap register for additional application features; use it together with the acceptance rubric. Preserve the application-only scope and distinguish optional hosted/enterprise/provider-specific work.
