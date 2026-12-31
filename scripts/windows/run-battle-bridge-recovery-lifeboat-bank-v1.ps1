[CmdletBinding()]
param(
    [switch]$SelfTestOnly
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$powershellExe = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
if (-not (Test-Path -LiteralPath $powershellExe -PathType Leaf)) { throw 'Canonical Windows PowerShell host is missing.' }
$bankRoot = [System.IO.Path]::GetFullPath($PSScriptRoot)
$bankId = Split-Path -Leaf $bankRoot
if ($bankId -notin @('A', 'B')) { throw 'Lifeboat bank runner must execute from fixed bank A or B.' }
$lifeboatRoot = [System.IO.Path]::GetFullPath((Join-Path $bankRoot '..\..'))
$actionPath = Join-Path $bankRoot 'actions\battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1'
$claimConsumerPath = Join-Path $bankRoot 'github\invoke-battle-bridge-recovery-lifeboat-github-claim-v1.ps1'
$versionPath = Join-Path $bankRoot 'version.txt'
$manifestPath = Join-Path $bankRoot 'manifest.sha256'
$statusRoot = Join-Path $lifeboatRoot 'status'
$heartbeatPath = Join-Path $statusRoot "bank-$bankId-heartbeat.json"

foreach ($required in @($actionPath, $claimConsumerPath, $versionPath, $manifestPath)) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Required lifeboat bank component is missing: $required" }
}
[System.IO.Directory]::CreateDirectory($statusRoot) | Out-Null

function Get-Sha256([string]$Path) {
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Get-TextSha256([string]$Text) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Text)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-', '').ToLowerInvariant() } finally { $sha.Dispose() }
}

