# TEST_ONLY / UNQUALIFIED. Dot-sourcing defines a closed source-fixture reader.
# Production builders and runtime selectors never import this file.
param([string]$NodeImage)
function Assert-SovereignSourceFixtureNodeDescriptorV1 {
  param([Security.AccessControl.RawSecurityDescriptor]$Descriptor,[string]$RunnerSid)
  if($RunnerSid-cnotmatch '^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'){throw 'SOURCE_FIXTURE_NODE_RUNNER_UNPROVEN'}
  $trusted=@('S-1-5-18','S-1-5-32-544','S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464',$RunnerSid)
  if($null-eq$Descriptor-or$Descriptor.BinaryLength-gt65536-or$null-eq$Descriptor.Owner-or$Descriptor.Owner.Value-cnotin$trusted-or($Descriptor.ControlFlags-band[Security.AccessControl.ControlFlags]::DiscretionaryAclPresent)-eq0-or$null-eq$Descriptor.DiscretionaryAcl){throw 'SOURCE_FIXTURE_NODE_ACL_UNPROVEN'}
  foreach($ace in $Descriptor.DiscretionaryAcl){
    if($ace-isnot[Security.AccessControl.CommonAce]-or$ace.IsCallback-or([int]$ace.AceFlags-band(-bnot0x1f))-ne0-or$null-eq$ace.SecurityIdentifier-or$ace.AceQualifier-cnotin@([Security.AccessControl.AceQualifier]::AccessAllowed,[Security.AccessControl.AceQualifier]::AccessDenied)){throw 'SOURCE_FIXTURE_NODE_ACL_UNSUPPORTED'}
    if($ace.AceQualifier-eq[Security.AccessControl.AceQualifier]::AccessAllowed-and([int]$ace.AceFlags-band[Security.AccessControl.AceFlags]::InheritOnly)-eq0-and($ace.AccessMask-band0x500d0156)-ne0-and$ace.SecurityIdentifier.Value-cnotin$trusted){throw 'SOURCE_FIXTURE_NODE_ACL_WRITER_UNPROVEN'}
  }
}
# The generic physical core stays inside this unimported private module.
$script:SourceFixtureToolSourceHomeV1=$PSScriptRoot
$script:SourceFixtureFixedImagePrivateModuleV1=New-Module -ArgumentList @(${function:Assert-SovereignSourceFixtureNodeDescriptorV1}) -ScriptBlock {
  param($NodeDescriptor)
  $script:SourceFixtureImageNodeDescriptorV1=$NodeDescriptor
  $script:SourceFixtureToolSourceHomeV1=$PSScriptRoot
# Advisory projections never select an image or satisfy admission.
function Get-SovereignSourceFixtureImageDiagnosticFieldV1 {
  param($Object,[string]$Name,[string]$Kind)
  if($null-eq$Object){return $null}
  $p=$Object.PSObject.Properties[$Name]
  if($p-isnot[Management.Automation.PSNoteProperty]-or$p.MemberType-ne[Management.Automation.PSMemberTypes]::NoteProperty){return $null}
  $v=$p.Value
  if(($Kind-ceq'S'-and$v-is[string])-or($Kind-ceq'I'-and$v-is[int])-or($Kind-ceq'B'-and$v-is[bool])-or($Kind-ceq'L'-and$v-is[long])-or($Kind-ceq'U'-and$v-is[uint32])){return $v}
  return $null
}
function Get-SovereignSourceFixtureImagePrincipalClassV1 {
  param([Security.Principal.SecurityIdentifier]$Principal,[string]$RunnerSid)
  if($null-eq$Principal){return 'MISSING'}
  switch -CaseSensitive ($Principal.Value){
    'S-1-5-18'{return 'SYSTEM'}
    'S-1-5-32-544'{return 'ADMINISTRATORS'}
    'S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464'{return 'TRUSTED_INSTALLER'}
    'S-1-1-0'{return 'EVERYONE'}
    'S-1-5-11'{return 'AUTHENTICATED_USERS'}
    'S-1-5-32-545'{return 'USERS'}
  }
  if($RunnerSid-cmatch'^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'-and$Principal.Value-ceq$RunnerSid){return 'RUNNER'}
  return 'OTHER'
}
function Format-SovereignSourceFixtureImageAdmissionDiagnosticV1 {
  param($Context,[Security.AccessControl.RawSecurityDescriptor]$Descriptor,$Ace,[int]$AceOrdinal,[string]$Code)
  $get=(Get-Item 'Function:\Get-SovereignSourceFixtureImageDiagnosticFieldV1').ScriptBlock
  $row=[ordered]@{schemaVersion='stephanos.source-fixture-image-admission-diagnostic.v1';leafHashSignatureAvailabilityScope='CAPTURE_BASELINE_AVAILABILITY'}
  foreach($entry in @(@('ImageKind','imageKind',@('GIT','NODE')),@('SelectedDomain','selectedDomain',@('FIXED_GIT_PROGRAM_FILES','NODE_PROGRAM_FILES','NODE_HOSTED_CACHE')),@('Phase','phase',@('CAPTURE','REVALIDATE')),@('BindingRole','bindingRole',@('IMAGE_ANCESTOR','IMAGE_LEAF')),@('Policy','policy',@('NODE_RUNNER','OS_ANCESTOR','OS_TOOL')))){
    $v=&$get $Context $entry[0] 'S';$row[$entry[1]]=if($v-cin$entry[2]){$v}else{'UNKNOWN'}
  }
  $ordinal=&$get $Context 'BindingOrdinal' 'I';$row.bindingOrdinal=if($null-ne$ordinal-and$ordinal-ge0-and$ordinal-le32){$ordinal}else{-1}
  $runner=&$get $Context 'RunnerSid' 'S';if($null-eq$runner){$runner=''}
  $codes=@('SOURCE_FIXTURE_NODE_RUNNER_UNPROVEN','SOURCE_FIXTURE_NODE_ACL_UNPROVEN','SOURCE_FIXTURE_NODE_ACL_UNSUPPORTED','SOURCE_FIXTURE_NODE_ACL_WRITER_UNPROVEN','OWNER_OBSERVATION_ACL_ROLE_UNPROVEN','OWNER_OBSERVATION_ACL_OWNER_UNPROVEN','OWNER_OBSERVATION_ACL_NULL_OR_MISSING_DACL','OWNER_OBSERVATION_ACL_PROTECTION_REQUIRED','OWNER_OBSERVATION_ACL_UNSUPPORTED_ACE','OWNER_OBSERVATION_ACL_WRITER_UNPROVEN')
  $row.code=if($Code-cin$codes){$Code}else{'UNKNOWN'}
  $information=$null;$p=if($null-ne$Context){$Context.PSObject.Properties['Information']}else{$null}
  if($p-is[Management.Automation.PSNoteProperty]-and$p.MemberType-eq[Management.Automation.PSMemberTypes]::NoteProperty){$information=$p.Value}
  $directory=&$get $information 'Directory' 'B';$links=&$get $information 'LinkCount' 'U';$bytes=&$get $information 'Bytes' 'L'
  $row.objectType=if($null-eq$directory){'NOT_CAPTURED'}elseif($directory){'DIRECTORY'}else{'FILE'}
  $row.linkCount=if($null-ne$links-and$links-le65535){[long]$links}else{-1}
  $row.bytes=if($null-ne$bytes-and$bytes-ge0-and$bytes-le134217728){$bytes}else{-1}
  foreach($entry in @(@('LeafStatus','leaf',@('CAPTURED','NOT_CAPTURED'),'NOT_CAPTURED'),@('HashStatus','hash',@('CAPTURED','NOT_REACHED'),'NOT_REACHED'),@('SignatureStatus','signature',@('CAPTURED','NOT_REACHED','NOT_APPLICABLE'),'NOT_REACHED'))){
    $v=&$get $Context $entry[0] 'S';$row[$entry[1]]=if($v-cin$entry[2]){$v}else{$entry[3]}
  }
  $row.descriptorBytes=-1;$row.descriptorFlags=-1;$row.ownerClass='NOT_CAPTURED';$row.daclPresent='UNKNOWN';$row.daclNull='UNKNOWN';$row.daclProtected='UNKNOWN';$row.aceCount=-1
  if($null-ne$Descriptor){
    $row.descriptorBytes=if($Descriptor.BinaryLength-le65536){$Descriptor.BinaryLength}else{-1};$row.descriptorFlags=[int]$Descriptor.ControlFlags
    $row.ownerClass=Get-SovereignSourceFixtureImagePrincipalClassV1 $Descriptor.Owner $runner
    $row.daclPresent=if(($Descriptor.ControlFlags-band[Security.AccessControl.ControlFlags]::DiscretionaryAclPresent)-ne0){'YES'}else{'NO'}
    $row.daclProtected=if(($Descriptor.ControlFlags-band[Security.AccessControl.ControlFlags]::DiscretionaryAclProtected)-ne0){'YES'}else{'NO'}
    $row.daclNull=if($null-eq$Descriptor.DiscretionaryAcl){'YES'}else{'NO'}
    if($null-ne$Descriptor.DiscretionaryAcl-and$Descriptor.DiscretionaryAcl.Count-le4096){$row.aceCount=$Descriptor.DiscretionaryAcl.Count}
  }
  $row.failedAceOrdinal=-1;$row.failedAceType='NOT_CAPTURED';$row.failedAceQualifier='NOT_CAPTURED';$row.failedAcePrincipalClass='NOT_CAPTURED';$row.failedAceFlags=-1;$row.failedAceAccessMask=-1;$row.failedAceEffective='UNKNOWN';$row.failedAceInherited='UNKNOWN'
  if($null-ne$Ace){
    if($AceOrdinal-ge0-and$AceOrdinal-le4095){$row.failedAceOrdinal=$AceOrdinal}
    $row.failedAceType=if($Ace-is[Security.AccessControl.CommonAce]){'COMMON'}elseif($Ace-is[Security.AccessControl.ObjectAce]){'OBJECT'}else{'OTHER'}
    if($Ace-is[Security.AccessControl.GenericAce]){$row.failedAceFlags=[int]$Ace.AceFlags;$row.failedAceEffective=if(([int]$Ace.AceFlags-band8)-eq0){'YES'}else{'NO'};$row.failedAceInherited=if(([int]$Ace.AceFlags-band16)-ne0){'YES'}else{'NO'}}
    if($Ace-is[Security.AccessControl.QualifiedAce]){
      $row.failedAceQualifier=if($Ace.AceQualifier-eq[Security.AccessControl.AceQualifier]::AccessAllowed){'ALLOW'}elseif($Ace.AceQualifier-eq[Security.AccessControl.AceQualifier]::AccessDenied){'DENY'}else{'OTHER'}
      $row.failedAcePrincipalClass=Get-SovereignSourceFixtureImagePrincipalClassV1 $Ace.SecurityIdentifier $runner
      $row.failedAceAccessMask=[long][BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$Ace.AccessMask),0)
    }
  }
  $json=Microsoft.PowerShell.Utility\ConvertTo-Json -InputObject $row -Compress -Depth 3
  if($json.Length-gt4096){throw 'SOURCE_FIXTURE_IMAGE_DIAGNOSTIC_BOUND'}
  return $json
}
function Write-SovereignSourceFixtureImageAdmissionDiagnosticV1 {
  param($Context,[Security.AccessControl.RawSecurityDescriptor]$Descriptor,$Ace,[int]$AceOrdinal,[string]$Code)
  try{[Console]::Error.WriteLine('SOURCE_FIXTURE_IMAGE_ADMISSION_DIAGNOSTIC '+(Format-SovereignSourceFixtureImageAdmissionDiagnosticV1 $Context $Descriptor $Ace $AceOrdinal $Code))}
  catch{try{[Console]::Error.WriteLine('SOURCE_FIXTURE_IMAGE_ADMISSION_DIAGNOSTIC {"schemaVersion":"stephanos.source-fixture-image-admission-diagnostic.v1","code":"UNKNOWN"}')}catch{}}
}
function ConvertTo-SovereignSourceFixtureImageDiagnosticPolicyV1 {
  param([string]$Text,[string]$Kind)
  $codes=if($Kind-ceq'NODE'){@('SOURCE_FIXTURE_NODE_RUNNER_UNPROVEN','SOURCE_FIXTURE_NODE_ACL_UNPROVEN','SOURCE_FIXTURE_NODE_ACL_UNSUPPORTED','SOURCE_FIXTURE_NODE_ACL_WRITER_UNPROVEN')}elseif($Kind-ceq'OS'){@('OWNER_OBSERVATION_ACL_ROLE_UNPROVEN','OWNER_OBSERVATION_ACL_OWNER_UNPROVEN','OWNER_OBSERVATION_ACL_NULL_OR_MISSING_DACL','OWNER_OBSERVATION_ACL_PROTECTION_REQUIRED','OWNER_OBSERVATION_ACL_UNSUPPORTED_ACE','OWNER_OBSERVATION_ACL_WRITER_UNPROVEN')}else{throw 'SOURCE_FIXTURE_IMAGE_DIAGNOSTIC_POLICY_KIND'}
  foreach($code in $codes){
    $needle="throw '"+$code+"'"
    if(($Text.Split([string[]]@($needle),[StringSplitOptions]::None).Length-1)-ne1){throw 'SOURCE_FIXTURE_IMAGE_DIAGNOSTIC_POLICY_BOUNDARY'}
    $ace=if($code-cmatch'(?:UNSUPPORTED(?:_ACE)?|WRITER_UNPROVEN)$'){'$ace $diagnosticAceOrdinal'}else{'$null -1'}
    $Text=$Text.Replace($needle,("Write-SovereignSourceFixtureImageAdmissionDiagnosticV1 "+'$script:SourceFixtureImageDiagnosticV1 $Descriptor '+$ace+" '"+$code+"';"+$needle))
  }
  $loop='foreach($ace in $Descriptor.DiscretionaryAcl){'
  if(($Text.Split([string[]]@($loop),[StringSplitOptions]::None).Length-1)-ne1){throw 'SOURCE_FIXTURE_IMAGE_DIAGNOSTIC_POLICY_LOOP'}
  return $Text.Replace($loop,('$diagnosticAceOrdinal=-1;'+$loop+'$diagnosticAceOrdinal++;'))
}

