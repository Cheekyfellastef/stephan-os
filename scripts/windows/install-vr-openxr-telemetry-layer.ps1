[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$WorkspaceRoot = '',
    [string]$OpenXrSourceRoot = '',
    [switch]$ValidateOnly,
    [ValidatePattern('^[0-9a-f]{64}$')][string]$ActivatePreparedSet = '',
    [ValidatePattern('^[0-9a-f]{64}$')][string]$ExpectedCandidateProofSha256 = '',
    [ValidatePattern('^(ABSENT|[0-9a-f]{64})$')][string]$ExpectedActiveDllSha256 = '',
    [ValidatePattern('^(ABSENT|[0-9a-f]{64})$')][string]$ExpectedActiveProofSha256 = '',
    [switch]$Rollback,
    [ValidatePattern('^[0-9a-f]{64}$')][string]$ExpectedRollbackDllSha256 = '',
    [ValidatePattern('^[0-9a-f]{64}$')][string]$ExpectedRollbackProofSha256 = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not $WorkspaceRoot) {
    $WorkspaceRoot = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace'
}
if (-not $OpenXrSourceRoot) {
    $OpenXrSourceRoot = Join-Path $WorkspaceRoot 'vr\source\starfield-aer-stabilizer\starfield2vr\build\build-release-msvc\_deps\openxr-src'
}

. (Join-Path $PSScriptRoot 'vr-openxr-telemetry-package.ps1')
$WorkspaceRoot=[IO.Path]::GetFullPath($WorkspaceRoot)
$deployRoot=Join-Path $WorkspaceRoot 'vr\telemetry\openxr-layer'
$active=Join-Path $deployRoot 'install-current.json'
$previous=Join-Path $deployRoot 'install-previous.json'
$operationCount=[int][bool]$ValidateOnly+[int][bool]$ActivatePreparedSet+[int][bool]$Rollback
if ($operationCount -gt 1) {throw 'Select only one OpenXR package operation.'}
if ($ActivatePreparedSet -or $Rollback) {
    if (-not $ExpectedActiveDllSha256 -or -not $ExpectedActiveProofSha256 -or ($ActivatePreparedSet -and -not $ExpectedCandidateProofSha256) -or
        ($Rollback -and ($ExpectedActiveDllSha256 -ceq 'ABSENT' -or -not $ExpectedRollbackDllSha256 -or -not $ExpectedRollbackProofSha256))) {
        throw 'OpenXR package mutation requires the reviewed intended and current exact identities.'
    }
    Assert-VrObserverOrdinaryPath $deployRoot $true
    if (-not $PSCmdlet.ShouldProcess($active,'Select already verified user-mode OpenXR package')) {return}
    $lockPath=Join-Path $deployRoot 'selection.lock'
    if (Test-Path -LiteralPath $lockPath){Assert-VrObserverOrdinaryPath $lockPath $false}
    $lock=[IO.File]::Open($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
    $lease=$null
    try {
        $seen='ABSENT'
        if(Test-Path -LiteralPath $active){
            try {
                $current=Read-VrObserverPackage $deployRoot $active $false ([bool]$Rollback) $false $ExpectedActiveProofSha256 $true
                $seen=$current.Proof.dllSha256
            } catch {throw "OpenXR package active bytes changed or unproven; selection is held. $($_.Exception.Message)"}
        }
        if ($seen -cne $ExpectedActiveDllSha256 -or ($seen -ceq 'ABSENT' -and $ExpectedActiveProofSha256 -cne 'ABSENT')) {
            throw 'OpenXR package active bytes changed; selection is held.'
        }
        if (Test-Path -LiteralPath $previous){Assert-VrObserverOrdinaryPath $previous $false}
        $temp=Join-Path $deployRoot ('pointer-'+[guid]::NewGuid().ToString('N')+'.tmp')
        # A proof has one pinned bounded read: both its reviewed digest and
        # parsed values come from that byte snapshot. Rollback copies that
        # exact retained byte array, not a second read of the previous path.
        if($Rollback) {
            try { $old=Read-VrObserverPackage $deployRoot $previous $false $false $false $ExpectedRollbackProofSha256 $true }
            catch {throw "OpenXR rollback package differs from the accepted previous release. $($_.Exception.Message)"}
            if($old.Proof.dllSha256 -cne $ExpectedRollbackDllSha256){
                throw 'OpenXR rollback package differs from the accepted previous release.'
            }
            [IO.File]::WriteAllBytes($temp,$old.Bytes)
            $expectedNewProof=$old.Sha256
        } else {
            $candidate=Join-Path $deployRoot ('sets\'+$ActivatePreparedSet+'\candidate.json')
            try { $snapshot=Read-VrObserverPackage $deployRoot $candidate $true $false $false $ExpectedCandidateProofSha256 $true }
            catch {throw "OpenXR package candidate proof differs from reviewed bytes or schema. $($_.Exception.Message)"}
            $selected=$snapshot.Proof
            $selected.finalVerdict='VR_OPENXR_TELEMETRY_LAYER_INSTALLED'
            $selected | Add-Member -NotePropertyName candidateProofSha256 -NotePropertyValue $snapshot.Sha256
            $selectedBytes=[Text.UTF8Encoding]::new($false).GetBytes(($selected|ConvertTo-Json -Depth 8))
            $sha=[Security.Cryptography.SHA256]::Create()
            try {$expectedNewProof=[BitConverter]::ToString($sha.ComputeHash($selectedBytes)).Replace('-','').ToLowerInvariant()}
            finally {$sha.Dispose()}
            [IO.File]::WriteAllBytes($temp,$selectedBytes)
        }
        $lease=Read-VrObserverPackage $deployRoot $temp $false $false $true $expectedNewProof
        if ($seen -ceq 'ABSENT') {
            if(Test-Path -LiteralPath $active){throw 'OpenXR active proof changed during selection.'}
            [IO.File]::Move($temp,$active)
        } else {
            try {$null=Read-VrObserverProofSnapshot $active $ExpectedActiveProofSha256}
            catch {throw 'OpenXR active proof changed during selection.'}
            [IO.File]::Replace($temp,$active,$previous)
            # Never certify atomic rollback custody from a DLL digest alone.
            $null=Read-VrObserverProofSnapshot $previous $ExpectedActiveProofSha256
        }
        # Full byte-identical selector readback, including provenance and
        # candidate bind; equal DLL bytes alone can never satisfy this proof.
        $readback=Read-VrObserverPackage $deployRoot $active $false $false $false $lease.Snapshot.Sha256 $true
        $readback.Proof|ConvertTo-Json -Depth 8
    } finally {
        try { if($lease){Close-VrObserverLayerPins $lease.Pins} } finally { $lock.Dispose() }
    }
    return
}
if ($ExpectedCandidateProofSha256 -or $ExpectedActiveDllSha256 -or $ExpectedActiveProofSha256 -or $ExpectedRollbackDllSha256 -or $ExpectedRollbackProofSha256) {
    throw 'OpenXR selection arguments may not be supplied to the build step.'
}

$sourceRoot = Join-Path $repoRoot 'src\vr\Stephanos.OpenXrTelemetryLayer'
$sourcePath = Join-Path $sourceRoot 'stephanos-openxr-telemetry-layer.cpp'
$testPath = Join-Path $sourceRoot 'stephanos-openxr-telemetry-layer.test.cpp'
$manifestSource = Join-Path $sourceRoot 'layer.json'
$openXrInclude = Join-Path $OpenXrSourceRoot 'include'
$openXrCommon = Join-Path $OpenXrSourceRoot 'src\common'
$vcvars = 'C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat'

foreach ($required in @($sourcePath, $testPath, $manifestSource, $vcvars, (Join-Path $openXrInclude 'openxr\openxr.h'), (Join-Path $openXrCommon 'loader_interfaces.h'))) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) {
        throw "VR OpenXR telemetry build dependency missing: $required"
    }
}

