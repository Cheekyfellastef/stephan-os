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
$handoffSiblings = @($handoff.Parent.Statements)
$handoffIndex = [array]::IndexOf($handoffSiblings, $handoff)
Assert-Truth ($handoffIndex -ge 2 -and $handoffSiblings[$handoffIndex-2].Extent.Text.StartsWith('$playtestRouteArgs =')) 'AER handoff lacks bounded route binding'
$handoffSnippet = (@($handoffSiblings[($handoffIndex-2)..$handoffIndex]) | ForEach-Object { $_.Extent.Text }) -join [Environment]::NewLine
function Invoke-InertCollector { $script:collectorArgs = @($args); return 'fixture' }
$powershellExe = 'Invoke-InertCollector'
$performanceScript = 'fixture-collector'
$workspaceRoot = $gameRoot = $profilePath = $profileSha256 = $launchSessionId = $sourceHead = $liveLog = 'fixture'
. ([scriptblock]::Create($handoffSnippet))
$collectorIndex = [array]::IndexOf($script:collectorArgs, '-SplashPlaytestRoute')
Assert-Truth ($collectorIndex -gt 0 -and $script:collectorArgs[$collectorIndex+1] -ceq $marker) 'real AER command did not forward the marker to the existing collector'

$collector = Read-SourceAst 'starfield-vr-performance-mode.ps1'
$routeBinding = $collector.Find({
    param($Node)
    $Node -is [System.Management.Automation.Language.IfStatementAst] -and $Node.Extent.Text.Contains('$routeIdentity.splashPlaytestRoute = $SplashPlaytestRoute') -and $Node.Extent.Text.StartsWith('if ($routeIdentity.provider')
}, $true)
Assert-Truth ($null -ne $routeBinding) 'collector is missing the existing provider-bound route metadata write'
$routeIdentity = [ordered]@{ provider = 'mutar-openxr' }
. ([scriptblock]::Create($routeBinding.Extent.Text))
Assert-Truth ($routeIdentity.splashPlaytestRoute -ceq $marker) 'collector metadata lost the actual button origin'
$routeIdentity = [ordered]@{ provider = 'foreign' }
. ([scriptblock]::Create($routeBinding.Extent.Text))
Assert-Truth (-not $routeIdentity.Contains('splashPlaytestRoute')) 'foreign provider inherited the Button Two marker'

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
Assert-Truth ($script:collectorArgs -cnotcontains '-SplashPlaytestRoute') 'unattributed AER invocation marked its collector'
'PASS: actual inert Button Two splash, AER handoff, and recorder route binding'
