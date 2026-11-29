# OpenChat — development roadmap

OpenChat is an independent, conversation-first fork of OpenCode, not an OpenAI product.
Keep the upstream MIT license, attribution and provider authentication intact.

## Current preview (0.2)

The fork now enables its conversation-first interface by default. Use `VITE_OPENCHAT_CHAT_HOME=0` to build the original interface for comparison. The Arabic/English new-chat landing has a responsive rounded composer, draft-only suggestions, shortcuts to the real free-model picker, provider connection, full model catalog and usage dialog. New settings default to a vertical sidebar with New conversation, Sessions, Search, Automations and Settings actions. Existing saved layout choices are preserved.

OpenChat itself requires no subscription. Available free cloud models can be chosen through the original free picker. Local or external models use the existing provider connection/configuration mechanism. Model availability, authentication, quota and billing remain controlled by the provider. Kimi K3.1 Pro is not guaranteed to be free or available. A local model must fit the user's hardware and be served by an installed runtime. OpenChat does not route paid requests through unauthorized endpoints or bypass provider quotas.

No provider, permission, authentication, billing, or session runtime code is modified. Build and browser checks have not yet been executed. This is an initial fork interface, not a complete replacement for ChatGPT.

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
bun dev -- --port 4444
```

Open http://localhost:4444. Do not expose the local service to untrusted networks. Configure OpenCode Go via the original provider authentication flow; a paid subscription and model availability are not assumed.

## Acceptance gates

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
4. Personal workspace: user-controlled local memory, project instructions, deletion/export, separate scopes and no secret retention.
5. Research and browser: explicit permissions, citations, cancellation, provider cost visibility; only supported integrations.
6. Local media and models: optional LM Studio/Ollama/ComfyUI connectors, verified capability detection.
7. Windows distribution: own app identity and update channel, signed installers where available, upstream licensing and secure secret storage.

## Security and upstream strategy

Use small PRs targeting dev; preserve an upstream baseline and periodically merge upstream changes with regression checks. Never alter unrelated repositories, remove safeguards, bypass provider limits, or imitate OpenAI branding. This is a public fork: never commit private prompts, account data, tokens, machine paths or credentials. Use upstream auth and OS-backed storage where supported. Disable or isolate upstream publishing workflows before creating distribution artifacts; do not publish under upstream package identifiers.
