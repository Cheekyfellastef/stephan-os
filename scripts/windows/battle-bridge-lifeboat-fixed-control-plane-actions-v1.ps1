[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('PROBE_BATTLE_BRIDGE', 'WAKE_CANONICAL_MAILBOX', 'WAKE_CANONICAL_RECOVERY_MESH', 'RECOVER_REMOTE_ACCESS_STACK')]
    [string]$Action,
    [switch]$AutomaticWakeCoalescing
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$schemaVersion = 'stephanos.openclaw-battle-bridge-recovery-executor.v1'
$provider = 'openclaw-standalone'
$wscriptExe = 'C:\Windows\System32\wscript.exe'
if (-not $env:USERPROFILE) { throw 'USERPROFILE is required.' }

$canonicalLauncher = Join-Path $env:USERPROFILE 'Documents\GitHub\stephan-os\scripts\windows\run-stephanos-scheduled-task-windowless.vbs'
$mailboxTask = 'Stephanos Battle Bridge GitHub Command Mailbox'
$recoveryMeshTask = 'Stephanos Battle Bridge Recovery Mesh'
$githubSyncTask = 'Stephanos Battle Bridge GitHub Sync'
$commanderWatchdogTask = 'Stephanos Commander Watchdog'
$workerWatchdogTask = 'Stephanos Mission Orchestrator Worker Watchdog'
$outboundBeaconTask = 'Stephanos Battle Bridge Outbound Health Beacon'
$backendTask = 'Stephanos Battle Bridge Backend'
$openClawGatewayTask = 'OpenClaw Gateway'


function Resolve-IdentitySid([string]$Identity) {
    if ([string]::IsNullOrWhiteSpace($Identity)) { return '' }
    try {
        if ($Identity -match '^S-\d-\d+(?:-\d+)+$') {
            return ([System.Security.Principal.SecurityIdentifier]::new($Identity)).Value
        }
        $account = [System.Security.Principal.NTAccount]::new($Identity)
        return $account.Translate([System.Security.Principal.SecurityIdentifier]).Value
    } catch {
        return ''
    }
}

$currentIdentity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
$currentUserSid = if ($null -ne $currentIdentity.User) { [string]$currentIdentity.User.Value } else { '' }
if ($currentUserSid -notmatch '^S-\d-\d+(?:-\d+)+$') { throw 'Current Windows user SID is invalid.' }

function Get-FixedTaskSpec([string]$TaskName) {
    if ($TaskName -eq $mailboxTask) {
        return [pscustomobject]@{ taskName = $mailboxTask; expectedExecute = $wscriptExe; expectedArguments = ('//B //NoLogo "{0}" github-command-mailbox' -f $canonicalLauncher) }
    }
    if ($TaskName -eq $recoveryMeshTask) {
        return [pscustomobject]@{ taskName = $recoveryMeshTask; expectedExecute = $wscriptExe; expectedArguments = ('//B //NoLogo "{0}" recovery-mesh' -f $canonicalLauncher) }
    }
    if ($TaskName -eq $githubSyncTask) {
        return [pscustomobject]@{ taskName = $githubSyncTask; expectedExecute = $wscriptExe; expectedArguments = ('//B //NoLogo "{0}" github-sync' -f $canonicalLauncher) }
    }
    if ($TaskName -eq $commanderWatchdogTask) {
        return [pscustomobject]@{ taskName = $commanderWatchdogTask; expectedExecute = $wscriptExe; expectedArguments = ('//B //NoLogo "{0}" desktop-commander-watchdog' -f $canonicalLauncher) }
    }
    if ($TaskName -eq $workerWatchdogTask) {
        return [pscustomobject]@{ taskName = $workerWatchdogTask; expectedExecute = $wscriptExe; expectedArguments = ('//B //NoLogo "{0}" worker-watchdog' -f $canonicalLauncher) }
    }
    if ($TaskName -eq $outboundBeaconTask) {
        return [pscustomobject]@{ taskName = $outboundBeaconTask; expectedExecute = $wscriptExe; expectedArguments = ('//B //NoLogo "{0}" outbound-health-beacon' -f $canonicalLauncher) }
    }
    if ($TaskName -eq $backendTask) {
        return [pscustomobject]@{ taskName = $backendTask; expectedExecute = $wscriptExe; expectedArguments = ('//B //NoLogo "{0}" backend' -f $canonicalLauncher) }
    }
    if ($TaskName -eq $openClawGatewayTask) {
        return [pscustomobject]@{ taskName = $openClawGatewayTask; expectedExecute = $wscriptExe; expectedArguments = ('//B //NoLogo "{0}" openclaw-gateway' -f $canonicalLauncher) }
    }
    throw 'Only canonical fixed Battle Bridge tasks are supported.'
}

