# Existing-alias recovery only. Run via reviewed Commander maintenance.
# The operator must settle any earlier activation before issuing a new repair.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{40}
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Test-LocalReady($Receipt) {
    return ($Receipt.ok -eq $true -and $Receipt.state -ceq 'LOCAL_READY' -and
        $Receipt.runtime.processRunning -eq $true -and
        $Receipt.runtime.healthy -eq $true -and $Receipt.runtime.ready -eq $true)
}

function Invoke-ChatRecovery($Context) {
    $before = Invoke-Status $Context
    if (Test-LocalReady $before) { return 'LOCAL_ALREADY_READY' }
    if ($before.state -cne 'LOCAL_NOT_READY' -or $before.runtime.processRunning -isnot [bool] -or
        $before.runtime.processRunning -or $before.runtime.healthy -ne $false -or
        $before.runtime.ready -ne $false) { return 'OWNER_OR_ALIAS_UNPROVEN' }

    $lockPath = Join-Path $Context.Root '.connect.lock'
    Assert-WithinRoot $Context.Root $lockPath
    $lock = $null
    $gate = $null
    $retain = $false
    try {
        try {
            $lock = [IO.FileStream]::new($lockPath,[IO.FileMode]::CreateNew,
                [IO.FileAccess]::Write,[IO.FileShare]::None)
        } catch { return 'CUSTODY_BUSY' }
        $gate = Enter-NativeStateGate $Context
        $snapshot = Get-NativeRecoverySnapshot $Context $gate
        # Preflight under the real native gate. Do not count an opaque row
        # as absent. Allow transient opacity to resolve before touching Connect.
        Assert-NativeOwnerAbsent $Context $gate $snapshot
        Assert-NativeRecoverySnapshot $Context $gate $snapshot
        if (-not (Test-Checkout)) { return 'SOURCE_CHANGED' }
        $retain = $true
        $result = Invoke-Connect $Context $lock $gate
        if ($result.state -ceq 'UNKNOWN') { return 'OUTCOME_UNKNOWN_NO_REPLAY' }
        if ($result.state -cne 'READY' -or $result.ok -ne $true -or
            $result.reason -cne 'NATIVE_EXISTING_ALIAS_RECOVERED') { return 'RECOVERY_UNVERIFIED' }
        if (-not (Test-LocalReady (Invoke-Status $Context))) { return 'RECOVERY_UNVERIFIED' }
        $retain = $false
        return 'LOCAL_RECOVERED'
    } finally {
        if ($null -ne $gate -and $gate.Active) { $gate.Dispose() }
        if ($null -ne $lock) {
            $lock.Dispose()
            if (-not $retain) { [IO.File]::Delete($lockPath) }
        }
    }
}

