[CmdletBinding()]
param(
    [string]$RequireCapabilityVersion = '2026-10-18-island-action-contract-v6',
    [switch]$SkipCoreDaemonLifecycle,
    [switch]$SkipDesktopCommanderCrossHeal
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version Latest

if (-not $env:USERPROFILE) { throw 'USERPROFILE is required.' }
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $scriptDir '..\..'))
$expectedRepoRoot = [System.IO.Path]::GetFullPath((Join-Path $env:USERPROFILE 'Documents\GitHub\stephan-os'))
if (-not [string]::Equals($repoRoot, $expectedRepoRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Sovereign Commander runner must use canonical checkout: $expectedRepoRoot"
}

# S4U/LeastPrivilege metadata did not exclude an enabled administrator token on
# the installed machine. Observe this process before any lifecycle mutation.
# Read-only adapter. Task configuration is never actual token proof, and this
# preflight grants no runtime/helper, custody, source, lease or restart authority.
function Resolve-SovereignCommanderOperatorContextV1 {
    param([object]$UserSid, [object]$AdministratorRole)
    if ($UserSid -isnot [string] -or $UserSid -cnotmatch '^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$' -or
        $AdministratorRole -isnot [bool]) {
        return [pscustomobject]@{ normalOperatorObserved = $false; blocker = 'SOVEREIGN_COMMANDER_OPERATOR_CONTEXT_UNPROVEN' }
    }
    if ($AdministratorRole) {
        return [pscustomobject]@{ normalOperatorObserved = $false; blocker = 'SOVEREIGN_COMMANDER_NORMAL_OPERATOR_REQUIRED' }
    }
    [pscustomobject]@{ normalOperatorObserved = $true; blocker = '' }
}

function Get-SovereignCommanderOperatorContextV1 {
    $identity = $null
    try {
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
        $principal = New-Object Security.Principal.WindowsPrincipal($identity)
        Resolve-SovereignCommanderOperatorContextV1 -UserSid $identity.User.Value -AdministratorRole ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))
    } catch {
        [pscustomobject]@{ normalOperatorObserved = $false; blocker = 'SOVEREIGN_COMMANDER_OPERATOR_CONTEXT_UNPROVEN' }
    } finally {
        if ($null -ne $identity) { $identity.Dispose() }
    }
}
$operatorContext = Get-SovereignCommanderOperatorContextV1
if ($null -eq $operatorContext -or $operatorContext.normalOperatorObserved -isnot [bool] -or $operatorContext.normalOperatorObserved -ne $true) {
    [pscustomobject]@{
        schemaVersion = 'stephanos.sovereign-commander-watchdog.v1'
        healthy = $false
        blocker = $operatorContext.blocker
        normalOperatorObserved = $false
        runtimeActivationGranted = $false
        sourceMutationAllowed = $false
        arbitraryShellAllowed = $false
        pcRestartAllowed = $false
        finalVerdict = 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED'
    } | ConvertTo-Json -Compress
    exit 2
}

$serverScript = Join-Path $repoRoot 'scripts\sovereign-commander-http.mjs'
$fleetSupervisorScript = Join-Path $repoRoot 'scripts\sovereign-commander-fleet-goal-supervisor.mjs'
$fleetSupervisorMarker = 'SOVEREIGN_COMMANDER_FLEET_GOAL_SUPERVISOR_RESULT='
$tokenPath = Join-Path $env:USERPROFILE 'Documents\OpenClaw-Standalone\mission-runner\keys\sovereign-commander-token.txt'
$canonicalNode = 'C:\Program Files\nodejs\node.exe'
$gitExe = 'C:\Program Files\Git\cmd\git.exe'
$powershellExecutable = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$vrGovernorScript = Join-Path $repoRoot 'scripts\windows\run-vr-resource-governor.ps1'
# Load the single private governor owner/recovery implementation before any
# acquisition. Definition-only import starts no process and resets no owner.
. $vrGovernorScript
$stateRoot = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\vr'
$statePath = Join-Path $stateRoot 'vr-resource-governor-current.json'
$script:governorNativeProbeOwnedHold = $false
$script:governorNativeAttemptDigest = ''
$coreDaemonScript = Join-Path $repoRoot 'scripts\stephanos-core-daemon.mjs'
$coreDaemonStatusPath = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\status\stephanos-core-daemon-current.json'
$coreDaemonLockPath = Join-Path $(if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $env:USERPROFILE 'AppData\Local' }) 'Stephanos\stephanos-core-daemon.lock.json'
$relayDaemonScript = Join-Path $repoRoot 'scripts\battle-bridge-sovereign-relay-daemon.mjs'
$relayDaemonStatusPath = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\status\sovereign-relay-current.json'
$desktopCommanderTaskName = 'Stephanos Commander Watchdog'
$port = 18791
$serverScriptPattern = [regex]::Escape($serverScript)
$vrGovernorScriptPattern = [regex]::Escape($vrGovernorScript)
$coreDaemonScriptPattern = [regex]::Escape($coreDaemonScript)
$relayDaemonScriptPattern = [regex]::Escape($relayDaemonScript)
$coreHeartbeatFreshSeconds = 60
$coreBusyGraceSeconds = 300
. (Join-Path $scriptDir 'stephanos-core-process-observation.ps1')
$script:coreProcessObservation = $null

function Get-StephanosCoreDaemonProcesses {
    $script:coreProcessObservation = Get-StephanosCoreProcessObservation -CoreScript $coreDaemonScript
    return @($script:coreProcessObservation.processes)
}

function Get-StephanosCoreDaemonHealth {
    if (-not (Test-Path -LiteralPath $coreDaemonStatusPath -PathType Leaf)) {
        return [pscustomobject]@{
            healthy = $false
            heartbeatFresh = $false
            busyGraceActive = $false
            heartbeatAgeSeconds = $null
            flywheelCycleAgeSeconds = $null
            readiness = 'UNKNOWN'
            sourceHead = ''
        }
    }
    try {
        $status = Get-Content -LiteralPath $coreDaemonStatusPath -Raw | ConvertFrom-Json
        $heartbeat = [DateTimeOffset]::Parse([string]$status.heartbeatAtUtc)
        $age = [math]::Max(0, [int]([DateTimeOffset]::UtcNow - $heartbeat).TotalSeconds)
        $readiness = [string]$status.readiness
        $heartbeatFresh = [bool]($age -le $coreHeartbeatFreshSeconds)
        $sourceHead = [string]$status.sourceHead
        $liveHead = ''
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
        $writerPid = 0
        if ($status.PSObject.Properties['processId']) {
            [void][int]::TryParse([string]$status.processId, [ref]$writerPid)
        }
        $lockOwnerPid = 0
        $lock = $null
        if (Test-Path -LiteralPath $coreDaemonLockPath -PathType Leaf) {
            try {
                $lock = Get-Content -LiteralPath $coreDaemonLockPath -Raw | ConvertFrom-Json
                [void][int]::TryParse([string]$lock.pid, [ref]$lockOwnerPid)
            } catch {}
        }
        $coreProcesses = @(Get-StephanosCoreDaemonProcesses)
        $writerCustodyProven = $false
        if ($script:coreProcessObservation.complete -and
            $coreProcesses.Count -eq 1 -and $writerPid -gt 0 -and
            $lockOwnerPid -eq $writerPid -and $null -ne $lock -and
            [string]$lock.schemaVersion -ceq 'stephanos.core-daemon-lock.v1' -and
            [string]$lock.sourceHead -cmatch '^[0-9a-f]{40}$' -and
            [string]::Equals([string]$lock.sourceHead, [string]$status.sourceHead, [System.StringComparison]::OrdinalIgnoreCase)) {
            try {
                $writerProcess = @($coreProcesses | Where-Object { [int]$_.ProcessId -eq $writerPid })
                if ($writerProcess.Count -eq 1 -and $null -ne $writerProcess[0].CreationDate) {
                    $lockStart = [DateTimeOffset]::Parse([string]$lock.startedAtUtc)
                    $writerCreated = [DateTimeOffset]::new([datetime]$writerProcess[0].CreationDate)
                    $heartbeatAt = [DateTimeOffset]::Parse([string]$status.heartbeatAtUtc)
                    $startupLagSeconds = ($lockStart.ToUniversalTime() - $writerCreated.ToUniversalTime()).TotalSeconds
                    $writerCustodyProven = [bool](
                        $lockStart.Offset -eq [TimeSpan]::Zero -and
                        $startupLagSeconds -ge -3 -and $startupLagSeconds -le 90 -and
                        $lockStart -le $heartbeatAt
                    )
                }
            } catch { $writerCustodyProven = $false }
        }
        $rescueCount = 0
        $rescueStage = if ($status.PSObject.Properties['outerBridgeLastStage']) {
            [string]$status.outerBridgeLastStage
        } else { '' }
        $rescueGenerationProven = [bool](
            $status.PSObject.Properties['outerBridgeRunCount'] -and
            [int]::TryParse([string]$status.outerBridgeRunCount, [ref]$rescueCount) -and
            $rescueCount -ge 0 -and $rescueStage -cmatch '^[A-Z][A-Z0-9_]{0,79}$'
        )
        $flywheelCycleRunningProperty = $status.PSObject.Properties['flywheelCycleRunning']
        $flywheelCycleStartedProperty = $status.PSObject.Properties['flywheelLastCycleStartedAtUtc']
        $flywheelCycleRunning = [bool]($null -ne $flywheelCycleRunningProperty -and $flywheelCycleRunningProperty.Value -eq $true)
        $flywheelCycleAgeSeconds = $null
        if ($flywheelCycleRunning -and $null -ne $flywheelCycleStartedProperty -and $flywheelCycleStartedProperty.Value) {
            try {
                $flywheelCycleStarted = [DateTimeOffset]::Parse([string]$flywheelCycleStartedProperty.Value)
                $flywheelCycleAgeSeconds = [math]::Max(0, [int]([DateTimeOffset]::UtcNow - $flywheelCycleStarted).TotalSeconds)
            } catch {}
        }
        $busyGraceActive = [bool](
            $status.daemonHealthy -eq $true -and
            $writerCustodyProven -and $rescueGenerationProven -and
            $readiness -ne 'RELOAD_REQUIRED' -and
            $sourceHeadMatchesLive -and
            $flywheelCycleRunning -and
            $null -ne $flywheelCycleAgeSeconds -and
            $flywheelCycleAgeSeconds -le $coreBusyGraceSeconds -and
            $age -le $coreBusyGraceSeconds
        )
        return [pscustomobject]@{
            healthy = [bool](
                $status.daemonHealthy -eq $true -and
                $writerCustodyProven -and $rescueGenerationProven -and
                $readiness -ne 'RELOAD_REQUIRED' -and
                $sourceHeadMatchesLive -and
                ($heartbeatFresh -or $busyGraceActive)
            )
            heartbeatFresh = $heartbeatFresh
            busyGraceActive = $busyGraceActive
            heartbeatAgeSeconds = $age
            flywheelCycleAgeSeconds = $flywheelCycleAgeSeconds
            readiness = $readiness
            sourceHead = $sourceHead
        }
    } catch {
        return [pscustomobject]@{
            healthy = $false
            heartbeatFresh = $false
            busyGraceActive = $false
            heartbeatAgeSeconds = $null
            flywheelCycleAgeSeconds = $null
            readiness = 'UNKNOWN'
            sourceHead = ''
        }
    }
}

function Get-SovereignRelayDaemonProcesses {
    return @(
        Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
            Where-Object {
                $_.Name -eq 'node.exe' -and
                [string]$_.CommandLine -match $relayDaemonScriptPattern
            }
    )
}

