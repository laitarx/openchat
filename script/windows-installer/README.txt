OpenChat Windows x64 installer preview
OpenChat is an independent fork of OpenCode (MIT).
Source: https://github.com/laitarx/openchat

Install for the current Windows user and open OpenChat Preview from Start.
Keep its console open and visit the printed loopback address in your browser.
Sign in with username opencode and the session password shown in the console.
Press Ctrl+C to stop the server before installing another build or uninstalling.
The optional startup task opens the visible OpenChat console at Windows sign-in
for the current account, so its scheduler can run while the console is open.
Clear the task in Setup or disable OpenChatPreview in Windows Startup Apps to
turn it off.

OpenChat uses the same OpenChatData folder under your profile as the portable build.
With OpenChat stopped, copy the entire OpenChatData folder to back it up. To restore,
keep a copy of your current folder and replace it with your backup before starting.
The folder can contain private data, including conversations and provider credentials.
Browser-local preferences also depend on your browser profile and address.

The installer leaves OpenChatData in place on uninstall. To upgrade manually, get a
new installer and its SHA256 from the OpenChat fork's GitHub Actions, verify the
file hash, close OpenChat, and run the installer. No automatic updater is configured.
The packaged OpenChatUpdate.ps1 can check the public fork stable release feed:
  powershell -File OpenChatUpdate.ps1 -CurrentVersion 0.10.0
For a future signed release, -StageDirectory and -TrustedPublisherSha256 stage an
installer only after checking size, SHA256, Windows Authenticode trust and the
independently supplied publisher certificate SHA256 pin. Obtain the pin through
a trusted publisher channel. To install a staged stable update, close OpenChat
and invoke the same command with -Apply. The script checks the latest stable
release again, verifies the staged installer under a read lock, requests
confirmation, and waits for the installer result. The signed-update route
requires a stable signed release and a configured publisher certificate pin.
The engine also includes the upstream CLI. Do not use its upstream upgrade commands.
This development preview is unsigned and has no publication or release approval.
Optional integrations still require their own runtimes and permissions.
