# TEST_ONLY source fixture. This entry creates no runtime or installation grant.
# The workflow captures this exact script under a literal hash before evaluation.
param()
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$script:SFCStageSourceHomeV1=[IO.Path]::Combine((Get-Location).ProviderPath,'scripts','windows')
$script:SFCStageModuleHashV1='f052a76fd7f6f820c0916a4be8cca51b8ec52416ff5968f2c6c953a7463ecf1e'
$script:SFCStagePolicyV1=$null
$script:SFCStageNativeV1=$null
$script:SFCStageRetainedV1=[Collections.Generic.List[object]]::new()
function Stop-SourceFixtureStageV1([string]$code){throw ('SOURCE_FIXTURE_STAGE_'+$code)}
function Get-SourceFixtureStageHashV1([byte[]]$bytes){$hash=[Security.Cryptography.SHA256]::Create();try{return([BitConverter]::ToString($hash.ComputeHash($bytes))).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose()}}
function New-SourceFixtureStageStateV1([string]$root,[string]$sid,[string]$role){
 if($role-cnotin@('TRANSPORT','STAGE','OS_TOOL','FIXTURE_NODE')){Stop-SourceFixtureStageV1 'ROLE_UNPROVEN'}
 return [pscustomobject]@{Root=[IO.Path]::GetFullPath($root);Sid=$sid;Role=$role;Directories=[Collections.Generic.List[object]]::new();Files=[Collections.Generic.List[object]]::new();Seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);Closed=$false}
}
function Read-SourceFixtureStageDescriptorV1([IntPtr]$handle){
 $api=$script:SFCStageNativeV1;$slot=[Runtime.InteropServices.Marshal]::AllocHGlobal(8);$descriptor=[IntPtr]::Zero
 try{
  [Runtime.InteropServices.Marshal]::WriteIntPtr($slot,[IntPtr]::Zero)
  if($api::GetSecurityInfo($handle,1,5,[IntPtr]::Zero,[IntPtr]::Zero,[IntPtr]::Zero,[IntPtr]::Zero,$slot)-ne0){Stop-SourceFixtureStageV1 'SECURITY_READ'}
  $descriptor=[Runtime.InteropServices.Marshal]::ReadIntPtr($slot);if($descriptor-eq[IntPtr]::Zero){Stop-SourceFixtureStageV1 'SECURITY_MISSING'}
  $length=$api::GetSecurityDescriptorLength($descriptor);if($length-lt20-or$length-gt65536){Stop-SourceFixtureStageV1 'SECURITY_BOUND'}
  $bytes=[byte[]]::new($length);[Runtime.InteropServices.Marshal]::Copy($descriptor,$bytes,0,$length)
  return [Security.AccessControl.RawSecurityDescriptor]::new($bytes,0)
 }finally{if($descriptor-ne[IntPtr]::Zero){[void]$api::LocalFree($descriptor)};[Runtime.InteropServices.Marshal]::FreeHGlobal($slot)}
}
function Assert-SourceFixtureStageAclV1($state,[IntPtr]$handle,[string]$path,[bool]$directory){
 if($state.Role-ceq'TRANSPORT'){return} # Input bytes and path names are DATA only.
 $descriptor=Read-SourceFixtureStageDescriptorV1 $handle
 if($state.Role-ceq'STAGE'){
  $below=$path-ieq$state.Root-or$path.StartsWith($state.Root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)
  $role=if($below){'cache'}else{'ancestor'}
  $category=if($below){if($directory){'CACHE_STAGE_DIRECTORY'}else{'CACHE_MEMBER'}}elseif($path.TrimEnd('\')-ieq[IO.Path]::GetPathRoot($path).TrimEnd('\')){'SOURCE_VOLUME_ROOT'}elseif($path-ieq[IO.Path]::Combine([Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData),'Temp')){'CACHE_TEMP'}else{'SOURCE_ANCESTOR'}
  $context=[pscustomobject]@{Phase=$(if($below){'CACHE_STAGE'}elseif($category-ceq'CACHE_TEMP'){'CACHE_ROOT'}else{'SOURCE_CAPTURE'});ObjectCategory=$category}
  & $script:SFCStagePolicyV1 {param($d,$sid,$r,$ctx) Assert-SovereignSourceFixturePythonDescriptorV1 $d $sid $r $ctx} $descriptor $state.Sid $role $context
 }elseif($state.Role-ceq'FIXTURE_NODE'-and($path-ieq'C:\hostedtoolcache'-or$path.StartsWith('C:\hostedtoolcache\',[StringComparison]::OrdinalIgnoreCase))){
  & $script:SFCStagePolicyV1 {param($d,$sid) Assert-SovereignSourceFixtureNodeDescriptorV1 $d $sid} $descriptor $state.Sid
 }else{
  $role=if($directory-and$path-cin@('C:\','C:\Program Files','C:\Program Files (x86)')){'os-ancestor'}else{'os-tool'}
  & $script:SFCStagePolicyV1 {param($d,$r) Assert-SovereignOwnerObservationAclV1 $d $r} $descriptor $role
 }
}
function Get-SourceFixtureStageIdentityV1([IntPtr]$handle,[string]$path,[bool]$directory,$state=$null,[string]$phase='UNKNOWN'){
 $context=$null
 try{
  if($null-ne$state){
   $volume=[IO.Path]::GetPathRoot($path);$atRoot=$path.TrimEnd('\')-ieq$volume.TrimEnd('\')
   $category=if($atRoot){'VOLUME_ROOT'}elseif($path.TrimEnd('\')-ieq$state.Root.TrimEnd('\')){'STATE_ROOT'}elseif(-not$directory){'FILE'}elseif($path.StartsWith($state.Root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){'DIRECTORY'}else{'ANCESTOR'}
   $ordinal=if($directory){$tail=$path.Substring($volume.Length).Trim('\');if($tail){@($tail.Split('\')).Count}else{0}}else{'UNKNOWN'}
   $context=[pscustomobject]@{Phase=$phase;StateRole=$state.Role;ObjectCategory=$category;AncestorOrdinal=$ordinal}
  }
 }catch{$context=$null}
 return & $script:SFCStagePolicyV1 {param($api,$h,$p,$d,$ctx) SFPy-Identity $api $h $p $d $ctx} $script:SFCStageNativeV1 $handle $path $directory $context
}
function Add-SourceFixtureStageDirectoryPinV1($state,[string]$path){
 $path=[IO.Path]::GetFullPath($path);if($path.Length-ge248){Stop-SourceFixtureStageV1 'PATH_PLATFORM_BOUND'};if(-not$state.Seen.Add($path)){return}
 $api=$script:SFCStageNativeV1;$handle=$api::CreateFileW($path,2147614720,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
 if($handle-eq[IntPtr]::Zero-or$handle-eq[IntPtr]::new(-1)){Stop-SourceFixtureStageV1 'DIRECTORY_PIN'}
 try{
  $identity=Get-SourceFixtureStageIdentityV1 $handle $path $true $state 'CAPTURE';Assert-SourceFixtureStageAclV1 $state $handle $path $true
  $state.Directories.Add([pscustomobject]@{Path=$path;Handle=$handle;Identity=$identity});$handle=[IntPtr]::Zero
 }finally{if($handle-ne[IntPtr]::Zero){[void]$api::CloseHandle($handle)}}
}
function Add-SourceFixtureStageParentPinsV1($state,[string]$path){
 $parents=[Collections.Generic.Stack[string]]::new()
 for($part=[IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($path));$part;$part=[IO.Path]::GetDirectoryName($part)){$parents.Push($part)}
 while($parents.Count){Add-SourceFixtureStageDirectoryPinV1 $state $parents.Pop()}
}
function Add-SourceFixtureStageFilePinV1($state,[string]$path,[long]$maximum,[string]$expected=''){
 $path=[IO.Path]::GetFullPath($path);if($path.Length-ge248){Stop-SourceFixtureStageV1 'PATH_PLATFORM_BOUND'}
 Add-SourceFixtureStageParentPinsV1 $state $path;$api=$script:SFCStageNativeV1
 $handle=$api::CreateFileW($path,2147614720,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero);$safe=$stream=$null
 if($handle-eq[IntPtr]::Zero-or$handle-eq[IntPtr]::new(-1)){Stop-SourceFixtureStageV1 'FILE_PIN'}
 try{
  $identity=Get-SourceFixtureStageIdentityV1 $handle $path $false $state 'CAPTURE';Assert-SourceFixtureStageAclV1 $state $handle $path $false
  $safe=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($handle,$true);$stream=[IO.FileStream]::new($safe,[IO.FileAccess]::Read)
  if($stream.Length-lt0-or$stream.Length-gt$maximum){Stop-SourceFixtureStageV1 'FILE_BOUND'}
  $hash=& $script:SFCStagePolicyV1 {param($s) SFPy-Hash $s} $stream
  if($expected-and$hash-cne$expected){Stop-SourceFixtureStageV1 'FILE_HASH'}
  $row=[pscustomobject]@{Path=$path;Handle=$handle;Stream=$stream;Identity=$identity;Bytes=$stream.Length;Sha256=$hash};$state.Files.Add($row)
  $handle=[IntPtr]::Zero;$stream=$safe=$null;return $row
 }finally{if($null-ne$stream){$stream.Dispose()}elseif($null-ne$safe){$safe.Dispose()}elseif($handle-ne[IntPtr]::Zero){[void]$api::CloseHandle($handle)}}
}
function Read-SourceFixtureStageBytesV1($pin){
 if($pin.Stream.Length-gt134217728){Stop-SourceFixtureStageV1 'READ_BOUND'}
 $bytes=[byte[]]::new([int]$pin.Stream.Length);$pin.Stream.Position=0;$offset=0
 while($offset-lt$bytes.Length){$count=$pin.Stream.Read($bytes,$offset,$bytes.Length-$offset);if($count-le0){Stop-SourceFixtureStageV1 'READ_TRUNCATED'};$offset+=$count}
 $pin.Stream.Position=0;return ,$bytes
}
function Assert-SourceFixtureStageStateV1($state){
 if($state.Closed){Stop-SourceFixtureStageV1 'CAPTURE_CLOSED'}
 foreach($row in $state.Directories){if((Get-SourceFixtureStageIdentityV1 $row.Handle $row.Path $true $state 'REVALIDATE')-cne$row.Identity){Stop-SourceFixtureStageV1 'DIRECTORY_CHANGED'};Assert-SourceFixtureStageAclV1 $state $row.Handle $row.Path $true}
 foreach($row in $state.Files){
  $hash=& $script:SFCStagePolicyV1 {param($s) SFPy-Hash $s} $row.Stream
  if((Get-SourceFixtureStageIdentityV1 $row.Handle $row.Path $false $state 'REVALIDATE')-cne$row.Identity-or$row.Stream.Length-ne$row.Bytes-or$hash-cne$row.Sha256){Stop-SourceFixtureStageV1 'FILE_CHANGED'}
  Assert-SourceFixtureStageAclV1 $state $row.Handle $row.Path $false
 }
}
function Close-SourceFixtureStageStateV1($state){
 if($null-eq$state-or$state.Closed){return};foreach($row in $state.Files){$row.Stream.Dispose()}
 for($i=$state.Directories.Count-1;$i-ge0;$i--){[void]$script:SFCStageNativeV1::CloseHandle($state.Directories[$i].Handle)};$state.Closed=$true
}
function Assert-SourceFixtureStageNamespaceV1($state,[string]$root){
 $root=[IO.Path]::GetFullPath($root);$prefix=$root.TrimEnd('\')+'\'
 $files=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);$directories=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
 foreach($row in $state.Files){if($row.Path.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)){$null=$files.Add($row.Path)}}
 foreach($row in $state.Directories){if($row.Path-ieq$root-or$row.Path.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)){$null=$directories.Add($row.Path)}}
 if(-not$directories.Contains($root)){Stop-SourceFixtureStageV1 'NAMESPACE_ROOT_UNPINNED'}
 $pending=[Collections.Generic.Stack[string]]::new();$pending.Push($root);$count=0
 while($pending.Count){
  foreach($entry in [IO.Directory]::EnumerateFileSystemEntries($pending.Pop())){
   $count++;if($count-gt49152){Stop-SourceFixtureStageV1 'NAMESPACE_BOUND'}
   $path=[IO.Path]::GetFullPath($entry)
   if($directories.Contains($path)){$pending.Push($path)}elseif(-not$files.Contains($path)){Stop-SourceFixtureStageV1 'NAMESPACE_EXTRA_UNPROVEN'}
  }
 }
 foreach($row in $state.Directories){if($directories.Contains($row.Path)-and(Get-SourceFixtureStageIdentityV1 $row.Handle $row.Path $true $state 'NAMESPACE')-cne$row.Identity){Stop-SourceFixtureStageV1 'NAMESPACE_DIRECTORY_CHANGED'}}
 foreach($row in $state.Files){if($files.Contains($row.Path)-and(Get-SourceFixtureStageIdentityV1 $row.Handle $row.Path $false $state 'NAMESPACE')-cne$row.Identity){Stop-SourceFixtureStageV1 'NAMESPACE_FILE_CHANGED'}}
}
function Initialize-SourceFixtureStagePoliciesV1([string]$sourceHome){
 # Bootstrap may read these fixed inputs only. Every evaluated buffer has a
 # source-owned literal digest, independent of the untrusted checkout owner.
 $provider=[IO.File]::ReadAllBytes((Join-Path $sourceHome 'prepare-sovereign-source-fixture-python-v1.ps1'))
 if((Get-SourceFixtureStageHashV1 $provider)-cne'565194dffbd80d671e41a4f73d17b8ab0adddae6bbbd804c039c0d009d198e3c'){Stop-SourceFixtureStageV1 'POLICY_BYTES'}
 $utf8=[Text.UTF8Encoding]::new($false,$true);$text=$utf8.GetString($provider)
 $marker='if($MyInvocation.InvocationName-ne''.''){';$at=$text.IndexOf($marker,[StringComparison]::Ordinal)
 if($at-lt1-or$text.LastIndexOf($marker,[StringComparison]::Ordinal)-ne$at){Stop-SourceFixtureStageV1 'POLICY_BOUNDARY'}
 $primitive=[IO.File]::ReadAllBytes((Join-Path $sourceHome 'build-sovereign-owner-observer-native-v1.ps1'))
 if((Get-SourceFixtureStageHashV1 $primitive)-cne'6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da'){Stop-SourceFixtureStageV1 'PRIMITIVE_BYTES'}
 $primitiveText=$utf8.GetString($primitive)
 $aclStart=$primitiveText.IndexOf('function script:Assert-SovereignOwnerObservationAclV1 {',[StringComparison]::Ordinal)
 $aclEnd=$primitiveText.IndexOf('function Assert-InstalledToolAcl(',$aclStart,[StringComparison]::Ordinal)
 if($aclStart-lt0-or$aclEnd-le$aclStart){Stop-SourceFixtureStageV1 'ACL_BOUNDARY'}
 $acl=$primitiveText.Substring($aclStart,$aclEnd-$aclStart).Replace('function script:','function ')
 $node=[IO.File]::ReadAllBytes((Join-Path $sourceHome 'sovereign-source-fixture-toolchain-v1.ps1'))
 if((Get-SourceFixtureStageHashV1 $node)-cne'74e614313c443254a7c5cafbbd16f77ef3f1637d9d334d8d2da2dfe7974de9f7'){Stop-SourceFixtureStageV1 'NODE_POLICY_BYTES'}
 $nodeText=$utf8.GetString($node);$nodeStart=$nodeText.IndexOf('function Assert-SovereignSourceFixtureNodeDescriptorV1 {',[StringComparison]::Ordinal)
 $nodeEnd=$nodeText.IndexOf('function Get-SovereignSourceFixtureToolchainV1 {',$nodeStart,[StringComparison]::Ordinal)
 if($nodeStart-lt0-or$nodeEnd-le$nodeStart){Stop-SourceFixtureStageV1 'NODE_POLICY_BOUNDARY'}
 $script:SFCStagePolicyV1=New-Module -Name ('SourceFixtureStagePolicies_'+[Guid]::NewGuid().ToString('N')) -ScriptBlock ([scriptblock]::Create($text.Substring(0,$at)+"`n"+$acl+"`n"+$nodeText.Substring($nodeStart,$nodeEnd-$nodeStart)))
 $script:SFCStageNativeV1=& $script:SFCStagePolicyV1 {SFPy-Native}
 return [pscustomobject]@{PrimitiveBytes=$primitive;PrimitiveText=$primitiveText;ProviderBytes=$provider;NodePolicyBytes=$node}
}
function New-SourceFixtureStageDirectoryV1($state,[string]$path){
 $path=[IO.Path]::GetFullPath($path)
 if(-not$path.StartsWith($state.Root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)-and$path-ine$state.Root){Stop-SourceFixtureStageV1 'DESTINATION_ESCAPE'}
 Add-SourceFixtureStageParentPinsV1 $state $path
 $security=& $script:SFCStagePolicyV1 {param($sid) SFPy-SecurityAttributes (SFPy-Security $sid)} $state.Sid
 try{if(-not$script:SFCStageNativeV1::CreateDirectoryW($path,$security.Attributes)){Stop-SourceFixtureStageV1 'CREATE_ONLY_DIRECTORY'}}finally{& $script:SFCStagePolicyV1 {param($s) SFPy-FreeSecurity $s} $security}
 Add-SourceFixtureStageDirectoryPinV1 $state $path
}
function Copy-SourceFixtureStageFileV1($state,[string]$path,[IO.Stream]$inputStream,[string]$expectedHash){
 if($inputStream.Length-lt0-or$inputStream.Length-gt134217728){Stop-SourceFixtureStageV1 'COPY_BOUND'}
 $path=[IO.Path]::GetFullPath($path)
 if(-not$path.StartsWith($state.Root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){Stop-SourceFixtureStageV1 'DESTINATION_ESCAPE'}
 $missing=[Collections.Generic.Stack[string]]::new();$parent=[IO.Path]::GetDirectoryName($path)
 while(-not[IO.Directory]::Exists($parent)){$missing.Push($parent);$parent=[IO.Path]::GetDirectoryName($parent)}
 while($missing.Count){New-SourceFixtureStageDirectoryV1 $state $missing.Pop()}
 Add-SourceFixtureStageParentPinsV1 $state $path
 $security=& $script:SFCStagePolicyV1 {param($sid) SFPy-SecurityAttributes (SFPy-Security $sid)} $state.Sid
 $handle=[IntPtr]::Zero;$stream=$safe=$null;$identity=''
 try{
  $handle=$script:SFCStageNativeV1::CreateFileW($path,3221356672,1,$security.Attributes,1,0x00200000,[IntPtr]::Zero)
  if($handle-eq[IntPtr]::Zero-or$handle-eq[IntPtr]::new(-1)){Stop-SourceFixtureStageV1 'CREATE_ONLY_FILE'}
  $identity=Get-SourceFixtureStageIdentityV1 $handle $path $false $state 'WRITE';Assert-SourceFixtureStageAclV1 $state $handle $path $false
  $safe=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($handle,$true);$stream=[IO.FileStream]::new($safe,[IO.FileAccess]::ReadWrite);$handle=[IntPtr]::Zero
  $inputStream.Position=0;$inputStream.CopyTo($stream,65536);$inputStream.Position=0;$stream.Flush($true)
 }finally{if($null-ne$stream){$stream.Dispose()}elseif($null-ne$safe){$safe.Dispose()}elseif($handle-ne[IntPtr]::Zero){[void]$script:SFCStageNativeV1::CloseHandle($handle)};& $script:SFCStagePolicyV1 {param($s) SFPy-FreeSecurity $s} $security}
 $pin=Add-SourceFixtureStageFilePinV1 $state $path 134217728 $expectedHash
 if($pin.Identity-cne$identity){Stop-SourceFixtureStageV1 'CREATE_READBACK_IDENTITY'};return $pin
}
function Write-SourceFixtureStageFileV1($state,[string]$path,[byte[]]$bytes){
 $inputStream=[IO.MemoryStream]::new($bytes,$false)
 try{return Copy-SourceFixtureStageFileV1 $state $path $inputStream (Get-SourceFixtureStageHashV1 $bytes)}finally{$inputStream.Dispose()}
}
function Initialize-SourceFixtureStageGitMetadataV1($state,[string]$root,[string]$head,[string]$kind){
 # One closed metadata manifest applies to finite queries AND the later
 # unchanged canonical consumer. None of these files can route outside root.
 if($head-cnotmatch'^[a-f0-9]{40}$'-or$kind-cnotin@('READER','STAGED')){Stop-SourceFixtureStageV1 'METADATA_BINDING_UNPROVEN'}
 New-SourceFixtureStageDirectoryV1 $state $root
 foreach($name in @('objects','objects\info','objects\pack','refs','info')){New-SourceFixtureStageDirectoryV1 $state ([IO.Path]::Combine($root,$name))}
 $utf8=[Text.UTF8Encoding]::new($false,$true);$bare=if($kind-ceq'READER'){'true'}else{'false'}
 $config="[core]`nrepositoryformatversion = 0`nbare = $bare`nlogAllRefUpdates = false`nwarnAmbiguousRefs = false`nfsmonitor = false`nhooksPath = NUL`nmultiPackIndex = false`ncommitGraph = false`n[protocol]`nallow = never`n[advice]`ngraftFileDeprecated = false`n"
 $shallow=[byte[]]::new(0);if($kind-ceq'STAGED'){$shallow=$utf8.GetBytes($head+"`n")}
 $rows=[ordered]@{HEAD=$utf8.GetBytes($head+"`n");commondir=$utf8.GetBytes(".`n");config=$utf8.GetBytes($config);shallow=$shallow;'info\grafts'=[byte[]]::new(0);'objects\info\alternates'=[byte[]]::new(0);'objects\info\http-alternates'=[byte[]]::new(0)}
 foreach($name in $rows.Keys){$null=Write-SourceFixtureStageFileV1 $state ([IO.Path]::Combine($root,$name)) ([byte[]]$rows[$name])}
 Assert-SourceFixtureStageNamespaceV1 $state $root
}
function Copy-SourceFixtureStageGitTransportV1($inputState,$stageState,[string]$sourceObjects,[string]$destinationObjects){
 # Closed binary DATA snapshot only. Git never reads the source object store.
 # No source info/alternates/promisor/MIDX/config/hooks/refs can be copied.
 $files=[Collections.Generic.List[object]]::new();$packFiles=[Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
 [long]$total=0;$packPairs=0;$namespaceEntries=0
 Add-SourceFixtureStageDirectoryPinV1 $inputState $sourceObjects
 foreach($entry in [IO.Directory]::EnumerateFileSystemEntries($sourceObjects)){
  $namespaceEntries++;if($namespaceEntries-gt260){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
  $name=[IO.Path]::GetFileName($entry)
  if($name-ceq'info'){continue}
  if($name-ceq'pack'){
   Add-SourceFixtureStageDirectoryPinV1 $inputState $entry;$packEntries=0
   foreach($leaf in [IO.Directory]::EnumerateFileSystemEntries($entry)){
    $packEntries++;if($packEntries-gt512){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
    $leafName=[IO.Path]::GetFileName($leaf)
    if($leafName-cmatch'\.promisor$'){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
    if($leafName-ceq'multi-pack-index'-or$leafName-cmatch'^pack-[a-f0-9]{40}\.(?:rev|bitmap|keep)$'){continue}
    if($leafName-cnotmatch'^pack-([a-f0-9]{40})\.(pack|idx)$'-or$packFiles.ContainsKey($leafName)){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
    $pin=Add-SourceFixtureStageFilePinV1 $inputState $leaf 134217728;$packFiles.Add($leafName,$pin)
   }
  }elseif($name-cmatch'^[a-f0-9]{2}$'){
   Add-SourceFixtureStageDirectoryPinV1 $inputState $entry
   foreach($leaf in [IO.Directory]::EnumerateFileSystemEntries($entry)){
    $leafName=[IO.Path]::GetFileName($leaf)
    if($leafName-cnotmatch'^[a-f0-9]{38}$'){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
    if($files.Count+$packFiles.Count-ge8192){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
    $pin=Add-SourceFixtureStageFilePinV1 $inputState $leaf 2097152;$files.Add([pscustomobject]@{Relative=$name+'\'+$leafName;Pin=$pin})
   }
  }else{Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
 }
 foreach($key in $packFiles.Keys){
  if($key.EndsWith('.pack',[StringComparison]::Ordinal)){
   $index=$key.Substring(0,$key.Length-5)+'.idx';if(-not$packFiles.ContainsKey($index)){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
   $packPairs++;if($packPairs-gt64){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
  }elseif(-not$packFiles.ContainsKey($key.Substring(0,$key.Length-4)+'.pack')){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
  $files.Add([pscustomobject]@{Relative='pack\'+$key;Pin=$packFiles[$key]})
 }
 if($files.Count-gt8192){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}
 foreach($row in $files){$total+=$row.Pin.Bytes;if($total-gt134217728){Stop-SourceFixtureStageV1 'HOST_SOURCE_TRANSPORT_UNQUALIFIED'}}
 foreach($row in $files){$null=Copy-SourceFixtureStageFileV1 $stageState ([IO.Path]::Combine($destinationObjects,$row.Relative)) $row.Pin.Stream $row.Pin.Sha256}
 # Markers come only from the shared create-only metadata manifest.
 foreach($name in @('alternates','http-alternates')){
  $path=[IO.Path]::GetFullPath([IO.Path]::Combine($destinationObjects,'info',$name));$markers=@($stageState.Files|Where-Object{$_.Path-ieq$path})
  if($markers.Count-ne1-or$markers[0].Bytes-ne0){Stop-SourceFixtureStageV1 'TRANSPORT_METADATA_UNPROVEN'}
 }
 Assert-SourceFixtureStageStateV1 $inputState
 [string[]]$records=@($files|ForEach-Object{$_.Relative+':'+$_.Pin.Bytes+':'+$_.Pin.Sha256});[Array]::Sort($records,[StringComparer]::Ordinal)
 $manifestHash=Get-SourceFixtureStageHashV1 ([Text.UTF8Encoding]::new($false,$true).GetBytes(($records-join"`n")+"`n"))
 return [pscustomobject]@{Files=$files.Count;PackPairs=$packPairs;Bytes=$total;ManifestSha256=$manifestHash;Role='UNTRUSTED_TRANSPORT_SNAPSHOT';RuntimeQualificationGranted=$false}
}
$script:SFCStageNodeDriverV1=@'
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';
const [modulePath,mode,inputPath,resultPath,repositoryRoot]=process.argv.slice(1);
if(!modulePath||!inputPath||!resultPath||!repositoryRoot||!['listing','verify'].includes(mode))throw Error('SOURCE_STAGE_DRIVER_ROLE');
const api=await import(pathToFileURL(modulePath).href);
const p=JSON.parse(fs.readFileSync(inputPath,'utf8'));
if(Object.keys(p).sort().join(',')!=='commitBase64,expectedHead,lsTreeBase64')throw Error('SOURCE_STAGE_DRIVER_PACKET');
const listing=Buffer.from(p.lsTreeBase64,'base64');
const rows=api.parseCurrentSourceListingV1(listing).files;
if(mode==='listing'){
 process.stdout.write(JSON.stringify({schemaVersion:'stephanos.source-fixture-listing.v1',rows}));
}else{
 const members=rows.map(row=>({path:row.path,bytes:fs.readFileSync(path.join(repositoryRoot,...row.path.split('/')))}));
 const verified=api.verifyCurrentSourceCapsuleV1({expectedHead:p.expectedHead,commitBytes:Buffer.from(p.commitBase64,'base64'),lsTreeBytes:listing,members});
 const objects=api.buildCurrentSourceLooseObjectsV1(verified).map(object=>({sha:object.sha,type:object.type,rawBytes:object.rawBytes.length,compressedSha256:crypto.createHash('sha256').update(object.compressedBytes).digest('hex'),compressedBase64:object.compressedBytes.toString('base64')}));
 const packet=Buffer.from(JSON.stringify({schemaVersion:'stephanos.source-fixture-verified-objects.v1',head:verified.head,tree:verified.tree,files:verified.files,sourceBytes:verified.sourceBytes,rawObjectBytes:verified.rawObjectBytes,compressedObjectBytes:verified.compressedObjectBytes,objectCount:verified.objectCount,objects}));
 if(packet.length>100663296)throw Error('SOURCE_STAGE_DRIVER_OUTPUT_BOUND');
 fs.writeFileSync(resultPath,packet,{flag:'wx'});
 process.stdout.write(JSON.stringify({schemaVersion:'stephanos.source-fixture-capsule-output.v1',head:verified.head,tree:verified.tree,files:rows.length,packetBytes:packet.length,packetSha256:crypto.createHash('sha256').update(packet).digest('hex')}));
}
'@
function Assert-SourceFixtureStageSignatureV1([string]$path,[string]$organization){
 $signature=Get-AuthenticodeSignature -LiteralPath $path
 if($signature.Status-ne[Management.Automation.SignatureStatus]::Valid-or$null-eq$signature.SignerCertificate-or$signature.SignerCertificate.Subject-notmatch$organization){Stop-SourceFixtureStageV1 'TOOL_SIGNATURE'}
}
function Get-SourceFixtureStageQueryLimitsV1 {
 # Private dynamic scope is the retained inner Job created by the exact query
 # projection. No process, Job, cap or command parameter is admitted.
 $memory=[Runtime.InteropServices.Marshal]::AllocHGlobal(144)
 try{
  [uint32]$returned=0
  if(-not$jobApi::QueryInformationJobObject($innerJob,9,$memory,144,[ref]$returned)-or$returned-ne144-or[Runtime.InteropServices.Marshal]::ReadInt32($memory,16)-ne0x2200-or[Runtime.InteropServices.Marshal]::ReadInt64($memory,120)-ne1073741824){Stop-SourceFixtureStageV1 'QUERY_LIMITS_UNPROVEN'}
  $result=[pscustomobject]@{schemaVersion='stephanos.source-fixture-query-limits.v1';scope='OWNED_QUERY_INNER_JOB';structureBytes=$returned;limitFlags=[Runtime.InteropServices.Marshal]::ReadInt32($memory,16);jobMemoryBytes=[Runtime.InteropServices.Marshal]::ReadInt64($memory,120);outputRetainedBytes=1048576;pipeBufferBytes=8192;runtimeQualificationGranted=$false}
  $script:SFCStageLastQueryLimitsV1=$result;return $result
 }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($memory)}
}
function Read-SourceFixtureStageQueryV1 {
 # ReadAsync performs byte I/O only. The same PowerShell thread polls both
 # fixed buffers; no background PowerShell scriptblock or unbounded reader runs.
 [bool]$member=$false
 if(-not$jobApi::IsProcessInJob($process,$innerJob,[ref]$member)-or-not$member){Stop-SourceFixtureStageV1 'QUERY_MEMBERSHIP_UNPROVEN'}
 $streams=@($stdoutReader.BaseStream,$stderrReader.BaseStream)
 $buffers=@([byte[]]::new(8192),[byte[]]::new(8192));$output=@([IO.MemoryStream]::new(),[IO.MemoryStream]::new())
 $pending=@($streams[0].ReadAsync($buffers[0],0,8192),$streams[1].ReadAsync($buffers[1],0,8192));$ended=@($false,$false)
 $clock=[Diagnostics.Stopwatch]::StartNew();$terminal=$false;$empty=$false;[long]$retained=0
 try{
  while($true){
   $progress=$false
   for($index=0;$index-lt2;$index++){
    if($ended[$index]-or-not$pending[$index].IsCompleted){continue}
    if($pending[$index].IsCanceled-or$pending[$index].IsFaulted){Stop-SourceFixtureStageV1 'QUERY_DRAIN_UNPROVEN'}
    $count=$pending[$index].GetAwaiter().GetResult();$progress=$true
    if($count-eq0){$ended[$index]=$true;continue}
    if($count-lt0-or$count-gt8192-or$retained+$count-gt1048576){Stop-SourceFixtureStageV1 'QUERY_OUTPUT_BOUND'}
    $output[$index].Write($buffers[$index],0,$count);$retained+=$count
    $pending[$index]=$streams[$index].ReadAsync($buffers[$index],0,8192)
   }
   if(-not$terminal){
    $wait=$jobApi::WaitForSingleObject($process,0)
    if($wait-eq0){
     $terminal=$true
     if(-not$jobApi::TerminateJobObject($innerJob,125)){Stop-SourceFixtureStageV1 'QUERY_RETIREMENT_UNPROVEN'}
     $empty=Wait-CompilerJobEmptyV1;if(-not$empty){Stop-SourceFixtureStageV1 'QUERY_DESCENDANTS_UNPROVEN'}
    }elseif($wait-ne258){Stop-SourceFixtureStageV1 'QUERY_WAIT_UNPROVEN'}
   }
   if($terminal-and$empty-and$ended[0]-and$ended[1]){break}
   if($clock.ElapsedMilliseconds-ge60000){Stop-SourceFixtureStageV1 'QUERY_DEADLINE'}
   if(-not$progress){[Threading.Thread]::Sleep(5)}
  }
  [uint32]$code=0;if(-not$jobApi::GetExitCodeProcess($process,[ref]$code)){Stop-SourceFixtureStageV1 'QUERY_EXIT_UNPROVEN'}
  $utf8=[Text.UTF8Encoding]::new($false,$true)
  try{$outText=$utf8.GetString($output[0].ToArray());$errorText=$utf8.GetString($output[1].ToArray())}catch{Stop-SourceFixtureStageV1 'QUERY_UTF8_UNPROVEN'}
  return [pscustomobject]@{ExitCode=$code;Terminal=$terminal;Empty=$empty;StandardOutput=$outText;StandardError=$errorText;RetainedBytes=$retained}
 }finally{foreach($stream in $output){$stream.Dispose()}}
}
function Get-SourceFixtureStageJobScriptV1([string]$primitiveText){
 if((Get-SourceFixtureStageHashV1 ([Text.UTF8Encoding]::new($false,$true).GetBytes($primitiveText)))-cne'6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da'){Stop-SourceFixtureStageV1 'JOB_PRIMITIVE_BYTES'}
 $first=$primitiveText.IndexOf('function Quote-Argument([string]$argument){',[StringComparison]::Ordinal);$last=$primitiveText.IndexOf('$script:OwnerObserverCompilerCustodyUnresolvedV1=$false',$first,[StringComparison]::Ordinal)
 if($first-lt0-or$last-le$first){Stop-SourceFixtureStageV1 'JOB_PREFIX_BOUNDARY'}
 $prefix=$primitiveText.Substring($first,$last-$first);$anchor='[string[]]$keys=@($environment.Keys);'
 if($prefix.IndexOf($anchor,[StringComparison]::Ordinal)-lt0-or$prefix.IndexOf($anchor,[StringComparison]::Ordinal)-ne$prefix.LastIndexOf($anchor,[StringComparison]::Ordinal)){Stop-SourceFixtureStageV1 'QUERY_ENVIRONMENT_BOUNDARY'}
 $extra=@'
    $environment['GIT_DIR']=$script:SFCStageReaderGitV1
    $environment['GIT_COMMON_DIR']=$script:SFCStageReaderGitV1
    $environment['GIT_OBJECT_DIRECTORY']=$script:SFCStageGitObjectsV1
    $environment['GIT_INDEX_FILE']=$script:SFCStageIndexV1
    $environment['GIT_CONFIG_NOSYSTEM']='1';$environment['GIT_CONFIG_GLOBAL']='NUL';$environment['GIT_CONFIG_SYSTEM']='NUL'
    $environment['GIT_TERMINAL_PROMPT']='0';$environment['GIT_NO_LAZY_FETCH']='1';$environment['GIT_NO_REPLACE_OBJECTS']='1';$environment['GIT_OPTIONAL_LOCKS']='0'
    $environment['GIT_GRAFT_FILE']='NUL'
    $environment['GIT_SHALLOW_FILE']='NUL'
'@
 $projected=$prefix.Replace($anchor,$extra+"`n"+$anchor)
 $limitAnchor="`$limits=Allocate-CompilerMemoryV1 144`n    [Runtime.InteropServices.Marshal]::WriteInt32(`$limits,16,0x2000)"
 if($projected.IndexOf($limitAnchor,[StringComparison]::Ordinal)-lt0-or$projected.IndexOf($limitAnchor,[StringComparison]::Ordinal)-ne$projected.LastIndexOf($limitAnchor,[StringComparison]::Ordinal)){Stop-SourceFixtureStageV1 'QUERY_MEMORY_BOUNDARY'}
 $projected=$projected.Replace($limitAnchor,"`$limits=Allocate-CompilerMemoryV1 144`n    [Runtime.InteropServices.Marshal]::WriteInt32(`$limits,16,0x2200)`n    [Runtime.InteropServices.Marshal]::WriteInt64(`$limits,120,1073741824)")
 $configured="if(-not `$jobApi::SetInformationJobObject(`$innerJob,9,`$limits,144)){throw 'OWNER_NATIVE_COMPILER_JOB_LIMITS_UNPROVEN'}"
 if($projected.IndexOf($configured,[StringComparison]::Ordinal)-lt0-or$projected.IndexOf($configured,[StringComparison]::Ordinal)-ne$projected.LastIndexOf($configured,[StringComparison]::Ordinal)){Stop-SourceFixtureStageV1 'QUERY_READBACK_BOUNDARY'}
 $projected=$projected.Replace($configured,$configured+"`n    `$queryLimits=Get-SourceFixtureStageQueryLimitsV1")
 $readStart=$projected.IndexOf('    $stdout=$stdoutReader.ReadToEndAsync();$stderr=$stderrReader.ReadToEndAsync()',[StringComparison]::Ordinal)
 $oldReturn='    return [pscustomobject]@{ExitCode=$exitCode;StandardOutput=$stdout.Result;StandardError=$stderr.Result;DescendantsExited=$true}'
 $readEnd=$projected.IndexOf($oldReturn,$readStart,[StringComparison]::Ordinal)
 if($readStart-lt0-or$readEnd-lt$readStart){Stop-SourceFixtureStageV1 'QUERY_DRAIN_BOUNDARY'}
 $replacement=@'
    if($jobApi::ResumeThread($thread) -eq 4294967295){throw 'OWNER_NATIVE_COMPILER_RESUME_UNPROVEN'}
    Close-CompilerHandleV1 $thread;$thread=[IntPtr]::Zero
    $bounded=Read-SourceFixtureStageQueryV1
    $compilerTerminal=$bounded.Terminal;$emptyProven=$bounded.Empty
    return [pscustomobject]@{ExitCode=$bounded.ExitCode;StandardOutput=$bounded.StandardOutput;StandardError=$bounded.StandardError;DescendantsExited=$bounded.Empty;QueryLimits=$queryLimits;RetainedBytes=$bounded.RetainedBytes}
'@
 return $projected.Substring(0,$readStart)+$replacement+$projected.Substring($readEnd+$oldReturn.Length)
}
function Invoke-SourceFixtureStageOwnedV1([string]$role,[string]$mode=''){
 # The private compiler adapter remains 60s/1MiB. Only these source-owned
 # read/verification roles can select its image and arguments.
 $compiler='';$arguments=@();$sdkBin='C:\Windows\System32';$output=$script:SFCStageControlV1
 $gitPrefix=@('--no-pager','--no-optional-locks','--no-replace-objects','-c','protocol.allow=never','-c','core.fsmonitor=false','-c','core.hooksPath=NUL','-c','core.multiPackIndex=false','-c','core.commitGraph=false','-c','advice.graftFileDeprecated=false')
 if($role-ceq'GIT_COMMIT'){$compiler='C:\Program Files\Git\cmd\git.exe';$arguments=$gitPrefix+@('cat-file','commit',$script:SFCStageHeadV1)}
 elseif($role-ceq'GIT_LISTING'){$compiler='C:\Program Files\Git\cmd\git.exe';$arguments=$gitPrefix+@('ls-tree','--full-tree','-r','-z',$script:SFCStageHeadV1)}
 elseif($role-ceq'GIT_INDEX'){$compiler='C:\Program Files\Git\cmd\git.exe';$arguments=$gitPrefix+@('read-tree',$script:SFCStageHeadV1)}
 elseif($role-ceq'CAPSULE'-and$mode-cin@('listing','verify')){$compiler=$script:SFCStageNodeV1;$arguments=@('--input-type=module','--eval',$script:SFCStageNodeDriverV1,$script:SFCStageCapsuleModuleV1,$mode,$script:SFCStageInputV1,$script:SFCStageResultV1,$script:SFCStageRepositoryV1)}
 else{Stop-SourceFixtureStageV1 'QUERY_ROLE_UNPROVEN'}
 if($role.StartsWith('GIT_',[StringComparison]::Ordinal)){Assert-SourceFixtureStageNamespaceV1 $script:SFCStageNamespaceStateV1 $script:SFCStageReaderGitV1}
 $result=Invoke-OwnerCompilerInJobV1
 if($result.ExitCode-ne0-or$result.DescendantsExited-ne$true-or$result.StandardError.Length-ne0){Stop-SourceFixtureStageV1 'QUERY_RESULT_UNPROVEN'}
 if($role.StartsWith('GIT_',[StringComparison]::Ordinal)){Assert-SourceFixtureStageNamespaceV1 $script:SFCStageNamespaceStateV1 $script:SFCStageReaderGitV1}
 return $result.StandardOutput
}
function Invoke-SourceFixtureStageV1 {
 if($args.Count-ne0-or$PSVersionTable.PSEdition-cne'Desktop'-or[IntPtr]::Size-ne8){Stop-SourceFixtureStageV1 'WINPS_X64_ZERO_ARGUMENTS_REQUIRED'}
 if($env:GITHUB_ACTIONS-cne'true'-or$env:RUNNER_ENVIRONMENT-cne'github-hosted'){Stop-SourceFixtureStageV1 'EXACT_GHA_SOURCE_CONTEXT_REQUIRED'}
 $expectedHead=$env:STEPHANOS_SOURCE_FIXTURE_EXPECTED_HEAD
 if($expectedHead-cnotmatch'^[a-f0-9]{40}$'){Stop-SourceFixtureStageV1 'EXPECTED_HEAD_UNPROVEN'}
 $env:PSModulePath='C:\Windows\System32\WindowsPowerShell\v1.0\Modules'
 if($script:SFCStageModuleHashV1-cnotmatch'^[a-f0-9]{64}$'){Stop-SourceFixtureStageV1 'CAPSULE_DEPENDENCY_UNFROZEN'}
 $sourceRoot=[IO.Path]::GetFullPath([IO.Path]::Combine($script:SFCStageSourceHomeV1,'..','..'))
 if($sourceRoot-cnotmatch'^[A-Za-z]:\\'-or$sourceRoot.Substring(2).Contains(':')){Stop-SourceFixtureStageV1 'CHECKOUT_LOCAL_PATH_UNPROVEN'}
 if($sourceRoot-ine[IO.Path]::GetFullPath($env:GITHUB_WORKSPACE)){Stop-SourceFixtureStageV1 'CHECKOUT_LOCATOR_UNPROVEN'}
 $policies=Initialize-SourceFixtureStagePoliciesV1 $script:SFCStageSourceHomeV1
 $sid=& $script:SFCStagePolicyV1 {SFPy-Sid};$transport=$stage=$tool=$nodeState=$null;$complete=$false;$stagePath=''
 try{
  $transport=New-SourceFixtureStageStateV1 $sourceRoot $sid 'TRANSPORT'
  # These exact closure inputs remain pinned as transport through terminal.
  foreach($pair in @(@('scripts/windows/prepare-sovereign-source-fixture-python-v1.ps1','565194dffbd80d671e41a4f73d17b8ab0adddae6bbbd804c039c0d009d198e3c'),@('scripts/windows/build-sovereign-owner-observer-native-v1.ps1','6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da'),@('scripts/windows/sovereign-source-fixture-toolchain-v1.ps1','74e614313c443254a7c5cafbbd16f77ef3f1637d9d334d8d2da2dfe7974de9f7'),@('scripts/sovereign-source-fixture-current-git-capsule-v1.mjs',$script:SFCStageModuleHashV1))){$null=Add-SourceFixtureStageFilePinV1 $transport ([IO.Path]::Combine($sourceRoot,$pair[0].Replace('/','\'))) 2097152 $pair[1]}
  $local=[Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
  if($local-cnotmatch'^[A-Za-z]:\\'-or$local.Substring(2).Contains(':')){Stop-SourceFixtureStageV1 'HOST_SOURCE_NAMESPACE_UNQUALIFIED'}
  $temp=[IO.Path]::GetFullPath([IO.Path]::Combine($local,'Temp'));$stagePath=[IO.Path]::Combine($temp,('SCore-'+[Guid]::NewGuid().ToString('N')))
  $stage=New-SourceFixtureStageStateV1 $stagePath $sid 'STAGE'
  try{Add-SourceFixtureStageParentPinsV1 $stage $stagePath}catch{Stop-SourceFixtureStageV1 'HOST_SOURCE_NAMESPACE_UNQUALIFIED'}
  New-SourceFixtureStageDirectoryV1 $stage $stagePath
  $script:SFCStageControlV1=[IO.Path]::Combine($stagePath,'custody');New-SourceFixtureStageDirectoryV1 $stage $script:SFCStageControlV1
  $script:SFCStageIndexV1=[IO.Path]::Combine($script:SFCStageControlV1,'index.output')
  $script:SFCStageRepositoryV1=[IO.Path]::Combine($stagePath,'repository');New-SourceFixtureStageDirectoryV1 $stage $script:SFCStageRepositoryV1
  $script:SFCStageReaderGitV1=[IO.Path]::Combine($script:SFCStageControlV1,'reader.git')
  $script:SFCStageNamespaceStateV1=$stage
  $script:SFCStageHeadV1=$expectedHead;$utf8=[Text.UTF8Encoding]::new($false,$true)
  Initialize-SourceFixtureStageGitMetadataV1 $stage $script:SFCStageReaderGitV1 $expectedHead 'READER'
  $gitRoot=[IO.Path]::Combine($sourceRoot,'.git');Add-SourceFixtureStageDirectoryPinV1 $transport $gitRoot
  $headPin=Add-SourceFixtureStageFilePinV1 $transport ([IO.Path]::Combine($gitRoot,'HEAD')) 128
  if($utf8.GetString((Read-SourceFixtureStageBytesV1 $headPin))-cne($expectedHead+"`n")){Stop-SourceFixtureStageV1 'CHECKOUT_HEAD_UNPROVEN'}
  $script:SFCStageGitObjectsV1=[IO.Path]::Combine($script:SFCStageReaderGitV1,'objects')
  $gitTransport=Copy-SourceFixtureStageGitTransportV1 $transport $stage ([IO.Path]::Combine($gitRoot,'objects')) $script:SFCStageGitObjectsV1
  $tool=New-SourceFixtureStageStateV1 'C:\Program Files\Git' $sid 'OS_TOOL';$gitPin=Add-SourceFixtureStageFilePinV1 $tool 'C:\Program Files\Git\cmd\git.exe' 134217728
  $nodeCommand=@(Get-Command node.exe -CommandType Application -ErrorAction Stop)[0];$script:SFCStageNodeV1=[IO.Path]::GetFullPath($nodeCommand.Source)
  if($script:SFCStageNodeV1-ine'C:\Program Files\nodejs\node.exe'-and$script:SFCStageNodeV1-inotmatch'^C:\\hostedtoolcache\\windows\\node\\[0-9]+\.[0-9]+\.[0-9]+\\x64\\node\.exe$'){Stop-SourceFixtureStageV1 'NODE_PATH_UNPROVEN'}
  $nodeState=New-SourceFixtureStageStateV1 ([IO.Path]::GetDirectoryName($script:SFCStageNodeV1)) $sid 'FIXTURE_NODE';$nodePin=Add-SourceFixtureStageFilePinV1 $nodeState $script:SFCStageNodeV1 134217728
  Assert-SourceFixtureStageSignatureV1 $script:SFCStageNodeV1 '(?:^|,\s*)O=(?:OpenJS Foundation|Node\.js Foundation)(?:,|$)'
  $jobScript=Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText
  . ([scriptblock]::Create($jobScript))
  $script:OwnerObserverCompilerCustodyUnresolvedV1=$false
  $commit=Invoke-SourceFixtureStageOwnedV1 'GIT_COMMIT';$listing=Invoke-SourceFixtureStageOwnedV1 'GIT_LISTING'
  $script:SFCStageCapsuleModuleV1=[IO.Path]::Combine($script:SFCStageControlV1,'capsule.mjs')
  $modulePin=$transport.Files|Where-Object{$_.Path.EndsWith('sovereign-source-fixture-current-git-capsule-v1.mjs',[StringComparison]::Ordinal)}
  $null=Write-SourceFixtureStageFileV1 $stage $script:SFCStageCapsuleModuleV1 (Read-SourceFixtureStageBytesV1 $modulePin)
  $script:SFCStageInputV1=[IO.Path]::Combine($script:SFCStageControlV1,'input.json');$script:SFCStageResultV1=[IO.Path]::Combine($script:SFCStageControlV1,'objects.json')
  $capsuleInputJson=[ordered]@{expectedHead=$expectedHead;commitBase64=[Convert]::ToBase64String($utf8.GetBytes($commit));lsTreeBase64=[Convert]::ToBase64String($utf8.GetBytes($listing))}|ConvertTo-Json -Compress
  $null=Write-SourceFixtureStageFileV1 $stage $script:SFCStageInputV1 ($utf8.GetBytes($capsuleInputJson))
  $parsed=Invoke-SourceFixtureStageOwnedV1 'CAPSULE' 'listing'|ConvertFrom-Json
  if($parsed.schemaVersion-cne'stephanos.source-fixture-listing.v1'-or$parsed.rows.Count-gt8192){Stop-SourceFixtureStageV1 'LISTING_UNPROVEN'}
  [long]$sourceBytes=0
  foreach($row in $parsed.rows){$source=Add-SourceFixtureStageFilePinV1 $transport ([IO.Path]::Combine($sourceRoot,$row.path.Replace('/','\'))) 2097152;$sourceBytes+=$source.Bytes;if($sourceBytes-gt134217728){Stop-SourceFixtureStageV1 'SOURCE_BOUND'};$null=Write-SourceFixtureStageFileV1 $stage ([IO.Path]::Combine($script:SFCStageRepositoryV1,$row.path.Replace('/','\'))) (Read-SourceFixtureStageBytesV1 $source)}
  $verification=Invoke-SourceFixtureStageOwnedV1 'CAPSULE' 'verify'|ConvertFrom-Json
  if($verification.schemaVersion-cne'stephanos.source-fixture-capsule-output.v1'-or$verification.head-cne$expectedHead-or$verification.packetBytes-gt100663296){Stop-SourceFixtureStageV1 'CAPSULE_RESULT_UNPROVEN'}
  $packetPin=Add-SourceFixtureStageFilePinV1 $transport $script:SFCStageResultV1 100663296 $verification.packetSha256
  if($packetPin.Bytes-ne$verification.packetBytes){Stop-SourceFixtureStageV1 'CAPSULE_RESULT_LENGTH'}
  $packet=$utf8.GetString((Read-SourceFixtureStageBytesV1 $packetPin))|ConvertFrom-Json
  if($packet.schemaVersion-cne'stephanos.source-fixture-verified-objects.v1'-or$packet.head-cne$expectedHead-or$packet.tree-cne$verification.tree-or$packet.objectCount-ne$packet.objects.Count-or$packet.objectCount-gt16385-or$packet.sourceBytes-ne$sourceBytes-or$packet.sourceBytes+$packet.rawObjectBytes-gt134217728-or$packet.sourceBytes+$packet.compressedObjectBytes-gt134217728-or$packet.sourceBytes+$packet.compressedObjectBytes+$verification.packetBytes+1048576-gt134217728){Stop-SourceFixtureStageV1 'OBJECT_INVENTORY_UNPROVEN'}
  $privateGit=[IO.Path]::Combine($script:SFCStageRepositoryV1,'.git');Initialize-SourceFixtureStageGitMetadataV1 $stage $privateGit $expectedHead 'STAGED'
  foreach($object in $packet.objects){
   if($object.sha-cnotmatch'^[a-f0-9]{40}$'-or$object.type-cnotin@('commit','tree','blob')){Stop-SourceFixtureStageV1 'OBJECT_NAME_UNPROVEN'}
   $compressed=[Convert]::FromBase64String($object.compressedBase64);if((Get-SourceFixtureStageHashV1 $compressed)-cne$object.compressedSha256){Stop-SourceFixtureStageV1 'OBJECT_BYTES_UNPROVEN'}
   $null=Write-SourceFixtureStageFileV1 $stage ([IO.Path]::Combine($privateGit,'objects',$object.sha.Substring(0,2),$object.sha.Substring(2))) $compressed
  }
  $script:SFCStageReaderGitV1=$privateGit;$script:SFCStageGitObjectsV1=[IO.Path]::Combine($privateGit,'objects');$null=Invoke-SourceFixtureStageOwnedV1 'GIT_INDEX'
  $indexPin=Add-SourceFixtureStageFilePinV1 $transport $script:SFCStageIndexV1 2097152
  $null=Write-SourceFixtureStageFileV1 $stage ([IO.Path]::Combine($privateGit,'index')) (Read-SourceFixtureStageBytesV1 $indexPin)
  [long]$storageBytes=0;foreach($row in $stage.Files){$storageBytes+=$row.Bytes};$storageBytes+=$packetPin.Bytes+$indexPin.Bytes
  if($storageBytes-gt402653184){Stop-SourceFixtureStageV1 'STORAGE_BOUND'}
  Assert-SourceFixtureStageStateV1 $transport;Assert-SourceFixtureStageStateV1 $stage;Assert-SourceFixtureStageStateV1 $tool;Assert-SourceFixtureStageStateV1 $nodeState
  Push-Location $script:SFCStageRepositoryV1
  try{
   $preparationReceipt=& ([IO.Path]::Combine($script:SFCStageRepositoryV1,'scripts','windows','prepare-sovereign-source-fixture-python-v1.ps1'))
   $preparation=$preparationReceipt|ConvertFrom-Json
   if($preparation.schemaVersion-cne'stephanos.source-fixture-python-cache.v1'-or$preparation.status-cnotin@('EXISTING_CACHE_VALIDATED','TEST_ONLY_CACHE_PREPARED')-or$preparation.runtimeQualificationGranted-ne$false){Stop-SourceFixtureStageV1 'PYTHON_PREPARATION_UNPROVEN'}
   [Console]::WriteLine($preparationReceipt)
   $outerReceipt=& ([IO.Path]::Combine($script:SFCStageRepositoryV1,'scripts','windows','run-sovereign-core-source-fixtures-ci-v1.ps1'))
   $receipt=$outerReceipt|ConvertFrom-Json
   if($receipt.schemaVersion-cne'stephanos.core-source-ci-build.v1'-or$receipt.sourceHead-cne$expectedHead-or$receipt.actualFixedChildTerminal-ne$true-or$receipt.compilerDescendantsExited-ne$true){Stop-SourceFixtureStageV1 'CANONICAL_TERMINAL_UNPROVEN'}
   [Console]::WriteLine($outerReceipt)
  }finally{Pop-Location}
  Assert-BuildDescendantsExited
  Assert-SourceFixtureStageNamespaceV1 $stage $privateGit
  foreach($state in @($transport,$stage,$tool,$nodeState)){Assert-SourceFixtureStageStateV1 $state}
  [ordered]@{schemaVersion='stephanos.source-fixture-stage.v1';status='COMPLETE';head=$expectedHead;tree=$packet.tree;trackedFiles=$parsed.rows.Count;trackedBytes=$sourceBytes;gitObjects=$packet.objectCount;verifiedCapsuleSha256=$packetPin.Sha256;transportFiles=$gitTransport.Files;transportBytes=$gitTransport.Bytes;transportPackPairs=$gitTransport.PackPairs;transportManifestSha256=$gitTransport.ManifestSha256;gitImageSha256=$gitPin.Sha256;nodeImageSha256=$nodePin.Sha256;queryAdapterSha256=(Get-SourceFixtureStageHashV1 $utf8.GetBytes($jobScript));queryMemoryScope=$script:SFCStageLastQueryLimitsV1.scope;queryMemoryBytes=$script:SFCStageLastQueryLimitsV1.jobMemoryBytes;queryRetainedBytes=$script:SFCStageLastQueryLimitsV1.outputRetainedBytes;stagingBytes=$storageBytes;allTrackedBytesPinnedThroughTerminal=$true;knownJobsTerminal=$true;stageRetainedForEvidence=$true;sourceOnly=$true;installed=$false;runtimeQualificationGranted=$false}|ConvertTo-Json -Compress
  $complete=$true
 }finally{
  if($complete){foreach($state in @($transport,$stage,$tool,$nodeState)){Close-SourceFixtureStageStateV1 $state}}
  else{foreach($state in @($transport,$stage,$tool,$nodeState)){if($null-ne$state){$script:SFCStageRetainedV1.Add($state)}}}
  # Evidence is never recursively deleted here. On UNKNOWN all pins remain
  # rooted until this dedicated source-fixture process exits.
 }
}
if($MyInvocation.InvocationName-ne'.'){Invoke-SourceFixtureStageV1}
