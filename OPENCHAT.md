# OpenChat — development roadmap

**Current product definition:** [Application scope and acceptance rubric](OPENCHAT-APP-SCOPE.md). The goal is a comfortable application and tool integrations, not development or benchmarking of AI models. The historical roadmap below is retained for evidence.

OpenChat is an independent, conversation-first fork of OpenCode, not an OpenAI product.
Keep the upstream MIT license, attribution and provider authentication intact.

## Current preview (0.10 development)

The fork now enables its conversation-first interface by default. Use `VITE_OPENCHAT_CHAT_HOME=0` to build the original interface for comparison. The Arabic/English new-chat landing has a responsive rounded composer, draft-only suggestions, shortcuts to the real free-model picker, provider connection, full model catalog and usage dialog. New settings default to a vertical sidebar with New conversation, Sessions, Search, Automations and Settings actions. Existing saved layout choices are preserved.

OpenChat itself requires no subscription. Available free cloud models can be chosen through the original free picker. Local or external models use the existing provider connection/configuration mechanism. Model availability, authentication, quota and billing remain controlled by the provider. Kimi K3.1 Pro is not guaranteed to be free or available. A local model must fit the user's hardware and be served by an installed runtime. OpenChat does not route paid requests through unauthorized endpoints or bypass provider quotas.

No provider, permission, authentication, billing, or session runtime code is modified. The 0.4 baseline passed preview CI including three browser smoke tests; live provider tests remain pending. This is an initial fork interface, not a complete replacement for ChatGPT.

## Additional features (0.3)

- Personal memory and project instructions: saved on the local client using the existing persistence layer. Project notes are scoped by server and project root. Save, clear, copy and explicitly insert into the visible draft. On an existing conversation, find Memory & project instructions in the command palette (or /openchat-memory). No automatic memory extraction or automatic transmission. Optional local keyword matching (default off) suggests relevant saved paragraphs in the memory panel; each excerpt is inserted only on request. It is lexical, not semantic retrieval. Previously sent notes remain in their conversation until that conversation is deleted.
- Research and file analysis: additional editable draft templates requiring actual sources and tool availability; these are not a separate Deep Research engine or new web provider.
- Local generation: optional ComfyUI MCP bridge in [integrations/comfyui](integrations/comfyui/README.md) for approved image/video workflows. Requires a running ComfyUI and Python MCP SDK; output metadata, image thumbnails and local image/video export in 0.5.
- Existing native session export is available from the session command palette (or /export). Existing MCP, model, automation, browser and permission capabilities remain dependent on the selected server and integrations.
- Local models: start LM Studio's local server or Ollama and configure its compatible provider using OpenCode's original provider configuration. Use the actual advertised model ID and server endpoint (typically LM Studio 127.0.0.1:1234, Ollama 127.0.0.1:11434). Do not assume tool calling or image input if the model does not support them. Local compute is separate from cloud quotas.
- Windows: `script/start-openchat.ps1` now runs the isolated, authenticated, built local application through the Python launcher. This is not a packaged installer.

## Additional features (0.4 development)

- Optional [document/data tools](integrations/documents/README.md): read seven document formats plus JSON; summarize numeric CSV columns; produce new DOCX, XLSX, CSV, PPTX, Markdown and text. Explicit configuration and permission prompts required. PDF writing was added in 0.5; no Python sandbox or OCR yet.
- Fixed the Vite environment type error that prevented the earlier frontend build.
- Read the latest completed reply aloud with the command palette or `/read-aloud`, and stop with Stop reading aloud. Uses only voices reported as local by the operating system/browser. No microphone, remote TTS, or live voice mode is added. No speech is generated automatically.

- Optional [real web search connector](integrations/search/README.md) using a locally hosted SearXNG instance. Search results contain citation URLs and snippets. In 0.6, selected sources can be read as bounded public HTTPS text after approval, with pinned DNS/TLS and no redirects. Independent deep research orchestration remains unimplemented.
- Browser smoke tests for the Arabic quick prompt and local memory persistence/explicit insertion use the upstream mocked server harness.

- Declarative interactive charts in the conversation: completed `openchat-chart` code fences with JSON title, optional unit and up to 30 signed finite values render a bar chart with a sortable table view. Invalid inputs fall back to code; no model-generated HTML or JS executes. A draft template explains the format.

