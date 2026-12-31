# Fixed entry point for the incumbent private owner's fresh activation packet.
# No download, extraction, service management, credential or history access.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-f]{40}$')][string]$ExpectedMain)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$entered = $false
$handles = [Collections.Generic.List[IDisposable]]::new()

function Stop-BeforeEntry([string]$Reason) {
    [Console]::Out.WriteLine('READER_INSTALL_V1=' + $Reason)
    exit 22
}

function Lock-VerifiedFile([string]$Path,[string]$Digest,[long]$Limit) {
    $cursor = $Path
    while ($cursor) {
        if (([IO.File]::GetAttributes($cursor) -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw 'INVALID_PATH'
        }
        $cursor = [IO.Path]::GetDirectoryName($cursor)
    }
    $handles.Add([ReaderDirectory]::Pin($Path))
    if (([IO.File]::GetAttributes($Path) -band 0x410) -ne 0) { throw 'INVALID_MEMBER' }
    $stream = [IO.File]::Open($Path,'Open','Read','Read')
    $handles.Add($stream)
    if ($stream.Length -lt 1 -or $stream.Length -gt $Limit) { throw 'INVALID_SIZE' }
    $hasher = [Security.Cryptography.SHA256]::Create()
    try { $actual = [BitConverter]::ToString($hasher.ComputeHash($stream)).Replace('-','').ToLowerInvariant() }
    finally { $hasher.Dispose() }
    if ($actual -cne $Digest) { throw 'PIN_MISMATCH' }
}

try {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = [Security.Principal.WindowsPrincipal]::new($identity)
    if ($identity.IsSystem -or $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        Stop-BeforeEntry 'OWNER_REQUIRED'
    }
    $git = 'C:\Program Files\Git\cmd\git.exe'
    $root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
    function Confirm-Source {
        $branch = & $git --no-replace-objects -C $root symbolic-ref HEAD 2>$null
        if ($LASTEXITCODE -ne 0 -or $branch -cne 'refs/heads/main') { throw 'BRANCH' }
        foreach ($ref in @('HEAD','refs/remotes/origin/main')) {
            $head = & $git --no-replace-objects -C $root rev-parse --verify $ref 2>$null
            if ($LASTEXITCODE -ne 0 -or $head -cne $ExpectedMain) { throw 'HEAD' }
        }
    }
    Confirm-Source
    # Read the release from the exact protected commit, never from a writable
    # sidecar, caller-controlled field, private stage, or historical journal.
    $spec = $ExpectedMain + ':scripts/windows/openclaw-reader-release-v1.lock'
    $record = @(& $git --no-replace-objects -C $root cat-file blob $spec 2>$null)
    if ($LASTEXITCODE -ne 0 -or $record.Count -ne 1 -or
        $record[0] -cnotmatch '^reader-1506-r3 ([a-f0-9]{64}) ([a-f0-9]{64}) ([a-f0-9]{64}) ([a-f0-9]{64})$') {
        Stop-BeforeEntry 'RELEASE_REQUIRED'
    }
    $installer,$manifest,$review,$witness = $Matches[1],$Matches[2],$Matches[3],$Matches[4]
    $local = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
    if (!$local -or $local -cne $env:LOCALAPPDATA -or $local -notmatch '^[A-Za-z]:\\') {
        Stop-BeforeEntry 'OWNER_REQUIRED'
    }
    $homeRoot = Join-Path $local 'Stephanos\OpenClawChatTunnel'
    $stage = Join-Path $homeRoot 'reader-1506-r3'
    Protect-ReaderDirectory $stage
    Protect-ReaderDirectory (Join-Path $stage 'payload\server')
    Protect-ReaderDirectory (Join-Path $stage 'payload\question-events')
    $entry = Join-Path $stage 'activate-existing-host.ps1'
    if (![IO.File]::Exists($entry)) { Stop-BeforeEntry 'STAGE_REQUIRED' }
    Lock-VerifiedFile $entry $installer 262144
    Lock-VerifiedFile (Join-Path $stage 'activation-manifest.json') $manifest 32768
    Lock-VerifiedFile (Join-Path $stage 'independent-activation-review.json') $review 32768
    # Hold the entire private review closure through the owner transaction.
    $packet = Get-Content -Raw -LiteralPath (Join-Path $stage 'activation-manifest.json') | ConvertFrom-Json
    $decision = Get-Content -Raw -LiteralPath (Join-Path $stage 'independent-activation-review.json') | ConvertFrom-Json
    if ($decision.ownerSid -cne $identity.User.Value -or $decision.processWitnessSha256 -cne $witness -or
        $decision.verdict -cne 'PASS' -or $decision.reviewedFiles.'activation-manifest.json' -cne $manifest -or
        $decision.reviewedFiles.'activate-existing-host.ps1' -cne $installer) { throw 'IDENTITY' }
    $now = [DateTimeOffset]::UtcNow
    $observed = [DateTimeOffset]::ParseExact($decision.witnessObservedAtUtc,'o',[Globalization.CultureInfo]::InvariantCulture)
    if ($observed -gt $now -or ($now - $observed).TotalMinutes -gt 10) { throw 'STALE_WITNESS' }
    Protect-ReaderDirectory (Join-Path $stage 'review')
    Lock-VerifiedFile (Join-Path $homeRoot 'openclaw-chat-tunnel-host.ps1') 'ed57555c560c323421a427544d87941f6ad7e5eeeb063b0827ee195c9c3fbfc6' 1048576
    foreach ($extra in @('review\qualified-reader-event-source-review.json','observe-existing-processes.ps1','process-observer-manifest.json')) {
        Lock-VerifiedFile (Join-Path $stage $extra) $decision.reviewedFiles.$extra 1048576
    }
    $members = [ordered]@{
        'server\openClawChatGatewayV1.mjs' = 'cdfc5422bb70c028d29788cb8dd628515d936607ba1e67faa72bb1f96e19b9c8'
        'server\openClawChatTargetBindingsV1.mjs' = '8c963da7632c911aaf83482e7ccb862d7d073de0d9f3deca0231983d8e18a059'
        'server\openclaw-chat-mcp.mjs' = '80b3b348f33812525becbd25b42f34d92dba718401962e540d8e1bff9b71cfab'
        'question-events\openclaw-question-event-host.mjs' = 'bc93eb8979a0c1111c74f77f78bc70d2de26475eaf8ac3c6bac8938d636948a3'
    }
    $targets = @('server\openclaw-chat-mcp.mjs','server\openClawChatGatewayV1.mjs',
        'server\openClawChatTargetBindingsV1.mjs','question-events\openclaw-question-event-host.mjs',
        'question-events\question-event-independent-review.json','openclaw-chat-tunnel-host.json')
    if (@($packet.files).Count -ne $targets.Count) { throw 'TARGETS' }
    for ($i=0; $i -lt $targets.Count; $i++) {
        $row = $packet.files[$i]
        $name = $targets[$i]
        $payload = 'payload\' + $name
        if ($row.target -cne $name -or $row.payload -cne $payload -or
            $row.beforeSha256 -cnotmatch '^[a-f0-9]{64}$' -or $row.afterSha256 -cnotmatch '^[a-f0-9]{64}$' -or
            $decision.reviewedFiles.$payload -cne $row.afterSha256 -or
            ($members.Contains($name) -and $members[$name] -cne $row.afterSha256)) { throw 'CLOSURE' }
        $members[$name] = $row.afterSha256
        Lock-VerifiedFile (Join-Path $stage ('payload\' + $name)) $members[$name] 1048576
    }
    $journal = Join-Path $stage 'activation-once.json'
    if (Test-Path -LiteralPath $journal) { $entered=$true; throw 'PRIOR_ATTEMPT' }
    Confirm-Source
    # Only the independently pinned owner may take exclusive custody, check
    # preimages and witness, create its one-use journal, back up and roll back.
    $entered = $true
    $raw = @(& $entry -Mode Apply -ReviewSha256 $review -ProcessWitnessSha256 $witness 2>$null 3>$null 4>$null 5>$null 6>$null)
    if ($raw.Count -ne 1 -or $raw[0] -isnot [string] -or $raw[0].Length -gt 16384) { throw 'RECEIPT' }
    $receipt = ConvertFrom-Json -InputObject $raw[0]
    if ($receipt.operation -cne 'reader-1506-r3' -or $receipt.schemaVersion -cne 'stephanos.openclaw-existing-owner-activation-result.v6' -or
        $receipt.reviewSha256 -cne $review -or $receipt.manifestSha256 -cne $manifest -or
        $receipt.processWitnessSha256 -cne $witness) { throw 'BINDING' }
    foreach ($key in @('ok','sourceInstalled','custodyReleased','backupVerified','journalCommitted')) {
        if ($receipt.$key -isnot [bool] -or !$receipt.$key) { throw 'INCOMPLETE' }
    }
    $backups = Join-Path $stage 'retained-before'
    Protect-ReaderDirectory $backups
    for ($i=0; $i -lt $targets.Count; $i++) {
        Lock-VerifiedFile (Join-Path $backups ($i.ToString('D2')+'.before')) $packet.files[$i].beforeSha256 1048576
    }
    $recorded = Get-Content -Raw -LiteralPath $journal | ConvertFrom-Json
    if ($recorded.operation -cne 'reader-1506-r3' -or $recorded.phase -cne 'LOCAL_READY_CLOUD_OUTCOME_UNPROVEN' -or
        $recorded.installerSha256 -cne $installer -or $recorded.manifestSha256 -cne $manifest -or
        $recorded.reviewSha256 -cne $review -or $recorded.processWitnessSha256 -cne $witness) { throw 'JOURNAL' }
    foreach ($name in $members.Keys) { Lock-VerifiedFile (Join-Path $homeRoot $name) $members[$name] 1048576 }
    Confirm-Source
} catch {
    if (!$entered) { Stop-BeforeEntry 'PREFLIGHT_FAILED' }
    [Console]::Out.WriteLine('READER_INSTALL_V1=UNKNOWN_NO_REPLAY')
    exit 23
} finally {
    foreach ($stream in $handles) { $stream.Dispose() }
}
[Console]::Out.WriteLine('READER_INSTALL_V1=SOURCE_INSTALLED')
exit 0