$sourceHead = (& git -C $repoRoot rev-parse HEAD 2>$null | Select-Object -First 1).Trim().ToLowerInvariant()
if ($sourceHead -notmatch '^[0-9a-f]{40}$') {
    throw 'Unable to prove repository HEAD for VR OpenXR telemetry layer.'
}
$trackedPaths = @(
    'src/vr/Stephanos.OpenXrTelemetryLayer/stephanos-openxr-telemetry-layer.cpp',
    'src/vr/Stephanos.OpenXrTelemetryLayer/stephanos-openxr-telemetry-layer.test.cpp',
    'src/vr/Stephanos.OpenXrTelemetryLayer/layer.json',
    'scripts/windows/install-vr-openxr-telemetry-layer.ps1',
    'scripts/windows/vr-openxr-telemetry-package.ps1'
)
$dirty = (& git -C $repoRoot status --porcelain --untracked-files=all -- $trackedPaths 2>$null | Out-String).Trim()
if ($LASTEXITCODE -ne 0) { throw 'Unable to verify telemetry layer source status.' }

if ($ValidateOnly) {
    [ordered]@{
        schemaVersion = 'stephanos.vr-openxr-telemetry-layer-install.v1'
        ok = $true
        sourceHead = $sourceHead
        sourceDirty = [bool]$dirty
        compilerAvailable = $true
        openXrHeadersAvailable = $true
        writesWorkspaceOnly = $true
        launchesGame = $false
        finalVerdict = 'VR_OPENXR_TELEMETRY_LAYER_BUILD_READY'
    } | ConvertTo-Json -Compress
    exit 0
}

