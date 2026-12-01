OpenChat portable Windows x64 development preview
Independent fork of OpenCode (MIT). No OpenAI affiliation.
Extract the entire ZIP to a folder. Run Start-OpenChat.cmd, or open PowerShell and run .\Start-OpenChat.ps1 if your local execution policy permits. Do not weaken a managed execution policy. The application runs in your own browser on an authenticated loopback address; this is NOT an Electron desktop application or an installer.
Use the password printed by the engine and open http://127.0.0.1:44180. Keep the terminal open. Stop with Ctrl+C. Data is kept under your home directory's OpenChatData. Optional -Port and -DataRoot switches are supported.
No paid OpenChat subscription, but models and external services may have separate charges. Optional Python, Docker, ComfyUI and other tools are installed separately. The compiled engine contains the upstream CLI; do not use its upstream upgrade/install/service commands. This package has no automatic update channel. Obtain future OpenChat previews only from the fork's verified build artifacts. The executable is unsigned; this is an experimental developer preview, not a release.
The application is NOT a security sandbox. Keep tool permissions active, select trusted projects and providers, and do not expose the server beyond localhost. Delete the extracted directory to remove the app; your separate data stays unless you deliberately remove it. Review source and third-party license obligations before redistribution.
Source: https://github.com/laitarx/openchat
Original project: https://github.com/anomalyco/opencode
