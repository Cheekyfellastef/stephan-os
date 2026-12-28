[CmdletBinding()]
param(
    [string]$ProfilePath = '',
    [switch]$ReadinessOnly,
    [ValidateSet('Check', 'Launch')][string]$BasicSteamMode,
    [int]$AirLinkWaitSeconds = 60,
    [string]$NodeExecutablePath = '',
    [switch]$SimulateAirLinkForReadiness,
    [switch]$RequireTitleScreenOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Test-BasicSteamOrdinaryPath {
    param([Parameter(Mandatory)][string]$Path)
    $cursor = [IO.Path]::GetFullPath($Path)
    while ($cursor) {
        $item = Get-Item -LiteralPath $cursor -Force -ErrorAction Stop
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { return $false }
        $cursor = [IO.Path]::GetDirectoryName($cursor)
    }
    return $true
}

function Test-Starfield2VrBasicSteamReady {
    param([Parameter(Mandatory)][string]$SteamExecutable)
    try {
        $gameRoot = 'C:\Program Files (x86)\Steam\steamapps\common\Starfield'
        if (-not (Test-BasicSteamOrdinaryPath -Path $SteamExecutable) -or
            -not (Test-BasicSteamOrdinaryPath -Path $gameRoot)) { return $false }
        $steamFile = Get-Item -LiteralPath $SteamExecutable -ErrorAction Stop
        if ($steamFile.PSIsContainer) { return $false }
        $steamSignature = Get-AuthenticodeSignature -LiteralPath $SteamExecutable
        if ($steamSignature.Status -ne 'Valid' -or -not $steamSignature.SignerCertificate -or
            $steamSignature.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false) -cne 'Valve Corp.') { return $false }
        $parent = Get-Item -LiteralPath $gameRoot -ErrorAction Stop
        if (-not $parent.PSIsContainer -or ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $false }

        # Decide from observed bytes, never from the receipt's unchecked profile name.
        # Old stock consent cannot activate the separately reviewed Xbox-capable build.
        $stockProxySha256 = '96E712F29F23FFA31EE1611C740D523AE75972C081E1183A2CF39BE53BD00FD5'
        $xboxProxySha256 = '7C9C04067AAE12B81D2DD2704C5424E3A052927A8765331A801EEEEFB2687720'
        $proxyPath = Join-Path $gameRoot 'dxgi.dll'
        $proxyFile = Get-Item -LiteralPath $proxyPath -ErrorAction Stop
        if ($proxyFile.PSIsContainer -or ($proxyFile.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $false }
        $observedProxySha256 = (Get-FileHash -LiteralPath $proxyPath -Algorithm SHA256 -ErrorAction Stop).Hash
        if ($observedProxySha256 -ieq $stockProxySha256) {
            $receiptPath = Join-Path $env:USERPROFILE '.stephanos\starfield2vr-temporary-steam-20261219\steam-temporary-switch-verified.json'
            $receipt = Get-Content -LiteralPath $receiptPath -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
            if ($receipt.state -cne 'active-verified' -or $receipt.release -cne 'official-v1.3.0') { return $false }
            $profileProxySha256 = $stockProxySha256
        } elseif ($observedProxySha256 -ieq $xboxProxySha256) {
            # This local record only enables the exact source-pinned profile after rollout.
            # It is not independent review, nor evidence that Xbox or stereo is selected.
            $receiptPath = Join-Path $env:USERPROFILE '.stephanos\starfield2vr-xbox-steam\steam-xbox-launch-profile.json'
            if (-not (Test-BasicSteamOrdinaryPath -Path $receiptPath)) { return $false }
            $receiptFile = Get-Item -LiteralPath $receiptPath -Force -ErrorAction Stop
            if ($receiptFile.PSIsContainer -or $receiptFile.Length -le 0 -or $receiptFile.Length -gt 4096) { return $false }
            $receipt = Get-Content -LiteralPath $receiptPath -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
            $expectedReceipt = [ordered]@{
                schemaVersion = 'stephanos.starfield2vr-xbox-steam-launch-profile.v1'
                state = 'enabled'
                profile = 'kingmemarley-v1.3.0-physical-xbox'
                steamAppId = '1716740'
                workflowRun = '50547832952'
                buildArtifact = '17333952841'
                proxySha256 = $xboxProxySha256
                loaderSha256 = '663F021E6ACE3A5624CE1D273D4A2714BF8E42BD595DEE4481190AD2AEA31F60'
                gameSha256 = '7E9ADB1414A8E1B325E5E1F097B9B17B78DEB7EEBEDA37A333351A43A60F9D28'
            }
            if ($receipt -isnot [pscustomobject] -or @($receipt.PSObject.Properties).Count -ne $expectedReceipt.Count) { return $false }
            foreach ($key in $expectedReceipt.Keys) {
                $property = $receipt.PSObject.Properties[$key]
                if ($null -eq $property -or $property.Name -cne $key -or
                    $property.Value -isnot [string] -or $property.Value -cne $expectedReceipt[$key]) { return $false }
            }
            $profileProxySha256 = $xboxProxySha256
        } else { return $false }
        $targets = [ordered]@{
            'dxgi.dll' = $profileProxySha256
            'openxr_loader.dll' = '663F021E6ACE3A5624CE1D273D4A2714BF8E42BD595DEE4481190AD2AEA31F60'
            'Starfield.exe' = '7E9ADB1414A8E1B325E5E1F097B9B17B78DEB7EEBEDA37A333351A43A60F9D28'
        }
        foreach ($name in $targets.Keys) {
            $target = Join-Path $gameRoot $name
            $file = Get-Item -LiteralPath $target -ErrorAction Stop
            if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $false }
            if ((Get-FileHash -LiteralPath $target -Algorithm SHA256 -ErrorAction Stop).Hash -ine $targets[$name]) { return $false }
        }
        $steamState = Get-Content -LiteralPath 'C:\Program Files (x86)\Steam\steamapps\appmanifest_1716740.acf' -Raw -ErrorAction Stop
        if ($steamState -notmatch '"StateFlags"\s+"4"' -or $steamState -notmatch '"BytesToDownload"\s+"0"' -or $steamState -notmatch '"BytesToStage"\s+"0"') { return $false }
        if (@(Get-Process Starfield,sfse_loader,ModOrganizer -ErrorAction SilentlyContinue).Count -gt 0) { return $false }
        return $true
    }
    catch { return $false }
}

