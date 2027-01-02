[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not $env:USERPROFILE) { throw 'USERPROFILE is required.' }
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $scriptDir '..\..'))
$coreScript = Join-Path $repoRoot 'scripts\stephanos-core-daemon.mjs'
$statusPath = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\status\stephanos-core-daemon-current.json'
$corePattern = [regex]::Escape($coreScript)
$localStateRoot = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $env:USERPROFILE 'AppData\Local' }
$coreLockPath = Join-Path $localStateRoot 'Stephanos\stephanos-core-daemon.lock.json'
$gitExe = 'C:\Program Files\Git\cmd\git.exe'
$coreHeartbeatFreshSeconds = 60
$coreBusyGraceSeconds = 300
. (Join-Path $scriptDir 'stephanos-core-process-observation.ps1')
# Diagnostic-only projection of the existing observation. Partial counts and
# closed refusal codes must never establish positive process or owner custody.
function Get-CoreProcessDiagnosticProjection($Observation) {
    $result = [ordered]@{
        diagnosticCode = 'UNOBSERVED'
        observedMatchingProcessCount = $null
        uninspectableNodeCount = $null
        nativeImageFallbackCount = $null
    }
    try {
        if ($null -eq $Observation -or $Observation.complete -isnot [bool] -or
            $Observation.diagnosticCode -isnot [string]) { return [pscustomobject]$result }
        $knownRefusals = @(
            'CORE_PROCESS_QUERY_FAILED', 'CORE_PROCESS_ROW_UNPROVEN',
            'CORE_PROCESS_COMMAND_LINE_UNAVAILABLE', 'CORE_PROCESS_COMMAND_LINE_MISMATCH',
            'CORE_PROCESS_IMAGE_UNAVAILABLE', 'CORE_PROCESS_IMAGE_MISMATCH',
            'CORE_PROCESS_BIRTH_UNAVAILABLE', 'CORE_PROCESS_IDENTITY_UNPROVEN',
            'CORE_PROCESS_NATIVE_FALLBACK_REQUIRES_LIMITED_TOKEN',
            'CORE_PROCESS_NATIVE_OBSERVATION_BOUND_EXCEEDED',
            'CORE_PROCESS_NATIVE_QUERY_UNAVAILABLE', 'CORE_PROCESS_NATIVE_PROCESS_EXITED',
            'CORE_PROCESS_NATIVE_ACCESS_DENIED', 'CORE_PROCESS_NATIVE_OPEN_FAILED',
            'CORE_PROCESS_NATIVE_BIRTH_UNPROVEN', 'CORE_PROCESS_NATIVE_BIRTH_MISMATCH',
            'CORE_PROCESS_NATIVE_IMAGE_UNPROVEN', 'CORE_PROCESS_NATIVE_IMAGE_MISMATCH'
        )
        if ($Observation.complete -and $Observation.diagnosticCode -ceq '') {
            $result.diagnosticCode = 'NONE'
        } elseif (-not $Observation.complete -and $knownRefusals -ccontains $Observation.diagnosticCode) {
            $result.diagnosticCode = $Observation.diagnosticCode
        } else {
            return [pscustomobject]$result
        }
        $matches = $Observation.observedMatchingProcessCount
        $opaque = $Observation.uninspectableNodeCount
        $fallback = $Observation.nativeImageFallbackCount
        # These counters are typed partial observations, not a process census.
        # Malformed or contradictory counters remain null as a group.
        if ($matches -is [int] -and $opaque -is [int] -and $fallback -is [int] -and
            $matches -ge 0 -and $opaque -ge 0 -and $fallback -ge 0 -and
            $matches -le 1000000 -and $opaque -le 1000000 -and $fallback -le 64 -and
            $fallback -le $matches -and (-not $Observation.complete -or
                ($opaque -eq 0 -and $Observation.processCount -is [int] -and $Observation.processCount -eq $matches)) -and
            ($Observation.complete -or $null -eq $Observation.processCount)) {
            $result.observedMatchingProcessCount = $matches
            $result.uninspectableNodeCount = $opaque
            $result.nativeImageFallbackCount = $fallback
        }
    } catch { }
    return [pscustomobject]$result
}