function Get-SovereignRelayDaemonHealth {
    if (-not (Test-Path -LiteralPath $relayDaemonStatusPath -PathType Leaf)) {
        return [pscustomobject]@{
            healthy = $false
            heartbeatAgeSeconds = $null
            sourceHead = ''
            sourceHeadMatchesLive = $false
            finalVerdict = 'UNKNOWN'
            blocker = 'SOVEREIGN_RELAY_STATUS_MISSING'
        }
    }
    try {
        $status = Get-Content -LiteralPath $relayDaemonStatusPath -Raw | ConvertFrom-Json
        $heartbeat = [DateTimeOffset]::Parse([string]$status.heartbeatAtUtc)
        $age = [math]::Max(0, [int]([DateTimeOffset]::UtcNow - $heartbeat).TotalSeconds)
        $sourceHead = ([string]$status.sourceHead).Trim().ToLowerInvariant()
        $liveHead = ''
        if (Test-Path -LiteralPath $gitExe -PathType Leaf) {
            try {
                $liveHead = [string]((& $gitExe -C $repoRoot rev-parse HEAD 2>$null | Select-Object -First 1))
                $liveHead = $liveHead.Trim().ToLowerInvariant()
            } catch {}
        }
        $sourceHeadValid = [bool]($sourceHead -match '^[0-9a-f]{40}$')
        $liveHeadValid = [bool]($liveHead -match '^[0-9a-f]{40}$')
        $sourceHeadMatchesLive = [bool](
            $sourceHeadValid -and
            $liveHeadValid -and
            [string]::Equals($sourceHead, $liveHead, [System.StringComparison]::OrdinalIgnoreCase)
        )
        $blocker = if (-not $sourceHeadValid) {
            'SOVEREIGN_RELAY_SOURCE_HEAD_MISSING'
        } elseif (-not $liveHeadValid) {
            'SOVEREIGN_RELAY_LIVE_HEAD_UNPROVEN'
        } elseif (-not $sourceHeadMatchesLive) {
            'SOVEREIGN_RELAY_SOURCE_HEAD_STALE'
        } else {
            [string]$status.blocker
        }
        return [pscustomobject]@{
            healthy = [bool](
                $status.daemonHealthy -eq $true -and
                $age -le 30 -and
                $sourceHeadMatchesLive
            )
            heartbeatAgeSeconds = $age
            sourceHead = $sourceHead
            sourceHeadMatchesLive = $sourceHeadMatchesLive
            finalVerdict = [string]$status.finalVerdict
            blocker = $blocker
        }
    } catch {
        return [pscustomobject]@{
            healthy = $false
            heartbeatAgeSeconds = $null
            sourceHead = ''
            sourceHeadMatchesLive = $false
            finalVerdict = 'UNKNOWN'
            blocker = 'SOVEREIGN_RELAY_STATUS_INVALID'
        }
    }
}

function Wait-SovereignRelayDaemonReady {
    param(
        [int]$Attempts = 40,
        [int]$DelayMilliseconds = 500
    )
    $lastProcesses = @()
    $lastHealth = $null
    for ($attempt = 0; $attempt -lt $Attempts; $attempt++) {
        $lastProcesses = @(Get-SovereignRelayDaemonProcesses)
        $lastHealth = Get-SovereignRelayDaemonHealth
        if ($lastProcesses.Count -eq 1 -and [bool]$lastHealth.healthy) {
            return [pscustomobject]@{
                ready = $true
                processes = $lastProcesses
                health = $lastHealth
            }
        }
        Start-Sleep -Milliseconds $DelayMilliseconds
    }
    return [pscustomobject]@{
        ready = $false
        processes = $lastProcesses
        health = $lastHealth
    }
}

function Get-SovereignCommanderProcesses {
    $processes = @(
        Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
            Where-Object {
                $_.Name -eq 'node.exe' -and
                [string]$_.CommandLine -match $serverScriptPattern
            }
    )

    # S4U / elevated scheduled-task processes can expose a null CommandLine to
    # the interactive watchdog even while the loopback HTTP daemon is healthy.
    # Treat the owner of Sovereign's fixed loopback listener as a process
    # candidate as well. Health/capability checks below still decide whether it
    # is trusted, healthy, or eligible for a stale-contract recycle.
    $knownProcessIds = @{}
    foreach ($process in $processes) {
        $knownProcessIds[[int]$process.ProcessId] = $true
    }
    try {
        $listenerProcessIds = @(
            Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort $port -State Listen -ErrorAction Stop |
                Where-Object { [int]$_.OwningProcess -gt 0 } |
                Select-Object -ExpandProperty OwningProcess -Unique
        )
        foreach ($listenerProcessIdValue in $listenerProcessIds) {
            $listenerProcessId = [int]$listenerProcessIdValue
            if ($knownProcessIds.ContainsKey($listenerProcessId)) { continue }
            $listenerProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $listenerProcessId" -ErrorAction SilentlyContinue
            if ($null -ne $listenerProcess) {
                $processes += $listenerProcess
                $knownProcessIds[$listenerProcessId] = $true
            }
        }
    } catch {}

    return @($processes)
}

function Get-DesktopCommanderRemoteProcesses {
    return @(
        Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
            Where-Object {
                $_.Name -eq 'node.exe' -and
                [string]$_.CommandLine -match 'desktop-commander' -and
                [string]$_.CommandLine -match 'dist[\\/]index\.js' -and
                [string]$_.CommandLine -match '(?:^|\s)remote(?:\s|$)'
            }
    )
}

# #1574 / #2961. Additional negative evidence only for a hidden Session 0
# PowerShell row denied by Windows. Never adopt a process from this channel.
function Test-GovernorSessionZeroAccessDeniedV1 {
    param($Row)
    if($Row.SessionId -isnot [uint32] -or $Row.SessionId -ne 0 -or
       -not [string]::IsNullOrWhiteSpace($Row.CommandLine) -or
       (-not [string]::IsNullOrEmpty($Row.ExecutablePath) -and
        -not [string]::Equals($Row.ExecutablePath,$powershellExecutable,[StringComparison]::OrdinalIgnoreCase))){return $false}
    $api=Get-GovernorNativeMetadataApiV1
    $h=$api::OpenProcess(0x101000,$false,[uint32]$Row.ProcessId)
    $code=[Runtime.InteropServices.Marshal]::GetLastWin32Error()
    if($h -eq [IntPtr]::Zero){return ($code -eq 5)}
    if($h -eq [IntPtr](-1)){throw 'GOVERNOR_CENSUS_IDENTITY_UNPROVEN'}
    if(-not $api::CloseHandle($h)){throw 'GOVERNOR_CENSUS_CLEANUP_UNPROVEN'}
    return $false
}

function Assert-GovernorWitnessSecurityV1 {
    param($Security,[string]$Reader)
    $sid=[Security.Principal.SecurityIdentifier]
    $admin='S-1-5-32-544'
    if($Reader -cnotmatch '^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$' -or
       $Security.GetOwner($sid).Value -cne $admin -or -not $Security.AreAccessRulesProtected){
        throw 'GOVERNOR_WITNESS_OWNER_UNPROVEN'
    }
    $descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($Security.GetSecurityDescriptorBinaryForm(),0)
    $acl=$descriptor.DiscretionaryAcl
    if($null -eq $acl -or $acl.Count -ne 2){throw 'GOVERNOR_WITNESS_ACL_UNPROVEN'}
    $expected=@{}
    $expected[$admin]=[int][IO.MemoryMappedFiles.MemoryMappedFileRights]::FullControl
    $expected[$Reader]=[int][IO.MemoryMappedFiles.MemoryMappedFileRights]::Read -bor [int][IO.MemoryMappedFiles.MemoryMappedFileRights]::ReadPermissions
    foreach($ace in $acl){
        if($ace -isnot [Security.AccessControl.CommonAce] -or $ace.IsCallback -or
           $ace.AceType -ne [Security.AccessControl.AceType]::AccessAllowed -or [int]$ace.AceFlags -ne 0 -or
           -not $expected.ContainsKey($ace.SecurityIdentifier.Value) -or
           $ace.AccessMask -ne $expected[$ace.SecurityIdentifier.Value]){throw 'GOVERNOR_WITNESS_ACL_UNPROVEN'}
        $expected.Remove($ace.SecurityIdentifier.Value)
    }
    if($expected.Count -ne 0){throw 'GOVERNOR_WITNESS_ACL_UNPROVEN'}
}

function Assert-GovernorSessionZeroExclusionsV1 {
    param($Rows,$Observation,[long]$Started)
    if($Rows.Count -lt 1 -or $Rows.Count -gt 128 -or $Started -le 0){throw 'GOVERNOR_WITNESS_COUNT_UNPROVEN'}
    $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
    try {$reader=$identity.User.Value} finally {$identity.Dispose()}
    $rights=[IO.MemoryMappedFiles.MemoryMappedFileRights]::Read -bor [IO.MemoryMappedFiles.MemoryMappedFileRights]::ReadPermissions
    $pending=@($Rows)
    while($pending.Count -gt 0){
        $retry=@()
        foreach($row in $pending){
            Assert-GovernorCensusDeadlineV1 $Observation
            $birth=$row.CreationDate.ToFileTimeUtc()
            if($row.SessionId -isnot [uint32] -or $row.SessionId -ne 0 -or $birth%10 -ne 0){throw 'GOVERNOR_WITNESS_ROW_UNPROVEN'}
            $name=[string]::Format([Globalization.CultureInfo]::InvariantCulture,'Local\Stephanos.Governor.Excluded.V1.{0}.{1}',$row.ProcessId,$birth)
            try {$map=[IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting($name,$rights)}
            catch [IO.FileNotFoundException] {throw 'GOVERNOR_WITNESS_MISSING'}
            try {
                Assert-GovernorWitnessSecurityV1 ($map.GetAccessControl()) $reader
                $view=$map.CreateViewAccessor(0,16,[IO.MemoryMappedFiles.MemoryMappedFileAccess]::Read)
                try {
                    $stamp=$view.ReadInt64(0)
                    [Threading.Thread]::MemoryBarrier()
                    $inverse=$view.ReadInt64(8)
                    [Threading.Thread]::MemoryBarrier()
                    $again=$view.ReadInt64(0)
                    $now=[Diagnostics.Stopwatch]::GetTimestamp()
                    if($stamp -ne $again -or $inverse -ne (-bnot $stamp) -or $stamp -le $Started -or
                       $stamp -gt $now -or ($now-$stamp) -gt 2*[Diagnostics.Stopwatch]::Frequency){$retry+=,$row}
                } finally {$view.Dispose()}
            } finally {$map.Dispose()}
        }
        $pending=@($retry)
        if($pending.Count -gt 0){
            if($Observation.clock.ElapsedMilliseconds -ge 3000){throw 'GOVERNOR_WITNESS_UNPROVEN'}
            Start-Sleep -Milliseconds 75
        }
    }
    Assert-GovernorCensusDeadlineV1 $Observation
}

function Get-VrResourceGovernorProcesses {
    $script:vrGovernorInventoryComplete = $false
    $script:vrGovernorInventoryRefusalStageV1 = 'INVENTORY_QUERY'
    try {
        $observation=[pscustomobject]@{clock=[Diagnostics.Stopwatch]::StartNew();lastElapsed=0.0}
        Assert-GovernorCensusDeadlineV1 $observation
        $rows = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -OperationTimeoutSec 5 -ErrorAction Stop)
        Assert-GovernorCensusDeadlineV1 $observation
        $script:vrGovernorInventoryRefusalStageV1 = 'INVENTORY_LIMIT'
        if($rows.Count -gt 4096){return @()}
        $script:vrGovernorInventoryRefusalStageV1 = 'INVENTORY_ROWS'
        $originalRows=@();$seen=@{};$denied=@()
        # Capture and account for every original row before any native fallback.
        # Duplicate, malformed or ambiguous rows never establish absence.
        foreach($row in $rows){
            Assert-GovernorCensusDeadlineV1 $observation
            if($null -eq $row -or
                ($row.ProcessId -isnot [int] -and $row.ProcessId -isnot [uint32]) -or
                $row.ProcessId -le 0 -or $row.ProcessId -gt [int]::MaxValue -or
                $row.Name -isnot [string] -or $row.Name -ine 'powershell.exe' -or
                $row.CreationDate -isnot [DateTime] -or
                ($null -ne $row.CommandLine -and $row.CommandLine -isnot [string]) -or
                ($null -ne $row.ExecutablePath -and $row.ExecutablePath -isnot [string]) -or
                ([string]$row.CommandLine).Length -gt 32767 -or
                ([string]$row.CommandLine).IndexOf([char]0) -ge 0 -or
                $seen.ContainsKey([string]$row.ProcessId)){return @()}
            $birth=$row.CreationDate.ToUniversalTime()
            if($birth.Year -lt 2020 -or $birth -gt [DateTime]::UtcNow){return @()}
            $seen[[string]$row.ProcessId]=$true
            $session=if($null -ne $row.PSObject.Properties['SessionId']){$row.SessionId}else{$null}
            $originalRows+=,[pscustomobject]@{
                SessionId=$session
                ProcessId=[uint32]$row.ProcessId;Name=$row.Name;CreationDate=$birth
                ExecutablePath=$row.ExecutablePath;CommandLine=$row.CommandLine
            }
        }
        $witnessStart=[Diagnostics.Stopwatch]::GetTimestamp()
        $governorMatches = @()
        foreach ($row in $originalRows) {
            $script:vrGovernorInventoryRefusalStageV1 = 'INVENTORY_METADATA'
            Assert-GovernorCensusDeadlineV1 $observation
            # Read only this original PID with the existing normal-token native
            # metadata seam. Session 0 access refusals require separate live exclusion.
            if ([string]::IsNullOrWhiteSpace($row.CommandLine)) {
                if(Test-GovernorSessionZeroAccessDeniedV1 $row){
                    $denied+=,$row
                    continue
                }
                $row=Get-GovernorOpaquePowerShellRowV1 -Process $row -Observation $observation -ExpectedImage $powershellExecutable
            }
            Assert-GovernorCensusDeadlineV1 $observation
            if ([string]$row.CommandLine -match $vrGovernorScriptPattern) {
                $script:vrGovernorInventoryRefusalStageV1 = 'INVENTORY_OWNER_IDENTITY'
                if (-not (Test-VrResourceGovernorProcessIdentity -Process $row)) { return @() }
                $governorMatches += $row
            }
        }
        Assert-GovernorCensusDeadlineV1 $observation
        if($denied.Count -gt 0){
            $script:vrGovernorInventoryRefusalStageV1 = 'INVENTORY_SESSION_ZERO_WITNESS'
            Assert-GovernorSessionZeroExclusionsV1 $denied $observation $witnessStart
        }
        $script:vrGovernorInventoryRefusalStageV1 = 'INVENTORY_FINAL_DEADLINE'
        Assert-GovernorCensusDeadlineV1 $observation
        $script:vrGovernorInventoryComplete = $true
        $script:vrGovernorInventoryRefusalStageV1 = 'NONE'
        return @($governorMatches)
    } catch { return @() }
}