if ($BasicSteamMode) {
    # Keep the title-screen-only managed contract out of the basic Steam path.
    if ($RequireTitleScreenOnly) { exit 2 }
    # ReadinessOnly must never dispatch a launch, even with conflicting arguments.
    if ($ReadinessOnly -and $BasicSteamMode -ne 'Check') { exit 2 }
    $basicSteamExecutable = 'C:\Program Files (x86)\Steam\steam.exe'
    if (-not (Test-Starfield2VrBasicSteamReady -SteamExecutable $basicSteamExecutable)) { exit 2 }
    if ($BasicSteamMode -eq 'Check') { exit 0 }
    try {
        Start-Process -FilePath $basicSteamExecutable -ArgumentList '-applaunch','1716740' -ErrorAction Stop
        exit 0
    }
    catch { exit 3 }
}

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$workspaceRoot = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace'
if (-not $ProfilePath) {
    $ProfilePath = Join-Path $workspaceRoot 'vr\starfield-vr-launch-profile.json'
}
$receiptRoot = Join-Path $workspaceRoot 'vr\starfield-vr-launch-receipts'
$latestReceiptPath = Join-Path $workspaceRoot 'vr\starfield-vr-launch-current.json'
$latestReadinessPath = Join-Path $workspaceRoot 'vr\starfield-vr-readiness-current.json'
$providerCachePath = Join-Path $workspaceRoot 'vr\starfield-vr-provider-cache.json'
$providerSlotReceiptPath = Join-Path $workspaceRoot 'vr\starfield-vr-provider-slot-current.json'
$titleScreenAdmissionPath = Join-Path $workspaceRoot 'vr\starfield2vr-title-screen-admission.json'
$titleScreenHostBindingPath = Join-Path $workspaceRoot 'vr\starfield2vr-title-screen-host-binding.json'
$titleScreenConsumedPath = Join-Path $workspaceRoot 'vr\starfield2vr-title-screen-consumed.json'
$decisionScript = Join-Path $repositoryRoot 'scripts\starfield-vr-launch-decision.mjs'
$performanceModeScript = Join-Path $repositoryRoot 'scripts\windows\starfield-vr-performance-mode.ps1'
$gamingResourceGovernorScript = Join-Path $repositoryRoot 'scripts\windows\run-vr-resource-governor.ps1'
$powershellExecutable = Join-Path $PSHOME 'powershell.exe'
$virtualDesktopOculusCompatibilityDisableEnvironment = 'DISABLE_XR_APILAYER_VIRTUALDESKTOP_OCULUS_COMPATIBILITY'
if (-not $NodeExecutablePath) {
    $nodeCommand = Get-Command -Name 'node.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($nodeCommand) {
        $NodeExecutablePath = [string]$nodeCommand.Source
    }
}

function Write-LaunchReceipt {
    param(
        [Parameter(Mandatory)][string]$Verdict,
        [Parameter(Mandatory)]$Decision,
        [hashtable]$Additional = @{}
    )

    New-Item -ItemType Directory -Path $receiptRoot -Force | Out-Null
    $receipt = [ordered]@{
        schemaVersion = 'stephanos.starfield-vr-launch-receipt.v1'
        writtenAtUtc = (Get-Date).ToUniversalTime().ToString('o')
        goal = 1591
        workerGoal = 1595
        verdict = $Verdict
        profilePath = $ProfilePath
        decision = $Decision
    }
    foreach ($key in $Additional.Keys) {
        $receipt[$key] = $Additional[$key]
    }
    $timestamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
    $receiptPath = Join-Path $receiptRoot "starfield-vr-launch-$timestamp.json"
    $json = $receipt | ConvertTo-Json -Depth 12
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($receiptPath, $json + [Environment]::NewLine, $utf8NoBom)
    $latestPath = if ($ReadinessOnly) { $latestReadinessPath } else { $latestReceiptPath }
    [System.IO.File]::WriteAllText($latestPath, $json + [Environment]::NewLine, $utf8NoBom)
    return $receiptPath
}

