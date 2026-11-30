[CmdletBinding(SupportsShouldProcess = $true)]
param([switch]$PassThru, [switch]$Verify)

$ErrorActionPreference = 'Stop'
$taskName = 'OpenClaw Gateway'
$repo = Join-Path $env:USERPROFILE 'Documents\GitHub\stephan-os'
$windows = Join-Path $repo 'scripts\windows'
$launcher = Join-Path $windows 'run-stephanos-scheduled-task-windowless.vbs'
$probe = Join-Path $windows 'probe-battle-bridge-recovery-mesh.ps1'
$gateway = Join-Path $env:USERPROFILE '.openclaw\gateway.cmd'

function Read-GatewayObservation {
    $snapshot = (& $probe -Mode Inspect | Out-String) | ConvertFrom-Json -ErrorAction Stop
    if ($null -eq $snapshot.openclawGateway.task) { throw 'Gateway task observation unavailable.' }
    return $snapshot.openclawGateway
}

if ($Verify) {
    $observation = Read-GatewayObservation
    if ($PassThru) { $observation } else { Write-Output "Status: $($observation.healthy)" }
    if ($observation.healthy -ne $true) { exit 1 }
    exit 0
}

if (!(Test-Path -LiteralPath $gateway -PathType Leaf) -or !(Test-Path -LiteralPath $launcher -PathType Leaf)) {
    throw 'Gateway installation or canonical launcher missing.'
}
if (!$PSCmdlet.ShouldProcess($taskName, 'Register the canonical windowless gateway action for the current user')) { return }

$user = [System.Security.Principal.WindowsIdentity]::GetCurrent()
# Enumerate the fixed root path. An inspection error must not look like an absent task.
$existing = @(Get-ScheduledTask -TaskPath '\' -ErrorAction Stop | Where-Object TaskName -eq $taskName)
if ($existing.Count -gt 1) { throw 'Ambiguous gateway task.' }
if ($existing.Count -eq 1) {
    $observation = Read-GatewayObservation
    if ($observation.task.present -ne $true) { throw 'Gateway task changed during inspection.' }
    if ($observation.task.actionCanonical -and $observation.task.authorityCanonical) {
        if ($PassThru) { $observation.task }
        return
    }
    $owner = $existing[0].Principal.UserId
    if ($owner -match '^S-1-') { $sid = [System.Security.Principal.SecurityIdentifier]::new($owner) }
    else { $sid = ([System.Security.Principal.NTAccount]::new($owner)).Translate([System.Security.Principal.SecurityIdentifier]) }
    if ($sid.Value -ne $user.User.Value) { throw 'Gateway task belongs to another user.' }
    $backup = Join-Path $env:TEMP ("openclaw-gateway-{0}.xml" -f [guid]::NewGuid())
    Export-ScheduledTask -TaskPath '\' -TaskName $taskName | Out-File -LiteralPath $backup -Encoding Unicode
    Write-Verbose "Previous task definition saved to $backup"
}
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\wscript.exe" -Argument ('//B //NoLogo "{0}" openclaw-gateway' -f $launcher)
$principal = New-ScheduledTaskPrincipal -UserId $user.User.Value -LogonType Interactive -RunLevel Limited
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user.Name
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskPath '\' -TaskName $taskName -Action $action -Principal $principal -Trigger $trigger -Settings $settings -Force:($existing.Count -eq 1) | Out-Null
$registered = (Read-GatewayObservation).task
if (!$registered.actionCanonical -or !$registered.authorityCanonical) {
    throw 'Registered gateway task did not pass the recovery mesh checks.'
}
if ($PassThru) { $registered } else { Write-Output "Registered ${taskName}." }
