$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'OpenChatUpdate.ps1')

function Assert-Equal($Actual, $Expected) {
    if ($Actual -cne $Expected) { throw "Expected '$Expected', got '$Actual'." }
}
function Assert-Rejected([scriptblock]$Action, [string]$Message) {
    try { & $Action | Out-Null }
    catch {
        if ($_.Exception.Message -notlike "*$Message*") { throw }
        return
    }
    throw "Unexpected success; expected rejection containing '$Message'."
}

function New-ReleaseFixture {
    [pscustomobject]@{
        draft = $false; prerelease = $false; tag_name = 'v0.11.0'
        assets = @([pscustomobject]@{
            name = 'OpenChat-Setup-0.11.0-x64.exe'
            browser_download_url = 'https://github.com/laitarx/openchat/releases/download/v0.11.0/OpenChat-Setup-0.11.0-x64.exe'
            digest = 'sha256:' + ('a' * 64)
            size = 1024
        })
    }
}
$release = New-ReleaseFixture
$candidate = Get-OpenChatUpdateCandidate $release '0.9.9'
Assert-Equal $candidate.Version '0.11.0'
Assert-Equal $candidate.Sha256 ('A' * 64)
Assert-Equal $candidate.Size 1024
Assert-Equal (Get-OpenChatUpdateCandidate $release '0.11.0') $null
Assert-Equal (Get-OpenChatUpdateCandidate $release '0.12.0') $null
Assert-Rejected { ConvertTo-OpenChatVersion '0.11.0-preview' } 'stable three-part'
$release.prerelease = $true
Assert-Rejected { Get-OpenChatUpdateCandidate $release '0.9.9' } 'prerelease'
$release = New-ReleaseFixture
$release.assets[0].browser_download_url = 'https://github.com/other/project/releases/download/v0.11.0/OpenChat-Setup-0.11.0-x64.exe'
Assert-Rejected { Get-OpenChatUpdateCandidate $release '0.9.9' } 'Unexpected installer download URL'
$release = New-ReleaseFixture
$release.assets[0].digest = $null
Assert-Rejected { Get-OpenChatUpdateCandidate $release '0.9.9' } 'digest is required'
$release = New-ReleaseFixture
$release.assets[0].size = 536870913
Assert-Rejected { Get-OpenChatUpdateCandidate $release '0.9.9' } 'download limit'
Assert-OpenChatDownloadUri ([uri]'https://release-assets.githubusercontent.com/test')
Assert-Rejected { Assert-OpenChatDownloadUri ([uri]'http://github.com/test') } 'destination'
Assert-Rejected { Assert-OpenChatDownloadUri ([uri]'https://github.com.evil.example/test') } 'destination'
Assert-Rejected { Assert-OpenChatDownloadUri ([uri]'https://user@github.com/test') } 'destination'
$temporary = Join-Path ([IO.Path]::GetTempPath()) ("openchat-update-test-" + [Guid]::NewGuid().ToString('N') + ".ps1")
try {
    Set-Content -LiteralPath $temporary -Value 'Write-Output "unsigned fixture"'
    $actual = (Get-FileHash -LiteralPath $temporary -Algorithm SHA256).Hash
    Assert-Rejected { Confirm-OpenChatInstaller $temporary $actual '' } 'trusted publisher'
    Assert-Rejected { Confirm-OpenChatInstaller $temporary ('0' * 64) ('A' * 64) } 'SHA256 mismatch'
    Assert-Rejected { Confirm-OpenChatInstaller $temporary $actual ('A' * 64) } 'valid Windows-trusted'
    Assert-Rejected { Save-OpenChatInstaller $candidate ([IO.Path]::GetTempPath()) '' } 'pin must be configured'
} finally { Remove-Item -LiteralPath $temporary -Force -ErrorAction SilentlyContinue }
Write-Output "OpenChat updater policy tests passed."
