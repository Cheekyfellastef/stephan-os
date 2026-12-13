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
