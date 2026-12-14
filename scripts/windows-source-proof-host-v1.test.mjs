import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,lstatSync,realpathSync,rmSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {win32} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {deflateRawSync} from 'node:zlib';
import {createCapturedSourceFixtureV1,renderCapturedSourceFixtureV1,projectCoreToolFixtureV1,readWindowsSourceFixtureHostV1} from './fixtures/windows-source-proof-host-v1.mjs';
import {CORE_RETIREMENT_SOURCE_PATHS_V1} from './sovereign-core-retirement-artifact-v1.mjs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const synthetic={toolset:String.raw`C:\Program Files\Microsoft Visual Studio\2022\Enterprise\VC\Tools\MSVC\14.45.12345`,sdkVersion:'10.0.26100.123',nodeImage:String.raw`C:\hostedtoolcache\windows\node\24.2.0\x64\node.exe`};
test('fixture tool projection changes only its enumerated literals and records both byte identities',()=>{
 const original=read('scripts/windows/build-sovereign-core-retirement-native-v1.ps1');
 const result=projectCoreToolFixtureV1('build-script',original,synthetic);
 assert.equal(result.receipt.qualification,'UNQUALIFIED');assert.equal(result.receipt.installed,false);
 assert.equal(result.receipt.runtimeQualificationGranted,false);assert.equal(result.receipt.projectionApplied,true);
 assert.notEqual(result.receipt.canonicalSha256,result.receipt.projectedSha256);
 assert.deepEqual(result.receipt.substitutions.map(row=>row.count),[1,1]);
 assert.equal(result.bytes.toString().replaceAll(synthetic.toolset,String.raw`C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207`).replaceAll(synthetic.sdkVersion,'10.0.26100.0'),original);
 for(const source of [original+'\n10.0.26100.0',original.replace('14.44.35207','14.44.00000')])assert.throws(()=>projectCoreToolFixtureV1('build-script',source,synthetic),/substitution count/);
 assert.throws(()=>projectCoreToolFixtureV1('arbitrary-source-rewrite',original,synthetic));
});
test('real production classes/selectors are outside every fixture projection domain',()=>{
 const helper=read('scripts/fixtures/windows-source-proof-host-v1.mjs');
 assert.doesNotMatch(helper,/writeFileSync\([^\n]*(?:SovereignCoreRetirementProtectedContext|sovereign-core-retirement-artifact-v1\.mjs)/);
 const source=read('scripts/windows/SovereignCoreRetirementProtectedContextV1.cs');
 assert.match(source,/CURRENT_FIXED_PREBOOT_LOCK_WITH_EXPECTED_BYTES/);
 assert.match(source,/CORE_ORIGINAL_SOURCE_OWNER_FILE_RELEASED_OR_CHANGED/);
 const fixed=read('scripts/windows/SovereignFixedRuntimeIdentityV1.cs');assert.match(fixed,/compiled<installed && installed<boot && boot<now/);
});
test('discovery keeps strict OS tools separate from explicitly unqualified captured Node input',()=>{
 const source=read('scripts/windows/sovereign-source-fixture-toolchain-v1.ps1');
 for(const evidence of ['Assert-InstalledToolPath','Assert-MicrosoftSignature','Assert-BuildDescendantsExited','SOURCE_FIXTURE_NODE_SIGNATURE_UNPROVEN','SOURCE_FIXTURE_NODE_ACL_WRITER_UNPROVEN','SOURCE_FIXTURE_TOOL_IDENTITY_CHANGED','SOURCE_FIXTURE_TOOL_HASH_CHANGED'])assert.ok(source.includes(evidence));
 assert.match(source,/TEST_INPUT_CAPTURED_NODE_NOT_PRODUCTION_TOOL/);assert.match(source,/installedRuntimeQualificationGranted=\$false/);
 assert.doesNotMatch(source,/SANDBOX_INERT|SetTokenInformation|AdjustTokenPrivileges|Register-ScheduledTask|runas/i);
});
test('generated root projection retains canonical request validation and physical private ownership',{skip:process.platform!=='win32'},()=>{
 const logical=String.raw`C:\Users\Stephan Callear\AppData\Local\Temp\CoreRetirementPrepared-${'a'.repeat(40)}-${'b'.repeat(32)}`;
 assert.throws(()=>createCapturedSourceFixtureV1('core','C:\\unqualified'));
 const scope=createCapturedSourceFixtureV1('core',logical);
 try{
  const inputs=[...CORE_RETIREMENT_SOURCE_PATHS_V1.map(path=>win32.join(scope.directory,'source',...path.split('/'))),win32.join(scope.directory,'headers','Stephanos.CoreRetirement.ManifestV1')].map(path=>({path,bytes:1,sha256:'c'.repeat(64)}));
  const result=renderCapturedSourceFixtureV1('core',scope.directory,'Guard',inputs);
  assert.equal(result.receipt.substitutions[0].count,18);assert.equal(result.script.includes(logical),false);
  assert.equal(result.receipt.projectionApplied,true);assert.equal(result.receipt.runtimeQualificationGranted,false);
  assert.throws(()=>renderCapturedSourceFixtureV1('core','C:\\unowned','Guard',inputs),/ownership/);
  writeFileSync(win32.join(scope.directory,'owned.txt'),'fixture');
 }finally{scope.dispose();}
});
test('actual installed compiler discovery returns measured source-only tool evidence',{skip:process.platform!=='win32',timeout:120000},()=>{
 const host=readWindowsSourceFixtureHostV1();assert.equal(host.ownedDiscoveryTerminal,true);
 assert.equal(host.installedRuntimeQualificationGranted,false);assert.equal(host.nodeImage,process.execPath);
 assert.match(host.compilerSha256,/^[a-f0-9]{64}$/);assert.ok(Object.keys(host.toolHashes).length>=20);
});
test('actual fixture Node descriptor policy rejects null, unrelated and unsupported authority',{skip:process.platform!=='win32'},()=>{
 const path=fileURLToPath(new URL('./windows/sovereign-source-fixture-toolchain-v1.ps1',import.meta.url)).replaceAll("'","''");
 const script=String.raw`$ErrorActionPreference='Stop'
. '__PATH__'
$runner='S-1-5-21-1-2-3-1001'
$cases=@(
 @('O:BAG:SYD:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FA;;;S-1-5-21-1-2-3-1001)',$true),
 @('O:BAG:SYD:(A;ID;GR;;;WD)',$true),
 @('O:BAG:SYD:NO_ACCESS_CONTROL',$false),
 @('O:BAG:SY',$false),
 @('O:BAG:SYD:P(A;;GW;;;WD)',$false),
 @('O:S-1-5-21-4-5-6-1000G:SYD:P(A;;GR;;;WD)',$false),
 @('O:BAG:SYD:P(OA;;GR;00000000-0000-0000-0000-000000000001;;WD)',$false))
foreach($case in $cases){
 $descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($case[0]);$accepted=$false
 try{Assert-SovereignSourceFixtureNodeDescriptorV1 $descriptor $runner;$accepted=$true}catch{if($_.Exception.Message-notmatch '^SOURCE_FIXTURE_NODE_ACL_'){throw}}
 if($accepted-ne$case[1]){throw 'FIXTURE_NODE_DESCRIPTOR_POLICY_MISMATCH'}
}
[Console]::Write('FIXTURE_NODE_POLICY_CASES=7;runtimeQualified=false')`.replace('__PATH__',path);
 const result=execFileSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',timeout:15000,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{SystemRoot:'C:\\Windows',WINDIR:'C:\\Windows',PATH:'C:\\Windows\\System32'}});
 assert.equal(result,'FIXTURE_NODE_POLICY_CASES=7;runtimeQualified=false');
});

const fixedImageToolSource=()=>read('scripts/windows/sovereign-source-fixture-toolchain-v1.ps1');
const fixedImagePrefix=()=>{
 const source=fixedImageToolSource(),start=source.indexOf('function Assert-SovereignSourceFixtureNodeDescriptorV1 {'),end=source.indexOf('function Get-SovereignSourceFixtureToolchainV1 {');
 assert.ok(start>=0&&end>start);return source.slice(start,end);
};
const fixedImagePrivatePrefix=()=>{
 const source=fixedImagePrefix(),boundary='  Export-ModuleMember -Function Read-SovereignSourceFixtureStageGitImageV1,Read-SovereignSourceFixtureStageNodeImageV1\n}\n';
 assert.equal(source.split(boundary).length-1,1);return source.slice(0,source.indexOf(boundary)+boundary.length);
};
const fixedImageHash=bytes=>createHash('sha256').update(bytes).digest('hex');
const psLiteral=value=>"'"+value.replaceAll("'","''")+"'";
const psPrefixData=prefix=>{
 const bytes=Buffer.from(prefix),packed=deflateRawSync(bytes);
 assert.ok(bytes.length>0&&bytes.length<=65536&&packed.length>0&&packed.length<=32768);
 return "$prefix=& {\n$encoded='"+packed.toString('base64')+"'\nif($encoded.Length-gt43692){throw 'FIXTURE_SOURCE_BASE64_BOUND'}\n$packed=[Convert]::FromBase64String($encoded)\n"+
  "if($packed.Length-lt1-or$packed.Length-gt32768){throw 'FIXTURE_SOURCE_COMPRESSED_BOUND'}\n"+
  "[void][Reflection.Assembly]::Load('System.IO.Compression, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089')\n"+
  "$inputBytes=[IO.MemoryStream]::new($packed,$false);$expanded=[IO.MemoryStream]::new();$inflate=$null\ntry{\n"+
  "$inflate=[IO.Compression.DeflateStream]::new($inputBytes,[IO.Compression.CompressionMode]::Decompress);$chunk=[byte[]]::new(4096)\n"+
  "while(($count=$inflate.Read($chunk,0,$chunk.Length))-gt0){if($expanded.Length+$count-gt65536-or$expanded.Length+$count-gt"+bytes.length+"){throw 'FIXTURE_SOURCE_EXPANDED_BOUND'};$expanded.Write($chunk,0,$count)}\n"+
  "$raw=$expanded.ToArray();if($raw.Length-ne"+bytes.length+"){throw 'FIXTURE_SOURCE_EXPANDED_LENGTH'}\n"+
  "$hash=[Security.Cryptography.SHA256]::Create();try{if(([BitConverter]::ToString($hash.ComputeHash($raw))).Replace('-','').ToLowerInvariant()-cne'"+fixedImageHash(bytes)+"'){throw 'FIXTURE_SOURCE_EXPANDED_HASH'}}finally{$hash.Dispose()}\n"+
  "return [Text.UTF8Encoding]::new($false,$true).GetString($raw)\n}catch{if($_.Exception.Message-notmatch'^FIXTURE_SOURCE_'){throw 'FIXTURE_SOURCE_DEFLATE_INVALID'};throw}finally{if($null-ne$inflate){$inflate.Dispose()};$expanded.Dispose();$inputBytes.Dispose()}\n}\n";
};
const psLoadPrefix=prefix=>psPrefixData(prefix)+"$outer=New-Module -ScriptBlock ([scriptblock]::Create($prefix))\n$inner=&$outer {$script:SourceFixtureFixedImagePrivateModuleV1}\n";
// Match libuv's non-verbatim quote_cmd_arg: only space, tab and quote trigger quoting.
const fixedWin32Quote=arg=>!arg.length||/[ \t"]/u.test(arg)?'"'+arg.replace(/(\\*)"/g,(_match,slashes)=>slashes+slashes+'\\"').replace(/(\\+)$/,slashes=>slashes+slashes)+'"':arg;
const fixedWin32ArgvUnits=argv=>argv.map(fixedWin32Quote).join(' ').length+1;
const runFixedImageModel=script=>{
 const image='C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',args=['-NoLogo','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'\n"+script];
 assert.ok([image,...args].every(arg=>!arg.includes('\0')));
 assert.ok(fixedWin32ArgvUnits([image,...args])<=32767,'fixed fixture quoted UTF16 argv exceeds Win32 bound');
 return execFileSync(image,args,{encoding:'utf8',windowsHide:true,maxBuffer:1048576,stdio:['ignore','pipe','pipe'],env:{SystemRoot:'C:\\Windows',WINDIR:'C:\\Windows',PATH:'C:\\Windows\\System32',PATHEXT:'.EXE',TEMP:tmpdir(),TMP:tmpdir()}});
};
test('fixed Stage image producers are zero-argument and keep the original toolchain facade exact',()=>{
 const source=fixedImageToolSource(),prefix=fixedImagePrefix(),facade=source.slice(source.indexOf('function Get-SovereignSourceFixtureToolchainV1 {'));
 assert.equal(fixedImageHash(facade),'e0c8d8db17ebb121e309e0b925e0e0ecc53544d3992d237b70992e5d9710f51a');
 assert.match(prefix,/Export-ModuleMember -Function Read-SovereignSourceFixtureStageGitImageV1,Read-SovereignSourceFixtureStageNodeImageV1/);
 assert.match(prefix,/New-SovereignSourceFixtureStageImageV1 'C:\\Program Files\\Git\\cmd\\git\.exe' \$false \$false/);
 assert.match(prefix,/\$links-lt1-or\$links-gt16-or\$length-lt1-or\$length-gt134217728/);
 assert.match(prefix,/OpenJS Foundation\|Node\\\.js Foundation\)\(\?:,\|\$\)/);
 assert.doesNotMatch(prefix,/Node\\\.js Foundation\|Node\\\.js\)/);
 assert.doesNotMatch(prefix,/CreateJobObject|AssignProcessToJobObject|Process\]::Start|Start-Process|vswhere|Add-Type|DefinePInvokeMethod\('CreateProcess/);
 assert.match(prefix,/6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da/);
 assert.match(prefix,/SOURCE_FIXTURE_STAGE_IMAGE_CAPTURE_HOLD GIT/);assert.match(prefix,/SOURCE_FIXTURE_STAGE_IMAGE_CAPTURE_HOLD NODE/);
 assert.match(prefix,/ReferenceEquals\(\$Receiver,\$context\.Capture\)/);
 assert.match(prefix,/SOURCE_FIXTURE_IMAGE_PUBLIC_METADATA_CHANGED/);
 for(const field of ['Path','Bytes','Sha256','LinkCount','Identity','FinalPath','Provenance'])assert.ok(prefix.includes(field));
 const helper=read('scripts/windows/prepare-sovereign-source-fixture-python-v1.ps1');
 assert.match(helper,/ReadInt32\(\$memory,40\)-ne1/);
});
test('actual fixed constructor argument refusals happen before any native initialization',{skip:process.platform!=='win32'},()=>{
 const result=runFixedImageModel(psLoadPrefix(fixedImagePrefix())+String.raw`
&$outer {
 foreach($name in @('Read-SovereignSourceFixtureStageGitImageV1','Read-SovereignSourceFixtureStageNodeImageV1')){
  if((Get-Command $name -CommandType Function).Parameters.Keys.Count-ne0){throw 'FIXTURE_ZEROARG_PARAMETERS'}
  foreach($arguments in @(@('C:\not-a-tool'),@('-Role','OS_TOOL'),@($true),@([pscustomobject]@{Path='C:\not-a-tool'}))){
   $refused=$false
   try{&$name @arguments}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_IMAGE_ARGUMENTS_FORBIDDEN'){throw};$refused=$true}
   if(-not$refused){throw 'FIXTURE_ARGUMENT_ACCEPTED'}
  }
 }
 if(Get-Command New-SovereignSourceFixtureStageImageV1 -CommandType Function -ErrorAction SilentlyContinue){throw 'FIXTURE_GENERIC_FACTORY_EXPORTED'}
}
[Console]::Write('FIXED_IMAGE_ZEROARG_CASES=8;sourceOnly=true;runtimeQualificationGranted=false')
`);
 assert.equal(result,'FIXED_IMAGE_ZEROARG_CASES=8;sourceOnly=true;runtimeQualificationGranted=false');
});
test('same 52-byte fixed-image model bounds links, bytes, type and canonical path',{skip:process.platform!=='win32'},()=>{
 const result=runFixedImageModel(psLoadPrefix(fixedImagePrefix())+String.raw`
&$inner {
 $count=0;$path='C:\fixed-model\image.exe';$final='\\?\C:\fixed-model\image.exe'
 foreach($links in @(1,2,16)){
  $bytes=[byte[]]::new(52);[BitConverter]::GetBytes([uint32]$links).CopyTo($bytes,40);[BitConverter]::GetBytes([uint32]4).CopyTo($bytes,36)
  [BitConverter]::GetBytes([uint32]3).CopyTo($bytes,28);[BitConverter]::GetBytes([uint32]4).CopyTo($bytes,44);[BitConverter]::GetBytes([uint32]5).CopyTo($bytes,48)
  $row=ConvertFrom-SovereignSourceFixtureImageInformationV1 $bytes $final $path $false
  if($row.LinkCount-ne$links-or$row.Bytes-ne4-or$row.Identity-cne'00000003:00000004:00000005'){throw 'FIXTURE_MODEL_POSTIMAGE'};$count++
 }
 $vectors=@(@(0,1,4,$final),@(0,0,4,$final),@(0,17,4,$final),@(0,1,0,$final),@(0,1,134217729,$final),@(0x400,1,4,$final),@(0x10,1,4,$final),@(0,1,4,'\\?\C:\other\image.exe'))
 foreach($v in $vectors){
  $bytes=[byte[]]::new(52);[BitConverter]::GetBytes([uint32]$v[0]).CopyTo($bytes,0);[BitConverter]::GetBytes([uint32]$v[1]).CopyTo($bytes,40);[BitConverter]::GetBytes([uint32]$v[2]).CopyTo($bytes,36)
  if($v[1]-eq1-and$v[2]-eq4-and$v[0]-eq0-and$v[3]-ceq$final){$bytes=[byte[]]::new(51)}
  $refused=$false;try{$null=ConvertFrom-SovereignSourceFixtureImageInformationV1 $bytes $v[3] $path $false}catch{if($_.Exception.Message-notmatch'^SOURCE_FIXTURE_IMAGE_'){throw};$refused=$true}
  if(-not$refused){throw 'FIXTURE_MODEL_UNEXPECTED_ACCEPT'};$count++
 }
 $bytes=[byte[]]::new(52);[BitConverter]::GetBytes([uint32]1).CopyTo($bytes,40);[BitConverter]::GetBytes([uint32]134217728).CopyTo($bytes,36)
 $row=ConvertFrom-SovereignSourceFixtureImageInformationV1 $bytes $final $path $false
 if($row.Bytes-ne134217728){throw 'FIXTURE_BOUNDARY_128M'};$count++
 [Console]::Write(('FIXED_IMAGE_BUFFER_CASES='+$count+';MODEL_ONLY;runtimeQualificationGranted=false'))
}
`);
 assert.equal(result,'FIXED_IMAGE_BUFFER_CASES=12;MODEL_ONLY;runtimeQualificationGranted=false');
});

test('fixed fixture argv accounting follows Windows quoting and counts the terminating UTF16 NUL',()=>{
 const cases=[['','""'],['plain','plain'],['two words','"two words"'],['a\tb','"a\tb"'],['a\nb','a\nb'],['a"b','"a\\"b"'],['a\\b','a\\b'],['two words\\','"two words\\\\"'],['a\\"b','"a\\\\\\"b"']];
 for(const [input,expected]of cases)assert.equal(fixedWin32Quote(input),expected);
 assert.equal(fixedWin32ArgvUnits(['😀']),3);
 assert.equal(fixedWin32ArgvUnits(['x'.repeat(32766)]),32767);
 assert.equal(fixedWin32ArgvUnits(['x'.repeat(32767)]),32768);
 const prefix=['C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe','-NoLogo','-NoProfile','-NonInteractive','-Command'];
 const empty=fixedWin32ArgvUnits([...prefix,'']),body='x'.repeat(32767-empty+2);
 assert.equal(fixedWin32ArgvUnits([...prefix,body]),32767);assert.equal(fixedWin32ArgvUnits([...prefix,body+'x']),32768);
});
test('fixed source DATA decoding refuses corrupt, oversized and mismatched bytes before evaluation',{skip:process.platform!=='win32'},()=>{
 const plain='source-data-only\n',length=Buffer.byteLength(plain),valid=psPrefixData(plain),packedLine='$packed=[Convert]::FromBase64String($encoded)';
 const once=(source,from,to)=>{assert.equal(source.split(from).length-1,1);return source.replace(from,to);};
 const expanded=Buffer.alloc(65537,120),large=deflateRawSync(expanded);
 let over=once(valid,packedLine,"$packed=[Convert]::FromBase64String('"+large.toString('base64')+"')");
 over=once(over,'$expanded.Length+$count-gt'+length,'$expanded.Length+$count-gt65537');
 over=once(over,'$raw.Length-ne'+length,'$raw.Length-ne65537');
 over=once(over,fixedImageHash(Buffer.from(plain)),fixedImageHash(expanded));
 const encoded=valid.match(/\$encoded='([A-Za-z0-9+/=]+)'/);assert.ok(encoded);
 const rows=[
  ['valid',valid,'PASS'],
  ['hash',once(valid,fixedImageHash(Buffer.from(plain)),'0'.repeat(64)),'FIXTURE_SOURCE_EXPANDED_HASH'],
  ['length',once(valid,'$raw.Length-ne'+length,'$raw.Length-ne'+(length+1)),'FIXTURE_SOURCE_EXPANDED_LENGTH'],
  ['corrupt',once(valid,packedLine,'$packed=[byte[]]@(6)'),'FIXTURE_SOURCE_DEFLATE_INVALID'],
  ['compressed-bound',once(valid,packedLine,'$packed=[byte[]]::new(32769)'),'FIXTURE_SOURCE_COMPRESSED_BOUND'],
  ['base64-bound',once(valid,encoded[0],"$encoded='x'*43693"),'FIXTURE_SOURCE_BASE64_BOUND'],
  ['expanded-bound',over,'FIXTURE_SOURCE_EXPANDED_BOUND']
 ];
 const encodedRows=rows.map(([name,body,code])=>'@('+psLiteral(name)+','+psLiteral(code)+',[scriptblock]::Create('+psLiteral(body)+'))').join(',\n');
 const script='$cases=@('+encodedRows+')\n$count=0\nforeach($case in $cases){\n $caught=$false\n try{. $case[2];if($case[1]-cne\'PASS\'){throw \'FIXTURE_SOURCE_NEGATIVE_ACCEPTED\'};if($prefix-cne'+psLiteral(plain)+'){throw \'FIXTURE_SOURCE_DATA_CHANGED\'}}\n catch{if($case[1]-ceq\'PASS\'-or$_.Exception.Message-cne$case[1]){throw};$caught=$true}\n if($case[1]-cne\'PASS\'-and-not$caught){throw \'FIXTURE_SOURCE_NEGATIVE_NOT_RUN\'};$count++\n}\n[Console]::Write((\'FIXED_SOURCE_DATA_CASES=\'+$count+\';MODEL_ONLY;runtimeQualificationGranted=false\'))';
 assert.equal(runFixedImageModel(script),'FIXED_SOURCE_DATA_CASES=7;MODEL_ONLY;runtimeQualificationGranted=false');
});
test('private hardlink fixture proves actual retained-image sharing and opaque custody without OS tool qualification',{skip:process.platform!=='win32',timeout:30000},()=>{
 const root=mkdtempSync(win32.join(tmpdir(),'source-fixture-fixed-image-')),physical=realpathSync.native(root),identity=lstatSync(physical);
 let knownSuccess=false,ownedIdentity;
 const source=fixedImagePrivatePrefix(),acl='&$osAcl $descriptor $role',originalProvenance="'FIXED_STAGE_GIT_STRICT_OS'";
 const owned=win32.join(physical,'owned'),rootPs=psLiteral(owned),homePs=psLiteral(fileURLToPath(new URL('./windows',import.meta.url))),pythonPs=psLiteral(fileURLToPath(new URL('./windows/prepare-sovereign-source-fixture-python-v1.ps1',import.meta.url)));
 const fsIdentity=stat=>[BigInt(stat.dev)&0xffffffffn,(BigInt(stat.ino)>>32n)&0xffffffffn,BigInt(stat.ino)&0xffffffffn].map(value=>value.toString(16).padStart(8,'0')).join(':');
 const carrierIdentity=fsIdentity(lstatSync(physical,{bigint:true}));
 // TEST_ONLY two-cutoff projection: real held descriptor inside owned root;
 // outside only exact pinned directory ancestors, explicitly unqualified.
 const replacement=String.raw`if($Binding.Path-ieq__ROOT__-or$Binding.Path.StartsWith(__ROOT__+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){&$nodeAcl $descriptor '__SID__'}elseif(-not$Binding.Directory-or$Binding.Path-cnotin@(__ANCESTORS__)){throw 'FIXTURE_OUTSIDE_OWNED_ROOT'}`.replaceAll('__ROOT__',rootPs);
 const count=(text,needle)=>text.split(needle).length-1;
 assert.equal(count(source,acl),1);assert.equal(count(source,originalProvenance),1);
 try{
  // Short fixture-local names keep this fixed private control within Win32's
  // command-line limit; receipt fields retain their descriptive identities.
  const script=String.raw`
$root=__ROOT__;$image=Join-Path $root 'private-model.bin';$alias=Join-Path $root 'private-alias.bin';$third=Join-Path $root 'private-third.bin'
$di=Join-Path $root 'private-delete-model.bin';$da=Join-Path $root 'private-delete-alias.bin'
. __PYTHON__
$pn=SFPy-Native;$sid=SFPy-Sid
$ancestors=[Collections.Generic.List[string]]::new()
for($part=[IO.Path]::GetDirectoryName($root);$part;$part=[IO.Path]::GetDirectoryName($part)){$ancestors.Add("'"+$part.Replace("'","''")+"'")}
__PREFIX_DATA__
$acl='&$osAcl $descriptor $role';$provenance="'FIXED_STAGE_GIT_STRICT_OS'"
$replacement=[Text.UTF8Encoding]::new($false,$true).GetString([Convert]::FromBase64String('__REPLACEMENT__')).Replace('__SID__',$sid).Replace('__ANCESTORS__',[string]::Join(',',$ancestors))
$projected=$prefix.Replace($acl,$replacement).Replace($provenance,"'TEST_ONLY_PHYSICAL_MODEL_UNQUALIFIED_ANCESTORS'")
if($projected.Replace($replacement,$acl).Replace("'TEST_ONLY_PHYSICAL_MODEL_UNQUALIFIED_ANCESTORS'",$provenance)-cne$prefix){throw 'FIXTURE_PROJECTION_REVERSAL'}
$hash=[Security.Cryptography.SHA256]::Create()
try{$sh=([BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($prefix)))).Replace('-','').ToLowerInvariant();$ph=([BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($projected)))).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose()}
$outer=New-Module -ScriptBlock ([scriptblock]::Create($projected));$inner=&$outer {$script:SourceFixtureFixedImagePrivateModuleV1}
$fixturePins=[Collections.Generic.List[IDisposable]]::new();$anchorRows=[Collections.Generic.List[object]]::new();$fixtureComplete=$false
try{
 $stack=[Collections.Generic.Stack[string]]::new()
 for($part=[IO.Path]::GetDirectoryName($root);$part;$part=[IO.Path]::GetDirectoryName($part)){if($stack.Count-ge32){throw 'FIXTURE_ANCESTOR_BOUND'};$stack.Push($part)}
 while($stack.Count){
  $path=$stack.Pop();$raw=$pn::CreateFileW($path,2147614720,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
  $pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$fixturePins.Add($pin);if($pin.IsInvalid){throw 'FIXTURE_ANCESTOR_PIN'}
  $info=&$inner {param($n,$h,$p)Read-SovereignSourceFixtureImageInformationV1 $n $h $p $true} $pn $pin.DangerousGetHandle() $path
  $anchorRows.Add([pscustomobject]@{Pin=$pin;Path=$path;Identity=$info.Identity})
 }
 if($anchorRows[$anchorRows.Count-1].Identity-cne'__CARRIER_ID__'){throw 'FIXTURE_CARRIER_IDENTITY_CHANGED'}
 $security=SFPy-SecurityAttributes (SFPy-Security $sid)
 try{if(-not$pn::CreateDirectoryW($root,$security.Attributes)){throw 'FIXTURE_CREATE_ONLY_OWNED_ROOT'}}finally{SFPy-FreeSecurity $security}
 $rootRaw=$pn::CreateFileW($root,2147614720,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
 $rootPin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($rootRaw,$true);$fixturePins.Add($rootPin);if($rootPin.IsInvalid){throw 'FIXTURE_OWNED_ROOT_PIN'}
 $ri=&$inner {param($n,$h,$p)Read-SovereignSourceFixtureImageInformationV1 $n $h $p $true} $pn $rootPin.DangerousGetHandle() $root
 $rd=&$inner {param($n,$h)Read-SovereignSourceFixtureImageDescriptorV1 $n $h} $pn $rootPin.DangerousGetHandle()
 Assert-SovereignSourceFixturePythonDescriptorV1 $rd $sid 'cache' $null
 &$outer {param($d,$s)Assert-SovereignSourceFixtureNodeDescriptorV1 $d $s} $rd $sid
 $negative=[Security.AccessControl.RawSecurityDescriptor]::new([Security.AccessControl.ControlFlags]($rd.ControlFlags-band(-bnot[Security.AccessControl.ControlFlags]::DiscretionaryAclProtected)),$rd.Owner,$rd.Group,$rd.SystemAcl,$rd.DiscretionaryAcl)
 $protectionNo=$false;$originalError=[Console]::Error;$modelError=[IO.StringWriter]::new()
 try{[Console]::SetError($modelError);try{Assert-SovereignSourceFixturePythonDescriptorV1 $negative $sid 'cache' $null}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_PYTHON_CACHE_ACL_OWNER_OR_PROTECTION'){throw};$protectionNo=$true}}
 finally{[Console]::SetError($originalError);$modelDiagnostic=$modelError.ToString();$modelError.Dispose()}
 if($modelDiagnostic-notmatch'SOURCE_FIXTURE_PYTHON_ACL_DIAGNOSTIC'){throw 'FIXTURE_MODEL_DESCRIPTOR_DIAGNOSTIC_MISSING'}
 if(-not$protectionNo){throw 'FIXTURE_MODEL_UNPROTECTED_DESCRIPTOR_ACCEPTED'}
 if(@([IO.Directory]::EnumerateFileSystemEntries($root)).Count-ne0){throw 'FIXTURE_OWNED_ROOT_NOT_EMPTY'}
 [IO.File]::WriteAllBytes($image,[Text.Encoding]::UTF8.GetBytes('private-data-model-never-executed'))
 $pre=[IO.File]::Open($image,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::ReadWrite);$pre.Dispose()
 $null=New-Item -ItemType HardLink -Path $alias -Target $image -ErrorAction Stop
 [IO.File]::WriteAllBytes($di,[Text.Encoding]::UTF8.GetBytes('independent-delete-model-never-executed'))
 $null=New-Item -ItemType HardLink -Path $da -Target $di -ErrorAction Stop
&$inner {
 param($sourceHome,$image,$alias,$third,$python,$sh,$ph,$di,$da,$rootIdentity,$protectionNo)
 $script:SourceFixtureToolSourceHomeV1=$sourceHome
 $capture=New-SovereignSourceFixtureStageImageV1 $image $false $false
 $mc=New-SovereignSourceFixtureStageImageV1 $image $false $false
 $gc=New-SovereignSourceFixtureStageImageV1 $image $false $false
 $tc=New-SovereignSourceFixtureStageImageV1 $image $false $false
 $dc=New-SovereignSourceFixtureStageImageV1 $di $false $false
 $oa=New-SovereignSourceFixtureImageNativeV1
 $or=$oa::CreateFileW($di,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
 $op=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($or,$true)
 try{
  if($op.IsInvalid){throw 'FIXTURE_DELETE_OBSERVER_PIN'}
  $d0=Read-SovereignSourceFixtureImageInformationV1 $oa $op.DangerousGetHandle() $di $false
  if($d0.LinkCount-ne2-or$d0.Identity-cne$dc.Identity-or$d0.FinalPath-cne$dc.FinalPath-or$d0.Bytes-ne$dc.Bytes){throw 'FIXTURE_DELETE_BASELINE_MISMATCH'}
  $dc.AssertStable()
  if($capture.LinkCount-ne2-or$capture.Provenance-cne'TEST_ONLY_PHYSICAL_MODEL_UNQUALIFIED_ANCESTORS'-or$capture.runtimeQualificationGranted-ne$false){throw 'FIXTURE_CAPTURE_POSTIMAGE'}
  $capture.AssertStable()
  $copy=$capture.PSObject.Copy();$cr=$false;try{$copy.AssertStable()}catch{$cr=$true};if(-not$cr){throw 'FIXTURE_COPIED_CAPTURE_ACCEPTED'}
  $old=$mc.Sha256;$mc.Sha256='0'*64;$mr=$false;try{$mc.AssertStable()}catch{$mr=$true};$mc.Sha256=$old
  if(-not$mr){throw 'FIXTURE_MUTATED_CAPTURE_ACCEPTED'}
  $held=$false;try{$mc.AssertStable()}catch{if($_.Exception.InnerException.Message-notmatch'SOURCE_FIXTURE_IMAGE_CAPTURE_HELD'-and$_.Exception.Message-notmatch'SOURCE_FIXTURE_IMAGE_CAPTURE_HELD'){throw};$held=$true}
  if(-not$held){throw 'FIXTURE_RESTORED_METADATA_CLEARED_HOLD'};$capture.AssertStable()
  $script:FixtureImageGetterCallsV1=0
  $gc|Add-Member -MemberType ScriptProperty -Name Path -Force -Value {$script:FixtureImageGetterCallsV1++;return 'never-consume-this-getter'}
  $gr=$false;try{$gc.AssertStable()}catch{if($_.Exception.InnerException.Message-notmatch'SOURCE_FIXTURE_IMAGE_PUBLIC_MEMBER_CHANGED'-and$_.Exception.Message-notmatch'SOURCE_FIXTURE_IMAGE_PUBLIC_MEMBER_CHANGED'){throw};$gr=$true}
  if(-not$gr-or$script:FixtureImageGetterCallsV1-ne0){throw 'FIXTURE_GETTER_EVALUATED_OR_ACCEPTED'}
  $script:FixtureImageTypeCallsV1=0;$hostile=[pscustomobject]@{sourceOnly=$true}
  $hostile|Add-Member -MemberType ScriptMethod -Name GetType -Force -Value {$script:FixtureImageTypeCallsV1++;return [string]}
  $tc.Path=$hostile;$tr=$false;try{$tc.AssertStable()}catch{if($_.Exception.InnerException.Message-notmatch'SOURCE_FIXTURE_IMAGE_PUBLIC_METADATA_CHANGED'-and$_.Exception.Message-notmatch'SOURCE_FIXTURE_IMAGE_PUBLIC_METADATA_CHANGED'){throw};$tr=$true}
  if(-not$tr-or$script:FixtureImageTypeCallsV1-ne0){throw 'FIXTURE_HOSTILE_TYPE_METHOD_EVALUATED_OR_ACCEPTED'}
  $blocked=$false;try{$write=[IO.File]::Open($alias,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::ReadWrite);$write.Dispose()}catch{$cause=$_.Exception;while($cause.InnerException){$cause=$cause.InnerException};if(($cause.HResult-band0xffff)-ne32){throw};$blocked=$true}
  if(-not$blocked){throw 'FIXTURE_ALIAS_WRITE_NOT_BLOCKED'}
  . $python
  $native=SFPy-Native;$raw=$native::CreateFileW($image,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
  $pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$pr=$false
  try{if($pin.IsInvalid){throw 'FIXTURE_PRIVATE_PIN'};try{$null=SFPy-Identity $native $pin.DangerousGetHandle() $image $false}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_PYTHON_OBJECT_TYPE_REPARSE_OR_LINK'){throw};$pr=$true}}finally{$pin.Dispose()}
  if(-not$pr){throw 'FIXTURE_PRIVATE_LINK_POLICY_CHANGED'}
  $deleteBlocked=$false;try{[IO.File]::Delete($da)}catch{$cause=$_.Exception;while($cause.InnerException){$cause=$cause.InnerException};if(($cause.HResult-band0xffff)-ne32){throw};$deleteBlocked=$true}
  $d1=Read-SovereignSourceFixtureImageInformationV1 $oa $op.DangerousGetHandle() $di $false
  $aliasAbsent=-not[IO.File]::Exists($da)
  $ids=$d1.Identity-ceq$d0.Identity-and$d1.FinalPath-ceq$d0.FinalPath-and$d1.Bytes-eq$d0.Bytes
  if(-not$ids){throw 'FIXTURE_DELETE_IDENTITY_UNPROVEN'}
  $dh=$false
  if($deleteBlocked){
   if($aliasAbsent-or$d1.LinkCount-ne$d0.LinkCount){throw 'FIXTURE_DELETE_REFUSAL_STATE_CHANGED'}
   $dc.AssertStable();$del='SHARING_REFUSAL_32_STABLE'
  }else{
   if(-not$aliasAbsent-or$d1.LinkCount-ne($d0.LinkCount-1)){throw 'FIXTURE_DELETE_EFFECT_UNPROVEN'}
   $driftRefused=$false;try{$dc.AssertStable()}catch{if($_.Exception.InnerException.Message-notmatch'SOURCE_FIXTURE_IMAGE_OBJECT_CHANGED'-and$_.Exception.Message-notmatch'SOURCE_FIXTURE_IMAGE_OBJECT_CHANGED'){throw};$driftRefused=$true}
   if(-not$driftRefused){throw 'FIXTURE_UNLINK_DRIFT_ACCEPTED'}
   try{$dc.AssertStable()}catch{if($_.Exception.InnerException.Message-notmatch'SOURCE_FIXTURE_IMAGE_CAPTURE_HELD'-and$_.Exception.Message-notmatch'SOURCE_FIXTURE_IMAGE_CAPTURE_HELD'){throw};$dh=$true}
   if(-not$dh){throw 'FIXTURE_UNLINK_HOLD_CLEARED'};$del='ACTUAL_UNLINK_COUNT_DRIFT_HELD'
  }
  $countOutcome='UNKNOWN';$added=$false
  try{$null=New-Item -ItemType HardLink -Path $third -Target $image -ErrorAction Stop;$added=$true}catch{$countOutcome='MUTATION_REFUSED_NO_QUALIFICATION'}
  if($added){$refused=$false;try{$capture.AssertStable()}catch{if($_.Exception.InnerException.Message-notmatch'SOURCE_FIXTURE_IMAGE_OBJECT_CHANGED' -and $_.Exception.Message-notmatch'SOURCE_FIXTURE_IMAGE_OBJECT_CHANGED'){throw};$refused=$true};if(-not$refused){throw 'FIXTURE_COUNT_DRIFT_ACCEPTED'};$countOutcome='ACTUAL_COUNT_DRIFT_REFUSED'}
  [Console]::Write((@{schemaVersion='stephanos.fixed-image-private-fixture.v1';sourceOnly=$true;runtimeQualificationGranted=$false;sourcePrefixSha256=$sh;projectedPrefixSha256=$ph;projectionSubstitutions=2;ownedRootIdentity=$rootIdentity;rootProtectedAdmissionBeforePayload=$true;inheritedLeafNodeAdmission=$true;protectionNegative='MODEL_ONLY_COPIED_HELD_DESCRIPTOR';protectionNegativeRefused=$protectionNo;initialLinks=2;aliasWriteDeniedBySharing=$blocked;deletionOutcome=$del;aliasAbsent=$aliasAbsent;nativeDeleteBeforeLinks=$d0.LinkCount;nativeDeleteAfterLinks=$d1.LinkCount;deletionIdentityStable=$ids;deletionHeld=$dh;copyRefused=$cr;metadataRefused=$mr;heldFailurePersisted=$held;getterRefused=$gr;getterCalls=$script:FixtureImageGetterCallsV1;typeRefused=$tr;typeMethodCalls=$script:FixtureImageTypeCallsV1;privateSingleLinkPolicyRefused=$pr;countOutcome=$countOutcome;ancestorsQualified=$false}|ConvertTo-Json -Compress))
 }finally{$op.Dispose();$dc.Dispose();$tc.Dispose();$gc.Dispose();$mc.Dispose();$capture.Dispose()}
 $post=[IO.File]::Open($alias,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::ReadWrite);$post.Dispose()
 $disposedRefused=$false;try{$capture.AssertStable()}catch{$disposedRefused=$true}
 if(-not$disposedRefused){throw 'FIXTURE_DISPOSED_CAPTURE_ACCEPTED'}
} __HOME__ $image $alias $third __PYTHON__ $sh $ph $di $da $ri.Identity $protectionNo
 foreach($row in $anchorRows){$now=&$inner {param($n,$h,$p)Read-SovereignSourceFixtureImageInformationV1 $n $h $p $true} $pn $row.Pin.DangerousGetHandle() $row.Path;if($now.Identity-cne$row.Identity){throw 'FIXTURE_ANCESTOR_CHANGED'}}
 $now=&$inner {param($n,$h,$p)Read-SovereignSourceFixtureImageInformationV1 $n $h $p $true} $pn $rootPin.DangerousGetHandle() $root
 if($now.Identity-cne$ri.Identity){throw 'FIXTURE_OWNED_ROOT_CHANGED'}
 SFPy-CheckAcl $pn $rootPin.DangerousGetHandle() $sid 'cache' $null
 $fixtureComplete=$true
}finally{if($fixtureComplete){for($i=$fixturePins.Count-1;$i-ge0;$i--){$fixturePins[$i].Dispose()}}else{$script:FixedImageFixtureRetainedPinsV1=$fixturePins}}
`.replaceAll('__ROOT__',rootPs).replaceAll('__HOME__',homePs).replaceAll('__PYTHON__',pythonPs).replace('__PREFIX_DATA__',psPrefixData(source)).replace('__CARRIER_ID__',carrierIdentity).replace('__REPLACEMENT__',Buffer.from(replacement).toString('base64'));
  assert.ok(script.length<=32300,'fixed private control exceeds its Win32 command-line bound');
  const result=JSON.parse(runFixedImageModel(script));
  assert.equal(result.sourcePrefixSha256,fixedImageHash(source));assert.match(result.projectedPrefixSha256,/^[a-f0-9]{64}$/);assert.notEqual(result.projectedPrefixSha256,result.sourcePrefixSha256);assert.equal(result.projectionSubstitutions,2);
  assert.equal(result.schemaVersion,'stephanos.fixed-image-private-fixture.v1');assert.equal(result.aliasWriteDeniedBySharing,true);
  assert.ok(['SHARING_REFUSAL_32_STABLE','ACTUAL_UNLINK_COUNT_DRIFT_HELD'].includes(result.deletionOutcome));
  assert.equal(result.nativeDeleteBeforeLinks,2);assert.equal(result.deletionIdentityStable,true);
  if(result.deletionOutcome==='ACTUAL_UNLINK_COUNT_DRIFT_HELD'){assert.equal(result.aliasAbsent,true);assert.equal(result.nativeDeleteAfterLinks,1);assert.equal(result.deletionHeld,true);}
  else{assert.equal(result.aliasAbsent,false);assert.equal(result.nativeDeleteAfterLinks,2);assert.equal(result.deletionHeld,false);}
  assert.equal(result.copyRefused,true);assert.equal(result.metadataRefused,true);assert.equal(result.privateSingleLinkPolicyRefused,true);
  assert.equal(result.heldFailurePersisted,true);
  assert.equal(result.getterRefused,true);assert.equal(result.getterCalls,0);
  assert.equal(result.typeRefused,true);assert.equal(result.typeMethodCalls,0);
  assert.equal(result.rootProtectedAdmissionBeforePayload,true);assert.equal(result.inheritedLeafNodeAdmission,true);
  assert.equal(result.protectionNegative,'MODEL_ONLY_COPIED_HELD_DESCRIPTOR');assert.equal(result.protectionNegativeRefused,true);
  assert.match(result.ownedRootIdentity,/^[0-9a-f]{8}:[0-9a-f]{8}:[0-9a-f]{8}$/);
  ownedIdentity=lstatSync(owned,{bigint:true});assert.equal(ownedIdentity.isDirectory(),true);assert.equal(ownedIdentity.isSymbolicLink(),false);
  assert.equal(realpathSync.native(owned),owned);assert.equal(fsIdentity(ownedIdentity),result.ownedRootIdentity);
  assert.equal(result.initialLinks,2);assert.equal(result.ancestorsQualified,false);assert.equal(result.runtimeQualificationGranted,false);
  assert.ok(['ACTUAL_COUNT_DRIFT_REFUSED','MUTATION_REFUSED_NO_QUALIFICATION'].includes(result.countOutcome));
  knownSuccess=true;
 }finally{
  if(knownSuccess){
   const actual=realpathSync.native(root),current=lstatSync(actual),temp=realpathSync.native(tmpdir());
   assert.equal(actual,physical);assert.equal(current.dev,identity.dev);assert.equal(current.ino,identity.ino);assert.equal(current.isSymbolicLink(),false);
   assert.ok(actual.toLowerCase().startsWith(temp.toLowerCase().replace(/[\\/]$/,'')+'\\'));
   assert.deepEqual(readdirSync(actual),['owned']);
   const child=lstatSync(owned,{bigint:true});assert.equal(child.dev,ownedIdentity.dev);assert.equal(child.ino,ownedIdentity.ino);assert.equal(child.isSymbolicLink(),false);assert.equal(child.isDirectory(),true);assert.equal(realpathSync.native(owned),owned);
   const names=readdirSync(owned);assert.ok(names.length<=5);
   for(const name of names){assert.ok(['private-model.bin','private-alias.bin','private-third.bin','private-delete-model.bin','private-delete-alias.bin'].includes(name));const item=lstatSync(win32.join(owned,name));assert.equal(item.isSymbolicLink(),false);assert.equal(item.isFile(),true);}
   rmSync(actual,{recursive:true});
  }
 }
});

test('advisory image diagnostics preserve original public predicate and native query footprint',()=>{
 const source=fixedImageToolSource(),beforeNode=source.slice(source.indexOf('function Assert-SovereignSourceFixtureNodeDescriptorV1 {'),source.indexOf('# The generic physical core'));
 assert.equal(fixedImageHash(beforeNode),'0a591127bf7fd35692b888063ed497ef0c6d92a73976f6e58deb2ab4df102bb5');
 const prefix=fixedImagePrefix();
 assert.equal((prefix.match(/Get-Command node\.exe -CommandType Application/g)||[]).length,1);
 assert.equal((prefix.match(/::GetSecurityInfo\(/g)||[]).length,1);
 assert.equal((prefix.match(/::GetFileInformationByHandle\(/g)||[]).length,1);
 assert.equal((prefix.match(/Get-AuthenticodeSignature -LiteralPath \$Image/g)||[]).length,1);
 assert.match(prefix,/SOURCE_FIXTURE_IMAGE_ADMISSION_DIAGNOSTIC/);
 assert.match(prefix,/\$diagnostic\.Information=\$Binding\.Information/);
 assert.match(prefix,/\$diagnostic\.Phase='REVALIDATE'/);
 assert.match(prefix,/\$diagnostic\.LeafStatus='CAPTURED'/);
 assert.doesNotMatch(prefix,/SetAccessControl|SetSecurityInfo|Set-Acl/);
});

test('same-descriptor advisory projections preserve all original Node and OS decisions',{skip:process.platform!=='win32'},()=>{
 const primitive=read('scripts/windows/build-sovereign-owner-observer-native-v1.ps1');
 const start=primitive.indexOf('function script:Assert-SovereignOwnerObservationAclV1 {'),end=primitive.indexOf('function Assert-InstalledToolAcl([string]$path){',start);assert.ok(start>=0&&end>start);
 const os=primitive.slice(start,end),node=fixedImagePrefix().slice(0,fixedImagePrefix().indexOf('# The generic physical core'));
 const script=psLoadPrefix(fixedImagePrefix())+'$originalNode=[scriptblock]::Create('+psLiteral(node.slice(node.indexOf('{')+1,node.lastIndexOf('}')))+')\n'+'$originalOs='+psLiteral(os)+'\n'+
"&$inner {\n param($originalNode,$originalOs)\n $runner='S-1-5-21-1-2-3-1001'\n $script:SourceFixtureImageDiagnosticV1=[pscustomobject]@{ImageKind='NODE';SelectedDomain='NODE_HOSTED_CACHE';Phase='CAPTURE';BindingRole='IMAGE_ANCESTOR';BindingOrdinal=1;Policy='NODE_RUNNER';RunnerSid=$runner;Information=[pscustomobject]@{Directory=$true;LinkCount=[uint32]1;Bytes=[long]0};LeafStatus='NOT_CAPTURED';HashStatus='NOT_REACHED';SignatureStatus='NOT_REACHED'}\n $nodeProjection=ConvertTo-SovereignSourceFixtureImageDiagnosticPolicyV1 $originalNode.ToString() 'NODE'\n $osProjection=ConvertTo-SovereignSourceFixtureImageDiagnosticPolicyV1 $originalOs 'OS'\n foreach($pair in @(@($originalNode.ToString(),$nodeProjection),@($originalOs,$osProjection))){\n  $reversed=$pair[1]-replace \"Write-SovereignSourceFixtureImageAdmissionDiagnosticV1 [^;]+;\",\"\"\n  $reversed=$reversed.Replace('$diagnosticAceOrdinal=-1;','').Replace('$diagnosticAceOrdinal++;','')\n  if($reversed-cne$pair[0]){throw 'FIXTURE_DIAGNOSTIC_DECISION_SOURCE_CHANGED'}\n }\n $projectedNode=[scriptblock]::Create($nodeProjection)\n $cases=@(\n  @('O:BAG:SYD:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FA;;;S-1-5-21-1-2-3-1001)',''),\n  @('O:BAG:SYD:(A;ID;GR;;;WD)',''),@('O:BAG:SYD:(A;IO;GW;;;WD)',''),@('O:BAG:SYD:(D;;GW;;;WD)',''),\n  @('O:BAG:SYD:NO_ACCESS_CONTROL','SOURCE_FIXTURE_NODE_ACL_UNPROVEN'),\n  @('O:BAG:SY','SOURCE_FIXTURE_NODE_ACL_UNPROVEN'),\n  @('O:BAG:SYD:P(A;;GW;;;WD)','SOURCE_FIXTURE_NODE_ACL_WRITER_UNPROVEN'),\n  @('O:S-1-5-21-4-5-6-1000G:SYD:P(A;;GR;;;WD)','SOURCE_FIXTURE_NODE_ACL_UNPROVEN'),\n  @('O:BAG:SYD:P(OA;;GR;00000000-0000-0000-0000-000000000001;;WD)','SOURCE_FIXTURE_NODE_ACL_UNSUPPORTED'))\n $count=0\n foreach($case in $cases){\n  $d=[Security.AccessControl.RawSecurityDescriptor]::new($case[0]);$old='';$new=''\n  try{$out=@(&$originalNode $d $runner);if($out.Count){throw 'FIXTURE_POLICY_OUTPUT'}}catch{$old=$_.Exception.Message}\n  $writer=[IO.StringWriter]::new();$saved=[Console]::Error;[Console]::SetError($writer)\n  try{try{$out=@(&$projectedNode $d $runner);if($out.Count){throw 'FIXTURE_POLICY_OUTPUT'}}catch{$new=$_.Exception.Message}}finally{[Console]::SetError($saved)}\n  if($old-cne$case[1]-or$new-cne$old){throw 'FIXTURE_DIAGNOSTIC_NODE_DECISION_CHANGED'}\n  $lines=$writer.ToString().Trim();$writer.Dispose()\n  if($case[1]){\n   $prefix='SOURCE_FIXTURE_IMAGE_ADMISSION_DIAGNOSTIC '\n   if(-not$lines.StartsWith($prefix)){throw 'FIXTURE_DIAGNOSTIC_MISSING'}\n   $json=$lines.Substring($prefix.Length)|ConvertFrom-Json\n   if($json.leafHashSignatureAvailabilityScope-cne'CAPTURE_BASELINE_AVAILABILITY'-or$json.code-cne$case[1]-or$json.imageKind-cne'NODE'-or$json.bindingRole-cne'IMAGE_ANCESTOR'-or$json.bindingOrdinal-ne1-or$json.leaf-cne'NOT_CAPTURED'-or$json.hash-cne'NOT_REACHED'-or$json.signature-cne'NOT_REACHED'){throw 'FIXTURE_DIAGNOSTIC_CONTEXT'}\n   if($case[1]-ceq'SOURCE_FIXTURE_NODE_ACL_WRITER_UNPROVEN'-and($json.failedAceOrdinal-ne0-or$json.failedAcePrincipalClass-cne'EVERYONE'-or$json.failedAceAccessMask-ne1073741824)){throw 'FIXTURE_DIAGNOSTIC_CURRENT_ACE'}\n   if($lines-match'S-1-|C:\\\\|private-secret'-or$lines.Length-gt4096){throw 'FIXTURE_DIAGNOSTIC_PRIVACY'}\n  }elseif($lines){throw 'FIXTURE_DIAGNOSTIC_SUCCESS_OUTPUT'}\n  $count++\n }\n $originalOsModule=New-Module -ScriptBlock ([scriptblock]::Create($originalOs))\n $projectedOsBody=$osProjection.Replace('function script:Assert-SovereignOwnerObservationAclV1','function Assert-ProjectedOsAcl')\n . ([scriptblock]::Create($projectedOsBody))\n foreach($role in @('os-ancestor','os-tool','package','invalid')){\n  foreach($sddl in @('O:BAG:SYD:P(A;;FA;;;SY)(A;;FA;;;BA)','O:BAG:SYD:(A;IO;GW;;;WD)','O:BAG:SYD:P(A;;GW;;;WD)','O:BAG:SYD:NO_ACCESS_CONTROL','O:BAG:SYD:P(OA;;GR;00000000-0000-0000-0000-000000000001;;WD)')){\n   $d=[Security.AccessControl.RawSecurityDescriptor]::new($sddl);$old='';$new=''\n   try{&$originalOsModule {param($d,$r)Assert-SovereignOwnerObservationAclV1 $d $r} $d $role}catch{$old=$_.Exception.Message}\n   $writer=[IO.StringWriter]::new();$saved=[Console]::Error;[Console]::SetError($writer)\n   try{try{Assert-ProjectedOsAcl $d $role}catch{$new=$_.Exception.Message}}finally{[Console]::SetError($saved);$writer.Dispose()}\n   if($new-cne$old){throw 'FIXTURE_DIAGNOSTIC_OS_DECISION_CHANGED'};$count++\n  }\n }\n [Console]::Write('DIAGNOSTIC_DECISION_EQUIVALENCE='+$count+';modelOnly=true')\n} $originalNode $originalOs\n";
 assert.equal(runFixedImageModel(script),'DIAGNOSTIC_DECISION_EQUIVALENCE=29;modelOnly=true');
});

test('advisory privacy, unavailable binding and formatter or stderr faults never clear original denial',{skip:process.platform!=='win32'},()=>{
 const result=runFixedImageModel(psLoadPrefix(fixedImagePrefix())+
"&$inner {\n $runner='S-1-5-21-1-2-3-1001';$d=[Security.AccessControl.RawSecurityDescriptor]::new('O:BAG:SYD:P(A;;GW;;;WD)')\n $script:GetterCalls=0;$script:TypeCalls=0\n $hostile=[pscustomobject]@{BindingOrdinal=999;RunnerSid='private-secret-S-1-5-21-9-9-9-9';Information=[pscustomobject]@{Directory='private-secret';Bytes=[long]999999999999;LinkCount=[uint32]65536}}\n $hostile|Add-Member ScriptProperty ImageKind {$script:GetterCalls++;return 'NODE'}\n $bad=[pscustomobject]@{};$bad|Add-Member ScriptMethod GetType {$script:TypeCalls++;return [string]} -Force;$hostile|Add-Member NoteProperty Phase $bad\n $row=Format-SovereignSourceFixtureImageAdmissionDiagnosticV1 $hostile $null $null -1 'private-secret'\n $json=$row|ConvertFrom-Json\n if($script:GetterCalls-ne0-or$script:TypeCalls-ne0-or$json.imageKind-cne'UNKNOWN'-or$json.phase-cne'UNKNOWN'-or$json.bindingOrdinal-ne-1-or$json.bytes-ne-1-or$json.linkCount-ne-1-or$json.objectType-cne'NOT_CAPTURED'-or$json.code-cne'UNKNOWN'-or$json.descriptorBytes-ne-1-or$json.failedAceType-cne'NOT_CAPTURED'-or$json.leaf-cne'NOT_CAPTURED'-or$json.hash-cne'NOT_REACHED'-or$row-match'private-secret|S-1-|C:\\\\'){throw 'FIXTURE_DIAGNOSTIC_UNTRUSTED_PROJECTION'}\n $script:SourceFixtureImageDiagnosticV1=[pscustomobject]@{ImageKind='NODE';SelectedDomain='NODE_PROGRAM_FILES';Phase='REVALIDATE';BindingRole='IMAGE_LEAF';BindingOrdinal=3;Policy='OS_TOOL';RunnerSid=$runner;Information=[pscustomobject]@{Directory=$false;Bytes=[long]4;LinkCount=[uint32]2};LeafStatus='CAPTURED';HashStatus='CAPTURED';SignatureStatus='CAPTURED'}\n $availability=Format-SovereignSourceFixtureImageAdmissionDiagnosticV1 $script:SourceFixtureImageDiagnosticV1 $d $d.DiscretionaryAcl[0] 0 'SOURCE_FIXTURE_NODE_ACL_WRITER_UNPROVEN'|ConvertFrom-Json\n if($availability.phase-cne'REVALIDATE'-or$availability.bindingRole-cne'IMAGE_LEAF'-or$availability.leafHashSignatureAvailabilityScope-cne'CAPTURE_BASELINE_AVAILABILITY'-or$availability.leaf-cne'CAPTURED'-or$availability.hash-cne'CAPTURED'-or$availability.signature-cne'CAPTURED'){throw 'FIXTURE_DIAGNOSTIC_BASELINE_AVAILABILITY_SCOPE'}\n $text=$script:SourceFixtureImageNodeDescriptorV1.ToString()\n $projected=[scriptblock]::Create((ConvertTo-SovereignSourceFixtureImageDiagnosticPolicyV1 $text 'NODE'))\n $format=(Get-Item 'Function:\\Format-SovereignSourceFixtureImageAdmissionDiagnosticV1').ScriptBlock\n $saved=[Console]::Error;$writer=[IO.StringWriter]::new();[Console]::SetError($writer)\n try{\n  function Format-SovereignSourceFixtureImageAdmissionDiagnosticV1 {throw 'private-secret-format-error'}\n  $code='';try{&$projected $d $runner}catch{$code=$_.Exception.Message}\n  if($code-cne'SOURCE_FIXTURE_NODE_ACL_WRITER_UNPROVEN'-or$writer.ToString()-notmatch'\"code\":\"UNKNOWN\"'-or$writer.ToString()-match'private-secret'){throw 'FIXTURE_DIAGNOSTIC_FORMAT_FAILURE_CHANGED_DENIAL'}\n  Set-Item 'Function:\\Format-SovereignSourceFixtureImageAdmissionDiagnosticV1' $format\n  $writer.Dispose()\n  $code='';try{&$projected $d $runner}catch{$code=$_.Exception.Message}\n  if($code-cne'SOURCE_FIXTURE_NODE_ACL_WRITER_UNPROVEN'){throw 'FIXTURE_DIAGNOSTIC_STDERR_FAILURE_CHANGED_DENIAL'}\n }finally{[Console]::SetError($saved);Set-Item 'Function:\\Format-SovereignSourceFixtureImageAdmissionDiagnosticV1' $format}\n [Console]::Write('DIAGNOSTIC_PRIVACY_AND_FAULTS=PASS;modelOnly=true')\n}\n");
 assert.equal(result,'DIAGNOSTIC_PRIVACY_AND_FAULTS=PASS;modelOnly=true');
});
