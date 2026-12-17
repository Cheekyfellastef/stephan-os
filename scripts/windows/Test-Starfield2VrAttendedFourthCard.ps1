param([string]$SplashSource,[string]$NodePath,[string]$FixturePath)
$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile($SplashSource,[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw ($errors | Out-String) }
foreach ($name in @('Resolve-Starfield2VrAttendedNativeHost','Test-Starfield2VrLocalForegroundPress',
    'Start-Starfield2VrAttendedFourthCard','Complete-Starfield2VrAttendedFourthCard')) {
    $def=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true)
    . ([ScriptBlock]::Create($def.Extent.Text))
}
$click=$ast.Find({param($n) $n -is [Management.Automation.Language.InvokeMemberExpressionAst] -and
    $n.Expression.Extent.Text -ceq '$starfield2VrButton' -and $n.Member.Extent.Text -ceq 'Add_Click'},$true).Arguments[0].ScriptBlock.GetScriptBlock()
$monitorState=[pscustomobject]@{Process=$null;ProviderSlotReleased=$true;DurableCustodyReleased=$true}
$processState=[pscustomobject]@{CloseRequested=$false;ProviderBusy=$false;AttendedOperation=$null}
$statusLabel=[pscustomobject]@{Text=''};$statusHint=[pscustomobject]@{Text=''}
function New-Control { [pscustomobject]@{Enabled=$true;Focused=$true} }
$starfield2VrButton=New-Control;$mutarButton=New-Control;$vorpxButton=New-Control
$hybridButton=New-Control;$simulationPanel=New-Control
$attendedPollTimer=[pscustomobject]@{Running=$false}
Add-Member -InputObject $attendedPollTimer -MemberType ScriptMethod -Name Start -Value {$this.Running=$true}
Add-Member -InputObject $attendedPollTimer -MemberType ScriptMethod -Name Stop -Value {$this.Running=$false}
function Set-MonitorProviderControls { $script:controlsRestored=$true }
function Start-ProviderRoute { throw 'actual fourth callback fell into separate provider route' }
# Fixture controls are not WinForms. Stand in only for the real focus gate,
# not for the resolver when checking the uncommissioned production path.
function Test-Starfield2VrLocalForegroundPress { param($Sender,$EventArgs) [object]::ReferenceEquals($Sender,$starfield2VrButton) }
& $click $vorpxButton ([EventArgs]::Empty)
if ($statusLabel.Text -cne 'Click button four in this window' -or $processState.ProviderBusy) { throw 'foreign click reached host resolution' }
& $click $starfield2VrButton ([EventArgs]::Empty)
if ($statusLabel.Text -cne 'Starfield2VR attended test not admitted' -or $processState.ProviderBusy -or
    $processState.AttendedOperation -or -not $mutarButton.Enabled) { throw 'uncommissioned actual button crossed effect boundary' }
# Explicit fixture stand-in for Windows physical input plus an enrolled host.
# This cannot be activated by the shipped launcher and launches no game.
function Resolve-Starfield2VrAttendedNativeHost {
    [pscustomobject]@{ Start={
        param($Sender,$EventArgs)
        if(-not [object]::ReferenceEquals($Sender,$starfield2VrButton) -or -not $EventArgs){throw 'raw fourth button event missing'}
        if(-not $starfield2VrButton.Enabled -or -not $starfield2VrButton.Focused){throw 'native press was not captured before controls were disabled'}
        $raw = & $NodePath $FixturePath
        if($LASTEXITCODE -ne 0){throw 'Node fixture failed'}
        $result=$raw | ConvertFrom-Json
        if (($result.effects -join ',') -cne 'slot,launch,restore') { throw 'exact correlation path not exercised' }
        [Threading.Tasks.Task]::FromResult([object]$result.result)
    }}
}
& $click $vorpxButton ([EventArgs]::Empty)
if ($statusLabel.Text -cne 'Click button four in this window' -or $processState.ProviderBusy) { throw 'foreign click was accepted' }
& $click $starfield2VrButton ([EventArgs]::Empty)
if (-not $attendedPollTimer.Running -or -not $processState.ProviderBusy -or $mutarButton.Enabled) { throw 'attended custody did not pin other provider controls' }
Complete-Starfield2VrAttendedFourthCard
if ($statusLabel.Text -cne 'Starfield2VR closed; MutaR restored' -or $attendedPollTimer.Running -or
    -not $script:controlsRestored -or $processState.ProviderBusy) { throw ('terminal status/readback wrong: '+$statusLabel.Text) }

# The compiled facade preflight may make a precise no-effect refusal. A runner
# that started, or an overlap with an existing owner, is not a safe release.
$script:controlsRestored=$false
$processState.ProviderBusy=$true
$processState.AttendedOperation=[Threading.Tasks.Task]::FromResult([object][pscustomobject]@{
    state='HOLD'; reason='REVIEWED_ATTENDED_HOST_NOT_COMMISSIONED'; launchAllowed=$false; noEffectBeforeRunner=$true
})
$attendedPollTimer.Start()
Complete-Starfield2VrAttendedFourthCard
if ($statusLabel.Text -cne 'Starfield2VR not started' -or -not $script:controlsRestored -or $processState.ProviderBusy) {
    throw 'proven pre-run refusal did not release the controls'
}
$script:controlsRestored=$false
$processState.ProviderBusy=$true
$processState.AttendedOperation=[Threading.Tasks.Task]::FromResult([object][pscustomobject]@{
    state='HOLD'; reason='ATTENDED_RUNNER_OUTCOME_UNPROVEN'; launchAllowed=$false; noEffectBeforeRunner=$false
})
$attendedPollTimer.Start()
Complete-Starfield2VrAttendedFourthCard
if ($statusLabel.Text -cne 'Starfield2VR state unverified' -or $script:controlsRestored -or -not $processState.ProviderBusy) {
    throw 'unknown outcome released provider custody'
}
'PASS: real fourth callback; uncommissioned and foreign events denied; scoped mock run with real correlation; prior-provider restore recognized.'
