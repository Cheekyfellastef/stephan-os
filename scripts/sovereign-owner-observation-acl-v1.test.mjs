import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {renderOwnerObservationClientPowerShellV1} from '../shared/agents/sovereignOwnerObservationClientBootstrapV1.mjs';

const fixturePath=fileURLToPath(new URL('./fixtures/sovereign-owner-observation-acl-v1.json',import.meta.url));
const bytes=readFileSync(fixturePath),fixture=JSON.parse(bytes);
const clientPath=fileURLToPath(new URL('./windows/sovereign-owner-observation-client-v1.ps1',import.meta.url));
const client=readFileSync(clientPath,'utf8').replaceAll('\r\n','\n');
const identityPath=fileURLToPath(new URL('./windows/SovereignOwnerObservationIdentityV1.cs',import.meta.url));
const identity=readFileSync(identityPath,'utf8');
const buildPath=fileURLToPath(new URL('./windows/build-sovereign-owner-observer-native-v1.ps1',import.meta.url));
const build=readFileSync(buildPath,'utf8').replaceAll('\r\n','\n');
function fixedAclFunction(source,next){
 const marker='function script:Assert-SovereignOwnerObservationAclV1 {';
 assert.equal(source.split(marker).length,2);
 const start=source.indexOf(marker),end=source.indexOf(next,start);
 assert.ok(end>start);return source.slice(start,end);
}

test('shared ACL vectors cover each fixed descriptor role and dangerous descriptor shape',()=>{
 assert.equal(fixture.schemaVersion,'stephanos.owner-observer-acl-fixture.v1');
 assert.equal(fixture.vectors.length,36);assert.equal(new Set(fixture.vectors.map(row=>row.name)).size,36);
 for(const row of fixture.vectors){assert.deepEqual(Object.keys(row).sort(),[row.binaryBase64?'binaryBase64':'sddl','expected','name','role'].sort());assert.equal(typeof row.expected,'boolean');}
 for(const role of ['package','os-ancestor','os-tool']){assert.ok(fixture.vectors.some(row=>row.role===role&&row.expected));assert.ok(fixture.vectors.some(row=>row.role===role&&!row.expected));}
 for(const name of ['package NULL DACL','package missing DACL','package empty protected DACL denies access','package object ACE unsupported','package callback ACE unsupported','package audit flag unsupported','package inherit-only untrusted writer','OS tool trusted inherited shape','OS ancestor permits sibling creation only'])assert.ok(fixture.vectors.some(row=>row.name===name));
});

test('pre-entry and compiled ACL consumers use the fixed raw descriptor policy',()=>{
 assert.equal(renderOwnerObservationClientPowerShellV1(),client);
 assert.match(client,/RawSecurityDescriptor\]::new\(\$acl\.GetSecurityDescriptorBinaryForm\(\),0\)/);
 assert.match(client,/Assert-SovereignOwnerObservationAclV1 \$descriptor \$role/);
 assert.doesNotMatch(client,/GetAccessRules/);assert.doesNotMatch(identity,/GetAccessRules/);
 assert.equal((identity.match(/OwnerObservationAclPolicyV1\.VerifyFileSystem\(acl,/g)||[]).length,2);
 assert.match(identity,/descriptor\.DiscretionaryAcl!=null/);assert.match(identity,/ControlFlags\.DiscretionaryAclProtected/);
 assert.match(identity,/ace!=null && !ace\.IsCallback/);
 assert.equal(fixedAclFunction(build,'function Assert-InstalledToolAcl('),fixedAclFunction(client,'function script:Select-SovereignOwnerObservationArtifactV1 {'));
 assert.match(build,/RawSecurityDescriptor\]::new\(\$acl\.GetSecurityDescriptorBinaryForm\(\),0\)/);
 assert.match(build,/Assert-SovereignOwnerObservationAclV1 \$descriptor \$role/);
 assert.doesNotMatch(build,/GetAccessRules|Get-Acl/);
 assert.ok(build.includes(String.raw`$role=if($path -cin @('C:\','C:\Program Files','C:\Program Files (x86)')){'os-ancestor'}else{'os-tool'}`));
});

