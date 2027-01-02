# Inert execution of the real Button Two splash and collector handoffs. No WinForms or game.
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
function Assert-Truth([bool]$Condition, [string]$Description) { if (-not $Condition) { throw $Description } }
function Read-SourceAst([string]$Name) {
    $tokens = $null
    $errors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot $Name), [ref]$tokens, [ref]$errors)
    Assert-Truth (-not $errors.Count) "production parser errors in $Name"
    return $ast
}
function Get-CallbackAst($Root, [string]$Variable, [string]$Member) {
    $found = @($Root.FindAll({
        param($Node)
        $Node -is [System.Management.Automation.Language.InvokeMemberExpressionAst] -and
            $Node.Expression -is [System.Management.Automation.Language.VariableExpressionAst] -and
            $Node.Expression.VariablePath.UserPath -ceq $Variable -and $Node.Member.Value -ceq $Member
    }, $true))
    Assert-Truth ($found.Count -eq 1) "expected one ${Variable}.$Member callback"
    $callbackText = $found[0].Arguments[0].ScriptBlock.Extent.Text.Trim()
    return [scriptblock]::Create($callbackText.Substring(1, $callbackText.Length - 2))
}
function New-MockTimer {
    $timer = [pscustomobject]@{ Started = $false }
    $timer | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.Started = $true }
    $timer | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.Started = $false }
    return $timer
}
function Disable-SimulatedAirLinkForRealLaunch { return $true }
function Start-ProviderSlotProcess([string]$Provider) {
    Assert-Truth ($Provider -ceq 'mutar-openxr') 'Button Two chose the wrong slot'
    return [pscustomobject]@{ HasExited = $true }
}
function Complete-StarfieldVrLauncherProcess($Process) {
    return [pscustomobject]@{ ExitCode = 0; Stdout = 'fixture'; Stderr = '' }
}
function ConvertFrom-LastJsonObject([string]$Text) {
    return [pscustomobject]@{ verdict = 'STARFIELD_VR_PROVIDER_SLOT_READY'; receiptPath = 'fixture-receipt' }
}
function Write-ProviderPreference([string]$Provider) { return $true }
function Test-AerObserveReady { return $script:aerAdmitted }
# Names and parameters match the production call; the mocked process never runs.
function Start-Process($FilePath, $ArgumentList, $WorkingDirectory, $WindowStyle, $RedirectStandardOutput, $RedirectStandardError, [switch]$PassThru) {
    $script:nativeArgs = @($ArgumentList)
    return [pscustomobject]@{ HasExited = $false }
}
function Update-HybridButton { }
$source = Read-SourceAst 'launch-starfield-vr-with-splash.ps1'
foreach ($name in 'Start-ProviderRoute','Start-AerObserveProcess') {
    $fn = $source.Find({
        param($Node)
        $Node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $Node.Name -ceq $name
    }, $true)
    Assert-Truth ($null -ne $fn) "missing production function $name"
    . ([scriptblock]::Create($fn.Extent.Text))
}
$buttonClick = Get-CallbackAst $source 'mutarButton' 'Add_Click'
$slotCallback = Get-CallbackAst $source 'slotPollTimer' 'Add_Tick'
$form = [pscustomobject]@{ IsDisposed = $false }
$monitorState = [pscustomobject]@{ Process = $null; ProviderSlotReleased = $true; DurableCustodyReleased = $true }
$processState = [pscustomobject]@{
    CloseRequested = $false; ProviderBusy = $false; ProfilePath = ''; Mode = ''; Provider = ''
    Slot = $null; Launch = $null; SplashPlaytestRoute = ''; ButtonTwoPlaytest = $false
}
$hybridButton = $simulationPanel = $vorpxButton = $mutarButton = $starfield2VrButton = [pscustomobject]@{ Enabled = $true }
$detailsButton = [pscustomobject]@{ Text = ''; Enabled = $true }
$closeButton = [pscustomobject]@{ Text = ''; Enabled = $true }
$aerObserveCheckbox = [pscustomobject]@{ Enabled = $true; Checked = $false }
$statusLabel = [pscustomobject]@{ Text = ''; ForeColor = $null }
$statusHint = [pscustomobject]@{ Text = '' }
$detailsBox = [pscustomobject]@{ Text = ''; Visible = $false }
$progressFill = [pscustomobject]@{ Width = 0; BackColor = $null }
$observeModeCell = $baselineModeCell = [pscustomobject]@{ Label = [pscustomobject]@{ ForeColor = $null } }
$vorpxProfileConfigured = $mutarProfileConfigured = $mutarPackageStaged = $starfield2VrProfileConfigured = $starfield2VrPackageStaged = $true
$slotPollTimer = New-MockTimer
$launchPollTimer = New-MockTimer
$splashOwnedChildren = New-Object System.Collections.Generic.List[object]
$MutarProfilePath = 'fixture-mutar-profile'
$repositoryRoot = $PSScriptRoot
$powERshellExecutable = 'inert-shell'
$aerObserveScript = Join-Path $PSScriptRoot 'run-starfield-aer-stabilizer-observe.ps1'
$script:aerObserveRuntimeSourceHead = 'a' * 40
$script:nativeArgs = @()
$script:aerAdmitted = $false