function Write-TitleScreenConsumptionReceipt {
    if ($selectedProvider -ne 'starfield2vr' -or [string]$decision.action -ne 'LAUNCH_STARFIELD2VR_TITLE_SCREEN') {
        return
    }
    if (Test-Path -LiteralPath $titleScreenConsumedPath -PathType Leaf) {
        throw 'title-screen-attempt-already-consumed'
    }
    $payload = [ordered]@{
        schemaVersion = 'stephanos.starfield2vr.title-screen-consumption.v1'
        scope = 'title-screen-only'
        provider = 'starfield2vr'
        attemptId = [string]$titleScreenAdmission.attemptId
        admissionSha256 = [string]$titleAdmissionFileObservation.sha256
        providerSlotReceiptSha256 = [string]$providerSlotReceiptObservation.sha256
        launchToken = $launchSessionId
        consumedAtUtc = (Get-Date).ToUniversalTime().ToString('o')
        processLaunchFence = $true
    }
    $serialized = ($payload | ConvertTo-Json -Depth 8) + [Environment]::NewLine
    $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($serialized)
    $stream = $null
    try {
        $stream = [System.IO.File]::Open($titleScreenConsumedPath,
            [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::Read)
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Flush($true)
    }
    finally {
        if ($stream) { $stream.Dispose() }
    }
}

function Show-BlockedMessage {
    param([string[]]$Blockers, [string]$ReceiptPath)

    $message = @"
Starfield VR did not launch because the verified path is not ready.

$($Blockers -join "`r`n")

Nothing was changed and flat Starfield was not started.
Proof: $ReceiptPath
"@
    try {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show(
            $message,
            'Starfield VR readiness',
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Information
        ) | Out-Null
    }
    catch {
        Write-Host $message
    }
}

function Get-FileObservation {
    param([string]$Path)

    if (-not $Path -or -not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        return [ordered]@{ path = $Path; exists = $false; sha256 = '' }
    }
    return [ordered]@{
        path = (Resolve-Path -LiteralPath $Path).Path
        exists = $true
        sha256 = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
    }
}

function Get-OptionalProperty {
    param(
        $Object,
        [Parameter(Mandatory)][string]$Name
    )

    if ($null -eq $Object) { return $null }
    $property = $Object.PSObject.Properties[$Name]
    if ($null -eq $property) { return $null }
    return $property.Value
}

function Get-StarfieldGameObservation {
    param([Parameter(Mandatory)][string]$GameRoot)
    $gamePath = Join-Path $GameRoot 'Starfield.exe'
    $observation = Get-FileObservation -Path $gamePath
    $observation['version'] = ''
    if ($observation.exists) {
        $version = (Get-Item -LiteralPath $gamePath).VersionInfo
        $observation['version'] = '{0}.{1}.{2}' -f $version.FileMajorPart, $version.FileMinorPart, $version.FileBuildPart
    }
    return $observation
}

function Get-StarfieldDistributionObservation {
    param([Parameter(Mandatory)][string]$GameRoot)
    # Steam distribution is observed from its fixed local app manifest. An
    # arbitrary profile string or a folder called Starfield is not evidence.
    $commonRoot = Split-Path -Parent $GameRoot
    if ([System.IO.Path]::GetFileName($commonRoot) -ine 'common') { return 'unknown' }
    $steamAppsRoot = Split-Path -Parent $commonRoot
    if ([System.IO.Path]::GetFileName($steamAppsRoot) -ine 'steamapps') { return 'unknown' }
    $manifestPath = Join-Path $steamAppsRoot 'appmanifest_1716740.acf'
    if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) { return 'unknown' }
    $manifestItem = Get-Item -LiteralPath $manifestPath
    if ($manifestItem.Length -gt 1048576 -or ($manifestItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) { return 'unknown' }
    $manifestText = Get-Content -LiteralPath $manifestPath -Raw
    $appIdMatches = [regex]::Matches($manifestText, '(?m)^\s*"appid"\s+"1716740"\s*$')
    $installMatches = [regex]::Matches($manifestText, '(?m)^\s*"installdir"\s+"([^"\\/]+)"\s*$')
    if ($appIdMatches.Count -ne 1 -or $installMatches.Count -ne 1) { return 'unknown' }
    $installDirectory = $installMatches[0].Groups[1].Value
    if (-not [string]::Equals($installDirectory, [System.IO.Path]::GetFileName($GameRoot), [System.StringComparison]::OrdinalIgnoreCase)) { return 'unknown' }
    return 'steam'
}

function Resolve-MetaClient {
    $roots = @($env:ProgramW6432, $env:ProgramFiles, ${env:ProgramFiles(x86)}) |
        Where-Object { $_ } |
        Select-Object -Unique
    foreach ($root in $roots) {
        foreach ($relative in @(
            'Oculus\Support\oculus-client\Client.exe',
            'Meta Horizon\Support\oculus-client\Client.exe',
            'Oculus\Support\oculus-client\OculusClient.exe',
            'Meta Horizon\Support\oculus-client\OculusClient.exe'
        )) {
            $candidate = Join-Path $root $relative
            if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                $item = Get-Item -LiteralPath $candidate
                if ($item.Length -gt 0) {
                    return (Resolve-Path -LiteralPath $candidate).Path
                }
            }
        }
    }
    return ''
}

function Get-StarfieldXrFileIdentity {
    param([string]$Manifest)
    # Read local installed runtime metadata only. Never load the runtime DLL.
    try {
        if ($env:XR_RUNTIME_JSON -or -not $Manifest -or $Manifest -notmatch '^[A-Za-z]:\\[^:]+\.json$') { return $null }
        $manifestPath = [IO.Path]::GetFullPath($Manifest)
        $result = [ordered]@{}
        $current = $manifestPath
        foreach ($role in @('manifest','library')) {
            if ($current -notmatch '^[A-Za-z]:\\[^:]+$') { return $null }
            $drive = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($current))
            if ($drive.DriveType -ne [IO.DriveType]::Fixed) { return $null }
            $item = Get-Item -LiteralPath $current -ErrorAction Stop
            if ($item.PSIsContainer) { return $null }
            for ($ancestor = $item; $null -ne $ancestor;) {
                if ($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint) { return $null }
                if ($ancestor.PSIsContainer) { $ancestor = $ancestor.Parent } else { $ancestor = $ancestor.Directory }
            }
            if ($role -eq 'manifest') {
                if ($item.Length -gt 1048576) { return $null }
                $bytes = [IO.File]::ReadAllBytes($current)
                $hasher = [Security.Cryptography.SHA256]::Create()
                try { $result.manifestSha256 = ([BitConverter]::ToString($hasher.ComputeHash($bytes))).Replace('-','').ToLowerInvariant() }
                finally { $hasher.Dispose() }
                $json = [Text.Encoding]::UTF8.GetString($bytes).TrimStart([char]0xfeff) | ConvertFrom-Json
                $dll = $json.runtime.library_path
                if ($dll -isnot [string] -or $dll -notmatch '\.dll$' -or $dll -match '^[\\/]') { return $null }
                if (-not [IO.Path]::IsPathRooted($dll)) { $dll = Join-Path $item.DirectoryName $dll }
                $current = [IO.Path]::GetFullPath($dll)
            } else {
                if ($item.Length -gt 268435456) { return $null }
                $result.librarySha256 = (Get-FileHash -LiteralPath $current -Algorithm SHA256).Hash.ToLowerInvariant()
            }
        }
        return $result
    } catch { return $null }
}

function Get-ActiveOpenXrRuntimePath {
    try {
        return [string](Get-ItemPropertyValue -LiteralPath 'HKLM:\SOFTWARE\Khronos\OpenXR\1' -Name 'ActiveRuntime')
    }
    catch {
        return ''
    }
}