## Additional features (0.5 development)

- Paginated PDF creation with optional user-configured Unicode font and text shaping. Latin PDF round-trip tests added; Arabic font and layout need real visual checks.
- ComfyUI: image thumbnail as real MCP image content and local export of selected generated image/video. Bounded, no overwrite, only jobs submitted through the running bridge. Live GPU and client preview remain unverified.

- Interactive calculator: completed `openchat-calculator` JSON fences support six fixed operations and editable numeric inputs, with local calculations only. No generated code executes; invalid inputs return an error. An Arabic/English prompt starter and a browser interaction test are included.

- Custom assistant presets: save, edit and remove up to 20 named instruction profiles per project/server; choose and explicitly insert a profile into the draft. No automatic tool changes, model switching or hidden transmission. A browser persistence test is included.

## Additional features (0.6 development)

- Bounded CSV/XLSX table inspection and grouped statistics with chart-ready output. Actual stdio MCP subprocess test exercises document generation, reading and aggregation. This is a controlled analysis tool, not an unrestricted Python sandbox.
- Selected search sources can be read via the opt-in HTTPS source reader. `research_collect` runs a bounded, progress-reporting evidence collection workflow across multiple queries and distinct source domains. The model must synthesize the evidence; no full autonomous research report engine yet.

- Personal/project note backup: copy a versioned plaintext JSON backup, paste a compatible backup as an unsaved preview, and explicitly save. No credentials, profiles, history or automatic relevance settings are exported by this tool. Browser tests check restore and isolation of notes/presets across projects and server scopes.

- Real OpenCode tool-registry integration test: starts the Python document MCP server from the source engine, checks actual permission rejection before a write, approved creation and readback, grouped spreadsheet analytics, PDF round trip and removal when disabled. Requires installed integration dependencies; CI sets OPENCHAT_TEST_PYTHON to an isolated interpreter. No live model or frontend-to-engine request is assumed.

## Additional features (0.7 development)

- Optional [bounded Python execution](integrations/python/README.md): approved standard-library code in a local Docker Linux container without host mounts or network, with CPU/memory/time/output limits. Requires a trusted installed image and enabled permissions; not an unrestricted notebook or a perfect security sandbox. No file I/O to the host. CI exercises actual containers.

- Editable writing cards in completed responses: bounded `openchat-writing` JSON containing a title, text and format. Edit, reset, copy or save the actual text as Markdown/TXT. No arbitrary HTML/JS rendering. Edits are temporary until explicitly saved or copied; no automatic transmission or version history. A browser test checks downloaded file content, including Unicode.

- Review explicit memory requests: when opening the memory dialog in an existing chat, recognize a bounded single-line English/Arabic remember request in the last visible user message. The user may append it to the unsaved personal note, edit and explicitly save. Some obvious secret terms are excluded; this is not a general secret detector. No background extraction, automatic saving or automatic sending.

## Additional features (0.8 development)

- Optional [local speech transcription](integrations/speech/README.md) uses Faster-Whisper instead of a new speech engine. User-approved bounded WAV inputs, local model only, Arabic and multilingual support, timestamped transcript output. No live mic/duplex voice; real inference not yet verified.

- Local provider discovery: `python script/discover-local-models.py ollama` or `python script/discover-local-models.py lmstudio` queries the actual local model catalogs, using their documented endpoints. Select a known local chat model using `--model EXACT_ID --output local-provider.json` to prepare a separate config snippet using the existing OpenCode native compatible provider. No configuration is overwritten, no model is downloaded, no inference request is sent. Model capabilities are conservative text-only without tools until explicitly configured. Ollama's known remote entries are excluded but catalog metadata does not prove offline execution. LM Studio may list non-chat models: choose only a chat model. Authenticated catalogs support discovery only through an environment token; never save tokens in the snippet. See https://docs.ollama.com/api/tags and https://lmstudio.ai/docs/developer/openai-compat/models . Live provider testing remains outstanding.

- Optional [isolated-profile browser integration](integrations/browser/README.md) reuses Microsoft's Playwright MCP. Generates a disabled native MCP configuration for an explicitly installed package, not an embedded browser or a hard security boundary. Review tool permissions and use a separate browser profile. Local MCP navigation smoke test added.

