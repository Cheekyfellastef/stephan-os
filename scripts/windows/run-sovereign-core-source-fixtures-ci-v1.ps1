# TEST ONLY: one fixed source-proof recipe, never installation or runtime admission.
param()
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if($args.Count-ne 0){throw 'CORE_SOURCE_CI_ZERO_ARGUMENTS_REQUIRED'}
if([IntPtr]::Size -ne 8){throw 'CORE_SOURCE_CI_X64_REQUIRED'}
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$scratch=Join-Path ([IO.Path]::GetTempPath()) ('stph-core-source-ci-'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($scratch)
$pins=[Collections.Generic.List[IDisposable]]::new()
$directoryPins=[Collections.Generic.List[IntPtr]]::new()
$pinnedDirectories=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
# Literal read-pin bootstrap. It has no compiler, process, token or mutation API.
function New-CoreSourceCiPinApiV1 {
 $name=[Reflection.AssemblyName]::new('Stephanos.CoreSourceCiPinsV1')
 $assembly=[AppDomain]::CurrentDomain.DefineDynamicAssembly($name,[Reflection.Emit.AssemblyBuilderAccess]::Run)
 $builder=$assembly.DefineDynamicModule('Native').DefineType('Stephanos.CoreSourceCiPinsV1',[Reflection.TypeAttributes]'Public,Abstract,Sealed')
 foreach($row in @(
  @('CreateFileW',[IntPtr],[type[]]@([string],[uint32],[uint32],[IntPtr],[uint32],[uint32],[IntPtr])),
  @('GetFileInformationByHandle',[bool],[type[]]@([IntPtr],[IntPtr]))
 )){
  $method=$builder.DefinePInvokeMethod($row[0],'kernel32.dll',[Reflection.MethodAttributes]'Public,Static,PinvokeImpl',[Reflection.CallingConventions]::Standard,$row[1],$row[2],[Runtime.InteropServices.CallingConvention]::Winapi,[Runtime.InteropServices.CharSet]::Unicode)
  $method.SetImplementationFlags($method.GetMethodImplementationFlags()-bor [Reflection.MethodImplAttributes]::PreserveSig)
 }
 return $builder.CreateType()
}
$pinApi=New-CoreSourceCiPinApiV1
function Pin-CoreSourceCiParentsV1([string]$file){
 $parents=[Collections.Generic.Stack[string]]::new()
 for($path=[IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($file));$path;$path=[IO.Path]::GetDirectoryName($path)){$parents.Push($path)}
 while($parents.Count){
  $path=$parents.Pop();if(-not $pinnedDirectories.Add($path)){continue}
  $raw=$pinApi::CreateFileW($path,2147483648,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
  $pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$pins.Add($pin)
  $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
  try{if($pin.IsInvalid -or -not $pinApi::GetFileInformationByHandle($raw,$info) -or ([Runtime.InteropServices.Marshal]::ReadInt32($info,0)-band 0x410)-ne 0x10){throw 'CORE_SOURCE_CI_ANCESTOR_PIN'}}finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
 }
}
function Pin-CoreSourceCiFileV1([string]$file,[string]$expected=''){
 Pin-CoreSourceCiParentsV1 $file
 $raw=$pinApi::CreateFileW($file,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
 $pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$pins.Add($pin)
 $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
 try{if($pin.IsInvalid -or -not $pinApi::GetFileInformationByHandle($raw,$info) -or ([Runtime.InteropServices.Marshal]::ReadInt32($info,0)-band 0x410)-ne 0 -or [Runtime.InteropServices.Marshal]::ReadInt32($info,32)-ne 0 -or [Runtime.InteropServices.Marshal]::ReadInt32($info,40)-lt 1){throw 'CORE_SOURCE_CI_FILE_PIN'}}finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
 $stream=[IO.FileStream]::new($pin,[IO.FileAccess]::Read);$pins.Add($stream)
 if($stream.Length-lt 1-or$stream.Length-gt 134217728){throw 'CORE_SOURCE_CI_FILE_BOUND'}
 $sha=[Security.Cryptography.SHA256]::Create()
 try{$digest=([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
 $stream.Position=0
 if($expected-and$digest-cne$expected){throw 'CORE_SOURCE_CI_CAPTURE_MISMATCH'}
 return [pscustomobject]@{Stream=$stream;Sha256=$digest;Path=$file}
}
function Read-CoreSourceCiCapturedBytesV1($capture,[int]$maximum){
 if($capture.Stream.Length-gt$maximum){throw 'CORE_SOURCE_CI_CAPTURE_BOUND'}
 $bytes=New-Object byte[] ([int]$capture.Stream.Length);$capture.Stream.Position=0
 $offset=0;while($offset-lt$bytes.Length){$count=$capture.Stream.Read($bytes,$offset,$bytes.Length-$offset);if($count-le 0){throw 'CORE_SOURCE_CI_CAPTURE_READ'};$offset+=$count}
 $capture.Stream.Position=0
 return ,$bytes
}
function Assert-CoreSourceCiSignatureV1([string]$file,[string]$organization){
 $signature=Get-AuthenticodeSignature -LiteralPath $file
 if($signature.Status-ne[Management.Automation.SignatureStatus]::Valid-or$null-eq$signature.SignerCertificate-or$signature.SignerCertificate.Subject-notmatch $organization){throw 'CORE_SOURCE_CI_TOOL_SIGNATURE'}
}
$primitive=Pin-CoreSourceCiFileV1 (Join-Path $PSScriptRoot 'build-sovereign-owner-observer-native-v1.ps1') '6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da'
$primitiveBytes=Read-CoreSourceCiCapturedBytesV1 $primitive 131072
$primitiveText=[Text.UTF8Encoding]::new($false,$true).GetString($primitiveBytes).Replace([string][char]13,'')
$first=$primitiveText.IndexOf('function Quote-Argument([string]$argument){',[StringComparison]::Ordinal)
$last=$primitiveText.IndexOf('$script:OwnerObserverCompilerCustodyUnresolvedV1=$false',$first,[StringComparison]::Ordinal)
if($first-lt 0-or$last-le$first-or$primitiveText.LastIndexOf('function Quote-Argument([string]$argument){',[StringComparison]::Ordinal)-ne$first){throw 'CORE_SOURCE_CI_OWNED_PRIMITIVE_BOUNDARY'}
# Exact captured prefix establishes SELF kill-on-close before any Git/compiler.
. ([ScriptBlock]::Create($primitiveText.Substring($first,$last-$first)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false
$launcherType=$null;$pythonCapture=$null
try{
 $source=Pin-CoreSourceCiFileV1 (Join-Path $PSScriptRoot 'fixtures\SovereignCoreSourceCiLauncherV1.cs')
 $runner=Pin-CoreSourceCiFileV1 $PSCommandPath
 $child=Pin-CoreSourceCiFileV1 (Join-Path $PSScriptRoot 'sovereign-core-source-fixtures-child-v1.ps1')
 $pythonProvider=Pin-CoreSourceCiFileV1 (Join-Path $PSScriptRoot 'prepare-sovereign-source-fixture-python-v1.ps1')
 . $pythonProvider.Path
 $pythonCapture=Read-SovereignSourceFixturePythonCaptureV1
 $null=$pythonCapture.AssertStable()
 Assert-CoreSourceCiSignatureV1 $pythonCapture.pythonImage '(?:^|,\s*)O=Python Software Foundation(?:,|$)'
 foreach($name in @('owned_job.py','native_build.py','governor_owner_fixture.py')){$null=Pin-CoreSourceCiFileV1 (Join-Path $PSScriptRoot ('starfield-native-build\'+$name))}
 $nodeCommand=@(Get-Command node.exe -CommandType Application -ErrorAction Stop)[0]
 $nodePath=[IO.Path]::GetFullPath($nodeCommand.Source)
 if($nodePath-ine 'C:\Program Files\nodejs\node.exe'-and$nodePath-inotmatch '^C:\\hostedtoolcache\\windows\\node\\[0-9]+\.[0-9]+\.[0-9]+\\x64\\node\.exe$'){throw 'CORE_SOURCE_CI_NODE_PATH'}
 $node=Pin-CoreSourceCiFileV1 $nodePath
 Assert-CoreSourceCiSignatureV1 $nodePath '(?:^|,\s*)O=(?:OpenJS Foundation|Node\.js Foundation)(?:,|$)'
 $framework='C:\Windows\Microsoft.NET\Framework64\v4.0.30319'
 $csc=Join-Path $framework 'csc.exe';$git='C:\Program Files\Git\cmd\git.exe'
 $cscPin=Pin-CoreSourceCiFileV1 $csc;$gitPin=Pin-CoreSourceCiFileV1 $git
 Assert-CoreSourceCiSignatureV1 $csc '(?:^|,\s*)O=Microsoft Corporation(?:,|$)'
 $references=@();foreach($name in @('mscorlib.dll','System.dll','System.Core.dll','System.Web.Extensions.dll')){$path=Join-Path $framework $name;$null=Pin-CoreSourceCiFileV1 $path;Assert-CoreSourceCiSignatureV1 $path '(?:^|,\s*)O=Microsoft Corporation(?:,|$)';$references+='/reference:'+$path}
 function Invoke-CoreSourceCiOwnedV1([string]$Image,[string[]]$Values){
  $compiler=$Image;$arguments=$Values;$output=$scratch;$sdkBin='C:\Windows\System32'
  $result=Invoke-OwnerCompilerInJobV1
  if($result.ExitCode-ne 0-or-not$result.DescendantsExited){throw ('CORE_SOURCE_CI_OWNED_OPERATION_FAILED:'+$result.StandardError)}
  Assert-BuildDescendantsExited
  return $result
 }
 $headResult=Invoke-CoreSourceCiOwnedV1 $git @('--no-replace-objects','-c','core.fsmonitor=false','-c','core.hooksPath=NUL','-C',$root,'rev-parse','--verify','HEAD^{commit}')
 $head=$headResult.StandardOutput.Trim();if($head-cnotmatch '^[a-f0-9]{40}$'){throw 'CORE_SOURCE_CI_SOURCE_HEAD'}
 $manifestPath=Join-Path $scratch 'Stephanos.CoreSourceCi.ManifestV1'
 $manifest=[ordered]@{repositoryRoot=$root;nodeImage=$nodePath;nodeSha256=$node.Sha256;sourceHead=$head;pythonImage=$pythonCapture.pythonImage;pythonSha256=($pythonCapture.files|Where-Object{$_.name-ceq'python.exe'}).sha256;pythonManifestJson=$pythonCapture.manifestJson;pythonManifestSha256=$pythonCapture.manifestSha256;pythonRole=$pythonCapture.role}|ConvertTo-Json -Compress
 $manifestBytes=[Text.UTF8Encoding]::new($false,$true).GetBytes($manifest)
 $manifestFile=[IO.FileStream]::new($manifestPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 try{$manifestFile.Write($manifestBytes,0,$manifestBytes.Length);$manifestFile.Flush($true)}finally{$manifestFile.Dispose()}
 $manifestPin=Pin-CoreSourceCiFileV1 $manifestPath
 $image=Join-Path $scratch 'core-source-ci-fixture-launcher.exe'
 $values=@('/nologo','/noconfig','/nostdlib+','/platform:x64','/target:exe','/optimize+','/warnaserror+',('/out:'+$image),('/resource:'+$manifestPath+',Stephanos.CoreSourceCi.ManifestV1'),'/main:Stephanos.Sovereign.Fixtures.SovereignCoreSourceCiLauncherV1')+$references+@($source.Path)
 $compile=Invoke-CoreSourceCiOwnedV1 $csc $values
 $imagePin=Pin-CoreSourceCiFileV1 $image
 $imageBytes=Read-CoreSourceCiCapturedBytesV1 $imagePin 2097152
 # Assembly.Load consumes this exact once-read buffer, never a reopened image.
 $sha=[Security.Cryptography.SHA256]::Create()
 try{$imageDigest=([BitConverter]::ToString($sha.ComputeHash($imageBytes))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
 if($imageDigest-cne$imagePin.Sha256){throw 'CORE_SOURCE_CI_COMPILED_IMAGE_CHANGED'}
 $assembly=[Reflection.Assembly]::Load($imageBytes)
 $launcherType=$assembly.GetType('Stephanos.Sovereign.Fixtures.SovereignCoreSourceCiLauncherV1',$true,$false)
 $entry=$launcherType.GetMethod('Main',[Reflection.BindingFlags]'Public,Static')
 $exit=$entry.Invoke($null,@(,[string[]]@()))
 if($launcherType.GetProperty('CustodyUnresolved').GetValue($null,$null)){throw 'CORE_SOURCE_CI_CHILD_CUSTODY_UNRESOLVED'}
 Assert-BuildDescendantsExited
 $null=$pythonCapture.AssertStable()
 if($exit-ne 0){throw 'CORE_SOURCE_CI_CHILD_FAILED'}
 [ordered]@{schemaVersion='stephanos.core-source-ci-build.v1';sourceHead=$head;compiledLauncherSha256=$imagePin.Sha256;compilerSha256=$cscPin.Sha256;nodeImage=$nodePath;nodeSha256=$node.Sha256;sourceSha256=$source.Sha256;childScriptSha256=$child.Sha256;runnerSha256=$runner.Sha256;primitiveSha256=$primitive.Sha256;pythonImage=$pythonCapture.pythonImage;pythonManifestSha256=$pythonCapture.manifestSha256;pythonRole=$pythonCapture.role;pythonClosureMembers=37;compilerTerminal=$true;compilerDescendantsExited=$true;actualFixedChildTerminal=$true;sourceOnly=$true;installed=$false;runtimeQualificationGranted=$false;osOperatorQualificationGranted=$false}|ConvertTo-Json -Compress
}finally{
 $unresolved=$script:OwnerObserverCompilerCustodyUnresolvedV1
 if($null-ne$launcherType){$unresolved=$unresolved-or$launcherType.GetProperty('CustodyUnresolved').GetValue($null,$null)}
 if($unresolved){$script:CoreSourceCiRetainedPinsV1=$pins;$script:CoreSourceCiRetainedPythonV1=$pythonCapture}else{if($null-ne$pythonCapture){$pythonCapture.Dispose()};foreach($pin in $pins){$pin.Dispose()}}
 # Raw owned Job handles remain until dedicated PS process exit. No PID kill.
}
