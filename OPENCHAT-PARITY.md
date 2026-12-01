# Functional parity acceptance rubric (100 points)

Historical rubric. See [application-first acceptance](OPENCHAT-APP-SCOPE.md) for the current completion target. Do not present the historical 33/100 as the new application completion percentage.

Target: ChatGPT application capabilities, not model intelligence or name/brand parity. Do not count a feature merely because OpenCode contains its source, a button is rendered, a unit test passes for one helper, or a mock confirms a request. Each scenario below is binary, weighted by the importance of the workflow. Award only if the described behavior is tested on the OpenChat fork with recorded evidence. Partial implementation stays unscored for that scenario; report implementation coverage separately from verified score. An external service may be installed and optional, but a real integration test is required for the corresponding live workflow. This is a project-specific engineering rubric, not an official ChatGPT feature list. The first target is 70 verified points, not feature count.

| Area | Points | Acceptance scenario |
|---|---:|---|
| Conversations | 4 | Free or user-authorized model actually streams a reply; cancel and retry work. |
| Conversations | 4 | Edit/regenerate/fork, archive/delete, search and session history work after restart. |
| Conversations | 3 | Desktop and mobile layouts usable, keyboard navigation, Arabic RTL and dark/light verified. |
| Conversations | 3 | Attachments, model capabilities, visible reasoning selection and errors function across real conversations. |
| Providers | 4 | Free cloud provider request without paid Go and clear limit handling. |
| Providers | 4 | Real Ollama or LM Studio request, provider selection and local capability handling. |
| Providers | 2 | Model switching across providers, accurate usage/cost display and limits verified against providers. |
| Memory/projects | 4 | Personal memory persists, editable/deletable and can be explicitly inserted without automatic sending. |
| Memory/projects | 4 | Project-scoped instructions and history tested across at least two projects and two server scopes. |
| Memory/projects | 4 | Relevant automatic memory with opt-in, removal, conflict handling and temporary chat. |
| Web | 4 | Live source-backed search (configured provider) returns real links and citation provenance. |
| Web | 4 | Multi-step research with independent full-source verification, citations, progress and cancellation. |
| Web | 3 | Browser interaction with permissions and tested external navigation. |
| Documents/data | 4 | Read PDF/DOCX/XLSX/PPTX plus CSV, including errors; actual MCP round trip from OpenChat. |
| Documents/data | 3 | Generate editable documents/spreadsheets/slides/PDF, open resulting artifacts and verify contents. |
| Documents/data | 4 | Safe execution or analysis environment, charts, file lifecycle and bounded resources. |
| Media/voice | 4 | Generate image through a real local or cloud integration and preview/download result. |
| Media/voice | 3 | Edit images or generate video through a real configured workflow. |
| Media/voice | 2 | Speak assistant reply with real installed local voice and stop reliably. |
| Media/voice | 3 | Microphone input and two-way live voice with explicit consent and error handling. |
| Agents/tasks | 4 | Multi-step agent with real tool calls, plan, permissions, stop, recovery and results. |
| Agents/tasks | 3 | Scheduled task actually fires, persists, can be edited/deleted, and delivers notification. |
| Agents/tasks | 3 | Durable long task resumes or recovers after client restart. |
| Extensions | 3 | Install/configure a real MCP integration, scope permissions, disable and revoke access. |
| Extensions | 3 | Custom assistant/tool profiles, editable and isolated from other projects. |
| Interactive | 3 | In-chat declarative chart renders signed values and switches/sorts table in browser test. |
| Interactive | 2 | Interactive forms/calculators or app preview safely isolated from arbitrary code and credentials. |
| Distribution | 4 | Independently branded Windows installer starts and updates only from the fork, uninstall tested. |
| Distribution | 3 | Secure storage, backup/export and restore, clear privacy behavior and regression tests. |
| Distribution | 2 | Cross-device sync or documented working mobile/PWA and session recovery. |

Total: 100. Keep acceptance evidence as links to exact CI run, platform and commit, plus reproducible live-integration procedure without credentials. Do not confuse compile success with functional parity. No score is a release approval; release gates include security review, complete build and real smoke tests.

## Verified baseline evidence

