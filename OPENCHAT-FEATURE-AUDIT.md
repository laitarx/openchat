# OpenChat — application feature gap register (2026-12-01)

Source: user-supplied Arabic "الدليل الشامل لميزات تطبيق ChatGPT والبدائل مفتوحة المصدر(1).xml". Parsed all 30 numbered feature tables: 382 listed requirements, including overlaps. The document is a proposed scope and lists suggested open-source components, not proof they are installed, tested, licensed for redistribution, or equivalent. This is a section-level gap register, NOT a claim of individual verification of all 382 rows.

Product rule: preserve OpenCode as the application/agent runtime. Do not implement or train foundation models, benchmark media quality, or create a parallel runtime just to imitate a competitor. User chooses connected OpenCode/local/cloud models and external engines; use official maintained integrations where suitable. No unauthorized account access, invisible provider switching, hidden charges or permission bypasses. Desktop individual workflows first; enterprise, hosted compute, specialist data feeds and additional OS clients are distinct tracks.

## Coverage matrix

| Guide section | Rows | Existing implementation/evidence | Remaining application work |
|---|---:|---|---|
| 1. Conversations and UX | 20 | Native session/history/search/stream/stop and chat-first RTL, light/dark, draft suggestions, Windows preview | Audit edit/regenerate/fork/pin/share; genuine temporary chat, mobile client and device sync; saved prompt library |
| 2. Models/providers | 12 | Native provider catalog, picker, variants, actual Ollama, user-specified task preferences and draft preparation (15 tasks, CI pending) | Explicit automatic routing on chosen task, per-media engine choices, comparisons, budget caps, optional user-approved fallback; verify request routing |
| 3. Memory | 11 | Local notes, project scope, relevance and explicit one-shot recall, conflict/delete, JSON restore; plain-text import added | Semantic/history retrieval, controlled auto capture, updating contradictory facts, temporary privacy, shared memory policy |
| 4. Projects | 10 | Native workspace directory/project and session tabs, instructions, profiles | Shared project files, task dashboards, collaboration, per-user and project rights |
| 5. Research | 12 | SearXNG, bounded HTTPS reader, multi-query sources, progress and cancellation regression | Research report UI, independent live sources, image/news/video services, scheduled monitoring integration |
| 6. Browser | 15 | Actual Playwright MCP, isolated profile, approved navigation, native tool output | Embedded live view, consented user profile/session, screenshots/download UX, task resume, optional hosted browser |
| 7. Computer | 17 | Native shell/files; experimental region-limited Windows device MCP with mock consent checks | Actual GUI acceptance, accessible window elements, Unicode typing, permitted app/settings workflows, user-visible stop/status; remote/hosted compute separate |
| 8. Files and documents | 22 | Read/write Office/PDF/text/CSV, OCR, conversation file library and downloads | Existing-file visual edits, page citations, search across projects, archive tools, durable cross-chat library, authorized Drive/OneDrive/Dropbox |
| 9. Data/code execution | 12 | CSV/XLSX analysis, approved Python container, native terminal, charts/calculator | Stateful sandbox/workspace, safe artifact file exchange, data cleaning/DB UX, extra runtimes with isolation |
| 10. Interactive answers | 13 | Validated chart/calculator/form/quiz/writing cards; native code display | Flashcards, simulation, maps, result cards, vetted MCP Apps, secure HTML/React preview rather than arbitrary execution |
| 11. Voice | 12 | Real mic/PCM, local Whisper and TTS, playback/stop, field test | Integrated dictation, turn-taking, interruption, live conversation transport, opt-in camera/screen streaming and voice choices |
| 12. Media | 12 | Actual ComfyUI image/edit/video round-trip, media library, model-independent bridge | Direct engine selection/controls, masks, resize/background/conversion workflows, gallery beyond conversation and camera UX; no model-quality gate |
| 13. Plugins | 12 | Native MCP, skills/plugins lists, 21-entry directory, custom HTTPS and disabled runtime addition | Persistent in-app installation/removal, discovery/registry, OAuth/account scope, revocation, versioning and MCP Apps |
| 14. Work | 16 | Native agents, subagents, tool permissions, session activity | Durable task dashboard, checkpoints, resume/stop/recovery, evidence and deliverables, concurrent jobs and hosted worker isolation |
| 15. Automation | 11 | Native automations UI/engine and selected regression tests | End-to-end actual trigger/run/notifications/recovery, integration events, always-on runtime and mobile control |
| 16. Code | 13 | Native OpenCode workspace, file/shell/diff/git and agents; preserve upstream | Verify daily workflows, PR/deployment integrations, isolated remote execution and approachable Code mode |
| 17. Sites/apps | 10 | Native project coding and existing workspace artifacts | Isolated live preview, multi-file editor, versioning/remix, deployment with approval, share/publish lifecycle |
| 18. Specialist utilities | 19 | Calculator, quizzes, research and profiles | Unit/time tools, flashcards, weather/maps/sports/products/booking with real authorized data; health/financial services require provider-specific consent, availability and privacy |
| 19. Privacy/security/system | 18 | Authenticated loopback, distinct data root, engine permission checks, bounded execution, installer/restore, update staging | Full export/delete, secure secret storage audit, encrypted backup, signing and update path, permissions UI; multiuser RBAC/MFA separate |
| 20. Advanced Artifacts | 10 | Conversation files and editable writing card | Durable independent library, multi-file edits, safe sandboxed preview/storage, versioning, templates and optional deploy/install; no auto execution |
| 21. Design studio | 13 | External design integration directory and task starter | Design canvas, selection/editing, identity tokens, prototype and Code handoff; evaluate maintained Penpot/Storybook integration and license |
| 22. Office editor | 11 | Document generation/read tools and Office task starter | Visual editing, cell/paragraph/slide selection, proposed changes/review and fidelity; evaluate Univer/Tiptap with licenses |
| 23. Microsoft 365 add-ins | 11 | Directory documentation only | Actual Office.js add-ins, authenticated app API and context, review/edit workflow, separate distribution |
| 24. Live data dashboards | 8 | Interactive static charts and data analysis | Scoped read-only DB connectors, review SQL, live refresh, dashboard persistence/share/permissions |
| 25. Skills authoring | 11 | Native skill discovery/list, new task starter | Guided create/import/export/validate, references/scripts review, explicit install and tests; recorded workflow later |
| 26. Advanced Code | 20 | Native OpenCode plan/agent, worktree, commands, session/context, file tools | Verify and expose relevant native workflows; IDE extensions, context control, concurrent session UX; do not rebuild engine |
| 27. Hooks | 9 | Native plugin/event infrastructure | Document and expose verified supported lifecycle hooks, explicit review and test; do not claim all upstream hook semantics without tests |
| 28. Advanced permissions | 9 | Existing native policy/permission runtime, approval dock, scoped device bridge | Inspect UI for granular rules/scopes, revocation, read-only plan and tests; no blanket default approval |
| 29. Team agent | 8 | Slack and GitHub entries in directory only | Separate organization identity/RBAC, channel memory, signed webhook events, shared jobs and budgets |
| 30. Migration/personalization | 5 | Notes export/restore, reviewable text import (CI pending), custom instruction profiles | Supported structured cross-app imports, style profiles and explicit privacy controls |
| Total | 382 | Section-level initial comparison | Individual acceptance evidence required |