& $buttonClick
Assert-Truth ($slotPollTimer.Started -and $processState.Mode -ceq 'AER_OBSERVE') 'Button Two did not stage the AER slot'
& $slotCallback
Assert-Truth (-not $script:nativeArgs.Count -and -not $launchPollTimer.Started) 'failed AER admission reached native child dispatch'
$script:aerAdmitted = $true
& $buttonClick
& $slotCallback
$marker = 'MUTAR_AER_OBSERVE_BUTTON_2'
$argumentIndex = [array]::IndexOf($script:nativeArgs, '-SplashPlaytestRoute')
Assert-Truth ($launchPollTimer.Started -and $argumentIndex -gt 0 -and $script:nativeArgs[$argumentIndex+1] -ceq $marker) 'real Button Two callback did not dispatch the AER child with its fixed marker'
$splashPlaytestRoute = $script:nativeArgs[$argumentIndex+1]

$observe = Read-SourceAst 'run-starfield-aer-stabilizer-observe.ps1'
$handoff = $observe.Find({
    param($Node)
    $Node -is [System.Management.Automation.Language.AssignmentStatementAst] -and $Node.Left.Extent.Text -ceq '$perfText'
}, $true)
Assert-Truth ($null -ne $handoff) 'missing real AER collector handoff'
$handoffTry = $handoff.Parent.Parent
Assert-Truth ($handoffTry -is [System.Management.Automation.Language.TryStatementAst]) 'AER collector provenance is not process-scoped'
$outer = @($handoffTry.Parent.Statements)
$outerIndex = [array]::IndexOf($outer, $handoffTry)
Assert-Truth ($outerIndex -ge 1 -and $outer[$outerIndex-1].Extent.Text.StartsWith('$previousButtonTwoLaunchId =')) 'AER handoff did not capture inherited metadata'
$handoffSnippet = ($outer[$outerIndex-1].Extent.Text, $handoffTry.Extent.Text) -join [Environment]::NewLine
$script:throwCollector = $false
function Invoke-InertCollector {
    $script:collectorArgs = @($args)
    $script:observedButtonTwoLaunchId = $env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID
    if ($script:throwCollector) { throw 'fixture collector failed' }
    return 'fixture'
}
$powershellExe = 'Invoke-InertCollector'
$performanceScript = 'fixture-collector'
$workspaceRoot = $gameRoot = $profilePath = $profileSha256 = $sourceHead = $liveLog = 'fixture'
$launchSessionId = 'a' * 32
$env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID = 'inherited-marker'
. ([scriptblock]::Create($handoffSnippet))
Assert-Truth ($script:observedButtonTwoLaunchId -ceq $launchSessionId -and $script:collectorArgs -cnotcontains '-SplashPlaytestRoute') 'AER command did not observe the exact marker through the unchanged fixed call'
Assert-Truth ($env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID -ceq 'inherited-marker') 'AER handoff did not restore inherited metadata on success'
$script:throwCollector = $true
$fixtureThrew = $false
try { . ([scriptblock]::Create($handoffSnippet)) }
catch { $fixtureThrew = $_.Exception.Message -ceq 'fixture collector failed' }
Assert-Truth ($fixtureThrew -and $env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID -ceq 'inherited-marker') 'AER handoff did not restore metadata when Enter threw'
$script:throwCollector = $false