function Test-VrResourceGovernorProcessIdentity {
    param($Process)
    try {
        if ($null -eq $Process -or [int]$Process.ProcessId -le 0 -or
            -not [string]::Equals([string]$Process.ExecutablePath, $powershellExecutable, [StringComparison]::OrdinalIgnoreCase)) { return $false }
        $tail = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $vrGovernorScript + '" -Action Watch'
        # Start-Process serializes a trailing ASCII separator after Watch.
        # Only those terminal separators are syntax; every fixed argument,
        # executable, script, PID and birth check still binds the same owner.
        $command = ([string]$Process.CommandLine).TrimEnd([char[]]@([char]0x20, [char]0x09))
        if (-not [string]::Equals($command, ('"' + $powershellExecutable + '" ' + $tail), [StringComparison]::OrdinalIgnoreCase) -and
            -not [string]::Equals($command, ($powershellExecutable + ' ' + $tail), [StringComparison]::OrdinalIgnoreCase)) { return $false }
        $born = ([DateTime]$Process.CreationDate).ToUniversalTime()
        return $born -le [DateTime]::UtcNow -and $born.Year -ge 2020
    } catch { return $false }
}

function Get-VrResourceGovernorProgress {
    param($Process)
    $stateRead = $false
    try {
        $stateFile = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\vr\vr-resource-governor-current.json'
        if (-not (Test-Path -LiteralPath $stateFile -ErrorAction Stop)) {
            return [pscustomobject]@{ fresh = $false; updatedAtUtc = ''; custodyHeld = $false; readable = $true }
        }
        $info = Get-Item -LiteralPath $stateFile -ErrorAction Stop
        if ($info.PSIsContainer -or $info.Length -lt 2 -or $info.Length -gt 32768 -or
            ($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'STATE_UNPROVEN' }
        $state = [IO.File]::ReadAllText($stateFile) | ConvertFrom-Json -ErrorAction Stop
        if ($null -eq $state -or $state.GetType().FullName -cne 'System.Management.Automation.PSCustomObject') { throw 'STATE_UNPROVEN' }
        $stateRead = $true
        if ($state.PSObject.Properties['nativeProbeCustodyHeld'] -and
            ($state.nativeProbeCustodyHeld -isnot [bool] -or $state.nativeProbeCustodyHeld -ne $false)) {
            return [pscustomobject]@{ fresh = $false; updatedAtUtc = ''; custodyHeld = $true; readable = $true }
        }
        if (-not (Test-VrResourceGovernorProcessIdentity -Process $Process)) { throw 'OWNER_UNPROVEN' }
        $observed = [DateTimeOffset]::Parse([string]$state.updatedAtUtc).UtcDateTime
        $birth = [DateTimeOffset]::Parse([string]$state.publisherStartedAtUtc).UtcDateTime
        $expectedBirth = ([DateTime]$Process.CreationDate).ToUniversalTime()
        $age = ([DateTime]::UtcNow - $observed).TotalSeconds
        if ($state.schemaVersion -cne 'stephanos.vr-resource-governor.v1' -or $state.governorVersion -ne 3 -or
            $state.governorVersion -isnot [int] -or
            ($state.publisherProcessId -isnot [int] -and $state.publisherProcessId -isnot [long]) -or
            $state.publisherProcessId -ne [int]$Process.ProcessId -or
            ($birth.Ticks - ($birth.Ticks % 10)) -ne ($expectedBirth.Ticks - ($expectedBirth.Ticks % 10)) -or
            $observed -lt $birth -or $age -lt 0 -or $age -gt 15 -or
            $state.phase -cnotin @('NORMAL','PREPARING','GAMING','COOLDOWN') -or $state.active -isnot [bool]) { throw 'STATE_UNPROVEN' }
        return [pscustomobject]@{ fresh = $true; updatedAtUtc = $observed.ToString('o'); custodyHeld = $false; readable = $true }
    } catch { return [pscustomobject]@{ fresh = $false; updatedAtUtc = ''; custodyHeld = (-not $stateRead); readable = $false } }
}

function Wait-VrResourceGovernorProgress {
    param($Process, [string]$After = '')
    $baseline = [DateTime]::MinValue
    if ($After) { try { $baseline = [DateTimeOffset]::Parse($After).UtcDateTime } catch { return $false } }
    for ($attempt = 0; $attempt -lt 16; $attempt++) {
        $rows = @(Get-VrResourceGovernorProcesses)
        if (-not $script:vrGovernorInventoryComplete -or $rows.Count -ne 1 -or
            [int]$rows[0].ProcessId -ne [int]$Process.ProcessId -or
            ([DateTime]$rows[0].CreationDate) -ne ([DateTime]$Process.CreationDate)) { return $false }
        $progress = Get-VrResourceGovernorProgress -Process $rows[0]
        if ($progress.fresh -and [DateTimeOffset]::Parse($progress.updatedAtUtc).UtcDateTime -gt $baseline) { return $true }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

function Stop-VerifiedVrResourceGovernor {
    param($Process)
    Assert-GovernorMutationOwner
    $rows = @(Get-VrResourceGovernorProcesses)
    if (-not $script:vrGovernorInventoryComplete -or $rows.Count -ne 1 -or
        [int]$rows[0].ProcessId -ne [int]$Process.ProcessId -or
        ([DateTime]$rows[0].CreationDate) -ne ([DateTime]$Process.CreationDate)) { throw 'GOVERNOR_OWNER_CHANGED' }
    $retained = Get-Process -Id ([int]$Process.ProcessId) -ErrorAction Stop
    try {
        [void]$retained.Handle
        $born = $retained.StartTime.ToUniversalTime()
        $expected = ([DateTime]$Process.CreationDate).ToUniversalTime()
        if (-not [string]::Equals($retained.Path, $powershellExecutable, [StringComparison]::OrdinalIgnoreCase) -or
            ($born.Ticks - ($born.Ticks % 10)) -ne ($expected.Ticks - ($expected.Ticks % 10))) { throw 'GOVERNOR_OWNER_CHANGED' }
        $children = @(Get-CimInstance Win32_Process -Filter ('ParentProcessId=' + [int]$Process.ProcessId) -ErrorAction Stop)
        if (@($children | Where-Object { $_.Name -ine 'conhost.exe' }).Count -ne 0) { throw 'GOVERNOR_CHILD_CUSTODY_UNPROVEN' }
        Set-VrResourceGovernorCustodyHold -Held $true
        # Kill the retained process object only after exact image/birth and a
        # fresh complete singleton census. No caller PID or broad process kill.
        $retained.Kill()
        if (-not $retained.WaitForExit(2000)) { throw 'GOVERNOR_EXIT_UNPROVEN' }
        Set-VrResourceGovernorCustodyHold -Held $true
        # A probe can start between the first census and parent termination.
        # Once this retained parent has exited it cannot start another child.
        $remaining = @(Get-CimInstance Win32_Process -Filter ('ParentProcessId=' + [int]$Process.ProcessId) -ErrorAction Stop)
        if (@($remaining | Where-Object { $_.Name -ine 'conhost.exe' }).Count -ne 0) {
            Set-VrResourceGovernorCustodyHold -Held $true
            throw 'GOVERNOR_CHILD_CUSTODY_UNPROVEN'
        }
        $script:governorNativeProbeExitProven = $true
        Set-VrResourceGovernorCustodyHold -Held $false
    } catch {
        try { Set-VrResourceGovernorCustodyHold -Held $true } catch {}
        throw
    } finally { $retained.Dispose() }
}

function Set-VrResourceGovernorCustodyHold {
    param([bool]$Held)
    Set-GovernorNativeCustodyHold -Held $Held -Operation GovernorRecycle
}

function Test-VrResourceGovernorProcessCurrent {
    param($Process)

    if ($null -eq $Process -or -not (Test-Path -LiteralPath $vrGovernorScript -PathType Leaf)) {
        return $false
    }
    try {
        $scriptWriteUtc = (Get-Item -LiteralPath $vrGovernorScript -ErrorAction Stop).LastWriteTimeUtc
        $created = [DateTime]$Process.CreationDate
        return $created.ToUniversalTime() -ge $scriptWriteUtc
    }
    catch {
        return $false
    }
}

# Closed observation only, after the existing lifecycle/progress owner. Re-census
# the same PID/birth and recheck current source before publishing adoption.
function Get-VrResourceGovernorSourceHead {
    try {
        if (-not (Test-Path -LiteralPath $gitExe -PathType Leaf)) { return '' }
        $head = [string]((& $gitExe -C $repoRoot rev-parse HEAD 2>$null))
        if ($LASTEXITCODE -ne 0 -or $head.Trim() -cnotmatch '^[a-f0-9]{40}$') { return '' }
        return $head.Trim()
    } catch { return '' }
}
function Get-VrResourceGovernorAdoptionObservation {
    param($Process, $SourceBefore, [bool]$ProgressVerified)
    if (-not $ProgressVerified -or $null -eq $SourceBefore -or
        $operatorContext.normalOperatorObserved -isnot [bool] -or -not $operatorContext.normalOperatorObserved) { return $null }
    $rows = @(Get-VrResourceGovernorProcesses)
    if (-not $script:vrGovernorInventoryComplete -or $rows.Count -ne 1 -or $null -eq $Process -or
        [int]$rows[0].ProcessId -ne [int]$Process.ProcessId -or
        ([DateTime]$rows[0].CreationDate) -ne ([DateTime]$Process.CreationDate) -or
        -not (Test-VrResourceGovernorProcessIdentity -Process $rows[0]) -or
        -not (Test-VrResourceGovernorProcessCurrent -Process $rows[0])) { return $null }
    $progress = Get-VrResourceGovernorProgress -Process $rows[0]
    if (-not $progress.fresh -or $progress.custodyHeld) { return $null }
    if (-not (Wait-VrResourceGovernorProgress -Process $rows[0] -After $progress.updatedAtUtc)) { return $null }
    $finalRows = @(Get-VrResourceGovernorProcesses)
    if (-not $script:vrGovernorInventoryComplete -or $finalRows.Count -ne 1 -or
        [int]$finalRows[0].ProcessId -ne [int]$Process.ProcessId -or
        ([DateTime]$finalRows[0].CreationDate) -ne ([DateTime]$Process.CreationDate) -or
        -not (Test-VrResourceGovernorProcessIdentity -Process $finalRows[0]) -or
        -not (Test-VrResourceGovernorProcessCurrent -Process $finalRows[0])) { return $null }
    $sourceAfter = Get-VrResourceGovernorSourceObservation
    if ($null -eq $sourceAfter -or $sourceAfter.sourceHead -cne $SourceBefore.sourceHead -or
        $sourceAfter.sourceSha256 -cne $SourceBefore.sourceSha256 -or
        $sourceAfter.writeTicks -ne $SourceBefore.writeTicks -or
        $sourceAfter.creationTicks -ne $SourceBefore.creationTicks -or
        $sourceAfter.length -ne $SourceBefore.length -or
        ([DateTime]$finalRows[0].CreationDate).ToUniversalTime().Ticks -lt $sourceAfter.writeTicks) { return $null }
    [pscustomobject]@{
        schemaVersion = 'stephanos.post-sync-governor-proof.v1'
        normalOperatorObserved = $true
        healthy = $true
        inventoryComplete = $true
        processCount = 1
        identityVerified = $true
        progressVerified = $true
        currentSourceVerified = $true
        sourceHead = $sourceAfter.sourceHead
        sourceHeadMatchesLive = $true
        sourceSha256 = $sourceAfter.sourceSha256
        blocker = ''
    }
}

# Fixed source only. Raw bytes must equal the canonical Git blob, allowing only
# the CRLF checkout representation; no configured filter or caller path runs.
function Get-VrResourceGovernorSourceObservation {
    try {
        $head = Get-VrResourceGovernorSourceHead
        if ($head -cnotmatch '^[a-f0-9]{40}$') { return $null }
        $blob = [string]((& $gitExe -C $repoRoot rev-parse ($head + ':scripts/windows/run-vr-resource-governor.ps1') 2>$null))
        if ($LASTEXITCODE -ne 0 -or $blob.Trim() -cnotmatch '^[a-f0-9]{40}$') { return $null }
        $before = Get-Item -LiteralPath $vrGovernorScript -Force -ErrorAction Stop
        if ($before.PSIsContainer -or $before.Length -lt 2 -or $before.Length -gt 262144 -or
            ($before.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { return $null }
        $raw = [IO.File]::ReadAllBytes($vrGovernorScript)
        if ($raw.Length -ne $before.Length) { return $null }
        $utf8 = [Text.UTF8Encoding]::new($false, $true)
        $canonical = $utf8.GetBytes($utf8.GetString($raw).Replace(([string][char]13 + [char]10), ([string][char]10)))
        $matches = $false
        foreach ($bytes in @($raw, $canonical)) {
            $sha1 = [Security.Cryptography.SHA1]::Create()
            try {
                $prefix = [Text.Encoding]::ASCII.GetBytes('blob ' + $bytes.Length + [char]0)
                [void]$sha1.TransformBlock($prefix, 0, $prefix.Length, $prefix, 0)
                [void]$sha1.TransformFinalBlock($bytes, 0, $bytes.Length)
                $id = ([BitConverter]::ToString($sha1.Hash)).Replace('-', '').ToLowerInvariant()
                if ($id -ceq $blob.Trim()) { $matches = $true }
            } finally { $sha1.Dispose() }
        }
        if (-not $matches) { return $null }
        $sha256 = [Security.Cryptography.SHA256]::Create()
        try { $digest = ([BitConverter]::ToString($sha256.ComputeHash($raw))).Replace('-', '').ToLowerInvariant() }
        finally { $sha256.Dispose() }
        $after = Get-Item -LiteralPath $vrGovernorScript -Force -ErrorAction Stop
        if ($after.PSIsContainer -or ($after.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or
            $after.Length -ne $before.Length -or $after.LastWriteTimeUtc.Ticks -ne $before.LastWriteTimeUtc.Ticks -or
            $after.CreationTimeUtc.Ticks -ne $before.CreationTimeUtc.Ticks -or
            (Get-VrResourceGovernorSourceHead) -cne $head) { return $null }
        return [pscustomobject]@{ sourceHead=$head; sourceSha256=$digest; writeTicks=$after.LastWriteTimeUtc.Ticks;
            creationTicks=$after.CreationTimeUtc.Ticks; length=$after.Length }
    } catch { return $null }
}

# Closed diagnostic vocabulary only: never return exception text, identity,
# command lines or paths. This stage cannot grant lifecycle or custody authority.
function ConvertTo-VrResourceGovernorRefusalStageV1 {
    param([string]$Stage)
    if ($Stage -cin @(
        'RECOVERY_OWNER',
        'RECOVERY_EPOCH',
        'RECOVERY_STATE_HANDLE',
        'RECOVERY_STATE_SHAPE',
        'RECOVERY_CENSUS_FIRST',
        'RECOVERY_PROBE_IDENTITY',
        'RECOVERY_CENSUS_SECOND',
        'RECOVERY_RECHECK',
        'RECOVERY_ARCHIVE',
        'RECOVERY_CENSUS_FINAL',
        'RECOVERY_FINAL_RECHECK',
        'RECOVERY_RESTRICTIVE_WRITE',
        'RECOVERY_EMPTY_RESTRICTIVE_PENDING',
        'NONE',
        'INVENTORY_QUERY',
        'INVENTORY_LIMIT',
        'INVENTORY_ROWS',
        'INVENTORY_METADATA',
        'INVENTORY_OWNER_IDENTITY',
        'INVENTORY_SESSION_ZERO_WITNESS',
        'INVENTORY_FINAL_DEADLINE',
        'OBSERVATION_RETRY_DEADLINE',
        'RECOVERY_CLEANUP',
        'UNOBSERVED',
        'SCRIPT_MISSING',
        'POWERSHELL_MISSING',
        'BUSY',
        'OWNER_ABANDONED',
        'OWNER_CHANGED',
        'OWNER_MULTIPLE',
        'OWNER_STARTING',
        'PROGRESS_UNPROVEN',
        'LIFECYCLE_FAILURE',
        'RECOVERY_HELD_REMAINS'
    )) { return $Stage }
    return 'UNOBSERVED'
}

function Invoke-VrResourceGovernorLifecycle {
    param($ExpectedProcess, [bool]$ExpectedAbsent, [bool]$ProgressProven, [string]$ExpectedProgress = '')
    $owner = Enter-GovernorMutationOwner
    $result = [pscustomobject]@{ blocker = ''; restartRequested = $false; startRequested = $false; stopped = 0; startedPid = 0; baseline = ''; refusalStage = 'NONE' }
    if (-not $owner.acquired) { $result.refusalStage = 'BUSY'; $result.blocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BUSY'; return $result }
    $script:governorMutationOwner = $owner
    try {
        if ($owner.abandoned) {
            $result.refusalStage = 'OWNER_ABANDONED'
            Set-VrResourceGovernorCustodyHold -Held $true
            $result.blocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN'
            return $result
        }
        # Re-census after acquiring the common owner; an earlier observation
        # cannot authorize killing a replacement or starting beside a new owner.
        $script:vrGovernorInventoryRefusalStageV1 = 'UNOBSERVED'
        $rows = @(Get-VrResourceGovernorProcesses)
        if (-not $script:vrGovernorInventoryComplete -or $rows.Count -gt 1) {
            $result.refusalStage = if (-not $script:vrGovernorInventoryComplete) { ConvertTo-VrResourceGovernorRefusalStageV1 $script:vrGovernorInventoryRefusalStageV1 } else { 'OWNER_MULTIPLE' }
            $result.blocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN'; return $result
        }
        if (($ExpectedProcess -and ($rows.Count -ne 1 -or
            [int]$rows[0].ProcessId -ne [int]$ExpectedProcess.ProcessId -or
            ([DateTime]$rows[0].CreationDate) -ne ([DateTime]$ExpectedProcess.CreationDate))) -or
            ($ExpectedAbsent -and $rows.Count -ne 0) -or (-not $ExpectedProcess -and -not $ExpectedAbsent)) {
            $result.refusalStage = 'OWNER_CHANGED'
            $result.blocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN'; return $result
        }
        $prior = Get-VrResourceGovernorProgress -Process $(if ($rows.Count -eq 1) { $rows[0] } else { $null })
        $result.baseline = $prior.updatedAtUtc
        if ($prior.custodyHeld) {
            # Only this existing lifecycle owner may retire a held snapshot,
            # after complete current exclusion of the closed native probe domain.
            $script:governorRecoveryRefusalStageV1 = 'UNOBSERVED'
            $result.refusalStage = 'RECOVERY_OWNER'
            if (-not (Invoke-GovernorHeldProbeRecoveryV1)) {
                $result.refusalStage = ConvertTo-VrResourceGovernorRefusalStageV1 $script:governorRecoveryRefusalStageV1
                $result.blocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN'; return $result
            }
            $result.refusalStage = 'NONE'
            $prior = Get-VrResourceGovernorProgress -Process $(if ($rows.Count -eq 1) { $rows[0] } else { $null })
            if ($prior.custodyHeld) { $result.refusalStage = 'RECOVERY_HELD_REMAINS'; $result.blocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN'; return $result }
        }
        $baseline = if ($ExpectedProgress) { [DateTimeOffset]::Parse($ExpectedProgress).UtcDateTime } else { [DateTime]::MinValue }
        $ProgressProven = $prior.fresh -and ($ProgressProven -or
            [DateTimeOffset]::Parse($prior.updatedAtUtc).UtcDateTime -gt $baseline)
        $sourceStale = $rows.Count -eq 1 -and -not (Test-VrResourceGovernorProcessCurrent -Process $rows[0])
        if ($rows.Count -eq 1 -and -not $sourceStale -and -not $ProgressProven -and
            ([DateTime]::UtcNow - ([DateTime]$rows[0].CreationDate).ToUniversalTime()).TotalSeconds -lt 15) {
            $result.refusalStage = 'OWNER_STARTING'
            $result.blocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_STARTING'; return $result
        }
        if ($rows.Count -eq 1 -and ($sourceStale -or -not $ProgressProven)) {
            $result.restartRequested = $true
            Stop-VerifiedVrResourceGovernor -Process $rows[0]
            $result.stopped = 1
            $rows = @()
        }
        if ($rows.Count -eq 0) {
            $result.startRequested = $true
            $quotedScript = '"' + $vrGovernorScript.Replace('"', '\"') + '"'
            $started = Start-Process -FilePath $powershellExecutable -ArgumentList @(
                '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
                '-File', $quotedScript, '-Action', 'Watch'
            ) -WorkingDirectory $repoRoot -WindowStyle Hidden -PassThru
            try { $result.startedPid = [int]$started.Id } finally { $started.Dispose() }
        }
        return $result
    } catch {
        if ($result.refusalStage -ceq 'RECOVERY_OWNER') {
            $result.refusalStage = if ($script:governorRecoveryRefusalStageV1 -cin @('NONE','RECOVERY_EMPTY_RESTRICTIVE_PENDING')) { 'RECOVERY_CLEANUP' } else { ConvertTo-VrResourceGovernorRefusalStageV1 $script:governorRecoveryRefusalStageV1 }
        }
        elseif ($result.refusalStage -ceq 'NONE') { $result.refusalStage = 'LIFECYCLE_FAILURE' }
        $result.blocker = if ($owner.abandoned) { 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN' }
            elseif ($result.restartRequested) { 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_STALE_RECYCLE_FAILED' }
            else { 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_START_FAILED' }
        return $result
    } finally {
        Exit-GovernorMutationOwner -Owner $owner
        $script:governorMutationOwner = $null
    }
}

function Invoke-VrResourceGovernorObservedLifecycle {
    # Periodic tasks can repeatedly coincide with short-lived opaque processes
    # or an active Watch tick. Re-observe only these pre-mutation refusals; never
    # turn elapsed time or a retry into ownership, custody or absence evidence.
    $retryClock = [Diagnostics.Stopwatch]::StartNew()
    $result = [pscustomobject]@{ blocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN'; restartRequested = $false; startRequested = $false; stopped = 0; startedPid = 0; baseline = ''; refusalStage = 'UNOBSERVED' }
    for ($attempt = 0; $attempt -lt 24; $attempt++) {
        if ($retryClock.Elapsed.TotalMilliseconds -ge 12000) { return $result }
        $script:vrGovernorInventoryRefusalStageV1 = 'UNOBSERVED'
        $vrGovernorBefore = @(Get-VrResourceGovernorProcesses)
        $vrGovernorExpectedAbsent = $script:vrGovernorInventoryComplete -and $vrGovernorBefore.Count -eq 0
        $vrGovernorPriorProgress = Get-VrResourceGovernorProgress -Process $(if ($vrGovernorBefore.Count -eq 1) { $vrGovernorBefore[0] } else { $null })
        # Observation may wait for an active reconciliation to publish, but never
        # retains the mutex while asking Watch to advance. Busy is not abandonment.
        $vrGovernorProgressProven = $false
        if ($script:vrGovernorInventoryComplete -and $vrGovernorBefore.Count -eq 1 -and
            (Test-VrResourceGovernorProcessCurrent -Process $vrGovernorBefore[0])) {
            $vrGovernorProgressProven = Wait-VrResourceGovernorProgress -Process $vrGovernorBefore[0] -After $vrGovernorPriorProgress.updatedAtUtc
        }
        # Only the first, still-unattempted default result can describe this
        # pre-census if its deadline expires. A later census cannot rewrite BUSY.
        if ($retryClock.Elapsed.TotalMilliseconds -ge 12000) {
            if ($attempt -eq 0) { $result.refusalStage = if (-not $script:vrGovernorInventoryComplete) { ConvertTo-VrResourceGovernorRefusalStageV1 $script:vrGovernorInventoryRefusalStageV1 } else { 'OBSERVATION_RETRY_DEADLINE' } }
            return $result
        }
        $result = Invoke-VrResourceGovernorLifecycle -ExpectedProcess $(if ($vrGovernorBefore.Count -eq 1) { $vrGovernorBefore[0] } else { $null }) `
            -ExpectedAbsent $vrGovernorExpectedAbsent -ProgressProven $vrGovernorProgressProven -ExpectedProgress $vrGovernorPriorProgress.updatedAtUtc

        # Both retryable codes originate before recovery, stop or start. The
        # explicit mutation flags are an additional boundary, not exit proof.
        if ($result.restartRequested -ne $false -or $result.startRequested -ne $false -or
            $result.stopped -ne 0 -or $result.startedPid -ne 0 -or
            $result.blocker -cnotin @('SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BUSY',
                'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN')) { return $result }
        if ($attempt -eq 23 -or $retryClock.Elapsed.TotalMilliseconds -ge 11500) { return $result }
        Start-Sleep -Milliseconds 500
    }
    return $result
}

function Get-CommanderCheckoutHead {
    $head = [string](& $gitExe -C $repoRoot rev-parse --verify HEAD)
    if ($LASTEXITCODE -ne 0 -or $head -cnotmatch '^[a-f0-9]{40}$') { throw 'COMMANDER_CHECKOUT_UNPROVEN' }
    return $head
}

function Request-CommanderIdleHandoff {
    param($Candidate, $Offer, [string]$Target)
    # The loopback listener never receives the bearer. Bind a short-lived
    # one-use MAC to this process instance and the new canonical checkout.
    try {
        if ($null -eq $Offer -or $Offer.version -ne 1 -or
            $Offer.pid -ne $Candidate.ProcessId -or $Candidate.ExecutablePath -ne $canonicalNode -or
            $Candidate.CommandLine -notmatch $serverScriptPattern -or
            $Offer.instance -cnotmatch '^[a-f0-9-]{36}$' -or $Offer.installed -cnotmatch '^[a-f0-9]{40}$') { return $false }
        if ($target -ceq $Offer.installed -or $target -cne (Get-CommanderCheckoutHead)) { return $false }
        $owner = Get-Process -Id $Candidate.ProcessId -ErrorAction Stop
        $null = $owner.Handle
        $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop)
        if ($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1' -or
            $listeners[0].OwningProcess -ne $owner.Id -or $owner.HasExited) { return $false }
        $secret = [IO.File]::ReadAllText($tokenPath).Trim()
        if ($secret.Length -lt 32) { return $false }
        $expires = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + 20000
        $message = @('commander-retire-v1', $owner.Id, $Offer.instance, $Offer.installed, $target, $expires) -join '|'
        $key = [Security.Cryptography.HMACSHA256]::new([Text.Encoding]::UTF8.GetBytes($secret))
        try {
            $mac = [BitConverter]::ToString($key.ComputeHash([Text.Encoding]::UTF8.GetBytes($message))).Replace('-', '').ToLowerInvariant()
        } finally { $key.Dispose() }
        $body = @{ mac = $mac; target = $target; expires = $expires } | ConvertTo-Json -Compress
        $reply = Invoke-RestMethod -Uri "http://127.0.0.1:$port/watchdog/retire-idle" -Method Post -ContentType 'application/json' -Body $body -MaximumRedirection 0 -TimeoutSec 22
        if ($reply.frozen -ne $true -or $reply.instance -cne $Offer.instance -or $reply.target -cne $target -or
            $reply.pid -ne $owner.Id -or -not $owner.WaitForExit(10000) -or $owner.ExitCode -ne 0) { return $false }
        $remaining = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop |
            Where-Object { -not $_.CommandLine -or $_.CommandLine -match $serverScriptPattern })
        $bound = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -eq $port })
        if (-not ($remaining.Count -eq 0 -and $bound.Count -eq 0)) { return $false }
        return [pscustomobject]@{
            PSTypeName = 'Stephanos.CommanderRetirement.V1'
            target = [string]$target
            retiredInstance = [string]$Offer.instance
            retiredPid = [int]$owner.Id
        }
    } catch { return $false }
}

function Test-CommanderSuccessor {
    param($Retirement, $StartedProcess, $Health)
    try {
        if ($Retirement.PSObject.TypeNames[0] -cne 'Stephanos.CommanderRetirement.V1' -or
            $StartedProcess.Id -eq $Retirement.retiredPid -or
            $Health.handoff.Value.instance -eq $Retirement.retiredInstance) { return $false }
        return (Test-CommanderResident -ExpectedHead $Retirement.target -StartedProcess $StartedProcess -Health $Health)
    } catch { return $false }
}

function Test-CommanderResident {
    param([string]$ExpectedHead, $StartedProcess, $Health)
    try {
        if (-not $Health.healthy -or $Health.timeoutCustodyHeld -or $StartedProcess.HasExited) { return $false }
        $offer = $Health.handoff.Value
        $expectedId = [int]$StartedProcess.Id
        if ($expectedId -le 0 -or
            $offer.version -ne 1 -or $offer.pid -ne $expectedId -or
            $offer.instance -cnotmatch '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' -or
            $offer.installed -cne $ExpectedHead) { return $false }
        $nodes = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop |
            Where-Object { -not $_.CommandLine -or $_.CommandLine -match $serverScriptPattern })
        $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop)
        if ($nodes.Count -ne 1 -or $nodes[0].ProcessId -ne $expectedId -or
            $nodes[0].ExecutablePath -ne $canonicalNode -or $nodes[0].CommandLine -notmatch $serverScriptPattern -or
            $listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1' -or
            $listeners[0].OwningProcess -ne $expectedId) { return $false }
        return ((Get-CommanderCheckoutHead) -ceq $ExpectedHead -and -not $StartedProcess.HasExited)
    } catch { return $false }
}

function Get-SovereignCommanderHealth {
    try {
        $health = Invoke-RestMethod -Method Get -Uri "http://127.0.0.1:$port/health" -TimeoutSec 3
        $basicHealthy = ($health.ok -eq $true -and [string]$health.service -eq 'stephanos-sovereign-commander')
        $capabilityProperty = $health.PSObject.Properties['capabilityVersion']
        $capabilityVersion = if ($null -ne $capabilityProperty) { [string]$capabilityProperty.Value } else { '' }
        $capabilitySatisfied = (-not $RequireCapabilityVersion) -or ($capabilityVersion -eq $RequireCapabilityVersion)
        $continuousRepairProperty = $health.PSObject.Properties['continuousRepairGuardian']
        $continuousRepairEnabled = $false
        $continuousRepairRunning = $false
        $continuousRepairScheduled = $false
        $timeoutCustodyHeld = $false
        $maintenanceInFlight = $false
        if ($null -ne $continuousRepairProperty -and $null -ne $continuousRepairProperty.Value) {
            $continuousRepair = $continuousRepairProperty.Value
            $enabledProperty = $continuousRepair.PSObject.Properties['enabled']
            $runningProperty = $continuousRepair.PSObject.Properties['running']
            $scheduledProperty = $continuousRepair.PSObject.Properties['scheduled']
            $custodyProperty = $continuousRepair.PSObject.Properties['timeoutCustodyHeld']
            $maintenanceProperty = $continuousRepair.PSObject.Properties['maintenanceInFlight']
            $timeoutCustodyHeld = [bool]($null -ne $custodyProperty -and $custodyProperty.Value -eq $true)
            $maintenanceInFlight = [bool]($null -ne $maintenanceProperty -and $maintenanceProperty.Value -eq $true)
            $continuousRepairEnabled = [bool]($null -ne $enabledProperty -and $enabledProperty.Value -eq $true)
            $continuousRepairRunning = [bool]($null -ne $runningProperty -and $runningProperty.Value -eq $true)
            $continuousRepairScheduled = [bool]($null -ne $scheduledProperty -and $scheduledProperty.Value -eq $true)
        }
        # "enabled" alone is not proof of liveness. A healthy guardian must either
        # be executing a repair cycle or have the next cycle genuinely scheduled.
        $continuousRepairSatisfied = [bool](
            $continuousRepairEnabled -and
            ($continuousRepairRunning -or $continuousRepairScheduled)
        )
        return [pscustomobject]@{
            healthy = [bool]($basicHealthy -and $capabilitySatisfied -and $continuousRepairSatisfied)
            handoff = $health.PSObject.Properties['handoff']
            basicHealthy = [bool]$basicHealthy
            capabilitySatisfied = [bool]$capabilitySatisfied
            continuousRepairSatisfied = [bool]$continuousRepairSatisfied
            continuousRepairEnabled = [bool]$continuousRepairEnabled
            continuousRepairRunning = [bool]$continuousRepairRunning
            continuousRepairScheduled = [bool]$continuousRepairScheduled
            capabilityVersion = $capabilityVersion
            timeoutCustodyHeld = $timeoutCustodyHeld
            maintenanceInFlight = $maintenanceInFlight
        }
    } catch {
        return [pscustomobject]@{
            healthy = $false
            basicHealthy = $false
            capabilitySatisfied = (-not $RequireCapabilityVersion)
            continuousRepairSatisfied = $false
            continuousRepairEnabled = $false
            continuousRepairRunning = $false
            continuousRepairScheduled = $false
            capabilityVersion = ''
            timeoutCustodyHeld = $false
            maintenanceInFlight = $false
        }
    }
}

function Wait-SovereignCommanderHealth {
    param([int]$Attempts = 20, [int]$DelayMilliseconds = 250)
    $last = Get-SovereignCommanderHealth
    for ($attempt = 1; $attempt -lt $Attempts -and -not [bool]$last.healthy; $attempt++) {
        Start-Sleep -Milliseconds $DelayMilliseconds
        $last = Get-SovereignCommanderHealth
    }
    return $last
}

function Wait-StephanosCoreDaemonHealth {
    param([int]$Attempts = 24, [int]$DelayMilliseconds = 500)
    $last = Get-StephanosCoreDaemonHealth
    for ($attempt = 1; $attempt -lt $Attempts -and -not [bool]$last.healthy; $attempt++) {
        Start-Sleep -Milliseconds $DelayMilliseconds
        $last = Get-StephanosCoreDaemonHealth
    }
    return $last
}

# A maintenance action executed by the authenticated Sovereign MCP blocks the
# parent Node event loop while its fixed child process runs. In that one closed
# path, probing the parent's own /health endpoint would deadlock and falsely
# report SOVEREIGN_COMMANDER_NOT_HEALTHY. These three variables are injected
# only by SovereignCommander's fixed-process route after MCP/session proof.
$authenticatedInBandParentProof = [bool](
    $env:STEPHANOS_SOVEREIGN_COMMANDER_COMMAND_PATH_PROVEN -eq '1' -and
    $env:STEPHANOS_SOVEREIGN_COMMANDER_AUTHENTICATED_MCP -eq '1' -and
    $env:STEPHANOS_SOVEREIGN_COMMANDER_MCP_SESSION_READY -eq '1'
)


$blocker = ''
$startRequested = $false
$startedPid = 0
# Direct and scheduled invocations must not race through the no-listener
# interval. Never wait on a blocked in-band parent or infer abandoned custody.
$transition = $null
$transitionOwned = $false
$transitionAbandoned = $false
$transitionObservation = 'ACQUISITION_ERROR'
try {
    try {
        $transition = [Threading.Mutex]::new($false, 'Global\Stephanos.SovereignCommander.18791.Transition.V1')
        $transitionOwned = $transition.WaitOne(0)
        $transitionObservation = if ($transitionOwned) { 'ACQUIRED' } else { 'CONTENDED' }
    } catch [System.Threading.AbandonedMutexException] {
        # Windows transferred the mutex, not custody. Release it in finally
        # without entering the process or listener lifecycle.
        $transitionAbandoned = $true
        $transitionObservation = 'ABANDONED'
    } catch {
        $transitionOwned = $false
    }
    if (-not $transitionOwned) {
        [pscustomobject]@{
            schemaVersion = 'stephanos.sovereign-commander-watchdog.v1'
            taskName = 'Stephanos Sovereign Commander'
            healthy = $false
            daemonHealthy = $false
            handoffCompleted = $false
            handoffDisposition = 'NO_HANDOFF_PROOF'
            blocker = 'SOVEREIGN_COMMANDER_TRANSITION_BUSY'
            transitionObservation = $transitionObservation
            runtimeActivationGranted = $false
            sourceMutationAllowed = $false
            arbitraryShellAllowed = $false
            pcRestartAllowed = $false
            finalVerdict = 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED'
        } | ConvertTo-Json -Compress
        exit 2
    }
$before = @(Get-SovereignCommanderProcesses)
$healthBefore = if ($authenticatedInBandParentProof -and $before.Count -ge 1) {
    [pscustomobject]@{
        healthy = $true
        basicHealthy = $true
        capabilitySatisfied = $true
        continuousRepairSatisfied = $true
        continuousRepairEnabled = $true
        continuousRepairRunning = $true
        continuousRepairScheduled = $false
        capabilityVersion = $RequireCapabilityVersion
        timeoutCustodyHeld = $false
        maintenanceInFlight = $false
    }
} else {
    Get-SovereignCommanderHealth
}
$healthyBefore = [bool]$healthBefore.healthy
$staleCapability = [bool]($healthBefore.basicHealthy -and -not $healthBefore.capabilitySatisfied)
$staleContinuousRepair = [bool]($healthBefore.basicHealthy -and -not $healthBefore.continuousRepairSatisfied)
$staleDaemonContract = [bool]($staleCapability -or $staleContinuousRepair)
$staleCapabilityRecycleRequested = $false
$staleContinuousRepairRecycleRequested = $false
$stoppedPidCount = 0
$fleetGoalSupervisorRequested = $false
$fleetGoalSupervisorSkipped = $false
$fleetGoalSupervisorOk = $false
$fleetGoalSupervisorExitCode = $null
$fleetGoalSupervisorVerdict = ''
$fleetGoalSupervisorBlocker = ''
$vrGovernorStartRequested = $false
$vrGovernorRestartRequested = $false
$vrGovernorStoppedPidCount = 0
$vrGovernorStartedPid = 0
$vrGovernorProcessCount = 0
$vrGovernorOk = $false
$vrGovernorAdoption = $null
$vrGovernorBlocker = ''
$vrGovernorRefusalStage = 'UNOBSERVED'
$coreDaemonStartRequested = $false
$coreDaemonRestartRequested = $false
$coreDaemonStartedPid = 0
$coreDaemonStoppedPidCount = 0
$coreDaemonProcessCount = $null
$coreDaemonProcessInventoryComplete = $false
$coreDaemonOk = $false
$coreDaemonBlocker = ''
$coreDaemonHeartbeatAgeSeconds = $null
$coreDaemonHeartbeatFresh = $false
$coreDaemonBusyGraceActive = $false
$coreDaemonFlywheelCycleAgeSeconds = $null
$coreDaemonReadiness = 'UNKNOWN'
$coreDaemonSourceHead = ''
$relayDaemonStartRequested = $false
$relayDaemonRestartRequested = $false
$relayDaemonStartedPid = 0
$relayDaemonStoppedPidCount = 0
$relayDaemonProcessCount = 0
$relayDaemonHealthy = $false
$relayDaemonBlocker = ''
$relayDaemonHeartbeatAgeSeconds = $null
$relayDaemonSourceHead = ''
$relayDaemonSourceHeadMatchesLive = $false
$relayDaemonVerdict = 'UNKNOWN'
$desktopCommanderCrossHealRequested = $false
$desktopCommanderCrossHealOk = $false
$desktopCommanderCrossHealBlocker = ''
$desktopCommanderRemoteProcessCount = 0

$handoffCompleted = $false
$residentProven = $false
$retirement = $null
$retired = $false
if (-not $authenticatedInBandParentProof -and $before.Count -eq 1 -and $healthBefore.basicHealthy -and
    -not $healthBefore.timeoutCustodyHeld -and -not $healthBefore.maintenanceInFlight -and
    $null -ne $healthBefore.handoff -and (Test-Path -LiteralPath $serverScript -PathType Leaf) -and
    (Test-Path -LiteralPath $canonicalNode -PathType Leaf)) {
    $expectedTarget = Get-CommanderCheckoutHead
    if ($healthBefore.handoff.Value.installed -cne $expectedTarget) {
        $retirement = Request-CommanderIdleHandoff -Candidate $before[0] -Offer $healthBefore.handoff.Value -Target $expectedTarget
        $retired = $retirement -and $retirement.PSObject.TypeNames[0] -ceq 'Stephanos.CommanderRetirement.V1' -and
            $retirement.target -ceq $expectedTarget
        if (-not $retired) { $blocker = 'SOVEREIGN_COMMANDER_HANDOFF_UNPROVEN' }
    }
}

if ($healthBefore.timeoutCustodyHeld -eq $true) {
    # A held process is the current custody owner, even when its capability
    # version is stale. Recycling it would erase the guardian's timeout fence.
    # Keep the original owner and report HOLD; do not pretend it is healthy.
    $blocker = 'SOVEREIGN_COMMANDER_CONTINUOUS_REPAIR_TIMEOUT_CUSTODY_UNPROVEN'
} elseif ($healthBefore.maintenanceInFlight -eq $true) {
    $blocker = 'SOVEREIGN_MAINTENANCE_OWNER_BUSY'
} elseif (($before.Count -gt 0 -or $healthBefore.basicHealthy) -and -not $healthyBefore -and -not $authenticatedInBandParentProof -and -not $retired) {
    # A health snapshot is not an atomic maintenance drain/reservation. Legacy
    # daemons also omit custody fields. Never kill an existing owner to refresh
    # its contract until a separate admitted handoff proves terminal custody.
    if (-not $blocker) { $blocker = 'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN' }
} elseif (-not (Test-Path -LiteralPath $serverScript -PathType Leaf)) {
    $blocker = 'SOVEREIGN_COMMANDER_SERVER_SCRIPT_MISSING'
} elseif (-not (Test-Path -LiteralPath $tokenPath -PathType Leaf)) {
    $blocker = 'SOVEREIGN_COMMANDER_TOKEN_MISSING'
} elseif ($before.Count -eq 0 -or $retired) {
    if (-not (Test-Path -LiteralPath $canonicalNode -PathType Leaf)) {
        $blocker = 'SOVEREIGN_COMMANDER_CANONICAL_NODE_MISSING'
    } elseif ($retired -and (Get-CommanderCheckoutHead) -cne $retirement.target) {
        $blocker = 'SOVEREIGN_COMMANDER_HANDOFF_TARGET_CHANGED'
    } else {
        if (-not $blocker) {
            $startRequested = $true
            try {
                $quotedServerScript = '"' + $serverScript.Replace('"', '\"') + '"'
                $started = Start-Process -FilePath $canonicalNode -ArgumentList @($quotedServerScript) -WorkingDirectory $repoRoot -WindowStyle Hidden -PassThru
                $startedPid = [int]$started.Id
                Start-Sleep -Seconds 2
            } catch {
                $blocker = 'SOVEREIGN_COMMANDER_START_FAILED'
            }
        }
    }
}

$after = @(Get-SovereignCommanderProcesses)
$healthAfter = if ($authenticatedInBandParentProof -and $after.Count -ge 1) {
    [pscustomobject]@{
        healthy = $true
        basicHealthy = $true
        capabilitySatisfied = $true
        continuousRepairSatisfied = $true
        capabilityVersion = $RequireCapabilityVersion
        timeoutCustodyHeld = $false
        maintenanceInFlight = $false
    }
} elseif ($blocker -ceq 'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN' -and
    $healthBefore.basicHealthy -and $null -eq $healthBefore.handoff -and
    -not $startRequested -and -not $retired -and $null -eq $retirement) {
    # A responsive legacy owner without a retirement offer is held for this
    # invocation. Health polling cannot remove the immutable custody blocker.
    # Keep the post-transition census and one fresh observation; avoid holding
    # the transition mutex across retries that cannot authorize a handoff.
    Get-SovereignCommanderHealth
} else {
    Wait-SovereignCommanderHealth
}
$healthyAfter = [bool]$healthAfter.healthy
$ok = ($after.Count -ge 1 -and $healthyAfter -and -not $blocker)
if ($retired) {
    $handoffCompleted = $ok -and $after.Count -eq 1 -and $after[0].ProcessId -eq $startedPid -and
        $startedPid -gt 0 -and (Test-CommanderSuccessor -Retirement $retirement -StartedProcess $started -Health $healthAfter)
    $ok = $handoffCompleted
    $residentProven = $handoffCompleted
    if (-not $ok -and -not $blocker) { $blocker = 'SOVEREIGN_COMMANDER_SUCCESSOR_UNPROVEN' }
} elseif ($ok -and -not $authenticatedInBandParentProof -and $after.Count -eq 1 -and $null -ne $healthAfter.handoff) {
    # Observe a current owner independently. Never reuse an earlier target or
    # turn ordinary service health into a successful retirement receipt.
    try {
        $observed = if ($startRequested) { $started } else { Get-Process -Id $after[0].ProcessId -ErrorAction Stop }
        $residentProven = $observed.Id -eq $after[0].ProcessId -and
            (Test-CommanderResident -ExpectedHead (Get-CommanderCheckoutHead) -StartedProcess $observed -Health $healthAfter)
    } catch { $residentProven = $false }
}
if (-not $ok -and -not $blocker) { $blocker = 'SOVEREIGN_COMMANDER_NOT_HEALTHY' }
# A later cold start or healthy observation cannot complete a previous
# retirement. Only the launch and successor proof in this invocation count.
$handoffDisposition = if ($handoffCompleted) { 'VERIFIED_THIS_INVOCATION' }
    elseif ($retired) { 'RETIRED_WITHOUT_SUCCESSOR_PROOF' }
    elseif ($null -ne $retirement) { 'RETIREMENT_UNPROVEN' }
    else { 'NO_HANDOFF_PROOF' }
} finally {
    if ($null -ne $transition) {
        try {
            if ($transitionOwned -or $transitionAbandoned) { $transition.ReleaseMutex() }
        } finally { $transition.Dispose() }
    }
}

# Remote Desktop Commander is an optional peer, not a Sovereign health dependency.
# Repair it only when absent. Route recovery through the canonical scheduled task
# so MultipleInstances=IgnoreNew serializes cold-boot and peer-heal races.
$desktopCommanderBefore = @(Get-DesktopCommanderRemoteProcesses)
if (-not $SkipDesktopCommanderCrossHeal -and $desktopCommanderBefore.Count -eq 0) {
    $desktopCommanderCrossHealRequested = $true
    $desktopCommanderTask = Get-ScheduledTask -TaskName $desktopCommanderTaskName -ErrorAction SilentlyContinue
    if ($null -eq $desktopCommanderTask) {
        $desktopCommanderCrossHealBlocker = 'DESKTOP_COMMANDER_TASK_MISSING'
    } else {
        try {
            if ([string]$desktopCommanderTask.State -ne 'Running') {
                Start-ScheduledTask -TaskName $desktopCommanderTaskName
            }
            for ($attempt = 0; $attempt -lt 12 -and @(Get-DesktopCommanderRemoteProcesses).Count -eq 0; $attempt++) {
                Start-Sleep -Milliseconds 500
            }
        } catch {
            $desktopCommanderCrossHealBlocker = 'DESKTOP_COMMANDER_CROSS_HEAL_FAILED'
        }
    }
}
$desktopCommanderAfter = @(Get-DesktopCommanderRemoteProcesses)
$desktopCommanderRemoteProcessCount = $desktopCommanderAfter.Count
$desktopCommanderCrossHealOk = $desktopCommanderRemoteProcessCount -ge 1
if (-not $desktopCommanderCrossHealOk -and -not $desktopCommanderCrossHealBlocker) {
    $desktopCommanderCrossHealBlocker = 'DESKTOP_COMMANDER_REMOTE_PROCESS_NOT_HEALTHY'
}

# VR protection is intentionally independent of daemon health.
# A sick commander must never leave Air Link exposed to heavyweight Ollama residency.
if (-not (Test-Path -LiteralPath $vrGovernorScript -PathType Leaf)) {
    $vrGovernorBlocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_SCRIPT_MISSING'
    $vrGovernorRefusalStage = 'SCRIPT_MISSING'
} elseif (-not (Test-Path -LiteralPath $powershellExecutable -PathType Leaf)) {
    $vrGovernorBlocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_POWERSHELL_MISSING'
    $vrGovernorRefusalStage = 'POWERSHELL_MISSING'
} else {
    $vrGovernorSourceBefore = Get-VrResourceGovernorSourceObservation
    $vrGovernorLifecycle = Invoke-VrResourceGovernorObservedLifecycle
    $vrGovernorBlocker = $vrGovernorLifecycle.blocker
    $vrGovernorRefusalStage = ConvertTo-VrResourceGovernorRefusalStageV1 $vrGovernorLifecycle.refusalStage
    $vrGovernorRestartRequested = $vrGovernorLifecycle.restartRequested
    $vrGovernorStartRequested = $vrGovernorLifecycle.startRequested
    $vrGovernorStoppedPidCount = $vrGovernorLifecycle.stopped
    $vrGovernorStartedPid = $vrGovernorLifecycle.startedPid
    $vrGovernorAfter = @(Get-VrResourceGovernorProcesses)
    $vrGovernorProcessCount = $vrGovernorAfter.Count
    $vrGovernorOk = [bool]($script:vrGovernorInventoryComplete -and $vrGovernorProcessCount -eq 1 -and
        -not $vrGovernorBlocker -and (Wait-VrResourceGovernorProgress -Process $vrGovernorAfter[0] -After $vrGovernorLifecycle.baseline))
    if (-not $vrGovernorOk -and -not $vrGovernorBlocker) {
        $vrGovernorBlocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_NOT_RUNNING'
        $vrGovernorRefusalStage = if (-not $script:vrGovernorInventoryComplete) { ConvertTo-VrResourceGovernorRefusalStageV1 $script:vrGovernorInventoryRefusalStageV1 } else { 'PROGRESS_UNPROVEN' }
    }
}

# Stephanos Core is persistent intelligence/state coordination, not a second scheduler.
# Sovereign Commander owns only process liveness for this fixed source-controlled child.
# When the Core Daemon itself is bootstrapping Commander, observe Core liveness only:
# never recycle the caller while it is establishing its first fresh heartbeat.
if ($SkipCoreDaemonLifecycle) {
    $coreObserved = @(Get-StephanosCoreDaemonProcesses)
    $coreObservedComplete = [bool]$script:coreProcessObservation.complete
    $coreObservedHealth = Get-StephanosCoreDaemonHealth
    $coreDaemonProcessInventoryComplete = [bool]($coreObservedComplete -and $script:coreProcessObservation.complete)
    $coreDaemonProcessCount = if ($coreDaemonProcessInventoryComplete) { $coreObserved.Count } else { $null }
    $coreDaemonHeartbeatAgeSeconds = $coreObservedHealth.heartbeatAgeSeconds
    $coreDaemonHeartbeatFresh = [bool]$coreObservedHealth.heartbeatFresh
    $coreDaemonBusyGraceActive = [bool]$coreObservedHealth.busyGraceActive
    $coreDaemonFlywheelCycleAgeSeconds = $coreObservedHealth.flywheelCycleAgeSeconds
    $coreDaemonReadiness = [string]$coreObservedHealth.readiness
    $coreDaemonSourceHead = [string]$coreObservedHealth.sourceHead
    if (-not $coreDaemonProcessInventoryComplete) {
        $coreDaemonBlocker = 'SOVEREIGN_COMMANDER_CORE_DAEMON_PROCESS_INVENTORY_UNPROVEN'
    } elseif ($coreObserved.Count -gt 1) {
        $coreDaemonBlocker = 'SOVEREIGN_COMMANDER_CORE_DAEMON_CUSTODY_AMBIGUOUS'
    }
    $coreDaemonOk = [bool]($coreObserved.Count -eq 1 -and $coreObservedHealth.healthy -and -not $coreDaemonBlocker)
} elseif (-not (Test-Path -LiteralPath $coreDaemonScript -PathType Leaf)) {
    $coreDaemonBlocker = 'SOVEREIGN_COMMANDER_CORE_DAEMON_SCRIPT_MISSING'
} elseif (-not (Test-Path -LiteralPath $canonicalNode -PathType Leaf)) {
    $coreDaemonBlocker = 'SOVEREIGN_COMMANDER_CORE_DAEMON_NODE_MISSING'
} else {
    $coreBefore = @(Get-StephanosCoreDaemonProcesses)
    $coreBeforeComplete = [bool]$script:coreProcessObservation.complete
    $coreHealthBefore = Get-StephanosCoreDaemonHealth
    # Multiple matching processes require independent lock/heartbeat custody
    # proof. Never force-terminate all matches and create another writer.
    if (-not $coreBeforeComplete -or -not $script:coreProcessObservation.complete) {
        $coreDaemonBlocker = 'SOVEREIGN_COMMANDER_CORE_DAEMON_PROCESS_INVENTORY_UNPROVEN'
    } elseif ($coreBefore.Count -gt 1) {
        $coreDaemonBlocker = 'SOVEREIGN_COMMANDER_CORE_DAEMON_CUSTODY_AMBIGUOUS'
    } elseif ($coreBefore.Count -eq 1 -and -not [bool]$coreHealthBefore.healthy) {
        # The sole matching process can be the original lock owner. A stale
        # heartbeat is not a terminal custody receipt or kill authorisation.
        # Keep it fenced for an independently proven owner repair.
        $coreDaemonBlocker = 'SOVEREIGN_COMMANDER_CORE_DAEMON_SINGLE_WRITER_UNVERIFIED'
    } elseif ($coreBefore.Count -eq 0) {
        if (-not $coreDaemonBlocker) {
            $coreDaemonStartRequested = $true
            $coreBootstrapMarkerName = 'STEPHANOS_CORE_BOOTSTRAP_SOVEREIGN_PARENT_PROVEN'
            $coreBootstrapMarkerPrevious = [Environment]::GetEnvironmentVariable($coreBootstrapMarkerName, 'Process')
            try {
                if ($authenticatedInBandParentProof) {
                    [Environment]::SetEnvironmentVariable($coreBootstrapMarkerName, '1', 'Process')
                }
                $quotedCoreDaemonScript = '"' + $coreDaemonScript.Replace('"', '\"') + '"'
                $coreStarted = Start-Process -FilePath $canonicalNode -ArgumentList @($quotedCoreDaemonScript) -WorkingDirectory $repoRoot -WindowStyle Hidden -PassThru
                $coreDaemonStartedPid = [int]$coreStarted.Id
                Start-Sleep -Milliseconds 500
            } catch {
                $coreDaemonBlocker = 'SOVEREIGN_COMMANDER_CORE_DAEMON_START_FAILED'
            } finally {
                if ($authenticatedInBandParentProof) {
                    [Environment]::SetEnvironmentVariable($coreBootstrapMarkerName, $coreBootstrapMarkerPrevious, 'Process')
                }
            }
        }
    }
    $coreAfter = @(Get-StephanosCoreDaemonProcesses)
    $coreAfterComplete = [bool]$script:coreProcessObservation.complete
    $coreHealthAfter = if ($coreDaemonStartRequested -or $coreDaemonRestartRequested) {
        Wait-StephanosCoreDaemonHealth
    } else {
        Get-StephanosCoreDaemonHealth
    }
    $coreDaemonProcessInventoryComplete = [bool]($coreAfterComplete -and $script:coreProcessObservation.complete)
    $coreDaemonProcessCount = if ($coreDaemonProcessInventoryComplete) { $coreAfter.Count } else { $null }
    $coreDaemonHeartbeatAgeSeconds = $coreHealthAfter.heartbeatAgeSeconds
    $coreDaemonHeartbeatFresh = [bool]$coreHealthAfter.heartbeatFresh
    $coreDaemonBusyGraceActive = [bool]$coreHealthAfter.busyGraceActive
    $coreDaemonFlywheelCycleAgeSeconds = $coreHealthAfter.flywheelCycleAgeSeconds
    $coreDaemonReadiness = [string]$coreHealthAfter.readiness
    $coreDaemonSourceHead = [string]$coreHealthAfter.sourceHead
    $coreDaemonOk = [bool]($coreAfter.Count -eq 1 -and $coreHealthAfter.healthy -and -not $coreDaemonBlocker)
    if (-not $coreDaemonOk -and -not $coreDaemonBlocker) {
        $coreDaemonBlocker = 'SOVEREIGN_COMMANDER_CORE_DAEMON_NOT_HEALTHY'
    }
}

# The Sovereign Relay accelerates cloud-chat transport but is not a Commander dependency.
# Scheduled GitHub polling, Tailnet access and optional third-party transports remain fallbacks.
if (-not (Test-Path -LiteralPath $relayDaemonScript -PathType Leaf)) {
    $relayDaemonBlocker = 'SOVEREIGN_RELAY_DAEMON_SCRIPT_MISSING'
} elseif (-not (Test-Path -LiteralPath $canonicalNode -PathType Leaf)) {
    $relayDaemonBlocker = 'SOVEREIGN_RELAY_DAEMON_NODE_MISSING'
} else {
    $relayBefore = @(Get-SovereignRelayDaemonProcesses)
    $relayHealthBefore = Get-SovereignRelayDaemonHealth
    # More than one matching relay can never satisfy the exact singleton proof.
    # Quiesce only these fixed-identity relay processes, then re-observe before
    # entering the existing absent/unhealthy recycle path reviewed below.
    if ($relayBefore.Count -gt 1) {
        $relayDaemonRestartRequested = $true
        try {
            foreach ($process in $relayBefore) {
                Stop-Process -Id ([int]$process.ProcessId) -Force -ErrorAction Stop
                $relayDaemonStoppedPidCount += 1
            }
            Start-Sleep -Milliseconds 300
            $relayBefore = @(Get-SovereignRelayDaemonProcesses)
            $relayHealthBefore = Get-SovereignRelayDaemonHealth
        } catch {
            $relayDaemonBlocker = 'SOVEREIGN_RELAY_DAEMON_STALE_RECYCLE_FAILED'
        }
    }
    if ($relayBefore.Count -eq 0 -or -not [bool]$relayHealthBefore.healthy) {
        if ($relayBefore.Count -gt 0) {
            $relayDaemonRestartRequested = $true
            try {
                foreach ($process in $relayBefore) {
                    Stop-Process -Id ([int]$process.ProcessId) -Force -ErrorAction Stop
                    $relayDaemonStoppedPidCount += 1
                }
                Start-Sleep -Milliseconds 300
            } catch {
                $relayDaemonBlocker = 'SOVEREIGN_RELAY_DAEMON_STALE_RECYCLE_FAILED'
            }
        }
        if (-not $relayDaemonBlocker) {
            $relayDaemonStartRequested = $true
            try {
                $quotedRelayDaemonScript = '"' + $relayDaemonScript.Replace('"', '\"') + '"'
                $relayStarted = Start-Process -FilePath $canonicalNode -ArgumentList @($quotedRelayDaemonScript) -WorkingDirectory $repoRoot -WindowStyle Hidden -PassThru
                $relayDaemonStartedPid = [int]$relayStarted.Id
            } catch {
                $relayDaemonBlocker = 'SOVEREIGN_RELAY_DAEMON_START_FAILED'
            }
        }
    }
    $relayReady = if ($relayDaemonBlocker) {
        [pscustomobject]@{ ready = $false; processes = @(Get-SovereignRelayDaemonProcesses); health = Get-SovereignRelayDaemonHealth }
    } else {
        Wait-SovereignRelayDaemonReady
    }
    $relayAfter = @($relayReady.processes)
    $relayHealthAfter = $relayReady.health
    $relayDaemonProcessCount = $relayAfter.Count
    $relayDaemonHeartbeatAgeSeconds = $relayHealthAfter.heartbeatAgeSeconds
    $relayDaemonSourceHead = [string]$relayHealthAfter.sourceHead
    $relayDaemonSourceHeadMatchesLive = [bool]$relayHealthAfter.sourceHeadMatchesLive
    $relayDaemonVerdict = [string]$relayHealthAfter.finalVerdict
    $relayDaemonHealthy = [bool]($relayReady.ready -and $relayAfter.Count -eq 1 -and $relayHealthAfter.healthy)
    if (-not $relayDaemonHealthy -and -not $relayDaemonBlocker) {
        $relayDaemonBlocker = if ($relayHealthAfter.blocker) { [string]$relayHealthAfter.blocker } else { 'SOVEREIGN_RELAY_DAEMON_NOT_HEALTHY' }
    }
}

if ($ok) {
    if ($RequireCapabilityVersion -or $startRequested) {
        $fleetGoalSupervisorSkipped = $true
        $fleetGoalSupervisorOk = $true
        $fleetGoalSupervisorVerdict = if ($RequireCapabilityVersion) {
            'SOVEREIGN_COMMANDER_FLEET_GOAL_SUPERVISOR_SKIPPED_CAPABILITY_PROBE'
        } else {
            'SOVEREIGN_COMMANDER_FLEET_GOAL_SUPERVISOR_SKIPPED_DAEMON_BOOTSTRAP'
        }
    } elseif (-not (Test-Path -LiteralPath $fleetSupervisorScript -PathType Leaf)) {
        $fleetGoalSupervisorBlocker = 'SOVEREIGN_COMMANDER_FLEET_GOAL_SUPERVISOR_SCRIPT_MISSING'
    } else {
        $fleetGoalSupervisorRequested = $true
        try {
            $fleetSupervisorOutput = @(
                & $canonicalNode $fleetSupervisorScript 2>&1 |
                    ForEach-Object { [string]$_ }
            )
            $fleetGoalSupervisorExitCode = [int]$LASTEXITCODE
            $fleetSupervisorLine = @(
                $fleetSupervisorOutput |
                    Where-Object { $_.StartsWith($fleetSupervisorMarker, [System.StringComparison]::Ordinal) }
            ) | Select-Object -Last 1
            if ($fleetSupervisorLine) {
                $fleetSupervisorJson = $fleetSupervisorLine.Substring($fleetSupervisorMarker.Length)
                $fleetSupervisorReceipt = $fleetSupervisorJson | ConvertFrom-Json
                $fleetGoalSupervisorVerdict = [string]$fleetSupervisorReceipt.finalVerdict
                $fleetGoalSupervisorBlocker = [string]$fleetSupervisorReceipt.blocker
                $fleetGoalSupervisorOk = [bool](
                    $fleetGoalSupervisorExitCode -eq 0 -and
                    $fleetSupervisorReceipt.ok -eq $true
                )
            } else {
                $fleetGoalSupervisorBlocker = 'SOVEREIGN_COMMANDER_FLEET_GOAL_SUPERVISOR_RECEIPT_MISSING'
            }
        } catch {
            $fleetGoalSupervisorBlocker = 'SOVEREIGN_COMMANDER_FLEET_GOAL_SUPERVISOR_EXECUTION_FAILED'
        }
    }
}

if ($vrGovernorOk) {
    $vrGovernorAdoption = Get-VrResourceGovernorAdoptionObservation -Process $vrGovernorAfter[0] -SourceBefore $vrGovernorSourceBefore -ProgressVerified $vrGovernorOk
}

$overallOk = [bool]($ok -and $vrGovernorOk -and $coreDaemonOk -and $fleetGoalSupervisorOk)
$overallBlocker = if (-not $ok) {
    $blocker
} elseif (-not $vrGovernorOk) {
    if ($vrGovernorBlocker) { $vrGovernorBlocker } else { 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BLOCKED' }
} elseif (-not $coreDaemonOk) {
    if ($coreDaemonBlocker) { $coreDaemonBlocker } else { 'SOVEREIGN_COMMANDER_CORE_DAEMON_BLOCKED' }
} elseif (-not $fleetGoalSupervisorOk) {
    if ($fleetGoalSupervisorBlocker) { $fleetGoalSupervisorBlocker } else { 'SOVEREIGN_COMMANDER_FLEET_GOAL_SUPERVISOR_FAILED' }
} else {
    ''
}

[pscustomobject]@{
    schemaVersion = 'stephanos.sovereign-commander-watchdog.v1'
    taskName = 'Stephanos Sovereign Commander'
    previousOwnerRetired = [bool]$retired
    handoffDisposition = $handoffDisposition
    residentIdentityProven = [bool]$residentProven
    residentHead = $(if ($residentProven) { [string]$healthAfter.handoff.Value.installed } else { '' })
    residentPid = $(if ($residentProven) { [int]$healthAfter.handoff.Value.pid } else { 0 })
    handoffTarget = $(if ($retired) { $retirement.target } else { '' })
    handoffCompleted = [bool]$handoffCompleted
    beforeProcessCount = $before.Count
    afterProcessCount = $after.Count
    healthyBefore = [bool]$healthyBefore
    healthyAfter = [bool]$healthyAfter
    requiredCapabilityVersion = $RequireCapabilityVersion
    capabilityVersionBefore = [string]$healthBefore.capabilityVersion
    capabilityVersionAfter = [string]$healthAfter.capabilityVersion
    continuousRepairSatisfiedBefore = [bool]$healthBefore.continuousRepairSatisfied
    continuousRepairSatisfiedAfter = [bool]$healthAfter.continuousRepairSatisfied
    staleCapabilityRecycleRequested = [bool]$staleCapabilityRecycleRequested
    staleContinuousRepairRecycleRequested = [bool]$staleContinuousRepairRecycleRequested
    authenticatedInBandParentProof = [bool]$authenticatedInBandParentProof
    stoppedPidCount = [int]$stoppedPidCount
    startRequested = $startRequested
    startedPid = $startedPid
    serverScript = $serverScript
    nodeExecutable = $canonicalNode
    tokenPath = $tokenPath
    port = $port
    daemonHealthy = [bool]$ok
    vrResourceGovernorHealthy = [bool]$vrGovernorOk
    vrResourceGovernorAdoption = $vrGovernorAdoption
    vrResourceGovernorStartRequested = [bool]$vrGovernorStartRequested
    vrResourceGovernorRestartRequested = [bool]$vrGovernorRestartRequested
    vrResourceGovernorStoppedPidCount = [int]$vrGovernorStoppedPidCount
    vrResourceGovernorStartedPid = [int]$vrGovernorStartedPid
    vrResourceGovernorProcessCount = [int]$vrGovernorProcessCount
    vrResourceGovernorBlocker = [string]$vrGovernorBlocker
    vrResourceGovernorRefusalStage = [string]$vrGovernorRefusalStage
    coreDaemonHealthy = [bool]$coreDaemonOk
    coreDaemonLifecycleSkipped = [bool]$SkipCoreDaemonLifecycle
    coreDaemonStartRequested = [bool]$coreDaemonStartRequested
    coreDaemonRestartRequested = [bool]$coreDaemonRestartRequested
    coreDaemonStartedPid = [int]$coreDaemonStartedPid
    coreDaemonStoppedPidCount = [int]$coreDaemonStoppedPidCount
    coreDaemonProcessCount = $coreDaemonProcessCount
    coreDaemonProcessInventoryComplete = [bool]$coreDaemonProcessInventoryComplete
    coreDaemonHeartbeatAgeSeconds = $coreDaemonHeartbeatAgeSeconds
    coreDaemonHeartbeatFresh = [bool]$coreDaemonHeartbeatFresh
    coreDaemonBusyGraceActive = [bool]$coreDaemonBusyGraceActive
    coreDaemonFlywheelCycleAgeSeconds = $coreDaemonFlywheelCycleAgeSeconds
    coreDaemonHeartbeatFreshSeconds = [int]$coreHeartbeatFreshSeconds
    coreDaemonBusyGraceSeconds = [int]$coreBusyGraceSeconds
    coreDaemonReadiness = [string]$coreDaemonReadiness
    coreDaemonSourceHead = [string]$coreDaemonSourceHead
    relayDaemonHealthy = [bool]$relayDaemonHealthy
    relayDaemonStartRequested = [bool]$relayDaemonStartRequested
    relayDaemonRestartRequested = [bool]$relayDaemonRestartRequested
    relayDaemonStartedPid = [int]$relayDaemonStartedPid
    relayDaemonStoppedPidCount = [int]$relayDaemonStoppedPidCount
    relayDaemonProcessCount = [int]$relayDaemonProcessCount
    relayDaemonHeartbeatAgeSeconds = $relayDaemonHeartbeatAgeSeconds
    relayDaemonSourceHead = [string]$relayDaemonSourceHead
    relayDaemonSourceHeadMatchesLive = [bool]$relayDaemonSourceHeadMatchesLive
    relayDaemonVerdict = [string]$relayDaemonVerdict
    relayDaemonBlocker = [string]$relayDaemonBlocker
    desktopCommanderCrossHealSkipped = [bool]$SkipDesktopCommanderCrossHeal
    desktopCommanderCrossHealRequested = [bool]$desktopCommanderCrossHealRequested
    desktopCommanderCrossHealOk = [bool]$desktopCommanderCrossHealOk
    desktopCommanderCrossHealBlocker = [string]$desktopCommanderCrossHealBlocker
    desktopCommanderRemoteProcessCount = [int]$desktopCommanderRemoteProcessCount
    relayDaemonRequiredForCommanderHealth = $false
    fallbackTransportsRetained = @('scheduled-github-mailbox', 'tailscale-private', 'optional-provider-tunnel', 'legacy-break-glass-remote-control')
    healthy = [bool]$overallOk
    fleetGoalSupervisorRequested = [bool]$fleetGoalSupervisorRequested
    fleetGoalSupervisorSkipped = [bool]$fleetGoalSupervisorSkipped
    fleetGoalSupervisorOk = [bool]$fleetGoalSupervisorOk
    fleetGoalSupervisorExitCode = $fleetGoalSupervisorExitCode
    fleetGoalSupervisorVerdict = $fleetGoalSupervisorVerdict
    fleetGoalSupervisorBlocker = $fleetGoalSupervisorBlocker
    canonicalGoalFabricOnly = $true
    sourceMutationDelegatedToMissionWorker = $true
    duplicateSchedulerAllowed = $false
    duplicateLeaseAllowed = $false
    blocker = $overallBlocker
    vendorMeterRequired = $false
    externalSaasRelayRequired = $false
    networkInstallAllowed = $false
    packageMutationAllowed = $false
    arbitraryExecutableAllowed = $false
    arbitraryShellAllowed = $false
    unrelatedProcessRestartAllowed = $false
    pcRestartAllowed = $false
    visiblePowerShellRequired = $false
    finalVerdict = if (-not $ok) {
        'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED'
    } elseif (-not $vrGovernorOk) {
        'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BLOCKED'
    } elseif (-not $coreDaemonOk) {
        'SOVEREIGN_COMMANDER_CORE_DAEMON_BLOCKED'
    } elseif (-not $fleetGoalSupervisorOk) {
        'SOVEREIGN_COMMANDER_FLEET_GOAL_SUPERVISION_BLOCKED'
    } else {
        'SOVEREIGN_COMMANDER_WATCHDOG_HEALTHY'
    }
} | ConvertTo-Json -Depth 5

if (-not $ok) { exit 2 }
if (-not $vrGovernorOk) { exit 4 }
if (-not $coreDaemonOk -and -not $SkipCoreDaemonLifecycle) { exit 5 }
if (-not $fleetGoalSupervisorOk) { exit 3 }