$processObservation = Get-StephanosCoreProcessObservation -CoreScript $coreScript
$processDiagnostic = Get-CoreProcessDiagnosticProjection $processObservation
$processes = @($processObservation.processes)

$status = $null
if (Test-Path -LiteralPath $statusPath -PathType Leaf) {
    try { $status = Get-Content -LiteralPath $statusPath -Raw | ConvertFrom-Json } catch {}
}
# A matching process is not proof that it owns the canonical Core lock or
# produced the latest heartbeat. Do not expose process IDs in public status.
$writerPid = 0
if ($null -ne $status -and $status.PSObject.Properties['processId']) {
    [void][int]::TryParse([string]$status.processId, [ref]$writerPid)
}
$lockOwnerPid = 0
$lockRecord = $null
if (Test-Path -LiteralPath $coreLockPath -PathType Leaf) {
    try {
        $lockRecord = Get-Content -LiteralPath $coreLockPath -Raw | ConvertFrom-Json
        [void][int]::TryParse([string]$lockRecord.pid, [ref]$lockOwnerPid)
    } catch {}
}
$writerProcessObserved = [bool](
    $writerPid -gt 0 -and
    @($processes | Where-Object { [int]$_.ProcessId -eq $writerPid }).Count -eq 1
)
# The lock has four identity fields. PID equality by itself is not
# ownership proof: Windows can reuse a PID after the original process exits.
$lockOwnerMatchesWriter = $false
if ($null -ne $lockRecord -and $writerPid -gt 0 -and $lockOwnerPid -eq $writerPid -and
    [string]$lockRecord.schemaVersion -ceq 'stephanos.core-daemon-lock.v1' -and
    [string]$lockRecord.sourceHead -cmatch '^[0-9a-f]{40}$' -and
    [string]::Equals([string]$lockRecord.sourceHead, [string]$status.sourceHead, [System.StringComparison]::OrdinalIgnoreCase)) {
    try {
        $matchingWriter = @($processes | Where-Object { [int]$_.ProcessId -eq $writerPid })
        if ($matchingWriter.Count -eq 1 -and $null -ne $matchingWriter[0].CreationDate) {
            $lockStart = [DateTimeOffset]::Parse([string]$lockRecord.startedAtUtc)
            $writerCreated = [DateTimeOffset]::new([datetime]$matchingWriter[0].CreationDate)
            $heartbeatAt = [DateTimeOffset]::Parse([string]$status.heartbeatAtUtc)
            $startupLagSeconds = ($lockStart.ToUniversalTime() - $writerCreated.ToUniversalTime()).TotalSeconds
            $lockOwnerMatchesWriter = [bool](
                $lockStart.Offset -eq [TimeSpan]::Zero -and
                $startupLagSeconds -ge -3 -and $startupLagSeconds -le 90 -and
                $lockStart -le $heartbeatAt
            )
        }
    } catch {
        $lockOwnerMatchesWriter = $false
    }
}
$singleWriterProven = [bool](
    $processObservation.complete -and
    $processes.Count -eq 1 -and $writerProcessObserved -and $lockOwnerMatchesWriter
)
# A current source SHA alone cannot prove that a running Node process
# loaded the newly merged rescue module. Require its heartbeat fields.
$rescueGenerationPresent = $false
$rescueAttemptCount = $null
if ($null -ne $status -and
    $null -ne $status.PSObject.Properties['outerBridgeRunCount'] -and
    $null -ne $status.PSObject.Properties['outerBridgeLastStage']) {
    $parsedCount = 0
    $stage = [string]$status.outerBridgeLastStage
    # Count zero and NOT_OBSERVED are valid before first tick; malformed
    # fields are never proof that this process loaded the rescue module.
    if ([int]::TryParse([string]$status.outerBridgeRunCount, [ref]$parsedCount) -and
        $parsedCount -ge 0 -and
        $stage -cmatch '^[A-Z][A-Z0-9_]{0,79}$') {
        $rescueAttemptCount = $parsedCount
        $rescueGenerationPresent = $true
    }
}
# The current writer emits JSON booleans. PowerShell string/numeric coercion
# must not turn a malformed self-report into current daemon or busy proof.
function Test-CoreExplicitReportedTrue {
    param([AllowNull()][object]$Record, [Parameter(Mandatory = $true)][string]$Name)
    if ($null -eq $Record) { return $false }
    $property = $Record.PSObject.Properties[$Name]
    if ($null -eq $property -or $property.MemberType -ne [System.Management.Automation.PSMemberTypes]::NoteProperty) { return $false }
    return [bool]($property.Value -is [bool] -and $property.Value -eq $true)
}
$reportedDaemonHealthy = Test-CoreExplicitReportedTrue -Record $status -Name 'daemonHealthy'