- Workspace tools dashboard in the new-chat page and `/openchat-tools` in active conversations: live MCP statuses for configured local integrations and other tools, with the existing scoped MCP manager for connect/disconnect/auth. No automatic installation, connection or approval. Browser CI uses Windows to preserve Chromium sandboxing after Ubuntu AppArmor prevented launch.

- Local microphone recorder in the tools dashboard: explicitly start/stop, listen to and discard or download a mono PCM WAV suitable for the optional local Faster-Whisper tool. Captures at most 60 seconds; no automatic upload or inference. Browser test uses Chromium's synthetic microphone, not a physical device.

- Windows portable preview build: use the upstream CLI compiler to embed the OpenChat web app, add a separate-data foreground PowerShell launcher and create an unsigned Windows x64 ZIP with SHA256 after a compiled-engine smoke test. The CI artifact is a developer preview only, not an installer, Electron desktop app, or auto-update system. No publication to upstream channels. Review dependency licenses before distribution.

- Live local-provider acceptance test: boot the real OpenCode server routes, configure the native OpenAI-compatible provider for Ollama, list the actual configured model, submit a session prompt and verify durable nonempty streamed assistant text. CI pulls the tiny public `smollm2:135m` model for a CPU-only smoke test. No API key, remote model or paid service is used; this is not a benchmark and does not test all model capabilities. Result pending until the live job succeeds.

## Run locally (Windows PowerShell)

Install Git, Python 3.10+ and the Bun version pinned by the root package.json. Clone and start:

```powershell
git clone https://github.com/laitarx/openchat.git
cd openchat
git switch openchat-foundation
bun install --frozen-lockfile
python script/start-openchat.py
```

Or use `powershell -File script/start-openchat.ps1`. The launcher builds the app, starts the real OpenCode server serving the built UI on the same authenticated loopback origin, and uses a separate data/config/cache/state/database directory under your home directory's `OpenChatData`. It does not adopt a running OpenCode service. Open http://127.0.0.1:44180 once the engine reports ready; use the engine's printed password when asked. Keep the password private; it changes on restart. Stop with Ctrl+C. Optional `--skip-build` reuses a trusted previously built app, and `--port` changes the loopback port (a different browser origin has different local browser storage). Do not expose the local service to other computers. This is not an OS-level sandbox for the engine; normal project configuration and tools can still access files as your account. Existing provider credentials in the separate data directory require their normal login/config flow. Never store secrets in the Git repository.

For local MCP entries, merge the reviewed snippet into the launcher data root's `config/opencode.json` (preserve your existing settings). Do not overwrite the original OpenCode installation's configuration. The ordinary upstream development commands remain available for developers.

### Optional tools: one preparation command

With Python 3.10+ installed, run from the repository:

```powershell
python script/setup-openchat-integrations.py --install
```

Creates a Python environment and user-local data folders under `OpenChatData` in your home directory, and writes a disabled MCP configuration snippet for documents, search and ComfyUI. Review the snippet and merge the openchat_* entries into your existing config; enable only the tools you intend to use. This never overwrites active config or enables services automatically. Choose tools with `--only documents comfyui`; configure a nondefault ComfyUI port using `--comfy-port`, or a local Unicode font with `--pdf-font`. ComfyUI and SearXNG must be installed separately. The explicit --install flag accesses PyPI.

The preview CI also runs selected upstream browser regression scenarios (model switching, MCP controls, scheduled-task UI, mobile composer/model controls, websearch dock and queued sessions) and core regression suites (archive/search/revert, local model protocol transport, retries and automation). These are regression guards, not claims of live provider or device operation.

## Acceptance gates

See [the 100-point functional acceptance rubric](OPENCHAT-PARITY.md). Score only verified workflows; build or partial implementation alone does not count as full parity.

- Run `bun run check` from the root, then `bun typecheck` and `bun run build` from packages/app.
- Compare default and upstream (VITE_OPENCHAT_CHAT_HOME=0): new draft, Arabic RTL and English LTR, narrow and wide windows, light/dark, keyboard navigation.
- Verify prompt submission, cancel, attachment handling, provider/model picker, project/worktree selection, and existing permission prompts.
- Verify a real available free model without Go, a configured local model if installed, and optionally a paid provider only with user authorization. Do not publish credentials or use a paid account in CI.
- Keep upstream behavior intact with the switch off; inspect applicable existing E2E tests and follow app AGENTS.md and test skills before adding regression tests.
- No release or merge until verification.

