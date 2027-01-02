[CmdletBinding()]
param([switch]$Render)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$paths=@((Join-Path $root 'scripts\windows\launch-master-vr-splash.ps1'),(Join-Path $root 'scripts\windows\install-master-vr-splash-desktop-shortcut.ps1'),(Join-Path $PSScriptRoot 'observe-windows.ps1'),$PSCommandPath)
foreach($p in $paths){
    $tokens=$null;$errors=$null
    [void][Management.Automation.Language.Parser]::ParseFile($p,[ref]$tokens,[ref]$errors)
    if($errors.Count -ne 0){throw ('Native source parse failed: '+$p+' '+($errors|Out-String))}
}
if($Render){
    $json=& (Join-Path $root 'scripts\windows\launch-master-vr-splash.ps1') -ProofOnly | Out-String
    $proof=$json|ConvertFrom-Json
    if($proof.masterRendered -ne $true -or $proof.masterCardCount -ne 2 -or $proof.rdr2DaughterRendered -ne $true -or $proof.rdr2StartControlPresent -ne $true -or $proof.gamesLaunched -ne $false -or $proof.nativeStarfieldSplashOpened -ne $false){throw 'Master/Daughter render proof rejected.'}
    $proof|ConvertTo-Json -Compress
}else{[ordered]@{sourceParsePassed=$true;rendered=$false;gamesLaunched=$false}|ConvertTo-Json -Compress}