$collector = Read-SourceAst 'starfield-vr-performance-mode.ps1'
$routeBinding = $collector.Find({
    param($Node)
    $Node -is [System.Management.Automation.Language.IfStatementAst] -and $Node.Extent.Text.Contains("$" + "routeIdentity.splashPlaytestRoute = 'MUTAR_AER_OBSERVE_BUTTON_2'") -and $Node.Extent.Text.StartsWith('if ($routeIdentity.provider')
}, $true)
Assert-Truth ($null -ne $routeBinding) 'collector is missing provider- and launch-bound route metadata'
foreach ($shadow in @($null, '', 'inherited-marker', ('b' * 32), ('A' * 32))) {
    $env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID = $shadow
    $routeIdentity = [ordered]@{ provider = 'mutar-openxr'; launchSessionId = $launchSessionId }
    . ([scriptblock]::Create($routeBinding.Extent.Text))
    Assert-Truth (-not $routeIdentity.Contains('splashPlaytestRoute')) 'stale, malformed, absent, or foreign launch marker was accepted'
}
$env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID = 'malformed'
$routeIdentity = [ordered]@{ provider = 'mutar-openxr'; launchSessionId = 'malformed' }
. ([scriptblock]::Create($routeBinding.Extent.Text))
Assert-Truth (-not $routeIdentity.Contains('splashPlaytestRoute')) 'matching malformed marker was accepted'
$env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID = $launchSessionId
$routeIdentity = [ordered]@{ provider = 'foreign'; launchSessionId = $launchSessionId }
. ([scriptblock]::Create($routeBinding.Extent.Text))
Assert-Truth (-not $routeIdentity.Contains('splashPlaytestRoute')) 'foreign provider inherited the Button Two marker'
$routeIdentity = [ordered]@{ provider = 'mutar-openxr'; launchSessionId = $launchSessionId }
. ([scriptblock]::Create($routeBinding.Extent.Text))
Assert-Truth ($routeIdentity.splashPlaytestRoute -ceq $marker) 'collector metadata lost the actual button origin'

$routeInitializer = $observe.Find({
    param($Node)
    $Node -is [System.Management.Automation.Language.AssignmentStatementAst] -and $Node.Left.Extent.Text -ceq '$matchedSplashPlaytestRoute' -and $Node.Right.Extent.Text -ceq "''"
}, $true)
Assert-Truth ($null -ne $routeInitializer) 'AER session has no optional matched route projection'
$observeSiblings = @($routeInitializer.Parent.Statements)
$routeIndex = [array]::IndexOf($observeSiblings, $routeInitializer)
$routeSnippet = ($observeSiblings[$routeIndex].Extent.Text, $observeSiblings[$routeIndex+1].Extent.Text) -join [Environment]::NewLine
$performanceMode = [pscustomobject]@{ routeIdentity = [pscustomobject]@{ splashPlaytestRoute = $marker } }
$performanceSession = [pscustomobject]@{ routeIdentity = [pscustomobject]@{ splashPlaytestRoute = $marker } }
. ([scriptblock]::Create($routeSnippet))
Assert-Truth ($matchedSplashPlaytestRoute -ceq $marker) 'matched collector evidence was not carried into AER session provenance'
$performanceSession.routeIdentity.splashPlaytestRoute = 'foreign'
. ([scriptblock]::Create($routeSnippet))
Assert-Truth (-not $matchedSplashPlaytestRoute) 'foreign collector marker was accepted as AER provenance'
$performanceSession.routeIdentity = [pscustomobject]@{}
. ([scriptblock]::Create($routeSnippet))
Assert-Truth (-not $matchedSplashPlaytestRoute) 'missing marker elevated evidence or blocked the optional projection'