## Phases

1. Foundation: upstream source, branch, default draft landing and provider shortcuts. **Code committed; checks pending.**
2. Conversation-first shell: vertical default, new conversation/history/search/settings shortcuts implemented. Project grouping and transcript redesign remain; preserve accessibility and benchmark timeline changes.
3. Model and tools: actual provider catalog, reasoning options, attachments, existing agents, MCP, permission UI and truthful usage indicators.
4. Personal workspace: explicit local notes, project scope, clear/copy and visible draft insertion implemented; automatic memory extraction and cross-device synchronization remain out of scope.
5. Research and browser: source-aware draft templates implemented; independent research engine and browser-specific testing remain.
6. Local media and models: optional ComfyUI MCP bridge added; local provider setup uses upstream configuration. Live tests and embedded previews remain.
7. Windows distribution: dev launcher added. Separate desktop identity, isolated update channel and signed installer still pending.

## Security and upstream strategy

Use small PRs targeting dev; preserve an upstream baseline and periodically merge upstream changes with regression checks. Never alter unrelated repositories, remove safeguards, bypass provider limits, or imitate OpenAI branding. This is a public fork: never commit private prompts, account data, tokens, machine paths or credentials. Use upstream auth and OS-backed storage where supported. Disable or isolate upstream publishing workflows before creating distribution artifacts; do not publish under upstream package identifiers.

## Additional features (0.9 development)

- Native workspace tools dashboard and opt-in local microphone recording, playback and WAV export. Browser tests exercise recording with Chromium's synthetic microphone; physical device and speech-model inference remain unverified.
- Browser MCP integration tested on Windows with a separate sandboxed Chromium profile and a local test page.
- Local Ollama inference passed an actual OpenCode session API integration test with a public small model. The generated loopback configuration uses a non-secret placeholder API-key string to accommodate the native provider schema; it is not a cloud credential.
- Conversation files (`/openchat-files`): list supported file parts from loaded visible completed tool results, load saved bytes through the existing cache and preview image/audio/video blobs or download. It is not a global disk browser and cannot open an arbitrary generated path.
- Readable text export (`/export-text`): bounded history pagination, excluding reverted turns, tool results, reasoning, system instructions and attachment bytes; native save dialog or local TXT download. Native JSON export remains available.
- Unsigned Windows portable build is an experimental CI artifact, not an installer. No automatic updates or publication. Verify build status before use.

- Local OCR via optional Tesseract: approved PNG/JPEG and scanned PDF pages (English/Arabic language data required), strict file/page limits and offline extraction. Real English raster OCR test added; Arabic quality remains unverified.

## Additional features (0.10 development)

- Approved document export through the configured document MCP tool. Bytes are retained by the existing server blob store for seven days; provider receives a text notice rather than unsupported document bytes. Keep the `documents` or `openchat_documents` connector name and `codemode: false`. Original files remain in the configured folder.
- Conversation file library also lists supported user attachments and can explicitly fetch earlier history (up to 4,000 messages, 100 recent files). Selected attachments and exported files are fetched only on request; no arbitrary local path or external URL is opened. Downloaded data may be retained by the user; exported blob copies expire independently of the original. Errors and limits are shown in the library.

- Interactive practice quizzes (`openchat-quiz`): validated bounded JSON, one answer per question, grade and review explanations, retry. No executable code, external network, automatic model transmission or answer persistence. The model's answer key may be wrong; verify educational content. This is a practice quiz, not a secure examination environment.

## Additional experimental features (0.10 development)

- Declarative interactive forms: completed `openchat-form` JSON fences support up to 12 text, bounded numeric, choice and checkbox fields with required-value validation, local review as JSON and reset. Labels, options and answers remain text, never execute model code or use a submission endpoint. Values are temporary and are not sent to the model or persisted. This is a constrained form preview, not arbitrary HTML/JS application execution. Unit and browser tests added; verify CI before scoring.
- Arabic explicit memory requests also recognize common first-person forms of “remember that I…”. Review and explicit save remain required; no automatic storage or transmission.

