# OpenChat — development roadmap

OpenChat is an independent, conversation-first fork of OpenCode, not an OpenAI product.
Keep the upstream MIT license, attribution and provider authentication intact.

## Current preview (phase 1)

The existing `packages/app` SolidJS frontend is reused, including its real composer, provider and model selection, workspace selection, MCP controls and existing session engine. The opt-in `VITE_OPENCHAT_CHAT_HOME=1` build switch replaces the animated new-session wordmark with a compact OpenChat greeting (Arabic when the locale is Arabic, English otherwise) and constrains the landing composer width to 760px. Without the switch, the upstream landing remains unchanged. No provider, permissions, authentication, billing, or session runtime code is modified.

This is a first UI increment, not a completed ChatGPT replacement. Build and browser checks have not been executed as part of the initial API-only commits.

## Run locally (Windows PowerShell)

Install Git and the Bun version pinned by the root package.json. Clone the fork:

```powershell
git clone https://github.com/laitarx/openchat.git
cd openchat
git switch openchat-foundation
bun install --frozen-lockfile
bun dev serve --port 4096
```

In a second terminal, from the repository root:

```powershell
cd packages/app
$env:VITE_OPENCHAT_CHAT_HOME = "1"
bun dev -- --port 4444
```

Open http://localhost:4444. Do not expose the local service to untrusted networks. Configure OpenCode Go via the original provider authentication flow; a paid subscription and model availability are not assumed.

## Acceptance gates

- Run `bun run check` from the root, then `bun typecheck` and `bun run build` from packages/app.
- Compare preview on/off: new draft, Arabic RTL and English LTR, narrow and wide windows, light/dark, keyboard navigation.
- Verify prompt submission, cancel, attachment handling, provider/model picker, project/worktree selection, and existing permission prompts.
- Confirm a real OpenCode Go request with the selected available model using a user-authorized account. Do not publish credentials or use a paid account in CI.
- Keep upstream behavior intact with the switch off; inspect applicable existing E2E tests and follow app AGENTS.md and test skills before adding regression tests.
- No release or merge until verification.

## Phases

1. Foundation: upstream source, branch, opt-in draft landing. **Implementation started; checks pending.**
2. Conversation-first shell: session history/search, project grouping, simplified sidebar, composer and transcript layout; preserve accessibility and benchmark timeline changes.
3. Model and tools: actual provider catalog, reasoning options, attachments, existing agents, MCP, permission UI and truthful usage indicators.
4. Personal workspace: user-controlled local memory, project instructions, deletion/export, separate scopes and no secret retention.
5. Research and browser: explicit permissions, citations, cancellation, provider cost visibility; only supported integrations.
6. Local media and models: optional LM Studio/Ollama/ComfyUI connectors, verified capability detection.
7. Windows distribution: own app identity and update channel, signed installers where available, upstream licensing and secure secret storage.

## Security and upstream strategy

Use small PRs targeting dev; preserve an upstream baseline and periodically merge upstream changes with regression checks. Never alter unrelated repositories, remove safeguards, bypass provider limits, or imitate OpenAI branding. This is a public fork: never commit private prompts, account data, tokens, machine paths or credentials. Use upstream auth and OS-backed storage where supported. Disable or isolate upstream publishing workflows before creating distribution artifacts; do not publish under upstream package identifiers.
