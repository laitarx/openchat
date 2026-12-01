# Optional browser tools (Microsoft Playwright MCP)

Reuse the upstream Apache-2.0 [Playwright MCP](https://github.com/microsoft/playwright-mcp) project rather than implementing a browser engine. The server runs separately and is not bundled or automatically installed. Install Node.js 20+ and a reviewed release of @playwright/mcp into a dedicated directory. The tested candidate version is 0.0.81 (not claimed tested until CI succeeds).

```powershell
npm install --prefix "$HOME/OpenChatBrowser" --save-exact @playwright/mcp@0.0.81
node "$HOME/OpenChatBrowser/node_modules/@playwright/mcp/cli.js" --help
```

Install the Chromium browser binary using the installed package's Playwright CLI (refer to its upstream instructions). Prepare the disabled configuration snippet from the OpenChat repository:
```powershell
python integrations/browser/configure.py --cli "$HOME/OpenChatBrowser/node_modules/@playwright/mcp/cli.js" --output browser-config.json
```

Review the snippet, then merge the openchat_browser entry into your existing OpenChat configuration and enable it manually. It starts a separate Chromium profile in memory, with the browser sandbox enabled, service workers blocked, no attached existing browser profile or saved authentication, and a dedicated default output folder. Use --headed to watch a separate window. Keep the engine's permission prompts active. Browser state is not intended to persist after closing; output files can remain on disk.

For a visible browser that keeps its task state between runs, add `--headed --profile research` when preparing the snippet. This creates or reopens a dedicated OpenChat profile under the configured media directory. Its cookies, site storage and sign-ins stay on the device and should be treated as private. Use a separate name for each workflow that needs its own browser state.

IMPORTANT: an isolated browser profile is not a network or filesystem security sandbox. The upstream tool set can navigate local/private URLs, execute browser JavaScript, upload files and interact with external sites. The output directory is not a hard file boundary. Do not enable it for untrusted autonomous tasks, do not give it private credentials, and review actions and uploads. It does not bypass website access restrictions. Do not turn off the browser sandbox to work around host setup problems. The test starts a real MCP process and navigates a local HTTP fixture only; actual external site interactions still require testing. No subscription to the browser tool itself.

Tests: install the Python MCP SDK, set OPENCHAT_PLAYWRIGHT_CLI to the reviewed local cli.js and run python -m unittest -v test_browser in this folder.
