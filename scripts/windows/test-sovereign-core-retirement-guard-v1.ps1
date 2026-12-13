# Source-only normal-token proof. No production image is executed or installed.
param([Parameter(Mandatory=$true)][string]$FixtureNodePath)
$ErrorActionPreference='Stop'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
try{if(([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'CORE_RETIREMENT_FIXTURE_NORMAL_TOKEN_REQUIRED'}}finally{$identity.Dispose()}
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$scratch=Join-Path ([IO.Path]::GetTempPath()) ('stph-core-retirement-proof-'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($scratch)
$framework='C:\Windows\Microsoft.NET\Framework64\v4.0.30319'
$units=@('SovereignOwnerObservationNativeV1.cs','SovereignOwnerObservationIdentityV1.cs','SovereignOwnerObservationPipeV1.cs','StephanosCoreLockRecoveryV1.cs','SovereignCoreLockRetirementGuardV1.cs','SovereignCoreRetirementProtectedContextV1.cs')|ForEach-Object{Join-Path $PSScriptRoot $_}
$fixtureSource=Join-Path $PSScriptRoot 'fixtures\SovereignCoreRetirementGuardFixturesV1.cs'
$cpp=Join-Path $PSScriptRoot 'SovereignCoreLockRetirementBootstrapV1.cpp'
$sourcePaths=@($units)+@($fixtureSource,$cpp,(Join-Path $PSScriptRoot 'SovereignOwnerObservationNativeSupportV1.h'),$PSCommandPath,(Join-Path $PSScriptRoot 'sovereign-source-fixture-toolchain-v1.ps1'))
$before=@{};foreach($path in $sourcePaths){$before[$path]=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()}
# Reuse the exact already-owned atomic compiler/child Job transaction. This
# normal test process owns SELF; each compiler/fixture and all descendants join
# its private inner Job atomically before any child instruction executes.
$ownedSource=Join-Path $PSScriptRoot 'build-sovereign-owner-observer-native-v1.ps1'
$ownedBytes=[IO.File]::ReadAllBytes($ownedSource)
if($ownedBytes.Length-lt 1024-or$ownedBytes.Length-gt 131072){throw 'CORE_RETIREMENT_OWNED_PRIMITIVE_SOURCE_BOUND'}
$ownedSha=[Security.Cryptography.SHA256]::Create()
try{$ownedDigest=([BitConverter]::ToString($ownedSha.ComputeHash($ownedBytes))).Replace('-','').ToLowerInvariant()}finally{$ownedSha.Dispose()}
if($ownedDigest-cne '6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da'){throw 'CORE_RETIREMENT_OWNED_PRIMITIVE_SOURCE_CHANGED'}
$owned=[Text.UTF8Encoding]::new($false,$true).GetString($ownedBytes).Replace([string][char]13,'')
$begin=$owned.IndexOf('function Quote-Argument([string]$argument){',[StringComparison]::Ordinal)
$end=$owned.IndexOf('$script:OwnerObserverCompilerCustodyUnresolvedV1=$false',$begin,[StringComparison]::Ordinal)
if($begin-lt 0-or$end-le$begin){throw 'CORE_RETIREMENT_OWNED_PRIMITIVE_BOUNDARY_UNPROVEN'}
. ([ScriptBlock]::Create($owned.Substring($begin,$end-$begin)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false
$sourcePaths+=@($ownedSource);$before[$ownedSource]='6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da'
$script:CoreRetirementProofPinsV1=[Collections.Generic.List[IDisposable]]::new()
$script:CoreRetirementProofPinHashesV1=[ordered]@{}
function Pin-CoreRetirementProofInputV1([string]$Path,[string]$ExpectedDigest){
  Pin-BuildAncestors $Path
  $raw=$jobApi::CreateFileW($Path,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
  $safe=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true)
  $script:CoreRetirementProofPinsV1.Add($safe)
  $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
  try{
    if($safe.IsInvalid-or-not$jobApi::GetFileInformationByHandle($raw,$info)-or
      ([Runtime.InteropServices.Marshal]::ReadInt32($info,0)-band 0x410)-ne 0-or
      [Runtime.InteropServices.Marshal]::ReadInt32($info,32)-ne 0-or
      [Runtime.InteropServices.Marshal]::ReadInt32($info,40)-lt 1){throw ('CORE_RETIREMENT_PROOF_INPUT_OBJECT_UNPROVEN:'+ [IO.Path]::GetFileName($Path))}
  }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
  $stream=[IO.FileStream]::new($safe,[IO.FileAccess]::Read);$script:CoreRetirementProofPinsV1.Add($stream)
  $sha=[Security.Cryptography.SHA256]::Create()
  try{$digest=([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
  $stream.Position=0
  if($ExpectedDigest-and$digest-cne$ExpectedDigest){throw 'CORE_RETIREMENT_PROOF_CAPTURE_PATH_MISMATCH'}
  $script:CoreRetirementProofPinHashesV1[$Path]=$digest
}
# Pin all explicit source/fixture/primitive/runner bytes and the fixed tools and
# managed references before any compiler. Real directory pins exclude namespace
# replacement; leaf read handles share no write/delete access through final Job
# accounting and process exit. This is source proof, not compiler qualification.
foreach($path in $sourcePaths){Pin-CoreRetirementProofInputV1 $path $before[$path]}
. (Join-Path $PSScriptRoot 'sovereign-source-fixture-toolchain-v1.ps1')
$fixtureTools=Get-SovereignSourceFixtureToolchainV1 -FixtureNodeImage $FixtureNodePath
$toolset=$fixtureTools.toolset;$sdk=$fixtureTools.sdkRoot;$sdkVersion=$fixtureTools.sdkVersion
foreach($path in @((Join-Path $framework 'csc.exe'),$fixtureTools.compilerPath,$fixtureTools.nodeImage)){Pin-CoreRetirementProofInputV1 $path ''}
foreach($name in @('mscorlib.dll','System.dll','System.Core.dll','System.Web.Extensions.dll')){Pin-CoreRetirementProofInputV1 (Join-Path $framework $name) ''}
$script:CoreRetirementOwnedResultsV1=[Collections.Generic.List[object]]::new()
function Invoke-OwnedCompile([string]$File,[string[]]$Arguments){
  $compiler=$File;$arguments=$Arguments;$output=$scratch;$sdkBin=Join-Path $sdk ('bin\'+$sdkVersion+'\x64')
  $result=Invoke-OwnerCompilerInJobV1
  if($result.ExitCode-ne 0-or -not$result.DescendantsExited){throw ('CORE_RETIREMENT_OWNED_PROOF_FAILED:'+$result.StandardOutput+$result.StandardError)}
  Assert-BuildDescendantsExited
  $script:CoreRetirementOwnedResultsV1.Add([ordered]@{image=$File;imageSha256=(Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant();terminal=$true;descendantsExited=$true})
  return $result
}
$common=@('/nologo','/noconfig','/nostdlib+','/platform:x64','/target:winexe','/optimize+','/warnaserror+')
$canonicalFixture=[IO.File]::ReadAllText($fixtureSource)
$nodeLiteral='C:\Program Files\nodejs\node.exe'
if(($canonicalFixture.Split(@($nodeLiteral),[StringSplitOptions]::None)).Count-ne2){throw 'CORE_FIXTURE_NODE_PROJECTION_COUNT'}
$projectedFixture=$canonicalFixture.Replace($nodeLiteral,$fixtureTools.nodeImage)
if($projectedFixture.Replace($fixtureTools.nodeImage,$nodeLiteral)-cne$canonicalFixture){throw 'CORE_FIXTURE_NODE_PROJECTION_NOT_REVERSIBLE'}
$fixtureSource=Join-Path $scratch 'TEST_ONLY-SovereignCoreRetirementGuardFixturesV1.cs'
[IO.File]::WriteAllText($fixtureSource,$projectedFixture,[Text.UTF8Encoding]::new($false))
Pin-CoreRetirementProofInputV1 $fixtureSource ''
$projectionSha=[Security.Cryptography.SHA256]::Create()
try{$fixtureProjection=[ordered]@{testOnly=$true;qualification='UNQUALIFIED';projectionApplied=($canonicalFixture-cne$projectedFixture);substitutionCount=1;canonicalSha256=([BitConverter]::ToString($projectionSha.ComputeHash([Text.Encoding]::UTF8.GetBytes($canonicalFixture)))).Replace('-','').ToLowerInvariant();projectedSha256=([BitConverter]::ToString($projectionSha.ComputeHash([Text.Encoding]::UTF8.GetBytes($projectedFixture)))).Replace('-','').ToLowerInvariant()}}finally{$projectionSha.Dispose()}
foreach($name in @('mscorlib.dll','System.dll','System.Core.dll','System.Web.Extensions.dll')){$common+='/reference:'+(Join-Path $framework $name)}
$production=Join-Path $scratch 'core-retirement-UNQUALIFIED-compile-only.exe'
$null=Invoke-OwnedCompile (Join-Path $framework 'csc.exe') ($common+@('/main:Stephanos.Sovereign.CoreRetirement.SovereignCoreLockRetirementGuardEntryV1',('/out:'+$production))+$units)
Pin-CoreRetirementProofInputV1 $production ''
$fixture=Join-Path $scratch 'core-retirement-harmless-fixtures.exe'
$null=Invoke-OwnedCompile (Join-Path $framework 'csc.exe') ($common+@('/define:CORE_RETIREMENT_FIXTURE_V1','/main:Stephanos.Sovereign.CoreRetirement.SovereignCoreRetirementGuardFixturesV1',('/out:'+$fixture))+$units+@($fixtureSource))
Pin-CoreRetirementProofInputV1 $fixture ''
$native=Join-Path $scratch 'core-retirement-native-UNQUALIFIED-never-run.exe'
$config=Join-Path $scratch 'SovereignCoreRetirementConfigV1.h';$package=Join-Path $scratch 'SovereignCoreRetirementPackageV1.h'
$configText=@'
// UNQUALIFIED compile-only fixture; this package is never run or installed.
#pragma once
#include <cstddef>
namespace SovereignCoreRetirementPackageV1 {
const wchar_t SourceHead[]=L"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",SourceTree[]=L"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",OperatorSid[]=L"S-1-5-21-1-2-3-1000",PackageNonce[]=L"cccccccccccccccccccccccccccccccc";
const wchar_t SourceRoot[]=L"C:\\UNQUALIFIED",BootstrapPath[]=L"C:\\UNQUALIFIED\\never.exe",ProtectedRoot[]=L"C:\\UNQUALIFIED\\never";
const wchar_t OwnerDirectory[]=L"",OwnerDirectoryDev[]=L"",OwnerDirectoryIno[]=L"";
const char GuardSha256[]="0000000000000000000000000000000000000000000000000000000000000000",ManifestSha256[]="0000000000000000000000000000000000000000000000000000000000000000";
}
'@
$packageText=@'
// UNQUALIFIED compile-only fixture; invalid image data deliberately retained.
#pragma once
#include "SovereignCoreRetirementConfigV1.h"
namespace SovereignCoreRetirementPackageV1 {
const unsigned char GuardImage[]={0};const size_t GuardImageSize=sizeof(GuardImage);
struct SourceMemberV1 {const wchar_t* Path;const char* GitBlobSha;const char* MaterializedSha256;};
const SourceMemberV1 SourceMembers[]={{L"scripts/UNQUALIFIED","0000000000000000000000000000000000000000","0000000000000000000000000000000000000000000000000000000000000000"}};
const size_t SourceMemberCount=sizeof(SourceMembers)/sizeof(SourceMembers[0]);
}
'@
[IO.File]::WriteAllText($config,$configText,[Text.UTF8Encoding]::new($false));[IO.File]::WriteAllText($package,$packageText,[Text.UTF8Encoding]::new($false));Pin-CoreRetirementProofInputV1 $config '';Pin-CoreRetirementProofInputV1 $package ''
$args=@('/nologo','/std:c++17','/EHsc','/MT','/W4','/WX','/O2','/DUNICODE','/D_UNICODE','/D_WIN32_WINNT=0x0A00',('/I'+(Join-Path $toolset 'include')))
foreach($path in @('ucrt','shared','um')){$args+='/I'+(Join-Path $sdk ('Include\'+$sdkVersion+'\'+$path))}
$args+=@(('/FI'+$package),$cpp,('/Fo'+(Join-Path $scratch 'core-retirement-bootstrap.obj')),('/Fe'+$native),'/link','/DEPENDENTLOADFLAG:0x800','/DYNAMICBASE','/HIGHENTROPYVA','/NXCOMPAT','/SUBSYSTEM:WINDOWS','/ENTRY:wmainCRTStartup','/MANIFEST:EMBED',"/MANIFESTUAC:level='requireAdministrator' uiAccess='false'",('/LIBPATH:'+(Join-Path $toolset 'lib\x64')),('/LIBPATH:'+(Join-Path $sdk ('Lib\'+$sdkVersion+'\um\x64'))),('/LIBPATH:'+(Join-Path $sdk ('Lib\'+$sdkVersion+'\ucrt\x64'))),'kernel32.lib','advapi32.lib','bcrypt.lib','ole32.lib','oleaut32.lib','taskschd.lib','uuid.lib')
$null=Invoke-OwnedCompile (Join-Path $toolset 'bin\Hostx64\x64\cl.exe') $args
Pin-CoreRetirementProofInputV1 $native ''
$result=Invoke-OwnedCompile $fixture @()
[IO.File]::WriteAllText((Join-Path $scratch 'native-fixtures.stdout.log'),$result.StandardOutput,[Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText((Join-Path $scratch 'native-fixtures.stderr.log'),$result.StandardError,[Text.UTF8Encoding]::new($false))
[Console]::Write($result.StandardOutput)
foreach($path in $sourcePaths){if((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()-cne $before[$path]){throw 'CORE_RETIREMENT_PROOF_SOURCE_CHANGED'}}
foreach($path in @($production,$native,$fixture)){$bytes=[IO.File]::ReadAllBytes($path);$pe=[BitConverter]::ToUInt32($bytes,0x3c);if([BitConverter]::ToUInt16($bytes,$pe+4)-ne 0x8664 -or [BitConverter]::ToUInt16($bytes,$pe+92)-ne 2){throw 'CORE_RETIREMENT_X64_GUI_IMAGE_UNPROVEN'}}
Assert-SovereignSourceFixtureToolchainStableV1
$receipt=[ordered]@{schemaVersion='stephanos.core-retirement-source-proof.v1';productionCompilePassed=$true;nativeBootstrapCompilePassed=$true;fixtureExecuted=$true;ownedAtomicJobPrimitiveReused=$true;compilerAndFixtureDescendantsExited=$true;ownedProcesses=$script:CoreRetirementOwnedResultsV1;sourceBeforeAfterStable=$true;explicitSourcesAndOutputsReadPinned=$true;pinnedInputs=$script:CoreRetirementProofPinHashesV1;sources=$before;toolchain=$fixtureTools;fixtureProjection=$fixtureProjection;productionImageExecuted=$false;nativeBootstrapExecuted=$false;productionIncidentIngress='UNPROVEN';specialistQualified=$false;installed=$false;lockAccessedOutsideFixtures=$false;runtimeQualificationGranted=$false;directory=$scratch}
[IO.File]::WriteAllText((Join-Path $scratch 'receipt.json'),($receipt|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
[Console]::WriteLine('CORE_RETIREMENT_SOURCE_PROOF_PASS;productionCompile=true;nativeBootstrapCompile=true;productionImagesExecuted=false;installed=false;runtimeQualified=false;receipt='+(Join-Path $scratch 'receipt.json'))