function Get-TaskSnapshot([string]$TaskName) {
    $spec = Get-FixedTaskSpec -TaskName $TaskName
    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($null -eq $task) {
        return [pscustomobject]@{
            taskName = $TaskName
            present = $false
            state = 'MISSING'
            actionIdentityValid = $false
            authorityIdentityValid = $false
            actionCount = 0
            lastTaskResult = $null
            lastRunTimeUtc = $null
        }
    }

    $actions = @($task.Actions)
    $identityValid = $false
    if ($actions.Count -eq 1) {
        $execute = [string]$actions[0].Execute
        $arguments = [string]$actions[0].Arguments
        $identityValid = $execute.Equals([string]$spec.expectedExecute, [System.StringComparison]::OrdinalIgnoreCase) -and ($arguments -ceq [string]$spec.expectedArguments)
    }

    $taskPrincipalSid = Resolve-IdentitySid ([string]$task.Principal.UserId)
    $expectedLogonType = if ($TaskName -eq $recoveryMeshTask -or $TaskName -eq $commanderWatchdogTask) { 'S4U' } else { 'Interactive' }
    $authorityIdentityValid = [bool](
        [string]$task.TaskPath -eq '\' -and
        $taskPrincipalSid -eq $currentUserSid -and
        [string]$task.Principal.LogonType -eq $expectedLogonType -and
        [string]$task.Principal.RunLevel -eq 'Limited' -and
        [string]$task.Settings.MultipleInstances -eq 'IgnoreNew' -and
        $task.Settings.Enabled -eq $true
    )

    $info = Get-ScheduledTaskInfo -TaskName $TaskName -ErrorAction SilentlyContinue
    $lastRun = $null
    $lastResult = $null
    if ($null -ne $info) {
        $lastResult = [int64]$info.LastTaskResult
        if ($info.LastRunTime -and $info.LastRunTime -gt [datetime]::MinValue) {
            $lastRun = $info.LastRunTime.ToUniversalTime().ToString('o')
        }
    }

    return [pscustomobject]@{
        taskName = $TaskName
        present = $true
        state = [string]$task.State
        actionIdentityValid = [bool]$identityValid
        authorityIdentityValid = [bool]$authorityIdentityValid
        actionCount = $actions.Count
        lastTaskResult = $lastResult
        lastRunTimeUtc = $lastRun
    }
}

function Test-LocalTcpPort([int]$Port) {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        $async = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $async.AsyncWaitHandle.WaitOne(500)) { return $false }
        $client.EndConnect($async)
        return $true
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

# Only suppress a duplicate automatic wake shortly after a successful protected
# starter, including fresh fixed listener-to-process proof. Any uncertainty
# preserves the existing fixed wake; explicit recovery never coalesces.
function Read-AutoWakeBoundedFile([string]$Path, [int]$MaximumBytes) {
    $item = Get-Item -LiteralPath $Path -ErrorAction Stop
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or
        $item.Length -lt 1 -or $item.Length -gt $MaximumBytes) { throw 'AUTO_WAKE_FILE_UNPROVEN' }
    $value = Get-Content -LiteralPath $Path -Raw -ErrorAction Stop
    if ([Text.Encoding]::UTF8.GetByteCount($value) -gt $MaximumBytes) { throw 'AUTO_WAKE_FILE_TOO_LARGE' }
    return $value
}

function Read-AutoWakeCurrentHead {
    # Optional loose-ref observation. Missing/packed refs, detached HEAD, or
    # disagreement decline coalescing. No Git execution or source mutation.
    $gitRoot = Join-Path $env:USERPROFILE 'Documents\GitHub\stephan-os\.git'
    $headRef = (Read-AutoWakeBoundedFile (Join-Path $gitRoot 'HEAD') 128).Trim()
    $head = (Read-AutoWakeBoundedFile (Join-Path $gitRoot 'refs\heads\main') 128).Trim()
    $remote = (Read-AutoWakeBoundedFile (Join-Path $gitRoot 'refs\remotes\origin\main') 128).Trim()
    if ($headRef -cne 'ref: refs/heads/main' -or $head -cnotmatch '^[a-f0-9]{40}$' -or $head -cne $remote) {
        throw 'AUTO_WAKE_HEAD_UNPROVEN'
    }
    return $head
}

