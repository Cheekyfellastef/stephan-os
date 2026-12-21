# Inert WinPS 5.1 migration/activation fixture. Only a new TEMP root is used.
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$root=Join-Path $env:TEMP ('dot-vrpkg-test-'+[guid]::NewGuid().ToString('N').Substring(0,10))
$root=[IO.Path]::GetFullPath($root)
$deploy=Join-Path $root 'vr\telemetry\openxr-layer'
$install=Join-Path $PSScriptRoot 'install-vr-openxr-telemetry-layer.ps1'
$session=Join-Path $PSScriptRoot 'new-vr-telemetry-session.ps1'
$manifestSource=(Resolve-Path (Join-Path $PSScriptRoot '..\..\src\vr\Stephanos.OpenXrTelemetryLayer\layer.json')).Path
. (Join-Path $PSScriptRoot 'vr-openxr-telemetry-package.ps1')
$active=Join-Path $deploy 'install-current.json'
$prior=Join-Path $deploy 'install-previous.json'
$utf8=[Text.UTF8Encoding]::new($false)
function Sha([string]$file){(Get-FileHash -LiteralPath $file).Hash.ToLowerInvariant()}
function Json([string]$path,$obj) {[IO.File]::WriteAllText($path,($obj|ConvertTo-Json -Depth 8),$utf8)}
function Assert([bool]$ok,[string]$name){if(!$ok){throw "FAIL: $name"};"PASS $name"}
function WinPs([string]$Script,[string[]]$Argv,[string]$ExpectedFailure=''){
    $ErrorActionPreference='Continue'
    $text=(& powershell.exe -NoProfile -NonInteractive -File $Script @Argv 2>&1|Out-String)
    $exit=$LASTEXITCODE
    $ErrorActionPreference='Stop'
    if($ExpectedFailure){if(!$exit -or !$text.Contains($ExpectedFailure)){throw "Expected ${ExpectedFailure}. Got code=$exit $text"}}
    elseif($exit){throw "Unexpected WinPS code=$exit $text"}
}
function Ready([string]$id,[string]$reject=''){
    WinPs $session @('-WorkspaceRoot',$root,'-GameId','fixture','-Provider','fixture','-LaunchSessionId',$id,'-TargetExecutable','INERT.exe') $reject
}
function Bytes([string]$base,[string]$marker,[bool]$Legacy=$false){
    foreach($sub in @('bin','layer')){New-Item -ItemType Directory -Path (Join-Path $base $sub) -Force|Out-Null}
    $dll=Join-Path $base 'bin\stephanos-openxr-telemetry-layer.dll'
    $manifest=Join-Path $base 'layer\stephanos-openxr-telemetry-layer.json'
    [IO.File]::WriteAllText($dll,"INERT TEST DATA: $marker",$utf8)
    if($Legacy){Copy-Item -LiteralPath $manifestSource -Destination $manifest}else{Write-VrObserverStagedManifest $manifestSource $manifest}
    @{dll=$dll;manifest=$manifest;sha=(Sha $dll)}
}
$legacy=Bytes $deploy 'old' $true
$old=@{schemaVersion='stephanos.vr-openxr-telemetry-layer-install.v1';finalVerdict='VR_OPENXR_TELEMETRY_LAYER_INSTALLED';
 modifiesFrameData=$false;launchesGame=$false;manifestPath=$legacy.manifest;layerDirectory=(Split-Path $legacy.manifest -Parent);dllPath=$legacy.dll;dllSha256=$legacy.sha}