$version = (Get-Content -LiteralPath $versionPath -Raw).Trim()
if ($version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+$') { throw 'Lifeboat bank version is invalid.' }
$expectedManifest = (Get-Content -LiteralPath $manifestPath -Raw).Trim().ToLowerInvariant()
if ($expectedManifest -notmatch '^[a-f0-9]{64}$') { throw 'Lifeboat bank manifest is invalid.' }
$runnerHash = Get-Sha256 $PSCommandPath
$actionHash = Get-Sha256 $actionPath
$claimConsumerHash = Get-Sha256 $claimConsumerPath
$manifestMaterial = "runner=$runnerHash`naction=$actionHash`nclaim=$claimConsumerHash`nversion=$version`n"
$observedManifest = Get-TextSha256 $manifestMaterial
if ($observedManifest -ne $expectedManifest) { throw 'Lifeboat bank payload hash does not match its immutable manifest.' }

# Project only the incumbent fixed action result; absent/malformed evidence
# remains UNOBSERVED, not a false no-wake claim. The caller binds this result
# to the already verified bank manifest.
function Get-BackendWakeObservation($Response, [int]$ExitCode) {
    $unknown = [pscustomobject]@{ outcome = 'UNOBSERVED'; startRequested = $null; backendWakeCoalesced = $null; listenerOwnershipVerified = $null }
    try {
        if ($Response.schemaVersion -cne 'stephanos.openclaw-battle-bridge-recovery-executor.v1' -or
            $Response.provider -cne 'openclaw-standalone' -or $Response.action -cne 'RECOVER_REMOTE_ACCESS_STACK' -or
            $Response.ok -isnot [bool] -or
            -not (($ExitCode -eq 0 -and $Response.ok -and $Response.finalVerdict -ceq 'BATTLE_BRIDGE_REMOTE_ACCESS_RECOVERY_DISPATCHED') -or
                ($ExitCode -eq 1 -and -not $Response.ok -and $Response.finalVerdict -ceq 'OPENCLAW_BATTLE_BRIDGE_RECOVERY_BLOCKED'))) { return $unknown }
        $recovery = $Response.remoteAccessStack.recovery
        if ($Response.startRequested -isnot [bool] -or $recovery.ok -isnot [bool] -or
            $recovery.startRequested -isnot [bool] -or $recovery.ok -ne $Response.ok -or
            $recovery.startRequested -ne $Response.startRequested) { return $unknown }
        $row = $recovery.components.backend
        if ($row.ok -isnot [bool] -or $row.startRequested -isnot [bool] -or
            ($row.startRequested -and -not $recovery.startRequested)) { return $unknown }
        $coalesced = $row.PSObject.Properties['backendWakeCoalesced']
        $listener = $row.PSObject.Properties['listenerOwnershipVerified']
        if ($null -ne $coalesced -or $null -ne $listener) {
            if ($null -eq $coalesced -or $null -eq $listener -or
                $coalesced.Value -isnot [bool] -or -not $coalesced.Value -or
                $listener.Value -isnot [bool] -or -not $listener.Value -or
                -not $row.ok -or $row.startRequested) { return $unknown }
            return [pscustomobject]@{ outcome = 'COALESCED'; startRequested = $false; backendWakeCoalesced = $true; listenerOwnershipVerified = $true }
        }
        if ($row.startRequested -and -not $row.ok) { return $unknown }
        $outcome = if ($row.startRequested) { 'START_REQUESTED' } elseif ($row.ok) { 'NO_START_REQUESTED' } else { 'WAKE_BLOCKED' }
        return [pscustomobject]@{ outcome = $outcome; startRequested = $row.startRequested; backendWakeCoalesced = $false; listenerOwnershipVerified = $false }
    } catch { return $unknown }
}

$startedAt = [DateTime]::UtcNow
$probeOutput = @(& $powershellExe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $actionPath -Action PROBE_BATTLE_BRIDGE 2>&1)
$probeExitCode = $LASTEXITCODE
$probeText = $probeOutput -join [Environment]::NewLine
$probe = $null
try { $probe = $probeText | ConvertFrom-Json } catch { }

$ok = $probeExitCode -eq 0 -and $null -ne $probe -and [bool]$probe.ok
$autoHealVerdict = if ($SelfTestOnly) { 'SELF_TEST_ONLY' } else { 'NOT_ATTEMPTED' }
$autoHealBlocker = ''
$autoHealStartRequested = $false
$backendWakeObservation = Get-BackendWakeObservation $null -1
if (-not $SelfTestOnly -and $ok) {
    try {
        $autoHealOutput = @(& $powershellExe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $actionPath -Action RECOVER_REMOTE_ACCESS_STACK -AutomaticWakeCoalescing 2>&1)
        $autoHealExitCode = $LASTEXITCODE
        $autoHealText = $autoHealOutput -join [Environment]::NewLine
        $autoHeal = $null
        try { $autoHeal = $autoHealText | ConvertFrom-Json } catch { }
        if ($autoHealExitCode -eq 0 -and $null -ne $autoHeal -and [string]$autoHeal.action -ceq 'RECOVER_REMOTE_ACCESS_STACK') {
            $autoHealVerdict = [string]$autoHeal.finalVerdict
            $autoHealBlocker = [string]$autoHeal.blocker
            $autoHealStartRequested = [bool]$autoHeal.startRequested
        } else {
            $autoHealVerdict = 'REMOTE_ACCESS_AUTO_HEAL_BLOCKED'
            $autoHealBlocker = if ($null -ne $autoHeal -and $autoHeal.blocker) { [string]$autoHeal.blocker } else { 'REMOTE_ACCESS_AUTO_HEAL_RESPONSE_INVALID' }
        }
        try {
            # Reject changed bank payload before publishing newly projected evidence.
            if ((Get-Sha256 $PSCommandPath) -ceq $runnerHash -and (Get-Sha256 $actionPath) -ceq $actionHash -and
                (Get-Sha256 $claimConsumerPath) -ceq $claimConsumerHash -and
                (Get-Content -LiteralPath $versionPath -Raw).Trim() -ceq $version -and
                (Get-Content -LiteralPath $manifestPath -Raw).Trim().ToLowerInvariant() -ceq $expectedManifest) {
                $backendWakeObservation = Get-BackendWakeObservation $autoHeal $autoHealExitCode
                # A coherent blocked response may still report a real partial wake.
                # Preserve its typed aggregate only after the same manifest and
                # backend projection checks; overall blocked verdict is unchanged.
                if ($autoHealExitCode -eq 1 -and $backendWakeObservation.outcome -cne 'UNOBSERVED') {
                    $autoHealStartRequested = $autoHeal.startRequested
                }
            }
        } catch { $backendWakeObservation = Get-BackendWakeObservation $null -1 }
    } catch {
        $backendWakeObservation = Get-BackendWakeObservation $null -1
        $autoHealVerdict = 'REMOTE_ACCESS_AUTO_HEAL_FAILED'
        $autoHealBlocker = 'REMOTE_ACCESS_AUTO_HEAL_EXCEPTION'
    }
}

$claimVerdict = if ($SelfTestOnly) { 'SELF_TEST_ONLY' } else { 'NOT_ATTEMPTED' }
$claimBlocker = ''
if (-not $SelfTestOnly -and $ok) {
    try {
        $claimOutput = @(& $powershellExe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $claimConsumerPath 2>&1)
        $claimExitCode = $LASTEXITCODE
        $claimText = $claimOutput -join [Environment]::NewLine
        $claimStatus = $null
        try { $claimStatus = $claimText | ConvertFrom-Json } catch { }
        if ($claimExitCode -eq 0 -and $null -ne $claimStatus) {
            $claimVerdict = [string]$claimStatus.verdict
            $claimBlocker = [string]$claimStatus.blocker
        } else {
            $claimVerdict = 'GITHUB_CLAIM_CONSUMER_FAILED'
            $claimBlocker = 'GITHUB_CLAIM_CONSUMER_RESPONSE_INVALID'
        }
    } catch {
        $claimVerdict = 'GITHUB_CLAIM_CONSUMER_FAILED'
        $claimBlocker = 'GITHUB_CLAIM_CONSUMER_EXCEPTION'
    }
}

$heartbeat = [ordered]@{
    schemaVersion = 'stephanos.battle-bridge-recovery-lifeboat-heartbeat.v1'
    bankId = $bankId
    version = $version
    manifestSha256 = $observedManifest
    payloadVerified = $true
    lifeboatRoot = $lifeboatRoot
    repoCheckoutRequired = $false
    openClawGatewayRequired = $false
    startedAtUtc = $startedAt.ToString('o')
    completedAtUtc = [DateTime]::UtcNow.ToString('o')
    probeVerdict = if ($null -ne $probe) { [string]$probe.finalVerdict } else { 'PROBE_RESPONSE_INVALID' }
    remoteAccessAutoHealVerdict = $autoHealVerdict
    remoteAccessAutoHealBlocker = $autoHealBlocker
    remoteAccessAutoHealStartRequested = [bool]$autoHealStartRequested
    backendWakeOutcome = $backendWakeObservation.outcome
    backendStartRequested = $backendWakeObservation.startRequested
    backendWakeCoalesced = $backendWakeObservation.backendWakeCoalesced
    backendListenerOwnershipVerified = $backendWakeObservation.listenerOwnershipVerified
    githubClaimVerdict = $claimVerdict
    githubClaimBlocker = $claimBlocker
    selfTestOnly = [bool]$SelfTestOnly
    healthy = [bool]$ok
    arbitraryShellAllowed = $false
    gitMutationAllowed = $false
    sourceMutationAllowed = $false
    pcRestartAllowed = $false
    remoteChatTransportReauthenticationClaimed = $false
    physicalPowerRecoveryClaimed = $false
}

$temp = "$heartbeatPath.tmp-$PID-$([Guid]::NewGuid().ToString('N'))"
$heartbeat | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $temp -Encoding UTF8
Move-Item -LiteralPath $temp -Destination $heartbeatPath -Force
$heartbeat | ConvertTo-Json -Depth 6
if (-not $ok) { exit 1 }