function Start-StarfieldWithMetaAirLinkIsolation {
    param(
        [Parameter(Mandatory)][string]$ExecutablePath,
        [Parameter(Mandatory)][string]$WorkingDirectory,
        $VisualTelemetry = $null
    )

    # Child-only environment changes keep Virtual Desktop's compatibility layer
    # out of the Meta route while enabling the pass-through Stephanos OpenXR
    # telemetry layer for the exact game process when a verified sensor contract exists.
    $environmentNames = @(
        $virtualDesktopOculusCompatibilityDisableEnvironment,
        'XR_API_LAYER_PATH',
        'XR_ENABLE_API_LAYERS',
        'STEPHANOS_VR_TELEMETRY_TRACE_PATH',
        'STEPHANOS_VR_TELEMETRY_TARGET_EXE',
        'STEPHANOS_VR_TELEMETRY_LAUNCH_SESSION_ID',
        'STEPHANOS_VR_TELEMETRY_GAME_ID'
    )
    $previous = @{}
    foreach ($name in $environmentNames) {
        $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
    }
    try {
        [Environment]::SetEnvironmentVariable($virtualDesktopOculusCompatibilityDisableEnvironment, '1', 'Process')
        if ($VisualTelemetry) {
            if ([bool]$VisualTelemetry.capabilities.modifiesFrameData -ne $false) { throw 'VR telemetry layer must be pass-through.' }
            $layerDirectory = [string]$VisualTelemetry.layerDirectory
            $tracePath = [string]$VisualTelemetry.tracePath
            $targetExecutable = [string]$VisualTelemetry.targetExecutable
            $launchIdentity = [string]$VisualTelemetry.launchSessionId
            $gameId = [string]$VisualTelemetry.gameId
            if (-not (Test-Path -LiteralPath $layerDirectory -PathType Container) -or
                [string]::IsNullOrWhiteSpace($tracePath) -or
                $targetExecutable -notmatch '^[A-Za-z0-9._-]{1,160}$' -or
                $launchIdentity -notmatch '^[A-Za-z0-9._-]{1,160}$' -or
                $gameId -notmatch '^[A-Za-z0-9._-]{1,120}$') {
                throw 'VR telemetry child environment contract is invalid.'
            }
            $priorLayerPath = [string]$previous['XR_API_LAYER_PATH']
            $priorLayers = [string]$previous['XR_ENABLE_API_LAYERS']
            $layerPath = if ($priorLayerPath) { $layerDirectory + ';' + $priorLayerPath } else { $layerDirectory }
            $enabledLayers = if ($priorLayers) { $priorLayers + ';XR_APILAYER_STEPHANOS_telemetry_v1' } else { 'XR_APILAYER_STEPHANOS_telemetry_v1' }
            [Environment]::SetEnvironmentVariable('XR_API_LAYER_PATH', $layerPath, 'Process')
            [Environment]::SetEnvironmentVariable('XR_ENABLE_API_LAYERS', $enabledLayers, 'Process')
            [Environment]::SetEnvironmentVariable('STEPHANOS_VR_TELEMETRY_TRACE_PATH', $tracePath, 'Process')
            [Environment]::SetEnvironmentVariable('STEPHANOS_VR_TELEMETRY_TARGET_EXE', $targetExecutable, 'Process')
            [Environment]::SetEnvironmentVariable('STEPHANOS_VR_TELEMETRY_LAUNCH_SESSION_ID', $launchIdentity, 'Process')
            [Environment]::SetEnvironmentVariable('STEPHANOS_VR_TELEMETRY_GAME_ID', $gameId, 'Process')
        }
        return Start-Process -FilePath $ExecutablePath -WorkingDirectory $WorkingDirectory -PassThru
    }
    finally {
        foreach ($name in $environmentNames) {
            [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process')
        }
    }
}

function Test-AirLinkSessionActive {
    return $null -ne (Get-Process -Name 'OculusDash' -ErrorAction SilentlyContinue | Select-Object -First 1)
}

function Start-OrReuseVerifiedVorpXCompanion {
    param([Parameter(Mandatory)][string]$CompanionExecutable)

    $expectedPath = (Resolve-Path -LiteralPath $CompanionExecutable).Path
    $expectedItem = Get-Item -LiteralPath $expectedPath
    $running = Get-CimInstance Win32_Process -Filter "Name='vorpControl.exe'" -ErrorAction SilentlyContinue
    foreach ($candidate in @($running)) {
        $candidatePath = [string]$candidate.ExecutablePath
        if (-not $candidatePath -or -not [string]::Equals(
            $candidatePath,
            $expectedPath,
            [System.StringComparison]::OrdinalIgnoreCase
        )) {
            continue
        }

        $candidateStartedUtc = [System.Management.ManagementDateTimeConverter]::ToDateTime(
            [string]$candidate.CreationDate
        ).ToUniversalTime()
        if ($candidateStartedUtc -lt $expectedItem.LastWriteTimeUtc) {
            return [pscustomobject]@{
                Id = [int]$candidate.ProcessId
                Reused = $false
                Blocker = 'vorpx-running-process-predates-verified-binary'
            }
        }

        return [pscustomobject]@{
            Id = [int]$candidate.ProcessId
            Reused = $true
            Blocker = ''
        }
    }

    $companionExecutable = $expectedPath
    $companionProcess = Start-Process -FilePath $companionExecutable -PassThru
    Start-Sleep -Seconds 3
    return [pscustomobject]@{
        Id = [int]$companionProcess.Id
        Reused = $false
        Blocker = ''
    }
}

function Complete-BlockedLaunch {
    param([string[]]$Blockers, [string]$ErrorText = '')

    $decision = [ordered]@{
        ok = $false
        action = 'BLOCKED'
        blockers = @($Blockers)
        warnings = @()
    }
    if ($ErrorText) { $decision.error = $ErrorText }
    $receiptPath = Write-LaunchReceipt -Verdict 'STARFIELD_VR_LAUNCH_BLOCKED' -Decision $decision
    if ($ReadinessOnly) {
        [ordered]@{
            verdict = 'STARFIELD_VR_LAUNCH_BLOCKED'
            decision = $decision
            receiptPath = $receiptPath
        } | ConvertTo-Json -Depth 8
    }
    else {
        $decision | ConvertTo-Json -Depth 8
    }
    if (-not $ReadinessOnly) {
        Show-BlockedMessage -Blockers $Blockers -ReceiptPath $receiptPath
    }
    exit 2
}

if (-not (Test-Path -LiteralPath $decisionScript -PathType Leaf)) {
    Complete-BlockedLaunch -Blockers @('canonical-launch-decision-script-missing')
}
if (-not (Test-Path -LiteralPath $ProfilePath -PathType Leaf)) {
    Complete-BlockedLaunch -Blockers @('verified-launch-profile-missing')
}

try {
    $profile = Get-Content -LiteralPath $ProfilePath -Raw | ConvertFrom-Json
}
catch {
    Complete-BlockedLaunch -Blockers @('verified-launch-profile-unreadable') -ErrorText $_.Exception.Message
}

$profileBlockers = @()
if ((Get-OptionalProperty -Object $profile -Name 'schemaVersion') -ne 'stephanos.starfield-vr-launch-profile.v1') {
    $profileBlockers += 'profile-schema-unsupported'
}
if ((Get-OptionalProperty -Object $profile -Name 'status') -ne 'ready') {
    $profileBlockers += 'profile-not-ready'
}
$transport = Get-OptionalProperty -Object $profile -Name 'transport'
$vdTitle = $RequireTitleScreenOnly -and $transport -ceq 'virtual-desktop' -and (Get-OptionalProperty -Object $profile -Name 'selectedProvider') -ceq 'starfield2vr'
if (-not $vdTitle -and $transport -ne 'meta-air-link') {
    $profileBlockers += 'transport-not-meta-air-link'
}
$selectedProvider = [string](Get-OptionalProperty -Object $profile -Name 'selectedProvider')
if ($selectedProvider -notin @('mutar-openxr', 'vorpx', 'starfield2vr')) {
    $profileBlockers += 'provider-not-allowlisted'
}
$gameProfile = Get-OptionalProperty -Object $profile -Name 'game'
$providerProfile = Get-OptionalProperty -Object $profile -Name 'provider'
$gameLaunchPath = [string](Get-OptionalProperty -Object $gameProfile -Name 'launchExecutablePath')
$gameInstallationRoot = [string](Get-OptionalProperty -Object $gameProfile -Name 'installationRoot')
$companionExecutablePath = [string](Get-OptionalProperty -Object $providerProfile -Name 'companionExecutablePath')
if ($profileBlockers.Count -gt 0) {
    Complete-BlockedLaunch -Blockers $profileBlockers
}

if (-not $NodeExecutablePath -or -not (Test-Path -LiteralPath $NodeExecutablePath -PathType Leaf)) {
    Complete-BlockedLaunch -Blockers @('canonical-node-executable-missing')
}
$NodeExecutablePath = (Resolve-Path -LiteralPath $NodeExecutablePath).Path
if ([System.IO.Path]::GetFileName($NodeExecutablePath) -ine 'node.exe') {
    Complete-BlockedLaunch -Blockers @('canonical-node-executable-invalid')
}

$simulationStatePath = Join-Path $workspaceRoot 'vr\starfield-vr-sim-air-link.json'
if ($ReadinessOnly -and -not $SimulateAirLinkForReadiness -and (Test-Path -LiteralPath $simulationStatePath -PathType Leaf)) {
    try {
        $simulationState = Get-Content -LiteralPath $simulationStatePath -Raw | ConvertFrom-Json
        if ($simulationState.schemaVersion -eq 'stephanos.starfield-vr-sim-air-link.v1' -and $simulationState.enabled -eq $true -and $simulationState.purpose -eq 'readiness-only') {
            $SimulateAirLinkForReadiness = $true
        }
    } catch {
        $SimulateAirLinkForReadiness = $false
    }
}
$metaClientPath = if ($vdTitle) { $null } else { Resolve-MetaClient }
if ($SimulateAirLinkForReadiness -and -not $ReadinessOnly) {
    Complete-BlockedLaunch -Blockers @('simulated-air-link-is-readiness-only')
}
$airLinkSimulated = [bool]($SimulateAirLinkForReadiness -and $ReadinessOnly)
$airLinkActive = if ($vdTitle) { $false } elseif ($airLinkSimulated) { $true } else { Test-AirLinkSessionActive }
if (-not $ReadinessOnly -and -not $airLinkActive -and $metaClientPath) {
    Start-Process -FilePath $metaClientPath | Out-Null
    $deadline = (Get-Date).AddSeconds([Math]::Max(1, $AirLinkWaitSeconds))
    while ((Get-Date) -lt $deadline -and -not $airLinkActive) {
        Start-Sleep -Milliseconds 500
        $airLinkActive = Test-AirLinkSessionActive
    }
}

$providerFiles = @()
$declaredProviderFiles = Get-OptionalProperty -Object $providerProfile -Name 'files'
if ($declaredProviderFiles) {
    foreach ($file in @($declaredProviderFiles)) {
        $providerFiles += Get-FileObservation -Path ([string]$file.path)
    }
}

$profileObservation = Get-FileObservation -Path $ProfilePath
$providerCacheObservation = Get-FileObservation -Path $providerCachePath
$providerSlotReceiptObservation = Get-FileObservation -Path $providerSlotReceiptPath
$titleAdmissionFileObservation = Get-FileObservation -Path $titleScreenAdmissionPath
$titleScreenHostBindingFileObservation = Get-FileObservation -Path $titleScreenHostBindingPath
$titleScreenConsumedFileObservation = Get-FileObservation -Path $titleScreenConsumedPath
$providerCache = $null
$providerSlotReceipt = $null
$titleScreenTrustedProducer = $null
$titleScreenHostBinding = $null
if ($providerCacheObservation.exists) {
    try {
        $providerCache = Get-Content -LiteralPath $providerCachePath -Raw | ConvertFrom-Json
        $titleScreenTrustedProducer = $providerCache.providers.starfield2vr.titleScreenAdmissionProducer
    }
    catch {
        $providerCache = $null
        $titleScreenTrustedProducer = $null
    }
}
if ($providerSlotReceiptObservation.exists) {
    try {
        $providerSlotReceipt = Get-Content -LiteralPath $providerSlotReceiptPath -Raw | ConvertFrom-Json
    }
    catch { $providerSlotReceipt = $null }
}
if ($titleScreenHostBindingFileObservation.exists) {
    try {
        $titleScreenHostBinding = Get-Content -LiteralPath $titleScreenHostBindingPath -Raw | ConvertFrom-Json
    }
    catch { $titleScreenHostBinding = $null }
}
$gameLauncherObservation = Get-FileObservation -Path $gameLaunchPath
$gameExecutableObservation = $null
$gameDistributionObservation = 'unknown'
if ($selectedProvider -eq 'starfield2vr') {
    $gameExecutableObservation = Get-StarfieldGameObservation -GameRoot $gameInstallationRoot
    $gameDistributionObservation = Get-StarfieldDistributionObservation -GameRoot $gameInstallationRoot
}
$companionObservation = Get-FileObservation -Path $companionExecutablePath
$activeOpenXrRuntimePath = Get-ActiveOpenXrRuntimePath
$titleScreenOnly = [bool]($selectedProvider -eq 'starfield2vr' -and $titleAdmissionFileObservation.exists)
$titleScreenAdmission = $null
if ($titleScreenOnly) {
    try {
        $titleScreenAdmission = Get-Content -LiteralPath $titleScreenAdmissionPath -Raw | ConvertFrom-Json
    }
    catch {
        $titleScreenAdmission = $null
    }
}
$sourceHead = if ([string]$env:STEPHANOS_SOURCE_HEAD -match '^[a-fA-F0-9]{40}$') {
    ([string]$env:STEPHANOS_SOURCE_HEAD).ToLowerInvariant()
} else {
    $gitCommand = Get-Command -Name 'git.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($gitCommand) {
        try {
            $candidateHead = (& $gitCommand.Source -C $repositoryRoot rev-parse HEAD 2>$null | Select-Object -First 1).Trim().ToLowerInvariant()
            if ($candidateHead -match '^[a-f0-9]{40}$') { $candidateHead } else { '' }
        }
        catch { '' }
    }
    else { '' }
}
$observations = [ordered]@{
    platform = 'win32'
    observedAtUtc = (Get-Date).ToUniversalTime().ToString('o')
    gameLauncher = $gameLauncherObservation
    gameExecutable = $gameExecutableObservation
    gameDistribution = $gameDistributionObservation
    providerFiles = @($providerFiles)
    companionExecutable = $companionObservation
    profile = $profileObservation
    providerCache = $providerCacheObservation
    providerSlotReceipt = $providerSlotReceipt
    titleScreenTrustedProducer = $titleScreenTrustedProducer
    titleScreenHostBinding = $titleScreenHostBinding
    titleScreenHostBindingFile = $titleScreenHostBindingFileObservation
    titleScreenConsumed = [bool]$titleScreenConsumedFileObservation.exists
    titleScreenConsumptionFile = $titleScreenConsumedFileObservation
    titleScreenOnly = $titleScreenOnly
    titleScreenPhase = 'prelaunch'
    titleScreenAdmission = $titleScreenAdmission
    titleScreenAdapter = if ($titleScreenAdmission) { $titleScreenAdmission.adapter } else { $null }
    titleScreenAdmissionFile = $titleAdmissionFileObservation
    metaClient = [ordered]@{
        path = $metaClientPath
        exists = [bool]($metaClientPath)
    }
    airLinkSession = [ordered]@{
        active = [bool]$airLinkActive
        simulated = [bool]$airLinkSimulated
        proofProcess = if ($airLinkSimulated) { 'SIMULATED_READINESS_ONLY' } elseif ($airLinkActive) { 'OculusDash' } else { '' }
    }
    xrRuntimeFiles = if ($vdTitle -or (Get-OptionalProperty -Object $titleScreenAdmission -Name 'xrRoute')) { Get-StarfieldXrFileIdentity -Manifest $activeOpenXrRuntimePath } else { $null }
    activeOpenXrRuntimePath = $activeOpenXrRuntimePath
}