Json $active $old
$oldHash=Sha $active
$oldFileHash=Sha $legacy.dll
$originalManifest=[IO.File]::ReadAllBytes($legacy.manifest)
Ready legacy
Assert $true ('exact legacy proof still accepted: checkout manifest '+(Sha $manifestSource))
$m=Get-Content -LiteralPath $legacy.manifest -Raw | ConvertFrom-Json
$m.api_layer.library_path='..\bin\another.dll'
Copy-Item -LiteralPath $legacy.dll -Destination (Join-Path (Split-Path $legacy.dll) 'another.dll')
Json $legacy.manifest $m
Ready legacy-wrong-manifest 'manifest is not the exact reviewed manifest'
Assert $true 'manifest redirect refused even when redirected DLL bytes are identical'
[IO.File]::WriteAllBytes($legacy.manifest,$originalManifest)
$old.dllPath=Join-Path (Split-Path $legacy.dll) 'another.dll'
Json $active $old
Ready legacy-wrong-target 'proof paths do not match its fixed layout'
Assert $true 'legacy proof cannot choose a sibling DLL'
$old.dllPath=$legacy.dll
Json $active $old
Assert ((Sha $active) -ceq $oldHash) 'original legacy fixture pointer restored'
$pre=Bytes (Join-Path $deploy 'sets\fixture-pending') 'new'
$set=Join-Path $deploy ('sets\'+$pre.sha)
[IO.Directory]::Move((Join-Path $deploy 'sets\fixture-pending'),$set)
$dll=Join-Path $set 'bin\stephanos-openxr-telemetry-layer.dll'
$manifest=Join-Path $set 'layer\stephanos-openxr-telemetry-layer.json'
$proof=Join-Path $set 'candidate.json'
$new=@{schemaVersion='stephanos.vr-openxr-telemetry-layer-install.v2';finalVerdict='VR_OPENXR_TELEMETRY_LAYER_STAGED';
 modifiesFrameData=$false;launchesGame=$false;manifestPath=$manifest;layerDirectory=(Split-Path $manifest -Parent);dllPath=$dll;dllSha256=$pre.sha;setId=$pre.sha;manifestSha256=(Sha $manifest)}
Json $proof $new
$candidateHash=Sha $proof
Assert ((Sha $manifest) -ceq $script:VrObserverManifestSha) 'clean checkout stages the exact same reviewed CRLF manifest'
$manifestBytes=[IO.File]::ReadAllBytes($manifest)
[IO.File]::WriteAllText($manifest,($utf8.GetString($manifestBytes)-replace "\r\n","`n"),$utf8)
try {
    $null=Read-VrObserverPackage $deploy $proof $true
    throw 'unexpected LF staged acceptance'
} catch {
    if (-not $_.Exception.Message.Contains('manifest is not the exact reviewed manifest')) {throw}
} finally { [IO.File]::WriteAllBytes($manifest,$manifestBytes) }
Assert $true 'LF bytes are not admitted for a new staged versioned set'
$foreignManifest=Join-Path $root 'foreign-reviewed-shape.json'
[IO.File]::WriteAllText($foreignManifest,($utf8.GetString($manifestBytes)+' '),$utf8)
$neverStaged=Join-Path $root 'foreign-must-not-stage.json'
try {
    Write-VrObserverStagedManifest $foreignManifest $neverStaged
    throw 'unexpected altered source manifest acceptance'
} catch {
    if (-not $_.Exception.Message.Contains('not the exact reviewed source')) {throw}
}
Assert (-not (Test-Path -LiteralPath $neverStaged)) 'arbitrary same-shape manifest is refused before staging'
$activation=@('-WorkspaceRoot',$root,'-ActivatePreparedSet',$pre.sha,'-ExpectedCandidateProofSha256',$candidateHash,
 '-ExpectedActiveDllSha256',$legacy.sha,'-ExpectedActiveProofSha256',$oldHash)
$oldBytes=[IO.File]::ReadAllBytes($active)
[IO.File]::AppendAllText($active," ",$utf8)
WinPs $install $activation 'active bytes changed'
[IO.File]::WriteAllBytes($active,$oldBytes)
$proofBytes=[IO.File]::ReadAllBytes($proof)
[IO.File]::AppendAllText($proof," ",$utf8)
WinPs $install $activation 'candidate proof differs'
[IO.File]::WriteAllBytes($proof,$proofBytes)
$dllBytes=[IO.File]::ReadAllBytes($dll)
[IO.File]::WriteAllText($dll,'mixed or changed fixture bytes',$utf8)
WinPs $install $activation 'layer hash no longer matches'
[IO.File]::WriteAllBytes($dll,$dllBytes)
Assert ((Sha $active) -ceq $oldHash) 'stale expected packet, modified candidate and mixed bytes do not switch active'
WinPs $install ($activation+@('-WhatIf'))
Assert ((Sha $active) -ceq $oldHash) 'WhatIf changes no active selection'
WinPs $install $activation
$liveNew=Sha $active
Ready after-activation
Assert (((Sha $prior) -ceq $oldHash) -and ((Sha $legacy.dll) -ceq $oldFileHash) -and ((Sha $proof) -ceq $candidateHash)) 'atomic activation preserves exact prior and prepared bytes'
[IO.File]::WriteAllText($dll,'after activation drift',$utf8)
Ready active-drift 'layer hash no longer matches'
Assert $true 'changed selected bytes refuse readiness'
$rollback=@('-WorkspaceRoot',$root,'-Rollback','-ExpectedActiveDllSha256',$pre.sha,'-ExpectedActiveProofSha256',$liveNew,
  '-ExpectedRollbackDllSha256',$legacy.sha,'-ExpectedRollbackProofSha256',$oldHash)
$back=[IO.File]::ReadAllBytes($prior)
[IO.File]::AppendAllText($prior," ",$utf8)
WinPs $install $rollback 'differs from the accepted previous release'
[IO.File]::WriteAllBytes($prior,$back)
WinPs $install $rollback
Ready after-rollback
Assert (((Sha $active) -ceq $oldHash) -and ((Sha $legacy.dll) -ceq $oldFileHash) -and ((Sha $prior) -ceq $liveNew)) 'atomic rollback abandons a damaged active set and restores the old exact pointer and bytes'

# A coordinated separate Windows process tries to write and replace both
# payload files after the selector's verified read handles have been opened.
. (Join-Path $PSScriptRoot 'vr-openxr-telemetry-package.ps1')
$pinReady=Join-Path $deploy 'pins-fixture-ready'
$startWriter=Join-Path $deploy 'pins-fixture-writer.ps1'
$pinResult=Join-Path $deploy 'pins-fixture-result.json'
@'
param([string]$M,[string]$D,[string]$Ready,[string]$Result)
$deadline=[DateTime]::UtcNow.AddSeconds(8)
while(-not(Test-Path -LiteralPath $Ready)){
    if ([DateTime]::UtcNow -gt $deadline) {exit 2}
    Start-Sleep -Milliseconds 25
}
$wins=@{}
foreach($file in @($M,$D)){
    try { $w=[IO.File]::Open($file,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::ReadWrite); $w.Dispose(); $wins[$file]=$true }
    catch [IO.IOException] {$wins[$file]=$false}
}
try { [IO.File]::Move($D,$D+'.wouldreplace'); [IO.File]::Move($D+'.wouldreplace',$D); $wins['replace']=$true }
catch [IO.IOException] {$wins['replace']=$false}
$parent=[IO.Path]::GetDirectoryName($M)
try { [IO.Directory]::Move($parent,$parent+'.wouldreplace'); [IO.Directory]::Move($parent+'.wouldreplace',$parent); $wins['manifest-parent-replace']=$true }
catch [IO.IOException] {$wins['manifest-parent-replace']=$false}
[IO.File]::WriteAllText($Result,($wins|ConvertTo-Json -Compress))
'@ | Set-Content -LiteralPath $startWriter
$writerInfo=[Diagnostics.ProcessStartInfo]::new("$PSHOME\powershell.exe")
$writerInfo.UseShellExecute=$false
$writerInfo.CreateNoWindow=$true
$writerInfo.Arguments='-NoProfile -NonInteractive -File "{0}" "{1}" "{2}" "{3}" "{4}"' -f $startWriter,$legacy.manifest,$legacy.dll,$pinReady,$pinResult
$writer=[Diagnostics.Process]::Start($writerInfo)
$lease=$null
try{
    $lease=Read-VrObserverPackage $deploy $active $false $false $true
    [IO.File]::WriteAllText($pinReady,'exact payload lease held')
    if (-not $writer.WaitForExit(10000) -or $writer.ExitCode -ne 0){throw 'Coordinated competing writer did not finish.'}
    $result=Get-Content -LiteralPath $pinResult -Raw|ConvertFrom-Json
    Assert (@($result.PSObject.Properties|Where-Object Value -eq $true).Count -eq 0) 'second process cannot write or replace leased manifest/DLL or rename manifest parent after check'
    Assert (((Sha $legacy.manifest) -ceq (Sha $manifestSource)) -and ((Sha $legacy.dll) -ceq $oldFileHash)) 'retained lease preserves bytes during competing writer'
} finally {
    try {if($lease){Close-VrObserverLayerPins $lease.Pins}} finally {$writer.Dispose()}
}
foreach($file in @($legacy.manifest,$legacy.dll)){
    $probe=[IO.File]::Open($file,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::ReadWrite)
    $probe.Dispose()
}
Assert $true 'selector-payload validation handles release after use'

$observed=Read-VrObserverProofSnapshot $active $oldHash
Assert ($observed.Sha256 -ceq $oldHash -and $observed.Proof.dllSha256 -ceq $legacy.sha) 'expected digest and parsed fields are returned by one proof snapshot'
$altered=Join-Path $deploy 'inert-altered-metadata.json'
$metadata=$observed.Proof
$metadata | Add-Member -NotePropertyName fixtureProvenance -NotePropertyValue 'different exact selector metadata'
Json $altered $metadata
$unreviewed=Read-VrObserverPackage $deploy $altered $false $false $false '' $true
Assert ($unreviewed.Proof.dllSha256 -ceq $legacy.sha -and $unreviewed.Sha256 -cne $oldHash) 'inert altered metadata still binds same DLL but has different selector bytes'
try { $null=Read-VrObserverPackage $deploy $altered $false $false $false $oldHash $true; throw 'unexpected same-DLL proof admission' }
catch {if(-not $_.Exception.Message.Contains('snapshot differs from the expected exact bytes')) {throw}}
Assert $true 'same-DLL altered metadata cannot satisfy exact selector or rollback readback'
foreach($json in @('{"proof":1,"proof":2}','{"nested":{"Build":1,"build":2}}','{"x":1} {"second":2}')){
 $path=Join-Path $deploy ('inert-proof-shape-'+[guid]::NewGuid().ToString('N').Substring(0,8)+'.json')
 [IO.File]::WriteAllText($path,$json,$utf8)
 $denied=$false
 try {$null=Read-VrObserverProofSnapshot $path (Sha $path)} catch {$denied=$true}
 Assert $denied 'exact hash does not admit an ambiguous or malformed JSON proof'
}
