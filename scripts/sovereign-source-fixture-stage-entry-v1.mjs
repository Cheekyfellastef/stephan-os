import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

// Build-time renderer only. The CI entry is the literal body in the same
// authenticated exact-ref workflow, not an evaluated module from the checkout.
export const SOURCE_FIXTURE_STAGE_ENTRY_PATHS_V1=Object.freeze([
 'scripts/windows/stage-sovereign-core-source-fixtures-ci-v1.ps1',
 'scripts/windows/prepare-sovereign-source-fixture-python-v1.ps1',
 'scripts/windows/build-sovereign-owner-observer-native-v1.ps1',
 'scripts/windows/sovereign-source-fixture-toolchain-v1.ps1',
 'scripts/sovereign-source-fixture-current-git-capsule-v1.mjs',
]);
export function renderSourceFixtureStageEntryV1(){
 const rows=SOURCE_FIXTURE_STAGE_ENTRY_PATHS_V1.map(path=>{
  const bytes=readFileSync(new URL('../'+path,import.meta.url));
  if(!bytes.length||bytes.length>2097152)throw Error('SOURCE_STAGE_ENTRY_MEMBER_BOUND');
  return " @('"+path+"','"+createHash('sha256').update(bytes).digest('hex')+"')";
 }).join(',\n');
 return String.raw`# SOURCE_STAGE_CAPTURE_BEGIN
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$env:PSModulePath='C:\Windows\System32\WindowsPowerShell\v1.0\Modules'
if([IntPtr]::Size-ne8-or$PSVersionTable.PSEdition-cne'Desktop'){throw 'SOURCE_STAGE_ENTRY_WINPS_X64_REQUIRED'}
$sourceRoot=[IO.Path]::GetFullPath((Get-Location).ProviderPath)
if($sourceRoot-cnotmatch'^[A-Za-z]:\\'-or$sourceRoot.Substring(2).Contains(':')-or$sourceRoot-ine[IO.Path]::GetFullPath($env:GITHUB_WORKSPACE)){throw 'SOURCE_STAGE_ENTRY_LOCAL_CHECKOUT_REQUIRED'}
$assembly=[AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('SourceStageEntryPins_'+[Guid]::NewGuid().ToString('N')),[Reflection.Emit.AssemblyBuilderAccess]::Run)
$type=$assembly.DefineDynamicModule('Native').DefineType('SourceStageEntryPins','Public,Abstract,Sealed')
foreach($row in @(
 @('CreateFileW',[IntPtr],@([string],[uint32],[uint32],[IntPtr],[uint32],[uint32],[IntPtr])),
 @('GetFileInformationByHandle',[bool],@([IntPtr],[IntPtr])),
 @('GetFinalPathNameByHandleW',[uint32],@([IntPtr],[Text.StringBuilder],[uint32],[uint32]))
)){
 $method=$type.DefinePInvokeMethod($row[0],'C:\Windows\System32\kernel32.dll',$row[0],[Reflection.MethodAttributes]'Public,Static,PinvokeImpl',[Reflection.CallingConventions]::Standard,$row[1],[type[]]$row[2],[Runtime.InteropServices.CallingConvention]::Winapi,[Runtime.InteropServices.CharSet]::Unicode)
 $method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
}
$api=$type.CreateType();$pins=[Collections.Generic.List[IDisposable]]::new();$directories=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);$captures=[Collections.Generic.List[object]]::new();$complete=$false
function Assert-SourceStageEntryObjectV1([IntPtr]$handle,[string]$path,[bool]$directory){
 $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
 try{
  if(-not$api::GetFileInformationByHandle($handle,$info)){throw 'SOURCE_STAGE_ENTRY_OBJECT_INFO'}
  $attributes=[Runtime.InteropServices.Marshal]::ReadInt32($info,0)
  if(($attributes-band0x400)-ne0-or(($attributes-band0x10)-ne0)-ne$directory-or(-not$directory-and[Runtime.InteropServices.Marshal]::ReadInt32($info,40)-ne1)){throw 'SOURCE_STAGE_ENTRY_OBJECT_TYPE'}
  $final=[Text.StringBuilder]::new(32768);$length=$api::GetFinalPathNameByHandleW($handle,$final,32768,0)
  if($length-lt1-or$length-ge32768-or$final.ToString().TrimEnd('\')-ine('\\?\'+[IO.Path]::GetFullPath($path).TrimEnd('\'))){throw 'SOURCE_STAGE_ENTRY_PHYSICAL_PATH'}
 }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
}
try{
 foreach($row in @(
${rows}
 )){
  $path=[IO.Path]::GetFullPath([IO.Path]::Combine($sourceRoot,$row[0].Replace('/','\')))
  $parents=[Collections.Generic.Stack[string]]::new()
  for($part=[IO.Path]::GetDirectoryName($path);$part;$part=[IO.Path]::GetDirectoryName($part)){$parents.Push($part)}
  while($parents.Count){
   $parent=$parents.Pop();if(-not$directories.Add($parent)){continue}
   $pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($api::CreateFileW($parent,2147483648,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero),$true);$pins.Add($pin)
   if($pin.IsInvalid){throw 'SOURCE_STAGE_ENTRY_DIRECTORY_PIN'};Assert-SourceStageEntryObjectV1 $pin.DangerousGetHandle() $parent $true
  }
  $pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($api::CreateFileW($path,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero),$true);$pins.Add($pin)
  if($pin.IsInvalid){throw 'SOURCE_STAGE_ENTRY_FILE_PIN'};Assert-SourceStageEntryObjectV1 $pin.DangerousGetHandle() $path $false
  $stream=[IO.FileStream]::new($pin,[IO.FileAccess]::Read);$pins.Add($stream)
  if($stream.Length-lt1-or$stream.Length-gt2097152){throw 'SOURCE_STAGE_ENTRY_FILE_BOUND'}
  $bytes=[byte[]]::new([int]$stream.Length);$offset=0
  while($offset-lt$bytes.Length){$count=$stream.Read($bytes,$offset,$bytes.Length-$offset);if($count-le0){throw 'SOURCE_STAGE_ENTRY_TRUNCATED'};$offset+=$count};$stream.Position=0
  $sha=[Security.Cryptography.SHA256]::Create();try{$actual=([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
  if($actual-cne$row[1]){throw 'SOURCE_STAGE_ENTRY_LITERAL_HASH'}
  $captures.Add([pscustomobject]@{Path=$path;Stream=$stream;Bytes=$bytes;Sha256=$actual})
 }
 # No checkout script or module has been evaluated before this point. The
 # fixed first member is decoded from the exact captured, still-pinned buffer.
 $body=[Text.UTF8Encoding]::new($false,$true).GetString($captures[0].Bytes)
 $result=& ([scriptblock]::Create($body))
 $receipt=$result|ConvertFrom-Json
 if($receipt.schemaVersion-cne'stephanos.source-fixture-stage.v1'-or$receipt.head-cne$env:STEPHANOS_SOURCE_FIXTURE_EXPECTED_HEAD-or$receipt.knownJobsTerminal-ne$true-or$receipt.runtimeQualificationGranted-ne$false){throw 'SOURCE_STAGE_ENTRY_TERMINAL_UNPROVEN'}
 foreach($capture in $captures){
  Assert-SourceStageEntryObjectV1 $capture.Stream.SafeFileHandle.DangerousGetHandle() $capture.Path $false
  $capture.Stream.Position=0;$sha=[Security.Cryptography.SHA256]::Create();try{$current=([BitConverter]::ToString($sha.ComputeHash($capture.Stream))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
  if($current-cne$capture.Sha256){throw 'SOURCE_STAGE_ENTRY_INPUT_CHANGED'}
 }
 [Console]::WriteLine($result);$complete=$true
}finally{
 if($complete){for($i=$pins.Count-1;$i-ge0;$i--){$pins[$i].Dispose()}}
 else{$script:SourceStageEntryRetainedPinsV1=$pins;$script:SourceStageEntryRetainedCapturesV1=$captures}
 # UNKNOWN keeps the same pins until this dedicated CI process exits.
}
# SOURCE_STAGE_CAPTURE_END`;
}
