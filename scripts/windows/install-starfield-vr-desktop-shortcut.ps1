[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [string]$ProfilePath = '',
    [switch]$EnableStarfield2VrAttendedFourthCard
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# The existing protected enrollment custodian, not this shortcut installer,
# binds the independent review and exact release package. Nothing written here
# enrolls a host or elevates the installer's authority.
function Assert-Starfield2VrAttendedReleaseBinding {
    param($Manifest, $Review, $Trusted, $Measured, [string]$SourceHead)
    $requiredHashes = @(
        $Trusted.AssemblySha256, $Trusted.ReleaseManifestSha256, $Trusted.ReleaseReviewReceiptSha256,
        $Trusted.ReleaseSourceDeltaSha256, $Trusted.AttendedIssuerSha256, $Manifest.issuerSha256, $Review.issuerSha256,
        $Measured.ManifestSha256, $Measured.ReviewReceiptSha256,
        $Measured.AssemblySha256, $Measured.RunnerSha256, $Measured.WriterSha256,
        $Measured.AdmissionSha256, $Measured.AttemptMarkerSha256, $Measured.NativeProcessSourceSha256,
        $Measured.NativeEstateSourceSha256, $Measured.IssuerModuleSha256, $Measured.WorkerNodeSha256,
        $Measured.WorkerEntrySha256, $Measured.WorkerRunnerSha256, $Measured.WorkerExitCorrelationSha256,
        $Measured.WorkerEntrySourceSha256, $Measured.ExitCorrelationSourceSha256,
        $Manifest.assemblySha256, $Manifest.runnerSha256,
        $Manifest.writerSha256, $Manifest.admissionSha256, $Manifest.attemptMarkerSha256,
        $Manifest.nativeProcessSourceSha256, $Manifest.nativeEstateSourceSha256,
        $Manifest.issuerModuleSha256, $Manifest.workerNodeSha256, $Manifest.workerEntrySha256,
        $Manifest.workerRunnerSha256, $Manifest.workerExitCorrelationSha256,
        $Manifest.reviewReceiptSha256, $Manifest.sourceDeltaSha256, $Review.sourceDeltaSha256,
        $Review.assemblySha256, $Review.runnerSha256, $Review.writerSha256,
        $Review.admissionSha256, $Review.attemptMarkerSha256, $Review.nativeProcessSourceSha256,
        $Review.nativeEstateSourceSha256, $Review.issuerModuleSha256, $Review.workerNodeSha256,
        $Review.workerEntrySha256, $Review.workerRunnerSha256, $Review.workerExitCorrelationSha256
    )
    foreach ($value in $requiredHashes) {
        if ($value -isnot [string] -or $value -cnotmatch '^[0-9a-f]{64}$') {
            throw 'STARFIELD2VR_RELEASE_HASH_UNQUALIFIED'
        }
    }
    if ($SourceHead -cnotmatch '^[0-9a-f]{40}$' -or
        $Trusted.Contract -cne 'stephanos.starfield2vr.attended-host.v1' -or
        $Manifest.schemaVersion -cne 'stephanos.starfield2vr.attended-release.v1' -or
        $Manifest.runnerContract -cne 'same-assembly+reviewed-js-v1' -or
        $Manifest.sourceHead -cne $SourceHead -or $Review.sourceHead -cne $SourceHead -or
        $Review.schemaVersion -cne 'stephanos.starfield2vr.independent-release-review.v1' -or
        $Review.verdict -cne 'INDEPENDENT_EXACT_RELEASE_APPROVED') {
        throw 'STARFIELD2VR_RELEASE_REVIEW_UNQUALIFIED'
    }
    if ($Measured.ManifestSha256 -cne $Trusted.ReleaseManifestSha256 -or
        $Measured.ReviewReceiptSha256 -cne $Trusted.ReleaseReviewReceiptSha256 -or
        $Manifest.reviewReceiptSha256 -cne $Measured.ReviewReceiptSha256 -or
        $Manifest.sourceDeltaSha256 -cne $Trusted.ReleaseSourceDeltaSha256 -or
        $Review.sourceDeltaSha256 -cne $Trusted.ReleaseSourceDeltaSha256 -or
        $Manifest.issuerSha256 -cne $Trusted.AttendedIssuerSha256 -or
        $Review.issuerSha256 -cne $Trusted.AttendedIssuerSha256 -or
        $Measured.AssemblySha256 -cne $Trusted.AssemblySha256) {
        throw 'STARFIELD2VR_RELEASE_PROTECTED_PIN_MISMATCH'
    }
    # Installed worker JS must also be the reviewed source, not a caller-selected replacement.
    if ($Measured.WorkerEntrySha256 -cne $Measured.WorkerEntrySourceSha256 -or
        $Measured.WorkerRunnerSha256 -cne $Measured.RunnerSha256 -or
        $Measured.WorkerExitCorrelationSha256 -cne $Measured.ExitCorrelationSourceSha256) {
        throw 'STARFIELD2VR_RELEASE_INSTALLED_WORKER_SOURCE_MISMATCH'
    }
    foreach ($name in @(
        'assemblySha256','runnerSha256','writerSha256','admissionSha256','attemptMarkerSha256',
        'nativeProcessSourceSha256','nativeEstateSourceSha256','issuerModuleSha256',
        'workerNodeSha256','workerEntrySha256','workerRunnerSha256','workerExitCorrelationSha256'
    )) {
        if ($Manifest.PSObject.Properties[$name].Value -cne $Measured.PSObject.Properties[$name].Value -or
            $Review.PSObject.Properties[$name].Value -cne $Measured.PSObject.Properties[$name].Value) {
            throw 'STARFIELD2VR_RELEASE_REVIEWED_COMPONENT_MISMATCH'
        }
    }
}

function Get-Starfield2VrRegularReleaseFile {
    param([string]$Path, [long]$MaxBytes, [switch]$Json)
    $file = Get-Item -LiteralPath $Path -Force -ErrorAction Stop
    if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'STARFIELD2VR_RELEASE_FILE_NOT_REGULAR'
    }
    $stream = [IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
    try {
        if ($stream.Length -lt 1 -or $stream.Length -gt $MaxBytes) {
            throw 'STARFIELD2VR_RELEASE_FILE_SIZE_UNQUALIFIED'
        }
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $digest = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','').ToLowerInvariant() }
        finally { $sha.Dispose() }
        if (-not $Json) { return $digest }
        $stream.Position = 0
        $reader = [IO.StreamReader]::new($stream, [Text.UTF8Encoding]::new($false,$true), $false, 1024, $true)
        try { $record = ($reader.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop) }
        catch { throw 'STARFIELD2VR_RELEASE_JSON_UNQUALIFIED' }
        finally { $reader.Dispose() }
        if ($record -isnot [pscustomobject] -or $record -is [array]) {
            throw 'STARFIELD2VR_RELEASE_JSON_UNQUALIFIED'
        }
        return [pscustomobject]@{ Sha256=$digest; Record=$record }
    } finally { $stream.Dispose() }
}

function Get-Starfield2VrTrustedReleaseRegistration {
    $baseKey = $null
    $hostKey = $null
    try {
        $baseKey = [Microsoft.Win32.RegistryKey]::OpenBaseKey(
            [Microsoft.Win32.RegistryHive]::LocalMachine,[Microsoft.Win32.RegistryView]::Registry64)
        $hostKey = $baseKey.OpenSubKey('SOFTWARE\Stephanos\Starfield2VrAttendedHost',$false)
        if (-not $hostKey) { throw 'STARFIELD2VR_RELEASE_PROTECTED_REGISTRATION_ABSENT' }
        $trustedSids = @('S-1-5-18','S-1-5-32-544')
        $sidType = [Security.Principal.SecurityIdentifier]
        $acl = $hostKey.GetAccessControl()
        $write = [Microsoft.Win32.RegistryRights]::SetValue -bor
            [Microsoft.Win32.RegistryRights]::CreateSubKey -bor
            [Microsoft.Win32.RegistryRights]::Delete -bor
            [Microsoft.Win32.RegistryRights]::ChangePermissions -bor
            [Microsoft.Win32.RegistryRights]::TakeOwnership
        if ($acl.GetOwner($sidType).Value -cnotin $trustedSids -or
            @($acl.GetAccessRules($true,$true,$sidType) | Where-Object {
                $_.AccessControlType -eq 'Allow' -and ($_.RegistryRights -band $write) -ne 0 -and
                $_.IdentityReference.Value -cnotin $trustedSids
            }).Count -ne 0) {
            throw 'STARFIELD2VR_RELEASE_PROTECTED_REGISTRATION_UNTRUSTED'
        }
        $issuer = $hostKey.GetValue('AttendedIssuerSpkiBase64')
        $issuerSha = $hostKey.GetValue('AttendedIssuerSha256')
        if ($issuer -isnot [string] -or $issuer.Length -ne 60 -or $issuerSha -isnot [string] -or
            $issuerSha -cnotmatch '^[a-f0-9]{64}$') {
            throw 'STARFIELD2VR_RELEASE_PROTECTED_ISSUER_UNQUALIFIED'
        }
        try { $issuerBytes = [Convert]::FromBase64String($issuer) }
        catch { throw 'STARFIELD2VR_RELEASE_PROTECTED_ISSUER_UNQUALIFIED' }
        if ($issuerBytes.Length -ne 44 -or [Convert]::ToBase64String($issuerBytes) -cne $issuer -or
            [BitConverter]::ToString($issuerBytes,0,12) -cne '30-2A-30-05-06-03-2B-65-70-03-21-00') {
            throw 'STARFIELD2VR_RELEASE_PROTECTED_ISSUER_UNQUALIFIED'
        }
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $computedIssuer = [BitConverter]::ToString($sha.ComputeHash($issuerBytes)).Replace('-','').ToLowerInvariant() }
        finally { $sha.Dispose() }
        if ($computedIssuer -cne $issuerSha) { throw 'STARFIELD2VR_RELEASE_PROTECTED_ISSUER_UNQUALIFIED' }
        return [pscustomobject]@{
            Contract=$hostKey.GetValue('Contract')
            AttendedIssuerSha256=$issuerSha
            AssemblySha256=$hostKey.GetValue('AssemblySha256')
            ReleaseManifestSha256=$hostKey.GetValue('ReleaseManifestSha256')
            ReleaseReviewReceiptSha256=$hostKey.GetValue('ReleaseReviewReceiptSha256')
            ReleaseSourceDeltaSha256=$hostKey.GetValue('ReleaseSourceDeltaSha256')
        }
    } finally {
        if ($hostKey) { $hostKey.Dispose() }
        if ($baseKey) { $baseKey.Dispose() }
    }
}

