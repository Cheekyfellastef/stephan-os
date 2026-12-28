$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'prepare-sovereign-prelogin-v1.ps1')
$root = 'C:\fixture'
$launcher = Join-Path $root 'launcher.vbs'
$claw = 'C:\fixture\.openclaw'
function Assert-ActionHold([object[]]$Items, [string]$Slot, [string]$Expected) {
    $actual = Get-SovereignBootActionHoldV1 -Slot $Slot -Actions $Items -CanonicalRoot $root -CanonicalLauncher $launcher -OpenClawRoot $claw
    if ($actual -cne $Expected) { throw "Expected ${Expected}, saw $actual" }
}
$gateway = [pscustomobject]@{ Execute='C:\Windows\System32\wscript.exe'; Arguments='//B //NoLogo "C:\fixture\launcher.vbs" openclaw-gateway'; WorkingDirectory=$claw }
$frontend = [pscustomobject]@{ Execute='C:\Program Files\nodejs\node.exe'; Arguments='"C:\fixture\scripts\sovereign-commander-ui-4173-repair.mjs"'; WorkingDirectory=$root }
Assert-ActionHold @() 'backend' 'TASK_IDENTITY_UNPROVEN'
Assert-ActionHold @($gateway,$frontend) 'frontend' 'TASK_IDENTITY_UNPROVEN'
Assert-ActionHold @($frontend) 'frontend' 'FRONTEND_PROTECTED_INSTALLER_MIGRATION_REQUIRED'
Assert-ActionHold @($gateway) 'openclaw-gateway' 'OPENCLAW_WORKING_DIRECTORY_MIGRATION_REQUIRED'
$gateway.WorkingDirectory = ''
Assert-ActionHold @($gateway) 'openclaw-gateway' ''
$frontend.Arguments += ' --other'
Assert-ActionHold @($frontend) 'frontend' 'TASK_IDENTITY_UNPROVEN'

# Parse the real entry point without running the elevated installer.
$installer = Join-Path $PSScriptRoot 'install-sovereign-boot-daemon-tasks-elevated.ps1'
$tokens = $null
$errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($installer,[ref]$tokens,[ref]$errors)
if ($errors.Count -ne 0) { throw ($errors | Out-String) }
$inspection = @($ast.EndBlock.Statements | Where-Object {
    $_ -is [Management.Automation.Language.IfStatementAst] -and
    $_.Clauses[0].Item1.Extent.Text -ceq '$InspectPrelogin'
})
if ($inspection.Count -ne 1) { throw 'INSPECTION_BRANCH_REQUIRED' }
$body = $inspection[0].Clauses[0].Item2
if ($body.Statements[-1].Extent.Text -cne 'exit 0' -or
    $body.Extent.Text -match 'Start-Process|Register-ScheduledTask|Remove-Item|Write-Receipt') {
    throw 'INSPECTION_MUST_BE_READ_ONLY'
}

