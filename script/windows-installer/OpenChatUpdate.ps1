<#
.SYNOPSIS
Check the fork's stable release feed, stage a verified installer, or apply a staged update.
.DESCRIPTION
Installation requires an explicit -Apply and a fresh trust check against the current stable
release. A missing publisher pin, unsigned installer, mismatched digest, invalid signature
or unexpected download destination fails closed.
#>
[CmdletBinding(SupportsShouldProcess, ConfirmImpact = 'High')]
param(
    [string]$CurrentVersion,
    [string]$TrustedPublisherSha256,
    [string]$StageDirectory,
    [switch]$Apply
)

function ConvertTo-OpenChatVersion([string]$Value) {
    if ($Value -notmatch '^v?(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') {
        throw "Expected a stable three-part OpenChat version."
    }
    return [version]($Value.TrimStart('v'))
}

function Get-OpenChatUpdateCandidate($Release, [string]$InstalledVersion) {
    $installed = ConvertTo-OpenChatVersion $InstalledVersion
    if ($Release.draft -ne $false -or $Release.prerelease -ne $false) {
        throw "Draft and prerelease updates are not accepted by the stable channel."
    }
    $version = ConvertTo-OpenChatVersion ([string]$Release.tag_name)
    if ($version -le $installed) { return $null }
    $tag = [string]$Release.tag_name
    $name = "OpenChat-Setup-$version-x64.exe"
    $assets = @($Release.assets | Where-Object { $_.name -ceq $name })
    if ($assets.Count -ne 1) { throw "Expected exactly one Windows x64 installer asset." }
    $asset = $assets[0]
    $expected = "https://github.com/laitarx/openchat/releases/download/$tag/$name"
    if ([string]$asset.browser_download_url -cne $expected) { throw "Unexpected installer download URL." }
    if ([string]$asset.digest -notmatch '^sha256:[0-9A-Fa-f]{64}$') { throw "A SHA256 release asset digest is required." }
    if ($asset.size -isnot [ValueType] -or $asset.size -lt 1 -or $asset.size -gt 536870912) {
        throw "Installer size is missing or outside the download limit."
    }
    return [pscustomobject]@{
        Version = $version.ToString()
        Name = $name
        Url = $expected
        Sha256 = ([string]$asset.digest).Substring(7).ToUpperInvariant()
        Size = [long]$asset.size
    }
}

function Assert-OpenChatDownloadUri([uri]$Uri) {
    if ($Uri.Scheme -ne 'https' -or $Uri.Port -ne 443 -or $Uri.UserInfo -or
        $Uri.Host -notin @('github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com')) {
        throw "Unexpected installer download destination."
    }
}

function Confirm-OpenChatInstaller([string]$Path, [string]$ExpectedSha256, [string]$PublisherSha256) {
    if ($ExpectedSha256 -notmatch '^[0-9A-Fa-f]{64}$' -or $PublisherSha256 -notmatch '^[0-9A-Fa-f]{64}$') {
        throw "An installer digest and an independently trusted publisher certificate SHA256 pin are required."
    }
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $Path).Hash -ine $ExpectedSha256) {
        throw "Installer SHA256 mismatch."
    }
    $signature = Get-AuthenticodeSignature -LiteralPath $Path
    if ($signature.Status -ne 'Valid' -or !$signature.SignerCertificate) {
        throw "Installer must have a valid Windows-trusted Authenticode signature."
    }
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $certificateHash = [BitConverter]::ToString($sha.ComputeHash($signature.SignerCertificate.RawData)).Replace('-', '')
    } finally { $sha.Dispose() }
    if ($certificateHash -ine $PublisherSha256) { throw "Installer publisher certificate does not match the trusted pin." }
}

