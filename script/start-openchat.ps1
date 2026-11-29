# Start the development preview on this computer; run from a trusted checkout after installing dependencies.
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
    throw "Install the Bun version pinned in package.json first."
}
if (-not (Test-Path (Join-Path $root "node_modules"))) {
    throw "Run bun install --frozen-lockfile in the repository root first."
}
Start-Process -FilePath "powershell.exe" -WorkingDirectory $root -ArgumentList "-NoExit", "-Command", "bun dev serve --port 4096"
Start-Process -FilePath "powershell.exe" -WorkingDirectory (Join-Path $root "packages/app") -ArgumentList "-NoExit", "-Command", "bun dev -- --port 4444"
Write-Host "Open http://localhost:4444 after both development servers report ready. Close both terminals to stop them."
