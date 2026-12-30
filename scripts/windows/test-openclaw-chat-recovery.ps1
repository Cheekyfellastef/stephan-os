$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'repair-openclaw-chat-tunnel.ps1') -ExpectedMain ('a' * 40)
function Test-Checkout { return ($script:scenario -notin @('source-changed','dispose-before')) }
function Assert-WithinRoot {}
function Enter-NativeStateGate {
    $gate = [pscustomobject]@{Active=$true}
    $gate | Add-Member -MemberType ScriptMethod -Name Dispose -Value {
        $script:gateDisposals++
        if ($script:scenario -in @('dispose-before','dispose-after')) { throw 'FIXTURE_GATE_DISPOSE_FAILED' }
        $this.Active = $false
    }
    return $gate
}
function Get-NativeRecoverySnapshot { return 1 }
function Assert-NativeRecoverySnapshot {
    if ($script:scenario -eq 'snapshot-refused') { throw 'RUNTIME_NATIVE_CUSTODY_UNAVAILABLE' }
}
function Assert-NativeOwnerAbsent {
    if ($script:scenario -eq 'opaque') { throw 'RUNTIME_PROCESS_REOBSERVATION_EXHAUSTED' }
}
function Invoke-Status {
    $ready = $script:scenario -eq 'ready' -or ($script:scenario -in @('restore','dispose-after') -and $script:calls -gt 0)
    $running = $ready -or $script:scenario -eq 'running'
    $state = if ($ready) {'LOCAL_READY'} elseif ($script:scenario -eq 'absent') {'NOT_CONNECTED'} else {'LOCAL_NOT_READY'}
    return @{ok=$ready; state=$state; runtime=@{processRunning=$running; healthy=$ready; ready=$ready}}
}
function Invoke-Connect {
    $script:calls++
    if ($script:scenario -eq 'unknown') { return @{state='UNKNOWN'} }
    return @{state='READY';ok=$true;reason='NATIVE_EXISTING_ALIAS_RECOVERED'}
}
foreach ($case in @(
    @('ready','LOCAL_ALREADY_READY',0), @('running','OWNER_OR_ALIAS_UNPROVEN',0),
    @('absent','OWNER_OR_ALIAS_UNPROVEN',0), @('opaque','RUNTIME_PROCESS_REOBSERVATION_EXHAUSTED',0),
    @('source-changed','SOURCE_CHANGED',0), @('snapshot-refused','RUNTIME_NATIVE_CUSTODY_UNAVAILABLE',0),
    @('busy','CUSTODY_BUSY',0), @('unknown','OUTCOME_UNKNOWN_NO_REPLAY',1),
    @('bad-readback','RECOVERY_UNVERIFIED',1), @('restore','LOCAL_RECOVERED',1),
    @('dispose-before','FIXTURE_GATE_DISPOSE_FAILED',0), @('dispose-after','FIXTURE_GATE_DISPOSE_FAILED',1)
)) {
    $script:scenario = $case[0]
    $script:calls = 0
    $script:gateDisposals = 0
    $folder = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
    [void][IO.Directory]::CreateDirectory($folder)
    $fixture = @{Root=$folder}
    $marker = Join-Path $folder '.connect.lock'
    # Wrapper-only preservation sentinel; does not claim native host settings coverage.
    $settings = Join-Path $folder 'fixture-nondefault-settings.json'
    $settingsText = '{"theme":"dark","alias":"fixture-existing-alias","timeout":31}'
    [IO.File]::WriteAllText($settings,$settingsText)
    $settingsBefore = [Convert]::ToBase64String([IO.File]::ReadAllBytes($settings))
    try {
        if ($script:scenario -eq 'busy') { [IO.File]::WriteAllText($marker,'owned') }
        try { $actual = Invoke-ChatRecovery $fixture } catch {
            $actual = $_.Exception.Message
            if ($case[0] -in @('dispose-before','dispose-after')) {
                # PowerShell wraps ScriptMethod exceptions; normalize only the
                # exact injected fixture failure, not a different native error.
                $cause = $_.Exception
                while ($null -ne $cause) {
                    if ($cause.Message -ceq 'FIXTURE_GATE_DISPOSE_FAILED') {
                        $actual = $cause.Message
                        break
                    }
                    $cause = $cause.InnerException
                }
                if ($actual -ceq 'Exception calling "Dispose" with "0" argument(s): "FIXTURE_GATE_DISPOSE_FAILED"') {
                    $actual = 'FIXTURE_GATE_DISPOSE_FAILED'
                }
            }
        }
        if ($actual -cne $case[1] -or $script:calls -ne $case[2]) { throw "Failed $script:scenario ($actual)" }
        $expectedDisposals = if ($script:scenario -in @('ready','running','absent','busy')) {0} else {1}
        if ($script:gateDisposals -ne $expectedDisposals) { throw "Unexpected gate disposal count ($script:scenario)" }
        if ($script:scenario -in @('ready','running','absent','source-changed','snapshot-refused','opaque','restore')) {
            if ([IO.File]::Exists($marker)) { throw "Preflight left an unexpected custody marker ($script:scenario)" }
        }
        if ($script:scenario -eq 'busy' -and [IO.File]::ReadAllText($marker) -cne 'owned') { throw 'Existing marker changed' }
        if ($script:scenario -in @('unknown','bad-readback','dispose-before','dispose-after') -and -not [IO.File]::Exists($marker)) {
            throw "Uncertain outcome lost custody ($script:scenario)"
        }
        if ($script:scenario -in @('dispose-before','dispose-after')) {
            # The retained marker must be present, but the wrapper's stream released.
            $reopen = [IO.FileStream]::new($marker,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
            $reopen.Dispose()
            $priorCalls = $script:calls
            $script:scenario = 'busy' # simulate subsequent still-not-ready observation
            if ((Invoke-ChatRecovery $fixture) -cne 'CUSTODY_BUSY' -or $script:calls -ne $priorCalls) { throw 'duplicate after uncertain gate disposal' }
            if ($script:gateDisposals -ne 1) { throw 'second gate entered after uncertain cleanup' }
        }
        if ($script:scenario -in @('unknown','bad-readback')) {
            if ((Invoke-ChatRecovery $fixture) -cne 'CUSTODY_BUSY' -or $script:calls -ne 1) { throw 'duplicate' }
        }
        if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($settings)) -cne $settingsBefore -or
            [IO.File]::ReadAllText($settings) -cne $settingsText) { throw 'wrapper changed nondefault fixture settings' }
    } finally {
        [IO.File]::Delete($marker)
        [IO.File]::Delete($settings)
        [IO.Directory]::Delete($folder)
    }
}
'CHAT_RECOVERY_FIXTURES_PASS'