# Core status timestamps come from the same host's recorded heartbeat. A clock
# reversal or future timestamp is unproved age, not zero-age fresh evidence.
# Preserve existing nonnegative age rounding and the 60/300-second gates.
function Get-CoreObservationAgeSeconds {
    param([string]$ObservedTimestamp, [DateTimeOffset]$ReferenceUtc)
    try {
        $timestamp = [DateTimeOffset]::Parse($ObservedTimestamp)
        $seconds = ($ReferenceUtc - $timestamp).TotalSeconds
        if ($seconds -lt 0) { return $null }
        return [int]$seconds
    } catch { return $null }
}

$heartbeatAgeSeconds = $null
$heartbeatFresh = $false
$sourceHead = if ($null -ne $status) { [string]$status.sourceHead } else { '' }
$liveHead = ''
$sourceHeadMatchesLive = $false
if (Test-Path -LiteralPath $gitExe -PathType Leaf) {
    try {
        $liveHead = [string]((& $gitExe -C $repoRoot rev-parse HEAD 2>$null | Select-Object -First 1))
        $liveHead = $liveHead.Trim()
    } catch {}
}
$sourceHeadMatchesLive = [bool](
    $liveHead -match '^[0-9a-fA-F]{40}$' -and
    $sourceHead -match '^[0-9a-fA-F]{40}$' -and
    [string]::Equals($sourceHead, $liveHead, [System.StringComparison]::OrdinalIgnoreCase)
)
$flywheelCycleAgeSeconds = $null
$busyGraceActive = $false
if ($null -ne $status -and $status.PSObject.Properties['heartbeatAtUtc']) {
    try {
        $heartbeatAgeSeconds = Get-CoreObservationAgeSeconds -ObservedTimestamp ([string]$status.heartbeatAtUtc) -ReferenceUtc ([DateTimeOffset]::UtcNow)
        $heartbeatFresh = [bool]($null -ne $heartbeatAgeSeconds -and $heartbeatAgeSeconds -le $coreHeartbeatFreshSeconds)
    } catch {}
}
if ($null -ne $status) {
    $flywheelCycleStartedProperty = $status.PSObject.Properties['flywheelLastCycleStartedAtUtc']
    $flywheelCycleRunning = Test-CoreExplicitReportedTrue -Record $status -Name 'flywheelCycleRunning'
    if ($flywheelCycleRunning -and $null -ne $flywheelCycleStartedProperty -and $flywheelCycleStartedProperty.Value) {
        try {
            $flywheelCycleAgeSeconds = Get-CoreObservationAgeSeconds -ObservedTimestamp ([string]$flywheelCycleStartedProperty.Value) -ReferenceUtc ([DateTimeOffset]::UtcNow)
        } catch {}
    }
    $busyGraceActive = [bool](
        $reportedDaemonHealthy -and
        [string]$status.readiness -ne 'RELOAD_REQUIRED' -and
        $sourceHeadMatchesLive -and
        $flywheelCycleRunning -and
        $null -ne $heartbeatAgeSeconds -and
        $null -ne $flywheelCycleAgeSeconds -and
        $heartbeatAgeSeconds -le $coreBusyGraceSeconds -and
        $flywheelCycleAgeSeconds -le $coreBusyGraceSeconds
    )
}
$healthy = [bool](
    $singleWriterProven -and
    $rescueGenerationPresent -and
    $null -ne $status -and
    $reportedDaemonHealthy -and
    [string]$status.readiness -ne 'RELOAD_REQUIRED' -and
    $sourceHeadMatchesLive -and
    ($heartbeatFresh -or $busyGraceActive)
)

