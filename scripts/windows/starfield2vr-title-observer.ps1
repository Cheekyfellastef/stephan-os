function Assert-Starfield2VrFixedDirectory {
    param([string]$Path)
    $item = Get-Item -LiteralPath $Path -Force -ErrorAction Stop
    if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'starfield2vr-observer-untrusted-directory'
    }
}

function Test-Starfield2VrTextHash {
    param([string]$Path, [string]$ExpectedSha256)
    # Git's LF and stock Windows checkout CRLF bytes can describe the same
    # reviewed Git blob. Accept only those representations of this exact text.
    $text = [IO.File]::ReadAllText($Path) -replace "\r\n", [string][char]10
    $utf8 = [Text.UTF8Encoding]::new($false)
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        foreach ($variant in @($text,$text.Replace([string][char]10,[string][char]13+[string][char]10))) {
            $digest = [BitConverter]::ToString($sha.ComputeHash($utf8.GetBytes($variant))).Replace('-','')
            if ($digest -ieq $ExpectedSha256) { return $true }
        }
        return $false
    }
    finally { $sha.Dispose() }
}

function Get-Starfield2VrReviewedObserverFiles {
    param([string]$ProfileRoot,[string]$RepositoryRoot,$Release)
    # Production callers get Release only from the existing signed title
    # admission validator. No profile-selected directories and no override.
    if ([string]$Release.releaseId -cnotmatch '^[a-f0-9]{32}$') { throw 'starfield2vr-observer-release-id-invalid' }
    $privateHome = Join-Path $ProfileRoot '.stephanos'
    $releaseRoot = Join-Path $privateHome ('fourth-exact-installer-rehearsal-' + $Release.releaseId)
    $privateWorkspace = Join-Path $releaseRoot 'private-workspace'
    $root = Join-Path $privateWorkspace 'vr\telemetry\openxr-layer'
    $layer = Join-Path $root 'layer'
    $manifest = Join-Path $layer 'stephanos-openxr-telemetry-layer.json'
    $dll = Join-Path $root 'bin\stephanos-openxr-telemetry-layer.dll'
    $proofPath = Join-Path $root 'install-current.json'
    $source = Join-Path $RepositoryRoot 'src\vr\Stephanos.OpenXrTelemetryLayer\stephanos-openxr-telemetry-layer.cpp'
    $manifestSource = Join-Path $RepositoryRoot 'src\vr\Stephanos.OpenXrTelemetryLayer\layer.json'
    foreach ($inputPath in @($ProfileRoot,$privateHome,$releaseRoot,$privateWorkspace,
        (Join-Path $privateWorkspace 'vr'),(Join-Path $privateWorkspace 'vr\telemetry'),$root,$layer,(Join-Path $root 'bin'))) {
        Assert-Starfield2VrFixedDirectory $inputPath
    }
    foreach ($inputPath in @($manifest,$dll,$proofPath)) {
        $item = Get-Item -LiteralPath $inputPath -Force -ErrorAction Stop
        if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'starfield2vr-observer-untrusted-file' }
    }
    if ((Get-FileHash -LiteralPath $proofPath).Hash -ine $Release.receiptSha256 -or
        (Get-FileHash -LiteralPath $manifest).Hash -ine $Release.manifestSha256 -or
        (Get-FileHash -LiteralPath $dll).Hash -ine $Release.dllSha256 -or
        -not (Test-Starfield2VrTextHash $source $Release.sourceSha256) -or
        -not (Test-Starfield2VrTextHash $manifestSource $Release.manifestSha256)) {
        throw 'starfield2vr-observer-release-provenance-mismatch'
    }
    $proof = Get-Content -LiteralPath $proofPath -Raw | ConvertFrom-Json
    if ($proof.schemaVersion -cne 'stephanos.vr-openxr-telemetry-layer-install.v1' -or
        $proof.finalVerdict -cne 'VR_OPENXR_TELEMETRY_LAYER_INSTALLED' -or
        $proof.layerName -cne 'XR_APILAYER_STEPHANOS_telemetry_v1' -or
        $proof.manifestPath -ine $manifest -or $proof.layerDirectory -ine $layer -or $proof.dllPath -ine $dll -or
        $proof.sourceHead -cne $Release.sourceHead -or $proof.sourceDirtyAtBuild -ne $false -or
        $proof.sourceSha256 -cne $Release.sourceSha256 -or $proof.dllSha256 -cne $Release.dllSha256 -or
        $proof.nativeTest.passed -ne $true -or $proof.nativeTest.frameMutation -ne $false -or
        $proof.nativeTest.gameLaunched -ne $false -or $proof.modifiesFrameData -ne $false -or
        $proof.pixelContentSampling -ne $false -or $proof.launchesGame -ne $false) {
        throw 'starfield2vr-observer-native-install-receipt-mismatch'
    }
    return $layer
}

