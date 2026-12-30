# Local task-definition transformer for the existing boot installer. Dot-source
# from the approved installer only. No task is written, run or stopped here.
Set-StrictMode -Version Latest
function Get-SovereignBootActionHoldV1 {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Slot,
        [Parameter(Mandatory)][AllowEmptyCollection()][object[]]$Actions,
        [Parameter(Mandatory)][string]$CanonicalRoot,
        [Parameter(Mandatory)][string]$CanonicalLauncher,
        [Parameter(Mandatory)][string]$OpenClawRoot
    )
    if ($Actions.Count -ne 1 -or $null -eq $Actions[0]) { return 'TASK_IDENTITY_UNPROVEN' }
    $action = $Actions[0]
    $expected = '//B //NoLogo "' + $CanonicalLauncher + '" ' + $Slot
    $fixedAction = $action.Execute -ieq 'C:\Windows\System32\wscript.exe' -and
        $action.Arguments -ceq $expected
    if ($fixedAction -and [string]::IsNullOrEmpty($action.WorkingDirectory)) { return '' }

    # Keep known registrations separate from generic launchers. Preserve the owner,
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
# Parse the proposed XML through the local Windows scheduler itself. This
# creates only an in-memory definition, never a task registration or process.
function Assert-SovereignBootDefinitionV1 {
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$CandidateXml,
          [Parameter(Mandatory)][string]$ExpectedSid,
          [Parameter(Mandatory)][object]$ExpectedAction,
          [Parameter(Mandatory)][int]$ExpectedTriggerCount)
    $service = New-Object -ComObject 'Schedule.Service' -ErrorAction Stop
    $definition = $null
    try {
        $service.Connect()
        $definition = $service.NewTask(0)
        $definition.XmlText = $CandidateXml
        # TASK_LOGON_S4U, TASK_RUNLEVEL_LUA, TASK_INSTANCES_IGNORE_NEW.
        $resolved = [string]$definition.Principal.UserId
        if ($resolved -ne $ExpectedSid) {
            $resolved = ([Security.Principal.NTAccount]::new($resolved)).Translate([Security.Principal.SecurityIdentifier]).Value
        }
        if ($resolved -cne $ExpectedSid) { throw 'NATIVE_TASK_SID_MISMATCH' }
        if ($definition.Principal.LogonType -ne 2) { throw 'NATIVE_TASK_LOGON_MISMATCH' }
        if ($definition.Principal.RunLevel -ne 0) { throw 'NATIVE_TASK_LEVEL_MISMATCH' }
        if (!$definition.Settings.Enabled) { throw 'NATIVE_TASK_DISABLED' }
        if ($definition.Settings.MultipleInstances -ne 2) { throw 'NATIVE_TASK_INSTANCE_MISMATCH' }
        if ($definition.Actions.Count -ne 1) { throw 'NATIVE_TASK_ACTION_COUNT' }
        if ($definition.Triggers.Count -ne $ExpectedTriggerCount) { throw 'NATIVE_TASK_TRIGGER_COUNT' }
        $exec = $definition.Actions.Item(1)
        if ($exec.Type -ne 0 -or $exec.Path -cne $ExpectedAction.Execute -or
            $exec.Arguments -cne $ExpectedAction.Arguments -or
            [string]$exec.WorkingDirectory -cne [string]$ExpectedAction.WorkingDirectory) {
            throw 'NATIVE_TASK_ACTION_MISMATCH'
        }
        $boots = 0
        for ($i=1; $i -le $definition.Triggers.Count; $i++) {
            $trigger = $definition.Triggers.Item($i)
            if ($trigger.Type -eq 8) {
                if (!$trigger.Enabled) { throw 'NATIVE_BOOT_TRIGGER_DISABLED' }
                $boots++
            }
        }
        if ($boots -ne 1) { throw 'NATIVE_BOOT_TRIGGER_REQUIRED' }
    } finally {
        if ($null -ne $definition) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($definition) }
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($service)
    }
}