$observationsPath = Join-Path ([System.IO.Path]::GetTempPath()) "starfield-vr-observations-$([guid]::NewGuid().ToString('N')).json"
try {
    $observationsJson = $observations | ConvertTo-Json -Depth 10
    [System.IO.File]::WriteAllText(
        $observationsPath,
        $observationsJson,
        (New-Object System.Text.UTF8Encoding($false))
    )
    $decisionJson = & $NodeExecutablePath $decisionScript --profile $ProfilePath --observations $observationsPath 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) {
        Complete-BlockedLaunch -Blockers @('canonical-launch-decision-failed') -ErrorText $decisionJson.Trim()
    }
    $decision = $decisionJson.Trim() | ConvertFrom-Json
}
catch {
    Complete-BlockedLaunch -Blockers @('canonical-launch-decision-unreadable') -ErrorText $_.Exception.Message
}
finally {
    Remove-Item -LiteralPath $observationsPath -Force -ErrorAction SilentlyContinue
}

$expectedAction = switch ($selectedProvider) {
    'mutar-openxr' { 'LAUNCH_MUTAR_OPENXR' }
    'vorpx' { 'LAUNCH_VORPX' }
    'starfield2vr' { 'LAUNCH_STARFIELD2VR' }
}
if ($selectedProvider -eq 'starfield2vr' -and [string]$decision.action -eq 'LAUNCH_STARFIELD2VR_TITLE_SCREEN') {
    $expectedAction = [string]$decision.action
}
if ($decision.ok -and [string]$decision.action -ne $expectedAction) {
    Complete-BlockedLaunch -Blockers @('launch-decision-provider-action-mismatch')
}