if ($dirty) {throw 'OpenXR package build requires the exact clean tracked source.'}
if (-not $PSCmdlet.ShouldProcess($deployRoot,'Build and stage a new passive OpenXR package without activating it')) {return}
Assert-VrObserverOrdinaryPath $WorkspaceRoot $true
foreach ($part in @((Join-Path $WorkspaceRoot 'vr'),(Join-Path $WorkspaceRoot 'vr\telemetry'),$deployRoot,(Join-Path $deployRoot 'sets'))) {
    if (-not (Test-Path -LiteralPath $part)) {New-Item -ItemType Directory -Path $part | Out-Null}
    Assert-VrObserverOrdinaryPath $part $true
}
$stageRoot=Join-Path $deployRoot ('pending-'+[guid]::NewGuid().ToString('N').Substring(0,12))
$binRoot=Join-Path $stageRoot 'bin'
$layerRoot=Join-Path $stageRoot 'layer'
$buildRoot=Join-Path $stageRoot 'build'
foreach ($dir in @($stageRoot,$binRoot,$layerRoot,$buildRoot)) {New-Item -ItemType Directory -Path $dir | Out-Null}

$comspec = Join-Path $env:SystemRoot 'System32\cmd.exe'
$environmentLines = & $comspec /d /c ('call "' + $vcvars + '" >nul && set')
if ($LASTEXITCODE -ne 0) { throw 'MSVC environment setup failed.' }
foreach ($line in $environmentLines) {
    if ($line -match '^([^=]+)=(.*)$') {
        [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process')
    }
}

$dllPath = Join-Path $binRoot 'stephanos-openxr-telemetry-layer.dll'
$objPath = Join-Path $buildRoot 'stephanos-openxr-telemetry-layer.obj'
$testExe = Join-Path $buildRoot 'stephanos-openxr-telemetry-layer.test.exe'
$testObj = Join-Path $buildRoot 'stephanos-openxr-telemetry-layer.test.obj'
$commonArgs = @(
    '/nologo', '/std:c++17', '/EHsc', '/O2', '/MT',
    '/I', $openXrInclude,
    '/I', $openXrCommon
)

& cl.exe @commonArgs /LD $sourcePath "/Fo$objPath" "/Fe$dllPath"
if ($LASTEXITCODE -ne 0) { throw 'VR OpenXR telemetry DLL build failed.' }
& cl.exe @commonArgs $testPath "/Fo$testObj" "/Fe$testExe"
if ($LASTEXITCODE -ne 0) { throw 'VR OpenXR telemetry test build failed.' }
$testText = & $testExe 2>&1 | Out-String
if ($LASTEXITCODE -ne 0 -or -not $testText.Trim()) {throw 'VR OpenXR inert native test failed.'}
$test=$testText.Trim() | ConvertFrom-Json
if ($test.passed -ne $true -or $test.gameLaunched -ne $false -or $test.frameMutation -ne $false) {
    throw 'VR OpenXR telemetry native test did not prove pass-through safety.'
}
$manifestPath=Join-Path $layerRoot $script:VrObserverManifestName
Write-VrObserverStagedManifest $manifestSource $manifestPath
$dllHash=Get-VrObserverSha $dllPath
Assert-VrObserverLayerFiles $manifestPath $dllPath $dllHash
$setRoot=Join-Path $deployRoot ('sets\'+$dllHash)
if(Test-Path -LiteralPath $setRoot){throw 'OpenXR version set already exists; it will not be overwritten.'}
$selectedManifest=Join-Path $setRoot ('layer\'+$script:VrObserverManifestName)
$selectedDll=Join-Path $setRoot ('bin\'+$script:VrObserverDllName)
$proof=[ordered]@{
    schemaVersion='stephanos.vr-openxr-telemetry-layer-install.v2'
    builtAtUtc=(Get-Date).ToUniversalTime().ToString('o')
    sourceHead=$sourceHead
    sourceDirtyAtBuild=$false
    layerName='XR_APILAYER_STEPHANOS_telemetry_v1'
    manifestPath=$selectedManifest
    layerDirectory=Split-Path -Parent $selectedManifest
    dllPath=$selectedDll
    setId=$dllHash
    manifestSha256=$script:VrObserverManifestSha
    dllSha256=$dllHash
    sourceSha256=Get-VrObserverSha $sourcePath
    nativeTest=$test
    pixelContentSampling=$false
    modifiesFrameData=$false
    launchesGame=$false
    finalVerdict='VR_OPENXR_TELEMETRY_LAYER_STAGED'
}
[IO.File]::WriteAllText((Join-Path $stageRoot 'candidate.json'),($proof|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
[IO.Directory]::Move($stageRoot,$setRoot)
$candidate=Join-Path $setRoot 'candidate.json'
$builtSnapshot=Read-VrObserverPackage $deployRoot $candidate $true $false $false '' $true
$built=$builtSnapshot.Proof
$built | Add-Member -NotePropertyName candidateProofSha256 -NotePropertyValue $builtSnapshot.Sha256
$built | ConvertTo-Json -Depth 8
