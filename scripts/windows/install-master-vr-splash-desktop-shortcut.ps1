# Installs exactly one new user-level Master VR shortcut; never modifies a daughter or a game.
[CmdletBinding(SupportsShouldProcess=$true)]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$desktop=[Environment]::GetFolderPath([Environment+SpecialFolder]::Desktop)
if(-not $desktop){throw 'User desktop unavailable.'}
$entry=Join-Path $PSScriptRoot 'launch-master-vr-splash.ps1'
$exe=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$shortcut=Join-Path $desktop 'Master VR Splash.lnk'
$sourcePaths=@('scripts/windows/launch-master-vr-splash.ps1','scripts/windows/install-master-vr-splash-desktop-shortcut.ps1','apps/vr-research-lab/master-vr-splash/native-entry-plan.mjs','apps/vr-research-lab/master-vr-splash/observe-windows.ps1','apps/vr-research-lab/master-vr-splash/model.mjs','apps/vr-research-lab/master-vr-splash/registry.mjs')
foreach($p in $sourcePaths){if(-not(Test-Path -LiteralPath (Join-Path $root $p) -PathType Leaf)){throw 'Master VR source dependency missing.'}}
if(-not(Test-Path -LiteralPath $exe -PathType Leaf) -or -not(Test-Path -LiteralPath 'C:\Program Files\nodejs\node.exe' -PathType Leaf)){throw 'Required native launcher component missing.'}
if($entry.Contains('"')){throw 'Invalid launcher path.'}
$head=(& git --no-optional-locks -C $root rev-parse HEAD | Select-Object -First 1)
if($LASTEXITCODE -ne 0 -or $head -notmatch '^[a-f0-9]{40}$'){throw 'Cannot prove source head.'}
$dirty=(& git --no-optional-locks -C $root status --porcelain --untracked-files=all -- $sourcePaths | Out-String).Trim()
if($LASTEXITCODE -ne 0 -or $dirty){throw 'Master VR source is dirty or untracked.'}
$argsValue='-NoProfile -NonInteractive -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$entry+'"'
$shell=New-Object -ComObject WScript.Shell
try{
    if(Test-Path -LiteralPath $shortcut -PathType Leaf){
        $existing=$shell.CreateShortcut($shortcut)
        try{if($existing.TargetPath -ine $exe -or $existing.Arguments -cne $argsValue -or $existing.WorkingDirectory -ine $root){throw 'Master shortcut name is already owned by a different entry; preserve it.'}}
        finally{[void][Runtime.InteropServices.Marshal]::ReleaseComObject($existing)}
    }elseif($PSCmdlet.ShouldProcess($shortcut,'Create Master VR Splash shortcut')){
        $link=$shell.CreateShortcut($shortcut)
        try{$link.TargetPath=$exe;$link.Arguments=$argsValue;$link.WorkingDirectory=$root;$link.Description='Stephanos Master VR Splash - select dedicated game daughters';$link.Save()}
        finally{[void][Runtime.InteropServices.Marshal]::ReleaseComObject($link)}
    }
    $verified=$false
    if(Test-Path -LiteralPath $shortcut -PathType Leaf){
        $readback=$shell.CreateShortcut($shortcut)
        try{$verified=($readback.TargetPath -ieq $exe -and $readback.Arguments -ceq $argsValue -and $readback.WorkingDirectory -ieq $root)}
        finally{[void][Runtime.InteropServices.Marshal]::ReleaseComObject($readback)}
    }
    [ordered]@{schemaVersion='stephanos.master-vr-shortcut-install.v1';sourceHead=$head;launcherSha256=(Get-FileHash -LiteralPath $entry -Algorithm SHA256).Hash.ToLowerInvariant();shortcutCreatedOrExistingVerified=$verified;whatIf=[bool]$WhatIfPreference;daughterShortcutsMutated=$false;gamesLaunched=$false}|ConvertTo-Json -Compress
}finally{[void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell)}