if ($RequireTitleScreenOnly -and (-not $decision.ok -or $selectedProvider -ne 'starfield2vr' -or
    [string]$decision.action -cne 'LAUNCH_STARFIELD2VR_TITLE_SCREEN')) {
    Complete-BlockedLaunch -Blockers @('starfield2vr-fourth-card-title-admission-not-verified')
}
if ($ReadinessOnly) {
    $verdict = if ($decision.ok) { 'STARFIELD_VR_LAUNCH_READY' } else { 'STARFIELD_VR_LAUNCH_BLOCKED' }
    $readinessIdentity = [ordered]@{
        provider = $selectedProvider
        profilePath = [string]$profileObservation.path
        profileSha256 = [string]$profileObservation.sha256
        launchSessionId = ''
        sourceHead = $sourceHead
        telemetrySessionId = ''
    }
    $receiptPath = Write-LaunchReceipt -Verdict $verdict -Decision $decision -Additional @{ observations = $observations; routeIdentity = $readinessIdentity }
    [ordered]@{
        verdict = $verdict
        decision = $decision
        receiptPath = $receiptPath
    } | ConvertTo-Json -Depth 12
    if (-not $decision.ok) { exit 2 }
    exit 0
}

if (-not $decision.ok) {
    $receiptPath = Write-LaunchReceipt -Verdict 'STARFIELD_VR_LAUNCH_BLOCKED' -Decision $decision -Additional @{ observations = $observations }
    Show-BlockedMessage -Blockers @($decision.blockers) -ReceiptPath $receiptPath
    exit 2
}

