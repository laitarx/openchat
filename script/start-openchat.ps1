# Start OpenChat's isolated, authenticated, built local web application.
$ErrorActionPreference = "Stop"
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    throw "Install Python 3.10 or newer first."
}
& python (Join-Path $PSScriptRoot "start-openchat.py") @args
exit $LASTEXITCODE