Commit `400b0f064b315e1363d39d83a7b2163d7583e726`: [preview CI](https://github.com/laitarx/openchat/actions/runs/46251023158) passed. Browser scenarios for personal note persistence, explicit insertion/removal and chart table sorting pass against the mocked backend. Count 7/100 for these local UI scenarios (4 memory + 3 chart), not for provider or MCP round-trip scenarios. Document/search fixture tests and typecheck/build are partial evidence, not full scenario points. This is a conservative verified floor, not a percentage of source code implemented.

Commit `cee610a4710114bbf791d03921b8d1735b0209d1`: [preview CI](https://github.com/laitarx/openchat/actions/runs/46251806026) passed the interactive calculator browser scenario in addition to the earlier three. Count 2 additional points (9/100 verified floor). PDF round trip and ComfyUI thumbnail/export fixture tests also pass, but the full documents/media scenarios require live integration and are not scored yet.

Commit `db246f58709998415be12a868549f80e3f3d8c5e`: [preview CI](https://github.com/laitarx/openchat/actions/runs/46253167965) passed note backup/restore and project/server isolation (notes and named assistant presets), plus prior browser scenarios. The separate history-isolation and full assistant tool-profile requirements are not yet established, so the conservative verified floor remains 9/100. The local evidence collection workflow and real Python stdio document MCP tests also passed; live sites and OpenCode registry integration are tracked separately.

Commit `c31dba4f1720873ae9dddde17959afb2be520e20`: [engine job](https://github.com/laitarx/openchat/actions/runs/46253498495/job/141316815579) passed the real Python document MCP subprocess through the OpenCode registry with permission rejection, approved writes/readback and disable/removal. This is stronger than stand-alone MCP fixture evidence, but the full end-to-end frontend/provider, document format and extension scenarios are not awarded automatically.

Commit `01add639adf8c269a6040f1afda563879ffb3091`: [live Ollama job](https://github.com/laitarx/openchat/actions/runs/46261959657/job/141343432660) passed an actual configured local model request through the native session API, with model listing, response text, completion and first-token timing. Award 4 provider points (13/100). Browser smoke, scoped integration dashboard, local synthetic microphone WAV, and conversation output-library download also passed. The Windows portable artifact was built and its compiled server/auth/embedded UI passed smoke testing ([artifact run](https://github.com/laitarx/openchat/actions/runs/46261959657)); no installer, update or uninstall acceptance yet. Actual DOCX/XLSX/PPTX/PDF generation and parser readback have passed ([document tests](https://github.com/laitarx/openchat/actions/runs/46261959657/job/141343432654)), awarding 3 document generation points (16/100 conservative verified floor). Full frontend-to-real-engine document workflows, real voice, external browser navigation, live search, GPU generation and independent security review remain separate gates. Implementation coverage estimates are not this score.


## 2026-11-30 integration acceptance and development follow-up

- PR #2 ([installer CI](https://github.com/laitarx/openchat/actions/runs/46273800154/job/141380369892), head `4e5b345`) and PR #3 ([live CI](https://github.com/laitarx/openchat/actions/runs/46378971644), head `6ff9a0e`) were reviewed and merged into openchat-foundation; dev remains untouched.
- Award 4 points for live source-backed web search: the real SearXNG/MCP test returned two HTTPS texts and query provenance. Verified floor **20/100** (previous 16). Both sources were on one hostname; independent research corroboration and full session-to-MCP cancellation are not awarded.
- Real authenticated Chromium tested Arabic RTL/dark at 390px and English LTR/light at 1440px, including keyboard draft activation. This is strong landing-page evidence; complete conversation layout/accessibility is still unscored.
- Real offline Faster-Whisper inference on synthetic Arabic and English WAVs passed permission rejection; the tiny model's Arabic accuracy was limited. Physical mic, spoken reply and complete voice loop are not awarded.
- Windows x64 installer exercised install/auth, backup/restore, same-engine manual upgrade and uninstall. Unsigned, no automatic updates or different-engine database migration verified; full distribution scenario not yet awarded.
- Subsequent changes add opt-in strict research hostname diversity, coroutine/MCP cancellation regression tests, memory paragraph review/removal, same-origin BroadcastChannel synchronization and conflict protection. These are implementation changes, not extra verified points until tests pass. Cross-device synchronization and automatic memory remain open.
- Next physical acceptance: configured ComfyUI image, edit and video workflow with preview/download; actual microphone and local voices; CUDA dependencies and Arabic transcription quality; real local-model memory use. Do not use paid credentials or expose local services publicly.


### Contextual recall and upgrade follow-up

The eight executed jobs in [preview run 46389184511](https://github.com/laitarx/openchat/actions/runs/46389184511) passed after the prior integration and memory/research changes. Windows portable and live Ollama jobs were skipped on that PR run. No additional full-scenario points are awarded on that basis alone; the conservative verified floor remains **20/100**.

The subsequent implementation adds one-shot consent for automatically matched personal memory on the next normal send, route-independent same-origin note synchronization, a separate-engine Windows upgrade CI scenario, and a fail-closed signed release staging utility. Their latest CI is pending. The remaining memory scenario still requires real model evidence, broader automatic capture/temporary-chat behavior and conflict verification; the installer scenario still requires a functioning signed release and update path. No release approval or 100% parity claim.

### Subsequent successful CI and new pending acceptance
[Previous full preview](https://github.com/laitarx/openchat/actions/runs/46402073483) passed ten jobs and [Windows installer](https://github.com/laitarx/openchat/actions/runs/46402073430) passed its separate-engine upgrade and trust-policy tests. This confirms the implemented previous batch, but does not award the complete distribution or automatic-memory scenario. Verified floor remains **20/100** until additional complete scenarios are reviewed. New speech synthesis, real local conversation lifecycle and server automation/job acceptance checks are pending; physical GPU and microphone evidence is still required. Never interpret successful build/job counts as parity points.


### Field fixes and live memory acceptance

- [Full preview at d144e37](https://github.com/laitarx/openchat/actions/runs/46406389352) passed all ten jobs; [installer run](https://github.com/laitarx/openchat/actions/runs/46406389000) also passed.
- Award 4 conversation lifecycle points: the [live Ollama job](https://github.com/laitarx/openchat/actions/runs/46406389352/job/141805807099) passed both actual-model tests, including the on-disk history reopen, fork, edit/regeneration, archive/search/delete and directory isolation API scenario. Verified floor **24/100**. Streaming interruption/retry across actual providers remains separately unscored.
- PR #4 and #5 were reviewed and merged into openchat-foundation (not dev). [PR #4 CI](https://github.com/laitarx/openchat/actions/runs/46455420604) passed; the CSP permits blob media only in media-src, and the configured Windows CUDA DLL preload is opt-in. The contributor reported successful CUDA inference on RTX 3060 Ti 8 GiB and playback progress after applying the policy, but the physical microphone Arabic phrase was mistranscribed. Local installed voice stop was tested outside OpenChat; do not award full voice scenarios.
- [PR #5 live browser job](https://github.com/laitarx/openchat/actions/runs/46454864359/job/141979291145) passed three Chromium tests including cross-view note conflict, one-shot approval, captured request to a real loopback llama.cpp model, successful model completion and deleted-note suggestion suppression. It does not assert the exact answer text, and automatic capture and temporary chat remain incomplete. No additional memory points yet.
- Added the CLI embedded web UI CSP regression test to the foundation preview workflow. Fresh combined CI is required before a release. ComfyUI live generation/edit/video and physical voice accuracy remain open.


### Physical voice follow-up

The combined [preview CI at c76c69a](https://github.com/laitarx/openchat/actions/runs/46460491918) passed. The field contributor subsequently reported physical LCS_USB_AUDIO recording (15.3 seconds), successful CUDA/MCP execution but 8/8 Arabic word errors, actual assistant reply read via Microsoft David with 21 ms observed stop, and verified local WAV preview/download for Arabic and English. The installed Windows preview and separate-engine upgrade were also reported successful. The report is field evidence supplied by the user, not a newly independently reproduced microphone/voice test in this environment. Keep the previously verified CI/acceptance floor **24/100**; the local voice read/stop scenario has a further 2 points of reported field evidence (26/100 if accepted). Full two-way voice and accurate physical transcription remain unverified. GPU image/edit/video workflows are not tested; RTX 3060 Ti 8 GiB is the available field GPU, not the RTX 3080.

Subsequent implementation adds consent-gated local PCM signal inspection, an exact-silence guard, explicit careful/unfiltered transcription comparison modes, microphone selection after permission, and browser recording diagnostics on the exported PCM. No raw audio or reference speech is included in Git. Regression tests added; latest CI required. No new acceptance points for those changes yet.

### Windows Arabic voice and mixed-media checks

- Three Arabic clips captured in OpenChat on a physical `LCS_USB_AUDIO` microphone produced 3 word errors over 29 reference words with `large-v3` through the local CUDA MCP bridge. Standard, careful and unfiltered modes tied. Signal and timing measurements are in the [speech integration notes](integrations/speech/README.md#windows-field-measurements).
- OpenChat read an Arabic reply from local SmolLM2 using Microsoft Naayf in Chrome. Playback stopped after the in-app Stop reading aloud command and when switching to another conversation. Replay completed normally. Observed stop times were 13 ms and 30 ms, respectively.
- One Conversation files library contained an eSpeak NG WAV, two PNGs and an H.264 MP4. Chrome rendered both PNGs, played the WAV and MP4, and stopped the WAV when the video preview replaced it. Every downloaded file matched the source bytes. The image and video fixtures came from a local ComfyUI API fixture.

### Native ComfyUI media on Windows

An isolated OpenChat build at `0426d84` submitted three approved workflows to ComfyUI 0.46.0 at `a277b5b` running locally on the CPU. The OpenChat Conversation files library rendered the two PNGs, played the MP4 and downloaded all three with SHA-256 hashes matching the ComfyUI outputs. The edit inverted the first PNG with a maximum difference of one 8-bit color level from the expected inversion. The two-second MP4 decoded as 12 distinct H.264 frames.

| Approved workflow | Verified output | ComfyUI execution |
| --- | --- | ---: |
| Composite a test image | PNG, 384 × 256 | 0.071 s |
| Load and invert that image | PNG, 384 × 256 | 0.023 s |
| Composite and encode a 12-frame animation | H.264 MP4, 320 × 240 | 0.071 s |

These workflows used built-in image and video nodes. They verified the live transport and media handling before running the model workflows.

### CUDA image, image editing and video on Windows

OpenChat at `0426d84` used the consent-gated ComfyUI MCP bridge with local ComfyUI 0.46.0, PyTorch 2.14.1+cu130 and a GeForce RTX 3060 Ti with 8 GiB. The workflows used Stable Diffusion 1.5 FP16 and four-step AnimateDiff-Lightning with AnimateDiff-Evolved. [Stable Diffusion weights](https://huggingface.co/Comfy-Org/stable-diffusion-1.5/blob/ce8e3e3657a9b767b33fc0171ff91fb04aed1b2f/v1-5-pruned-emaonly-fp16.safetensors), [AnimateDiff weights](https://huggingface.co/ByteDance/AnimateDiff-Lightning/blob/34cddc168c90f122adaffa7f6f7172848bbcabb9/animatediff_lightning_4step_comfyui.safetensors), [AnimateDiff-Evolved source](https://github.com/Kosinkadink/ComfyUI-AnimateDiff-Evolved/tree/9257651221002dcba0a12f9cff37e1944e58fb60).

| Approved workflow | ComfyUI execution | Total GPU memory before → observed peak |
| --- | ---: | ---: |
| Text-to-image, 384 × 384, 18 Euler steps | 4.58 s | 1,216 → 3,404 MiB |
| Image-to-image on the generated PNG, 20 steps and 0.90 denoise | 2.50 s | 3,379 → 3,569 MiB |
| AnimateDiff from the generated PNG, 12 frames at 6 fps, four Euler steps and 0.50 denoise | 4.59 s | 3,425 → 6,634 MiB |

ComfyUI reported execution time. `nvidia-smi` sampled total device memory at 250 ms intervals, including memory already in use. The image ran first and later jobs reused loaded weights. OpenChat displayed the PNGs and played the two-second H.264 MP4. Each downloaded file matched the SHA-256 hash of its engine output. Independent decoding found 12 distinct video frames. The style and geometry shifted during the color edit, and the video had visible background artifacts. The same model workflows also ran on the CPU in 72.63 s, 82.43 s and 157.26 s, respectively.

To reproduce the round trip, run ComfyUI on loopback in low VRAM mode and register the reviewed API workflows in the OpenChat bridge. Use seed `9438347` with Euler for all three workflows. The first workflow uses an empty latent, the normal scheduler and CFG 7. The edit and video load the first PNG and encode it with the checkpoint VAE. The edit uses the normal scheduler and CFG 8.5. The video repeats the latent 12 times, uses the AnimateDiff Loader with the AnimateDiff square-root-linear beta schedule, and samples with `sgm_uniform` and CFG 1. Decode and save the PNGs or encode the video with Create Video and Save Video. Approve `comfy_submit` and `comfy_download` for each result, then open Conversation files and compare the downloads with the ComfyUI output directory.

Award 4 points for live image generation and preview/download, 3 for live editing and video, and 2 for the independently verified local voice playback/stop above. The verified floor is **33/100**. The separate two-way live voice scenario remains open.