if (-not (Test-Path -LiteralPath $gamingResourceGovernorScript -PathType Leaf)) {
    Complete-BlockedLaunch -Blockers @('gaming-resource-governor-missing')
}

$resourceGuard = $null
try {
    $resourceGuardJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $gamingResourceGovernorScript -Action PrepareGaming -ProcessName 'Starfield' -ProfileName 'vr-maximum' 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { throw $resourceGuardJson.Trim() }
    $resourceGuard = $resourceGuardJson.Trim() | ConvertFrom-Json
    if ([string]$resourceGuard.phase -notin @('PREPARING','GAMING')) { throw 'gaming-resource-phase-not-protected' }
    if ($resourceGuard.active -ne $true) { throw 'gaming-resource-guard-not-active' }
    if ($resourceGuard.heavyModelAllowed -ne $false) { throw 'gaming-resource-heavy-model-not-blocked' }
    if ($resourceGuard.localModelAllowed -ne $false) { throw 'gaming-resource-local-model-not-blocked' }
    if ($resourceGuard.evictionHealthy -ne $true) { throw 'gaming-resource-eviction-unhealthy' }
    if (@($resourceGuard.heavyModelsAfter).Count -gt 0) { throw 'gaming-resource-heavy-model-remained' }
    if (@($resourceGuard.loadedModelsAfter).Count -gt 0) { throw 'gaming-resource-local-model-remained' }
}
catch {
    Complete-BlockedLaunch -Blockers @('starfield-vr-gaming-resource-preflight-failed') -ErrorText $_.Exception.Message
}

$launchExecutable = (Resolve-Path -LiteralPath $gameLaunchPath).Path
$verifiedWorkingDirectory = [System.IO.Path]::GetDirectoryName($launchExecutable)
$declaredWorkingDirectory = (Resolve-Path -LiteralPath $gameInstallationRoot).Path
if (-not [string]::Equals(
    $declaredWorkingDirectory,
    $verifiedWorkingDirectory,
    [System.StringComparison]::OrdinalIgnoreCase
)) {
    Complete-BlockedLaunch -Blockers @('game-installation-root-not-bound-to-launch-executable')
}
$workingDirectory = $verifiedWorkingDirectory
$launchSessionId = [guid]::NewGuid().ToString('N')
$routeIdentity = [ordered]@{
    provider = $selectedProvider
    profilePath = [string]$profileObservation.path
    profileSha256 = [string]$profileObservation.sha256
    launchSessionId = $launchSessionId
    sourceHead = $sourceHead
    telemetrySessionId = ''
}
$companionProcessId = $null
$companionReused = $false
$performanceMode = $null
$performanceGuardianProcessId = $null
if ($decision.action -eq 'LAUNCH_MUTAR_OPENXR') {
    if (-not (Test-Path -LiteralPath $performanceModeScript -PathType Leaf)) {
        Complete-BlockedLaunch -Blockers @('starfield-vr-performance-mode-missing')
    }
    try {
        $performanceJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Enter -WorkspaceRoot $workspaceRoot -GameRoot $workingDirectory -Provider $selectedProvider -ProfilePath ([string]$profileObservation.path) -ProfileSha256 ([string]$profileObservation.sha256) -LaunchSessionId $launchSessionId -SourceHead $sourceHead 2>&1 | Out-String
        if ($LASTEXITCODE -ne 0) { throw $performanceJson.Trim() }
        $performanceMode = $performanceJson.Trim() | ConvertFrom-Json
        if ($performanceMode.routeIdentity) {
            $routeIdentity.telemetrySessionId = [string]$performanceMode.routeIdentity.telemetrySessionId
        }
    }
    catch {
        Complete-BlockedLaunch -Blockers @('starfield-vr-performance-mode-enter-failed') -ErrorText $_.Exception.Message
    }
}

if ($decision.action -eq 'LAUNCH_VORPX') {
    $companionExecutable = (Resolve-Path -LiteralPath $companionExecutablePath).Path
    $companionSession = Start-OrReuseVerifiedVorpXCompanion -CompanionExecutable $companionExecutable
    if ([string]$companionSession.Blocker) {
        Complete-BlockedLaunch -Blockers @([string]$companionSession.Blocker)
    }
    $companionProcessId = [int]$companionSession.Id
    $companionReused = [bool]$companionSession.Reused
}