## Current fix batch
- Previous preview run 46650852842: 20/22 OpenChat browser smoke scenarios passed, task model reload selection and dashboard count failed. Device mock tests, engine, document, browser integration, search, speech and Python jobs passed. The next commit adjusts option selection and dashboard expected count; verify against the full run, not only unit tests.
- Added work/design/office/automation/skills task labels, explicit prepare-with-model and draft starters, reviewed plain-text memory import with deduplication and bounds. These are UX functionality, not complete Work/Design/Office/Skills modes.
- Earlier successful field tests cover existing ComfyUI and voice integration paths; do not repeat image quality or word-error benchmarks.

## Delivery order (remaining)
1. Stabilize current CI and actual task-model selection. Native integration persistence/onboarding, clear tool status and permission scope; settings and common shortcuts.
2. Durable workspace/Work/Skills and artifacts UX, real computer test, automatic task routing only for explicit user-configured selections, local dictation and media controls.
3. Safe preview and office/design editing, browser observation, richer data/interactive tools. Prefer maintained components after dependency/license review.
4. Scheduled workflows, migration, backups and privacy, signed distribution, optional sync/mobile.
5. Hosted compute, team identity, external real-time/specialist services and Office add-ins: separate implementation tracks with infrastructure/auth provider requirements.

Do not collapse these rows into a misleading 100% completion number. The current primary score is the application rubric in OPENCHAT-APP-SCOPE.md; broaden acceptance gates to reflect the 30-section register without conflating model capability or external service availability.

## Application UX completion batch (follow-up)