# Exercise the actual six-slot transformer with synthetic scheduler records.
# Copy only the helper into an isolated canonical-shaped fixture directory.
$previous = $env:USERPROFILE
$temp = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
try {
    $env:USERPROFILE = $temp
    $canonical = Join-Path $temp 'Documents\GitHub\stephan-os'
    $folder = Join-Path $canonical 'scripts\windows'
    [void][IO.Directory]::CreateDirectory($folder)
    $fixture = Join-Path $folder 'prepare-sovereign-prelogin-v1.ps1'
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'prepare-sovereign-prelogin-v1.ps1') -Destination $fixture
    . $fixture
    $script:fixtureSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $script:fixtureLauncher = Join-Path $folder 'run-stephanos-scheduled-task-windowless.vbs'
    $script:slotsByName = @{
        'OpenClaw Gateway'='openclaw-gateway'
        'Stephanos Battle Bridge Backend'='backend'
        'Stephanos Battle Bridge Frontend'='frontend'
        'Stephanos Sovereign Commander'='sovereign-commander-watchdog'
        'Stephanos Battle Bridge GitHub Command Mailbox'='github-command-mailbox'
        'Stephanos Battle Bridge Outbound Health Beacon'='outbound-health-beacon'
    }
    $script:fixtureBoot = ''
    function Get-ScheduledTask {
        [CmdletBinding()]param($TaskPath,$TaskName)
        if (!$script:slotsByName.ContainsKey($TaskName)) { throw 'UNKNOWN_TASK' }
        $items = @([pscustomobject]@{CimClass=[pscustomobject]@{CimClassName='MSFT_TaskLogonTrigger'}})
        if ($script:fixtureBoot) {
            $items += [pscustomobject]@{Enabled=$true;CimClass=[pscustomobject]@{CimClassName='MSFT_TaskBootTrigger'}}
        }
        [pscustomobject]@{
            TaskName=$TaskName; TaskPath=$TaskPath
            Settings=[pscustomobject]@{Enabled=$true;MultipleInstances='IgnoreNew'}
            Principal=[pscustomobject]@{UserId=$script:fixtureSid;RunLevel='Limited';LogonType='Interactive'}
            Actions=@([pscustomobject]@{Execute='C:\Windows\System32\wscript.exe'
                Arguments='//B //NoLogo "'+$script:fixtureLauncher+'" '+$script:slotsByName[$TaskName];WorkingDirectory=''})
            Triggers=$items
        }
    }
    function Export-ScheduledTask {
        [CmdletBinding()]param($TaskPath,$TaskName)
        $entry = Get-ScheduledTask -TaskPath $TaskPath -TaskName $TaskName
        $arg = [Security.SecurityElement]::Escape($entry.Actions[0].Arguments)
        "<Task version='1.3' xmlns='http://schemas.microsoft.com/windows/2004/02/mit/task'><Triggers><LogonTrigger/>$script:fixtureBoot</Triggers><Principals><Principal id='Author'><UserId>$script:fixtureSid</UserId><LogonType>InteractiveToken</LogonType><RunLevel>$script:fixtureLevel</RunLevel></Principal></Principals>$script:fixtureSettings<Actions Context='Author'><Exec><Command>C:\Windows\System32\wscript.exe</Command><Arguments>$arg</Arguments></Exec></Actions></Task>"
    }
    function New-ScheduledTaskTrigger { param([switch]$AtStartup) [pscustomobject]@{Delay=''} }
    function New-ScheduledTaskPrincipal { param($UserId,$LogonType,$RunLevel) [pscustomobject]@{UserId=$UserId;LogonType=$LogonType;RunLevel=$RunLevel} }
    $script:fixtureSettings = '<Settings><Enabled>true</Enabled><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy></Settings>'
    $script:fixtureLevel = 'LeastPrivilege'
    $rows = @(Get-SovereignBootInventoryV1)
    if ($rows.Count -ne 6) { throw 'MISSING_SLOTS' }
    foreach ($entry in $rows) {
        if ($entry.Slot -cne $script:slotsByName[$entry.TaskName] -or $entry.MigrationHold -or
            !$entry.ChangeRequired -or $entry.PreloginExecutionProven -or
            $entry.CandidateXml -notmatch 'BootTrigger' -or $entry.CandidateXml -notmatch 'LogonTrigger' -or
            $entry.CandidateXml -notmatch '>S4U<' -or $entry.OriginalXml -match 'BootTrigger') { throw 'INVALID_TRANSFORM' }
    }
    $expected = (Get-ScheduledTask -TaskPath '\' -TaskName $rows[0].TaskName).Actions[0]
    try {
        Assert-SovereignBootDefinitionV1 -CandidateXml $rows[0].CandidateXml -ExpectedSid $script:fixtureSid -ExpectedAction $expected -ExpectedTriggerCount 99
        throw 'EXPECTED_NATIVE_COUNT_REFUSAL'
    } catch { if ($_.Exception.Message -cne 'NATIVE_TASK_DEFINITION_MISMATCH') { throw } }
    $expected.Arguments += ' unexpected'
    try {
        Assert-SovereignBootDefinitionV1 -CandidateXml $rows[0].CandidateXml -ExpectedSid $script:fixtureSid -ExpectedAction $expected -ExpectedTriggerCount 2
        throw 'EXPECTED_NATIVE_ACTION_REFUSAL'
    } catch { if ($_.Exception.Message -cne 'NATIVE_TASK_ACTION_MISMATCH') { throw } }
    $script:fixtureLevel = 'HighestAvailable'
    try { $null = Get-SovereignBootInventoryV1; throw 'EXPECTED_REFUSAL' }
    catch { if ($_.Exception.Message -cne 'TASK_RUN_LEVEL_CHANGED') { throw } }
    $script:fixtureLevel = 'LeastPrivilege'
    foreach ($bad in @('<Enabled>false</Enabled>','<Enabled>0</Enabled>',
        '<MultipleInstancesPolicy>Parallel</MultipleInstancesPolicy>',
        '<Enabled>true</Enabled><Enabled>false</Enabled>')) {
        $script:fixtureSettings = '<Settings>' + $bad + '</Settings>'
        try { $null = Get-SovereignBootInventoryV1; throw 'EXPECTED_SETTINGS_REFUSAL' }
        catch { if ($_.Exception.Message -cne 'TASK_SETTINGS_CHANGED') { throw } }
    }
    $script:fixtureSettings = ''
    foreach ($valid in @('', '<Enabled>true</Enabled>', '<Enabled>1</Enabled>')) {
        $script:fixtureBoot = '<BootTrigger>' + $valid + '</BootTrigger>'
        if (@(Get-SovereignBootInventoryV1).Count -ne 6) { throw 'EXPECTED_ENABLED_BOOT' }
    }
    foreach ($bad in @('<Enabled>false</Enabled>', '<Enabled>0</Enabled>',
        '<Enabled>true</Enabled><Enabled>false</Enabled>')) {
        $script:fixtureBoot = '<BootTrigger>' + $bad + '</BootTrigger>'
        try { $null = Get-SovereignBootInventoryV1; throw 'EXPECTED_TRIGGER_REFUSAL' }
        catch { if ($_.Exception.Message -cne 'BOOT_TRIGGER_CHANGED') { throw } }
    }
    'PRELOGIN_FIXTURE_PASS'
} finally {
    $env:USERPROFILE = $previous
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force }
}