$processState.ProviderBusy = $false
Start-ProviderRoute -Provider 'mutar-openxr' -SelectedProfilePath $MutarProfilePath -Mode 'AER_OBSERVE'
& $slotCallback
Assert-Truth ($script:nativeArgs -cnotcontains '-SplashPlaytestRoute') 'non-button AER slot inherited uncorrelated provenance'
$null = Start-AerObserveProcess
Assert-Truth ($script:nativeArgs -cnotcontains '-SplashPlaytestRoute') 'unattributed AER child received Button Two provenance'
$SplashPlaytestRoute = ''
. ([scriptblock]::Create($handoffSnippet))
Assert-Truth (-not $script:observedButtonTwoLaunchId -and $env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID -ceq $launchSessionId) 'untagged AER did not clear inherited matching marker while its child ran'
# Exercise the real native -File parameter binder, with only the production
# parameters, preflight, and observational route link. No production effects.
$normalizer = $collector.Find({
    param($Node)
    $Node -is [System.Management.Automation.Language.IfStatementAst] -and
        $Node.Extent.Text.StartsWith("if (" + '$PSBoundParameters.ContainsKey(' + "'NativeProviderSensorRemainder')")
}, $true)
Assert-Truth ($null -ne $normalizer) 'missing exact native sensor binding preflight'
$exitJson = '$routeIdentity = [ordered]@{ provider = $Provider; launchSessionId = $LaunchSessionId }'
$packet = '[pscustomobject]@{ action = $Action; provider = $Provider; sensors = @($ProviderSensors); route = $routeIdentity[''splashPlaytestRoute''] } | ConvertTo-Json -Compress'
$fixtureChild = Join-Path ([System.IO.Path]::GetTempPath()) ('starfield-b2-inert-child-' + [guid]::NewGuid().ToString('N') + '.ps1')
$nativeChild = ($collector.Extent.Text.Substring(0, $collector.ParamBlock.Extent.EndOffset), 'Set-StrictMode -Version Latest', ('$ErrorActionPreference = ' + "'Stop'"), $normalizer.Extent.Text, $exitJson, $routeBinding.Extent.Text, $packet) -join [Environment]::NewLine
[System.IO.File]::WriteAllText($fixtureChild, $nativeChild)
try {
    $powershellExe = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
    $performanceScript = $fixtureChild
    $SplashPlaytestRoute = $marker
    . ([scriptblock]::Create($handoffSnippet))
    $nativeResult = $perfText.Trim() | ConvertFrom-Json
    Assert-Truth ($LASTEXITCODE -eq 0 -and $nativeResult.route -ceq $marker -and ($nativeResult.sensors -join ',') -ceq 'mutar.aer-presenter-sequence,mutar.aer-parity') 'real fixed AER native child did not bind both sensors and the exact marker'
    $env:STEPHANOS_STARFIELD_BUTTON_TWO_LAUNCH_ID = $null
    $legacy = & $powershellExe -NoProfile -NonInteractive -File $fixtureChild -Action Enter -Provider mutar-openxr -ProviderSensors mutar.aer-presenter-sequence | ConvertFrom-Json
    Assert-Truth ($LASTEXITCODE -eq 0 -and ($legacy.sensors -join ',') -ceq 'mutar.aer-presenter-sequence' -and -not $legacy.route) 'legacy one-sensor invocation changed'
    $ordinary = & $powershellExe -NoProfile -NonInteractive -File $fixtureChild -Action Restore -Provider ordinary | ConvertFrom-Json
    Assert-Truth ($LASTEXITCODE -eq 0 -and $ordinary.action -ceq 'Restore' -and -not $ordinary.sensors.Count -and -not $ordinary.route) 'ordinary non-Enter invocation changed'
    foreach ($case in @(
        @{ Action='Enter'; Provider='mutar-openxr'; Sensor='mutar.aer-presenter-sequence'; Leftover=@('unknown'); PayloadType='path' }
        @{ Action='Enter'; Provider='mutar-openxr'; Sensor='mutar.aer-presenter-sequence'; Leftover=@('mutar.aer-presenter-sequence'); PayloadType='path' }
        @{ Action='Enter'; Provider='mutar-openxr'; Sensor='mutar.aer-presenter-sequence'; Leftover=@('mutar.aer-parity','mutar.aer-parity'); PayloadType='path' }
        @{ Action='Enter'; Provider='mutar-openxr'; Sensor='mutar.aer-presenter-sequence'; Leftover=@('MUTAR.AER-PARITY'); PayloadType='path' }
        @{ Action='Enter'; Provider='mutar-openxr'; Sensor='wrong-first'; Leftover=@('mutar.aer-parity'); PayloadType='path' }
        @{ Action='Enter'; Provider='foreign'; Sensor='mutar.aer-presenter-sequence'; Leftover=@('mutar.aer-parity'); PayloadType='path' }
        @{ Action='Restore'; Provider='mutar-openxr'; Sensor='mutar.aer-presenter-sequence'; Leftover=@('mutar.aer-parity'); PayloadType='path' }
        @{ Action='Enter'; Provider='mutar-openxr'; Sensor='mutar.aer-presenter-sequence'; Leftover=@('mutar.aer-parity'); PayloadType='' }
    )) {
        $remainder = $case.Leftover
        $nativeArgs = @('-NoProfile','-NonInteractive','-File',$fixtureChild,'-Action',$case.Action,'-Provider',$case.Provider,'-ProviderSensors',$case.Sensor)
        if ($case.PayloadType) { $nativeArgs += @('-ProviderTelemetryPath',$case.PayloadType) }
        $nativeArgs += $remainder
        $previousPreference = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            $attempt = & $powershellExe @nativeArgs 2>$null
            Assert-Truth ($LASTEXITCODE -ne 0 -and -not $attempt) 'unexpected remainder reached the inert post-preflight body'
        }
        finally { $ErrorActionPreference = $previousPreference }
    }
}
finally { Remove-Item -LiteralPath $fixtureChild -Force }
'PASS: actual inert Button Two splash, AER handoff, and recorder route, including real Windows native binder'