- All 11 jobs in [preview run 46652341522](https://github.com/laitarx/openchat/actions/runs/46652341522) passed, including 86 focused tests, 22 browser smoke tests and 96 existing application regressions. This verifies the prior task preference fixes and the preceding implementation, not subsequent commits.
- Added persistent global disabled remote MCP registration through the native config patch API, keeping JSONC comments and unrelated settings, rejecting duplicate names and unsafe endpoints. The global option explicitly applies to all projects on the selected server. Runtime registration remains separate. No account is linked and no permissions are granted by saving. Server integration regression added; current CI needed. Removal, persistent enable/disable and OAuth coverage remain separate.
- Added searchable reusable prompt library, client-local per server, up to 50 templates, editable with conflict check, explicit removal, and insertion into empty drafts without automatic submission. Added unit and browser smoke regressions.
- Added skill authoring with a saved draft, validation, preview, copy and actual SKILL.md export. Model autoinvocation is disabled in generated frontmatter. No script execution or automatic installation; native discovery/installation still separate. Added unit and browser export tests.
- New development is not 100% acceptance: current changes need CI; real GUI use, complete Work, Office/Design, device sync, and other feature register rows remain open.

## Persistent MCP lifecycle follow-up (2026-12-01)
- Verified [preview run 46654152751](https://github.com/laitarx/openchat/actions/runs/46654152751) passed all 11 jobs at `93f46d0`, clearing the previous batch's pending CI gate.
- Added explicit, reviewed persistent enable/disable/remove of simple global remote registrations from the plugin directory. The server checks the exact selected configuration path, expected URL and disabled state, rejects shadowed or modified registrations, preserves unrelated JSONC and requires disabling before removal. The UI filters out credential-bearing or extended configs and distinguishes saved state from runtime connection status. Removal does not revoke provider OAuth authorization or guarantee other live sessions have stopped. New server regression and UI filtering unit test await CI; real credential/restart acceptance and full plugin lifecycle remain open.

## Parallel application implementation (2026-12-01)
- Reviewed global instruction-only skill installation via native config endpoint, exclusive directory/file creation, no auto invocation, plus native skill discovery UI. Full skill removal/import and collision discovery across other roots remain open.
- Added Work task center using native session creation with explicitly selected task model, model confirmation before prompt admission, server job listing and cancellation. Native conversation remains the approval and deliverable surface. Full recovery, task checkpoints and device/browser live observation remain open.
- Added local native artifact library, multi-file source editing, explicit save/delete review, best-effort conflict check, download and non-executing text preview; document/CSV/slides/SVG/HTML templates. Not a full visual Design or Office editor, not full version history.
- No manual tests requested per user direction. New changes need later integrated verification; do not claim all four workstreams complete.

- Added consent-gated Unicode input and wheel scrolling in Windows device bridge. Existing browser tools remain upstream Playwright MCP with explicit setup. Added limited structured copy-on-write Word/Excel/PowerPoint edits and an SVG card designer in local artifact studio. Actual GUI and Office round-trip verification remain pending; no full canvas or native Office UI claimed.

- Added separate persisted provider image/video selections, explicit reviewed generation via native APIs, downloadable bounded media preview and persisted last video job ID. No provider fallback, no change to existing local ComfyUI MCP, no live verification yet.

- Added instruction-only manifest import, discovered skill content review, copy-to-draft, and exact-match global removal with path/link/additional-file protections. Removal deliberately rejects arbitrary third-party skill packages. No manual acceptance run.

- Work now identifies persistent tasks through session metadata, reads actual active state and permission request count, links to the original conversation, reads recent assistant text and queues explicitly reviewed continuation using the same available model. Plugin account labels use native integration metadata; explicit credential removal calls the engine's existing removal path, not a custom token store. Provider-side revocation may be unsupported and must be checked separately.

- Artifact studio gains searchable library, explicit independent revision/copy saves, entry selection and draft file removal, bounded quoted CSV grid editor, text slide editor, and visual SVG position/size controls. Revisions are separately saved copies (not immutable automatic history); the original binary Office editing tools remain separate. No external network or script execution in the preview.

- Reused the already-present desktop browser and native file/Office viewers via explicit available-command launchers in OpenChat Tools; no duplicate browser engine. Added explicit reviewed server setting to enable native artifacts on release builds without enabling unrelated experimental flags. The portable web UI cannot open the Electron-only browser; upstream Playwright remains a distinct optional bridge. Native Office viewing is not full native editing.

- Expanded the curated integration directory to include additional official creative and productivity connectors (Runway, HeyGen, Higgsfield, ElevenLabs Agents, Meshy, Adobe and Google Workspace services). Remote endpoints are disabled registrations only; provider-specific OAuth/CIMD/client credentials, billing and connection acceptance are not assumed. Added direct task model selection and catalog capability/context/cost information in Work, sharing the existing per-task preference store.

## Implementation follow-up

- Added explicit project HTML/CSS preview with isolated static rendering and responsive widths, revision restoration to a draft, and saved dashboard and flashcard formats.
- Added visual layer drag and zoom in Design Studio, local unit and time tools, and reviewed assistant preset import/export with writing-style starters.
- Added selected-document text search, reviewed read-only SQLite queries and chart data, and local crop, resize and format conversion for still images already generated by the ComfyUI bridge.
- Added turn-based voice chat with on-device dictation and playback. The user reviews and sends text to an explicitly selected model in an ordinary conversation, and can check or interrupt the reply.
- This batch records implemented code. The full feature register remains open, including live voice, connected team dashboards, service-dependent integrations and hosted workflows.
