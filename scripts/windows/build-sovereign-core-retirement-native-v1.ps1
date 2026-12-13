# Normal-token source preparation only. Never executes either production image.
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][ValidateSet('Guard','Bootstrap')][string]$Target,
  [Parameter(Mandatory=$true)][string]$GeneratedHeaderDirectory,
  [Parameter(Mandatory=$true)][string]$OutputDirectory
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
try{
  if($identity.ImpersonationLevel-ne[Security.Principal.TokenImpersonationLevel]::None-or
    ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){
    throw 'CORE_RETIREMENT_BUILD_LIMITED_OPERATOR_REQUIRED'
  }
}finally{$identity.Dispose()}
$headers=[IO.Path]::GetFullPath($GeneratedHeaderDirectory);$output=[IO.Path]::GetFullPath($OutputDirectory)
if(-not[IO.Directory]::Exists($headers)-or-not[IO.Directory]::Exists($output)){throw 'CORE_RETIREMENT_BUILD_DIRECTORIES_REQUIRED'}
$ownedSource=Join-Path $PSScriptRoot 'build-sovereign-owner-observer-native-v1.ps1'
$ownedBytes=[IO.File]::ReadAllBytes($ownedSource)
if($ownedBytes.Length-lt1024-or$ownedBytes.Length-gt131072){throw 'CORE_RETIREMENT_BUILD_PRIMITIVE_BOUND'}
$sha=[Security.Cryptography.SHA256]::Create()
try{$ownedDigest=([BitConverter]::ToString($sha.ComputeHash($ownedBytes))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
if($ownedDigest-cne'6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da'){throw 'CORE_RETIREMENT_BUILD_PRIMITIVE_CHANGED'}
$owned=[Text.UTF8Encoding]::new($false,$true).GetString($ownedBytes).Replace([string][char]13,'')
$begin=$owned.IndexOf('function Quote-Argument([string]$argument){',[StringComparison]::Ordinal)
$end=$owned.IndexOf('$script:OwnerObserverCompilerCustodyUnresolvedV1=$false',$begin,[StringComparison]::Ordinal)
$policy=$owned.IndexOf('function script:Assert-SovereignOwnerObservationAclV1 {',[StringComparison]::Ordinal)
$policyEnd=$owned.IndexOf('function Numeric-Directories(',$policy,[StringComparison]::Ordinal)
if($begin-lt0-or$end-le$begin-or$policy-lt$end-or$policyEnd-le$policy){throw 'CORE_RETIREMENT_BUILD_PRIMITIVE_SHAPE'}
# Evaluate only the same captured, authenticated bytes. The existing SELF and
# atomic inner Job retain every compiler/inspector descendant until terminal.
. ([scriptblock]::Create($owned.Substring($begin,$end-$begin)))
. ([scriptblock]::Create($owned.Substring($policy,$policyEnd-$policy)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false
$pins=[Collections.Generic.List[IDisposable]]::new();$before=[ordered]@{}
function Pin-CoreBuildInputV1([string]$Path,[bool]$SingleLink=$true){
  Pin-BuildAncestors $Path
  $raw=$jobApi::CreateFileW($Path,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
  $safe=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$pins.Add($safe)
  $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
  try{
    if($safe.IsInvalid-or-not$jobApi::GetFileInformationByHandle($raw,$info)-or
      ([Runtime.InteropServices.Marshal]::ReadInt32($info,0)-band0x410)-ne0-or
      [Runtime.InteropServices.Marshal]::ReadInt32($info,32)-ne0-or
      [Runtime.InteropServices.Marshal]::ReadInt32($info,40)-lt1-or
      ($SingleLink-and[Runtime.InteropServices.Marshal]::ReadInt32($info,40)-ne1)){
      throw ('CORE_RETIREMENT_BUILD_INPUT_OBJECT_UNPROVEN:'+ [IO.Path]::GetFileName($Path))
    }
  }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
  $stream=[IO.FileStream]::new($safe,[IO.FileAccess]::Read);$pins.Add($stream)
  $hash=[Security.Cryptography.SHA256]::Create()
  try{$digest=([BitConverter]::ToString($hash.ComputeHash($stream))).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose()}
  $stream.Position=0;return $digest
}
$framework='C:\Windows\Microsoft.NET\Framework64\v4.0.30319'
$toolset='C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207'
$sdk='C:\Program Files (x86)\Windows Kits\10';$sdkVersion='10.0.26100.0'
$compiler=Join-Path $toolset 'bin\Hostx64\x64\cl.exe'
$linker=Join-Path $toolset 'bin\Hostx64\x64\link.exe';$dumpbin=Join-Path $toolset 'bin\Hostx64\x64\dumpbin.exe'
$sdkBin=Join-Path $sdk ('bin\'+$sdkVersion+'\x64')
$tools=@($linker,$dumpbin,(Join-Path $sdkBin 'rc.exe'),(Join-Path $sdkBin 'mt.exe'))
$manifest=Join-Path $headers 'Stephanos.CoreRetirement.ManifestV1'
$config=Join-Path $headers 'SovereignCoreRetirementConfigV1.h';$package=Join-Path $headers 'SovereignCoreRetirementPackageV1.h'
$references=@();$nativeInputs=@()
if($Target-eq'Guard'){
  $compiler=Join-Path $framework 'csc.exe'
  $sources=@('SovereignOwnerObservationNativeV1.cs','SovereignOwnerObservationIdentityV1.cs','SovereignOwnerObservationPipeV1.cs',
    'StephanosCoreLockRecoveryV1.cs','SovereignCoreLockRetirementGuardV1.cs','SovereignCoreRetirementProtectedContextV1.cs'|ForEach-Object{Join-Path $PSScriptRoot $_})
  $references=@('mscorlib.dll','System.dll','System.Core.dll','System.Web.Extensions.dll'|ForEach-Object{Join-Path $framework $_})
  $stem='core-retirement-guard'
}else{
  $source=Join-Path $PSScriptRoot 'SovereignCoreLockRetirementBootstrapV1.cpp'
  $sources=@($source,(Join-Path $PSScriptRoot 'SovereignOwnerObservationNativeSupportV1.h'),$config,$package)
  $stem='core-retirement-bootstrap'
  $nativeInputs=@((Join-Path $toolset 'include\vcruntime.h'),(Join-Path $sdk ('Include\'+$sdkVersion+'\um\Windows.h')),
    (Join-Path $sdk ('Include\'+$sdkVersion+'\shared\winerror.h')),(Join-Path $sdk ('Include\'+$sdkVersion+'\ucrt\stdlib.h')),
    (Join-Path $sdk ('Lib\'+$sdkVersion+'\ucrt\x64\libucrt.lib')))
  foreach($library in @('libcmt.lib','libcpmt.lib','libvcruntime.lib','oldnames.lib')){$nativeInputs+=Join-Path $toolset ('lib\x64\'+$library)}
  foreach($library in @('kernel32.lib','advapi32.lib','bcrypt.lib','ole32.lib','oleaut32.lib','taskschd.lib','uuid.lib')){
    $nativeInputs+=Join-Path $sdk ('Lib\'+$sdkVersion+'\um\x64\'+$library)
  }
}
$tools=@($compiler)+$tools
$sources+=@($manifest,$ownedSource,$PSCommandPath)
$binary=Join-Path $output ($stem+'.exe');$object=Join-Path $output ($stem+'.obj')
if([IO.File]::Exists($binary)-or[IO.File]::Exists($object)){throw 'CORE_RETIREMENT_BUILD_OUTPUT_COLLISION'}
try{
  Pin-BuildAncestors $binary
  foreach($file in $sources){
    if(-not[IO.File]::Exists($file)){throw 'CORE_RETIREMENT_BUILD_INPUT_MISSING'}
    $before[$file]=Pin-CoreBuildInputV1 $file
  }
  foreach($file in $tools+$references+$nativeInputs){
    if(-not[IO.File]::Exists($file)){throw 'CORE_RETIREMENT_BUILD_INPUT_MISSING'}
    # Trusted Windows/tool objects may legitimately have WinSxS hardlinks.
    # Their pinned object remains immutable through every link; the complete
    # trusted ACL and executable signature checks below remain mandatory.
    $before[$file]=Pin-CoreBuildInputV1 $file $false
  }
  if($before[$ownedSource]-cne$ownedDigest){throw 'CORE_RETIREMENT_BUILD_PRIMITIVE_PATH_CHANGED'}
  foreach($file in $tools+$references+$nativeInputs){Assert-InstalledToolPath $file}
  foreach($file in $tools+$references){Assert-MicrosoftSignature $file}
  if($Target-eq'Guard'){
    $arguments=@('/nologo','/noconfig','/nostdlib+','/platform:x64','/target:winexe','/optimize+','/warnaserror+',
      '/main:Stephanos.Sovereign.CoreRetirement.SovereignCoreLockRetirementGuardEntryV1',('/out:'+$binary),
      ('/resource:'+$manifest+',Stephanos.CoreRetirement.ManifestV1'))
    foreach($reference in $references){$arguments+='/reference:'+$reference}
    $arguments+=@($sources|Where-Object{$_-like'*.cs'})
  }else{
    $arguments=@('/nologo','/std:c++17','/EHsc','/MT','/W4','/WX','/O2','/DUNICODE','/D_UNICODE','/D_WIN32_WINNT=0x0A00',
      ('/I'+(Join-Path $toolset 'include')))
    foreach($include in @('ucrt','shared','um')){$arguments+='/I'+(Join-Path $sdk ('Include\'+$sdkVersion+'\'+$include))}
    # Only one exact pinned package is forced; its quoted config sibling is
    # pinned too. Generated directories never become generic include roots.
    $arguments+='/FI'+$package
    $arguments+=@($source,('/Fo'+$object),('/Fe'+$binary),'/link','/DEPENDENTLOADFLAG:0x800',
      '/DYNAMICBASE','/HIGHENTROPYVA','/NXCOMPAT','/SUBSYSTEM:WINDOWS','/ENTRY:wmainCRTStartup','/MANIFEST:EMBED',
      "/MANIFESTUAC:level='requireAdministrator' uiAccess='false'",('/LIBPATH:'+(Join-Path $toolset 'lib\x64')),
      ('/LIBPATH:'+(Join-Path $sdk ('Lib\'+$sdkVersion+'\um\x64'))),('/LIBPATH:'+(Join-Path $sdk ('Lib\'+$sdkVersion+'\ucrt\x64'))),
      'kernel32.lib','advapi32.lib','bcrypt.lib','ole32.lib','oleaut32.lib','taskschd.lib','uuid.lib')
  }
  $result=Invoke-OwnerCompilerInJobV1
  if($result.ExitCode-ne0){throw ('CORE_RETIREMENT_BUILD_FAILED:'+ $result.StandardOutput+' '+$result.StandardError)}
  Assert-BuildDescendantsExited
  $imageDigest=Pin-CoreBuildInputV1 $binary
  $image=[IO.File]::ReadAllBytes($binary)
  if($image.Length-lt512-or$image.Length-gt16777216-or[BitConverter]::ToUInt16($image,0)-ne0x5a4d){throw 'CORE_RETIREMENT_BUILD_PE_UNPROVEN'}
  $pe=[BitConverter]::ToUInt32($image,0x3c)
  if($pe-lt64-or$pe-gt($image.Length-264)-or[BitConverter]::ToUInt32($image,$pe)-ne0x4550-or
    [BitConverter]::ToUInt16($image,$pe+4)-ne0x8664-or[BitConverter]::ToUInt16($image,$pe+20)-lt240-or
    [BitConverter]::ToUInt16($image,$pe+24)-ne0x20b-or[BitConverter]::ToUInt16($image,$pe+92)-ne2-or
    [BitConverter]::ToUInt32($image,$pe+132)-lt15){throw 'CORE_RETIREMENT_BUILD_GUI_X64_REQUIRED'}
  $managed=[BitConverter]::ToUInt32($image,$pe+248)-ne0
  if($managed-ne($Target-eq'Guard')){throw 'CORE_RETIREMENT_BUILD_IMAGE_ROLE_UNPROVEN'}
  if($Target-eq'Bootstrap'){
    $load=Invoke-OwnerPeInspectionInJobV1 -Inspection loadconfig
    if($load-notmatch'(?im)^\s*0?800\s+Dependent Load Flag[s]?\s*$'){throw 'CORE_RETIREMENT_BUILD_PREENTRY_DLL_POLICY_UNPROVEN'}
    $imports=Invoke-OwnerPeInspectionInJobV1 -Inspection imports
    if($imports-match'(?i)mscoree\.dll|vcruntime[0-9_a-z]*\.dll|msvcp[0-9_a-z]*\.dll|ucrtbase\.dll'){throw 'CORE_RETIREMENT_BUILD_STATIC_RUNTIME_UNPROVEN'}
  }
  foreach($file in $before.Keys){if((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()-cne$before[$file]){throw 'CORE_RETIREMENT_BUILD_INPUT_CHANGED'}}
  Assert-BuildDescendantsExited
  [ordered]@{schemaVersion='stephanos.core-retirement-native-build.v1';target=$Target;imagePath=$binary;sha256=$imageDigest;
    compilerPath=$compiler;compilerSha256=$before[$compiler];sourceBeforeAfterStable=$true;compilerDescendantsExited=$true;
    windowsGuiSubsystem=$true;x64Image=$true;managedEntry=$managed;preEntrySystem32Imports=($Target-eq'Bootstrap');
    staticRuntime=($Target-eq'Bootstrap');productionImageExecuted=$false;installed=$false;operatorApproved=$false;
    lockAccessed=$false;lockRetired=$false;runtimeQualificationGranted=$false}|ConvertTo-Json -Compress
}finally{
  if($script:OwnerObserverCompilerCustodyUnresolvedV1){$script:CoreRetirementBuildUnreleasedPinsV1=$pins}
  else{for($index=$pins.Count-1;$index-ge0;$index--){$pins[$index].Dispose()}}
}