# Fixed external images are distinct from private source/package files.
# Pin-only native initialization emits declarations, never a Job or compiler.
function New-SovereignSourceFixtureImageNativeV1 {
  if([IntPtr]::Size-ne8-or$PSVersionTable.PSEdition-cne'Desktop'){throw 'SOURCE_FIXTURE_IMAGE_WINPS_X64_REQUIRED'}
  $assembly=[AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('StephanosFixtureImagePins_'+[Guid]::NewGuid().ToString('N')),[Reflection.Emit.AssemblyBuilderAccess]::Run)
  $type=$assembly.DefineDynamicModule('Native').DefineType('SourceFixtureImagePins','Public,Abstract,Sealed')
  foreach($row in @(
    @('CreateFileW','kernel32.dll',[IntPtr],@([string],[uint32],[uint32],[IntPtr],[uint32],[uint32],[IntPtr])),
    @('GetFileInformationByHandle','kernel32.dll',[bool],@([IntPtr],[IntPtr])),
    @('GetFinalPathNameByHandleW','kernel32.dll',[uint32],@([IntPtr],[Text.StringBuilder],[uint32],[uint32])),
    @('GetSecurityInfo','advapi32.dll',[uint32],@([IntPtr],[int],[uint32],[IntPtr],[IntPtr],[IntPtr],[IntPtr],[IntPtr])),
    @('GetSecurityDescriptorLength','advapi32.dll',[uint32],@([IntPtr])),
    @('LocalFree','kernel32.dll',[IntPtr],@([IntPtr]))
  )){
    $method=$type.DefinePInvokeMethod($row[0],('C:\Windows\System32\'+$row[1]),$row[0],[Reflection.MethodAttributes]'Public,Static,PinvokeImpl',[Reflection.CallingConventions]::Standard,$row[2],[type[]]$row[3],[Runtime.InteropServices.CallingConvention]::Winapi,[Runtime.InteropServices.CharSet]::Unicode)
    $method.SetImplementationFlags($method.GetMethodImplementationFlags()-bor[Reflection.MethodImplAttributes]::PreserveSig)
  }
  return $type.CreateType()
}
function ConvertFrom-SovereignSourceFixtureImageInformationV1 {
  param([byte[]]$Information,[string]$FinalPath,[string]$ExpectedPath,[bool]$Directory)
  if($null-eq$Information-or$Information.Length-ne52){throw 'SOURCE_FIXTURE_IMAGE_INFORMATION_UNPROVEN'}
  $attrs=[BitConverter]::ToUInt32($Information,0);$links=[BitConverter]::ToUInt32($Information,40)
  if(($attrs-band0x400)-ne0-or(($attrs-band0x10)-ne0)-ne$Directory){throw 'SOURCE_FIXTURE_IMAGE_TYPE_UNPROVEN'}
  if($FinalPath.Length-lt1-or$FinalPath.Length-ge32768-or$FinalPath.TrimEnd('\')-ine('\\?\'+$ExpectedPath.TrimEnd('\'))){throw 'SOURCE_FIXTURE_IMAGE_FINAL_PATH_UNPROVEN'}
  $length=([uint64][BitConverter]::ToUInt32($Information,32))*4294967296+[BitConverter]::ToUInt32($Information,36)
  if(-not$Directory-and($links-lt1-or$links-gt16-or$length-lt1-or$length-gt134217728)){throw 'SOURCE_FIXTURE_IMAGE_LINK_OR_BYTE_BOUND'}
  $identity=([BitConverter]::ToUInt32($Information,28)).ToString('x8')+':'+([BitConverter]::ToUInt32($Information,44)).ToString('x8')+':'+([BitConverter]::ToUInt32($Information,48)).ToString('x8')
  return [pscustomobject]@{Identity=$identity;FinalPath=$FinalPath;Bytes=[long]$length;LinkCount=[uint32]$links;Directory=$Directory}
}
function Read-SovereignSourceFixtureImageInformationV1 {
  param($Native,[IntPtr]$Handle,[string]$Path,[bool]$Directory)
  $memory=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
  try{
    if(-not$Native::GetFileInformationByHandle($Handle,$memory)){throw 'SOURCE_FIXTURE_IMAGE_INFORMATION_UNAVAILABLE'}
    $bytes=[byte[]]::new(52);[Runtime.InteropServices.Marshal]::Copy($memory,$bytes,0,52)
    $final=[Text.StringBuilder]::new(32768);$length=$Native::GetFinalPathNameByHandleW($Handle,$final,32768,0)
    if($length-lt1-or$length-ge32768){throw 'SOURCE_FIXTURE_IMAGE_FINAL_PATH_UNAVAILABLE'}
    return ConvertFrom-SovereignSourceFixtureImageInformationV1 $bytes $final.ToString() $Path $Directory
  }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($memory)}
}
function Read-SovereignSourceFixtureImageDescriptorV1 {
  param($Native,[IntPtr]$Handle)
  $output=[Runtime.InteropServices.Marshal]::AllocHGlobal(8);$descriptor=[IntPtr]::Zero
  try{
    [Runtime.InteropServices.Marshal]::WriteIntPtr($output,[IntPtr]::Zero)
    if($Native::GetSecurityInfo($Handle,1,5,[IntPtr]::Zero,[IntPtr]::Zero,[IntPtr]::Zero,[IntPtr]::Zero,$output)-ne0){throw 'SOURCE_FIXTURE_IMAGE_SECURITY_UNAVAILABLE'}
    $descriptor=[Runtime.InteropServices.Marshal]::ReadIntPtr($output)
    if($descriptor-eq[IntPtr]::Zero){throw 'SOURCE_FIXTURE_IMAGE_SECURITY_MISSING'}
    $length=$Native::GetSecurityDescriptorLength($descriptor)
    if($length-lt20-or$length-gt65536){throw 'SOURCE_FIXTURE_IMAGE_SECURITY_BOUND'}
    $bytes=[byte[]]::new($length);[Runtime.InteropServices.Marshal]::Copy($descriptor,$bytes,0,$length)
    return [Security.AccessControl.RawSecurityDescriptor]::new($bytes,0)
  }finally{if($descriptor-ne[IntPtr]::Zero){[void]$Native::LocalFree($descriptor)};[Runtime.InteropServices.Marshal]::FreeHGlobal($output)}
}
function New-SovereignSourceFixtureStageImageV1 {
  param([string]$Image,[bool]$Node,[bool]$Cache)
  $ErrorActionPreference='Stop'
  $native=New-SovereignSourceFixtureImageNativeV1
  $pins=[Collections.Generic.List[IDisposable]]::new();$directories=[Collections.Generic.List[object]]::new();$sourceDirectories=[Collections.Generic.List[object]]::new()
  $readInfo=${function:Read-SovereignSourceFixtureImageInformationV1}
  $readDescriptor=${function:Read-SovereignSourceFixtureImageDescriptorV1}
  $nodeAcl=$script:SourceFixtureImageNodeDescriptorV1
  $context=[pscustomobject]@{Disposed=$false;Held=$false;Capture=$null;Expected=$null}
  $diagnostic=[pscustomobject]@{ImageKind=$(if($Node){'NODE'}else{'GIT'});SelectedDomain=$(if(-not$Node){'FIXED_GIT_PROGRAM_FILES'}elseif($Cache){'NODE_HOSTED_CACHE'}else{'NODE_PROGRAM_FILES'});Phase='CAPTURE';BindingRole='UNKNOWN';BindingOrdinal=-1;Policy='UNKNOWN';RunnerSid='';Information=$null;LeafStatus='NOT_CAPTURED';HashStatus='NOT_REACHED';SignatureStatus=$(if($Node){'NOT_REACHED'}else{'NOT_APPLICABLE'})}
  $open={
    param([string]$Path,[bool]$Directory)
    $flags=if($Directory){0x02200000}else{0x00200000};$sharing=if($Directory){3}else{1}
    $raw=$native::CreateFileW($Path,2147614720,$sharing,[IntPtr]::Zero,3,$flags,[IntPtr]::Zero)
    $safe=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true)
    if($safe.IsInvalid){$safe.Dispose();throw 'SOURCE_FIXTURE_IMAGE_READ_PIN_UNPROVEN'}
    $pins.Add($safe);$info=&$readInfo $native $safe.DangerousGetHandle() $Path $Directory
    return [pscustomobject]@{Pin=$safe;Information=$info;Path=$Path;Directory=$Directory}
  }.GetNewClosure()
  $pinParents={
    param([string]$Path,[bool]$Track)
    $parents=[Collections.Generic.Stack[string]]::new()
    for($part=[IO.Path]::GetDirectoryName($Path);$part;$part=[IO.Path]::GetDirectoryName($part)){
      if($parents.Count-ge32){throw 'SOURCE_FIXTURE_IMAGE_ANCESTOR_BOUND'};$parents.Push($part)
    }
    while($parents.Count){$directory=&$open $parents.Pop() $true;if($Track){$directories.Add($directory)}else{$sourceDirectories.Add($directory)}}
  }.GetNewClosure()
  try{
    $sourceHome=if($script:SourceFixtureToolSourceHomeV1){[string]$script:SourceFixtureToolSourceHomeV1}else{$PSScriptRoot}
    $primitive=Join-Path $sourceHome 'build-sovereign-owner-observer-native-v1.ps1'
    &$pinParents $primitive $false
    $source=&$open $primitive $false
    if($source.Information.LinkCount-ne1-or$source.Information.Bytes-gt2097152){throw 'SOURCE_FIXTURE_IMAGE_SOURCE_OBJECT_UNPROVEN'}
    $sourceStream=[IO.FileStream]::new($source.Pin,[IO.FileAccess]::Read);$pins.Add($sourceStream)
    $raw=[byte[]]::new([int]$sourceStream.Length);$offset=0
    while($offset-lt$raw.Length){$count=$sourceStream.Read($raw,$offset,$raw.Length-$offset);if($count-le0){throw 'SOURCE_FIXTURE_IMAGE_SOURCE_TRUNCATED'};$offset+=$count};$sourceStream.Position=0
    $hash=[Security.Cryptography.SHA256]::Create()
    try{$sourceHash=([BitConverter]::ToString($hash.ComputeHash($raw))).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose()}
    if($sourceHash-cne'6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da'){throw 'SOURCE_FIXTURE_OWNED_PRIMITIVE_CHANGED'}
    $text=[Text.UTF8Encoding]::new($false,$true).GetString($raw).Replace([string][char]13,'')
    $start=$text.IndexOf('function script:Assert-SovereignOwnerObservationAclV1 {',[StringComparison]::Ordinal)
    $end=$text.IndexOf('function Assert-InstalledToolAcl([string]$path){',$start,[StringComparison]::Ordinal)
    if($start-lt0-or$end-le$start-or$text.IndexOf('function script:Assert-SovereignOwnerObservationAclV1 {',$start+1,[StringComparison]::Ordinal)-ge0){throw 'SOURCE_FIXTURE_IMAGE_ACL_BOUNDARY_UNPROVEN'}
    # Evaluate only the authenticated pure predicate, never the Job prefix.
    $diagnosticDefinitions=''
    foreach($functionName in @('Get-SovereignSourceFixtureImageDiagnosticFieldV1','Get-SovereignSourceFixtureImagePrincipalClassV1','Format-SovereignSourceFixtureImageAdmissionDiagnosticV1','Write-SovereignSourceFixtureImageAdmissionDiagnosticV1')){$diagnosticDefinitions+='function '+$functionName+' {'+(Get-Item ('Function:\'+$functionName)).ScriptBlock.ToString()+'}'+[Environment]::NewLine}
    $osPolicy=ConvertTo-SovereignSourceFixtureImageDiagnosticPolicyV1 $text.Substring($start,$end-$start) 'OS'
    $policyModule=New-Module -ScriptBlock ([scriptblock]::Create($diagnosticDefinitions+$osPolicy))
    $nodePolicy=ConvertTo-SovereignSourceFixtureImageDiagnosticPolicyV1 $nodeAcl.ToString() 'NODE'
    $nodePolicyModule=New-Module -ScriptBlock ([scriptblock]::Create($diagnosticDefinitions+'function Assert-ImageNodeDescriptor {'+$nodePolicy+'}'))
    $nodeAcl={param($Descriptor,[string]$RunnerSid)&$nodePolicyModule {param($d,$s,$c)$script:SourceFixtureImageDiagnosticV1=$c;Assert-ImageNodeDescriptor $d $s} $Descriptor $RunnerSid $diagnostic}.GetNewClosure()
    $osAcl={param($Descriptor,[string]$Role)&$policyModule {param($d,$r,$c)$script:SourceFixtureImageDiagnosticV1=$c;Assert-SovereignOwnerObservationAclV1 $d $r} $Descriptor $Role $diagnostic}.GetNewClosure()
    $sid=$null
    if($Cache){
      $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
      try{if($identity.ImpersonationLevel-ne[Security.Principal.TokenImpersonationLevel]::None){throw 'SOURCE_FIXTURE_IMAGE_RUNNER_IMPERSONATION'};$sid=$identity.User.Value}finally{$identity.Dispose()}
      if($sid-cnotmatch'^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$'){throw 'SOURCE_FIXTURE_NODE_RUNNER_UNPROVEN'}
    }
    $diagnostic.RunnerSid=if($null-ne$sid){$sid}else{''}
    $checkAcl={
      param($Binding)
      $diagnostic.Information=$Binding.Information
      $diagnostic.BindingRole=if($Binding.Directory){'IMAGE_ANCESTOR'}else{'IMAGE_LEAF'}
      $diagnostic.BindingOrdinal=if($Binding.Directory){$directories.IndexOf($Binding)}else{$directories.Count}
      $diagnostic.Policy=if($Cache-and$Binding.Path.StartsWith('C:\hostedtoolcache',[StringComparison]::OrdinalIgnoreCase)){'NODE_RUNNER'}elseif($Binding.Path-cin@('C:\','C:\Program Files','C:\Program Files (x86)')){'OS_ANCESTOR'}else{'OS_TOOL'}
      $descriptor=&$readDescriptor $native $Binding.Pin.DangerousGetHandle()
      if($Cache-and$Binding.Path.StartsWith('C:\hostedtoolcache',[StringComparison]::OrdinalIgnoreCase)){&$nodeAcl $descriptor $sid}
      else{$role=if($Binding.Path-cin@('C:\','C:\Program Files','C:\Program Files (x86)')){'os-ancestor'}else{'os-tool'};&$osAcl $descriptor $role}
    }.GetNewClosure()
    &$pinParents $Image $true
    foreach($directory in $directories){&$checkAcl $directory}
    $leaf=&$open $Image $false;$diagnostic.LeafStatus='CAPTURED';&$checkAcl $leaf
    $stream=[IO.FileStream]::new($leaf.Pin,[IO.FileAccess]::Read);$pins.Add($stream)
    $hash=[Security.Cryptography.SHA256]::Create()
    try{$digest=([BitConverter]::ToString($hash.ComputeHash($stream))).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose();$stream.Position=0}
    $diagnostic.HashStatus='CAPTURED'
    if($Node){
      $signature=Microsoft.PowerShell.Security\Get-AuthenticodeSignature -LiteralPath $Image
      $diagnostic.SignatureStatus='CAPTURED'
      if($signature.Status-ne[Management.Automation.SignatureStatus]::Valid-or$null-eq$signature.SignerCertificate-or$signature.SignerCertificate.Subject-notmatch'(?:^|,\s*)O=(?:OpenJS Foundation|Node\.js Foundation)(?:,|$)'){throw 'SOURCE_FIXTURE_STAGE_NODE_SIGNATURE_UNPROVEN'}
    }
    $provenance=if(-not$Node){'FIXED_STAGE_GIT_STRICT_OS'}elseif($Cache){'TEST_INPUT_CAPTURED_NODE_NOT_PRODUCTION_TOOL:RUNNER_CACHE'}else{'TEST_INPUT_CAPTURED_NODE_NOT_PRODUCTION_TOOL:STRICT_OS'}
    $expected=[ordered]@{Path=$Image;Bytes=$leaf.Information.Bytes;Sha256=$digest;LinkCount=$leaf.Information.LinkCount;Identity=$leaf.Information.Identity;FinalPath=$leaf.Information.FinalPath;Provenance=$provenance;sourceOnly=$true;runtimeQualificationGranted=$false}
    $capture=[pscustomobject]$expected;$context.Capture=$capture;$context.Expected=$expected
    $assert={
      param($Receiver)
      if(-not[object]::ReferenceEquals($Receiver,$context.Capture)-or$context.Disposed){throw 'SOURCE_FIXTURE_IMAGE_CAPTURE_UNPROVEN'}
      if($context.Held){throw 'SOURCE_FIXTURE_IMAGE_CAPTURE_HELD'}
      try{
      foreach($name in $context.Expected.Keys){
        $actual=$Receiver.PSObject.Properties[$name]
        if($actual-isnot[Management.Automation.PSNoteProperty]-or$actual.MemberType-ne[Management.Automation.PSMemberTypes]::NoteProperty){throw 'SOURCE_FIXTURE_IMAGE_PUBLIC_MEMBER_CHANGED'}
        $value=$actual.Value
        $primitive=if($name-ceq'Bytes'){$value-is[long]}elseif($name-ceq'LinkCount'){$value-is[uint32]}elseif($name-cin@('sourceOnly','runtimeQualificationGranted')){$value-is[bool]}else{$value-is[string]}
        if(-not$primitive-or$value-cne$context.Expected[$name]){throw 'SOURCE_FIXTURE_IMAGE_PUBLIC_METADATA_CHANGED'}
      }
      foreach($binding in @($sourceDirectories.ToArray())+@($source)){
        $current=&$readInfo $native $binding.Pin.DangerousGetHandle() $binding.Path $binding.Directory
        foreach($field in @('Identity','FinalPath','Bytes','LinkCount','Directory')){if($current.$field-cne$binding.Information.$field){throw 'SOURCE_FIXTURE_IMAGE_SOURCE_OBJECT_CHANGED'}}
      }
      $sourceStream.Position=0;$sourceDigest=[Security.Cryptography.SHA256]::Create()
      try{if(([BitConverter]::ToString($sourceDigest.ComputeHash($sourceStream))).Replace('-','').ToLowerInvariant()-cne$sourceHash){throw 'SOURCE_FIXTURE_IMAGE_SOURCE_HASH_CHANGED'}}finally{$sourceDigest.Dispose();$sourceStream.Position=0}
      $diagnostic.Phase='REVALIDATE'
      foreach($binding in @($directories.ToArray())+@($leaf)){
        $current=&$readInfo $native $binding.Pin.DangerousGetHandle() $binding.Path $binding.Directory
        foreach($field in @('Identity','FinalPath','Bytes','LinkCount','Directory')){if($current.$field-cne$binding.Information.$field){throw 'SOURCE_FIXTURE_IMAGE_OBJECT_CHANGED'}}
        &$checkAcl $binding
      }
      $stream.Position=0;$hash=[Security.Cryptography.SHA256]::Create()
      try{if(([BitConverter]::ToString($hash.ComputeHash($stream))).Replace('-','').ToLowerInvariant()-cne$digest){throw 'SOURCE_FIXTURE_IMAGE_HASH_CHANGED'}}finally{$hash.Dispose();$stream.Position=0}
      $after=&$readInfo $native $leaf.Pin.DangerousGetHandle() $Image $false
      foreach($field in @('Identity','FinalPath','Bytes','LinkCount')){if($after.$field-cne$leaf.Information.$field){throw 'SOURCE_FIXTURE_IMAGE_OBJECT_CHANGED'}}
      &$checkAcl $leaf
      }catch{$context.Held=$true;throw}
    }.GetNewClosure()
    $dispose={
      param($Receiver)
      if(-not[object]::ReferenceEquals($Receiver,$context.Capture)){throw 'SOURCE_FIXTURE_IMAGE_CAPTURE_UNPROVEN'}
      if($context.Disposed){return}
      for($i=$pins.Count-1;$i-ge0;$i--){$pins[$i].Dispose()};$context.Disposed=$true
    }.GetNewClosure()
    $capture|Add-Member -MemberType ScriptMethod -Name AssertStable -Value {&$assert $this}.GetNewClosure()
    $capture|Add-Member -MemberType ScriptMethod -Name Dispose -Value {&$dispose $this}.GetNewClosure()
    $capture.AssertStable();return $capture
  }catch{
    for($i=$pins.Count-1;$i-ge0;$i--){$pins[$i].Dispose()};$context.Disposed=$true;throw
  }
}
function Read-SovereignSourceFixtureStageGitImageV1 {
  param()
  if($args.Count-ne0){throw 'SOURCE_FIXTURE_STAGE_IMAGE_ARGUMENTS_FORBIDDEN'}
  return New-SovereignSourceFixtureStageImageV1 'C:\Program Files\Git\cmd\git.exe' $false $false
}
function Read-SovereignSourceFixtureStageNodeImageV1 {
  param()
  if($args.Count-ne0){throw 'SOURCE_FIXTURE_STAGE_IMAGE_ARGUMENTS_FORBIDDEN'}
  $application=@(Microsoft.PowerShell.Core\Get-Command node.exe -CommandType Application -ErrorAction Stop)[0]
  if($null-eq$application){throw 'SOURCE_FIXTURE_STAGE_NODE_UNAVAILABLE'}
  $node=[IO.Path]::GetFullPath([string]$application.Source)
  if($node-ine'C:\Program Files\nodejs\node.exe'-and$node-inotmatch'^C:\\hostedtoolcache\\windows\\node\\[0-9]+\.[0-9]+\.[0-9]+\\x64\\node\.exe$'){throw 'SOURCE_FIXTURE_STAGE_NODE_LOCATION_UNPROVEN'}
  return New-SovereignSourceFixtureStageImageV1 $node $true ($node.StartsWith('C:\hostedtoolcache\',[StringComparison]::OrdinalIgnoreCase))
}

  Export-ModuleMember -Function Read-SovereignSourceFixtureStageGitImageV1,Read-SovereignSourceFixtureStageNodeImageV1
}
function Read-SovereignSourceFixtureStageGitImageV1 {
  param()
  if($args.Count-ne0){throw 'SOURCE_FIXTURE_STAGE_IMAGE_ARGUMENTS_FORBIDDEN'}
  $sourceHomeBinding=if($script:SourceFixtureToolSourceHomeV1){[string]$script:SourceFixtureToolSourceHomeV1}else{$PSScriptRoot}
  try{return &$script:SourceFixtureFixedImagePrivateModuleV1 {param($SourceHome)$script:SourceFixtureToolSourceHomeV1=$SourceHome;Read-SovereignSourceFixtureStageGitImageV1} $sourceHomeBinding}
  catch{$failure=$_;try{[Console]::Error.WriteLine('SOURCE_FIXTURE_STAGE_IMAGE_CAPTURE_HOLD GIT')}catch{};throw $failure}
}
function Read-SovereignSourceFixtureStageNodeImageV1 {
  param()
  if($args.Count-ne0){throw 'SOURCE_FIXTURE_STAGE_IMAGE_ARGUMENTS_FORBIDDEN'}
  $sourceHomeBinding=if($script:SourceFixtureToolSourceHomeV1){[string]$script:SourceFixtureToolSourceHomeV1}else{$PSScriptRoot}
  try{return &$script:SourceFixtureFixedImagePrivateModuleV1 {param($SourceHome)$script:SourceFixtureToolSourceHomeV1=$SourceHome;Read-SovereignSourceFixtureStageNodeImageV1} $sourceHomeBinding}
  catch{$failure=$_;try{[Console]::Error.WriteLine('SOURCE_FIXTURE_STAGE_IMAGE_CAPTURE_HOLD NODE')}catch{};throw $failure}
}
function Get-SovereignSourceFixtureToolchainV1 {
  param([Parameter(Mandatory=$true)][string]$FixtureNodeImage)
  $ErrorActionPreference='Stop'
  if([IntPtr]::Size-ne8-or$PSVersionTable.PSEdition-ne'Desktop'){throw 'SOURCE_FIXTURE_WINPS_X64_REQUIRED'}
  $node=[IO.Path]::GetFullPath($FixtureNodeImage)
  if($node-cne$FixtureNodeImage-or$node-notmatch '^C:\\(?:Program Files\\nodejs\\node\.exe|hostedtoolcache\\windows\\node\\[0-9]+\.[0-9]+\.[0-9]+\\x64\\node\.exe)$'){throw 'SOURCE_FIXTURE_NODE_LOCATION_UNPROVEN'}
  $primitive=Join-Path $PSScriptRoot 'build-sovereign-owner-observer-native-v1.ps1'
  $raw=[IO.File]::ReadAllBytes($primitive);$hash=[Security.Cryptography.SHA256]::Create()
  try{$digest=([BitConverter]::ToString($hash.ComputeHash($raw))).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose()}
  if($digest-cne'6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da'){throw 'SOURCE_FIXTURE_OWNED_PRIMITIVE_CHANGED'}
  $text=[Text.UTF8Encoding]::new($false,$true).GetString($raw).Replace([string][char]13,'')
  $start=$text.IndexOf('function Quote-Argument([string]$argument){',[StringComparison]::Ordinal)
  $end=$text.IndexOf('$script:OwnerObserverCompilerCustodyUnresolvedV1=$false',$start,[StringComparison]::Ordinal)
  $policy=$text.IndexOf('function script:Assert-SovereignOwnerObservationAclV1 {',[StringComparison]::Ordinal)
  $policyEnd=$text.IndexOf('try {'+ [char]10+'  $before=@{}',$policy,[StringComparison]::Ordinal)
  if($start-lt0-or$end-le$start-or$policy-lt$end-or$policyEnd-le$policy){throw 'SOURCE_FIXTURE_PRIMITIVE_BOUNDARY_UNPROVEN'}
  # Use the canonical atomic owned Job, real-read ancestor pins, raw ACL policy
  # and Microsoft signer checks. Capture once; evaluate that authenticated buffer.
  . ([scriptblock]::Create($text.Substring($start,$end-$start)))
  . ([scriptblock]::Create($text.Substring($policy,$policyEnd-$policy)))
  $script:OwnerObserverCompilerCustodyUnresolvedV1=$false
  $script:SourceFixtureToolPinsV1=[Collections.Generic.List[IDisposable]]::new()
  $script:SourceFixtureToolBindingsV1=[Collections.Generic.List[object]]::new();$script:SourceFixtureToolApiV1=$jobApi
  $toolHashes=[ordered]@{}
  function Pin-SourceFixtureFileV1([string]$path,[bool]$Microsoft,[bool]$FixtureNode=$false){
    if($FixtureNode-and$path.StartsWith('C:\hostedtoolcache\',[StringComparison]::OrdinalIgnoreCase)){
      Pin-BuildAncestors $path
      $current=$path;$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
      while($current.StartsWith('C:\hostedtoolcache',[StringComparison]::OrdinalIgnoreCase)){
        $acl=if([IO.Directory]::Exists($current)){[IO.Directory]::GetAccessControl($current)}else{[IO.File]::GetAccessControl($current)}
        $descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($acl.GetSecurityDescriptorBinaryForm(),0)
        Assert-SovereignSourceFixtureNodeDescriptorV1 $descriptor $sid
        $current=[IO.Path]::GetDirectoryName($current)
      }
      Assert-InstalledToolAcl 'C:\'
    }else{Assert-InstalledToolPath $path}
    $rawHandle=$jobApi::CreateFileW($path,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
    $safe=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($rawHandle,$true)
    $script:SourceFixtureToolPinsV1.Add($safe)
    $objectInfo=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
    try{if($safe.IsInvalid-or-not$jobApi::GetFileInformationByHandle($rawHandle,$objectInfo)-or([Runtime.InteropServices.Marshal]::ReadInt32($objectInfo,0)-band0x410)-ne0){throw 'SOURCE_FIXTURE_TOOL_REPARSE_OR_TYPE_UNPROVEN'}}finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($objectInfo)}
    $stream=[IO.FileStream]::new($safe,[IO.FileAccess]::Read)
    $script:SourceFixtureToolPinsV1.Add($stream)
    if($Microsoft){Assert-MicrosoftSignature $path}
    $sha=[Security.Cryptography.SHA256]::Create()
    try{$value=([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
    $stream.Position=0;$toolHashes[$path]=$value
    $information=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
    try{
      if(-not$jobApi::GetFileInformationByHandle($stream.SafeFileHandle.DangerousGetHandle(),$information)-or([Runtime.InteropServices.Marshal]::ReadInt32($information,0)-band0x410)-ne0-or[Runtime.InteropServices.Marshal]::ReadInt32($information,40)-lt1){throw 'SOURCE_FIXTURE_TOOL_OBJECT_UNPROVEN'}
      $identity=([Runtime.InteropServices.Marshal]::ReadInt32($information,28)).ToString()+':'+([Runtime.InteropServices.Marshal]::ReadInt32($information,44)).ToString()+':'+([Runtime.InteropServices.Marshal]::ReadInt32($information,48)).ToString()
      $script:SourceFixtureToolBindingsV1.Add([pscustomobject]@{Stream=$stream;Identity=$identity;Links=[Runtime.InteropServices.Marshal]::ReadInt32($information,40);Sha256=$value})
    }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($information)}
    return $value
  }
  Pin-BuildAncestors $primitive
  $sourceStream=[IO.File]::Open($primitive,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
  $script:SourceFixtureToolPinsV1.Add($sourceStream)
  $sha=[Security.Cryptography.SHA256]::Create()
  try{if(([BitConverter]::ToString($sha.ComputeHash($sourceStream))).Replace('-','').ToLowerInvariant()-cne$digest){throw 'SOURCE_FIXTURE_PRIMITIVE_PATH_CHANGED'}}finally{$sha.Dispose()}
  $framework='C:\Windows\Microsoft.NET\Framework64\v4.0.30319'
  $vswhere='C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
  $null=Pin-SourceFixtureFileV1 $vswhere $true
  $null=Pin-SourceFixtureFileV1 $node $false $true
  $nodeSignature=Get-AuthenticodeSignature -LiteralPath $node
  if($nodeSignature.Status-ne[Management.Automation.SignatureStatus]::Valid-or$null-eq$nodeSignature.SignerCertificate-or
    $nodeSignature.SignerCertificate.Subject-notmatch '(?:^|,\s*)O=(?:OpenJS Foundation|Node\.js Foundation|Node\.js)(?:,|$)'){throw 'SOURCE_FIXTURE_NODE_SIGNATURE_UNPROVEN'}
  $output=Join-Path ([IO.Path]::GetTempPath()) ('stph-source-tool-discovery-'+[Guid]::NewGuid().ToString('N'))
  [void][IO.Directory]::CreateDirectory($output)
  # This fixed discovery child inherits the already-owned SELF Job atomically.
  # VS Installer needs its fixed ProgramData/ProgramFiles environment; the
  # compiler's narrower environment deliberately omits those discovery inputs.
  $query=[Diagnostics.ProcessStartInfo]::new($vswhere,'-all -products * -version [17.0,18.0) -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -format json -utf8 -nologo')
  $query.UseShellExecute=$false;$query.CreateNoWindow=$true;$query.WorkingDirectory=$output
  $query.RedirectStandardOutput=$true;$query.RedirectStandardError=$true;$query.StandardOutputEncoding=[Text.Encoding]::UTF8
  $query.EnvironmentVariables.Clear()
  foreach($pair in @(@('SystemRoot','C:\Windows'),@('WINDIR','C:\Windows'),@('ProgramData','C:\ProgramData'),@('ProgramFiles','C:\Program Files'),@('ProgramFiles(x86)','C:\Program Files (x86)'),@('SystemDrive','C:'),@('PATH','C:\Windows\System32'))){$query.EnvironmentVariables[$pair[0]]=$pair[1]}
  $process=[Diagnostics.Process]::Start($query)
  try{
    [bool]$member=$false
    if(-not$jobApi::IsProcessInJob($process.Handle,$buildJob,[ref]$member)-or-not$member){throw 'SOURCE_FIXTURE_DISCOVERY_JOB_UNPROVEN'}
    $stdout=$process.StandardOutput.ReadToEndAsync();$stderr=$process.StandardError.ReadToEndAsync()
    if(-not$process.WaitForExit(10000)-or-not$stdout.Wait(1000)-or-not$stderr.Wait(1000)-or$process.ExitCode-ne0-or$stdout.Result.Length-gt65536-or$stderr.Result.Length-ne0){throw 'SOURCE_FIXTURE_TOOL_DISCOVERY_UNPROVEN'}
    $discoveryOutput=$stdout.Result
  }finally{$process.Dispose()}
  Assert-BuildDescendantsExited
  $instances=[object[]]($discoveryOutput|ConvertFrom-Json)
  if($instances.Count-lt1-or$instances.Count-gt16){throw 'SOURCE_FIXTURE_TOOL_DISCOVERY_BOUND'}
  $toolset=$null
  foreach($instance in @($instances|Sort-Object {[version]$_.installationVersion} -Descending)){
    if($instance.isComplete-ne$true-or$instance.isLaunchable-ne$true-or$instance.isPrerelease-ne$false-or$instance.isRebootRequired-ne$false-or$instance.installationVersion-notmatch '^17\.\d+\.\d+\.\d+$'){continue}
    $root=[string]$instance.installationPath
    if($root-notmatch '^C:\\Program Files(?: \(x86\))?\\Microsoft Visual Studio\\2022\\(?:Enterprise|Professional|Community|BuildTools)$'-or[IO.Path]::GetFullPath($root)-cne$root){throw 'SOURCE_FIXTURE_TOOL_ROOT_UNPROVEN'}
    foreach($candidate in @(Numeric-Directories (Join-Path $root 'VC\Tools\MSVC') '^14\.\d{2}\.\d{5}$')){
      $required=@('bin\Hostx64\x64\cl.exe','bin\Hostx64\x64\link.exe','bin\Hostx64\x64\dumpbin.exe','include\vcruntime.h','lib\x64\libcmt.lib')
      if(@($required|Where-Object{-not[IO.File]::Exists((Join-Path $candidate $_))}).Count-eq0){$toolset=$candidate;break}
    }
    if($null-ne$toolset){break}
  }
  if($null-eq$toolset){throw 'SOURCE_FIXTURE_CXX_TOOLSET_UNAVAILABLE'}
  $sdk='C:\Program Files (x86)\Windows Kits\10';$version=$null
  foreach($candidate in @(Numeric-Directories (Join-Path $sdk 'Include') '^10\.0\.\d{4,6}\.\d{1,5}$')){
    $value=[IO.Path]::GetFileName($candidate)
    $required=@((Join-Path $candidate 'um\Windows.h'),(Join-Path $candidate 'shared\winerror.h'),(Join-Path $candidate 'ucrt\stdlib.h'),(Join-Path $sdk ('Lib\'+$value+'\um\x64\kernel32.lib')),(Join-Path $sdk ('Lib\'+$value+'\ucrt\x64\libucrt.lib')),(Join-Path $sdk ('bin\'+$value+'\x64\rc.exe')),(Join-Path $sdk ('bin\'+$value+'\x64\mt.exe')))
    if(@($required|Where-Object{-not[IO.File]::Exists($_)}).Count-eq0){$version=$value;break}
  }
  if($null-eq$version){throw 'SOURCE_FIXTURE_SDK_UNAVAILABLE'}
  $files=@((Join-Path $framework 'csc.exe'))
  foreach($name in @('cl.exe','link.exe','dumpbin.exe')){$files+=Join-Path $toolset ('bin\Hostx64\x64\'+$name)}
  foreach($name in @('rc.exe','mt.exe')){$files+=Join-Path $sdk ('bin\'+$version+'\x64\'+$name)}
  foreach($file in $files){$null=Pin-SourceFixtureFileV1 $file $true}
  foreach($file in @((Join-Path $toolset 'include\vcruntime.h'),(Join-Path $sdk ('Include\'+$version+'\um\Windows.h')),(Join-Path $sdk ('Include\'+$version+'\shared\winerror.h')),(Join-Path $sdk ('Include\'+$version+'\ucrt\stdlib.h')))){$null=Pin-SourceFixtureFileV1 $file $false}
  foreach($name in @('libcmt.lib','libcpmt.lib','libvcruntime.lib','oldnames.lib')){$null=Pin-SourceFixtureFileV1 (Join-Path $toolset ('lib\x64\'+$name)) $false}
  foreach($name in @('kernel32.lib','advapi32.lib','bcrypt.lib','ole32.lib','oleaut32.lib','taskschd.lib','uuid.lib')){$null=Pin-SourceFixtureFileV1 (Join-Path $sdk ('Lib\'+$version+'\um\x64\'+$name)) $false}
  $null=Pin-SourceFixtureFileV1 (Join-Path $sdk ('Lib\'+$version+'\ucrt\x64\libucrt.lib')) $false
  Assert-SovereignSourceFixtureToolchainStableV1
  return [ordered]@{schemaVersion='stephanos.source-fixture-toolchain.v1';testOnly=$true;qualification='UNQUALIFIED';nodeRole='TEST_INPUT_CAPTURED_NODE_NOT_PRODUCTION_TOOL';nodeImage=$node;toolset=$toolset;sdkRoot=$sdk;sdkVersion=$version;compilerPath=(Join-Path $toolset 'bin\Hostx64\x64\cl.exe');compilerSha256=$toolHashes[(Join-Path $toolset 'bin\Hostx64\x64\cl.exe')];toolHashes=$toolHashes;ownedDiscoveryTerminal=$true;installedRuntimeQualificationGranted=$false}
}
function Assert-SovereignSourceFixtureToolchainStableV1 {
  foreach($binding in $script:SourceFixtureToolBindingsV1){
    $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
    try{
      if(-not$script:SourceFixtureToolApiV1::GetFileInformationByHandle($binding.Stream.SafeFileHandle.DangerousGetHandle(),$info)-or([Runtime.InteropServices.Marshal]::ReadInt32($info,0)-band0x410)-ne0-or[Runtime.InteropServices.Marshal]::ReadInt32($info,40)-ne$binding.Links){throw 'SOURCE_FIXTURE_TOOL_OBJECT_CHANGED'}
      $identity=([Runtime.InteropServices.Marshal]::ReadInt32($info,28)).ToString()+':'+([Runtime.InteropServices.Marshal]::ReadInt32($info,44)).ToString()+':'+([Runtime.InteropServices.Marshal]::ReadInt32($info,48)).ToString()
      if($identity-cne$binding.Identity){throw 'SOURCE_FIXTURE_TOOL_IDENTITY_CHANGED'}
      $binding.Stream.Position=0;$hash=[Security.Cryptography.SHA256]::Create()
      try{if(([BitConverter]::ToString($hash.ComputeHash($binding.Stream))).Replace('-','').ToLowerInvariant()-cne$binding.Sha256){throw 'SOURCE_FIXTURE_TOOL_HASH_CHANGED'}}finally{$hash.Dispose();$binding.Stream.Position=0}
    }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
  }
}
if($MyInvocation.InvocationName-ne'.'){
  if(-not$NodeImage){throw 'SOURCE_FIXTURE_NODE_REQUIRED'}
  Get-SovereignSourceFixtureToolchainV1 -FixtureNodeImage $NodeImage|ConvertTo-Json -Depth 6 -Compress
}