test('actual fresh WinPS and compiled C# share all adversarial raw descriptor verdicts',{skip:process.platform!=='win32',timeout:60000},()=>{
 const directory=mkdtempSync(join(tmpdir(),'stph-owner-acl-'));
 const literal=value=>"'"+value.replaceAll("'","''")+"'";
 const units=['SovereignOwnerObservationNativeV1.cs','SovereignOwnerObservationIdentityV1.cs','SovereignOwnerObservationPipeV1.cs'].map(name=>fileURLToPath(new URL('./windows/'+name,import.meta.url)));
 const source=String.raw`$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$source=(@(__UNITS__)|ForEach-Object{[IO.File]::ReadAllText($_)}) -join [Environment]::NewLine
Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.Web.Extensions','System.Core' -ErrorAction Stop
$assembly=[Stephanos.Sovereign.OwnerObservation.ObserverSourceMemberV1].Assembly
$type=$assembly.GetType('Stephanos.Sovereign.OwnerObservation.OwnerObservationAclPolicyV1',$true)
$verify=$type.GetMethod('Verify',[Reflection.BindingFlags]'NonPublic,Static')
$verifyFile=$type.GetMethod('VerifyFileSystem',[Reflection.BindingFlags]'NonPublic,Static')
$bytes=[IO.File]::ReadAllBytes(__INPUT__)
$sha=[Security.Cryptography.SHA256]::Create();try{$digest=([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
if($digest -cne '__HASH__'){throw 'ACL_VECTOR_INPUT_CHANGED'}
$json=[Web.Script.Serialization.JavaScriptSerializer]::new();$json.MaxJsonLength=65536;$json.RecursionLimit=8
$fixture=$json.DeserializeObject([Text.UTF8Encoding]::new($false,$true).GetString($bytes))
$client=[IO.File]::ReadAllText(__CLIENT__).Replace([string][char]13,'')
$start=$client.IndexOf('function script:Assert-SovereignOwnerObservationAclV1 {',[StringComparison]::Ordinal)
$end=$client.IndexOf('function script:Select-SovereignOwnerObservationArtifactV1 {',$start,[StringComparison]::Ordinal)
if($start -lt 0 -or $end -le $start){throw 'ACL_LITERAL_FUNCTION_UNPROVEN'}
. ([ScriptBlock]::Create($client.Substring($start,$end-$start)))
$build=[IO.File]::ReadAllText(__BUILD__).Replace([string][char]13,'')
$buildStart=$build.IndexOf('function script:Assert-SovereignOwnerObservationAclV1 {',[StringComparison]::Ordinal)
$buildEnd=$build.IndexOf('function Assert-InstalledToolAcl(',$buildStart,[StringComparison]::Ordinal)
$toolEnd=$build.IndexOf('function Assert-InstalledToolPath(',$buildEnd,[StringComparison]::Ordinal)
if($buildStart -lt 0 -or $buildEnd -le $buildStart -or $toolEnd -le $buildEnd -or $build.Substring($buildStart,$buildEnd-$buildStart) -cne $client.Substring($start,$end-$start)){throw 'ACL_BUILD_LITERAL_PROJECTION_UNPROVEN'}
# Execute the exact build projection and its actual file-security wrapper.
. ([ScriptBlock]::Create($build.Substring($buildStart,$toolEnd-$buildStart)))
$PSModuleAutoLoadingPreference='None'
$count=0;$fileSystemCount=0
foreach($row in $fixture.vectors){
 # Every row must parse as a raw descriptor. Syntax rejection is not a policy test.
 try{if($row.ContainsKey('binaryBase64')){$descriptor=[Security.AccessControl.RawSecurityDescriptor]::new([Convert]::FromBase64String([string]$row.binaryBase64),0)}else{$descriptor=[Security.AccessControl.RawSecurityDescriptor]::new([string]$row.sddl)}}catch{throw ('ACL_VECTOR_DESCRIPTOR_PARSE_FAILED:'+$row.name)}
 $binary=[byte[]]::new($descriptor.BinaryLength);$descriptor.GetBinaryForm($binary,0)
 $descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($binary,0)
 $psAccepted=$false;$csAccepted=$false
 try{Assert-SovereignOwnerObservationAclV1 $descriptor ([string]$row.role);$psAccepted=$true}
 catch{if($_.Exception.Message -cnotmatch '^OWNER_OBSERVATION_ACL_[A-Z0-9_]+$'){throw ('ACL_PS_UNEXPECTED_EXCEPTION:'+$row.name+':'+$_.Exception.Message)}}
 try{[void]$verify.Invoke($null,[object[]]@($descriptor,[string]$row.role));$csAccepted=$true}
 catch{
  $cause=$_.Exception;$depth=0
  while($cause.GetType().FullName -cin @('System.Reflection.TargetInvocationException','System.Management.Automation.MethodInvocationException')){if($depth++ -ge 4 -or $null -eq $cause.InnerException){throw 'ACL_UNKNOWN_WRAPPER'};$cause=$cause.InnerException}
  if($cause.GetType().FullName -cne 'Stephanos.Sovereign.OwnerObservation.ObservationDeniedV1' -or $cause.Message -cnotmatch '^OWNER_OBSERVATION_ACL_[A-Z0-9_]+$'){throw 'ACL_CS_UNEXPECTED_EXCEPTION'}
 }
 if($psAccepted -ne [bool]$row.expected -or $csAccepted -ne [bool]$row.expected){throw ('ACL_VECTOR_DISPOSITION_MISMATCH:'+$row.name)}
 # Exercise the actual FileSystemSecurity -> raw descriptor boundary too.
 if($row.role -ceq 'package' -and $row.name -cin @('package NULL DACL','package missing DACL','package inherited unprotected safe grants','package exact protected grants','package empty protected DACL denies access')){
  $file=[Security.AccessControl.FileSecurity]::new();$file.SetSecurityDescriptorBinaryForm($binary)
  $accepted=$false
  try{[void]$verifyFile.Invoke($null,[object[]]@($file,[string]$row.role));$accepted=$true}catch{
   $cause=$_.Exception;while($null -ne $cause.InnerException){$cause=$cause.InnerException}
   if($cause.GetType().FullName -cne 'Stephanos.Sovereign.OwnerObservation.ObservationDeniedV1' -or $cause.Message -cnotmatch '^OWNER_OBSERVATION_ACL_[A-Z0-9_]+$'){throw 'ACL_FILESYSTEM_UNEXPECTED_EXCEPTION'}
  }
  if($accepted -ne [bool]$row.expected){throw ('ACL_FILESYSTEM_DISPOSITION_MISMATCH:'+$row.name)}
  $fileSystemCount++
 }
 $count++
}
if($fileSystemCount -ne 5){throw 'ACL_FILESYSTEM_VECTORS_INCOMPLETE'}
$toolCount=0
foreach($fixed in @('C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe','C:\Windows\System32\taskschd.dll','C:\Program Files\Git\cmd\git.exe')){
 $current=$fixed
 while($current -cne ''){Assert-InstalledToolAcl $current;$toolCount++;$next=[IO.Path]::GetDirectoryName($current);if($null -eq $next -or $next -ceq $current){break};$current=$next}
}
if($toolCount -lt 10){throw 'ACL_ACTUAL_TOOL_BOUNDARY_UNPROVEN'}
[Console]::WriteLine('OWNER_ACL_NATIVE_PARITY_PASS='+$count+';filesystem='+$fileSystemCount+';actualToolChains=3;runtimeProof=false')
`.replace('__UNITS__',units.map(literal).join(',')).replace('__INPUT__',literal(fixturePath)).replace('__CLIENT__',literal(clientPath)).replace('__BUILD__',literal(buildPath)).replace('__HASH__',createHash('sha256').update(bytes).digest('hex'));
 try{
  const driver=join(directory,'verify.ps1');writeFileSync(driver,source,{encoding:'utf8',flag:'wx'});
  const out=execFileSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',driver],{encoding:'utf8',timeout:60000,maxBuffer:65536});
  assert.match(out,/OWNER_ACL_NATIVE_PARITY_PASS=36;filesystem=5;actualToolChains=3;runtimeProof=false/);
 }finally{assert.ok(directory.startsWith(join(tmpdir(),'stph-owner-acl-')));rmSync(directory,{recursive:true,force:true});}
});