function Invoke-PinnedChatRecovery {
    if (-not (Test-Checkout)) { return 'SOURCE_CHANGED' }
    $base = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
    if (-not $base -or $base -ine $env:LOCALAPPDATA) { return 'PROFILE_UNVERIFIED' }
    $parent = Join-Path $base 'Stephanos'
    $directory = Join-Path $parent 'OpenClawChatTunnel'
    $helper = Join-Path $directory 'openclaw-chat-tunnel-host.ps1'
    foreach ($item in @($base,$parent,$directory,$helper)) {
        if ([IO.File]::GetAttributes($item) -band [IO.FileAttributes]::ReparsePoint) {
            return 'PATH_UNVERIFIED'
        }
    }
    $pin = 'ed57555c560c323421a427544d87941f6ad7e5eeeb063b0827ee195c9c3fbfc6'
    $stream = [IO.File]::Open($helper,'Open','Read','Read')
    try {
        if ($stream.Length -gt 262144 -or
            (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ine $pin) {
            return 'HOST_VERSION_UNVERIFIED'
        }
        # Dot sourcing Status imports the pinned owner without running its CLI.
        . $helper -Mode Status
        $context = Read-HostContext
        Assert-RuntimeSources $context
        return Invoke-ChatRecovery $context
    } finally { $stream.Dispose() }
}

if ($MyInvocation.InvocationName -eq '.') { return }
try {
    $outcome = Invoke-PinnedChatRecovery
} catch {
    $outcome = switch -CaseSensitive ($_.Exception.Message) {
        'RUNTIME_PROCESS_REOBSERVATION_EXHAUSTED' { 'PROCESS_VISIBILITY_UNPROVEN' }
        'RUNTIME_EXISTING_OWNER_OR_ORPHAN_PRESENT' { 'EXISTING_PROCESS_HELD' }
        'RUNTIME_EXISTING_OWNER_PRESENT_NO_REPLACE' { 'EXISTING_PROCESS_HELD' }
        'RUNTIME_NATIVE_CUSTODY_UNAVAILABLE' { 'CUSTODY_BUSY' }
        default { 'HOST_CHECK_FAILED' }
    }
}
$codes = @('LOCAL_ALREADY_READY','LOCAL_RECOVERED','OWNER_OR_ALIAS_UNPROVEN',
    'PROCESS_VISIBILITY_UNPROVEN','EXISTING_PROCESS_HELD','CUSTODY_BUSY',
    'OUTCOME_UNKNOWN_NO_REPLAY','RECOVERY_UNVERIFIED','PROFILE_UNVERIFIED',
    'PATH_UNVERIFIED','HOST_VERSION_UNVERIFIED','HOST_CHECK_FAILED','SOURCE_CHANGED')
if ($outcome -isnot [string] -or $codes -cnotcontains $outcome) { $outcome = 'HOST_CHECK_FAILED' }
[Console]::Out.WriteLine('OPENCLAW_CHAT_TUNNEL_V1=' + $outcome)
if ($outcome -cin @('LOCAL_ALREADY_READY','LOCAL_RECOVERED')) { exit 0 }
exit (20 + [Array]::IndexOf($codes,$outcome))
)][string]$ExpectedMain)
function Test-Checkout {
    $git = 'C:\Program Files\Git\cmd\git.exe'
    $root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
    $branch = & $git -C $root symbolic-ref --short HEAD 2>$null
    if ($LASTEXITCODE -ne 0 -or $branch -cne 'main') { return $false }
    $revision = & $git -C $root rev-parse --verify HEAD 2>$null
    if ($LASTEXITCODE -ne 0 -or $revision -cne $ExpectedMain) { return $false }
    & $git -C $root diff --quiet --no-ext-diff HEAD -- scripts/windows/repair-openclaw-chat-tunnel.ps1
    return ($LASTEXITCODE -eq 0)
}
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Test-LocalReady($Receipt) {
    return ($Receipt.ok -eq $true -and $Receipt.state -ceq 'LOCAL_READY' -and
        $Receipt.runtime.processRunning -eq $true -and
        $Receipt.runtime.healthy -eq $true -and $Receipt.runtime.ready -eq $true)
}

function Invoke-ChatRecovery($Context) {
    $before = Invoke-Status $Context
    if (Test-LocalReady $before) { return 'LOCAL_ALREADY_READY' }
    if ($before.state -cne 'LOCAL_NOT_READY' -or $before.runtime.processRunning -isnot [bool] -or
        $before.runtime.processRunning -or $before.runtime.healthy -ne $false -or
        $before.runtime.ready -ne $false) { return 'OWNER_OR_ALIAS_UNPROVEN' }

    $lockPath = Join-Path $Context.Root '.connect.lock'
    Assert-WithinRoot $Context.Root $lockPath
    $lock = $null
    $gate = $null
    $retain = $false
    try {
        try {
            $lock = [IO.FileStream]::new($lockPath,[IO.FileMode]::CreateNew,
                [IO.FileAccess]::Write,[IO.FileShare]::None)
        } catch { return 'CUSTODY_BUSY' }
        $gate = Enter-NativeStateGate $Context
        $snapshot = Get-NativeRecoverySnapshot $Context $gate
        # Preflight under the real native gate. Do not count an opaque row
        # as absent. Allow transient opacity to resolve before touching Connect.
        Assert-NativeOwnerAbsent $Context $gate $snapshot
        Assert-NativeRecoverySnapshot $Context $gate $snapshot
        $retain = $true
        $result = Invoke-Connect $Context $lock $gate
        if ($result.state -ceq 'UNKNOWN') { return 'OUTCOME_UNKNOWN_NO_REPLAY' }
        if ($result.state -cne 'READY' -or $result.ok -ne $true -or
            $result.reason -cne 'NATIVE_EXISTING_ALIAS_RECOVERED') { return 'RECOVERY_UNVERIFIED' }
        if (-not (Test-LocalReady (Invoke-Status $Context))) { return 'RECOVERY_UNVERIFIED' }
        $retain = $false
        return 'LOCAL_RECOVERED'
    } finally {
        if ($null -ne $gate -and $gate.Active) { $gate.Dispose() }
        if ($null -ne $lock) {
            $lock.Dispose()
            if (-not $retain) { [IO.File]::Delete($lockPath) }
        }
    }
}

