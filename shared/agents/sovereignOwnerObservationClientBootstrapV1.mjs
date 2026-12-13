// Canonical fixed normal-token bootstrap. PS projection is verified byte-for-byte.
import {createHash} from 'node:crypto';
const source=String.raw`# Source-owned normal-token loader; never compiles or elevates.
param([switch]$SignedExecutorKeeper,[string]$ExpectedSourceHead='')
$ErrorActionPreference = 'Stop'
$PSModuleAutoLoadingPreference = 'None'
function script:New-SovereignOwnerObservationPinApiV1 {
        $assembly = [AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('Stephanos.OwnerObserverClientPinsV1'),[Reflection.Emit.AssemblyBuilderAccess]::Run)
        $builder = $assembly.DefineDynamicModule('Native').DefineType('Stephanos.OwnerObserverClientPinsV1',[Reflection.TypeAttributes]'Public,Abstract,Sealed')
        foreach ($row in @(
            @('CreateFileW',[IntPtr],[type[]]@([string],[uint32],[uint32],[IntPtr],[uint32],[uint32],[IntPtr])),
            @('GetFileInformationByHandle',[bool],[type[]]@([Microsoft.Win32.SafeHandles.SafeFileHandle],[IntPtr]))
        )) {
            $method=$builder.DefinePInvokeMethod($row[0],'C:\Windows\System32\kernel32.dll',$row[0],[Reflection.MethodAttributes]'Public,Static,PinvokeImpl',[Reflection.CallingConventions]::Standard,$row[1],$row[2],[Runtime.InteropServices.CallingConvention]::Winapi,[Runtime.InteropServices.CharSet]::Unicode)
            $method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
        }
        return $builder.CreateType()
}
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
function script:Select-SovereignOwnerObservationArtifactV1 {
    param([string]$Root)
    $attributes=[IO.File]::GetAttributes($Root)
    if(($attributes-band 0x410)-ne 0x10){throw 'OWNER_OBSERVATION_ARTIFACT_ROOT_UNSAFE'}
    $iterator=[IO.Directory]::EnumerateFileSystemEntries($Root).GetEnumerator()
    try {
        if(-not $iterator.MoveNext()){throw 'OWNER_OBSERVATION_ARTIFACT_MISSING'}
        $candidate=[string]$iterator.Current
        if($iterator.MoveNext()){throw 'OWNER_OBSERVATION_ARTIFACT_AMBIGUOUS'}
    } finally {([IDisposable]$iterator).Dispose()}
    $head=[IO.Path]::GetFileName($candidate)
    if($head -cnotmatch '^[a-f0-9]{40}$' -or ([IO.File]::GetAttributes($candidate)-band 0x410)-ne 0x10){throw 'OWNER_OBSERVATION_ARTIFACT_UNSAFE'}
    return $head
}
function script:Open-SovereignOwnerObservationProtectedEntryV1 {
    $sourceRoot = 'C:\Users\Stephan Callear\Documents\GitHub\stephan-os'
    $protectedRoot = 'C:\Program Files\Stephanos\SovereignOwnerObserverV1'
    $head = [IO.File]::ReadAllText([IO.Path]::Combine($sourceRoot,'.git\refs\heads\main')).Trim()
    if ($head -cnotmatch '^[a-f0-9]{40}$') { throw 'OWNER_OBSERVATION_SOURCE_HEAD_UNPROVEN' }
    if ($ExpectedSourceHead -and ($ExpectedSourceHead -cnotmatch '^[a-f0-9]{40}$' -or $ExpectedSourceHead -cne $head)) { throw 'OWNER_OBSERVATION_EXPECTED_HEAD_MISMATCH' }
    $currentHead=$head; $head=Select-SovereignOwnerObservationArtifactV1 $protectedRoot
    $version = [IO.Path]::Combine($protectedRoot,$head)
    $helper = [IO.Path]::Combine($version,'observer.exe')
    $launcher = [IO.Path]::Combine($version,'observer-launcher.exe')
    $receipt = [IO.Path]::Combine($version,'installation.json')
    $pins = [Collections.Generic.List[IDisposable]]::new()
    try {
        [void][Reflection.Assembly]::Load('System.Web.Extensions, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35')
        $json=[Web.Script.Serialization.JavaScriptSerializer]::new();$json.MaxJsonLength=16384;$json.RecursionLimit=8
        # Literal normal-token native reads pin real directory handles before
        # entry evaluation. Metadata-only handles do not prove rename exclusion.
        $native=New-SovereignOwnerObservationPinApiV1
        foreach ($directory in @('C:\','C:\Program Files','C:\Program Files\Stephanos',$protectedRoot,$version)) {
            $raw=$native::CreateFileW($directory,2147483648,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
            $pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$pins.Add($pin)
            $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
            try {
                if($pin.IsInvalid -or -not $native::GetFileInformationByHandle($pin,$info) -or
                    ([Runtime.InteropServices.Marshal]::ReadInt32($info)-band 0x410)-ne 0x10) { throw 'OWNER_OBSERVATION_REAL_ANCESTOR_PIN_UNPROVEN' }
            } finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($info) }
        }
        foreach ($entry in @('C:\', 'C:\Program Files', 'C:\Program Files\Stephanos', $protectedRoot, $version, $helper, $launcher, $receipt)) {
            $attributes = [IO.File]::GetAttributes($entry)
            if (($attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'OWNER_OBSERVATION_INSTALL_REPARSE_REFUSED' }
            $acl = if ([IO.Directory]::Exists($entry)) { [IO.Directory]::GetAccessControl($entry) } else { [IO.File]::GetAccessControl($entry) }
            $ancestor = $entry -cin @('C:\', 'C:\Program Files')
            $descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($acl.GetSecurityDescriptorBinaryForm(),0)
            $role=if($ancestor){'os-ancestor'}else{'package'}
            Assert-SovereignOwnerObservationAclV1 $descriptor $role
        }
        $binaryPin = [IO.FileStream]::new($helper, 'Open', 'Read', 'Read'); $pins.Add($binaryPin)
        $launcherPin = [IO.FileStream]::new($launcher, 'Open', 'Read', 'Read'); $pins.Add($launcherPin)
        $receiptPin = [IO.FileStream]::new($receipt, 'Open', 'Read', 'Read'); $pins.Add($receiptPin)
        if ($binaryPin.Length -lt 1024 -or $binaryPin.Length -gt 2097152 -or $receiptPin.Length -lt 2 -or $receiptPin.Length -gt 8192) { throw 'OWNER_OBSERVATION_INSTALL_BOUND' }
        $reader = [IO.StreamReader]::new($receiptPin, [Text.UTF8Encoding]::new($false, $true), $false, 1024, $true)
        try { $installation = $json.DeserializeObject($reader.ReadToEnd()) } finally { $reader.Dispose() }
        [string[]]$keys=@($installation.Keys);[Array]::Sort($keys,[StringComparer]::Ordinal)
        if (($keys -join '|') -cne 'HelperSha256|LauncherSha256|ManifestSha256|OperatorSid|SchemaVersion|SourceHead|SourceTree' -or
            $installation.SchemaVersion -cne 'stephanos.owner-observer-installation.v1' -or $installation.SourceHead -cne $head -or
            $installation.HelperSha256 -cnotmatch '^[a-f0-9]{64}$' -or $installation.LauncherSha256 -cnotmatch '^[a-f0-9]{64}$') { throw 'OWNER_OBSERVATION_INSTALL_RECEIPT_UNPROVEN' }
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
        try { if ($identity.User.Value -cne $installation.OperatorSid -or $identity.ImpersonationLevel -ne [Security.Principal.TokenImpersonationLevel]::None -or
            ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'OWNER_OBSERVATION_LIMITED_OPERATOR_REQUIRED' } }
        finally { $identity.Dispose() }
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $hash = ([BitConverter]::ToString($sha.ComputeHash($binaryPin))).Replace('-', '').ToLowerInvariant() } finally { $sha.Dispose() }
        if ($hash -cne $installation.HelperSha256) { throw 'OWNER_OBSERVATION_INSTALL_BYTES_UNPROVEN' }
        $sha=[Security.Cryptography.SHA256]::Create()
        try{$launcherHash=([BitConverter]::ToString($sha.ComputeHash($launcherPin))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
        if($launcherHash -cne $installation.LauncherSha256){throw 'OWNER_OBSERVATION_LAUNCHER_BYTES_UNPROVEN'}
        return [pscustomobject]@{ Helper = $helper; SourceHead = $currentHead; ArtifactSourceHead=$head; Pins = $pins }
    } catch { for ($index = $pins.Count - 1; $index -ge 0; $index--) { $pins[$index].Dispose() }; throw }
}
function script:Start-SovereignOwnerCompanionV1 {
    param($Entry,[bool]$Signed)
    $argument=if($Signed){'--signed-executor-client-v1'}else{'--caretaker-client-v1'}
    $start=[Diagnostics.ProcessStartInfo]::new($Entry.Helper,$argument)
    $start.UseShellExecute=$false;$start.CreateNoWindow=$true
    $start.RedirectStandardInput=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
    $start.EnvironmentVariables.Clear()
    foreach($pair in @(@('SystemRoot','C:\Windows'),@('windir','C:\Windows'),@('PATH','C:\Windows\System32'),@('USERPROFILE','C:\Users\Stephan Callear'),@('TEMP','C:\Users\Stephan Callear\AppData\Local\Temp'),@('TMP','C:\Users\Stephan Callear\AppData\Local\Temp'))){$start.EnvironmentVariables[$pair[0]]=$pair[1]}
    return [Diagnostics.Process]::Start($start)
}
function script:Open-SovereignOwnerObservationSessionV1 {
    $entry = Open-SovereignOwnerObservationProtectedEntryV1
    $child = $null
    try {
        $child=Start-SovereignOwnerCompanionV1 $entry $false
        $session=[pscustomobject]@{Child=$child;Entry=$entry;Clock=[Diagnostics.Stopwatch]::StartNew();Binding='';Sequence=0;Closed=$false;Finished=$false}
        $ready=Read-SovereignOwnerCompanionFrameV1 $session
        if($ready.Count -ne 7 -or $ready[0] -cne 'STEPHANOS_CARETAKER_OBSERVATION_V1' -or $ready[1] -cne 'READY' -or $ready[2] -cne $entry.SourceHead -or $ready[3] -cne $entry.ArtifactSourceHead -or
            $ready[4] -cnotmatch ('^caretaker-'+$entry.ArtifactSourceHead+'-[a-f0-9]{1,16}-[a-f0-9]{1,16}$') -or $ready[5] -cnotmatch '^[a-f0-9]{64}$' -or $ready[6] -cnotmatch '^[a-f0-9]{32}$'){throw 'OWNER_OBSERVATION_COMPANION_BINDING_UNPROVEN'}
        $session.Binding=($ready[2..6]-join '|')
        $session.PSObject.Methods.Add([Management.Automation.PSScriptMethod]::new('Observe',{
            param([string]$Domain)
            if($Domain -cnotin @('GOVERNOR','CORE','COMMANDER')){throw 'OWNER_OBSERVATION_COMPANION_DOMAIN_REFUSED'}
            $this.Sequence++;$this.Child.StandardInput.WriteLine('OBSERVE|'+$this.Sequence+'|'+$Domain)
            $frame=Read-SovereignOwnerCompanionFrameV1 $this
            if($frame.Count -ne 11 -or $frame[1] -cne 'OBSERVED' -or ($frame[2..6]-join '|') -cne $this.Binding -or $frame[7] -cne [string]$this.Sequence -or $frame[8] -cne $Domain){throw 'OWNER_OBSERVATION_COMPANION_RESPONSE_UNPROVEN'}
            $observed=[DateTimeOffset]::Parse($frame[9]).UtcDateTime
            if(([DateTime]::UtcNow-$observed).TotalMilliseconds -lt 0 -or ([DateTime]::UtcNow-$observed).TotalMilliseconds -gt 1500){throw 'OWNER_OBSERVATION_COMPANION_RESPONSE_STALE'}
            $json=[Web.Script.Serialization.JavaScriptSerializer]::new();$json.MaxJsonLength=16384;$json.RecursionLimit=8
            $result=$json.DeserializeObject($frame[10])
            if($result.Complete -isnot [bool] -or -not $result.Complete -or $result.Domain -cne $Domain -or $result.SourceHead -cne $this.Entry.SourceHead -or
                $result.ExecutionAuthority -isnot [bool] -or $result.ExecutionAuthority -ne $false -or $result.CustodyReleased -isnot [bool] -or $result.CustodyReleased -ne $false){throw 'OWNER_OBSERVATION_COMPANION_RESULT_UNPROVEN'}
            return $result
        }))
        $session.PSObject.Methods.Add([Management.Automation.PSScriptMethod]::new('Finish',{
            $this.Sequence++;$this.Child.StandardInput.WriteLine('FINISH|'+$this.Sequence)
            $frame=Read-SovereignOwnerCompanionFrameV1 $this -AllowExit
            if($frame.Count -ne 8 -or $frame[1] -cne 'FINISHED' -or ($frame[2..6]-join '|') -cne $this.Binding -or $frame[7] -cne [string]$this.Sequence -or
                -not $this.Child.WaitForExit(2000) -or $this.Child.ExitCode -ne 0){throw 'OWNER_OBSERVATION_COMPANION_FINISH_UNPROVEN'}
            $this.Finished=$true
        }))
        $session.PSObject.Methods.Add([Management.Automation.PSScriptMethod]::new('Dispose',{
            if($this.Closed){return};$this.Closed=$true
            try{if(-not $this.Child.HasExited){$this.Child.Kill();[void]$this.Child.WaitForExit(2000)}}finally{$this.Child.Dispose();for($i=$this.Entry.Pins.Count-1;$i -ge 0;$i--){$this.Entry.Pins[$i].Dispose()}}
        }))
        return $session
    } catch {if($null -ne $child){try{if(-not $child.HasExited){$child.Kill();[void]$child.WaitForExit(2000)}}finally{$child.Dispose()}};for($i=$entry.Pins.Count-1;$i -ge 0;$i--){$entry.Pins[$i].Dispose()};throw}
}
function script:Read-SovereignOwnerCompanionFrameV1 {
    param($Session,[switch]$AllowExit)
    if($Session.Closed -or $Session.Clock.ElapsedMilliseconds -ge 30000 -or (-not $AllowExit -and $Session.Child.HasExited)){throw 'OWNER_OBSERVATION_COMPANION_NOT_LIVE'}
    $read=$Session.Child.StandardOutput.ReadLineAsync()
    if(-not $read.Wait(5000)){throw 'OWNER_OBSERVATION_COMPANION_FRAME_DEADLINE'}
    $line=$read.Result
    if($null -eq $line -or $line.Length -gt 16384 -or $line -cmatch '[^\x20-\x7e]' -or -not $line.StartsWith('STEPHANOS_CARETAKER_OBSERVATION_V1|',[StringComparison]::Ordinal)){throw 'OWNER_OBSERVATION_COMPANION_FRAME_UNPROVEN'}
    return ,$line.Split('|')
}
if ($SignedExecutorKeeper) {
    $entry=$null;$child=$null
    try {
        $entry=Open-SovereignOwnerObservationProtectedEntryV1;$child=Start-SovereignOwnerCompanionV1 $entry $true
        $clock=[Diagnostics.Stopwatch]::StartNew();$stderr=$child.StandardError.ReadToEndAsync()
        for($step=0;$step -lt 65;$step++) {
            if($clock.ElapsedMilliseconds -ge 28000){throw 'OWNER_OBSERVATION_RELAY_DEADLINE'}
            $read=$child.StandardOutput.ReadLineAsync();if(-not $read.Wait(6000)){throw 'OWNER_OBSERVATION_RELAY_OUTPUT_DEADLINE'}
            $line=$read.Result
            if($null -eq $line -or $line.Length -gt 2048 -or $line -cmatch '[^\x20-\x7e]' -or -not $line.StartsWith('STEPHANOS_SIGNED_EXECUTOR_V1|',[StringComparison]::Ordinal)){throw 'OWNER_OBSERVATION_RELAY_FRAME_UNPROVEN'}
            [Console]::WriteLine($line);[Console]::Out.Flush()
            if($line.StartsWith('STEPHANOS_SIGNED_EXECUTOR_V1|HOLD|',[StringComparison]::Ordinal)){exit 2}
            if($line.StartsWith('STEPHANOS_SIGNED_EXECUTOR_V1|FINISHED|',[StringComparison]::Ordinal)) {
                if(-not $child.WaitForExit(2000)-or $child.ExitCode -ne 0 -or -not $stderr.Wait(1000)-or $stderr.Result.Length -ne 0){throw 'OWNER_OBSERVATION_RELAY_FINISH_UNPROVEN'}
                exit 0
            }
            $inputLine=[Console]::In.ReadLineAsync();if(-not $inputLine.Wait(5000)){throw 'OWNER_OBSERVATION_RELAY_INPUT_DEADLINE'}
            $command=$inputLine.Result
            if($null -eq $command -or $command -cnotmatch '^(OBSERVE|FINISH)\|[1-9][0-9]?$'){throw 'OWNER_OBSERVATION_RELAY_COMMAND_REFUSED'}
            $child.StandardInput.WriteLine($command)
        }throw 'OWNER_OBSERVATION_RELAY_BOUND'
    }
    catch { $code='OWNER_OBSERVATION_PROTECTED_CLIENT_UNPROVEN';if($_.Exception.Message -cmatch '^OWNER_OBSERVATION_[A-Z0-9_]{1,100}$'){$code=$_.Exception.Message};[Console]::WriteLine('STEPHANOS_SIGNED_EXECUTOR_V1|HOLD|'+$code);exit 2 }
    finally {
        if($null -ne $child){try{if(-not $child.HasExited){$child.Kill();[void]$child.WaitForExit(2000)}}finally{$child.Dispose()}}
        if ($null -ne $entry) { for ($index = $entry.Pins.Count - 1; $index -ge 0; $index--) { $entry.Pins[$index].Dispose() } }
    }
}
`;
export function renderOwnerObservationClientPowerShellV1(){return source;}
export function ownerObservationClientBootstrapPayloadV1(){return Buffer.from(source,'utf8').toString('base64');}
export function buildOwnerObservationClientBootstrapV1(expectedHead){
 if(typeof expectedHead!=='string' || !/^[a-f0-9]{40}$/.test(expectedHead))throw new Error('OWNER_OBSERVATION_EXPECTED_HEAD_REFUSED');
 const bytes=Buffer.from(source,'utf8'),payload=ownerObservationClientBootstrapPayloadV1(),hash=createHash('sha256').update(bytes).digest('hex');
 if(bytes.length<1 || bytes.length>65536 || payload.length>87384)throw new Error('OWNER_OBSERVATION_LITERAL_BODY_BOUND');
 return `$ErrorActionPreference='Stop';$PSModuleAutoLoadingPreference='None';try{
$clock=[Diagnostics.Stopwatch]::StartNew();$chars=[char[]]::new(${payload.length});$offset=0
while($offset -lt $chars.Length){$remaining=5000-[int]$clock.ElapsedMilliseconds;if($remaining -le 0){throw 'OWNER_OBSERVATION_STARTUP_DEADLINE'};$read=[Console]::In.ReadAsync($chars,$offset,$chars.Length-$offset);if(-not $read.Wait($remaining)-or $read.Result -le 0){throw 'OWNER_OBSERVATION_STARTUP_TRUNCATED'};$offset+=$read.Result}
$end=[char[]]::new(1);$remaining=5000-[int]$clock.ElapsedMilliseconds;if($remaining -le 0){throw 'OWNER_OBSERVATION_STARTUP_DEADLINE'};$read=[Console]::In.ReadAsync($end,0,1);if(-not $read.Wait($remaining)-or $read.Result -ne 1 -or [int]$end[0] -ne 10){throw 'OWNER_OBSERVATION_STARTUP_FRAME_REFUSED'}
$payload=[string]::new($chars);$bytes=[Convert]::FromBase64String($payload);if($bytes.Length -ne ${bytes.length} -or [Convert]::ToBase64String($bytes) -cne $payload){throw 'OWNER_OBSERVATION_STARTUP_BYTES_REFUSED'}
$sha=[Security.Cryptography.SHA256]::Create();try{$hash=([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()};if($hash -cne '${hash}'){throw 'OWNER_OBSERVATION_STARTUP_HASH_MISMATCH'}
$body=[Text.UTF8Encoding]::new($false,$true).GetString($bytes);& ([ScriptBlock]::Create($body)) -SignedExecutorKeeper -ExpectedSourceHead '${expectedHead}';throw 'OWNER_OBSERVATION_STARTUP_RETURNED'
}catch{$code='OWNER_OBSERVATION_STARTUP_UNPROVEN';if($_.Exception.Message -cmatch '^OWNER_OBSERVATION_[A-Z0-9_]{1,100}$'){$code=$_.Exception.Message};[Console]::WriteLine('STEPHANOS_SIGNED_EXECUTOR_V1|HOLD|'+$code);exit 2}`;
}
