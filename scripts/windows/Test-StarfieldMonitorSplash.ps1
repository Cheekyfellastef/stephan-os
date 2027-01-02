[CmdletBinding()]
param(
    [switch]$UiSmoke,
    [string]$UiSmokeArtifacts = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# The default fixtures qualify the native PS5/Win32 protocol without a form.
# -UiSmoke additionally opens the unmodified splash in a disposable hosted-CI
# child/profile. Neither mode clicks a launch/prepare or provider-mutation control.
$sourcePath = Join-Path $PSScriptRoot 'launch-starfield-vr-with-splash.ps1'
$source = [System.IO.File]::ReadAllText($sourcePath, [System.Text.Encoding]::UTF8)
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseInput($source, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count -ne 0) { throw ($parseErrors | Out-String) }

$functionNames = @('Enter-StarfieldSplashOwner', 'Exit-StarfieldSplashOwner', 'New-MonitorProcessStartInfo', 'Start-MonitorProcess',
    'Read-MonitorProbeResult', 'Find-MonitorPython', 'Get-MonitorCustodyPaths', 'Test-MonitorCustodyPathPresent',
    'Read-MonitorCustodyReceipt', 'Test-MonitorProviderCustody', 'Add-MonitorDetail',
    'Get-MonitorDiagnosticField', 'Get-MonitorCleanupDiagnostics', 'Invoke-MonitorWaitingGameFocus', 'Update-HybridButton',
    'Set-MonitorProviderControls', 'Stop-MonitorTransport', 'Send-MonitorCommand',
    'Test-MonitorBooleanFields', 'Receive-MonitorEvent', 'Test-ProviderProfileConfigured',
    'Test-ProviderPackageStaged', 'Test-MutarPackageStaged', 'Get-UpdatesDisplayText', 'ConvertFrom-UpdatesProjection')
$definitions = @{}
foreach ($name in $functionNames) {
    $found = @($ast.FindAll({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name }, $true))
    if ($found.Count -ne 1) { throw ('Expected exactly one source function: ' + $name) }
    $definitions[$name] = $found[0].Extent.Text
    . ([scriptblock]::Create($found[0].Extent.Text))
}
$channelCode = [regex]::Match($source, "(?s)Add-Type -TypeDefinition @'\r?\n(.*?)\r?\n'@").Groups[1].Value
if (-not $channelCode) { throw 'Actual bounded channel C# source is missing' }
Add-Type -TypeDefinition $channelCode
Add-Type -AssemblyName System.Drawing

$monitorProtocol = 'stephanos.native-eye-output.splash.v1'
$actualBridgeSha256 = [regex]::Match($source, "\`$monitorBridgeSha256 = '([a-f0-9]{64})'").Groups[1].Value
$actualRunnerSha256 = [regex]::Match($source, "\`$monitorRunnerSha256 = '([a-f0-9]{64})'").Groups[1].Value
$monitorBootstrap = [regex]::Match($source, "(?s)\`$monitorBootstrap = @'\r?\n(.*?)\r?\n'@").Groups[1].Value
$monitorBridgePath = Join-Path $PSScriptRoot 'starfield-native-monitor\splash_monitor_bridge.py'
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$splashOwnedChildren = New-Object 'System.Collections.Generic.List[System.Diagnostics.Process]'
$fixtureRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("Starfield monitor's fixture " + [guid]::NewGuid().ToString('N'))
[void][System.IO.Directory]::CreateDirectory($fixtureRoot)
$testCount = 0

function Assert-True {
    param($Condition, [string]$Message)
    if (-not $Condition) { throw $Message }
}
function Assert-Throws {
    param([scriptblock]$Action, [string]$Message)
    $threw = $false
    try { & $Action } catch { $threw = $true }
    Assert-True $threw $Message
}
function Invoke-ActualSplashUiSmoke {
    # This test is intentionally unavailable on Battle Bridge or a developer's
    # desktop. The production script, its functions and its controls are intact.
    Assert-True ($env:OS -ceq 'Windows_NT' -and $env:GITHUB_ACTIONS -ceq 'true' -and
        $env:RUNNER_ENVIRONMENT -ceq 'github-hosted') 'UI smoke requires a disposable GitHub-hosted Windows runner'
    Assert-True ($UiSmokeArtifacts -and $env:RUNNER_TEMP) 'UI smoke artifact directory is required'
    $artifactRoot = [IO.Path]::GetFullPath($UiSmokeArtifacts)
    $runnerTemp = [IO.Path]::GetFullPath($env:RUNNER_TEMP).TrimEnd('\') + '\'
    Assert-True ($artifactRoot.StartsWith($runnerTemp, [StringComparison]::OrdinalIgnoreCase)) 'UI artifacts must remain under RUNNER_TEMP'
    Assert-True (-not (Test-Path -LiteralPath $artifactRoot)) 'UI smoke requires a fresh artifact directory'
    Assert-True (-not (Test-Path -LiteralPath 'C:\Program Files (x86)\Steam\steamapps\common\Starfield')) 'UI smoke refuses an installed Starfield game'
    Assert-True (-not (Get-Process -Name Starfield -ErrorAction SilentlyContinue)) 'UI smoke refuses a running Starfield game'
    [void][IO.Directory]::CreateDirectory($artifactRoot)
    $isolatedRoot = Join-Path $fixtureRoot 'actual-ui'
    $profileRoot = Join-Path $isolatedRoot 'profile'
    $profileRoamingAppData = Join-Path $profileRoot 'AppData\Roaming'
    $tempRoot = Join-Path $isolatedRoot 'temp'
    $runtimeLocalAppData = Join-Path $tempRoot 'runtime-appdata\Local'
    $runtimeRoamingAppData = Join-Path $tempRoot 'runtime-appdata\Roaming'
    $vrRoot = Join-Path $profileRoot 'Documents\Stephanos-openclaw-workspace\vr'
    # Windows PowerShell writes StartupProfileData-NonInteractive to LOCALAPPDATA.
    # Keep that ordinary host cache in the owned temporary area, while the entire
    # disposable USERPROFILE (including every provider/profile/save path) remains
    # under the unchanged-state assertion. No snapshot entries are excluded.
    # The hosted child also initializes this ordinary empty roaming directory.
    # Provision the standard profile skeleton before the baseline snapshot;
    # its directories and any later contents remain fully covered by that snapshot.
    foreach ($directory in @($vrRoot, $profileRoamingAppData, $tempRoot, $runtimeLocalAppData, $runtimeRoamingAppData)) {
        [void][IO.Directory]::CreateDirectory($directory)
    }
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $gameHash = '0' * 64
    $bindingBytes = $utf8.GetBytes(([object[]]@($gameHash, 'ui-fixture', 'fixture') | ConvertTo-Json -Compress))
    $hasher = [Security.Cryptography.SHA256]::Create()
    try { $gameIdentity = ([BitConverter]::ToString($hasher.ComputeHash($bindingBytes))).Replace('-', '').ToLowerInvariant() }
    finally { $hasher.Dispose() }
    # A recent ordinary cache check prevents downloads using the real updater's
    # normal due policy. These labels are fixtures, never installed/qualified proof.
    $cache = [ordered]@{
        schemaVersion = 'stephanos.starfield-vr-provider-cache.v1'
        gameExecutableSha256 = $gameHash; gameVersion = 'ui-fixture'; distribution = 'fixture'
        providers = [ordered]@{}
        updates = [ordered]@{ schemaVersion = 'stephanos.starfield-vr-updates.v1'; providers = [ordered]@{} }
    }
    foreach ($provider in @('mutar-openxr', 'starfield2vr')) {
        $cache.providers[$provider] = [ordered]@{ version = ('ui-fixture-' + $provider); status = 'fixture-not-installed'; files = @() }
        $cache.updates.providers[$provider] = [ordered]@{
            status = 'UI_FIXTURE_NOT_QUALIFIED'; detail = ('Disposable UI fixture: ' + $provider)
            candidate = [ordered]@{ version = ('candidate-fixture-' + $provider); releaseNotes = ('Fixture notes: ' + $provider) }
            check = [ordered]@{ attemptedAtUtc = [DateTime]::UtcNow.ToString('o'); gameIdentity = $gameIdentity; outcome = 'CURRENT_VERSION_RETAINED' }
        }
    }
    [IO.File]::WriteAllText((Join-Path $vrRoot 'starfield-vr-provider-cache.json'), ($cache | ConvertTo-Json -Depth 12), $utf8)
    function Get-UiProfileSnapshot {
        @(Get-ChildItem -LiteralPath $profileRoot -Force -Recurse | Sort-Object FullName | ForEach-Object {
            Assert-True (($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) 'UI fixture contains a reparse point'
            [ordered]@{ path = $_.FullName.Substring($profileRoot.Length); directory = $_.PSIsContainer;
                sha256 = $(if ($_.PSIsContainer) { '' } else { (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }) }
        }) | ConvertTo-Json -Depth 5 -Compress
    }
    $profileBefore = Get-UiProfileSnapshot
    [IO.File]::WriteAllText((Join-Path $artifactRoot 'profile-before.json'), $profileBefore, $utf8)
    [IO.File]::WriteAllText((Join-Path $artifactRoot 'provider-cache-before.json'),
        [IO.File]::ReadAllText((Join-Path $vrRoot 'starfield-vr-provider-cache.json')), $utf8)
    function Save-UiProfileComparison {
        # Retain only the disposable fixture's relative paths/content hashes.
        # The cache is test-authored data; no real profile or save is exported.
        $profileAfter = Get-UiProfileSnapshot
        [IO.File]::WriteAllText((Join-Path $artifactRoot 'profile-after.json'), $profileAfter, $utf8)
        # PS5 ConvertFrom-Json emits a JSON array as one pipeline object. Assign
        # it directly so Compare-Object receives rows instead of nested arrays.
        $beforeRows = $profileBefore | ConvertFrom-Json
        $afterRows = $profileAfter | ConvertFrom-Json
        $comparisonArguments = @{ ReferenceObject = $beforeRows
            DifferenceObject = $afterRows; Property = @('path', 'directory', 'sha256') }
        $changes = @(Compare-Object @comparisonArguments)
        $comparison = [ordered]@{
            schemaVersion = 'stephanos.starfield-vr-hosted-ui-profile-diff.v1'
            profileUnchanged = ($profileAfter -ceq $profileBefore)
            changes = $changes
        } | ConvertTo-Json -Depth 6
        [IO.File]::WriteAllText((Join-Path $artifactRoot 'profile-diff.json'), $comparison, $utf8)
        $cachePath = Join-Path $vrRoot 'starfield-vr-provider-cache.json'
        if (Test-Path -LiteralPath $cachePath -PathType Leaf) {
            Assert-True ((Get-Item -LiteralPath $cachePath).Length -le 1048576) 'Disposable provider cache exceeded its evidence bound'
            [IO.File]::WriteAllText((Join-Path $artifactRoot 'provider-cache-after.json'), [IO.File]::ReadAllText($cachePath), $utf8)
        }
    }
    $sourceBefore = (Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash
    $sourceHead = (& git -C $repositoryRoot rev-parse HEAD | Out-String).Trim()
    Assert-True ($LASTEXITCODE -eq 0 -and $sourceHead -cmatch '^[a-f0-9]{40}$') 'UI smoke requires the checked-out source commit identity'

    # The child waits on stdin until it is assigned to this new job. On a test
    # timeout only this child and its descendants are terminated; no process-name
    # kill, unrelated process, production job or real user profile is involved.
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
namespace Stephanos.Starfield.UiSmoke {
    public sealed class OwnedJob : IDisposable {
        [StructLayout(LayoutKind.Sequential)] struct BasicLimits {
            public long ProcessTime, JobTime;
            public uint Flags;
            public UIntPtr MinimumWorkingSet, MaximumWorkingSet;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass, SchedulingClass;
        }
        [StructLayout(LayoutKind.Sequential)] struct IoCounters { public ulong A, B, C, D, E, F; }
        [StructLayout(LayoutKind.Sequential)] struct Limits {
            public BasicLimits Basic;
            public IoCounters Io;
            public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
        }
        [StructLayout(LayoutKind.Sequential)] struct Accounting {
            public long User, Kernel, PeriodUser, PeriodKernel;
            public uint PageFaults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
        }
        [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
        [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job, int type, ref Limits info, uint length);
        [DllImport("kernel32.dll", SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job, int type, out Accounting info, uint length, IntPtr returned);
        [DllImport("kernel32.dll", SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
        [DllImport("kernel32.dll", SetLastError=true)] static extern bool TerminateJobObject(IntPtr job, uint exitCode);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        private IntPtr handle;
        public OwnedJob() {
            handle = CreateJobObject(IntPtr.Zero, null);
            if (handle == IntPtr.Zero) throw new Win32Exception();
            Limits limits = new Limits(); limits.Basic.Flags = 0x2000; // KILL_ON_JOB_CLOSE
            if (!SetInformationJobObject(handle, 9, ref limits, (uint)Marshal.SizeOf(typeof(Limits)))) {
                int error = Marshal.GetLastWin32Error(); Dispose(); throw new Win32Exception(error);
            }
        }
        public void Assign(System.Diagnostics.Process child) {
            if (!AssignProcessToJobObject(handle, child.Handle)) throw new Win32Exception();
        }
        public uint ActiveProcesses {
            get {
                Accounting info;
                if (!QueryInformationJobObject(handle, 1, out info, (uint)Marshal.SizeOf(typeof(Accounting)), IntPtr.Zero)) throw new Win32Exception();
                return info.ActiveProcesses;
            }
        }
        public void Terminate() { if (!TerminateJobObject(handle, 87)) throw new Win32Exception(); }
        public void Dispose() { if (handle != IntPtr.Zero) { CloseHandle(handle); handle = IntPtr.Zero; } }
    }
}
'@
    $harness = @'
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if ([Console]::ReadLine() -cne $env:STEPHANOS_UI_SMOKE_ADMISSION) { throw 'UI child was not admitted to its owned job' }
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::SetUnhandledExceptionMode([System.Windows.Forms.UnhandledExceptionMode]::ThrowException)
$uiSmokeState = [pscustomobject]@{ Step = 0; Ticks = 0; Error = ''; MainClosing = 0; UpdatesClosing = 0; MainCloseClicked = $false; Deadline = [DateTime]::UtcNow.AddSeconds(40) }
function Assert-UiSmoke {
    param($Condition, [string]$Message)
    if (-not $Condition) { throw $Message }
}
function Save-UiSmokeForm {
    param([System.Windows.Forms.Form]$Window, [string]$Name)
    Assert-UiSmoke ($Window.Visible -and $Window.IsHandleCreated) 'Screenshot requires the actual visible form'
    $Window.Refresh()
    $bitmap = New-Object System.Drawing.Bitmap($Window.Width, $Window.Height)
    try {
        $Window.DrawToBitmap($bitmap, (New-Object System.Drawing.Rectangle(0, 0, $Window.Width, $Window.Height)))
        $bitmap.Save((Join-Path $env:STEPHANOS_UI_SMOKE_ARTIFACTS $Name), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $bitmap.Dispose() }
}
$uiSmokeTimer = New-Object System.Windows.Forms.Timer
$uiSmokeTimer.Interval = 100
$uiSmokeTimer.Add_Tick({
    try {
        $uiSmokeState.Ticks += 1
        Assert-UiSmoke ([DateTime]::UtcNow -lt $uiSmokeState.Deadline) 'Actual splash interaction timed out'
        Assert-UiSmoke ([System.Windows.Forms.Application]::MessageLoop) 'No real Windows Forms event loop'
        Assert-UiSmoke (-not $processState.ProviderBusy -and -not $processState.Slot -and -not $processState.Readiness -and -not $processState.Launch) 'A provider launch stage started'
        Assert-UiSmoke (-not $monitorState.Process -and -not $monitorState.PrepareDispatched -and -not $monitorState.RunId -and -not $monitorState.GameProcess) 'A Hybrid/game operation started'
        Assert-UiSmoke (-not $starfield2VrButton.Enabled) 'Unqualified fourth provider became enabled'
        switch ($uiSmokeState.Step) {
            0 {
                Assert-UiSmoke ($form.Visible -and $form.IsHandleCreated) 'Actual splash was not shown'
                Assert-UiSmoke ($workspaceRoot -ceq (Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace')) 'Splash escaped the disposable workspace'
                foreach ($profile in @($ProfilePath, $MutarProfilePath, $Starfield2VrProfilePath)) {
                    Assert-UiSmoke ($profile.StartsWith($workspaceRoot + '\', [StringComparison]::OrdinalIgnoreCase) -and -not (Test-Path -LiteralPath $profile)) 'UI test adopted a real launch profile'
                }
                Assert-UiSmoke (-not $simulationEnabled -and -not $vorpxButton.Enabled -and -not $mutarButton.Enabled) 'Disposable fixture exposed a launchable or simulated native route'
                $cards = @($vorpxCard, $mutarCard, $hybridCard, $starfield2VrCard)
                $titles = @('VorpX Baseline', 'Mutar / OpenXR', 'Hybrid / Stephanos VR', 'Starfield2VR')
                for ($index = 0; $index -lt 4; $index++) {
                    $card = $cards[$index]
                    Assert-UiSmoke ($card.Panel.Parent -eq $form -and $card.Panel.Visible -and $card.Title.Text -ceq $titles[$index]) 'Actual provider card missing or misidentified'
                    Assert-UiSmoke ($form.ClientRectangle.Contains($card.Panel.Bounds) -and $card.Button.Visible) 'Provider card is outside the visible form'
                    if ($index -gt 0) { Assert-UiSmoke (-not $cards[$index - 1].Panel.Bounds.IntersectsWith($card.Panel.Bounds)) 'Provider cards overlap' }
                }
                Assert-UiSmoke ($starfield2VrCard.Status.Text -ceq 'ATTENDED TEST - HOST APPROVAL REQUIRED') 'Fourth card did not show its required host approval'
                $form.Add_FormClosing({ $uiSmokeState.MainClosing += 1 })
                $updatesForm.Add_FormClosing({ $uiSmokeState.UpdatesClosing += 1 })
                $uiSmokeState.Step = 1
            }
            1 {
                if ($updatesState.Process -or -not $updatesState.Projection) { return }
                Assert-UiSmoke ($updatesState.Projection.ok -and $updatesState.Projection.status -ceq 'READY' -and -not $updatesState.Error) 'The real updater did not return its cached projection'
                Assert-UiSmoke (@($updatesState.Projection.providers).Count -eq 2) 'Updater provider identities missing'
                Save-UiSmokeForm -Window $form -Name 'starfield-four-card.png'
                $updatesButton.PerformClick()
                $uiSmokeState.Step = 2
            }
            2 {
                Assert-UiSmoke ($updatesForm.Visible -and $updatesForm.Owner -eq $form -and $updatesProvider.Items.Count -eq 2) 'Updates button did not open its actual provider form'
                Assert-UiSmoke ($updatesProvider.SelectedIndex -eq 0 -and $updatesNotes.Text.Contains('Fixture notes: mutar-openxr')) 'MutaR projection did not reach the Updates controls'
                $updatesProvider.SelectedIndex = 1
                $uiSmokeState.Step = 3
            }
            3 {
                Assert-UiSmoke ($updatesProvider.SelectedIndex -eq 1 -and $updatesSummary.Text.Contains('ui-fixture-starfield2vr') -and $updatesNotes.Text.Contains('Fixture notes: starfield2vr')) 'Provider selection did not update the actual view'
                Assert-UiSmoke (-not $updatesRollback.Enabled -and -not $updatesExperimental.Checked) 'Unqualified Updates state exposed rollback or experimental opt-in'
                Save-UiSmokeForm -Window $updatesForm -Name 'starfield-updates.png'
                $updatesForm.Close()
                $uiSmokeState.Step = 4
            }
            4 {
                Assert-UiSmoke (-not $updatesForm.Visible -and -not $updatesForm.IsDisposed -and $form.Visible -and $uiSmokeState.UpdatesClosing -eq 1) 'Updates close did not hide only the owned dialog'
                $updatesButton.PerformClick()
                $uiSmokeState.Step = 5
            }
            5 {
                Assert-UiSmoke ($updatesForm.Visible -and $updatesProvider.SelectedIndex -eq 1) 'Updates did not reopen with its provider selection'
                $updatesForm.Close()
                $uiSmokeState.Step = 6
            }
            6 {
                Assert-UiSmoke (-not $updatesForm.Visible -and $uiSmokeState.UpdatesClosing -eq 2 -and -not $updatesState.Process) 'Updates did not settle before main close'
                $uiSmokeState.MainCloseClicked = $true
                $uiSmokeState.Step = 7
                $closeButton.PerformClick()
            }
        }
    } catch {
        $uiSmokeState.Error = $_.Exception.Message
        $uiSmokeTimer.Stop()
        if ($form -and -not $form.IsDisposed) { $form.Close() }
    }
})
$uiSmokePassed = $false
try {
    $uiSmokeTimer.Start()
    # Dot-source the complete real entry point. No functions, process adapters,
    # controls, profiles, qualification results or production timers are mocked.
    . $env:STEPHANOS_UI_SMOKE_SPLASH
    Assert-UiSmoke (-not $uiSmokeState.Error) $uiSmokeState.Error
    Assert-UiSmoke ($uiSmokeState.Step -eq 7 -and $uiSmokeState.Ticks -ge 7 -and $uiSmokeState.MainCloseClicked -and $uiSmokeState.MainClosing -eq 1) 'Actual close/event-loop sequence was incomplete'
    Assert-UiSmoke ($form.IsDisposed -and $updatesForm.IsDisposed -and $splashOwnedChildren.Count -eq 0 -and -not $updatesState.Process) 'Splash left a form or owned helper unresolved'
    $uiSmokePassed = $true
} catch { $uiSmokeState.Error = $_.Exception.Message }
finally {
    $uiSmokeTimer.Stop(); $uiSmokeTimer.Dispose()
    $uiReceipt = [ordered]@{
        schemaVersion = 'stephanos.starfield-vr-hosted-ui-smoke.v1'; passed = $uiSmokePassed
        scope = 'disposable-hosted-windows-ui-only'; sourceSha256 = (Get-FileHash -LiteralPath $env:STEPHANOS_UI_SMOKE_SPLASH -Algorithm SHA256).Hash
        eventLoopTicks = $uiSmokeState.Ticks; completedStep = $uiSmokeState.Step
        mainClosingEvents = $uiSmokeState.MainClosing; updatesClosingEvents = $uiSmokeState.UpdatesClosing
        error = $uiSmokeState.Error; nativeDeviceCommissioned = $false; providerQualificationProven = $false
    } | ConvertTo-Json -Depth 5
    [IO.File]::WriteAllText((Join-Path $env:STEPHANOS_UI_SMOKE_ARTIFACTS 'interaction.json'), $uiReceipt, (New-Object Text.UTF8Encoding($false)))
}
if (-not $uiSmokePassed) { exit 1 }
'@
    $harnessPath = Join-Path $isolatedRoot 'actual-splash-ui.ps1'
    $harnessTokens = $null; $harnessErrors = $null
    [void][Management.Automation.Language.Parser]::ParseInput($harness, [ref]$harnessTokens, [ref]$harnessErrors)
    Assert-True ($harnessErrors.Count -eq 0) 'Actual UI child harness has PowerShell parse errors'
    [IO.File]::WriteAllText($harnessPath, $harness, $utf8)
    $child = New-Object Diagnostics.Process
    $child.StartInfo = New-MonitorProcessStartInfo -Executable (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -Arguments @('-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', $harnessPath)
    $child.StartInfo.WorkingDirectory = $isolatedRoot
    $admission = [guid]::NewGuid().ToString('N')
    foreach ($entry in @{
        USERPROFILE = $profileRoot; HOMEDRIVE = [IO.Path]::GetPathRoot($profileRoot).TrimEnd('\')
        HOMEPATH = $profileRoot.Substring([IO.Path]::GetPathRoot($profileRoot).Length - 1)
        LOCALAPPDATA = $runtimeLocalAppData; APPDATA = $runtimeRoamingAppData
        TEMP = $tempRoot; TMP = $tempRoot
        PSModuleAnalysisCachePath = (Join-Path $tempRoot 'PowerShellCommandAnalysisCache')
        STEPHANOS_UI_SMOKE_ADMISSION = $admission; STEPHANOS_UI_SMOKE_SPLASH = $sourcePath; STEPHANOS_UI_SMOKE_ARTIFACTS = $artifactRoot
    }.GetEnumerator()) { $child.StartInfo.EnvironmentVariables[$entry.Key] = $entry.Value }
    $job = New-Object Stephanos.Starfield.UiSmoke.OwnedJob
    $started = $false; $assigned = $false; $childDisposed = $false; $uiPipe = $null
    $failure = ''; $activeAfterExit = $null; $profileUnchanged = $false; $images = @()
    try {
        $start = Start-MonitorProcess -Process $child
        $started = $start.Started
        Assert-True ($started -and -not $start.Error) 'UI child did not start with safe stdin encoding'
        $uiPipe = New-Object Stephanos.Starfield.MonitorPipe($child)
        $job.Assign($child); $assigned = $true
        $child.StandardInput.WriteLine($admission); $uiPipe.CloseInput()
        Assert-True ($child.WaitForExit(55000)) 'Actual UI child exceeded the bounded deadline'
        $observed = Wait-FixtureMessages -Process $child -Pipe $uiPipe -Milliseconds 1000
        Assert-True ($observed.Complete -and -not $observed.Fault -and $child.ExitCode -eq 0) ('Actual UI child failed: ' + $uiPipe.ErrorText)
        [void]$splashOwnedChildren.Remove($child)
        $uiPipe.Dispose(); $uiPipe = $null; $childDisposed = $true
        $activeAfterExit = $job.ActiveProcesses
        Assert-True ($activeAfterExit -eq 0) 'Owned UI descendants survived normal close'
        Save-UiProfileComparison
        $profileUnchanged = (Get-UiProfileSnapshot) -ceq $profileBefore
        Assert-True $profileUnchanged 'Actual UI modified provider/profile/save state or created an unexpected profile file'
        Assert-True ((Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash -ceq $sourceBefore) 'Actual splash source changed during the test'
        $receipt = Get-Content -LiteralPath (Join-Path $artifactRoot 'interaction.json') -Raw | ConvertFrom-Json
        Assert-True ($receipt.passed -and $receipt.sourceSha256 -ceq $sourceBefore) 'UI receipt is missing or belongs to different source'
        foreach ($name in @('starfield-four-card.png', 'starfield-updates.png')) {
            $imagePath = Join-Path $artifactRoot $name
            $imageSize = (Get-Item -LiteralPath $imagePath).Length
            Assert-True ($imageSize -gt 4096) 'Actual form image is missing or empty'
            $images += [ordered]@{ name = $name; bytes = $imageSize; sha256 = (Get-FileHash -LiteralPath $imagePath -Algorithm SHA256).Hash }
        }
        $owner = Enter-StarfieldSplashOwner
        Assert-True $owner 'Splash singleton survived the completed child'
        Exit-StarfieldSplashOwner -Mutex $owner -Children (New-Object 'System.Collections.Generic.List[System.Diagnostics.Process]')
    } catch { $failure = $_.Exception.Message }
    finally {
        if ($started -and -not $childDisposed) {
            if (-not $child.HasExited) { try { $child.StandardInput.Close() } catch {} }
            if ($assigned -and $job.ActiveProcesses -ne 0) { $job.Terminate() }
            # If job assignment failed, stdin EOF ends this still-unadmitted child;
            # it has not reached Add-Type or the production splash entry point.
            if (-not $child.WaitForExit(5000)) { $failure = 'UI child cleanup could not be proven' }
            if ($child.HasExited) {
                [void]$splashOwnedChildren.Remove($child)
                if ($uiPipe) { $uiPipe.Dispose(); $uiPipe = $null }
                else { $child.Dispose() }
                $childDisposed = $true
            }
        }
        if ($assigned) {
            if ($job.ActiveProcesses -ne 0) {
                $failure = 'Owned UI descendants required forced cleanup'
                $job.Terminate()
                $settleBy = [DateTime]::UtcNow.AddSeconds(5)
                while ($job.ActiveProcesses -ne 0 -and [DateTime]::UtcNow -lt $settleBy) { [Threading.Thread]::Sleep(20) }
            }
            $activeAfterExit = $job.ActiveProcesses
            if ($activeAfterExit -ne 0) { $failure = 'Owned UI descendant cleanup could not be proven' }
        }
        $job.Dispose()
        if (-not $childDisposed) { $child.Dispose() }
        if (-not (Test-Path -LiteralPath (Join-Path $artifactRoot 'profile-diff.json'))) {
            try { Save-UiProfileComparison }
            catch { $failure += '; profile evidence unavailable: ' + $_.Exception.Message }
        }
        if (Test-Path -LiteralPath $isolatedRoot) { Remove-Item -LiteralPath $isolatedRoot -Recurse -Force }
        $cleanupReceipt = [ordered]@{ schemaVersion = 'stephanos.starfield-vr-hosted-ui-cleanup.v1'; passed = (-not $failure)
            sourceHead = $sourceHead; sourceSha256 = $sourceBefore; images = $images
            ownedActiveProcesses = $activeAfterExit; providerProfileAndSaveTreeUnchanged = $profileUnchanged
            disposableProfileRemoved = (-not (Test-Path -LiteralPath $isolatedRoot)); error = $failure
            nativeDeviceCommissioned = $false; providerQualificationProven = $false
        } | ConvertTo-Json -Depth 5
        [IO.File]::WriteAllText((Join-Path $artifactRoot 'cleanup.json'), $cleanupReceipt, $utf8)
    }
    Assert-True (-not $failure) $failure
}
function Invoke-Fixture {
    param([string]$Name, [scriptblock]$Action)
    & $Action
    $script:testCount += 1
    Write-Output ('PASS ' + $Name)
}
function Restore-SourceFunction {
    param([string]$Name)
    $definition = $definitions[$Name] -replace ('^function ' + [regex]::Escape($Name)), ('function script:' + $Name)
    . ([scriptblock]::Create($definition))
}
function New-FakeControl {
    $control = [pscustomobject]@{ Text = ''; Enabled = $true; Visible = $true; ForeColor = $null; BackColor = $null; Width = 0; SelectionStart = 0; TextLength = 0 }
    $control | Add-Member -MemberType ScriptMethod -Name ScrollToCaret -Value {}
    return $control
}
function Reset-MonitorFixture {
    $script:monitorBridgeSha256 = 'a' * 64
    $script:monitorRunnerSha256 = 'b' * 64
    $script:processState = [pscustomobject]@{ ProviderBusy = $false; CloseRequested = $false }
    $inputWriter = New-Object System.IO.StringWriter
    $pipe = [pscustomobject]@{ Permit = $true; PermitCalls = 0; CloseCalls = 0; Writer = $inputWriter; InputAtClose = '' }
    $pipe | Add-Member -MemberType ScriptMethod -Name PermitForeground -Value { $this.PermitCalls += 1; return $this.Permit }
    $pipe | Add-Member -MemberType ScriptMethod -Name CloseInput -Value { $this.CloseCalls += 1; $this.InputAtClose = $this.Writer.ToString() }
    $script:monitorState = [pscustomobject]@{
        Process = [pscustomobject]@{ Id = 7331; HasExited = $false; StandardInput = $inputWriter }
        Pipe = $pipe; Channel = ('c' * 32); RequestSequence = 0L; EventSequence = 0L
        PendingPrepare = $false; PrepareDispatched = $false; CloseRequested = $false; CloseSent = $false
        ClosedReceived = $false; TransportFailed = $false; ProviderSlotReleased = $true; SafeToClose = $true
        DurableCustodyReleased = $true; DurableCustodyReason = 'fixture-no-custody'
        Busy = $false; Mode = 'ready'; AllowedActions = @('prepare', 'close'); ConfirmationToken = $null
        RunId = $null; GameProcess = $null; GameProcessIdentity = $null; WitnessedRunId = $null; Result = $null; DetailText = ''; FocusAttemptedRunId = ''; FocusAttemptCount = 0
        LastCleanupDiagnosticKey = ''; StartedAtUtc = $null; ExitedAtUtc = $null
    }
    $script:focusRetryTimer = [pscustomobject]@{ StartCalls = 0; StopCalls = 0 }
    $focusRetryTimer | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.StartCalls += 1 }
    $focusRetryTimer | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.StopCalls += 1 }
    $script:vorpxProfileConfigured = $true
    $script:mutarProfileConfigured = $true
    $script:mutarPackageStaged = $true
    $script:starfield2VrProfileConfigured = $true
    $script:starfield2VrPackageStaged = $true
    foreach ($name in @('hybridButton', 'statusLabel', 'statusHint', 'progressFill', 'detailsBox', 'detailsButton', 'closeButton', 'vorpxButton', 'mutarButton', 'starfield2VrButton', 'simulationPanel')) {
        Set-Variable -Scope Script -Name $name -Value (New-FakeControl)
    }
    $script:hybridCard = [pscustomobject]@{ Status = (New-FakeControl) }
}
function New-StateFrame {
    param([string]$Mode = 'ready')
    $frame = [ordered]@{
        schema = $monitorProtocol; channel = $monitorState.Channel; eventSequence = 1; type = 'state'
        childPid = $monitorState.Process.Id; bridgeSha256 = $monitorBridgeSha256; runnerSha256 = $monitorRunnerSha256
        mode = $Mode; busy = $false; allowedActions = @('prepare', 'close'); runId = $null; process = $null
        confirmationToken = $null; outcome = $null; cleanupComplete = $false; normalExitProven = $false
        analysisAccepted = $false; bundleEvidenceIntegrityVerified = $false; unresolvedChild = $false
        playableVRProven = $false; safeToClose = $true; providerSlotReleased = $true
        resultZip = $null; resultDirectory = $null; error = $null
    }
    if ($Mode -eq 'waiting') {
        $frame.allowedActions = @('confirm', 'cancel', 'close')
        $frame.runId = '1' * 32
        $frame.process = [ordered]@{ pid = 54321; createdFileTime = '134384678410182997' }
        $frame.confirmationToken = '2' * 32
        $frame.safeToClose = $false
        $frame.providerSlotReleased = $false
    }
    return $frame
}
function Send-FixtureFrame {
    param($Frame)
    Receive-MonitorEvent -Line ($Frame | ConvertTo-Json -Depth 8 -Compress)
}
function Wait-FixtureMessages {
    param($Process, $Pipe, [int]$Milliseconds = 5000)
    $deadline = [DateTime]::UtcNow.AddMilliseconds($Milliseconds)
    $lines = New-Object System.Collections.Generic.List[string]
    do {
        $line = $null
        while ($Pipe.TryRead([ref]$line)) { $lines.Add($line) }
        if ($Process.HasExited -and $Pipe.Drained) { break }
        [System.Threading.Thread]::Sleep(10)
    } while ([DateTime]::UtcNow -lt $deadline)
    return [pscustomobject]@{ Lines = $lines.ToArray(); Complete = ($Process.HasExited -and $Pipe.Drained); Fault = $Pipe.Fault }
}
function Get-FixtureEncodingSignature {
    param([System.Text.Encoding]$Encoding)
    return ([string]$Encoding.CodePage + ':' + [BitConverter]::ToString($Encoding.GetPreamble()) + ':' +
        $Encoding.EncoderFallback.GetType().FullName + ':' + $Encoding.DecoderFallback.GetType().FullName)
}
function Invoke-FixtureWireCapture {
    param([string]$Wire, [switch]$LegacyStart)
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = New-MonitorProcessStartInfo -Executable $python.Executable -Arguments @('-I', '-S', '-B', '-u', '-c',
        "import json,sys;raw=sys.stdin.buffer.read(8192);print(json.dumps({'hex':raw.hex()}))")
    if ($LegacyStart) { Assert-True ($process.Start()) 'Legacy control could not start' }
    else {
        $start = Start-MonitorProcess -Process $process
        Assert-True ($start.Started -and -not $start.Error) 'Scoped wire fixture could not start'
    }
    $reader = New-Object Stephanos.Starfield.MonitorPipe($process)
    try {
        $process.StandardInput.WriteLine($Wire)
        $process.StandardInput.Flush()
        $reader.CloseInput()
        $response = Wait-FixtureMessages -Process $process -Pipe $reader
        Assert-True ($response.Complete -and $process.ExitCode -eq 0 -and -not $response.Fault -and $response.Lines.Count -eq 1) 'Raw wire fixture did not finish'
        return ($response.Lines[0] | ConvertFrom-Json).hex
    } finally {
        $reader.CloseInput()
        if ($process.HasExited) { [void]$splashOwnedChildren.Remove($process); $reader.Dispose() }
    }
}

try {
    Invoke-Fixture 'PowerShell source parses and actual C# channel compiles' {
        Assert-True ($parseErrors.Count -eq 0) 'PowerShell parse errors'
        Assert-True ([Stephanos.Starfield.MonitorPipe]::QuoteArgument('a"b') -ceq '"a\"b"') 'Embedded quote escaping changed'
        Assert-True ([Stephanos.Starfield.MonitorPipe]::QuoteArgument('C:\folder with spaces\') -ceq '"C:\folder with spaces\\"') 'Trailing slash escaping changed'
        Assert-True ([Stephanos.Starfield.MonitorPipe]::FocusBoundGame(0, '') -ceq 'game-identity-missing') 'The native focus helper lost its fail-closed process identity check'
    }
    Invoke-Fixture 'fourth provider never escapes shared custody or profile holds' {
        $sourceFourthControl = $ast.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq 'Test-Starfield2VrFourthCardUiEnabled' }, $true)
        Assert-True ($null -ne $sourceFourthControl) 'Expected the actual source fourth-card UI gate'
        Set-Item -LiteralPath 'Function:script:Test-Starfield2VrFourthCardUiEnabled' -Value ($sourceFourthControl.Body.GetScriptBlock())
        $script:EnableStarfield2VrAttendedFourthCard = $false
        Reset-MonitorFixture
        $monitorState.Process = $null
        Set-MonitorProviderControls
        Assert-True ($vorpxButton.Enabled -and $mutarButton.Enabled -and -not $starfield2VrButton.Enabled) 'Default disabled fourth card changed other provider controls'
        $script:EnableStarfield2VrAttendedFourthCard = $true
        Set-MonitorProviderControls
        Assert-True ($vorpxButton.Enabled -and $mutarButton.Enabled -and $starfield2VrButton.Enabled) 'Explicitly enabled staged fourth provider is unavailable'
        $starfield2VrPackageStaged = $false
        Set-MonitorProviderControls
        Assert-True ($vorpxButton.Enabled -and $mutarButton.Enabled -and -not $starfield2VrButton.Enabled) 'Unstaged fourth package enabled or blocked other routes'
        $starfield2VrPackageStaged = $true
        $monitorState.DurableCustodyReleased = $false
        Set-MonitorProviderControls
        Assert-True (-not $vorpxButton.Enabled -and -not $mutarButton.Enabled -and -not $starfield2VrButton.Enabled) 'Fourth provider escaped durable custody'
        $monitorState.DurableCustodyReleased = $true
        $starfield2VrProfileConfigured = $false
        Set-MonitorProviderControls
        Assert-True ($vorpxButton.Enabled -and $mutarButton.Enabled -and -not $starfield2VrButton.Enabled) 'Unconfigured fourth profile enabled or blocked other routes'
        $starfield2VrProfileConfigured = $true
        $processState.ProviderBusy = $true
        Set-MonitorProviderControls
        Assert-True (-not $starfield2VrButton.Enabled) 'Fourth provider escaped an active launch'
        $script:EnableStarfield2VrAttendedFourthCard = $false
    }
    Invoke-Fixture 'serialized qualification cannot enable Starfield2VR before the native owner is commissioned' {
        $providerCachePath = Join-Path $fixtureRoot 'provider-cache.json'
        $packagePath = Join-Path $fixtureRoot 'provider-payload-fixture.bin'
        [System.IO.File]::WriteAllText($packagePath, 'fixture, never executable')
        $proof = [ordered]@{ schemaVersion = 'stephanos.starfield-vr-provider-qualification.v1'; verdict = 'STARFIELD_VR_PROVIDER_QUALIFIED';
            provider = 'starfield2vr'; repository = 'Kingmemarley/Starfield2VR'; candidateDigest = ('a' * 64) }
        $package = [ordered]@{ status = 'verified-source'; repository = 'Kingmemarley/Starfield2VR'; candidateDigest = ('a' * 64);
            qualification = $proof; files = @([ordered]@{ path = $packagePath }) }
        $cache = [ordered]@{ providers = [ordered]@{ 'mutar-openxr' = $package } }
        [System.IO.File]::WriteAllText($providerCachePath, ($cache | ConvertTo-Json -Depth 12))
        Assert-True (-not (Test-ProviderPackageStaged -Provider 'starfield2vr')) 'MutaR-only cache enabled Starfield2VR'
        $cache.providers['starfield2vr'] = $package
        [System.IO.File]::WriteAllText($providerCachePath, ($cache | ConvertTo-Json -Depth 12))
        Assert-True (-not (Test-ProviderPackageStaged -Provider 'starfield2vr')) 'Self-declared qualification enabled the fourth provider'
        Assert-True (Test-ProviderPackageStaged -Provider 'mutar-openxr') 'The native qualification hold incorrectly blocked existing MutaR'
        $package.status = 'STAGED_AWAITING_QUALIFICATION'
        [System.IO.File]::WriteAllText($providerCachePath, ($cache | ConvertTo-Json -Depth 12))
        Assert-True (-not (Test-ProviderPackageStaged -Provider 'starfield2vr')) 'Unqualified candidate enabled fourth provider'
        $package.status = 'verified-source'
        $proof.candidateDigest = 'b' * 64
        [System.IO.File]::WriteAllText($providerCachePath, ($cache | ConvertTo-Json -Depth 12))
        Assert-True (-not (Test-ProviderPackageStaged -Provider 'starfield2vr')) 'Qualification from another candidate enabled fourth provider'
    }
    Invoke-Fixture 'updates projection refuses foreign providers, duplicate identities and boolean substitutions' {
        $entry = [ordered]@{ provider = 'starfield2vr'; label = 'Starfield2VR'; currentVersion = 'v1'; candidateVersion = 'v2';
            status = 'AWAITING_QUALIFICATION'; detail = 'Current version retained'; releaseNotes = 'Fixture notes';
            pinned = $false; experimentalOptIn = $false; canRollback = $false }
        $result = [ordered]@{ schemaVersion = 'stephanos.starfield-vr-updates-status.v1'; ok = $true; status = 'READY';
            detail = 'Fixture projection'; providers = @($entry) }
        $parsed = ConvertFrom-UpdatesProjection -Line ($result | ConvertTo-Json -Depth 8 -Compress)
        Assert-True (-not $parsed.providers[0].canRollback -and $parsed.providers[0].provider -ceq 'starfield2vr') 'Update projection changed candidate identity or rollback status'
        $entry.canRollback = 'false'
        Assert-Throws { ConvertFrom-UpdatesProjection -Line ($result | ConvertTo-Json -Depth 8 -Compress) } 'Truthy string enabled rollback'
        $entry.canRollback = $false
        $entry.provider = 'foreign-provider'
        Assert-Throws { ConvertFrom-UpdatesProjection -Line ($result | ConvertTo-Json -Depth 8 -Compress) } 'Foreign update provider accepted'
        $entry.provider = 'starfield2vr'
        $result.providers = @($entry, $entry)
        Assert-Throws { ConvertFrom-UpdatesProjection -Line ($result | ConvertTo-Json -Depth 8 -Compress) } 'Duplicate update identity accepted'
        Assert-Throws { ConvertFrom-UpdatesProjection -Line ('x' * 32769) } 'Unbounded update output accepted'
        Assert-True ((Get-UpdatesDisplayText -Value ('a' + [char]0 + 'b' + ('x' * 100)) -Limit 5) -ceq 'abxxx') 'Update display text is not bounded or control-safe'
    }
    Invoke-Fixture 'ready handshake cannot synthesize preparation or confirmation' {
        Reset-MonitorFixture
        Send-FixtureFrame (New-StateFrame)
        Assert-True ($monitorState.Process.StandardInput.ToString().Length -eq 0) 'Ready synthesized a command'
        Assert-True ($monitorState.Pipe.CloseCalls -eq 0) 'Ready prematurely closed the command stream'
        Assert-True (Send-MonitorCommand -Command 'close') 'Explicit terminal close was refused'
        $sent = $monitorState.Pipe.InputAtClose | ConvertFrom-Json
        Assert-True ($sent.command -ceq 'close' -and $sent.sequence -eq 1 -and $monitorState.Pipe.CloseCalls -eq 1) 'Terminal close did not flush its command before releasing input'
        Assert-True (-not (Send-MonitorCommand -Command 'close') -and $monitorState.RequestSequence -eq 1) 'Terminal close was dispatched twice'
        Reset-MonitorFixture
        Assert-True (Send-MonitorCommand -Command 'cancel') 'Explicit terminal cancellation was refused'
        $sent = $monitorState.Pipe.InputAtClose | ConvertFrom-Json
        Assert-True ($sent.command -ceq 'cancel' -and $monitorState.Pipe.CloseCalls -eq 1 -and $monitorState.CloseSent) 'Terminal cancellation did not release input'
        Assert-True (-not (Send-MonitorCommand -Command 'close') -and $monitorState.RequestSequence -eq 1) 'Cancellation admitted a second terminal command'
    }
    Invoke-Fixture 'waiting receipt requires the actual confirmation dispatch' {
        Reset-MonitorFixture
        Send-FixtureFrame (New-StateFrame 'waiting')
        Assert-True ($monitorState.FocusAttemptCount -eq 1 -and $focusRetryTimer.StartCalls -eq 0) 'Unknown HWND identity caused an unbounded retry'
        Assert-True ($monitorState.Process.StandardInput.ToString().Length -eq 0) 'Waiting synthesized confirmation'
        Assert-True (Send-MonitorCommand -Command 'confirm') 'Explicit confirmation was refused'
        $sent = $monitorState.Process.StandardInput.ToString() | ConvertFrom-Json
        Assert-True ($sent.command -ceq 'confirm' -and $sent.sequence -eq 1) 'Wrong command sequence'
        Assert-True ($sent.pid -eq 54321 -and $sent.createdFileTime -ceq '134384678410182997') 'Game identity lost precision'
        Assert-True ($sent.confirmationToken -ceq ('2' * 32) -and $sent.runId -ceq ('1' * 32)) 'Confirmation was not bound'
        Assert-True ($monitorState.Pipe.PermitCalls -eq 1) 'Foreground was not delegated to exact child'
        Assert-True ($monitorState.Busy -and -not $monitorState.ProviderSlotReleased -and -not $monitorState.DurableCustodyReleased) 'Mutation was not reserved before writing'
        Assert-True (-not (Send-MonitorCommand -Command 'confirm')) 'Double click dispatched again'
    }
    Invoke-Fixture 'same-run game identity drift is rejected before confirmation state changes' {
        foreach ($variant in @('pid', 'birth')) {
            Reset-MonitorFixture
            Send-FixtureFrame (New-StateFrame 'waiting')
            $changed = New-StateFrame 'waiting'
            $changed.eventSequence = 2
            if ($variant -ceq 'pid') { $changed.process.pid = 54322 }
            else { $changed.process.createdFileTime = '134384678410182998' }
            $correctRefusal = $false
            try { Send-FixtureFrame $changed }
            catch { $correctRefusal = $_.Exception.Message -ceq 'monitor-state-game-identity-drift' }
            Assert-True $correctRefusal ('Native run identity changed without refusal: ' + $variant)
            Assert-True ($monitorState.RunId -ceq ('1' * 32) -and $monitorState.GameProcess.pid -eq 54321 -and
                $monitorState.GameProcess.createdFileTime -ceq '134384678410182997') 'Rejected drift replaced game identity'
            Assert-True ($monitorState.ConfirmationToken -ceq ('2' * 32) -and
                $monitorState.Process.StandardInput.ToString().Length -eq 0) 'Rejected drift changed confirmation authority'
        }
    }
    Invoke-Fixture 'null-process cleanup frame does not erase the same-run game identity' {
        Reset-MonitorFixture
        Send-FixtureFrame (New-StateFrame 'waiting')
        $withoutGame = New-StateFrame 'waiting'
        $withoutGame.eventSequence = 2
        $withoutGame.process = $null
        $withoutGame.allowedActions = @('cancel', 'close')
        $withoutGame.confirmationToken = $null
        Send-FixtureFrame $withoutGame
        Assert-True (-not $monitorState.GameProcess -and
            $monitorState.GameProcessIdentity.pid -eq 54321 -and
            $monitorState.GameProcessIdentity.createdFileTime -ceq '134384678410182997') 'Cleanup frame erased the original game identity'
        $retarget = New-StateFrame 'waiting'
        $retarget.eventSequence = 3
        $retarget.process.pid = 54322
        $rejected = $false
        try { Send-FixtureFrame $retarget }
        catch { $rejected = $_.Exception.Message -ceq 'monitor-state-game-identity-drift' }
        Assert-True $rejected 'Same-run process retarget after a null frame was accepted'
        Assert-True ($monitorState.GameProcessIdentity.pid -eq 54321 -and
            $monitorState.Process.StandardInput.ToString().Length -eq 0) 'Rejected retarget changed identity or sent confirmation'
    }
    Invoke-Fixture 'one child cannot replace the native run ID after waiting or a null cleanup frame' {
        foreach ($variant in @('direct', 'null-gap')) {
            Reset-MonitorFixture
            Send-FixtureFrame (New-StateFrame 'waiting')
            Assert-True ($monitorState.WitnessedRunId -ceq ('1' * 32)) 'Initial run identity was not witnessed'
            if ($variant -ceq 'null-gap') {
                $missing = New-StateFrame 'waiting'
                $missing.eventSequence = 2
                $missing.runId = $null
                $missing.process = $null
                $missing.confirmationToken = $null
                $missing.allowedActions = @('cancel', 'close')
                Send-FixtureFrame $missing
                Assert-True ($monitorState.WitnessedRunId -ceq ('1' * 32) -and
                    $monitorState.GameProcessIdentity.pid -eq 54321) 'Null cleanup frame erased witnessed identities'
            }
            $changed = New-StateFrame 'waiting'
            $changed.eventSequence = if ($variant -ceq 'null-gap') { 3 } else { 2 }
            $changed.runId = '9' * 32
            $changed.confirmationToken = '8' * 32
            $rejected = $false
            try { Send-FixtureFrame $changed }
            catch { $rejected = $_.Exception.Message -ceq 'monitor-state-run-identity-drift' }
            Assert-True $rejected ('Changed runId was admitted for the same child: ' + $variant)
            Assert-True ($monitorState.WitnessedRunId -ceq ('1' * 32) -and
                $monitorState.GameProcessIdentity.pid -eq 54321 -and
                $monitorState.Process.StandardInput.ToString().Length -eq 0) 'Rejected new run changed custody or dispatched input'
        }
    }
    Invoke-Fixture 'a native game process without its run ID is rejected' {
        Reset-MonitorFixture
        $frame = New-StateFrame 'waiting'
        $frame.runId = $null
        $rejected = $false
        try { Send-FixtureFrame $frame }
        catch { $rejected = $_.Exception.Message -ceq 'monitor-state-process-without-run' }
        Assert-True $rejected 'Unbound native game process was admitted'
        Assert-True (-not $monitorState.WitnessedRunId -and -not $monitorState.GameProcessIdentity -and
            $monitorState.Process.StandardInput.ToString().Length -eq 0) 'Invalid frame created native authority'
    }
    Invoke-Fixture 'failed foreground transfer consumes neither token nor request sequence' {
        Reset-MonitorFixture
        Send-FixtureFrame (New-StateFrame 'waiting')
        $monitorState.Pipe.Permit = $false
        Assert-True (-not (Send-MonitorCommand -Command 'confirm')) 'Denied foreground still dispatched'
        Assert-True ($monitorState.RequestSequence -eq 0 -and $monitorState.ConfirmationToken -ceq ('2' * 32)) 'Rejected foreground consumed the confirmation'
    }
    Invoke-Fixture 'explicit cancel or close revokes queued foreground focus before monitor input closes' {
        foreach ($terminal in @('cancel', 'close')) {
            Reset-MonitorFixture
            $monitorState.Mode = 'waiting'
            $monitorState.RunId = '3' * 32
            $monitorState.FocusAttemptedRunId = $monitorState.RunId
            $monitorState.FocusAttemptCount = 1
            $monitorState.GameProcess = [pscustomobject]@{ pid = 54321; createdFileTime = '134384678410182997' }
            $monitorState.PrepareDispatched = $true
            $monitorState.ProviderSlotReleased = $false
            $monitorState.DurableCustodyReleased = $false
            $monitorState.SafeToClose = $false
            $focusRetryTimer.Start()
            Assert-True (Send-MonitorCommand -Command $terminal) ('Terminal monitor request failed: ' + $terminal)
            Assert-True ($monitorState.CloseSent -and $focusRetryTimer.StopCalls -eq 1 -and
                $monitorState.Pipe.CloseCalls -eq 1) ('Terminal request retained focus timer or open input: ' + $terminal)
            Assert-True (($monitorState.Pipe.InputAtClose | ConvertFrom-Json).command -ceq $terminal) 'Wrong flushed terminal command'
            Invoke-MonitorWaitingGameFocus
            Assert-True ($monitorState.FocusAttemptCount -eq 1 -and $focusRetryTimer.StopCalls -eq 2) 'Explicit stop retried game focus'
            $lateFrame = New-StateFrame 'waiting'
            Send-FixtureFrame $lateFrame
            Assert-True ($monitorState.FocusAttemptCount -eq 1 -and $monitorState.FocusAttemptedRunId -ceq ('3' * 32)) 'Late waiting frame rearmed focus after terminal command'
            Assert-True ($monitorState.Process.StandardInput.ToString().Length -gt 0 -and
                $monitorState.Pipe.CloseCalls -eq 1) 'Late waiting frame dispatched or reopened input'
        }
    }
    Invoke-Fixture 'broken transport stops foreground focus retry and retains provider custody' {
        Reset-MonitorFixture
        $monitorState.Mode = 'waiting'
        $monitorState.RunId = '3' * 32
        $monitorState.FocusAttemptedRunId = $monitorState.RunId
        $monitorState.FocusAttemptCount = 1
        $monitorState.GameProcess = [pscustomobject]@{ pid = 54321; createdFileTime = '134384678410182997' }
        $monitorState.PrepareDispatched = $true
        $monitorState.ProviderSlotReleased = $false
        $monitorState.DurableCustodyReleased = $false
        $monitorState.SafeToClose = $false
        $focusRetryTimer.Start()
        Stop-MonitorTransport -Reason 'fixture-transport-broken'
        Assert-True ($monitorState.TransportFailed -and -not $monitorState.ProviderSlotReleased -and -not $monitorState.DurableCustodyReleased) 'Failure released provider custody'
        Assert-True ($focusRetryTimer.StopCalls -eq 1 -and $monitorState.Pipe.CloseCalls -eq 1) 'Focus timer or input was not terminated'
        Assert-True ($monitorState.FocusAttemptCount -eq 1) 'Failure retried focus'
        Invoke-MonitorWaitingGameFocus
        Assert-True ($monitorState.FocusAttemptCount -eq 1 -and $focusRetryTimer.StopCalls -eq 2) 'Failed transport still attempted native focus'
        Assert-True ($monitorState.Process.StandardInput.ToString().Length -eq 0) 'Failed transport dispatched monitor input'
    }
    Invoke-Fixture 'offline cleanup shows a safe reason without dispatching another operation' {
        Reset-MonitorFixture
        $frame = New-StateFrame 'cleanup'
        $frame.allowedActions = @('finish', 'cancel', 'close')
        $frame.safeToClose = $false
        $frame.providerSlotReleased = $false
        $frame.unresolvedChild = $true
        $frame.stage = 'CLEANUP_REQUIRED'
        Send-FixtureFrame $frame
        Assert-True ($monitorState.Process.StandardInput.ToString().Length -eq 0) 'Diagnostic read dispatched a command'
        Assert-True ($detailsBox.Visible -and $detailsBox.Text -match 'Local cleanup diagnostic') 'Offline diagnostic did not appear'
        Assert-True ($statusHint.Text -match 'Cleanup held:') 'Cleanup reason was not presented'
        Assert-True (-not $vorpxButton.Enabled -and -not $mutarButton.Enabled -and -not $starfield2VrButton.Enabled) 'A diagnostic read released provider custody'
    }
    Invoke-Fixture 'wrong channel, sequence and child identities are rejected' {
        foreach ($case in @('channel', 'sequence', 'child', 'bridge', 'runner')) {
            Reset-MonitorFixture
            $frame = New-StateFrame
            switch ($case) {
                'channel' { $frame.channel = 'd' * 32 }
                'sequence' { $frame.eventSequence = 2 }
                'child' { $frame.childPid = 9999 }
                'bridge' { $frame.bridgeSha256 = '0' * 64 }
                'runner' { $frame.runnerSha256 = '0' * 64 }
            }
            Assert-Throws { Send-FixtureFrame $frame } ('Accepted wrong ' + $case)
        }
    }
    Invoke-Fixture 'monitor child uses native modules without changing the developer host' {
        $inheritedModulePath = $env:PSModulePath
        try {
            $env:PSModulePath = 'fixture-incompatible-developer-modules'
            $info = New-MonitorProcessStartInfo -Executable 'fixture-only-not-started.exe' -Arguments @()
            $expectedModules = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\Modules'
            Assert-True ($info.EnvironmentVariables['PSModulePath'] -ceq $expectedModules) 'Child inherited incompatible developer modules'
            Assert-True ($env:PSModulePath -ceq 'fixture-incompatible-developer-modules') 'Child setup changed parent module discovery'
        } finally { $env:PSModulePath = $inheritedModulePath }
    }
    Invoke-Fixture 'typed booleans and unbound confirmation cannot change authority' {
        foreach ($field in @('busy', 'cleanupComplete', 'normalExitProven', 'analysisAccepted', 'bundleEvidenceIntegrityVerified', 'unresolvedChild', 'playableVRProven', 'safeToClose', 'providerSlotReleased')) {
            Reset-MonitorFixture
            $frame = New-StateFrame
            $frame[$field] = 0
            Assert-Throws { Send-FixtureFrame $frame } ('Accepted boolean substitution: ' + $field)
        }
        Reset-MonitorFixture
        $frame = New-StateFrame 'waiting'
        $frame.confirmationToken = $null
        Assert-Throws { Send-FixtureFrame $frame } 'Accepted missing confirmation token'
    }
    Invoke-Fixture 'generic done and cleanup-only outcomes cannot paint monitor success' {
        Reset-MonitorFixture
        $frame = New-StateFrame 'done'
        $frame.allowedActions = @('close')
        $frame.outcome = 'finished'
        Send-FixtureFrame $frame
        Assert-True ($statusLabel.Text -cne 'Monitor test passed') 'Generic finished became success'
        Reset-MonitorFixture
        $frame = New-StateFrame 'done'
        $frame.outcome = 'REVIEWED_MONITOR_TEST_PASSED'
        $frame.allowedActions = @('close')
        $frame.cleanupComplete = $true
        $frame.normalExitProven = $true
        $frame.analysisAccepted = $true
        $frame.bundleEvidenceIntegrityVerified = $true
        Send-FixtureFrame $frame
        Assert-True ($statusLabel.Text -ceq 'Monitor test passed') 'Complete typed evidence was not projected'
    }
    Invoke-Fixture 'old custody cannot be released by a fresh ready/closed handshake' {
        Reset-MonitorFixture
        $monitorState.DurableCustodyReleased = $false
        $frame = New-StateFrame
        $frame.type = 'closed'
        $frame.allowedActions = @()
        Send-FixtureFrame $frame
        $monitorState.Process = $null
        Set-MonitorProviderControls
        Assert-True (-not $vorpxButton.Enabled -and -not $mutarButton.Enabled -and -not $starfield2VrButton.Enabled -and -not $simulationPanel.Enabled) 'Fresh handshake erased prior custody'
    }
    Invoke-Fixture 'durable custody presence cannot fall through to baseline after reopening' {
        Reset-MonitorFixture
        Set-Item Function:\script:Test-MonitorCustodyPathPresent -Value { param([string]$LiteralPath) return $true }
        Set-Item Function:\script:Read-MonitorCustodyReceipt -Value { return [pscustomobject]@{
            schema='stephanos.native-eye-output.provider-custody.v1'; allowed=$false; providerSlotReleased=$false
            reason='fixture-pending-launch'; observationsCurrent=$true; noMutationPerformed=$true
            bridgeSha256=$monitorBridgeSha256; runnerSha256=$monitorRunnerSha256
        } }
        try {
            $script:monitorBridgeSha256 = $actualBridgeSha256
            $script:monitorRunnerSha256 = $actualRunnerSha256
            Assert-True (-not (Test-MonitorProviderCustody)) 'Pending old launch became allowed'
            Assert-True (-not $monitorState.DurableCustodyReleased) 'Cross-reopen hold was lost'
            Set-Item Function:\script:Read-MonitorCustodyReceipt -Value { return [pscustomobject]@{
                schema='stephanos.native-eye-output.provider-custody.v1'; allowed=1; providerSlotReleased=$true
                reason='fixture-bad-bool'; observationsCurrent=$true; noMutationPerformed=$true
                bridgeSha256=$monitorBridgeSha256; runnerSha256=$monitorRunnerSha256
            } }
            Assert-True (-not (Test-MonitorProviderCustody)) 'Malformed custody boolean was accepted'
        } finally {
            Restore-SourceFunction 'Test-MonitorCustodyPathPresent'
            Restore-SourceFunction 'Read-MonitorCustodyReceipt'
        }
    }
    Invoke-Fixture 'absence-only baseline path does not require Python or inspect contents' {
        Reset-MonitorFixture
        Set-Item Function:\script:Test-MonitorCustodyPathPresent -Value { param([string]$LiteralPath) return $false }
        Set-Item Function:\script:Read-MonitorCustodyReceipt -Value { throw 'Must not query when no custody exists' }
        try { Assert-True (Test-MonitorProviderCustody) 'No-state baseline was blocked' }
        finally {
            Restore-SourceFunction 'Test-MonitorCustodyPathPresent'
            Restore-SourceFunction 'Read-MonitorCustodyReceipt'
        }
    }

    # Discovery and identity fixtures use only installed Python and temporary
    # read-only child commands. The live adapter fixture sends close only.
    $script:monitorBridgeSha256 = $actualBridgeSha256
    $script:monitorRunnerSha256 = $actualRunnerSha256
    # Hosted fixture bootstrap selects the already installed interpreter directly.
    # Use an exact AST-derived copy of discovery, not a command-provider shadow.
    # The copy changes only its local helper name, candidate list and qualified
    # lookup; native process-image validation and original 3s bound remain intact.
    # The original compiled py fixture below still exercises interposition.
    if ($env:OS -ceq 'Windows_NT' -and $env:GITHUB_ACTIONS -ceq 'true' -and
        $env:RUNNER_ENVIRONMENT -ceq 'github-hosted') {
        $fixtureCommandBefore = Microsoft.PowerShell.Core\Get-Command -Name Get-Command -ErrorAction Stop
        Assert-True ($fixtureCommandBefore.CommandType -eq 'Cmdlet' -and
            $fixtureCommandBefore.ModuleName -ceq 'Microsoft.PowerShell.Core') 'Unexpected command-discovery override before fixture bootstrap'
        $fixtureCommandType = $fixtureCommandBefore.ImplementingType.FullName
        function Assert-FixtureDiscoveryRestored {
            $commands = @(Microsoft.PowerShell.Core\Get-Command -Name Get-Command -All -ErrorAction Stop)
            Assert-True ($commands.Count -gt 0 -and
                $commands[0].CommandType -eq 'Cmdlet' -and $commands[0].ModuleName -ceq 'Microsoft.PowerShell.Core' -and
                $commands[0].ImplementingType.FullName -ceq $fixtureCommandType -and
                @($commands | Where-Object { $_.CommandType -ne 'Cmdlet' }).Count -eq 0) 'Fixture command discovery is shadowed'
            Assert-True (-not (Microsoft.PowerShell.Core\Get-Command -Name Invoke-FixtureDirectMonitorPython -ErrorAction SilentlyContinue)) 'Fixture discovery helper survived its child scope'
        }
        Assert-FixtureDiscoveryRestored
        $fixtureBootstrapPython = Microsoft.PowerShell.Core\Get-Command -Name python.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1
        Assert-True ($null -ne $fixtureBootstrapPython) 'Hosted fixture requires installed python.exe'
        $fixturePythonFile = Get-Item -LiteralPath $fixtureBootstrapPython.Source -Force -ErrorAction Stop
        Assert-True (-not $fixturePythonFile.PSIsContainer -and
            [IO.Path]::GetExtension($fixturePythonFile.FullName) -ieq '.exe' -and
            ($fixturePythonFile.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) 'Hosted fixture interpreter is not a direct executable'
        $originalDiscovery = $definitions['Find-MonitorPython']
        $directDiscovery = $originalDiscovery
        $edits = @(
            @{ before = 'function Find-MonitorPython {'; after = 'function Invoke-FixtureDirectMonitorPython {' },
            @{ before = "foreach (`$candidate in @('py.exe', 'python.exe')) {"; after = "foreach (`$candidate in @('python.exe')) {" },
            @{ before = '$command = Get-Command -Name $candidate'; after = '$command = Microsoft.PowerShell.Core\Get-Command -Name $candidate' }
        )
        foreach ($edit in $edits) {
            Assert-True ([regex]::Matches($directDiscovery, [regex]::Escape($edit.before)).Count -eq 1) 'Hosted fixture source edit anchor is not unique'
            $directDiscovery = $directDiscovery.Replace($edit.before, $edit.after)
        }
        $reverseDiscovery = $directDiscovery
        for ($index = $edits.Count - 1; $index -ge 0; $index -= 1) {
            $edit = $edits[$index]
            Assert-True ([regex]::Matches($reverseDiscovery, [regex]::Escape($edit.after)).Count -eq 1) 'Hosted fixture source reverse anchor is not unique'
            $reverseDiscovery = $reverseDiscovery.Replace($edit.after, $edit.before)
        }
        Assert-True ($reverseDiscovery -ceq $originalDiscovery) 'Hosted fixture changed other discovery source'
        try {
            $python = & {
                . ([scriptblock]::Create($directDiscovery))
                $helper = Microsoft.PowerShell.Core\Get-Command -Name Invoke-FixtureDirectMonitorPython -ErrorAction Stop
                Assert-True ($helper.CommandType -eq 'Function') 'Hosted fixture direct discovery helper is absent'
                Invoke-FixtureDirectMonitorPython
            }
        } finally {
            Assert-FixtureDiscoveryRestored
        }
        Invoke-Fixture 'hosted bootstrap proves the installed direct interpreter and restores discovery' {
            Assert-True ($python.Executable -ieq $fixturePythonFile.FullName -and @($python.Prefix).Count -eq 0) 'Hosted fixture discovery did not prove the selected direct process image'
            Assert-FixtureDiscoveryRestored
            $scopeThrowObserved = $false
            try {
                & {
                    . ([scriptblock]::Create($directDiscovery))
                    $helper = Microsoft.PowerShell.Core\Get-Command -Name Invoke-FixtureDirectMonitorPython -ErrorAction Stop
                    Assert-True ($helper.CommandType -eq 'Function') 'Exception control did not install its local discovery helper'
                    throw 'fixture-direct-discovery-scope-throw'
                }
            } catch {
                Assert-True ($_.Exception.Message -ceq 'fixture-direct-discovery-scope-throw') 'Unexpected fixture scope exception'
                $scopeThrowObserved = $true
            } finally {
                Assert-FixtureDiscoveryRestored
            }
            Assert-True $scopeThrowObserved 'Fixture child-scope exception was not observed'
        }
        Assert-FixtureDiscoveryRestored
    } else {
        $python = Find-MonitorPython
    }
    Assert-True ($python.Executable -and @($python.Prefix).Count -eq 0) 'Discovery retained an interposed launcher'

    Invoke-Fixture 'discovery resolves an interposed py launcher to the actual process image' {
        $shimPath = Join-Path $fixtureRoot 'py-fixture.exe'
        $interpreterLiteral = $python.Executable.Replace('\', '\\').Replace('"', '\"')
        $shimCode = @"
using System;
using System.Diagnostics;
using System.Text;
public static class PyDiscoveryFixture {
    private static string Q(string value) {
        StringBuilder result = new StringBuilder("\""); int count = 0;
        foreach (char c in value) {
            if (c == '\\') { count++; continue; }
            result.Append('\\', c == '"' ? count * 2 + 1 : count); count = 0; result.Append(c);
        }
        result.Append('\\', count * 2); result.Append('"'); return result.ToString();
    }
    public static int Main(string[] args) {
        if (args.Length == 0 || args[0] != "-3") return 91;
        StringBuilder command = new StringBuilder();
        for (int i = 1; i < args.Length; i++) { if (i > 1) command.Append(' '); command.Append(Q(args[i])); }
        ProcessStartInfo info = new ProcessStartInfo("$interpreterLiteral", command.ToString());
        info.UseShellExecute = false; info.CreateNoWindow = true;
        info.RedirectStandardOutput = true; info.RedirectStandardError = true;
        using (Process child = Process.Start(info)) {
            Console.Write(child.StandardOutput.ReadToEnd()); Console.Error.Write(child.StandardError.ReadToEnd());
            child.WaitForExit(); return child.ExitCode;
        }
    }
}
"@
        Add-Type -TypeDefinition $shimCode -OutputAssembly $shimPath -OutputType ConsoleApplication
        $script:discoveryShimPath = $shimPath
        Set-Item Function:\script:Get-Command -Value {
            param([string]$Name, [string]$CommandType, [string]$ErrorAction)
            if ($Name -ne 'py.exe') { throw 'Unexpected fallback after valid launcher probe' }
            return [pscustomobject]@{ Source = $script:discoveryShimPath }
        }
        try { $resolved = Find-MonitorPython }
        finally { Remove-Item Function:\script:Get-Command }
        Assert-True ($resolved.Executable -ieq $python.Executable -and @($resolved.Prefix).Count -eq 0) 'Interposed launcher was retained'
        $process = New-Object System.Diagnostics.Process
        $process.StartInfo = New-MonitorProcessStartInfo -Executable $resolved.Executable -Arguments @('-I', '-S', '-B', '-u', '-c', "import json,os;print(json.dumps({'pid':os.getpid(),'parent':os.getppid()}))")
        $start = Start-MonitorProcess -Process $process
        Assert-True ($start.Started -and -not $start.Error) 'Direct interpreter start or input-encoding restoration failed'
        $reader = New-Object Stephanos.Starfield.MonitorPipe($process)
        $reader.CloseInput()
        $observed = Wait-FixtureMessages -Process $process -Pipe $reader
        Assert-True ($observed.Complete -and -not $observed.Fault -and $observed.Lines.Count -eq 1) 'Direct interpreter result missing'
        $identity = $observed.Lines[0] | ConvertFrom-Json
        Assert-True ($identity.pid -eq $process.Id -and $identity.parent -eq $PID) 'Actual child PID or parent identity was interposed'
        [void]$splashOwnedChildren.Remove($process)
        $reader.Dispose()
    }
    Invoke-Fixture 'actual Windows command bytes are UTF-8 without a preamble and restore console encoding' {
        $original = [Console]::InputEncoding
        try {
            [Console]::InputEncoding = New-Object System.Text.UTF8Encoding($true, $true)
            $expectedEncoding = Get-FixtureEncodingSignature ([Console]::InputEncoding)
            $wire = '{"text":"' + [char]0x03A9 + [char]0x00E9 + '"}'
            $utf8 = New-Object System.Text.UTF8Encoding($false, $true)
            $expectedHex = [BitConverter]::ToString($utf8.GetBytes($wire + [Environment]::NewLine)).Replace('-', '').ToLowerInvariant()
            $legacyHex = Invoke-FixtureWireCapture -Wire $wire -LegacyStart
            Assert-True ($legacyHex -ceq ('efbbbf' + $expectedHex)) 'Legacy negative control did not demonstrate the pre-start BOM'
            $fixedHex = Invoke-FixtureWireCapture -Wire $wire
            Assert-True ($fixedHex -ceq $expectedHex) ('Scoped command bytes differ: ' + $fixedHex)
            Assert-True ((Get-FixtureEncodingSignature ([Console]::InputEncoding)) -ceq $expectedEncoding) 'Successful start changed console input encoding'
        } finally { [Console]::InputEncoding = $original }
    }
    Invoke-Fixture 'failed starts restore encoding and restoration failure preserves exact child custody' {
        $original = [Console]::InputEncoding
        $reader = $null
        $process = $null
        try {
            [Console]::InputEncoding = New-Object System.Text.UTF8Encoding($true, $true)
            $expectedEncoding = Get-FixtureEncodingSignature ([Console]::InputEncoding)
            $missing = New-Object System.Diagnostics.Process
            $missing.StartInfo = New-MonitorProcessStartInfo -Executable (Join-Path $fixtureRoot 'definitely-absent-python.exe') -Arguments @()
            $ownedBefore = $splashOwnedChildren.Count
            $failed = Start-MonitorProcess -Process $missing
            Assert-True (-not $failed.Started -and -not $failed.RestoreFailed -and $failed.Error -and $splashOwnedChildren.Count -eq $ownedBefore) 'Definite failed start acquired child custody'
            Assert-True ((Get-FixtureEncodingSignature ([Console]::InputEncoding)) -ceq $expectedEncoding) 'Failed start changed console input encoding'
            $missing.Dispose()

            # Inject only the restoration fault in an extracted test-only copy.
            # There is no runtime fault switch and no alternate dispatch path.
            $restore = '[Console]::InputEncoding = $previousEncoding'
            $definition = $definitions['Start-MonitorProcess']
            Assert-True ([regex]::Matches($definition, [regex]::Escape($restore)).Count -eq 1) 'Restoration fault point is not unique'
            $definition = $definition.Replace('function Start-MonitorProcess', 'function Invoke-FixtureRestoreFailure').Replace($restore, "throw 'fixture-encoding-restore-failed'")
            . ([scriptblock]::Create($definition))
            $process = New-Object System.Diagnostics.Process
            $process.StartInfo = New-MonitorProcessStartInfo -Executable $python.Executable -Arguments @('-I', '-S', '-B', '-u', '-c',
                "import json,sys;raw=sys.stdin.buffer.read();print(json.dumps({'received':len(raw)}))")
            $failed = Invoke-FixtureRestoreFailure -Process $process
            Assert-True ($failed.Started -and $failed.RestoreFailed -and $failed.Error -ceq 'monitor-input-encoding-restore-failed' -and $splashOwnedChildren.Contains($process)) 'Restoration failure lost the already-started process'
            $reader = New-Object Stephanos.Starfield.MonitorPipe($process)
            $response = Wait-FixtureMessages -Process $process -Pipe $reader
            Assert-True ($response.Complete -and $process.ExitCode -eq 0 -and -not $response.Fault -and $response.Lines.Count -eq 1) 'Restoration failure did not close and drain the owned child'
            Assert-True (($response.Lines[0] | ConvertFrom-Json).received -eq 0) 'Restoration failure forwarded a command'
        } finally {
            [Console]::InputEncoding = $original
            if ($reader) {
                $reader.CloseInput()
                if ($process.HasExited) { [void]$splashOwnedChildren.Remove($process); $reader.Dispose() }
            }
        }
    }
    Invoke-Fixture 'actual C# drains oversized output and retains bounded diagnostics without deadlock' {
        $process = New-Object System.Diagnostics.Process
        $process.StartInfo = New-MonitorProcessStartInfo -Executable $python.Executable -Arguments @('-I', '-S', '-B', '-u', '-c', "import sys;sys.stdout.write('x'*40000+'\n');sys.stderr.write('e'*50000)")
        $start = Start-MonitorProcess -Process $process
        Assert-True ($start.Started -and -not $start.Error) 'Native adapter start or input-encoding restoration failed'
        $reader = New-Object Stephanos.Starfield.MonitorPipe($process)
        $reader.CloseInput()
        $observed = Wait-FixtureMessages -Process $process -Pipe $reader
        Assert-True $observed.Complete 'Oversized child output deadlocked'
        Assert-True ($reader.Fault -ceq 'monitor-output-line-limit') 'Oversized protocol line was not rejected'
        Assert-True ($reader.ErrorText.Length -eq 16384) 'Diagnostic retention bound failed'
        [void]$splashOwnedChildren.Remove($process)
        $reader.Dispose()
    }
    Invoke-Fixture 'singleton blocks a second splash until owned helpers have settled' {
        $owner = Enter-StarfieldSplashOwner
        Assert-True $owner 'Fixture could not acquire the actual splash singleton'
        $children = New-Object 'System.Collections.Generic.List[System.Diagnostics.Process]'
        try {
            $childCode = $definitions['Enter-StarfieldSplashOwner'] + [Environment]::NewLine +
                '$m=Enter-StarfieldSplashOwner;if($m){$m.ReleaseMutex();$m.Dispose();exit 0}else{exit 17}'
            $encoded = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($childCode))
            $powerShell = (Get-Process -Id $PID).Path
            $second = New-Object System.Diagnostics.Process
            $second.StartInfo = New-MonitorProcessStartInfo -Executable $powerShell -Arguments @('-NoProfile', '-NonInteractive', '-EncodedCommand', $encoded)
            [void]$second.Start()
            $pipe = New-Object Stephanos.Starfield.MonitorPipe($second)
            $pipe.CloseInput()
            $response = Wait-FixtureMessages -Process $second -Pipe $pipe
            Assert-True ($response.Complete -and $second.ExitCode -eq 17) 'Second splash entered an owned route'
            $pipe.Dispose()
            $settling = New-Object System.Diagnostics.Process
            $settling.StartInfo = New-MonitorProcessStartInfo -Executable $python.Executable -Arguments @('-I', '-S', '-B', '-c', 'import time;time.sleep(0.2)')
            [void]$settling.Start()
            $children.Add($settling)
            $watch = [System.Diagnostics.Stopwatch]::StartNew()
            Exit-StarfieldSplashOwner -Mutex $owner -Children $children
            $owner = $null
            Assert-True ($children.Count -eq 0 -and $watch.ElapsedMilliseconds -ge 100) 'Owner released before helper settlement'
            $again = Enter-StarfieldSplashOwner
            Assert-True $again 'Settled owner was not released'
            Exit-StarfieldSplashOwner -Mutex $again -Children (New-Object 'System.Collections.Generic.List[System.Diagnostics.Process]')
        } finally { if ($owner) { Exit-StarfieldSplashOwner -Mutex $owner -Children $children } }
    }
    Invoke-Fixture 'actual pinned adapter proves native parent/child handshake and closes without prepare' {
        Reset-MonitorFixture
        $script:monitorBridgeSha256 = $actualBridgeSha256
        $script:monitorRunnerSha256 = $actualRunnerSha256
        $monitorState.Channel = [guid]::NewGuid().ToString('N')
        $monitorState.PendingPrepare = $false
        $parentTime = (Get-Process -Id $PID).StartTime.ToUniversalTime().ToFileTimeUtc().ToString([System.Globalization.CultureInfo]::InvariantCulture)
        $process = New-Object System.Diagnostics.Process
        $process.StartInfo = New-MonitorProcessStartInfo -Executable $python.Executable -Arguments @('-I', '-S', '-B', '-u', '-c', $monitorBootstrap, $monitorBridgePath,
            '--parent-pid', [string]$PID, '--parent-filetime', $parentTime, '--channel', $monitorState.Channel)
        $start = Start-MonitorProcess -Process $process
        Assert-True ($start.Started -and -not $start.Error) 'Native adapter start or input-encoding restoration failed'
        $reader = New-Object Stephanos.Starfield.MonitorPipe($process)
        $monitorState.Process = $process
        $monitorState.Pipe = $reader
        $deadline = [DateTime]::UtcNow.AddSeconds(10)
        $ready = $false
        try {
            while ([DateTime]::UtcNow -lt $deadline -and -not $process.HasExited) {
                $line = $null
                while ($reader.TryRead([ref]$line)) {
                    Receive-MonitorEvent -Line $line
                    if ($monitorState.Mode -ceq 'ready' -and -not $monitorState.ClosedReceived) { $ready = $true }
                }
                if ($ready) { break }
                if ($reader.Fault) { throw $reader.Fault }
                [System.Threading.Thread]::Sleep(10)
            }
            Assert-True $ready ('Actual adapter ready handshake was not received: ' + $reader.ErrorText)
            Assert-True (-not $monitorState.PrepareDispatched -and $null -eq $monitorState.RunId -and $null -eq $monitorState.GameProcess) 'Native fixture dispatched or adopted a monitor attempt'
            Assert-True (Send-MonitorCommand -Command 'close') 'Native close request refused'
            $response = Wait-FixtureMessages -Process $process -Pipe $reader
            foreach ($line in $response.Lines) { Receive-MonitorEvent -Line $line }
            $observedExit = if ($process.HasExited) { [string]$process.ExitCode } else { 'still-running' }
            $diagnostic = $reader.ErrorText
            if ($diagnostic.Length -gt 4096) { $diagnostic = $diagnostic.Substring(0, 4096) }
            $closedError = if ($monitorState.Result) { [string]$monitorState.Result.error } else { '' }
            if ($closedError.Length -gt 1200) { $closedError = $closedError.Substring(0, 1200) }
            Assert-True ($response.Complete -and $process.HasExited -and $process.ExitCode -eq 0 -and -not $response.Fault) (
                'Native adapter did not close cleanly: complete={0}; exit={1}; fault={2}; mode={3}; closedError={4}; stderr={5}' -f $response.Complete, $observedExit, $response.Fault, $monitorState.Mode, $closedError, $diagnostic)
            Assert-True ($monitorState.ClosedReceived -and $monitorState.SafeToClose -and $monitorState.RequestSequence -eq 1) 'Closed receipt or command count incorrect'
            Assert-True (-not $monitorState.PrepareDispatched -and $null -eq $monitorState.RunId -and $null -eq $monitorState.GameProcess) 'Ready-close fixture crossed the game boundary'
        } finally {
            if ($process.HasExited) { [void]$splashOwnedChildren.Remove($process); $reader.Dispose() }
            else { $reader.CloseInput() }
        }
    }
    if ($UiSmoke) {
        Invoke-Fixture 'actual four-card splash, Updates interactions, rendered forms and owned cleanup' { Invoke-ActualSplashUiSmoke }
    }
    Write-Output ('STARFIELD_MONITOR_SPLASH_NATIVE_FIXTURES_PASSED tests=' + $testCount + ' gameStarted=false prepareSent=false uiSmoke=' + [bool]$UiSmoke)
} finally {
    if (Test-Path -LiteralPath $fixtureRoot) { Remove-Item -LiteralPath $fixtureRoot -Recurse -Force }
}