function Get-SovereignBootInventoryV1 {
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
        if ($actionHold -eq 'TASK_IDENTITY_UNPROVEN') { throw ($actionHold + ':' + $name) }
        # Capture the original registration only in memory for the protected installer.
        # A known alternate action is never silently replaced with the generic launcher.
        $original = Export-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction Stop
        [xml]$document = $original
        $ns = [Xml.XmlNamespaceManager]::new($document.NameTable)
        $ns.AddNamespace('t','http://schemas.microsoft.com/windows/2004/02/mit/task')
        # Require the same enabled, non-overlapping task at export time.
        # Absent settings use the Task Scheduler schema defaults.
        $settings = $document.SelectNodes('/t:Task/t:Settings',$ns)
        $enabled = $document.SelectNodes('/t:Task/t:Settings/t:Enabled',$ns)
        $instances = $document.SelectNodes('/t:Task/t:Settings/t:MultipleInstancesPolicy',$ns)
        if ($settings.Count -gt 1 -or $enabled.Count -gt 1 -or $instances.Count -gt 1 -or
            ($enabled.Count -eq 1 -and $enabled[0].InnerText -cnotin @('true','1')) -or
            ($instances.Count -eq 1 -and $instances[0].InnerText -cne 'IgnoreNew')) {
            throw 'TASK_SETTINGS_CHANGED'
        }
        $actions = $document.SelectNodes('/t:Task/t:Actions/*',$ns)
        if ($actions.Count -ne 1 -or $actions[0].LocalName -cne 'Exec' -or
            [string]$actions[0].Command -cne [string]$task.Actions[0].Execute -or
            [string]$actions[0].Arguments -cne [string]$task.Actions[0].Arguments -or
            $actions[0].CreateNavigator().Evaluate('string(t:WorkingDirectory)', $ns) -cne [string]$task.Actions[0].WorkingDirectory) {
            throw ('TASK_EXPORT_CHANGED:' + $name)
        }
        $principalNodes = $document.SelectNodes('/t:Task/t:Principals/t:Principal',$ns)
        if ($principalNodes.Count -ne 1) { throw 'TASK_PRINCIPAL_COUNT_INVALID' }
        $principalNode = $principalNodes[0]
        $levels = $principalNode.SelectNodes('t:RunLevel',$ns)
        if ($levels.Count -gt 1 -or ($levels.Count -eq 1 -and $levels[0].InnerText -cne 'LeastPrivilege')) {
            throw 'TASK_RUN_LEVEL_CHANGED'
        }
        $logon = $principalNode.SelectSingleNode('t:LogonType',$ns)
        $expectedLogon = if ([string]$task.Principal.LogonType -eq 'Interactive') { 'InteractiveToken' } else { 'S4U' }
        if (!$logon -or $logon.InnerText -cne $expectedLogon -or
            $principalNode.CreateNavigator().Evaluate('string(t:UserId)', $ns) -cne $sid.Value) {
            throw ('TASK_PRINCIPAL_CHANGED:' + $name)
        }
        $logon.InnerText = 'S4U'
        $triggerList = $document.SelectSingleNode('/t:Task/t:Triggers',$ns)
        if (!$triggerList) { throw 'TASK_TRIGGERS_MISSING' }
        $triggers = @($task.Triggers)
        $boot = @($triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskBootTrigger' })
        if ($boot.Count -gt 1 -or ($boot.Count -eq 1 -and $boot[0].Enabled -ne $true)) {
            throw 'BOOT_TRIGGER_CONFLICT'
        }
        $exportedBoot = $triggerList.SelectNodes('t:BootTrigger',$ns)
        if ($document.SelectNodes('/t:Task/t:Triggers',$ns).Count -ne 1 -or $exportedBoot.Count -ne $boot.Count) {
            throw 'TASK_TRIGGERS_CHANGED'
        }
        if ($exportedBoot.Count -eq 1) {
            # Task Scheduler defaults an absent trigger Enabled element to true.
            $flags = $exportedBoot[0].SelectNodes('t:Enabled',$ns)
            if ($flags.Count -gt 1 -or ($flags.Count -eq 1 -and $flags[0].InnerText -cnotin @('true','1'))) {
                throw 'BOOT_TRIGGER_CHANGED'
            }
        }
        if ($boot.Count -eq 0) {
            $bootNode = $document.CreateElement('BootTrigger',$document.DocumentElement.NamespaceURI)
            $delayNode = $document.CreateElement('Delay',$document.DocumentElement.NamespaceURI)
            $delayNode.InnerText = 'PT30S'
            [void]$bootNode.AppendChild($delayNode)
            [void]$triggerList.AppendChild($bootNode)
            $trigger = New-ScheduledTaskTrigger -AtStartup
            $trigger.Delay = 'PT30S'
            $triggers += $trigger
        }
        $candidate = if ($boot.Count -eq 1 -and $expectedLogon -eq 'S4U') { $original } else { $document.OuterXml }
        if (!$actionHold) {
            Assert-SovereignBootDefinitionV1 -CandidateXml $candidate -ExpectedSid $sid.Value -ExpectedAction $task.Actions[0] -ExpectedTriggerCount $triggers.Count
        }
        # Keep all previous triggers, actions and settings. The installer must
        # separately verify the real token and probe the network in session 0.
        $result += [pscustomobject]@{
            TaskName = $name
            Slot = $slots[$name]
            MigrationHold = $actionHold
            OriginalXml = $original
            CandidateXml = $candidate
            PreloginExecutionProven = $false
            Principal = New-ScheduledTaskPrincipal -UserId $sid.Value -LogonType S4U -RunLevel Limited
            Triggers = $triggers
            ChangeRequired = ($boot.Count -eq 0 -or [string]$task.Principal.LogonType -ne 'S4U')
        }
    }
    return $result
}

function Get-SovereignBootProposalV1 {
    [CmdletBinding()]
    param()
    $rows = @(Get-SovereignBootInventoryV1)
    foreach ($row in $rows) {
        if ($row.MigrationHold) { throw ($row.MigrationHold + ':' + $row.TaskName) }
    }
    $rows | Select-Object TaskName, Slot, Principal, Triggers, ChangeRequired
}