function Assert-Starfield2VrQualifiedShortcutRelease {
    param([string]$RepositoryRoot,[string]$SourceHead)
    $registration = Get-Starfield2VrTrustedReleaseRegistration
    $programFiles = [Environment]::GetFolderPath([Environment+SpecialFolder]::ProgramFiles)
    if ([string]::IsNullOrWhiteSpace($programFiles)) { throw 'STARFIELD2VR_RELEASE_PROGRAM_FILES_UNPROVEN' }
    $vendorRoot = Join-Path $programFiles 'Stephanos'
    $hostFolder = Join-Path $vendorRoot 'Starfield2VrAttendedHost'
    $workerFolder = Join-Path $hostFolder 'worker'
    foreach ($part in @($programFiles,$vendorRoot,$hostFolder,$workerFolder)) {
        $item = Get-Item -LiteralPath $part -Force -ErrorAction Stop
        if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'STARFIELD2VR_RELEASE_ROOT_UNPROVEN'
        }
    }
    $manifest = Get-Starfield2VrRegularReleaseFile (Join-Path $hostFolder 'release-manifest.json') 32768 -Json
    $review = Get-Starfield2VrRegularReleaseFile (Join-Path $hostFolder 'release-review-receipt.json') 32768 -Json
    $measured = [pscustomobject]@{
        ManifestSha256=$manifest.Sha256
        ReviewReceiptSha256=$review.Sha256
        AssemblySha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $hostFolder 'Stephanos.Starfield2VrAttendedHost.dll') 2097152)
        RunnerSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $RepositoryRoot 'scripts\windows\starfield2vr-attended-first-run.mjs') 1048576)
        WriterSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $RepositoryRoot 'scripts\starfield-vr-provider-slot.mjs') 1048576)
        AdmissionSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $RepositoryRoot 'scripts\windows\starfield2vr-attended-slot-admission.mjs') 1048576)
        AttemptMarkerSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $RepositoryRoot 'scripts\windows\starfield2vr-attended-attempt-marker.mjs') 1048576)
        NativeProcessSourceSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $RepositoryRoot 'scripts\windows\starfield2vr-attended-game-process.cs') 1048576)
        NativeEstateSourceSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $RepositoryRoot 'scripts\windows\starfield2vr-attended-provider-estate.cs') 1048576)
        IssuerModuleSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $RepositoryRoot 'scripts\windows\starfield2vr-attended-issuer.mjs') 1048576)
        WorkerNodeSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $workerFolder 'node.exe') 268435456)
        WorkerEntrySha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $workerFolder 'starfield2vr-attended-composition-worker.mjs') 1048576)
        WorkerRunnerSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $workerFolder 'starfield2vr-attended-first-run.mjs') 1048576)
        WorkerExitCorrelationSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $workerFolder 'starfield2vr-title-exit-correlation.mjs') 1048576)
        WorkerEntrySourceSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $RepositoryRoot 'scripts\windows\starfield2vr-attended-composition-worker.mjs') 1048576)
        ExitCorrelationSourceSha256=(Get-Starfield2VrRegularReleaseFile (Join-Path $RepositoryRoot 'scripts\windows\starfield2vr-title-exit-correlation.mjs') 1048576)
    }
    Assert-Starfield2VrAttendedReleaseBinding $manifest.Record $review.Record $registration $measured $SourceHead
    return $measured
}

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$launcherScript = Join-Path $repositoryRoot 'scripts\windows\launch-starfield-vr.ps1'
$splashLauncherScript = Join-Path $repositoryRoot 'scripts\windows\launch-starfield-vr-with-splash.ps1'
$workspaceRoot = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace'
if (-not $ProfilePath) {
    $ProfilePath = Join-Path $workspaceRoot 'vr\starfield-vr-launch-profile.json'
}