function Get-Starfield2VrTitleObserver {
    param([string]$WorkspaceRoot, [string]$RepositoryRoot, [guid]$LaunchToken, [string]$NodeExecutable)
    $profileRoot = [IO.Path]::GetFullPath($env:USERPROFILE)
    if ([Environment]::GetEnvironmentVariable('XR_RUNTIME_JSON','Process')) {
        throw 'starfield2vr-title-child-runtime-override-not-admitted'
    }
    $ordinaryWorkspace = Join-Path $profileRoot 'Documents\Stephanos-openclaw-workspace'
    if ([IO.Path]::GetFullPath($WorkspaceRoot) -ine $ordinaryWorkspace -or $LaunchToken -eq [guid]::Empty) {
        throw 'starfield2vr-title-observer-workspace-or-token-unexpected'
    }
    $traceRoot = Join-Path $WorkspaceRoot 'vr\telemetry\openxr-layer'
    foreach ($inputPath in @($profileRoot,(Join-Path $profileRoot 'Documents'),$WorkspaceRoot,
        (Join-Path $WorkspaceRoot 'vr'),(Join-Path $WorkspaceRoot 'vr\telemetry'),$traceRoot)) {
        Assert-Starfield2VrFixedDirectory $inputPath
    }
    $raw = & $NodeExecutable (Join-Path $RepositoryRoot 'scripts\windows\starfield2vr-title-observer-preflight.mjs')
    if ($LASTEXITCODE -ne 0 -or -not $raw) { throw 'starfield2vr-signed-host-observer-binding-unavailable' }
    $release = ($raw -join [Environment]::NewLine) | ConvertFrom-Json
    $layer = Get-Starfield2VrReviewedObserverFiles -ProfileRoot $profileRoot -RepositoryRoot $RepositoryRoot -Release $release
    return [pscustomobject]@{
        layerDirectory = $layer
        tracePath = Join-Path (Join-Path $traceRoot ('title-' + $LaunchToken.ToString('D'))) 'observer.jsonl'
        targetExecutable = 'Starfield.exe'
        launchSessionId = $LaunchToken.ToString('D')
        gameId = 'starfield'
    }
}

function New-Starfield2VrTitleChildStartInfo {
    param([string]$WorkspaceRoot,[string]$RepositoryRoot,[guid]$LaunchToken,[string]$NodeExecutable,
        [string]$ExecutablePath,[string]$WorkingDirectory)
    $Observer = Get-Starfield2VrTitleObserver -WorkspaceRoot $WorkspaceRoot -RepositoryRoot $RepositoryRoot -LaunchToken $LaunchToken -NodeExecutable $NodeExecutable
    $fixedGamePath = [IO.Path]::GetFullPath((Join-Path $WorkingDirectory 'Starfield.exe'))
    if ([IO.Path]::GetFullPath($ExecutablePath) -ine $fixedGamePath -or
        $Observer.targetExecutable -cne 'Starfield.exe' -or $Observer.gameId -cne 'starfield') {
        throw 'starfield2vr-title-child-not-starfield'
    }
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = $fixedGamePath
    $start.WorkingDirectory = $WorkingDirectory
    $start.UseShellExecute = $false
    # Do not change the parent environment or append inherited/shared layers.
    $start.EnvironmentVariables['DISABLE_XR_APILAYER_VIRTUALDESKTOP_OCULUS_COMPATIBILITY'] = '1'
    $start.EnvironmentVariables['XR_API_LAYER_PATH'] = $Observer.layerDirectory
    $start.EnvironmentVariables['XR_ENABLE_API_LAYERS'] = 'XR_APILAYER_STEPHANOS_telemetry_v1'
    $start.EnvironmentVariables['STEPHANOS_VR_TELEMETRY_TRACE_PATH'] = $Observer.tracePath
    $start.EnvironmentVariables['STEPHANOS_VR_TELEMETRY_TARGET_EXE'] = $Observer.targetExecutable
    $start.EnvironmentVariables['STEPHANOS_VR_TELEMETRY_LAUNCH_SESSION_ID'] = $Observer.launchSessionId
    $start.EnvironmentVariables['STEPHANOS_VR_TELEMETRY_GAME_ID'] = $Observer.gameId
    return $start
}

function New-Starfield2VrTitleTraceArea {
    param([string]$TracePath)
    $directory = Split-Path -Parent $TracePath
    if (Test-Path -LiteralPath $directory) { throw 'starfield2vr-title-trace-already-exists' }
    $security = [Security.AccessControl.DirectorySecurity]::new()
    $security.SetAccessRuleProtection($true,$false)
    $owner = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
    foreach ($principal in @($owner,$system)) {
        $rule = [Security.AccessControl.FileSystemAccessRule]::new($principal,'FullControl',
            'ContainerInherit, ObjectInherit','None','Allow')
        $security.AddAccessRule($rule)
    }
    # Windows PowerShell hosts the driver. On unsupported hosts fail before launch.
    $dir = [IO.DirectoryInfo]::new($directory)
    $dir.Create($security)
    if (-not (Get-Acl -LiteralPath $directory).AreAccessRulesProtected) { throw 'starfield2vr-title-trace-acl-unproven' }
}
