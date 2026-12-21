# Local task-definition transformer for the existing boot installer. Dot-source
# from the approved installer only. No task is written, run or stopped here.
Set-StrictMode -Version Latest
function Get-SovereignBootActionHoldV1 {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Slot,
        [Parameter(Mandatory)][object[]]$Actions,
        [Parameter(Mandatory)][string]$CanonicalRoot,
        [Parameter(Mandatory)][string]$CanonicalLauncher,
        [Parameter(Mandatory)][string]$OpenClawRoot
    )
    if ($Actions.Count -ne 1) { return 'TASK_IDENTITY_UNPROVEN' }
    $action = $Actions[0]
    $expected = '//B //NoLogo "' + $CanonicalLauncher + '" ' + $Slot
    $fixedAction = $action.Execute -ieq 'C:\Windows\System32\wscript.exe' -and
        $action.Arguments -ceq $expected
    if ($fixedAction -and [string]::IsNullOrEmpty($action.WorkingDirectory)) { return '' }

    # Known registrations are diagnostic only, never admitted. Preserve the owner,
    # original task and working directory until its protected installer migrates it.
    if ($Slot -ceq 'openclaw-gateway' -and $fixedAction -and $action.WorkingDirectory -ieq $OpenClawRoot) {
        return 'OPENCLAW_WORKING_DIRECTORY_MIGRATION_REQUIRED'
    }
    $exactFrontendRepair = '"' + (Join-Path $CanonicalRoot 'scripts\sovereign-commander-ui-4173-repair.mjs') + '"'
    if ($Slot -ceq 'frontend' -and $action.Execute -ieq 'C:\Program Files\nodejs\node.exe' -and
        $action.Arguments -ceq $exactFrontendRepair -and $action.WorkingDirectory -ieq $CanonicalRoot) {
        return 'FRONTEND_PROTECTED_INSTALLER_MIGRATION_REQUIRED'
    }
    return 'TASK_IDENTITY_UNPROVEN'
}
function Get-SovereignBootProposalV1 {
    [CmdletBinding()]
    param()
    $ErrorActionPreference = 'Stop'
    $root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
    $canonical = Join-Path $env:USERPROFILE 'Documents\GitHub\stephan-os'
    if ($root -ine $canonical) { throw 'NON_CANONICAL_CHECKOUT' }
    $launcher = Join-Path $root 'scripts\windows\run-stephanos-scheduled-task-windowless.vbs'
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    if ($sid.Value -notmatch '^S-1-5-21-') { throw 'OPERATOR_REQUIRED' }
    $slots = [ordered]@{
        'OpenClaw Gateway' = 'openclaw-gateway'
        'Stephanos Battle Bridge Backend' = 'backend'
        'Stephanos Battle Bridge Frontend' = 'frontend'
        'Stephanos Sovereign Commander' = 'sovereign-commander-watchdog'
        'Stephanos Battle Bridge GitHub Command Mailbox' = 'github-command-mailbox'
        'Stephanos Battle Bridge Outbound Health Beacon' = 'outbound-health-beacon'
    }
    $result = @()
    foreach ($name in $slots.Keys) {
        $task = Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction Stop
        if (@($task).Count -ne 1 -or $task.TaskName -cne $name -or
            $task.TaskPath -ne '\' -or $task.Settings.Enabled -ne $true -or
            [string]$task.Settings.MultipleInstances -ne 'IgnoreNew' -or
            [string]$task.Principal.RunLevel -ne 'Limited' -or
            [string]$task.Principal.LogonType -notin @('Interactive','S4U')) {
            throw ('TASK_IDENTITY_UNPROVEN:' + $name)
        }
        $owner = [string]$task.Principal.UserId
        if ($owner -ne $sid.Value) {
            $owner = ([Security.Principal.NTAccount]::new($owner)).Translate([Security.Principal.SecurityIdentifier]).Value
        }
        if ($owner -ne $sid.Value) { throw 'FOREIGN_TASK_OWNER' }
        $actionHold = Get-SovereignBootActionHoldV1 -Slot $slots[$name] -Actions @($task.Actions) `
            -CanonicalRoot $root -CanonicalLauncher $launcher -OpenClawRoot (Join-Path $env:USERPROFILE '.openclaw')
        if ($actionHold) { throw ($actionHold + ':' + $name) }
        $triggers = @($task.Triggers)
        $boot = @($triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskBootTrigger' })
        if ($boot.Count -gt 1 -or ($boot.Count -eq 1 -and $boot[0].Enabled -ne $true)) {
            throw 'BOOT_TRIGGER_CONFLICT'
        }
        if ($boot.Count -eq 0) {
            $trigger = New-ScheduledTaskTrigger -AtStartup
            $trigger.Delay = 'PT30S'
            $triggers += $trigger
        }
        # Keep all previous triggers, actions and settings. The installer must
        # separately verify the real token and probe the network in session 0.
        $result += [pscustomobject]@{
            TaskName = $name
            Slot = $slots[$name]
            Principal = New-ScheduledTaskPrincipal -UserId $sid.Value -LogonType S4U -RunLevel Limited
            Triggers = $triggers
            ChangeRequired = ($boot.Count -eq 0 -or [string]$task.Principal.LogonType -ne 'S4U')
        }
    }
    return $result
}