$powershellExecutable = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
foreach ($required in @($launcherScript, $splashLauncherScript, $powershellExecutable)) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) {
        throw "Required Starfield VR launcher component is missing: $required"
    }
}
if ($launcherScript.Contains('"') -or $splashLauncherScript.Contains('"') -or $ProfilePath.Contains('"')) {
    throw 'Launcher and profile paths must not contain quote characters.'
}

$sourceHead = ''
try { $sourceHead = (& git -C $repositoryRoot rev-parse HEAD 2>$null | Select-Object -First 1).Trim().ToLowerInvariant() } catch { $sourceHead = '' }
if ($sourceHead.Length -ne 40 -or $sourceHead -notmatch '^[a-f0-9]{40}') {
    throw 'Unable to prove the repository source head for Starfield VR shortcut installation.'
}
$shortcutSourcePaths = @(
    'scripts/windows/install-starfield-vr-desktop-shortcut.ps1',
    'scripts/windows/launch-starfield-vr-with-splash.ps1',
    'scripts/windows/launch-starfield-vr.ps1',
    'scripts/starfield-vr-provider-slot.mjs',
    'shared/agents/starfieldVrLaunchPolicy.mjs',
    'scripts/starfield-vr-updates.mjs',
    'shared/agents/starfieldVrUpdatesV1.mjs',
    'scripts/windows/starfield2vr-attended-first-run.mjs',
    'scripts/windows/starfield2vr-attended-attempt-marker.mjs',
    'scripts/windows/starfield2vr-title-exit-correlation.mjs',
    'scripts/windows/starfield2vr-title-exit-read.mjs',
    'scripts/windows/starfield2vr-title-observer-preflight.mjs',
    'scripts/windows/starfield2vr-title-observer.ps1',
    'scripts/windows/starfield2vr-title-process-exit-witness.cs',
    'scripts/windows/starfield2vr-title-screen-adapter.ps1',
    'shared/agents/vrTransportEvidenceV1.mjs',
    'shared/agents/starfield2VrTitleScreenAdmissionV1.mjs'
)
if ($EnableStarfield2VrAttendedFourthCard) {
    $shortcutSourcePaths += @(
        'scripts/windows/starfield2vr-attended-slot-admission.mjs',
        'scripts/windows/starfield2vr-attended-issuer.mjs',
        'scripts/windows/starfield2vr-attended-composition-worker.mjs',
        'scripts/windows/starfield2vr-attended-game-process.cs',
        'scripts/windows/starfield2vr-attended-provider-estate.cs'
    )
}
foreach ($sourcePath in $shortcutSourcePaths) {
    $treeEntry = (& git -C $repositoryRoot ls-tree $sourceHead -- $sourcePath 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $treeEntry -notmatch '^100(644|755) blob [a-f0-9]{40}\s') {
        throw "Starfield VR shortcut source is missing from the reviewed tree: $sourcePath"
    }
    $diskSource = Get-Item -LiteralPath (Join-Path $repositoryRoot $sourcePath) -ErrorAction Stop
    if ($diskSource.PSIsContainer -or ($diskSource.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Starfield VR shortcut source is not a regular file: $sourcePath"
    }
    $indexEntry = (& git -C $repositoryRoot ls-files -v -- $sourcePath 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $indexEntry -cnotmatch '^H ') {
        throw "Starfield VR shortcut source must not skip normal Git checks: $sourcePath"
    }
}
$dirtyShortcutSource = (& git -C $repositoryRoot status --porcelain --untracked-files=all -- $shortcutSourcePaths 2>$null | Out-String).Trim()
if ($LASTEXITCODE -ne 0) {
    throw 'Unable to verify Starfield VR shortcut source against the current repository head.'
}
if ($dirtyShortcutSource) {
    throw "Starfield VR shortcut installation blocked dirty reviewed source: $dirtyShortcutSource"
}
$splashLauncherSha256 = (Get-FileHash -LiteralPath $splashLauncherScript -Algorithm SHA256).Hash.ToLowerInvariant()

# Legacy installs keep the original arguments. Refuse a changed splash that
# has native-fourth wiring but no explicit activation switch.
$parseTokens = $null
$parseErrors = $null
$splashAst = [System.Management.Automation.Language.Parser]::ParseFile($splashLauncherScript,[ref]$parseTokens,[ref]$parseErrors)
if (@($parseErrors).Count -ne 0) { throw 'STARFIELD2VR_RELEASE_SPLASH_PARSE_UNPROVEN' }
$explicitFourthSwitch = $false
if ($splashAst.ParamBlock) {
    $explicitFourthSwitch = @($splashAst.ParamBlock.Parameters | Where-Object {
        $_.Name.VariablePath.UserPath -ceq 'EnableStarfield2VrAttendedFourthCard' -and
        $_.StaticType -eq [System.Management.Automation.SwitchParameter] -and
        $null -eq $_.DefaultValue
    }).Count -eq 1
}
$hasNativeFourth = @($splashAst.FindAll({
    param($node)
    $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
    $node.Name -ceq 'Resolve-Starfield2VrAttendedNativeHost'
},$true)).Count -gt 0
if (($hasNativeFourth -or $EnableStarfield2VrAttendedFourthCard) -and -not $explicitFourthSwitch) {
    throw 'STARFIELD2VR_RELEASE_SPLASH_SWITCH_CONTRACT_UNPROVEN'
}

$desktopPath = [Environment]::GetFolderPath([Environment+SpecialFolder]::Desktop)
if (-not $desktopPath) {
    throw 'Unable to resolve the current user Desktop folder.'
}
$shortcutPath = Join-Path $desktopPath 'Starfield VR.lnk'
$arguments = "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$splashLauncherScript`" -ProfilePath `"$ProfilePath`""
if ($EnableStarfield2VrAttendedFourthCard) {
    $arguments += ' -EnableStarfield2VrAttendedFourthCard'
}
$iconPath = $powershellExecutable

if (Test-Path -LiteralPath $ProfilePath -PathType Leaf) {
    try {
        $profile = Get-Content -LiteralPath $ProfilePath -Raw | ConvertFrom-Json
        $candidateIcon = [string]$profile.game.launchExecutablePath
        if ($candidateIcon -and (Test-Path -LiteralPath $candidateIcon -PathType Leaf)) {
            $iconPath = (Resolve-Path -LiteralPath $candidateIcon).Path
        }
    }
    catch {
        Write-Warning "Profile is not ready for icon selection yet: $($_.Exception.Message)"
    }
}

$proofRoot = Join-Path $workspaceRoot 'vr'
$proofPath = Join-Path $proofRoot 'starfield-vr-shortcut-install-current.json'
$proof = [ordered]@{
    schemaVersion = 'stephanos.starfield-vr-shortcut-install.v2'
    writtenAtUtc = (Get-Date).ToUniversalTime().ToString('o')
    goal = 1591
    workerGoal = 1595
    shortcutName = 'Starfield VR'
    shortcutPath = $shortcutPath
    targetPath = $powershellExecutable
    arguments = $arguments
    workingDirectory = $repositoryRoot
    splashLauncherScript = $splashLauncherScript
    splashLauncherSha256 = $splashLauncherSha256
    sourceHead = $sourceHead
    sourceClean = $true
    attendedFourthEnabled = $false
    attendedReleaseManifestSha256 = ''
    attendedIndependentReviewSha256 = ''
    sourcePaths = $shortcutSourcePaths
    launcherScript = $launcherScript
    profilePath = $ProfilePath
    iconPath = $iconPath
    created = $false
    finalVerdict = if ($WhatIfPreference) { 'STARFIELD_VR_SHORTCUT_PREVIEWED' } else { 'STARFIELD_VR_SHORTCUT_NOT_CHANGED' }
}
$proofJson = $proof | ConvertTo-Json -Depth 8
if ($PSCmdlet.ShouldProcess($shortcutPath, 'Create or update Starfield VR desktop shortcut')) {
    [IO.Directory]::CreateDirectory($proofRoot) | Out-Null
    $nonce = [guid]::NewGuid().ToString('N')
    $stagedLink = Join-Path $desktopPath ('.starfield-stage-' + $nonce + '.lnk')
    $backupLink = Join-Path $desktopPath ('.starfield-backup-' + $nonce + '.lnk')
    $tempProof = Join-Path $proofRoot ('.starfield-shortcut-' + $nonce + '.tmp')
    $lockPath = Join-Path $proofRoot '.starfield-shortcut-install.lock'
    $guard = $null
    $replaced = $false
    $committed = $false
    $hadLink = $false
    $priorHash = ''
    try {
        $guard = [IO.File]::Open($lockPath, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
        if ($EnableStarfield2VrAttendedFourthCard) {
            $release = Assert-Starfield2VrQualifiedShortcutRelease $repositoryRoot $sourceHead
            $proof.attendedFourthEnabled = $true
            $proof.attendedReleaseManifestSha256 = $release.ManifestSha256
            $proof.attendedIndependentReviewSha256 = $release.ReviewReceiptSha256
        }
        $currentLink = Get-Item -LiteralPath $shortcutPath -Force -ErrorAction SilentlyContinue
        if ($null -ne $currentLink) {
            if ($currentLink.PSIsContainer -or ($currentLink.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                throw 'The current Starfield shortcut is not a regular file.'
            }
            $hadLink = $true
            $priorHash = (Get-FileHash -LiteralPath $shortcutPath -Algorithm SHA256).Hash
        }
        $shell = New-Object -ComObject WScript.Shell
        $shortcut = $shell.CreateShortcut($stagedLink)
        $shortcut.TargetPath = $powershellExecutable
        $shortcut.Arguments = $arguments
        $shortcut.WorkingDirectory = $repositoryRoot
        $shortcut.Description = 'Open four Starfield VR routes and compatible update controls for Quest 3 Meta Air Link.'
        $shortcut.IconLocation = "$iconPath,0"
        $shortcut.Save()
        $candidateHash = (Get-FileHash -LiteralPath $stagedLink -Algorithm SHA256).Hash

        # Prepare the proof before touching the live link, but publish only after direct readback.
        $proof.created = $true
        $proof.finalVerdict = 'STARFIELD_VR_SHORTCUT_INSTALLED'
        $proofJson = $proof | ConvertTo-Json -Depth 8
        [IO.File]::WriteAllText($tempProof, $proofJson, [Text.UTF8Encoding]::new($false))
        if ($EnableStarfield2VrAttendedFourthCard) {
            $atReplacement = Assert-Starfield2VrQualifiedShortcutRelease $repositoryRoot $sourceHead
            if ($atReplacement.ManifestSha256 -cne $release.ManifestSha256 -or
                $atReplacement.ReviewReceiptSha256 -cne $release.ReviewReceiptSha256) {
                throw 'STARFIELD2VR_RELEASE_CHANGED_BEFORE_SHORTCUT_REPLACEMENT'
            }
        }
        if ($hadLink) {
            if ((Get-FileHash -LiteralPath $shortcutPath -Algorithm SHA256).Hash -ne $priorHash) {
                throw 'The current Starfield shortcut changed before replacement.'
            }
            [IO.File]::Replace($stagedLink, $shortcutPath, $backupLink)
        } else {
            [IO.File]::Move($stagedLink, $shortcutPath)
        }
        $replaced = $true
        if ($hadLink -and (Get-FileHash -LiteralPath $backupLink -Algorithm SHA256).Hash -ne $priorHash) {
            throw 'The previous shortcut bytes no longer match; the backup is retained.'
        }
        if ((Get-FileHash -LiteralPath $shortcutPath -Algorithm SHA256).Hash -ne $candidateHash) {
            throw 'The installed shortcut bytes do not match the staged link.'
        }
        $readbackShell = New-Object -ComObject WScript.Shell
        $readback = $readbackShell.CreateShortcut($shortcutPath)
        if (-not [string]::Equals([string]$readback.TargetPath, $powershellExecutable, [StringComparison]::OrdinalIgnoreCase) -or
            -not [string]::Equals([string]$readback.Arguments, $arguments, [StringComparison]::Ordinal) -or
            -not [string]::Equals([string]$readback.WorkingDirectory, $repositoryRoot, [StringComparison]::OrdinalIgnoreCase)) {
            throw 'The saved Starfield VR shortcut does not match its expected target, arguments and working directory.'
        }
        if ($EnableStarfield2VrAttendedFourthCard) {
            $atCommit = Assert-Starfield2VrQualifiedShortcutRelease $repositoryRoot $sourceHead
            if ($atCommit.ManifestSha256 -cne $release.ManifestSha256 -or
                $atCommit.ReviewReceiptSha256 -cne $release.ReviewReceiptSha256) {
                throw 'STARFIELD2VR_RELEASE_CHANGED_BEFORE_INSTALL_PROOF'
            }
        }
        if ([IO.File]::Exists($proofPath)) {
            [IO.File]::Replace($tempProof, $proofPath, [NullString]::Value)
        } else {
            [IO.File]::Move($tempProof, $proofPath)
        }
        $committed = $true
    } catch {
        $originalError = $_
        if ($replaced -and -not $committed) {
            try {
                $current = Get-Item -LiteralPath $shortcutPath -Force
                if ($current.PSIsContainer -or ($current.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
                    (Get-FileHash -LiteralPath $shortcutPath -Algorithm SHA256).Hash -ne $candidateHash) {
                    throw 'The shortcut changed after installation; refusing to overwrite it during rollback.'
                }
                if ($hadLink) {
                    if ((Get-FileHash -LiteralPath $backupLink -Algorithm SHA256).Hash -ne $priorHash) {
                        throw 'The previous shortcut backup does not match its verified preimage.'
                    }
                    [IO.File]::Replace($backupLink, $shortcutPath, [NullString]::Value)
                    if ((Get-FileHash -LiteralPath $shortcutPath -Algorithm SHA256).Hash -ne $priorHash) {
                        throw 'The restored shortcut could not be verified.'
                    }
                } else {
                    [IO.File]::Delete($shortcutPath)
                    if (Test-Path -LiteralPath $shortcutPath) { throw 'The new shortcut could not be removed.' }
                }
            } catch {
                throw ("STARFIELD_SHORTCUT_ROLLBACK_UNVERIFIED: " + $_.Exception.Message + " Original error: " + $originalError.Exception.Message)
            }
        }
        throw $originalError
    } finally {
        $cleanup = @($tempProof, $stagedLink)
        if ($committed) { $cleanup += $backupLink }
        foreach ($file in $cleanup) {
            try { [IO.File]::Delete($file) } catch { Write-Warning ('Could not remove staged Starfield installer file: ' + $_.Exception.Message) }
        }
        if ($null -ne $guard) { $guard.Dispose() }
    }
}
$proofJson