- ComfyUI conversation-media downloads: after separate approval, attach generated PNG/JPEG/WebP/GIF/MP4/WebM files up to 10 MiB to the authenticated OpenChat blob store, preview and download through Conversation files. The provider receives a text receipt rather than the export bytes. Copies expire after seven days; the original ComfyUI output is not modified. Larger media can still use the local export tool. Live GPU validation remains required.


## 0.10 integration follow-up (2026-11-30)

- Integrated the Windows installer and live-integration branches into openchat-foundation. A per-user unsigned preview installer and same-engine upgrade/restore/uninstall test passed on Windows CI. This is not a signed release or an automatic update mechanism.
- Fixed nested Windows asset paths, legacy arXiv HTTPS identifiers and Faster-Whisper/PyAV compatibility. Live browser, local speech inference and SearXNG checks passed on the contributing branch. The live workflows now also run for relevant foundation pushes.
- Added optional strict hostname diversity to research collection, with budget-preserving fallback and cancellation regression tests (including the MCP stdio boundary). A blocking HTTP worker can still finish after cancellation; no subsequent stage should start. These new tests need fresh CI evidence.
- Memory review supports removing individual blank-line-separated entries in an unsaved draft. Saved notes use the existing same-origin BroadcastChannel synchronization, and an observed concurrent saved-note change blocks stale saves until the editor reloads. This is not a transactional cross-device synchronization system. Explicit save/insertion and project/server scopes are preserved; previously sent note text is not deleted from conversations. New tests need fresh CI evidence.
- See OPENCHAT-PARITY.md for the conservative verified score and open acceptance gates.


## 0.10 contextual recall and Windows release prerequisites

- Opt-in personal memory recall: when local lexical suggestions are enabled, the composer previews matching saved paragraphs. The user can approve the exact matches for the next normal prompt; changing the text, selected model, session/workspace or matches invalidates approval. The approved text is inserted into the visible prompt just before submission. No hidden transmission, automatic saving, project-note auto-insertion, temporary chat, semantic extraction or cross-device synchronization is implemented by this change. Subsequent prompts require new approval.
- Saved note synchronization now explicitly accepts same-origin broadcasts across different conversation URLs, scoped by the existing storage namespace. Other persisted stores keep their original route filtering. Concurrent unobserved writes are not a transactional merge.
- The Windows installer CI builds two separately sourced engine payloads (the pinned verified 0.9 commit and the current head), verifies that their binaries differ, and checks database integrity and session/settings retention across replacement and restore. This is a stronger test, not proof of a migration between different schema versions.
- The packaged Windows update staging script checks the public fork's stable release feed. Staging requires a SHA256 asset digest, size bound, valid Windows Authenticode signature and independently trusted publisher certificate SHA256 pin; rejects unsigned previews, downgrades and unexpected download hosts. No installer execution, release publication, certificate provisioning, scheduled update or automatic installation is enabled.
- New regression tests cover the actual contextual recall request payload, cross-route storage sync and updater rejection policy. New CI evidence is required before scoring these changes.

## Offline voice and durable history follow-up
- [Preview CI for previous head](https://github.com/laitarx/openchat/actions/runs/46402073483): all ten jobs passed, including Ollama and portable Windows. [Installer CI](https://github.com/laitarx/openchat/actions/runs/46402073430) passed separate-engine install/upgrade/restore/uninstall and updater rejection-policy checks. The two engine binaries differed; different schema migrations, release signing and automatic installation remain unproven.
- New optional eSpeak NG synthesis tool produces bounded Arabic/English WAV files after approval, without a cloud speech service. The existing authenticated download-only blob library provides playback and download, and the provider receives only a text receipt. No live two-way voice or auto playback is claimed.
- The embedded web app permits local blob URLs in its media policy so microphone recordings and conversation audio/video files can play in the browser.
- Added real local Ollama conversation lifecycle scenario (persistent history, server reopen, fork, edit/regenerate, archive/search/delete and directory isolation) and included server-level automation/job tests in the preview workflow. New tests are pending CI. Physical GPU, microphone, audio quality and user-authorized cloud model evidence still require appropriate live environments.
