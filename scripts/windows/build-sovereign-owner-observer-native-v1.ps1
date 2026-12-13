# Normal-token preparation only. No installation, UAC, task registration or
# compiler execution is reachable from either deployed native entrypoint.
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][ValidateSet('Observer','Launcher','Installer','Fixtures')][string]$Target,
  [Parameter(Mandatory=$true)][string]$GeneratedHeaderDirectory,
  [Parameter(Mandatory=$true)][string]$OutputDirectory
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
try {
  $administrator=([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if($Target -ne 'Fixtures' -and $administrator){throw 'OWNER_NATIVE_BUILD_NORMAL_TOKEN_REQUIRED'}
} finally {$identity.Dispose()}
$headers=[IO.Path]::GetFullPath($GeneratedHeaderDirectory)
$output=[IO.Path]::GetFullPath($OutputDirectory)
if(-not [IO.Directory]::Exists($headers)){throw 'OWNER_NATIVE_GENERATED_HEADERS_REQUIRED'}
New-Item -ItemType Directory -Path $output -Force | Out-Null
$toolset='C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207'
$sdk='C:\Program Files (x86)\Windows Kits\10'
$sdkVersion='10.0.26100.0'
$discoveryFiles=@()
$installedToolDiscovery=$false
$framework='C:\Windows\Microsoft.NET\Framework64\v4.0.30319'
$source=Join-Path $PSScriptRoot $(if($Target -eq 'Fixtures'){'fixtures\OwnerObservationNativeLauncherFixturesV1.cpp'}else{'SovereignOwnerObservation'+$Target+'V1.cpp'})
$stem=switch($Target){'Observer'{'observer'}'Launcher'{'observer-launcher'}'Installer'{'observer-installer'}'Fixtures'{'owner-observer-native-fixtures'}}
$binary=Join-Path $output ($stem+'.exe')
$object=Join-Path $output ($stem+'.obj')
$sources=@($source,(Join-Path $PSScriptRoot 'SovereignOwnerObservationNativeSupportV1.h'),(Join-Path $headers 'SovereignOwnerObservationConfigV1.h'))
if($Target -eq 'Fixtures'){$sources=@($source,(Join-Path $PSScriptRoot 'SovereignOwnerObservationNativeSupportV1.h'))}
$references=@()
if($Target -eq 'Observer'){
  $sources=@('SovereignOwnerObservationNativeV1.cs','SovereignOwnerObservationIdentityV1.cs','SovereignOwnerObservationPipeV1.cs'|ForEach-Object{Join-Path $PSScriptRoot $_})
  $sources+=Join-Path $headers 'Stephanos.OwnerObservation.ManifestV1'
  $references=@('mscorlib.dll','System.dll','System.Core.dll','System.Web.Extensions.dll'|ForEach-Object{Join-Path $framework $_})
}
if($Target -eq 'Installer'){$sources+=Join-Path $headers 'SovereignOwnerObservationPackageV1.h'}
if([IO.File]::Exists($binary) -or [IO.File]::Exists($object)){throw 'OWNER_NATIVE_BUILD_OUTPUT_COLLISION'}
function Digest([string]$file){return (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()}
function Quote-Argument([string]$argument){
  if($argument -notmatch '[\s"]'){return $argument}
  return '"'+[regex]::Replace(${argument},'(\\*)("|$)',{param($match)
    $slashes=$match.Groups[1].Value
    if($match.Groups[2].Value -eq '"'){return $slashes+$slashes+'\"'}
    return $slashes+$slashes
  })+'"'
}
$pins=[Collections.Generic.List[IDisposable]]::new()
# Literal normal-token Job adapter. The dedicated build process joins before
# ANY compiler starts. All descendants inherit this non-breakaway Job. Its raw
# handle deliberately lives until process exit; closing it would kill SELF.
if([IntPtr]::Size -ne 8){throw 'OWNER_NATIVE_BUILD_X64_REQUIRED'}
function New-OwnerCompilerNativeApiV1 {
$assemblyName=[Reflection.AssemblyName]::new('Stephanos.OwnerNativeBuildJobV1')
if(@([AppDomain].GetMethods()|Where-Object{$_.Name -eq 'DefineDynamicAssembly'}).Count -gt 0){
  $assembly=[AppDomain]::CurrentDomain.DefineDynamicAssembly($assemblyName,[Reflection.Emit.AssemblyBuilderAccess]::Run)
}else{$assembly=[Reflection.Emit.AssemblyBuilder]::DefineDynamicAssembly($assemblyName,[Reflection.Emit.AssemblyBuilderAccess]::Run)}
$builder=$assembly.DefineDynamicModule('Native').DefineType('Stephanos.OwnerNativeBuildJobV1',[Reflection.TypeAttributes]'Public,Abstract,Sealed')
foreach($row in @(
  @('GetCurrentProcess',[IntPtr],[type[]]@()),
  @('CloseHandle',[bool],[type[]]@([IntPtr])),
  @('CreateJobObjectW',[IntPtr],[type[]]@([IntPtr],[string])),
  @('TerminateJobObject',[bool],[type[]]@([IntPtr],[uint32])),
  @('IsProcessInJob',[bool],[type[]]@([IntPtr],[IntPtr],[bool].MakeByRefType())),
  @('CreatePipe',[bool],[type[]]@([IntPtr].MakeByRefType(),[IntPtr].MakeByRefType(),[IntPtr],[uint32])),
  @('SetHandleInformation',[bool],[type[]]@([IntPtr],[uint32],[uint32])),
  @('InitializeProcThreadAttributeList',[bool],[type[]]@([IntPtr],[int],[uint32],[UIntPtr].MakeByRefType())),
  @('UpdateProcThreadAttribute',[bool],[type[]]@([IntPtr],[uint32],[UIntPtr],[IntPtr],[UIntPtr],[IntPtr],[IntPtr])),
  @('DeleteProcThreadAttributeList',[void],[type[]]@([IntPtr])),
  @('CreateProcessW',[bool],[type[]]@([string],[Text.StringBuilder],[IntPtr],[IntPtr],[bool],[uint32],[IntPtr],[string],[IntPtr],[IntPtr])),
  @('ResumeThread',[uint32],[type[]]@([IntPtr])),
  @('WaitForSingleObject',[uint32],[type[]]@([IntPtr],[uint32])),
  @('GetExitCodeProcess',[bool],[type[]]@([IntPtr],[uint32].MakeByRefType())),
  @('CreateFileW',[IntPtr],[type[]]@([string],[uint32],[uint32],[IntPtr],[uint32],[uint32],[IntPtr])),
  @('GetFileInformationByHandle',[bool],[type[]]@([IntPtr],[IntPtr])),
  @('SetInformationJobObject',[bool],[type[]]@([IntPtr],[int],[IntPtr],[uint32])),
  @('AssignProcessToJobObject',[bool],[type[]]@([IntPtr],[IntPtr])),
  @('QueryInformationJobObject',[bool],[type[]]@([IntPtr],[int],[IntPtr],[uint32],[uint32].MakeByRefType()))
)){
  $method=$builder.DefinePInvokeMethod($row[0],'C:\Windows\System32\kernel32.dll',$row[0],[Reflection.MethodAttributes]'Public,Static,PinvokeImpl',
    [Reflection.CallingConventions]::Standard,$row[1],$row[2],[Runtime.InteropServices.CallingConvention]::Winapi,[Runtime.InteropServices.CharSet]::Unicode)
  $method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
}
return $builder.CreateType()
}
$jobApi=New-OwnerCompilerNativeApiV1
$buildJob=$jobApi::CreateJobObjectW([IntPtr]::Zero,$null)
if($buildJob -eq [IntPtr]::Zero){throw 'OWNER_NATIVE_BUILD_JOB_UNPROVEN'}
$script:OwnerObserverNativeBuildJobV1=$buildJob
$script:OwnerObserverNativeBuildDirectoryPinsV1=[Collections.Generic.List[IntPtr]]::new()
$directoryNames=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
function Pin-BuildAncestors([string]$file){
  $current=[IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($file))
  $parents=[Collections.Generic.Stack[string]]::new()
  while($null -ne $current -and $current -ne ''){$parents.Push($current);$next=[IO.Path]::GetDirectoryName($current);if($next -eq $current){break};$current=$next}
  while($parents.Count -gt 0){
    $directory=$parents.Pop();if(-not $directoryNames.Add($directory)){continue}
    $handle=$jobApi::CreateFileW($directory,2147483648,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
    if($handle -eq [IntPtr]::Zero -or $handle -eq [IntPtr]::new(-1)){throw 'OWNER_NATIVE_BUILD_NAMESPACE_PIN_UNPROVEN'}
    # Raw handles stay open to dedicated process exit, including failure while
    # its owned compiler is still draining. No metadata-only rename inference.
    $script:OwnerObserverNativeBuildDirectoryPinsV1.Add($handle)
    $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
    try{
      if(-not $jobApi::GetFileInformationByHandle($handle,$info)){throw 'OWNER_NATIVE_BUILD_NAMESPACE_IDENTITY_UNPROVEN'}
      $attributes=[Runtime.InteropServices.Marshal]::ReadInt32($info,0)
      if(($attributes -band 0x400) -ne 0 -or ($attributes -band 0x10) -eq 0){throw 'OWNER_NATIVE_BUILD_NAMESPACE_REPARSE_REFUSED'}
    }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
  }
}
$limits=[Runtime.InteropServices.Marshal]::AllocHGlobal(144)
try{
  for($index=0;$index -lt 144;$index+=8){[Runtime.InteropServices.Marshal]::WriteInt64($limits,$index,0)}
  [Runtime.InteropServices.Marshal]::WriteInt32($limits,16,0x2000)
  if(-not $jobApi::SetInformationJobObject($buildJob,9,$limits,144) -or -not $jobApi::AssignProcessToJobObject($buildJob,$jobApi::GetCurrentProcess())){throw 'OWNER_NATIVE_BUILD_JOB_ASSIGNMENT_UNPROVEN'}
}finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($limits)}
function Assert-BuildDescendantsExited {
  $accounting=[Runtime.InteropServices.Marshal]::AllocHGlobal(48)
  try{
    for($attempt=0;$attempt -lt 40;$attempt++){
      [uint32]$returned=0
      if(-not $jobApi::QueryInformationJobObject($buildJob,1,$accounting,48,[ref]$returned) -or $returned -ne 48){throw 'OWNER_NATIVE_BUILD_ACCOUNTING_UNPROVEN'}
      if([Runtime.InteropServices.Marshal]::ReadInt32($accounting,40) -eq 1){return}
      [Threading.Thread]::Sleep(25)
    }
    throw 'OWNER_NATIVE_BUILD_DESCENDANTS_UNPROVEN'
  }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($accounting)}
}
function Invoke-OwnerCompilerInJobV1 {
  # Only source-selected compiler or fixed PE-inspector arguments/environment.
  # No process ID, executable or command parameter is accepted.
  $innerJob=[IntPtr]::Zero;$process=[IntPtr]::Zero;$thread=[IntPtr]::Zero
  $outRead=[IntPtr]::Zero;$outWrite=[IntPtr]::Zero;$errorRead=[IntPtr]::Zero;$errorWrite=[IntPtr]::Zero
  $inputRead=[IntPtr]::Zero;$inputWrite=[IntPtr]::Zero
  $attributes=[IntPtr]::Zero;$attributeReady=$false;$stdoutReader=$null;$stderrReader=$null
  $memory=[Collections.Generic.List[IntPtr]]::new();$rawHandles=[Collections.Generic.List[IntPtr]]::new()
  $compilerTerminal=$false;$emptyProven=$false;$created=$false
  function Allocate-CompilerMemoryV1([int]$size){
    $pointer=[Runtime.InteropServices.Marshal]::AllocHGlobal($size);$memory.Add($pointer)
    for($offset=0;$offset -lt $size;$offset++){[Runtime.InteropServices.Marshal]::WriteByte($pointer,$offset,0)}
    return $pointer
  }
  function Close-CompilerHandleV1([IntPtr]$handle){
    if($handle -ne [IntPtr]::Zero -and $handle -ne [IntPtr]::new(-1)){
      if(-not $jobApi::CloseHandle($handle)){throw 'OWNER_NATIVE_COMPILER_HANDLE_CLOSE_UNPROVEN'}
    }
  }
  function Wait-CompilerJobEmptyV1 {
    $accounting=[Runtime.InteropServices.Marshal]::AllocHGlobal(48)
    try{
      for($attempt=0;$attempt -lt 40;$attempt++){
        [uint32]$returned=0
        if(-not $jobApi::QueryInformationJobObject($innerJob,1,$accounting,48,[ref]$returned) -or $returned -ne 48){throw 'OWNER_NATIVE_COMPILER_ACCOUNTING_UNPROVEN'}
        if([Runtime.InteropServices.Marshal]::ReadInt32($accounting,40) -eq 0){return $true}
        [Threading.Thread]::Sleep(25)
      }
      return $false
    }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($accounting)}
  }
  try{
    $innerJob=$jobApi::CreateJobObjectW([IntPtr]::Zero,$null)
    if($innerJob -eq [IntPtr]::Zero){throw 'OWNER_NATIVE_COMPILER_JOB_UNPROVEN'}
    $limits=Allocate-CompilerMemoryV1 144
    [Runtime.InteropServices.Marshal]::WriteInt32($limits,16,0x2000)
    if(-not $jobApi::SetInformationJobObject($innerJob,9,$limits,144)){throw 'OWNER_NATIVE_COMPILER_JOB_LIMITS_UNPROVEN'}
    $security=Allocate-CompilerMemoryV1 24
    [Runtime.InteropServices.Marshal]::WriteInt32($security,0,24)
    [Runtime.InteropServices.Marshal]::WriteInt32($security,16,1)
    if(-not $jobApi::CreatePipe([ref]$outRead,[ref]$outWrite,$security,0) -or
      -not $jobApi::CreatePipe([ref]$errorRead,[ref]$errorWrite,$security,0) -or
      -not $jobApi::CreatePipe([ref]$inputRead,[ref]$inputWrite,$security,0)){throw 'OWNER_NATIVE_COMPILER_PIPES_UNPROVEN'}
    if(-not $jobApi::SetHandleInformation($outRead,1,0) -or -not $jobApi::SetHandleInformation($errorRead,1,0) -or
      -not $jobApi::SetHandleInformation($inputWrite,1,0)){throw 'OWNER_NATIVE_COMPILER_PIPE_CUSTODY_UNPROVEN'}
    [UIntPtr]$attributeBytes=[UIntPtr]::Zero
    $null=$jobApi::InitializeProcThreadAttributeList([IntPtr]::Zero,2,0,[ref]$attributeBytes)
    if($attributeBytes.ToUInt64() -lt 1 -or $attributeBytes.ToUInt64() -gt 65536){throw 'OWNER_NATIVE_COMPILER_ATTRIBUTE_BOUND'}
    $attributes=Allocate-CompilerMemoryV1 ([int]$attributeBytes.ToUInt64())
    if(-not $jobApi::InitializeProcThreadAttributeList($attributes,2,0,[ref]$attributeBytes)){throw 'OWNER_NATIVE_COMPILER_ATTRIBUTES_UNPROVEN'}
    $attributeReady=$true
    $jobList=Allocate-CompilerMemoryV1 8;[Runtime.InteropServices.Marshal]::WriteIntPtr($jobList,$innerJob)
    $handleList=Allocate-CompilerMemoryV1 24
    [Runtime.InteropServices.Marshal]::WriteIntPtr($handleList,0,$inputRead)
    [Runtime.InteropServices.Marshal]::WriteIntPtr($handleList,8,$outWrite)
    [Runtime.InteropServices.Marshal]::WriteIntPtr($handleList,16,$errorWrite)
    if(-not $jobApi::UpdateProcThreadAttribute($attributes,0,[UIntPtr]::new(0x2000d),$jobList,[UIntPtr]::new(8),[IntPtr]::Zero,[IntPtr]::Zero) -or
      -not $jobApi::UpdateProcThreadAttribute($attributes,0,[UIntPtr]::new(0x20002),$handleList,[UIntPtr]::new(24),[IntPtr]::Zero,[IntPtr]::Zero)){
      throw 'OWNER_NATIVE_COMPILER_ATOMIC_CUSTODY_UNPROVEN'
    }
    $startup=Allocate-CompilerMemoryV1 112;$processInfo=Allocate-CompilerMemoryV1 24
    [Runtime.InteropServices.Marshal]::WriteInt32($startup,0,112)
    [Runtime.InteropServices.Marshal]::WriteInt32($startup,60,0x100)
    [Runtime.InteropServices.Marshal]::WriteIntPtr($startup,80,$inputRead)
    [Runtime.InteropServices.Marshal]::WriteIntPtr($startup,88,$outWrite)
    [Runtime.InteropServices.Marshal]::WriteIntPtr($startup,96,$errorWrite)
    [Runtime.InteropServices.Marshal]::WriteIntPtr($startup,104,$attributes)
    $environment=[ordered]@{PATH=((Split-Path $compiler)+';'+$sdkBin+';C:\Windows\System32');SystemRoot='C:\Windows';
      TEMP=$output;TMP=$output;WINDIR='C:\Windows'}
    [string[]]$keys=@($environment.Keys);[Array]::Sort($keys,[StringComparer]::OrdinalIgnoreCase)
    $environmentText=(@($keys|ForEach-Object{$_+'='+$environment[$_]}) -join [char]0)+[char]0+[char]0
    $environmentPointer=[Runtime.InteropServices.Marshal]::StringToHGlobalUni($environmentText);$memory.Add($environmentPointer)
    $command=[Text.StringBuilder]::new((Quote-Argument $compiler)+' '+(($arguments|ForEach-Object{Quote-Argument $_}) -join ' '))
    if($command.Length -ge 32760){throw 'OWNER_NATIVE_COMPILER_COMMAND_BOUND'}
    if(-not $jobApi::CreateProcessW($compiler,$command,[IntPtr]::Zero,[IntPtr]::Zero,$true,0x08080404,$environmentPointer,$output,$startup,$processInfo)){
      throw 'OWNER_NATIVE_COMPILER_CREATE_UNPROVEN'
    }
    $created=$true;$process=[Runtime.InteropServices.Marshal]::ReadIntPtr($processInfo,0);$thread=[Runtime.InteropServices.Marshal]::ReadIntPtr($processInfo,8)
    [bool]$innerMember=$false;[bool]$outerMember=$false
    if(-not $jobApi::IsProcessInJob($process,$innerJob,[ref]$innerMember) -or -not $innerMember -or
      -not $jobApi::IsProcessInJob($process,$buildJob,[ref]$outerMember) -or -not $outerMember){throw 'OWNER_NATIVE_COMPILER_MEMBERSHIP_UNPROVEN'}
    Close-CompilerHandleV1 $outWrite;$outWrite=[IntPtr]::Zero
    Close-CompilerHandleV1 $errorWrite;$errorWrite=[IntPtr]::Zero
    Close-CompilerHandleV1 $inputRead;$inputRead=[IntPtr]::Zero
    Close-CompilerHandleV1 $inputWrite;$inputWrite=[IntPtr]::Zero
    $stdoutHandle=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($outRead,$true);$outRead=[IntPtr]::Zero
    $stderrHandle=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($errorRead,$true);$errorRead=[IntPtr]::Zero
    $stdoutReader=[IO.StreamReader]::new([IO.FileStream]::new($stdoutHandle,[IO.FileAccess]::Read,4096,$false))
    $stderrReader=[IO.StreamReader]::new([IO.FileStream]::new($stderrHandle,[IO.FileAccess]::Read,4096,$false))
    $stdout=$stdoutReader.ReadToEndAsync();$stderr=$stderrReader.ReadToEndAsync()
    if($jobApi::ResumeThread($thread) -eq 4294967295){throw 'OWNER_NATIVE_COMPILER_RESUME_UNPROVEN'}
    Close-CompilerHandleV1 $thread;$thread=[IntPtr]::Zero
    if($jobApi::WaitForSingleObject($process,60000) -ne 0){throw 'OWNER_NATIVE_BUILD_DEADLINE'}
    $compilerTerminal=$true;[uint32]$exitCode=0
    if(-not $jobApi::GetExitCodeProcess($process,[ref]$exitCode)){throw 'OWNER_NATIVE_COMPILER_EXIT_UNPROVEN'}
    # Drain while the real compiler is terminal, then retire only its private
    # subtree. A compiler-owned telemetry helper is never exempted or adopted.
    $null=$stdout.Wait(2000);$null=$stderr.Wait(2000)
    if(-not $jobApi::TerminateJobObject($innerJob,125)){throw 'OWNER_NATIVE_COMPILER_CLEANUP_UNPROVEN'}
    $emptyProven=Wait-CompilerJobEmptyV1
    if(-not $emptyProven){throw 'OWNER_NATIVE_COMPILER_DESCENDANTS_UNPROVEN'}
    if(-not $stdout.Wait(2000) -or -not $stderr.Wait(2000) -or $stdout.Result.Length -gt 1048576 -or $stderr.Result.Length -gt 1048576){
      throw 'OWNER_NATIVE_BUILD_OUTPUT_UNPROVEN'
    }
    return [pscustomobject]@{ExitCode=$exitCode;StandardOutput=$stdout.Result;StandardError=$stderr.Result;DescendantsExited=$true}
  }finally{
    if($innerJob -ne [IntPtr]::Zero -and -not $emptyProven){
      $null=$jobApi::TerminateJobObject($innerJob,126)
      if($created -and $process -ne [IntPtr]::Zero){$compilerTerminal=$jobApi::WaitForSingleObject($process,1000) -eq 0}
      try{$emptyProven=Wait-CompilerJobEmptyV1}catch{$emptyProven=$false}
    }
    if($attributeReady){$jobApi::DeleteProcThreadAttributeList($attributes)}
    foreach($pointer in $memory){[Runtime.InteropServices.Marshal]::FreeHGlobal($pointer)}
    if($created -and (-not $emptyProven -or -not $compilerTerminal)){
      # Retain every custody/source pin until dedicated process exit on unknown
      # cleanup. The outer kill-on-close Job remains the final fail-closed owner.
      $script:OwnerObserverCompilerCustodyUnresolvedV1=$true
      foreach($handle in @($innerJob,$process,$thread,$outRead,$outWrite,$errorRead,$errorWrite,$inputRead,$inputWrite)){
        if($handle -ne [IntPtr]::Zero){$rawHandles.Add($handle)}
      }
      $script:OwnerObserverNativeCompilerFailureHandlesV1=$rawHandles
      $script:OwnerObserverNativeCompilerFailureReadersV1=@($stdoutReader,$stderrReader)
    }else{
      if($null -ne $stdoutReader){$stdoutReader.Dispose()};if($null -ne $stderrReader){$stderrReader.Dispose()}
      foreach($handle in @($process,$thread,$outRead,$outWrite,$errorRead,$errorWrite,$inputRead,$inputWrite,$innerJob)){Close-CompilerHandleV1 $handle}
    }
  }
}
function Invoke-OwnerPeInspectionInJobV1 {
  param([Parameter(Mandatory=$true)][ValidateSet('loadconfig','imports')][string]$Inspection)
  # Function-local bindings select the one captured, authenticated inspector.
  # They never replace the enclosing compiler path/hash in its build receipt.
  $compiler=$dumpbin;$arguments=@('/nologo',('/'+$Inspection),$binary)
  $inspectionResult=Invoke-OwnerCompilerInJobV1
  if($inspectionResult.ExitCode -ne 0){throw 'OWNER_NATIVE_PE_INSPECTION_FAILED'}
  return ($inspectionResult.StandardOutput+[Environment]::NewLine+$inspectionResult.StandardError)
}
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false
function script:Assert-SovereignOwnerObservationAclV1 {
    param([Security.AccessControl.RawSecurityDescriptor]$Descriptor,[string]$Role)
    if($Role -cnotin @('package','os-ancestor','os-tool')){throw 'OWNER_OBSERVATION_ACL_ROLE_UNPROVEN'}
    $os=$Role -cne 'package';$ancestor=$Role -ceq 'os-ancestor'
    $trusted=@('S-1-5-18','S-1-5-32-544')
    if($os){$trusted+='S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464'}
    if($null -eq $Descriptor -or $Descriptor.BinaryLength -gt 65536 -or $null -eq $Descriptor.Owner -or $Descriptor.Owner.Value -cnotin $trusted){throw 'OWNER_OBSERVATION_ACL_OWNER_UNPROVEN'}
    if(($Descriptor.ControlFlags-band [Security.AccessControl.ControlFlags]::DiscretionaryAclPresent)-eq 0 -or $null -eq $Descriptor.DiscretionaryAcl){throw 'OWNER_OBSERVATION_ACL_NULL_OR_MISSING_DACL'}
    if(-not $os -and ($Descriptor.ControlFlags-band [Security.AccessControl.ControlFlags]::DiscretionaryAclProtected)-eq 0){throw 'OWNER_OBSERVATION_ACL_PROTECTION_REQUIRED'}
    $mutation=if($ancestor){0x500d0150}else{0x500d0156}
    foreach($ace in $Descriptor.DiscretionaryAcl){
        if($ace -isnot [Security.AccessControl.CommonAce] -or $ace.IsCallback -or ([int]$ace.AceFlags-band (-bnot 0x1f))-ne 0 -or
            $ace.AceQualifier -cnotin @([Security.AccessControl.AceQualifier]::AccessAllowed,[Security.AccessControl.AceQualifier]::AccessDenied) -or $null -eq $ace.SecurityIdentifier){throw 'OWNER_OBSERVATION_ACL_UNSUPPORTED_ACE'}
        if($ace.AceQualifier -eq [Security.AccessControl.AceQualifier]::AccessDenied){continue}
        if($os -and ([int]$ace.AceFlags-band [int][Security.AccessControl.AceFlags]::InheritOnly)-ne 0){continue}
        if(($ace.AccessMask-band $mutation)-ne 0 -and $ace.SecurityIdentifier.Value -cnotin $trusted){throw 'OWNER_OBSERVATION_ACL_WRITER_UNPROVEN'}
    }
}
function Assert-InstalledToolAcl([string]$path){
  $acl=if([IO.Directory]::Exists($path)){[IO.Directory]::GetAccessControl($path)}else{[IO.File]::GetAccessControl($path)}
  $descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($acl.GetSecurityDescriptorBinaryForm(),0)
  $role=if($path -cin @('C:\','C:\Program Files','C:\Program Files (x86)')){'os-ancestor'}else{'os-tool'}
  Assert-SovereignOwnerObservationAclV1 $descriptor $role
}
function Assert-InstalledToolPath([string]$file){
  Pin-BuildAncestors $file
  $current=[IO.Path]::GetFullPath($file)
  while($current -ne ''){
    Assert-InstalledToolAcl $current
    $next=[IO.Path]::GetDirectoryName($current);if($next -eq $current -or $null -eq $next){break};$current=$next
  }
}
function Assert-MicrosoftSignature([string]$file){
  $signature=Get-AuthenticodeSignature -LiteralPath $file
  if($signature.Status -ne [Management.Automation.SignatureStatus]::Valid -or $null -eq $signature.SignerCertificate -or
    $signature.SignerCertificate.Subject -notmatch '(?:^|,\s*)O=Microsoft Corporation(?:,|$)'){throw 'OWNER_NATIVE_TOOL_SIGNATURE_UNPROVEN'}
}
function Numeric-Directories([string]$parent,[string]$pattern){
  Pin-BuildAncestors (Join-Path $parent 'directory-boundary')
  Assert-InstalledToolAcl $parent
  $directories=@([IO.Directory]::GetDirectories($parent))
  if($directories.Count -gt 64){throw 'OWNER_NATIVE_TOOL_INVENTORY_BOUND'}
  return @($directories|Where-Object{[IO.Path]::GetFileName($_) -cmatch $pattern}|Sort-Object {[version][IO.Path]::GetFileName($_)} -Descending)
}
try {
  $before=@{}
  if($Target -eq 'Fixtures'){
    # Source-only CI portability. No caller-selected root, tool or arguments.
    # Discovery itself is an owned descendant, never an elevated compiler.
    $vswhere='C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
    Assert-InstalledToolPath $vswhere
    $pins.Add([IO.File]::Open($vswhere,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read))
    Assert-MicrosoftSignature $vswhere
    $before[$vswhere]=Digest $vswhere;$discoveryFiles=@($vswhere)
    $query=[Diagnostics.ProcessStartInfo]::new($vswhere,'-all -products * -version [17.0,18.0) -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -format json -utf8 -nologo')
    $query.UseShellExecute=$false;$query.CreateNoWindow=$true;$query.WorkingDirectory=$output
    $query.RedirectStandardOutput=$true;$query.RedirectStandardError=$true
    $query.StandardOutputEncoding=[Text.Encoding]::UTF8;$query.EnvironmentVariables.Clear()
    $query.EnvironmentVariables['SystemRoot']='C:\Windows';$query.EnvironmentVariables['WINDIR']='C:\Windows'
    $query.EnvironmentVariables['ProgramData']='C:\ProgramData';$query.EnvironmentVariables['ProgramFiles']='C:\Program Files'
    $query.EnvironmentVariables['ProgramFiles(x86)']='C:\Program Files (x86)';$query.EnvironmentVariables['SystemDrive']='C:'
    $query.EnvironmentVariables['PATH']='C:\Windows\System32'
    $process=[Diagnostics.Process]::Start($query)
    try{
      $queryOut=$process.StandardOutput.ReadToEndAsync();$queryError=$process.StandardError.ReadToEndAsync()
      if(-not $process.WaitForExit(10000) -or -not $queryOut.Wait(1000) -or -not $queryError.Wait(1000) -or
        $process.ExitCode -ne 0 -or $queryOut.Result.Length -gt 65536 -or $queryError.Result.Length -ne 0){throw 'OWNER_NATIVE_TOOL_DISCOVERY_UNPROVEN'}
      $instances=[object[]]($queryOut.Result|ConvertFrom-Json)
    }finally{$process.Dispose()}
    Assert-BuildDescendantsExited
    if($instances.Count -lt 1 -or $instances.Count -gt 16){throw 'OWNER_NATIVE_TOOL_DISCOVERY_BOUND'}
    $toolset=$null
    foreach($instance in @($instances|Sort-Object {[version]$_.installationVersion} -Descending)){
      if($instance.isComplete -ne $true -or $instance.isLaunchable -ne $true -or $instance.isPrerelease -ne $false -or
        $instance.isRebootRequired -ne $false -or $instance.installationVersion -notmatch '^17\.\d+\.\d+\.\d+$'){continue}
      $root=[string]$instance.installationPath
      if($root -notmatch '^C:\\Program Files(?: \(x86\))?\\Microsoft Visual Studio\\2022\\(?:Enterprise|Professional|Community|BuildTools)$' -or
        [IO.Path]::GetFullPath($root) -cne $root){throw 'OWNER_NATIVE_TOOL_ROOT_UNPROVEN'}
      foreach($candidate in @(Numeric-Directories (Join-Path $root 'VC\Tools\MSVC') '^14\.\d{2}\.\d{5}$')){
        $required=@('bin\Hostx64\x64\cl.exe','bin\Hostx64\x64\link.exe','bin\Hostx64\x64\dumpbin.exe','include\vcruntime.h','lib\x64\libcmt.lib')
        if(@($required|Where-Object{-not [IO.File]::Exists((Join-Path $candidate $_))}).Count -eq 0){$toolset=$candidate;break}
      }
      if($null -ne $toolset){break}
    }
    if($null -eq $toolset){throw 'OWNER_NATIVE_CXX_TOOLSET_UNAVAILABLE'}
    $sdkVersion=$null
    foreach($candidate in @(Numeric-Directories (Join-Path $sdk 'Include') '^10\.0\.\d{4,6}\.\d{1,5}$')){
      $version=[IO.Path]::GetFileName($candidate)
      $required=@((Join-Path $candidate 'um\Windows.h'),(Join-Path $candidate 'shared\winerror.h'),(Join-Path $candidate 'ucrt\stdlib.h'),
        (Join-Path $sdk ('Lib\'+$version+'\um\x64\kernel32.lib')),(Join-Path $sdk ('Lib\'+$version+'\ucrt\x64\libucrt.lib')),
        (Join-Path $sdk ('bin\'+$version+'\x64\rc.exe')),(Join-Path $sdk ('bin\'+$version+'\x64\mt.exe')))
      if(@($required|Where-Object{-not [IO.File]::Exists($_)}).Count -eq 0){$sdkVersion=$version;break}
    }
    if($null -eq $sdkVersion){throw 'OWNER_NATIVE_SDK_UNAVAILABLE'}
    $installedToolDiscovery=$true
  }
  $compiler=Join-Path $toolset 'bin\Hostx64\x64\cl.exe'
  $linker=Join-Path $toolset 'bin\Hostx64\x64\link.exe';$dumpbin=Join-Path $toolset 'bin\Hostx64\x64\dumpbin.exe'
  $sdkBin=Join-Path $sdk ('bin\'+$sdkVersion+'\x64')
  $resourceCompiler=Join-Path $sdkBin 'rc.exe';$manifestTool=Join-Path $sdkBin 'mt.exe'
  if($Target -eq 'Observer'){$compiler=Join-Path $framework 'csc.exe'}
  $tools=@($compiler,$linker,$dumpbin,$resourceCompiler,$manifestTool)
  $nativeInputs=@()
  if($Target -ne 'Observer'){
    $nativeInputs=@((Join-Path $toolset 'include\vcruntime.h'),(Join-Path $sdk ('Include\'+$sdkVersion+'\um\Windows.h')),
      (Join-Path $sdk ('Include\'+$sdkVersion+'\shared\winerror.h')),(Join-Path $sdk ('Include\'+$sdkVersion+'\ucrt\stdlib.h')),
      (Join-Path $sdk ('Lib\'+$sdkVersion+'\ucrt\x64\libucrt.lib')))
    foreach($library in @('libcmt.lib','libcpmt.lib','libvcruntime.lib','oldnames.lib')){$nativeInputs+=Join-Path $toolset ('lib\x64\'+$library)}
    foreach($library in @('kernel32.lib','advapi32.lib','bcrypt.lib','ole32.lib','oleaut32.lib','taskschd.lib','uuid.lib')){
      $nativeInputs+=Join-Path $sdk ('Lib\'+$sdkVersion+'\um\x64\'+$library)
    }
  }
  foreach($file in $tools+$nativeInputs+$sources+$references){if(-not [IO.File]::Exists($file)){throw 'OWNER_NATIVE_BUILD_INPUT_MISSING'}
    Pin-BuildAncestors $file
    $pins.Add([IO.File]::Open($file,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read));$before[$file]=Digest $file
  }
  foreach($file in $tools+$nativeInputs+$references){Assert-InstalledToolPath $file}
  foreach($file in $tools+$references){Assert-MicrosoftSignature $file}
  $arguments=@('/nologo','/std:c++17','/EHsc','/MT','/W4','/WX','/O2','/DUNICODE','/D_UNICODE','/D_WIN32_WINNT=0x0A00',
    ('/I'+(Join-Path $toolset 'include')))
  foreach($include in @('ucrt','shared','um')){$arguments+='/I'+(Join-Path $sdk ('Include\'+$sdkVersion+'\'+$include))}
  if($Target -eq 'Launcher'){$arguments+='/FI'+(Join-Path $headers 'SovereignOwnerObservationConfigV1.h')}
  if($Target -eq 'Installer'){$arguments+='/FI'+(Join-Path $headers 'SovereignOwnerObservationPackageV1.h')}
  $arguments+=@($source,('/Fo'+$object),('/Fe'+$binary),'/link','/DEPENDENTLOADFLAG:0x800','/DYNAMICBASE','/HIGHENTROPYVA','/NXCOMPAT',
    '/SUBSYSTEM:WINDOWS','/ENTRY:wmainCRTStartup','/MANIFEST:EMBED',
    $(if($Target -eq 'Installer'){"/MANIFESTUAC:level='requireAdministrator' uiAccess='false'"}else{"/MANIFESTUAC:level='asInvoker' uiAccess='false'"}),
    ('/LIBPATH:'+(Join-Path $toolset 'lib\x64')),('/LIBPATH:'+(Join-Path $sdk ('Lib\'+$sdkVersion+'\um\x64'))),
    ('/LIBPATH:'+(Join-Path $sdk ('Lib\'+$sdkVersion+'\ucrt\x64'))),
    'kernel32.lib','advapi32.lib','bcrypt.lib','ole32.lib','oleaut32.lib','taskschd.lib','uuid.lib')
  if($Target -eq 'Observer'){
    $arguments=@('/nologo','/noconfig','/nostdlib+','/platform:x64','/target:winexe','/optimize+','/warnaserror+',
      '/main:Stephanos.Sovereign.OwnerObservation.OwnerObservationEntryV1',('/out:'+$binary),
      ('/resource:'+(Join-Path $headers 'Stephanos.OwnerObservation.ManifestV1')+',Stephanos.OwnerObservation.ManifestV1'))
    foreach($reference in $references){$arguments+='/reference:'+$reference}
    $arguments+=@($sources|Where-Object{$_ -like '*.cs'})
  }
  $compileResult=Invoke-OwnerCompilerInJobV1
  if($compileResult.ExitCode -ne 0){throw ('OWNER_NATIVE_BUILD_FAILED: '+$compileResult.StandardOutput+' '+$compileResult.StandardError)}
  Assert-BuildDescendantsExited
  $pins.Add([IO.File]::Open($binary,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read))
  Pin-BuildAncestors $binary
  if(([IO.FileInfo]::new($binary)).Length -gt 16777216){throw 'OWNER_NATIVE_IMAGE_BOUND'}
  $image=[IO.File]::ReadAllBytes($binary)
  if($image.Length -lt 512 -or [BitConverter]::ToUInt16($image,0) -ne 0x5a4d){throw 'OWNER_NATIVE_PE_UNPROVEN'}
  $pe=[BitConverter]::ToUInt32($image,0x3c)
  if($pe -lt 64 -or $pe -gt ($image.Length-264) -or [BitConverter]::ToUInt32($image,$pe) -ne 0x4550 -or
    [BitConverter]::ToUInt16($image,$pe+4) -ne 0x8664 -or [BitConverter]::ToUInt16($image,$pe+20) -lt 240 -or
    [BitConverter]::ToUInt16($image,$pe+24) -ne 0x20b -or [BitConverter]::ToUInt16($image,$pe+92) -ne 2 -or
    [BitConverter]::ToUInt32($image,$pe+132) -lt 15){throw 'OWNER_NATIVE_GUI_X64_PE_REQUIRED'}
  $managedEntry=[BitConverter]::ToUInt32($image,$pe+248) -ne 0
  if($managedEntry -ne ($Target -eq 'Observer')){throw 'OWNER_NATIVE_PE_ROLE_UNPROVEN'}
  foreach($file in $before.Keys){if((Digest $file) -cne $before[$file]){throw 'OWNER_NATIVE_BUILD_INPUT_CHANGED'}}
  # The PE flag protects static dependency resolution before any entrypoint.
  if($Target -ne 'Observer'){
    $loadConfig=Invoke-OwnerPeInspectionInJobV1 -Inspection loadconfig
    if($loadConfig -notmatch '(?im)^\s*0?800\s+Dependent Load Flag[s]?\s*$'){throw 'OWNER_NATIVE_PREENTRY_DLL_POLICY_UNPROVEN'}
    $imports=Invoke-OwnerPeInspectionInJobV1 -Inspection imports
    if($imports -match '(?i)mscoree\.dll|vcruntime[0-9_a-z]*\.dll|msvcp[0-9_a-z]*\.dll|ucrtbase\.dll'){throw 'OWNER_NATIVE_STATIC_RUNTIME_UNPROVEN'}
  }
  if($Target -eq 'Fixtures'){
    $junctionTarget=Join-Path $output 'fixture-junction-target'
    $junction=Join-Path $output 'fixture-junction'
    if([IO.Directory]::Exists($junctionTarget) -or [IO.Directory]::Exists($junction)){throw 'OWNER_NATIVE_FIXTURE_PATH_COLLISION'}
    New-Item -ItemType Directory -Path $junctionTarget | Out-Null
    New-Item -ItemType Junction -Path $junction -Target $junctionTarget | Out-Null
    $fixture=[Diagnostics.ProcessStartInfo]::new($binary);$fixture.UseShellExecute=$false;$fixture.CreateNoWindow=$true
    $fixture.WorkingDirectory=$output;$fixture.RedirectStandardOutput=$true;$fixture.RedirectStandardError=$true
    $test=[Diagnostics.Process]::Start($fixture)
    try{$testOut=$test.StandardOutput.ReadToEndAsync();$testError=$test.StandardError.ReadToEndAsync()
      if(-not $test.WaitForExit(10000) -or $test.ExitCode -ne 0 -or -not $testOut.Wait(1000) -or -not $testError.Wait(1000)){
        throw ('OWNER_NATIVE_FIXTURES_FAILED: '+$(if($testOut.IsCompleted){$testOut.Result})+' '+$(if($testError.IsCompleted){$testError.Result}))
      }
      if($testOut.Result.Trim() -cne 'OWNER_OBSERVER_NATIVE_FIXTURES_PASS' -or $testError.Result.Trim() -cne ''){throw 'OWNER_NATIVE_FIXTURE_TERMINAL_UNPROVEN'}
    }finally{$test.Dispose()}
  }
  Assert-BuildDescendantsExited
  [ordered]@{schemaVersion='stephanos.owner-observer-native-build.v1';target=$Target;imagePath=$binary;sha256=(Digest $binary);
    compilerPath=$compiler;compilerSha256=$before[$compiler];toolsetVersion=([IO.Path]::GetFileName($toolset));sdkVersion=$sdkVersion;
    installedToolDiscovery=$installedToolDiscovery;discoverySha256=$(if($installedToolDiscovery){$before[$discoveryFiles[0]]}else{$null});
    sourceBeforeAfterStable=$true;compilerDescendantsExited=$true;
    windowsGuiSubsystem=$true;x64Image=$true;managedEntry=$managedEntry;
    preEntrySystem32Imports=($Target -ne 'Observer');staticRuntime=($Target -ne 'Observer');
    fixtureExecuted=($Target -eq 'Fixtures');fixturePassed=($Target -eq 'Fixtures');
    installed=$false;operatorApproved=$false;runtimeQualificationGranted=$false}|ConvertTo-Json -Compress
}finally{
  if($script:OwnerObserverCompilerCustodyUnresolvedV1){$script:OwnerObserverNativeBuildUnreleasedPinsV1=$pins}
  else{for($index=$pins.Count-1;$index -ge 0;$index--){$pins[$index].Dispose()}}
}
