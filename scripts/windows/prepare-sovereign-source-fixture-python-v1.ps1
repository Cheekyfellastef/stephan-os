# TEST_ONLY fixture dependency. Dot sourcing is read-only and never provisions.
param()
$script:SFPyHomeV1=$PSScriptRoot
$script:SFPyNativeV1=$null
function SFPy-Deny([string]$code){throw ('SOURCE_FIXTURE_PYTHON_'+$code)}
function SFPy-Native {
 if($null-ne$script:SFPyNativeV1){return $script:SFPyNativeV1}
 if([IntPtr]::Size-ne8-or$PSVersionTable.PSEdition-ne'Desktop'){SFPy-Deny 'WINPS_X64_REQUIRED'}
 $assembly=[AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('StephanosSourceFixturePythonPins_'+[Guid]::NewGuid().ToString('N')),[Reflection.Emit.AssemblyBuilderAccess]::Run)
 $type=$assembly.DefineDynamicModule('Native').DefineType('SourceFixturePythonPins','Public,Abstract,Sealed')
 foreach($row in @(
  @('CreateFileW','kernel32.dll',[IntPtr],@([string],[uint32],[uint32],[IntPtr],[uint32],[uint32],[IntPtr])),
  @('CreateDirectoryW','kernel32.dll',[bool],@([string],[IntPtr])),
  @('MoveFileExW','kernel32.dll',[bool],@([string],[string],[uint32])),
  @('GetFileInformationByHandle','kernel32.dll',[bool],@([IntPtr],[IntPtr])),
  @('GetFinalPathNameByHandleW','kernel32.dll',[uint32],@([IntPtr],[Text.StringBuilder],[uint32],[uint32])),
  @('GetSecurityInfo','advapi32.dll',[uint32],@([IntPtr],[int],[uint32],[IntPtr],[IntPtr],[IntPtr],[IntPtr],[IntPtr])),
  @('GetSecurityDescriptorLength','advapi32.dll',[uint32],@([IntPtr])),
  @('GetCurrentProcessId','kernel32.dll',[uint32],@()),
  @('GetProcessId','kernel32.dll',[uint32],@([IntPtr])),
  @('OpenProcess','kernel32.dll',[IntPtr],@([uint32],[bool],[uint32])),
  @('GetProcessTimes','kernel32.dll',[bool],@([IntPtr],[IntPtr],[IntPtr],[IntPtr],[IntPtr])),
  @('WaitForSingleObject','kernel32.dll',[uint32],@([IntPtr],[uint32])),
  @('LocalFree','kernel32.dll',[IntPtr],@([IntPtr])),
  @('CloseHandle','kernel32.dll',[bool],@([IntPtr]))
 )){
  $method=$type.DefinePInvokeMethod($row[0],('C:\Windows\System32\'+$row[1]),$row[0],[Reflection.MethodAttributes]'Public,Static,PinvokeImpl',[Reflection.CallingConventions]::Standard,$row[2],[type[]]$row[3],[Runtime.InteropServices.CallingConvention]::Winapi,[Runtime.InteropServices.CharSet]::Unicode)
  $method.SetImplementationFlags($method.GetMethodImplementationFlags()-bor[Reflection.MethodImplAttributes]::PreserveSig)
 }
 $script:SFPyNativeV1=$type.CreateType();return $script:SFPyNativeV1
}
function SFPy-Sid {
 $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
 try{if($identity.ImpersonationLevel-ne[Security.Principal.TokenImpersonationLevel]::None-or$identity.User.Value-cnotmatch'^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'){SFPy-Deny 'RUNNER_IDENTITY_UNPROVEN'};return $identity.User.Value}finally{$identity.Dispose()}
}
function New-SovereignSourceFixturePythonAclDiagnosticV1 {
 param($Descriptor,[string]$RunnerSid,[string]$Role,$Context,[string]$DenialCode,$Ace)
 $row=[ordered]@{schemaVersion='stephanos.source-fixture-python-acl-diagnostic.v1';status='UNKNOWN';phase='UNKNOWN';role='UNKNOWN';objectCategory='UNKNOWN';subpredicate='UNKNOWN';ownerClass='UNKNOWN';descriptorBytes='UNKNOWN';controlFlags='UNKNOWN';daclPresent='UNKNOWN';daclNull='UNKNOWN';daclProtected='UNKNOWN';daclCount='UNKNOWN';forbiddenMask='UNKNOWN';accessMask='UNKNOWN';sourceOnly=$true;runtimeQualificationGranted=$false}
 try{
  if($null-ne$Descriptor-and$Descriptor-isnot[Security.AccessControl.RawSecurityDescriptor]){throw 'DIAGNOSTIC_DESCRIPTOR_SHAPE'}
  if($Role-cin@('ancestor','source','cache')){$row.role=$Role}
  if($null-ne$Context){
   if($Context.Phase-is[string]-and$Context.Phase-cin@('SOURCE_CAPTURE','SOURCE_REVALIDATE','CACHE_ROOT','CACHE_PARENT','CACHE_STAGE','CACHE_READ','CACHE_REVALIDATE')){$row.phase=$Context.Phase}
   if($Context.ObjectCategory-is[string]-and$Context.ObjectCategory-cin@('SOURCE_VOLUME_ROOT','SOURCE_ANCESTOR','CANONICAL_MODULE','CANONICAL_MANIFEST','CACHE_VOLUME_ROOT','CACHE_ANCESTOR','CACHE_TEMP','CACHE_STAGE_DIRECTORY','CACHE_PUBLISHED_DIRECTORY','CACHE_MEMBER')){$row.objectCategory=$Context.ObjectCategory}
  }
  $trusted=@('S-1-5-18','S-1-5-32-544','S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464',$RunnerSid)
  if($null-ne$Descriptor){
   $row.descriptorBytes=$Descriptor.BinaryLength;$row.controlFlags=[int]$Descriptor.ControlFlags
   $row.daclPresent=($Descriptor.ControlFlags-band[Security.AccessControl.ControlFlags]::DiscretionaryAclPresent)-ne0
   $row.daclProtected=($Descriptor.ControlFlags-band[Security.AccessControl.ControlFlags]::DiscretionaryAclProtected)-ne0
   $row.daclNull=$null-eq$Descriptor.DiscretionaryAcl
   if(-not$row.daclNull){$row.daclCount=$Descriptor.DiscretionaryAcl.Count}
   $row.ownerClass=if($null-eq$Descriptor.Owner){'ABSENT'}elseif($Descriptor.Owner.Value-ceq'S-1-5-18'){'SYSTEM'}elseif($Descriptor.Owner.Value-ceq'S-1-5-32-544'){'BUILTIN_ADMINISTRATORS'}elseif($Descriptor.Owner.Value-ceq$trusted[2]){'TRUSTED_INSTALLER'}elseif($Descriptor.Owner.Value-ceq$RunnerSid){'RUNNER'}else{'OTHER'}
  }
  if($Role-cin@('ancestor','source','cache')){$row.forbiddenMask=if($Role-ceq'ancestor'){0x500d0150}else{0x500d0156}}
  if($null-ne$Ace-and$Ace-is[Security.AccessControl.CommonAce]){$row.accessMask=$Ace.AccessMask}
  switch -CaseSensitive ($DenialCode){
   'ACL_RUNNER_UNPROVEN'{$row.subpredicate='RUNNER_IDENTITY_UNPROVEN'}
   'ACL_UNPROVEN'{
    $row.subpredicate=if($null-eq$Descriptor){'DESCRIPTOR_NULL'}elseif($Descriptor.BinaryLength-gt65536){'DESCRIPTOR_OVERBOUND'}elseif($null-eq$Descriptor.Owner){'OWNER_ABSENT'}elseif($Descriptor.Owner.Value-cnotin$trusted){'OWNER_UNTRUSTED'}elseif(-not$row.daclPresent){'DACL_ABSENT'}elseif($row.daclNull){'DACL_NULL'}elseif($Descriptor.DiscretionaryAcl.Count-eq0){'DACL_EMPTY'}else{'UNKNOWN'}
   }
   'CACHE_ACL_OWNER_OR_PROTECTION'{$row.subpredicate=if($Descriptor.Owner.Value-cne$RunnerSid){'CACHE_OWNER_NOT_RUNNER'}elseif(-not$row.daclProtected){'CACHE_DACL_UNPROTECTED'}else{'UNKNOWN'}}
   'ACL_UNSUPPORTED'{$row.subpredicate=if($Ace-isnot[Security.AccessControl.CommonAce]){'ACE_TYPE_UNSUPPORTED'}elseif($Ace.IsCallback){'ACE_CALLBACK_UNSUPPORTED'}elseif(([int]$Ace.AceFlags-band(-bnot0x1f))-ne0){'ACE_FLAGS_UNSUPPORTED'}elseif($null-eq$Ace.SecurityIdentifier){'ACE_IDENTITY_ABSENT'}elseif($Ace.AceQualifier-cnotin@([Security.AccessControl.AceQualifier]::AccessAllowed,[Security.AccessControl.AceQualifier]::AccessDenied)){'ACE_QUALIFIER_UNSUPPORTED'}else{'UNKNOWN'}}
   'ACL_FOREIGN_WRITER'{$row.subpredicate='FOREIGN_WRITE_ALLOW'}
  }
  $row.status='OBSERVED'
 }catch{$row.status='UNKNOWN';$row.subpredicate='UNKNOWN'}
 return [pscustomobject]$row
}
function SFPy-WriteAclDiagnostic($Descriptor,[string]$RunnerSid,[string]$Role,$Context,[string]$DenialCode,$Ace){
 try{
  $row=New-SovereignSourceFixturePythonAclDiagnosticV1 $Descriptor $RunnerSid $Role $Context $DenialCode $Ace
  [Console]::Error.WriteLine(('SOURCE_FIXTURE_PYTHON_ACL_DIAGNOSTIC '+($row|ConvertTo-Json -Depth 3 -Compress)))
 }catch{try{[Console]::Error.WriteLine('SOURCE_FIXTURE_PYTHON_ACL_DIAGNOSTIC {"status":"UNKNOWN","sourceOnly":true,"runtimeQualificationGranted":false}')}catch{}}
}
function SFPy-AclContext($state,[string]$path,[string]$role,[bool]$revalidate=$false){
 try{
  if($state.Domain-cnotin@('SOURCE','CACHE')){throw 'DIAGNOSTIC_DOMAIN_UNKNOWN'}
  $phase=$state.Phase;$source=$state.Domain-ceq'SOURCE';$category='UNKNOWN'
  if($revalidate){$phase=if($source){'SOURCE_REVALIDATE'}else{'CACHE_REVALIDATE'}}
  if($path.TrimEnd('\')-ieq[IO.Path]::GetPathRoot($path).TrimEnd('\')){$category=if($source){'SOURCE_VOLUME_ROOT'}else{'CACHE_VOLUME_ROOT'}}
  elseif($source){$category=if($role-ceq'ancestor'){'SOURCE_ANCESTOR'}elseif($path-ieq(Join-Path $script:SFPyHomeV1 'starfield-native-build\pinned_python_runtime.ps1')){'CANONICAL_MODULE'}elseif($path-ieq(Join-Path $script:SFPyHomeV1 'starfield-native-build\python_runtime_v1.json')){'CANONICAL_MANIFEST'}else{'UNKNOWN'}}
  elseif($role-ceq'ancestor'){$category=if($path.TrimEnd('\')-ieq$state.Root.TrimEnd('\')-and$state.Phase-cin@('CACHE_ROOT','CACHE_PARENT')){'CACHE_TEMP'}else{'CACHE_ANCESTOR'}}
  elseif($role-ceq'cache'){$category=if($path.TrimEnd('\')-ine$state.Root.TrimEnd('\')){'CACHE_MEMBER'}elseif([IO.Path]::GetFileName($path)-cmatch'^StephanosSourceFixturePython-3\.14\.10-v1\.staging-[a-f0-9]{32}$'){'CACHE_STAGE_DIRECTORY'}else{'CACHE_PUBLISHED_DIRECTORY'}}
  return [pscustomobject]@{Phase=$phase;ObjectCategory=$category}
 }catch{return [pscustomobject]@{Phase='UNKNOWN';ObjectCategory='UNKNOWN'}}
}
function Assert-SovereignSourceFixturePythonDescriptorV1 {
 param([Security.AccessControl.RawSecurityDescriptor]$Descriptor,[string]$RunnerSid,[ValidateSet('ancestor','source','cache')][string]$Role,$DiagnosticContext)
 if($RunnerSid-cnotmatch'^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'){SFPy-WriteAclDiagnostic $Descriptor $RunnerSid $Role $DiagnosticContext 'ACL_RUNNER_UNPROVEN' $null;SFPy-Deny 'ACL_RUNNER_UNPROVEN'}
 $trusted=@('S-1-5-18','S-1-5-32-544','S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464',$RunnerSid)
 if($null-eq$Descriptor-or$Descriptor.BinaryLength-gt65536-or$null-eq$Descriptor.Owner-or$Descriptor.Owner.Value-cnotin$trusted-or($Descriptor.ControlFlags-band[Security.AccessControl.ControlFlags]::DiscretionaryAclPresent)-eq0-or$null-eq$Descriptor.DiscretionaryAcl-or$Descriptor.DiscretionaryAcl.Count-eq0){SFPy-WriteAclDiagnostic $Descriptor $RunnerSid $Role $DiagnosticContext 'ACL_UNPROVEN' $null;SFPy-Deny 'ACL_UNPROVEN'}
 if($Role-ceq'cache'-and($Descriptor.Owner.Value-cne$RunnerSid-or($Descriptor.ControlFlags-band[Security.AccessControl.ControlFlags]::DiscretionaryAclProtected)-eq0)){SFPy-WriteAclDiagnostic $Descriptor $RunnerSid $Role $DiagnosticContext 'CACHE_ACL_OWNER_OR_PROTECTION' $null;SFPy-Deny 'CACHE_ACL_OWNER_OR_PROTECTION'}
 $forbidden=if($Role-ceq'ancestor'){0x500d0150}else{0x500d0156}
 foreach($ace in $Descriptor.DiscretionaryAcl){
  if($ace-isnot[Security.AccessControl.CommonAce]-or$ace.IsCallback-or([int]$ace.AceFlags-band(-bnot0x1f))-ne0-or$null-eq$ace.SecurityIdentifier-or$ace.AceQualifier-cnotin@([Security.AccessControl.AceQualifier]::AccessAllowed,[Security.AccessControl.AceQualifier]::AccessDenied)){SFPy-WriteAclDiagnostic $Descriptor $RunnerSid $Role $DiagnosticContext 'ACL_UNSUPPORTED' $ace;SFPy-Deny 'ACL_UNSUPPORTED'}
  if($Role-cne'cache'-and([int]$ace.AceFlags-band[int][Security.AccessControl.AceFlags]::InheritOnly)-ne0){continue}
  if($ace.AceQualifier-eq[Security.AccessControl.AceQualifier]::AccessAllowed-and($ace.AccessMask-band$forbidden)-ne0-and$ace.SecurityIdentifier.Value-cnotin$trusted){SFPy-WriteAclDiagnostic $Descriptor $RunnerSid $Role $DiagnosticContext 'ACL_FOREIGN_WRITER' $ace;SFPy-Deny 'ACL_FOREIGN_WRITER'}
 }
}
function SFPy-CheckAcl($native,[IntPtr]$handle,[string]$sid,[string]$role,$diagnostic){
 $output=[Runtime.InteropServices.Marshal]::AllocHGlobal(8);$descriptor=[IntPtr]::Zero
 try{
  [Runtime.InteropServices.Marshal]::WriteIntPtr($output,[IntPtr]::Zero)
  if($native::GetSecurityInfo($handle,1,5,[IntPtr]::Zero,[IntPtr]::Zero,[IntPtr]::Zero,[IntPtr]::Zero,$output)-ne0){SFPy-Deny 'SECURITY_READ'}
  $descriptor=[Runtime.InteropServices.Marshal]::ReadIntPtr($output);if($descriptor-eq[IntPtr]::Zero){SFPy-Deny 'SECURITY_MISSING'}
  $length=$native::GetSecurityDescriptorLength($descriptor);if($length-lt20-or$length-gt65536){SFPy-Deny 'SECURITY_BOUND'}
  $bytes=[byte[]]::new($length);[Runtime.InteropServices.Marshal]::Copy($descriptor,$bytes,0,$length)
  Assert-SovereignSourceFixturePythonDescriptorV1 ([Security.AccessControl.RawSecurityDescriptor]::new($bytes,0)) $sid $role $diagnostic
 }finally{if($descriptor-ne[IntPtr]::Zero){[void]$native::LocalFree($descriptor)};[Runtime.InteropServices.Marshal]::FreeHGlobal($output)}
}
function New-SovereignSourceFixturePythonObjectDiagnosticV1 {
 param($Information,$ExpectedDirectory,$Context)
 $row=[ordered]@{schemaVersion='stephanos.source-fixture-python-object-diagnostic.v1';status='UNKNOWN';phase='UNKNOWN';stateRole='UNKNOWN';objectCategory='UNKNOWN';ancestorOrdinal='UNKNOWN';expectedDirectory='UNKNOWN';actualDirectory='UNKNOWN';reparse='UNKNOWN';linkClass='UNKNOWN';subpredicate='UNKNOWN';sourceOnly=$true;runtimeQualificationGranted=$false}
 try{
  if($Information-isnot[byte[]]-or$Information.Length-ne52-or$ExpectedDirectory-isnot[bool]){throw 'DIAGNOSTIC_BUFFER_SHAPE'}
  $attrs=[BitConverter]::ToUInt32($Information,0);$links=[BitConverter]::ToUInt32($Information,40)
  $row.expectedDirectory=$ExpectedDirectory;$row.actualDirectory=($attrs-band0x10)-ne0;$row.reparse=($attrs-band0x400)-ne0
  $row.linkClass=if($links-eq0){'ZERO'}elseif($links-eq1){'ONE'}else{'MULTIPLE'}
  if($null-ne$Context){
   foreach($spec in @(
    @('Phase','phase',@('CAPTURE','WRITE','REVALIDATE','NAMESPACE','UNKNOWN')),
    @('StateRole','stateRole',@('TRANSPORT','STAGE','OS_TOOL','FIXTURE_NODE','SOURCE','CACHE','UNKNOWN')),
    @('ObjectCategory','objectCategory',@('VOLUME_ROOT','ANCESTOR','STATE_ROOT','DIRECTORY','FILE','UNKNOWN'))
   )){
    $property=$Context.PSObject.Properties[$spec[0]]
    if($null-ne$property-and$property.Name-ceq$spec[0]-and$property.MemberType-eq[Management.Automation.PSMemberTypes]::NoteProperty-and$property.Value-is[string]-and$property.Value-cin$spec[2]){$row[$spec[1]]=$property.Value}
   }
   $property=$Context.PSObject.Properties['AncestorOrdinal']
   if($null-ne$property-and$property.Name-ceq'AncestorOrdinal'-and$property.MemberType-eq[Management.Automation.PSMemberTypes]::NoteProperty-and($property.Value-is[int]-or$property.Value-is[long])-and$property.Value-ge0-and$property.Value-le32){$row.ancestorOrdinal=[int]$property.Value}
  }
  $row.subpredicate=if($row.reparse){'REPARSE_POINT'}elseif($row.actualDirectory-ne$ExpectedDirectory){'DIRECTORY_TYPE_MISMATCH'}elseif(-not$ExpectedDirectory-and$links-ne1){'FILE_LINK_COUNT_NOT_ONE'}else{'UNKNOWN'}
  $row.status='OBSERVED'
 }catch{$row.status='UNKNOWN';$row.subpredicate='UNKNOWN'}
 return [pscustomobject]$row
}
function SFPy-WriteObjectDiagnostic([IntPtr]$Information,[bool]$ExpectedDirectory,$Context){
 try{
  $bytes=[byte[]]::new(52);[Runtime.InteropServices.Marshal]::Copy($Information,$bytes,0,52)
  $row=New-SovereignSourceFixturePythonObjectDiagnosticV1 $bytes $ExpectedDirectory $Context
  [Console]::Error.WriteLine(('SOURCE_FIXTURE_PYTHON_OBJECT_DIAGNOSTIC '+($row|ConvertTo-Json -Depth 3 -Compress)))
 }catch{try{[Console]::Error.WriteLine('SOURCE_FIXTURE_PYTHON_OBJECT_DIAGNOSTIC {"schemaVersion":"stephanos.source-fixture-python-object-diagnostic.v1","status":"UNKNOWN","sourceOnly":true,"runtimeQualificationGranted":false}')}catch{}}
}
function SFPy-Identity($native,[IntPtr]$handle,[string]$path,[bool]$directory,$DiagnosticContext=$null){
 $memory=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
 try{
  if(-not$native::GetFileInformationByHandle($handle,$memory)){SFPy-Deny 'OBJECT_INFO'}
  $attrs=[Runtime.InteropServices.Marshal]::ReadInt32($memory,0)
  if(($attrs-band0x400)-ne0-or(($attrs-band0x10)-ne0)-ne$directory-or(-not$directory-and[Runtime.InteropServices.Marshal]::ReadInt32($memory,40)-ne1)){SFPy-WriteObjectDiagnostic $memory $directory $DiagnosticContext;SFPy-Deny 'OBJECT_TYPE_REPARSE_OR_LINK'}
  $final=[Text.StringBuilder]::new(32768);$count=$native::GetFinalPathNameByHandleW($handle,$final,32768,0)
  if($count-le0-or$count-ge32768-or$final.ToString().TrimEnd('\')-ine('\\?\'+[IO.Path]::GetFullPath($path).TrimEnd('\'))){SFPy-Deny 'PHYSICAL_PATH'}
  return @([Runtime.InteropServices.Marshal]::ReadInt32($memory,28),[Runtime.InteropServices.Marshal]::ReadInt32($memory,44),[Runtime.InteropServices.Marshal]::ReadInt32($memory,48))-join':'
 }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($memory)}
}
function SFPy-Hash($stream){$stream.Position=0;$hash=[Security.Cryptography.SHA256]::Create();try{return([BitConverter]::ToString($hash.ComputeHash($stream))).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose();$stream.Position=0}}
function SFPy-NewState([string]$root,[string]$sid,[string]$phase='UNKNOWN',[string]$domain='UNKNOWN'){return [pscustomobject]@{Root=$root;Sid=$sid;Phase=$phase;Domain=$domain;Native=(SFPy-Native);Directories=[Collections.Generic.List[object]]::new();Keys=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);Files=[Collections.Generic.List[object]]::new();Closed=$false}}
function SFPy-PinDirectory($state,[string]$path,[string]$role){
 $path=[IO.Path]::GetFullPath($path);if(-not$state.Keys.Add($path)){return}
 $native=$state.Native;$handle=$native::CreateFileW($path,2147614720,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
 if($handle-eq[IntPtr]::Zero-or$handle-eq[IntPtr]::new(-1)){SFPy-Deny 'DIRECTORY_PIN'}
 try{$identity=SFPy-Identity $native $handle $path $true;SFPy-CheckAcl $native $handle $state.Sid $role (SFPy-AclContext $state $path $role);$state.Directories.Add([pscustomobject]@{Handle=$handle;Path=$path;Identity=$identity;Role=$role});$handle=[IntPtr]::Zero}finally{if($handle-ne[IntPtr]::Zero){[void]$native::CloseHandle($handle)}}
}
function SFPy-PinParents($state,[string]$path){$parents=[Collections.Generic.Stack[string]]::new();for($part=[IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($path));$part;$part=[IO.Path]::GetDirectoryName($part)){$parents.Push($part)};while($parents.Count){SFPy-PinDirectory $state $parents.Pop() 'ancestor'}}
function SFPy-PinFile($state,[string]$path,[long]$length,[string]$hash,[string]$role){
 SFPy-PinParents $state $path;$native=$state.Native;$handle=$native::CreateFileW($path,2147614720,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
 if($handle-eq[IntPtr]::Zero-or$handle-eq[IntPtr]::new(-1)){SFPy-Deny 'FILE_PIN'}
 $safe=$stream=$null
 try{
  $identity=SFPy-Identity $native $handle $path $false;SFPy-CheckAcl $native $handle $state.Sid $role (SFPy-AclContext $state $path $role)
  $safe=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($handle,$true);$stream=[IO.FileStream]::new($safe,[IO.FileAccess]::Read)
  if($stream.Length-lt1-or$stream.Length-gt16777216-or($length-gt0-and$stream.Length-ne$length)){SFPy-Deny 'FILE_LENGTH'}
  $actual=SFPy-Hash $stream;if($hash-and$actual-cne$hash){SFPy-Deny 'FILE_HASH'}
  $row=[pscustomobject]@{Name=[IO.Path]::GetFileName($path);Path=$path;Handle=$handle;Stream=$stream;Identity=$identity;Bytes=$stream.Length;Sha256=$actual;Role=$role};$state.Files.Add($row);$handle=[IntPtr]::Zero;$stream=$safe=$null;return $row
 }finally{if($null-ne$stream){$stream.Dispose()}elseif($null-ne$safe){$safe.Dispose()}elseif($handle-ne[IntPtr]::Zero){[void]$native::CloseHandle($handle)}}
}
function SFPy-Close($state){if($null-eq$state-or$state.Closed){return};foreach($file in $state.Files){$file.Stream.Dispose()};for($i=$state.Directories.Count-1;$i-ge0;$i--){[void]$state.Native::CloseHandle($state.Directories[$i].Handle)};$state.Closed=$true}
function SFPy-AssertState($state){
 if($state.Closed){SFPy-Deny 'CAPTURE_CLOSED'}
 foreach($directory in $state.Directories){if((SFPy-Identity $state.Native $directory.Handle $directory.Path $true)-cne$directory.Identity){SFPy-Deny 'DIRECTORY_IDENTITY_CHANGED'};SFPy-CheckAcl $state.Native $directory.Handle $state.Sid $directory.Role (SFPy-AclContext $state $directory.Path $directory.Role $true)}
 foreach($file in $state.Files){if((SFPy-Identity $state.Native $file.Handle $file.Path $false)-cne$file.Identity-or$file.Stream.Length-ne$file.Bytes-or(SFPy-Hash $file.Stream)-cne$file.Sha256){SFPy-Deny 'FILE_CHANGED'};SFPy-CheckAcl $state.Native $file.Handle $state.Sid $file.Role (SFPy-AclContext $state $file.Path $file.Role $true)}
}
function Get-SovereignSourceFixturePythonCacheRootV1 {
 $sid=SFPy-Sid;$local=[Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
 if($local-cnotmatch'^[A-Za-z]:\\'-or$local.Substring(2).Contains(':')){SFPy-Deny 'LOCAL_APPDATA_UNPROVEN'}
 $temp=[IO.Path]::GetFullPath((Join-Path $local 'Temp'));$state=SFPy-NewState $temp $sid 'CACHE_ROOT' 'CACHE'
 try{SFPy-PinParents $state (Join-Path $temp 'boundary');return [IO.Path]::Combine($temp,'StephanosSourceFixturePython-3.14.10-v1')}finally{SFPy-Close $state}
}
function SFPy-LoadContext {
 $sid=SFPy-Sid;$state=SFPy-NewState $script:SFPyHomeV1 $sid 'SOURCE_CAPTURE' 'SOURCE';$self=[IntPtr]::Zero
 try{
  $modulePin=SFPy-PinFile $state (Join-Path $script:SFPyHomeV1 'starfield-native-build\pinned_python_runtime.ps1') 0 '2bb909987d68cccf31ad026e9c56369199b0a2b987c9e22da0f5c66fbc7ac25b' 'source'
  $manifestPin=SFPy-PinFile $state (Join-Path $script:SFPyHomeV1 'starfield-native-build\python_runtime_v1.json') 6022 'cd4d94e5bbb28e644113013617363541d957bd50c403ca37ed4b56fe42ef8e92' 'source'
  function Read-SFPyBytes($pin){$bytes=[byte[]]::new([int]$pin.Bytes);$pin.Stream.Position=0;$offset=0;while($offset-lt$bytes.Length){$count=$pin.Stream.Read($bytes,$offset,$bytes.Length-$offset);if($count-le0){SFPy-Deny 'SOURCE_CAPTURE_READ'};$offset+=$count};$pin.Stream.Position=0;return ,$bytes}
  $utf8=[Text.UTF8Encoding]::new($false,$true);$text=$utf8.GetString((Read-SFPyBytes $modulePin));$json=$utf8.GetString((Read-SFPyBytes $manifestPin));$manifest=$json|ConvertFrom-Json
  $module=New-Module -Name ('SourceFixturePythonCanonical_'+[Guid]::NewGuid().ToString('N')) -ScriptBlock ([scriptblock]::Create($text+"`nExport-ModuleMember -Function @()"))
  & $module {param($m) Assert-RuntimeManifest $m} $manifest
  $native=$state.Native;$self=$native::OpenProcess(0x101000,$false,$native::GetCurrentProcessId())
  if($self-eq[IntPtr]::Zero){SFPy-Deny 'SELF_HANDLE_UNPROVEN'}
  $times=[Runtime.InteropServices.Marshal]::AllocHGlobal(32)
  try{if(-not$native::GetProcessTimes($self,$times,[IntPtr]::Add($times,8),[IntPtr]::Add($times,16),[IntPtr]::Add($times,24))){SFPy-Deny 'SELF_BIRTH_UNPROVEN'};$birth=[Runtime.InteropServices.Marshal]::ReadInt64($times)}finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($times)}
  $clock=[Diagnostics.Stopwatch]::StartNew()
  $alive={
   $times=[Runtime.InteropServices.Marshal]::AllocHGlobal(32)
   try{return $clock.ElapsedMilliseconds-lt1800000-and$native::GetProcessId($self)-eq$native::GetCurrentProcessId()-and$native::WaitForSingleObject($self,0)-eq258-and$native::GetProcessTimes($self,$times,[IntPtr]::Add($times,8),[IntPtr]::Add($times,16),[IntPtr]::Add($times,24))-and[Runtime.InteropServices.Marshal]::ReadInt64($times)-eq$birth}catch{return $false}finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($times)}
  }.GetNewClosure()
  if(-not(& $alive)){SFPy-Deny 'SELF_LIFETIME_UNPROVEN'}
  SFPy-AssertState $state
  return [pscustomobject]@{Sid=$sid;State=$state;Module=$module;Manifest=$manifest;ManifestJson=$json;ManifestSha256=$manifestPin.Sha256;Alive=$alive;SelfHandle=$self}
 }catch{SFPy-Close $state;if($self-ne[IntPtr]::Zero){[void]$state.Native::CloseHandle($self)};throw}
}
function SFPy-AssertContext($context){if(-not(& $context.Alive)){SFPy-Deny 'SELF_LIFETIME_UNKNOWN'};SFPy-AssertState $context.State}
function SFPy-CloseContext($context){if($null-eq$context){return};SFPy-Close $context.State;if($context.SelfHandle-ne[IntPtr]::Zero){[void]$context.State.Native::CloseHandle($context.SelfHandle);$context.SelfHandle=[IntPtr]::Zero}}
function SFPy-Namespace([string]$root,$manifest){
 $expected=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal);foreach($row in $manifest.files){[void]$expected.Add($row.name)}
 $seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);$enumerator=[IO.Directory]::EnumerateFileSystemEntries($root).GetEnumerator();$count=0
 try{while($enumerator.MoveNext()){if(++$count-gt37){SFPy-Deny 'NAMESPACE_EXTRA'};$name=[IO.Path]::GetFileName($enumerator.Current);if(-not$expected.Contains($name)-or-not$seen.Add($name)){SFPy-Deny 'NAMESPACE_MEMBER'}}}finally{if($enumerator-is[IDisposable]){$enumerator.Dispose()}}
 if($count-ne37){SFPy-Deny 'NAMESPACE_INCOMPLETE'}
}
function SFPy-Present([string]$path){try{$null=[IO.File]::GetAttributes($path);return $true}catch [IO.FileNotFoundException]{return $false}catch [IO.DirectoryNotFoundException]{return $false}catch{SFPy-Deny 'PRESENCE_UNKNOWN'}}
function SFPy-OpenCache($context,[string]$root){
 $fixed=Get-SovereignSourceFixturePythonCacheRootV1
 if($root-cne$fixed-and$root-cnotmatch('^'+[regex]::Escape($fixed)+'\.staging-[a-f0-9]{32}$')){SFPy-Deny 'CACHE_LOCATION'}
 $state=SFPy-NewState $root $context.Sid 'CACHE_READ' 'CACHE'
 try{SFPy-PinParents $state $root;SFPy-PinDirectory $state $root 'cache';SFPy-Namespace $root $context.Manifest;foreach($row in $context.Manifest.files){$null=SFPy-PinFile $state (Join-Path $root $row.name) $row.bytes $row.sha256 'cache'};SFPy-Namespace $root $context.Manifest;return $state}catch{SFPy-Close $state;throw}
}
function SFPy-AssertCanonical($context,$state){
 & $context.Module {param($s,$m)
  if($s.Closed-or-not$s.Sealed-or$s.Files.Count-ne37){Runtime-Deny}
  foreach($directory in $s.Directories){if((Runtime-Info $directory.Handle $true)-cne$directory.Identity){Runtime-Deny};Runtime-Path $directory.Handle $directory.Path;$managed=$directory.Path.TrimEnd('\')-ieq'C:\Program Files\Stephanos'-or$directory.Path.StartsWith('C:\Program Files\Stephanos\',[StringComparison]::OrdinalIgnoreCase);Runtime-CheckSecurity $directory.Handle $managed}
  foreach($file in $s.Files){if((Runtime-Info $file.Handle $false)-cne$file.Identity-or(Runtime-Hash $file.Stream)-cne$file.Hash){Runtime-Deny};Runtime-CheckSecurity $file.Handle $true}
  Assert-RuntimeNamespace $s $m
 } $state $context.Manifest
}
function Read-SovereignSourceFixturePythonCaptureV1 {
 $context=SFPy-LoadContext;$state=$null;$canonical=$false
 try{
  $fixed='C:\Program Files\Stephanos\BuildRuntimes\Python-3.14.10-amd64-v1'
  if(SFPy-Present $fixed){
   $canonical=$true;$state=& $context.Module {param($m,$continuation) New-FixedPythonRuntime 'source-fixture-read-v1' $m $continuation} $context.Manifest $context.Alive;$root=$fixed;$role='CANONICAL_READ_ONLY_PACKAGE'
  }else{$root=Get-SovereignSourceFixturePythonCacheRootV1;$state=SFPy-OpenCache $context $root;$role='TEST_ONLY_TEMP_PACKAGE'}
  $holder=[pscustomobject]@{Closed=$false};$files=@($context.Manifest.files|ForEach-Object{[pscustomobject]@{name=$_.name;path=(Join-Path $root $_.name);bytes=$_.bytes;sha256=$_.sha256}})
  $capture=[pscustomobject]@{root=$root;pythonImage=(Join-Path $root 'python.exe');version='3.14.10';role=$role;manifestJson=$context.ManifestJson;manifestSha256=$context.ManifestSha256;files=$files;sourceOnly=$true;qualification='UNQUALIFIED';installedRuntimeQualificationGranted=$false}
  $assert={if($holder.Closed){SFPy-Deny 'CAPTURE_CLOSED'};SFPy-AssertContext $context;if($canonical){SFPy-AssertCanonical $context $state}else{SFPy-AssertState $state;SFPy-Namespace $root $context.Manifest}}.GetNewClosure()
  $dispose={if($holder.Closed){return};& $assert;if($canonical){& $context.Module {param($s) Close-RuntimeCustody $s} $state}else{SFPy-Close $state};SFPy-CloseContext $context;$holder.Closed=$true}.GetNewClosure()
  $held=[pscustomobject]@{role='ACTUAL_RETAINED_READ_HANDLES_NOT_AUTHORITY'};$held|Add-Member ScriptMethod AssertStable $assert;$held|Add-Member ScriptMethod Dispose $dispose
  $capture|Add-Member NoteProperty heldPins $held;$capture|Add-Member ScriptMethod AssertStable $assert;$capture|Add-Member ScriptMethod Dispose $dispose
  & $assert;return $capture
 }catch{if($null-ne$state){if($canonical){& $context.Module {param($s) Close-RuntimeCustody $s} $state}else{SFPy-Close $state}};SFPy-CloseContext $context;throw}
}
function Assert-SovereignSourceFixturePythonZipInventoryV1($entries,$manifest){
 if(@($entries).Count-ne37){SFPy-Deny 'ZIP_COUNT'}
 $expected=@{};foreach($row in $manifest.files){$expected[$row.name]=$row};$seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
 foreach($entry in $entries){
  if(-not$expected.ContainsKey($entry.FullName)-or$entry.FullName-cne$expected[$entry.FullName].name-or$entry.Name-cne$entry.FullName-or-not$seen.Add($entry.FullName)-or$entry.Length-ne$expected[$entry.FullName].bytes-or$entry.CompressedLength-lt0-or$entry.CompressedLength-gt12619664-or([int64]$entry.ExternalAttributes-band0x410)-ne0-or(([int64]$entry.ExternalAttributes-shr16)-band0xf000)-notin@(0,0x8000)){SFPy-Deny 'ZIP_MEMBER'}
 }
}
function SFPy-Security([string]$sid){$security=[Security.AccessControl.DirectorySecurity]::new();$security.SetSecurityDescriptorSddlForm(('O:'+ $sid+'G:'+ $sid+'D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;'+$sid+')'));return ,$security.GetSecurityDescriptorBinaryForm()}
function SFPy-SecurityAttributes([byte[]]$bytes){$descriptor=[Runtime.InteropServices.Marshal]::AllocHGlobal($bytes.Length);$attributes=[Runtime.InteropServices.Marshal]::AllocHGlobal(24);[Runtime.InteropServices.Marshal]::Copy($bytes,0,$descriptor,$bytes.Length);[Runtime.InteropServices.Marshal]::Copy([byte[]]::new(24),0,$attributes,24);[Runtime.InteropServices.Marshal]::WriteInt32($attributes,0,24);[Runtime.InteropServices.Marshal]::WriteIntPtr($attributes,8,$descriptor);return [pscustomobject]@{Descriptor=$descriptor;Attributes=$attributes}}
function SFPy-FreeSecurity($security){[Runtime.InteropServices.Marshal]::FreeHGlobal($security.Attributes);[Runtime.InteropServices.Marshal]::FreeHGlobal($security.Descriptor)}
function SFPy-PrepareHostedCache {
 if($env:GITHUB_ACTIONS-cne'true'-or$env:RUNNER_ENVIRONMENT-cne'github-hosted'){SFPy-Deny 'HOSTED_PREPARATION_ONLY'}
 $context=SFPy-LoadContext;$parent=$stageState=$verified=$null;$zip=$memory=$null
 try{
  $root=Get-SovereignSourceFixturePythonCacheRootV1
  if(SFPy-Present $root){$verified=SFPy-OpenCache $context $root;SFPy-AssertState $verified;SFPy-AssertContext $context;return [ordered]@{schemaVersion='stephanos.source-fixture-python-cache.v1';root=$root;status='EXISTING_CACHE_VALIDATED';sourceOnly=$true;installed=$false;runtimeQualificationGranted=$false}}
  $stage=$root+'.staging-'+[Guid]::NewGuid().ToString('N');$parent=SFPy-NewState ([IO.Path]::GetDirectoryName($root)) $context.Sid 'CACHE_PARENT' 'CACHE';SFPy-PinParents $parent (Join-Path $parent.Root 'boundary')
  # The existing fixed archive reader enforces URL, no redirects/credentials,
  # 12,619,664 bytes, 45 seconds and the immutable PSF archive SHA256.
  $archive=& $context.Module {param($m,$continuation) Get-RuntimeArchive $m $continuation} $context.Manifest $context.Alive
  $native=$parent.Native;$security=SFPy-SecurityAttributes (SFPy-Security $context.Sid)
  try{if(-not$native::CreateDirectoryW($stage,$security.Attributes)){SFPy-Deny 'CREATE_ONLY_STAGE'}}finally{SFPy-FreeSecurity $security}
  $stageState=SFPy-NewState $stage $context.Sid 'CACHE_STAGE' 'CACHE';SFPy-PinParents $stageState $stage;SFPy-PinDirectory $stageState $stage 'cache'
  [void][Reflection.Assembly]::Load('System.IO.Compression, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089')
  $memory=[IO.MemoryStream]::new($archive,$false);$zip=[IO.Compression.ZipArchive]::new($memory,[IO.Compression.ZipArchiveMode]::Read,$true)
  Assert-SovereignSourceFixturePythonZipInventoryV1 $zip.Entries $context.Manifest
  foreach($entry in $zip.Entries){
   $expected=@($context.Manifest.files|Where-Object{$_.name-ceq$entry.FullName})[0];$inputStream=$entry.Open();$data=[IO.MemoryStream]::new()
   try{
    $buffer=[byte[]]::new(65536);while(($count=$inputStream.Read($buffer,0,$buffer.Length))-gt0){if($data.Length+$count-gt$expected.bytes){SFPy-Deny 'ZIP_EXPANDED_LENGTH'};$data.Write($buffer,0,$count)}
    if($data.Length-ne$expected.bytes-or(SFPy-Hash $data)-cne$expected.sha256){SFPy-Deny 'ZIP_CONTENT_HASH'}
    $security=SFPy-SecurityAttributes (SFPy-Security $context.Sid);$handle=[IntPtr]::Zero;$safe=$file=$null
    try{
     $path=Join-Path $stage $expected.name;$handle=$native::CreateFileW($path,3221356544,0,$security.Attributes,1,0x00200000,[IntPtr]::Zero)
     if($handle-eq[IntPtr]::Zero-or$handle-eq[IntPtr]::new(-1)){SFPy-Deny 'CREATE_ONLY_FILE'}
     $null=SFPy-Identity $native $handle $path $false;SFPy-CheckAcl $native $handle $context.Sid 'cache' (SFPy-AclContext $stageState $path 'cache');$safe=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($handle,$true);$file=[IO.FileStream]::new($safe,[IO.FileAccess]::Write);$data.Position=0;$data.CopyTo($file);$file.Flush($true)
    }finally{if($null-ne$file){$file.Dispose()}elseif($null-ne$safe){$safe.Dispose()}elseif($handle-ne[IntPtr]::Zero){[void]$native::CloseHandle($handle)};SFPy-FreeSecurity $security}
   }finally{$inputStream.Dispose();$data.Dispose()}
  }
  $verified=SFPy-OpenCache $context $stage;SFPy-AssertState $verified;SFPy-Close $verified;$verified=$null;SFPy-Close $stageState;$stageState=$null
  # Publish without replacement. A collision or partial existing cache is HOLD.
  if(-not$native::MoveFileExW($stage,$root,0)){SFPy-Deny 'CREATE_ONLY_PUBLICATION'}
  $verified=SFPy-OpenCache $context $root;SFPy-AssertState $verified;SFPy-AssertContext $context
  return [ordered]@{schemaVersion='stephanos.source-fixture-python-cache.v1';root=$root;status='TEST_ONLY_CACHE_PREPARED';files=37;manifestSha256=$context.ManifestSha256;sourceOnly=$true;installed=$false;runtimeQualificationGranted=$false}
 }finally{if($null-ne$zip){$zip.Dispose()};if($null-ne$memory){$memory.Dispose()};SFPy-Close $verified;SFPy-Close $stageState;SFPy-Close $parent;SFPy-CloseContext $context}
}
if($MyInvocation.InvocationName-ne'.'){
 if($args.Count-ne0){SFPy-Deny 'ZERO_ARGUMENTS_REQUIRED'}
 SFPy-PrepareHostedCache|ConvertTo-Json -Depth 4 -Compress
}