if ($decision.action -eq 'LAUNCH_STARFIELD2VR_TITLE_SCREEN') {
    $launchSessionId = [guid]::NewGuid().ToString('D')
    $nativeWitness = $null
    try {
        . (Join-Path $PSScriptRoot 'starfield2vr-title-observer.ps1')
        $titleObserver = Get-Starfield2VrTitleObserver -WorkspaceRoot $workspaceRoot -RepositoryRoot $repositoryRoot -LaunchToken $launchSessionId -NodeExecutable $NodeExecutablePath
        $titleTxId = [string]$providerSlotReceipt.transaction.id
        if ($titleTxId -cnotmatch '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' -or
            (Test-Path -LiteralPath $titleObserver.tracePath)) { throw 'starfield2vr-title-exact-transaction-or-trace-missing' }
        Add-Type -Path (Join-Path $PSScriptRoot 'starfield2vr-title-process-exit-witness.cs')
        New-Starfield2VrTitleTraceArea -TracePath $titleObserver.tracePath
        Write-TitleScreenConsumptionReceipt
        $titleChildStart = New-Starfield2VrTitleChildStartInfo -WorkspaceRoot $workspaceRoot -RepositoryRoot $repositoryRoot -LaunchToken $launchSessionId -NodeExecutable $NodeExecutablePath -ExecutablePath $launchExecutable -WorkingDirectory $workingDirectory
        $titleGame = [Diagnostics.Process]::Start($titleChildStart)
        $nativeWitness = [Stephanos.StarfieldTitleOnly.ProcessExitWitness]::new($titleGame,$launchExecutable,
            [string]$titleScreenAdmission.game.executableSha256,[guid]$launchSessionId)
        $titleGame.Dispose()
        $watch = [Diagnostics.Stopwatch]::StartNew()
        do {
            $exited = $nativeWitness.Read([guid]$launchSessionId,$nativeWitness.ProcessId,$nativeWitness.BornFiletime)
            if (-not $exited) { Start-Sleep -Milliseconds 125 }
        } while (-not $exited -and $watch.Elapsed.TotalSeconds -lt 600)
        if (-not $exited) { throw 'starfield2vr-title-game-exit-unobserved' }
        $authority = [ordered]@{
            attemptId = [string]$titleScreenAdmission.attemptId
            slotTransactionId = $titleTxId
            admissionSha256 = [string]$titleAdmissionFileObservation.sha256
            launchToken = $launchSessionId
            exeSha256 = $nativeWitness.ExecutableFileSha256
        }
        $exitObservation = [ordered]@{
            attemptId = $authority.attemptId
            launchToken = $launchSessionId
            exeSha256 = $nativeWitness.ExecutableFileSha256
            pid = $nativeWitness.ProcessId
            bornFiletime100ns = [string]$nativeWitness.BornFiletime
            exitFiletime100ns = [string]$exited.ExitFiletime
            exitCode = $exited.ExitCode
        }
        $projection = @{attempt=$authority;process=$exitObservation;tracePath=$titleObserver.tracePath} | ConvertTo-Json -Depth 8 -Compress
        $priorEncoding = $OutputEncoding
        try {
            $OutputEncoding = [Text.UTF8Encoding]::new($false)
            $proof = $projection | & $NodeExecutablePath (Join-Path $PSScriptRoot 'starfield2vr-title-exit-read.mjs')
        }
        finally { $OutputEncoding = $priorEncoding }
        if ($LASTEXITCODE -ne 0 -or -not ($proof -join '')) { throw 'starfield2vr-title-xr-release-unobserved' }
        $proofText = ($proof -join [Environment]::NewLine)
        $proofPath = Join-Path (Split-Path -Parent $titleObserver.tracePath) 'exit-observation.json'
        $proofBytes = [Text.UTF8Encoding]::new($false).GetBytes($proofText)
        $proofFile = [IO.File]::Open($proofPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read)
        try { $proofFile.Write($proofBytes,0,$proofBytes.Length); $proofFile.Flush($true) }
        finally { $proofFile.Dispose() }
        $proofText
        exit 0
    }
    catch {
        @{state='HOLD_SLOT'; reason=$_.Exception.Message} | ConvertTo-Json -Compress
        exit 2
    }
    finally { if ($nativeWitness) { $nativeWitness.Dispose() } }
}
try {
    $gameProcess = Start-StarfieldWithMetaAirLinkIsolation -ExecutablePath $launchExecutable -WorkingDirectory $workingDirectory -VisualTelemetry $(if ($performanceMode) { $performanceMode.visualTelemetry } else { $null })
}
catch {
    if ($performanceMode -and $performanceMode.sessionPath) {
        & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Restore -SessionPath ([string]$performanceMode.sessionPath) | Out-Null
    }
    Complete-BlockedLaunch -Blockers @('starfield-vr-game-launch-failed') -ErrorText $_.Exception.Message
}

if ($performanceMode -and $performanceMode.sessionPath) {
    try {
        $guardianJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action StartGuard -SessionPath ([string]$performanceMode.sessionPath) -GameProcessId ([int]$gameProcess.Id) 2>&1 | Out-String
        if ($LASTEXITCODE -ne 0 -or -not $guardianJson.Trim()) { throw $guardianJson.Trim() }
        $guardianStart = $guardianJson.Trim() | ConvertFrom-Json
        if ($guardianStart.ok -ne $true -or [int]$guardianStart.sampleCount -lt 1 -or [string]$guardianStart.proof -ne 'FIRST_SAMPLE_RECORDED') {
            throw 'Starfield VR telemetry guardian did not prove the first sample.'
        }
        $performanceGuardianProcessId = [int]$guardianStart.guardianProcessId
    }
    catch {
        try { Stop-Process -Id $gameProcess.Id -Force -ErrorAction SilentlyContinue } catch {}
        try {
            & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Restore -SessionPath ([string]$performanceMode.sessionPath) | Out-Null
        } catch {}
        Complete-BlockedLaunch -Blockers @('starfield-vr-telemetry-guardian-start-failed') -ErrorText $_.Exception.Message
    }
}

$receiptPath = Write-LaunchReceipt `
    -Verdict 'STARFIELD_VR_LAUNCH_STARTED' `
    -Decision $decision `
    -Additional @{
        observations = $observations
        routeIdentity = $routeIdentity
        launchExecutable = $launchExecutable
        gameProcessId = $gameProcess.Id
        companionProcessId = $companionProcessId
        companionReused = $companionReused
        performanceMode = $performanceMode
        performanceGuardianProcessId = $performanceGuardianProcessId
        resourceGovernor = $resourceGuard
        virtualDesktopOculusCompatibilityLayerDisabled = $true
        virtualDesktopOculusCompatibilityDisableEnvironment = $virtualDesktopOculusCompatibilityDisableEnvironment
    }

[ordered]@{
    verdict = 'STARFIELD_VR_LAUNCH_STARTED'
    selectedProvider = $decision.selectedProvider
    routeIdentity = $routeIdentity
    gameProcessId = $gameProcess.Id
    performanceMode = $performanceMode
    performanceGuardianProcessId = $performanceGuardianProcessId
    resourceGovernorPhase = if ($resourceGuard) { [string]$resourceGuard.phase } else { '' }
    virtualDesktopOculusCompatibilityLayerDisabled = $true
    receiptPath = $receiptPath
} | ConvertTo-Json -Depth 6
