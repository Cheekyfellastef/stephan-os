# Read-only local observation. No shortcut Save(), game launch, Governor action or file write.
[CmdletBinding()]
param([string]$RepositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path)
$ErrorActionPreference = 'Stop'
$workspace = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\vr'
$desktop = [Environment]::GetFolderPath([Environment+SpecialFolder]::Desktop)
$shell = New-Object -ComObject WScript.Shell
Add-Type -AssemblyName System.Drawing
function Read-BoundedJson([string]$path) {
    try { if ((Test-Path -LiteralPath $path -PathType Leaf) -and (Get-Item -LiteralPath $path).Length -le 65536) {
        return Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
    } } catch {}
    return $null
}
function Read-OriginalIcon([string]$path, [string]$expectedName) {
    if (-not $path -or [IO.Path]::GetFileName($path) -ine $expectedName -or -not (Test-Path -LiteralPath $path -PathType Leaf)) { return $null }
    try {
        $icon = [Drawing.Icon]::ExtractAssociatedIcon($path)
        if (-not $icon) {return $null}
        try { $bmp = $icon.ToBitmap(); $stream = New-Object IO.MemoryStream
            try { $bmp.Save($stream,[Drawing.Imaging.ImageFormat]::Png); return [Convert]::ToBase64String($stream.ToArray()) }
            finally { $bmp.Dispose(); $stream.Dispose() }
        } finally { $icon.Dispose() }
    } catch { return $null }
}
function Get-Entry([string]$name) {
    $p = Join-Path $desktop $name
    $o = [ordered]@{ shortcutPresent = $false; shortcut = $null; targetPresent = $false; targetSha256 = $null; missing = @(); iconPngBase64 = $null }
    if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { return $o }
    $o.shortcutPresent = $true
    try {
        $l = $shell.CreateShortcut($p) # Existing link only; no Save.
        $o.shortcut = [ordered]@{path=$p;target=[string]$l.TargetPath;arguments=[string]$l.Arguments;workingDirectory=[string]$l.WorkingDirectory}
        $o.targetPresent = [bool]($l.TargetPath -and (Test-Path -LiteralPath $l.TargetPath -PathType Leaf))
        if (-not $o.targetPresent) { $o.missing += 'Shortcut target' }
    } catch { $o.missing += 'Readable shortcut metadata' }
    return $o
}
$star = Get-Entry 'Starfield VR.lnk'
$receipt = Read-BoundedJson (Join-Path $workspace 'starfield-vr-shortcut-install-current.json')
$star.installReceipt = $receipt
$star.sourceMatchesReceipt = $false
$profile = if ($receipt -and $receipt.profilePath) { [string]$receipt.profilePath } else { Join-Path $workspace 'starfield-vr-launch-profile.json' }
# This reader is limited to the existing VR workspace, even for a corrupted receipt.
$profileRecord = $null
try {
    $fullProfile = [IO.Path]::GetFullPath($profile)
    $fullWorkspace = [IO.Path]::GetFullPath($workspace).TrimEnd('\') + '\'
    if ($fullProfile.StartsWith($fullWorkspace,[StringComparison]::OrdinalIgnoreCase) -and [IO.Path]::GetExtension($fullProfile) -ieq '.json') {
        $profileRecord = Read-BoundedJson $fullProfile
    }
} catch {}
if ($profileRecord) { $star.iconPngBase64 = Read-OriginalIcon $profileRecord.game.launchExecutablePath 'Starfield.exe' }
$paths = @('scripts/windows/install-starfield-vr-desktop-shortcut.ps1','scripts/windows/launch-starfield-vr-with-splash.ps1','scripts/windows/launch-starfield-vr.ps1','scripts/starfield-vr-provider-slot.mjs','shared/agents/starfieldVrLaunchPolicy.mjs','scripts/starfield-vr-updates.mjs','shared/agents/starfieldVrUpdatesV1.mjs')
# The installer receipt separately binds the existing seven paths; never
# expand that equality to silently redefine the receipt's source contract.
$executionDependencies = @('scripts/windows/run-starfield-aer-stabilizer-observe.ps1','scripts/windows/run-vr-resource-governor.ps1','scripts/starfield-vr-launch-decision.mjs')
foreach ($p in ($paths + $executionDependencies)) {
    if (-not (Test-Path -LiteralPath (Join-Path $RepositoryRoot $p) -PathType Leaf)) { $star.missing += $p }
}
if (-not (Test-Path -LiteralPath 'C:\Program Files\nodejs\node.exe' -PathType Leaf)) { $star.missing += 'Node runtime expected by native splash' }
if (-not $profileRecord) { $star.missing += 'Readable launch profile' }
if ($receipt -and $star.shortcut -and $star.missing.Count -eq 0) {
    try {
        # Capture the complete single-line result without early pipeline termination.
        $headLines = @(& git --no-optional-locks -C $RepositoryRoot rev-parse HEAD 2>$null)
        $headExit = $LASTEXITCODE
        if ($headExit -ne 0 -or $headLines.Count -ne 1) { throw 'Unknown source identity.' }
        $head = ([string]$headLines[0]).Trim()
        if ($head -cnotmatch '^[a-f0-9]{40}$' -or [string]$receipt.sourceHead -cnotmatch '^[a-f0-9]{40}$') { throw 'Unknown source identity.' }
        # The existing receipt does not bind all executable daughter dependencies.
        # Require a receipt for this exact head until its full closure is pinned.
        if ([string]$receipt.sourceHead -cne $head) { throw 'Older Starfield launcher receipt requires refresh.' }
        # Status does not prove that an omitted executable is tracked, and
        # skip-worktree/assume-unchanged can suppress its dirt reporting.
        $tracked = @(& git --no-optional-locks -C $RepositoryRoot ls-files -v -- $executionDependencies 2>$null)
        if ($LASTEXITCODE -ne 0) { throw 'Executable dependency tracking is unproven.' }
        foreach ($dependency in $executionDependencies) {
            if (@($tracked | Where-Object { $_ -ceq ('H ' + $dependency) }).Count -ne 1) { throw 'Executable dependency tracking is unproven.' }
        }
        $checkPaths = $paths + $executionDependencies
        $dirty = (& git --no-optional-locks -C $RepositoryRoot status --porcelain --untracked-files=no -- $checkPaths 2>$null | Out-String).Trim()
        $gitOk = $LASTEXITCODE -eq 0
        $wrapper = Join-Path $RepositoryRoot 'scripts\windows\launch-starfield-vr-with-splash.ps1'
        $expectedTarget = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
        $hash = (Get-FileHash -LiteralPath $wrapper -Algorithm SHA256).Hash
        $star.sourceMatchesReceipt = [bool]($gitOk -and -not $dirty -and $hash -eq $receipt.splashLauncherSha256 -and
            ($paths -join '|') -ceq ($receipt.sourcePaths -join '|') -and $receipt.targetPath -ieq $expectedTarget -and
            $receipt.splashLauncherScript -ieq $wrapper -and $receipt.launcherScript -ieq (Join-Path $RepositoryRoot 'scripts\windows\launch-starfield-vr.ps1') -and $receipt.workingDirectory -ieq $RepositoryRoot)
    } catch {}
}
$rdr = Get-Entry 'RDR2 VR - Hands Free.lnk'
if ($rdr.targetPresent) { try { $rdr.targetSha256 = (Get-FileHash -LiteralPath $rdr.shortcut.target -Algorithm SHA256).Hash.ToLowerInvariant() } catch {} }
# Prefer actual game executable from the installed Steam application registry; never use the helper's icon.
foreach($key in @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Steam App 1174180','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Steam App 1174180')) {
    try {
        $install = (Get-ItemProperty -LiteralPath $key).InstallLocation
        if ($install) { $rdr.iconPngBase64 = Read-OriginalIcon (Join-Path $install 'RDR2.exe') 'RDR2.exe' }
        if ($rdr.iconPngBase64) { break }
    } catch {}
}
if (-not (Test-Path -LiteralPath (Join-Path $RepositoryRoot 'scripts\windows\run-vr-resource-governor.ps1') -PathType Leaf)) { $rdr.missing += 'Existing Gaming Governor source' }
# Project only advisory fields from existing Governor receipt, never request a new action or infer admission.
$g = Read-BoundedJson (Join-Path $workspace 'vr-resource-governor-current.json')
$governor = if ($g) { [ordered]@{schemaVersion=$g.schemaVersion;governorVersion=$g.governorVersion;phase=$g.phase;active=$g.active;updatedAtUtc=$g.updatedAtUtc} } else {$null}
[ordered]@{schemaVersion='stephanos.master-vr-local-observation.v1'; observedAtUtc=[DateTime]::UtcNow.ToString('o'); games=[ordered]@{starfield=$star;rdr2=$rdr};governor=$governor} | ConvertTo-Json -Depth 12 -Compress
