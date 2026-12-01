param(
    [ValidateRange(1024,65535)][int]$Port = 44180,
    [string]$DataRoot = (Join-Path $HOME "OpenChatData")
)
$ErrorActionPreference = "Stop"
$engine = Join-Path $PSScriptRoot "openchat-engine.exe"
if (-not (Test-Path -LiteralPath $engine -PathType Leaf)) { throw "OpenChat engine is missing. Extract the entire preview ZIP." }
$root = [System.IO.Path]::GetFullPath($DataRoot)
$bundle = [System.IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\')
if ($root.TrimEnd('\').Equals($bundle, [StringComparison]::OrdinalIgnoreCase) -or
    $root.StartsWith($bundle + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw "Choose a separate data directory outside the extracted application folder."
}
$listener = New-Object System.Net.Sockets.TcpListener ([System.Net.IPAddress]::Loopback), $Port
try { $listener.Start() } finally { $listener.Stop() }

# Child script only; do not inherit another OpenCode installation's configuration.
Get-ChildItem Env: | Where-Object { $_.Name -match '^(OPENCODE_|VITE_|SENTRY_)' } | ForEach-Object {
    Remove-Item -LiteralPath ("Env:" + $_.Name)
}
function SafeDirectory([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) {
        New-Item -ItemType Directory -Path $Path -Force | Out-Null
    }
    $item = Get-Item -LiteralPath $Path -Force
    if (-not $item.PSIsContainer -or ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
        throw "OpenChat data paths must be ordinary directories: $Path"
    }
}
SafeDirectory $root
$env:XDG_CONFIG_HOME = Join-Path $root "xdg-config"
$env:XDG_DATA_HOME = Join-Path $root "data"
$env:XDG_CACHE_HOME = Join-Path $root "cache"
$env:XDG_STATE_HOME = Join-Path $root "state"
$env:OPENCODE_CONFIG_DIR = Join-Path $root "config"
foreach ($folder in @($env:XDG_CONFIG_HOME, $env:XDG_DATA_HOME, $env:XDG_CACHE_HOME, $env:XDG_STATE_HOME, $env:OPENCODE_CONFIG_DIR)) {
    SafeDirectory $folder
}
$env:OPENCODE_DB = Join-Path $env:XDG_DATA_HOME "openchat.db"
if (Test-Path -LiteralPath $env:OPENCODE_DB) {
    $item = Get-Item -LiteralPath $env:OPENCODE_DB -Force
    if ($item.PSIsContainer -or ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
        throw "OpenChat database must be an ordinary file."
    }
}
Write-Host "OpenChat portable preview"
Write-Host "Open http://127.0.0.1:$Port after the engine says server listening."
Write-Host "Use the generated server password printed below. Keep it private."
Write-Host "Data: $root"
Write-Host "Ctrl+C stops this foreground server. No automatic updates."
& $engine serve --hostname 127.0.0.1 --port $Port
exit $LASTEXITCODE