[pscustomobject]@{
    schemaVersion = 'stephanos.core-daemon-status.v1'
    ok = $healthy
    processCount = $processObservation.processCount
    processInventoryComplete = [bool]$processObservation.complete
    processObservationBlocker = [string]$processObservation.blocker
    processObservationDiagnosticCode = $processDiagnostic.diagnosticCode
    observedMatchingProcessCount = $processDiagnostic.observedMatchingProcessCount
    uninspectableNodeCount = $processDiagnostic.uninspectableNodeCount
    nativeImageFallbackCount = $processDiagnostic.nativeImageFallbackCount
    daemonHealthy = $healthy
    reportedDaemonHealthy = $reportedDaemonHealthy
    singleWriterProven = $singleWriterProven
    writerProcessObserved = $writerProcessObserved
    lockOwnerMatchesWriter = $lockOwnerMatchesWriter
    rescueGenerationPresent = $rescueGenerationPresent
    rescueAttemptCount = $rescueAttemptCount
    readiness = if ($null -ne $status) { [string]$status.readiness } else { 'UNKNOWN' }
    wakeState = if ($null -ne $status -and $status.PSObject.Properties['wakeState']) { [string]$status.wakeState } else { 'UNKNOWN' }
    awake = if ($null -ne $status -and $status.PSObject.Properties['awake']) { [bool]$status.awake } else { $false }
    repairRequired = if ($null -ne $status -and $status.PSObject.Properties['repairRequired']) { [bool]$status.repairRequired } else { $true }
    repairReason = if ($null -ne $status -and $status.PSObject.Properties['repairReason']) { [string]$status.repairReason } else { 'CONTROL_PLANE_STATUS_UNAVAILABLE' }
    controlPlaneFinalVerdict = if ($null -ne $status -and $status.PSObject.Properties['controlPlaneFinalVerdict']) { [string]$status.controlPlaneFinalVerdict } else { 'STEPHANOS_CONTROL_PLANE_UNKNOWN' }
    sourceHead = $sourceHead
    sourceHeadMatchesLive = [bool]$sourceHeadMatchesLive
    heartbeatAgeSeconds = $heartbeatAgeSeconds
    heartbeatFresh = [bool]$heartbeatFresh
    busyGraceActive = [bool]$busyGraceActive
    flywheelCycleAgeSeconds = $flywheelCycleAgeSeconds
    heartbeatFreshSeconds = [int]$coreHeartbeatFreshSeconds
    busyGraceSeconds = [int]$coreBusyGraceSeconds
    sovereignCommanderHealthy = if ($null -ne $status) { [bool]$status.sovereignCommanderHealthy } else { $false }
    backendHealthy = if ($null -ne $status) { [bool]$status.backendHealthy } else { $false }
    missionWorkerHealthy = if ($null -ne $status) { [bool]$status.missionWorkerHealthy } else { $false }
    gamingActive = if ($null -ne $status) { [bool]$status.gamingActive } else { $false }
    uiRequired = $false
    sourceMutationAllowed = $false
    schedulerAuthority = $false
    mergeAuthority = $false
    vendorMeterRequired = $false
    remoteCommanderRequired = $false
    finalVerdict = if ($healthy) {
        'STEPHANOS_CORE_DAEMON_STATUS_PASS'
    } elseif (-not $processObservation.complete) {
        'STEPHANOS_CORE_DAEMON_PROCESS_INVENTORY_UNPROVEN'
    } elseif (-not $singleWriterProven) {
        'STEPHANOS_CORE_DAEMON_OWNER_CUSTODY_UNPROVEN'
    } elseif (-not $rescueGenerationPresent) {
        'STEPHANOS_CORE_DAEMON_RESCUE_GENERATION_UNPROVEN'
    } else {
        'STEPHANOS_CORE_DAEMON_STATUS_NOT_READY'
    }
} | ConvertTo-Json -Depth 4