function Save-OpenChatInstaller($Candidate, [string]$Directory, [string]$PublisherSha256) {
    if ($PublisherSha256 -notmatch '^[0-9A-Fa-f]{64}$') {
        throw "A trusted publisher certificate SHA256 pin must be configured before downloading."
    }
    $folder = Get-Item -LiteralPath $Directory -ErrorAction Stop
    if (!$folder.PSIsContainer -or ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Choose an existing ordinary staging directory."
    }
    $output = Join-Path $folder.FullName $Candidate.Name
    if (Test-Path -LiteralPath $output) { throw "Staged installer already exists; no file was overwritten." }
    $temporary = Join-Path $folder.FullName (".openchat-" + [Guid]::NewGuid().ToString('N') + ".exe")
    Add-Type -AssemblyName System.Net.Http
    $handler = New-Object System.Net.Http.HttpClientHandler
    $handler.AllowAutoRedirect = $false
    $client = New-Object System.Net.Http.HttpClient($handler)
    $client.Timeout = [TimeSpan]::FromMinutes(3)
    $deadline = [System.Threading.CancellationTokenSource]::new([TimeSpan]::FromMinutes(3))
    $client.DefaultRequestHeaders.UserAgent.ParseAdd("OpenChatUpdater/0.10")
    $response = $null
    try {
        $uri = [uri]$Candidate.Url
        for ($attempt = 0; $attempt -lt 4; $attempt++) {
            Assert-OpenChatDownloadUri $uri
            $response = $client.GetAsync($uri, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead, $deadline.Token).GetAwaiter().GetResult()
            if ([int]$response.StatusCode -in @(301, 302, 303, 307, 308)) {
                $location = $response.Headers.Location
                $response.Dispose()
                $response = $null
                if (!$location) { throw "Installer redirect has no destination." }
                $uri = [uri]::new($uri, $location)
                continue
            }
            $response.EnsureSuccessStatusCode() | Out-Null
            break
        }
        if (!$response -or !$response.IsSuccessStatusCode) { throw "Installer download did not resolve." }
        if ($response.Content.Headers.ContentLength -and $response.Content.Headers.ContentLength -ne $Candidate.Size) {
            throw "Installer length disagrees with release metadata."
        }
        $source = $response.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
        try {
            $file = [IO.File]::Open($temporary, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
            try {
                $buffer = New-Object byte[] 65536
                $total = 0L
                while (($count = $source.ReadAsync($buffer, 0, $buffer.Length, $deadline.Token).GetAwaiter().GetResult()) -gt 0) {
                    $total += $count
                    if ($total -gt $Candidate.Size) { throw "Installer exceeds the declared size." }
                    $file.Write($buffer, 0, $count)
                }
                if ($total -ne $Candidate.Size) { throw "Installer download is incomplete." }
            } finally { $file.Dispose() }
        } finally { $source.Dispose() }
        Confirm-OpenChatInstaller $temporary $Candidate.Sha256 $PublisherSha256
        [IO.File]::Move($temporary, $output)
        return $output
    } finally {
        if ($response) { $response.Dispose() }
        $deadline.Dispose()
        $client.Dispose()
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
    }
}

function Invoke-OpenChatStagedUpdate($Candidate, [string]$Directory, [string]$PublisherSha256) {
    $folder = Get-Item -LiteralPath $Directory -ErrorAction Stop
    if (!$folder.PSIsContainer -or $folder.FullName.StartsWith('\\') -or
        ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Choose an ordinary local staging directory."
    }
    $file = Get-Item -LiteralPath (Join-Path $folder.FullName $Candidate.Name) -ErrorAction Stop
    if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        $file.Length -ne $Candidate.Size) {
        throw "The staged installer is not the expected file."
    }

    $mutex = [Threading.Mutex]::new($false, 'Local\OpenChatStableUpdate')
    $acquired = $false
    try {
        try { $acquired = $mutex.WaitOne(0) }
        catch [Threading.AbandonedMutexException] { $acquired = $true }
        if (!$acquired) { throw "An OpenChat update is already running." }
        if (Get-Process -Name 'OpenChat', 'openchat-engine' -ErrorAction SilentlyContinue) {
            throw "Close OpenChat before starting the installer."
        }
        $readLock = [IO.File]::Open($file.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
        try {
            if ($readLock.Length -ne $Candidate.Size) { throw "Staged installer length changed." }
            Confirm-OpenChatInstaller $file.FullName $Candidate.Sha256 $PublisherSha256
            $process = Start-Process -FilePath $file.FullName -WorkingDirectory $folder.FullName -PassThru -Wait
            try {
                if ($process.ExitCode -ne 0) { throw "OpenChat installer returned exit code $($process.ExitCode)." }
            } finally { $process.Dispose() }
        } finally { $readLock.Dispose() }
    } finally {
        if ($acquired) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }
}

if ($MyInvocation.InvocationName -ne '.') {
    $ErrorActionPreference = 'Stop'
    if (!$CurrentVersion) { throw "Specify the installed OpenChat version with -CurrentVersion." }
    if ($Apply -and !$StageDirectory) { throw "Specify the existing installer directory with -StageDirectory." }
    $null = ConvertTo-OpenChatVersion $CurrentVersion
    $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/laitarx/openchat/releases/latest' -Headers @{
        Accept = 'application/vnd.github+json'
        'User-Agent' = 'OpenChatUpdater/0.10'
        'X-GitHub-Api-Version' = '2022-11-28'
    } -MaximumRedirection 0 -TimeoutSec 30
    $candidate = Get-OpenChatUpdateCandidate $release $CurrentVersion
    if (!$candidate) { Write-Output "No newer stable OpenChat release."; exit 0 }
    if (!$StageDirectory) { $candidate; exit 0 }
    if ($Apply) {
        if ($PSCmdlet.ShouldProcess($candidate.Name, "Verify and apply signed OpenChat update")) {
            Invoke-OpenChatStagedUpdate $candidate $StageDirectory $TrustedPublisherSha256
        }
        exit 0
    }
    if ($PSCmdlet.ShouldProcess($StageDirectory, "Stage signed OpenChat installer")) {
        Save-OpenChatInstaller $candidate $StageDirectory $TrustedPublisherSha256
    }
}
