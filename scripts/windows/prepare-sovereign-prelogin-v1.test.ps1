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