function Invoke-PinnedChatRecovery {
    $base = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
    if (-not $base -or $base -ine $env:LOCALAPPDATA) { return 'PROFILE_UNVERIFIED' }
    $parent = Join-Path $base 'Stephanos'
    $directory = Join-Path $parent 'OpenClawChatTunnel'
    $helper = Join-Path $directory 'openclaw-chat-tunnel-host.ps1'
    foreach ($item in @($base,$parent,$directory,$helper)) {
        if ([IO.File]::GetAttributes($item) -band [IO.FileAttributes]::ReparsePoint) {
            return 'PATH_UNVERIFIED'
        }
    }
    $pin = 'ed57555c560c323421a427544d87941f6ad7e5eeeb063b0827ee195c9c3fbfc6'
    $stream = [IO.File]::Open($helper,'Open','Read','Read')
    try {
        if ($stream.Length -gt 262144 -or
            (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ine $pin) {
            return 'HOST_VERSION_UNVERIFIED'
        }
        # Dot sourcing Status imports the pinned owner without running its CLI.
        . $helper -Mode Status
        $context = Read-HostContext
        Assert-RuntimeSources $context
        return Invoke-ChatRecovery $context
    } finally { $stream.Dispose() }
}

if ($MyInvocation.InvocationName -eq '.') { return }
try {
    $outcome = Invoke-PinnedChatRecovery
} catch {
    $outcome = switch -CaseSensitive ($_.Exception.Message) {
        'RUNTIME_PROCESS_REOBSERVATION_EXHAUSTED' { 'PROCESS_VISIBILITY_UNPROVEN' }
        'RUNTIME_EXISTING_OWNER_OR_ORPHAN_PRESENT' { 'EXISTING_PROCESS_HELD' }
        'RUNTIME_EXISTING_OWNER_PRESENT_NO_REPLACE' { 'EXISTING_PROCESS_HELD' }
        'RUNTIME_NATIVE_CUSTODY_UNAVAILABLE' { 'CUSTODY_BUSY' }
        default { 'HOST_CHECK_FAILED' }
    }
}
$codes = @('LOCAL_ALREADY_READY','LOCAL_RECOVERED','OWNER_OR_ALIAS_UNPROVEN',
    'PROCESS_VISIBILITY_UNPROVEN','EXISTING_PROCESS_HELD','CUSTODY_BUSY',
    'OUTCOME_UNKNOWN_NO_REPLAY','RECOVERY_UNVERIFIED','PROFILE_UNVERIFIED',
    'PATH_UNVERIFIED','HOST_VERSION_UNVERIFIED','HOST_CHECK_FAILED')
if ($outcome -isnot [string] -or $codes -cnotcontains $outcome) { $outcome = 'HOST_CHECK_FAILED' }
[Console]::Out.WriteLine('OPENCLAW_CHAT_TUNNEL_V1=' + $outcome)
if ($outcome -cin @('LOCAL_ALREADY_READY','LOCAL_RECOVERED')) { exit 0 }
exit (20 + [Array]::IndexOf($codes,$outcome))