# Same fixed executable/command line and birth conversion as the canonical
# starter. Do not dot-source the starter, which owns actual start effects.
function Test-CanonicalBackendCommandLine {
    param([string]$CommandLine)
    $commandLine = (([string]$CommandLine -replace '\s+', ' ').Trim())
    $expectedCommands = @(
        "`"$canonicalNode`" --input-type=module --eval `"$canonicalBootstrapEval`"",
        "$canonicalNode --input-type=module --eval `"$canonicalBootstrapEval`""
    )
    foreach ($expectedCommand in $expectedCommands) {
        if ([string]::Equals($commandLine, $expectedCommand, [System.StringComparison]::OrdinalIgnoreCase)) {
            return $true
        }
    }
    return $false
}

function Convert-ProcessCreationDateToUtcText {
    param([object]$CreationDate)
    if ($CreationDate -is [DateTime]) {
        return ([DateTime]$CreationDate).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    }
    if ($CreationDate -is [DateTimeOffset]) {
        return ([DateTimeOffset]$CreationDate).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    }
    $creationText = [string]$CreationDate
    if ([string]::IsNullOrWhiteSpace($creationText)) { throw 'BACKEND_LISTENER_CREATION_TIME_MISSING' }
    return [System.Management.ManagementDateTimeConverter]::ToDateTime($creationText).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
}

function Get-AutoWakeProcessIdentity([int]$ProcessId) {
    if ($ProcessId -le 0) { return $null }
    $connections = @(Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction Stop)
    $processIds = @($connections | Select-Object -ExpandProperty OwningProcess -Unique)
    if ($processIds.Count -ne 1 -or [int]$processIds[0] -ne $ProcessId) { return $null }
    $processes = @(Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction Stop)
    if ($processes.Count -ne 1 -or [int]$processes[0].ProcessId -ne $ProcessId) { return $null }
    $process = $processes[0]
    $canonicalNode = 'C:\Program Files\nodejs\node.exe'
    $canonicalBootstrapEval = "import('data:text/javascript;base64,'+process.env.STEPHANOS_BACKEND_BOOTSTRAP_BASE64)"
    $executable = [IO.Path]::GetFullPath([string]$process.ExecutablePath)
    if (-not [string]::Equals($executable, $canonicalNode, [StringComparison]::OrdinalIgnoreCase) -or
        -not (Test-CanonicalBackendCommandLine -CommandLine ([string]$process.CommandLine))) { return $null }
    return [pscustomobject]@{
        pid = $ProcessId
        creationUtc = Convert-ProcessCreationDateToUtcText -CreationDate $process.CreationDate
        executable = $executable
        listenerOwnershipVerified = $true
    }
}

function Test-RecentBackendWakeEvidence {
    param($Task, $Receipt, $Process, $Health, [string]$Head, [DateTimeOffset]$Now)
    try {
        if ($Task.taskName -cne 'Stephanos Battle Bridge Backend' -or
            $Task.present -ne $true -or $Task.actionIdentityValid -ne $true -or
            $Task.authorityIdentityValid -ne $true -or $Task.state -cne 'Ready' -or
            $null -eq $Task.lastTaskResult -or [int64]$Task.lastTaskResult -ne 0 -or
            $Head -cnotmatch '^[a-f0-9]{40}$') { return $false }
        $runUtc = [DateTimeOffset]::Parse([string]$Task.lastRunTimeUtc, [Globalization.CultureInfo]::InvariantCulture)
        $proofUtc = [DateTimeOffset]::Parse([string]$Receipt.timestampUtc, [Globalization.CultureInfo]::InvariantCulture)
        # Receipt is written before the starter's final listener/health recheck.
        if ($runUtc -gt $Now -or $proofUtc -lt $runUtc -or $proofUtc -gt $Now -or
            ($Now - $runUtc).TotalSeconds -gt 45 -or ($Now - $proofUtc).TotalSeconds -gt 45) { return $false }
        if ($Receipt.schemaVersion -cne 'stephanos.backend-runtime.v1' -or
            $Receipt.taskName -cne 'Stephanos Battle Bridge Backend' -or
            $Receipt.branch -cne 'main' -or $Receipt.headSha -cne $Head -or
            $Receipt.healthUrl -cne 'loopback-backend-health' -or
            $Receipt.exactHeadProofOk -isnot [bool] -or -not $Receipt.exactHeadProofOk -or
            $Receipt.sourceWorktreeClean -isnot [bool] -or -not $Receipt.sourceWorktreeClean -or
            $Receipt.arbitraryShellAllowed -isnot [bool] -or $Receipt.arbitraryShellAllowed -or
            $Receipt.sourceMutationAllowed -isnot [bool] -or $Receipt.sourceMutationAllowed -or
            $null -eq $Process -or $Process.listenerOwnershipVerified -isnot [bool] -or -not $Process.listenerOwnershipVerified -or
            [int]$Receipt.pid -le 0 -or [int]$Receipt.pid -ne [int]$Process.pid -or
            $Receipt.processStartTimeUtc -cne $Process.creationUtc -or
            -not [string]::Equals([string]$Process.executable, 'C:\Program Files\nodejs\node.exe', [StringComparison]::OrdinalIgnoreCase)) { return $false }
        if ([DateTimeOffset]::Parse([string]$Receipt.processStartTimeUtc, [Globalization.CultureInfo]::InvariantCulture) -gt $proofUtc) { return $false }
        $identity = $Health.backendIdentity
        return [bool]($Health.httpStatus -eq 200 -and $Health.ok -is [bool] -and $Health.ok -and
            $Health.service -ceq 'stephanos-server' -and $Health.schemaVersion -ceq 'stephanos.backend-health.v1' -and
            $identity.schemaVersion -ceq 'stephanos.backend-runtime-identity.v1' -and
            $identity.runtimeId -ceq 'stephanos-battle-bridge-backend' -and $identity.sourceHead -ceq $Head)
    } catch { return $false }
}

function Test-BackendAutomaticWakeCoalescing($Before) {
    try {
        if ($null -eq $Before.lastTaskResult -or [int64]$Before.lastTaskResult -ne 0) { return $false }
        $now = [DateTimeOffset]::UtcNow
        $runUtc = [DateTimeOffset]::Parse([string]$Before.lastRunTimeUtc, [Globalization.CultureInfo]::InvariantCulture)
        if ($runUtc -gt $now -or ($now - $runUtc).TotalSeconds -gt 45) { return $false }
        $receiptPath = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\status\stephanos-backend-runtime.json'
        $head = Read-AutoWakeCurrentHead
        $receiptText = Read-AutoWakeBoundedFile $receiptPath 16384
        $receipt = $receiptText | ConvertFrom-Json -ErrorAction Stop
        $proofUtc = [DateTimeOffset]::Parse([string]$receipt.timestampUtc, [Globalization.CultureInfo]::InvariantCulture)
        if ($proofUtc -lt $runUtc -or $proofUtc -gt $now -or ($now - $proofUtc).TotalSeconds -gt 45) { return $false }
        if ($receipt.schemaVersion -cne 'stephanos.backend-runtime.v1' -or $receipt.headSha -cne $head -or
            [int]$receipt.pid -le 0) { return $false }
        $process = Get-AutoWakeProcessIdentity ([int]$receipt.pid)
        if ($null -eq $process) { return $false }
        $response = Invoke-WebRequest -Uri 'http://127.0.0.1:8787/api/health' -UseBasicParsing -TimeoutSec 2 -MaximumRedirection 0 -ErrorAction Stop
        if ($response.Content.Length -gt 65536) { return $false }
        $health = $response.Content | ConvertFrom-Json -ErrorAction Stop
        $health | Add-Member -NotePropertyName httpStatus -NotePropertyValue ([int]$response.StatusCode) -ErrorAction Stop
        $after = Get-TaskSnapshot -TaskName $backendTask
        if ($after.lastRunTimeUtc -cne $Before.lastRunTimeUtc -or $after.lastTaskResult -ne $Before.lastTaskResult -or
            (Read-AutoWakeCurrentHead) -cne $head -or
            (Read-AutoWakeBoundedFile $receiptPath 16384) -cne $receiptText) { return $false }
        $processAfter = Get-AutoWakeProcessIdentity ([int]$receipt.pid)
        if ($null -eq $processAfter -or $processAfter.pid -ne $process.pid -or $processAfter.creationUtc -cne $process.creationUtc -or
            $processAfter.executable -ine $process.executable) { return $false }
        return (Test-RecentBackendWakeEvidence $after $receipt $processAfter $health $head ([DateTimeOffset]::UtcNow))
    } catch { return $false }
}

function Invoke-FixedWake([string]$TaskName) {
    $before = Get-TaskSnapshot -TaskName $TaskName
    if (-not $before.present) {
        return [pscustomobject]@{
            ok = $false
            blocker = 'CANONICAL_TASK_MISSING'
            before = $before
            after = $before
            startRequested = $false
        }
    }
    if (-not $before.actionIdentityValid) {
        return [pscustomobject]@{
            ok = $false
            blocker = 'CANONICAL_TASK_ACTION_IDENTITY_INVALID'
            before = $before
            after = $before
            startRequested = $false
        }
    }
    if (-not $before.authorityIdentityValid) {
        return [pscustomobject]@{
            ok = $false
            blocker = 'CANONICAL_TASK_AUTHORITY_IDENTITY_INVALID'
            before = $before
            after = $before
            startRequested = $false
        }
    }
    if ($AutomaticWakeCoalescing -and $Action -ceq 'RECOVER_REMOTE_ACCESS_STACK' -and
        $TaskName -ceq $backendTask -and [string]$before.state -ceq 'Ready' -and
        (Test-BackendAutomaticWakeCoalescing $before)) {
        return [pscustomobject]@{
            ok = $true
            blocker = ''
            before = $before
            after = $before
            startRequested = $false
            backendWakeCoalesced = $true
            listenerOwnershipVerified = $true
        }
    }
    if ([string]$before.state -ceq 'Running') {
        return [pscustomobject]@{
            ok = $true
            blocker = ''
            before = $before
            after = $before
            startRequested = $false
        }
    }

    Start-ScheduledTask -TaskName $TaskName
    Start-Sleep -Milliseconds 500
    $after = Get-TaskSnapshot -TaskName $TaskName
    return [pscustomobject]@{
        ok = $true
        blocker = ''
        before = $before
        after = $after
        startRequested = $true
    }
}

function Invoke-RemoteAccessStackRecovery {
    # GitHub Sync is intentionally observation-only here because its fixed
    # executor may fast-forward canonical main. This recovery action carries
    # zero source-mutation authority and must never start that task.
    $taskNames = @(
        $recoveryMeshTask,
        $mailboxTask,
        $commanderWatchdogTask,
        $workerWatchdogTask,
        $outboundBeaconTask,
        $backendTask,
        $openClawGatewayTask
    )
    $results = [ordered]@{}
    foreach ($taskName in $taskNames) {
        $key = switch ($taskName) {
            $githubSyncTask { 'githubSync' }
            $recoveryMeshTask { 'recoveryMesh' }
            $mailboxTask { 'mailbox' }
            $commanderWatchdogTask { 'commanderWatchdog' }
            $workerWatchdogTask { 'workerWatchdog' }
            $outboundBeaconTask { 'outboundHealthBeacon' }
            $backendTask { 'backend' }
            $openClawGatewayTask { 'openClawGateway' }
        }
        try {
            $results[$key] = Invoke-FixedWake -TaskName $taskName
        } catch {
            $results[$key] = [pscustomobject]@{
                ok = $false
                blocker = 'CANONICAL_TASK_WAKE_FAILED'
                before = Get-TaskSnapshot -TaskName $taskName
                after = Get-TaskSnapshot -TaskName $taskName
                startRequested = $false
            }
        }
    }

    $criticalHealthy = [bool]$results.recoveryMesh.ok
    $anyStarted = @($results.Values | Where-Object { $_.startRequested }).Count -gt 0
    return [pscustomobject]@{
        ok = $criticalHealthy
        blocker = if ($criticalHealthy) { '' } else { 'REMOTE_ACCESS_CRITICAL_TASK_NOT_RECOVERABLE' }
        components = [pscustomobject]$results
        githubSyncObservation = Get-TaskSnapshot -TaskName $githubSyncTask
        githubSyncStartAllowed = $false
        startRequested = [bool]$anyStarted
        criticalTasks = @('recoveryMesh')
        bestEffortTasks = @('mailbox','commanderWatchdog','workerWatchdog','outboundHealthBeacon','backend','openClawGateway')
        remoteChatTransportReauthenticationClaimed = $false
        physicalPowerRecoveryClaimed = $false
    }
}

$mailboxBefore = Get-TaskSnapshot -TaskName $mailboxTask
$meshBefore = Get-TaskSnapshot -TaskName $recoveryMeshTask
$remoteAccessBefore = [pscustomobject]@{
    githubSync = Get-TaskSnapshot -TaskName $githubSyncTask
    commanderWatchdog = Get-TaskSnapshot -TaskName $commanderWatchdogTask
    workerWatchdog = Get-TaskSnapshot -TaskName $workerWatchdogTask
    outboundHealthBeacon = Get-TaskSnapshot -TaskName $outboundBeaconTask
    backend = Get-TaskSnapshot -TaskName $backendTask
    openClawGateway = Get-TaskSnapshot -TaskName $openClawGatewayTask
}
$wake = $null

switch ($Action) {
    'WAKE_CANONICAL_MAILBOX' {
        $wake = Invoke-FixedWake -TaskName $mailboxTask
    }
    'WAKE_CANONICAL_RECOVERY_MESH' {
        $wake = Invoke-FixedWake -TaskName $recoveryMeshTask
    }
    'RECOVER_REMOTE_ACCESS_STACK' {
        $wake = Invoke-RemoteAccessStackRecovery
    }
    'PROBE_BATTLE_BRIDGE' {
        $wake = [pscustomobject]@{ ok = $true; blocker = ''; before = $null; after = $null; startRequested = $false }
    }
}

$mailboxAfter = Get-TaskSnapshot -TaskName $mailboxTask
$meshAfter = Get-TaskSnapshot -TaskName $recoveryMeshTask
$remoteAccessAfter = [pscustomobject]@{
    githubSync = Get-TaskSnapshot -TaskName $githubSyncTask
    commanderWatchdog = Get-TaskSnapshot -TaskName $commanderWatchdogTask
    workerWatchdog = Get-TaskSnapshot -TaskName $workerWatchdogTask
    outboundHealthBeacon = Get-TaskSnapshot -TaskName $outboundBeaconTask
    backend = Get-TaskSnapshot -TaskName $backendTask
    openClawGateway = Get-TaskSnapshot -TaskName $openClawGatewayTask
}
$ok = [bool]$wake.ok
$verdict = if (-not $ok) {
    'OPENCLAW_BATTLE_BRIDGE_RECOVERY_BLOCKED'
} elseif ($Action -eq 'PROBE_BATTLE_BRIDGE') {
    'OPENCLAW_BATTLE_BRIDGE_PROBE_COMPLETE'
} elseif ($Action -eq 'RECOVER_REMOTE_ACCESS_STACK') {
    'BATTLE_BRIDGE_REMOTE_ACCESS_RECOVERY_DISPATCHED'
} else {
    'OPENCLAW_BATTLE_BRIDGE_WAKE_DISPATCHED'
}

[pscustomobject]@{
    schemaVersion = $schemaVersion
    provider = $provider
    action = $Action
    ok = $ok
    blocker = [string]$wake.blocker
    checkoutIndependentExecutor = $true
    openClawGatewayRequired = $false
    canonicalLauncherPath = $canonicalLauncher
    canonicalLauncherPresent = [bool](Test-Path -LiteralPath $canonicalLauncher -PathType Leaf)
    mailbox = [pscustomobject]@{ before = $mailboxBefore; after = $mailboxAfter }
    recoveryMesh = [pscustomobject]@{ before = $meshBefore; after = $meshAfter }
    remoteAccessStack = [pscustomobject]@{
        before = $remoteAccessBefore
        after = $remoteAccessAfter
        recovery = if ($Action -eq 'RECOVER_REMOTE_ACCESS_STACK') { $wake } else { $null }
    }
    startRequested = [bool]$wake.startRequested
    ports = [pscustomobject]@{
        ui4173 = [bool](Test-LocalTcpPort -Port 4173)
        backend8787 = [bool](Test-LocalTcpPort -Port 8787)
        openClaw18789 = [bool](Test-LocalTcpPort -Port 18789)
    }
    freshPostActionProofRequired = $true
    arbitraryShellAllowed = $false
    callerSelectedExecutableAllowed = $false
    callerSelectedPathAllowed = $false
    callerSelectedUrlAllowed = $false
    callerSelectedTaskAllowed = $false
    gitMutationAllowed = $false
    sourceMutationAllowed = $false
    mergeAllowed = $false
    deploymentAllowed = $false
    pcRestartAllowed = $false
    remoteChatTransportReauthenticationClaimed = $false
    physicalPowerRecoveryClaimed = $false
    finalVerdict = $verdict
} | ConvertTo-Json -Depth 8

if (-not $ok) { exit 1 }
