import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {deflateSync,inflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,readdirSync,lstatSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyCurrentSourceCapsuleV1,buildCurrentSourceLooseObjectsV1} from './sovereign-source-fixture-current-git-capsule-v1.mjs';
import {renderSourceFixtureStageEntryV1,SOURCE_FIXTURE_STAGE_ENTRY_PATHS_V1} from './sovereign-source-fixture-stage-entry-v1.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const helper=join(root,'scripts/windows/stage-sovereign-core-source-fixtures-ci-v1.ps1');
const source=readFileSync(helper,'utf8');
const hash=(b,algorithm='sha256')=>createHash(algorithm).update(b).digest('hex');
const quoted=value=>"'"+value.replaceAll("'","''")+"'";
const psImage=String.raw`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`;
const psModules=String.raw`C:\Windows\System32\WindowsPowerShell\v1.0\Modules`;
const win={skip:process.platform!=='win32',timeout:120000};
function fixture(){
 const directory=mkdtempSync(join(tmpdir(),'stph-source-stage-data-'));
 const physical=realpathSync.native(directory),identity=lstatSync(directory),temporary=realpathSync.native(tmpdir());
 assert.ok(physical.startsWith(temporary+sep));
 return {directory,dispose(){
  assert.equal(realpathSync.native(directory),physical);
  const now=lstatSync(directory);assert.equal(now.dev,identity.dev);assert.equal(now.ino,identity.ino);assert.equal(now.isSymbolicLink(),false);
  const inspect=path=>{for(const name of readdirSync(path)){const p=join(path,name),s=lstatSync(p);assert.equal(s.isSymbolicLink(),false);assert.ok(realpathSync.native(p).startsWith(physical+sep));if(s.isDirectory())inspect(p);}};
  inspect(directory);rmSync(directory,{recursive:true});
 }};
}
function ps(body){
 const script="$ErrorActionPreference='Stop'\n$ProgressPreference='SilentlyContinue'\n$env:PSModulePath="+quoted(psModules)+"\n. "+quoted(helper)+"\n$policies=Initialize-SourceFixtureStagePoliciesV1 "+quoted(join(root,'scripts/windows'))+"\ntry{\n"+body+"\n}catch{[Console]::Error.WriteLine($_.ScriptStackTrace);throw}";
 const env={SystemRoot:String.raw`C:\Windows`,WINDIR:String.raw`C:\Windows`,PATH:dirname(process.execPath)+String.raw`;C:\Windows\System32`,PATHEXT:'.EXE',PSModulePath:psModules};
 for(const name of ['USERPROFILE','USERNAME','USERDOMAIN','LOCALAPPDATA','APPDATA','TEMP','TMP'])if(process.env[name])env[name]=process.env[name];
 return execFileSync(psImage,['-NoLogo','-NoProfile','-NonInteractive','-OutputFormat','Text','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{cwd:root,env,stdio:['ignore','pipe','pipe'],timeout:110000,encoding:'utf8',maxBuffer:4*1024*1024});
}
function capsule(entries=[{path:'source.txt',bytes:Buffer.from('a real fixed source fixture\n')}]){
 entries=[...entries].sort((a,b)=>Buffer.compare(Buffer.from(a.path),Buffer.from(b.path)));
 const bytes=entries.find(row=>row.path==='source.txt').bytes;
 const rows=entries.map(row=>({...row,blob:hash(Buffer.concat([Buffer.from(`blob ${row.bytes.length}\0`),row.bytes]),'sha1')}));
 const treeBytes=Buffer.concat(rows.map(row=>Buffer.concat([Buffer.from('100644 '+row.path+'\0'),Buffer.from(row.blob,'hex')])));
 const tree=hash(Buffer.concat([Buffer.from(`tree ${treeBytes.length}\0`),treeBytes]),'sha1');
 const commit=Buffer.from(`tree ${tree}\nauthor Fixture <fixture@example.invalid> 1 +0000\ncommitter Fixture <fixture@example.invalid> 1 +0000\n\nSource fixture only\n`);
 const head=hash(Buffer.concat([Buffer.from(`commit ${commit.length}\0`),commit]),'sha1');
 const listing=Buffer.concat(rows.map(row=>Buffer.from(`100644 blob ${row.blob}\t${row.path}\0`)));
 const verified=verifyCurrentSourceCapsuleV1({expectedHead:head,commitBytes:commit,lsTreeBytes:listing,members:entries});
 return {bytes,head,tree,commit,listing,members:entries,objects:buildCurrentSourceLooseObjectsV1(verified)};
}
function pack(objects){
 const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b;};
 const crc=bytes=>{let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (n^0xffffffff)>>>0;};
 let offset=12;const rows=[];
 for(const object of objects){
  const payload=object.rawBytes.subarray(object.rawBytes.indexOf(0)+1);let size=payload.length;
  const header=[({commit:1,tree:2,blob:3}[object.type]<<4)|(size&15)];size=Math.floor(size/16);
  while(size){header[header.length-1]|=128;header.push(size&127);size=Math.floor(size/128);}
  const entry=Buffer.concat([Buffer.from(header),deflateSync(payload)]);rows.push({sha:object.sha,entry,offset,crc:crc(entry)});offset+=entry.length;
 }
 const body=Buffer.concat([Buffer.from('PACK'),u32(2),u32(rows.length),...rows.map(x=>x.entry)]),digest=hash(body,'sha1');
 const data=Buffer.concat([body,Buffer.from(digest,'hex')]);rows.sort((a,b)=>a.sha.localeCompare(b.sha));
 const counts=new Array(256).fill(0);for(const r of rows)counts[parseInt(r.sha.slice(0,2),16)]++;
 for(let i=1;i<256;i++)counts[i]+=counts[i-1];
 const indexBody=Buffer.concat([Buffer.from([255,116,79,99]),u32(2),...counts.map(u32),...rows.map(r=>Buffer.from(r.sha,'hex')),...rows.map(r=>u32(r.crc)),...rows.map(r=>u32(r.offset)),Buffer.from(digest,'hex')]);
 return {name:'pack-'+digest,data,index:Buffer.concat([indexBody,Buffer.from(hash(indexBody,'sha1'),'hex')])};
}
test('stage entry remains a finite test-only source-data path with unchanged policy dependencies',()=>{
 for(const evidence of ['HOST_SOURCE_NAMESPACE_UNQUALIFIED','HOST_SOURCE_TRANSPORT_UNQUALIFIED','allTrackedBytesPinnedThroughTerminal=$true','knownJobsTerminal=$true','runtimeQualificationGranted=$false','stageRetainedForEvidence=$true'])assert.ok(source.includes(evidence));
 assert.match(source,/sourceRoot-cnotmatch'\^\[A-Za-z\]:/);
 assert.match(source,/expectedHead=\$env:STEPHANOS_SOURCE_FIXTURE_EXPECTED_HEAD/);
 assert.ok(source.indexOf('HOST_SOURCE_NAMESPACE_UNQUALIFIED')<source.indexOf("$commit=Invoke-SourceFixtureStageOwnedV1 'GIT_COMMIT'"));
 assert.match(source,/foreach\(\$name in @\('alternates','http-alternates'\)\)/);
 assert.match(source,/GIT_NO_LAZY_FETCH/);assert.match(source,/GIT_CONFIG_NOSYSTEM/);assert.match(source,/core\.multiPackIndex=false/);
 assert.doesNotMatch(source,/Start-Process|Process\]::Start|\.Kill\(|-Verb RunAs|Add-Type|Register-ScheduledTask|SetAccessControl/);
 for(const [path,pin] of [
  ['scripts/windows/prepare-sovereign-source-fixture-python-v1.ps1','565194dffbd80d671e41a4f73d17b8ab0adddae6bbbd804c039c0d009d198e3c'],
  ['scripts/windows/build-sovereign-owner-observer-native-v1.ps1','6d2b59836e71b989f8077eae69c9046e1c27787a8ee2d983b0853710debba4da'],
  ['scripts/windows/sovereign-source-fixture-toolchain-v1.ps1','2d570fcafccd017d090c3cbe4e9b597df4942e043ee1fe2f5331339d79ea17bd'],
  ['scripts/sovereign-source-fixture-current-git-capsule-v1.mjs','f052a76fd7f6f820c0916a4be8cca51b8ec52416ff5968f2c6c953a7463ecf1e'],
 ]){assert.equal(hash(readFileSync(join(root,path))),pin);assert.ok(source.includes(pin));}
});
test('source policy buffers reject substituted helper bytes before module evaluation',win,()=>{
 const f=fixture();try{
  writeFileSync(join(f.directory,'prepare-sovereign-source-fixture-python-v1.ps1'),"throw 'UNTRUSTED_BODY_EVALUATED'\n");
  const output=ps(`try{Initialize-SourceFixtureStagePoliciesV1 ${quoted(f.directory)};throw 'SUBSTITUTION_ACCEPTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_POLICY_BYTES'){throw}}\n'PRE_EVALUATION_SUBSTITUTION_REFUSED'`);
  assert.match(output,/PRE_EVALUATION_SUBSTITUTION_REFUSED/);
 }finally{f.dispose();}
});

test('private data roles cannot select the external image admission contract',win,()=>{
 const output=ps(`foreach($role in @('OS_TOOL','FIXTURE_NODE','image','true')){
 try{New-SourceFixtureStageStateV1 'C:\\not-an-image-authority' 'unused' $role;throw 'ROLE_SELECTED_IMAGE_POLICY'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_ROLE_UNPROVEN'){throw}}
 }
 if((Get-Command New-SovereignSourceFixtureStageImageV1 -ErrorAction SilentlyContinue)){throw 'GENERIC_IMAGE_CORE_LEAKED_TO_CALLER_SCOPE'}
 foreach($name in @('Read-SovereignSourceFixtureStageGitImageV1','Read-SovereignSourceFixtureStageNodeImageV1')){
  if(-not(Get-Command $name -ErrorAction SilentlyContinue)){throw 'FIXED_IMAGE_CONSTRUCTOR_NOT_VISIBLE'}
  $count=& $script:SFCStagePolicyV1 {param($n) @((Get-Command $n).Parameters.Keys).Count} $name
  if($count-ne0){throw 'CALLER_SELECTED_IMAGE_ARGUMENT'}
 }
 'CLOSED_IMAGE_CONSTRUCTORS_PASS;privateRolesUnchanged=true'`);
 assert.match(output,/CLOSED_IMAGE_CONSTRUCTORS_PASS/);
 assert.doesNotMatch(source,/New-SourceFixtureStageStateV1[^\n]*'(?:OS_TOOL|FIXTURE_NODE)'/);
 assert.match(source,/SourceFixtureToolSourceHomeV1=\[IO\.Path\]::GetFullPath\(\$home\)/);
 for(const name of ['Read-SovereignSourceFixtureStageGitImageV1','Read-SovereignSourceFixtureStageNodeImageV1'])assert.ok(source.includes(name));
 assert.ok(source.indexOf("$compiler=Assert-SourceFixtureStageImageV1 'GIT'")<source.indexOf('$result=Invoke-OwnerCompilerInJobV1',source.indexOf('function Invoke-SourceFixtureStageOwnedV1')));
});

test('an actual private source hardlink remains refused by the unchanged single-link identity',win,()=>{
 const f=fixture();try{
  const file=join(f.directory,'source.txt'),alias=join(f.directory,'source-alias.txt');writeFileSync(file,'private source with two names');
  const output=ps(`New-Item -ItemType HardLink -Path ${quoted(alias)} -Target ${quoted(file)} -ErrorAction Stop|Out-Null
 $sid=& $script:SFCStagePolicyV1 {SFPy-Sid};$state=New-SourceFixtureStageStateV1 ${quoted(f.directory)} $sid 'TRANSPORT'
 try{
  try{Add-SourceFixtureStageFilePinV1 $state ${quoted(file)} 2097152;throw 'PRIVATE_MULTILINK_ACCEPTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_PYTHON_OBJECT_TYPE_REPARSE_OR_LINK'){throw}}
  'PRIVATE_MULTILINK_REFUSED;imageAdmissionNotSelected=true'
 }finally{Close-SourceFixtureStageStateV1 $state}`);
  assert.match(output,/PRIVATE_MULTILINK_REFUSED/);
 }finally{f.dispose();}
});

test('missing live image custody refuses before the fixed query invokes its owned adapter',win,()=>{
 const f=fixture();try{
  const output=ps(`$script:SFCStageControlV1=${quoted(f.directory)};$script:SFCStageHeadV1=('a'*40)
 $script:SFCStageGitImageV1=$null;$script:SFCStageNodeImageV1=$null;$script:ModelOnlyAdapterCalls=0
 function Invoke-OwnerCompilerInJobV1{$script:ModelOnlyAdapterCalls++;throw 'MODEL_ONLY_ADAPTER_SHOULD_NOT_RUN'}
 foreach($role in @('GIT_COMMIT','GIT_LISTING','GIT_INDEX','CAPSULE')){
  try{Invoke-SourceFixtureStageOwnedV1 $role 'verify';throw 'MISSING_IMAGE_QUERY_ADMITTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_IMAGE_CAPTURE_UNPROVEN'){throw}}
 }
 if($script:ModelOnlyAdapterCalls-ne0){throw 'QUERY_PRECEDES_LIVE_CAPTURE'}
 'IMAGE_CAPTURE_PRECEDES_ADAPTER_PASS;adapterBody=MODEL_ONLY_NOT_EXECUTED'`);
  assert.match(output,/IMAGE_CAPTURE_PRECEDES_ADAPTER_PASS/);
 }finally{f.dispose();}
});
test('physical data pins prevent byte writes, leaf replacement and parent rename until close',win,()=>{
 const f=fixture();try{
  const directory=join(f.directory,'input');mkdirSync(directory);const file=join(directory,'empty.txt');writeFileSync(file,'');
  const output=ps(`$sid=& $script:SFCStagePolicyV1 {SFPy-Sid}
$state=New-SourceFixtureStageStateV1 ${quoted(directory)} $sid 'TRANSPORT'
try{
 $pin=Add-SourceFixtureStageFilePinV1 $state ${quoted(file)} 2097152
 if($pin.Bytes-ne0){throw 'EMPTY_DATA_UNSUPPORTED'}
 foreach($operation in @({[IO.File]::WriteAllText(${quoted(file)},'bad')},{[IO.File]::Delete(${quoted(file)})},{[IO.Directory]::Move(${quoted(directory)},${quoted(directory+'-moved')})})){
  $denied=$false;try{& $operation}catch{$denied=$true};if(-not$denied){throw 'LIVE_PIN_MUTATION_ADMITTED'}
 }
 Assert-SourceFixtureStageStateV1 $state
}finally{Close-SourceFixtureStageStateV1 $state}
[IO.File]::WriteAllText(${quoted(file)},'after-close')
'PHYSICAL_DATA_PINS_PASS;namespaceQualification=UNQUALIFIED'`);
  assert.match(output,/PHYSICAL_DATA_PINS_PASS/);assert.equal(readFileSync(file,'utf8'),'after-close');
 }finally{f.dispose();}
});
test('stage identity refusals preserve the original denial with closed same-object diagnostic context',win,()=>{
 const f=fixture();try{
  const file=join(f.directory,'object.txt');writeFileSync(file,'fixed diagnostic fixture\n');
  const output=ps(`$state=New-SourceFixtureStageStateV1 ${quoted(f.directory)} 'unused-fixture-sid' 'TRANSPORT'
$diagnosticPath=[IO.Path]::GetFullPath(${quoted(file)})
$handle=$script:SFCStageNativeV1::CreateFileW($diagnosticPath,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
if($handle-eq[IntPtr]::Zero-or$handle-eq[IntPtr]::new(-1)){throw 'DIAGNOSTIC_FIXTURE_OPEN'}
$previous=[Console]::Error;$writer=[IO.StringWriter]::new();[Console]::SetError($writer)
try{
 foreach($phase in @('CAPTURE','WRITE','REVALIDATE','NAMESPACE')){
  try{Get-SourceFixtureStageIdentityV1 $handle $diagnosticPath $true $state $phase;throw 'TYPE_MISMATCH_ACCEPTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_PYTHON_OBJECT_TYPE_REPARSE_OR_LINK'){throw}}
 }
}finally{[Console]::SetError($previous);[void]$script:SFCStageNativeV1::CloseHandle($handle)}
[Console]::Write($writer.ToString());$writer.Dispose()`);
  const rows=output.trim().split(/\r?\n/).map(line=>{
   assert.ok(line.startsWith('SOURCE_FIXTURE_PYTHON_OBJECT_DIAGNOSTIC '));
   return JSON.parse(line.slice('SOURCE_FIXTURE_PYTHON_OBJECT_DIAGNOSTIC '.length));
  });
  assert.deepEqual(rows.map(row=>row.phase),['CAPTURE','WRITE','REVALIDATE','NAMESPACE']);
  for(const row of rows){
   assert.equal(row.schemaVersion,'stephanos.source-fixture-python-object-diagnostic.v1');
   assert.equal(row.status,'OBSERVED');assert.equal(row.stateRole,'TRANSPORT');assert.equal(row.objectCategory,'DIRECTORY');
   assert.equal(row.expectedDirectory,true);assert.equal(row.actualDirectory,false);assert.equal(row.reparse,false);
   assert.equal(row.linkClass,'ONE');assert.equal(row.subpredicate,'DIRECTORY_TYPE_MISMATCH');
   assert.equal(row.sourceOnly,true);assert.equal(row.runtimeQualificationGranted,false);
   assert.ok(Number.isSafeInteger(row.ancestorOrdinal));assert.ok(row.ancestorOrdinal>=0&&row.ancestorOrdinal<=32);
  }
  assert.equal(output.includes(file),false,'diagnostics must not expose the source path');
  assert.doesNotMatch(output,/"(?:path|sid|fileId|hash|attributes)"/i);
 }finally{f.dispose();}
});
test('actual KnownFolder source namespace is measured and a denial stays held without provisioning',win,t=>{
 const output=ps(`$sid=& $script:SFCStagePolicyV1 {SFPy-Sid}
$root=[IO.Path]::Combine([Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData),'Temp','SCore-not-created-fixture')
$state=New-SourceFixtureStageStateV1 $root $sid 'STAGE'
try{
 try{Add-SourceFixtureStageParentPinsV1 $state $root;$status='QUALIFIED_READONLY_ANCESTORS'}catch{if($_.Exception.Message-notmatch'^(?:SOURCE_FIXTURE_STAGE_|SOURCE_FIXTURE_PYTHON_)'){throw};$status='HELD_EXISTING_NAMESPACE'}
 [ordered]@{status=$status;created=$false;sourceOnly=$true;runtimeQualificationGranted=$false}|ConvertTo-Json -Compress
}finally{Close-SourceFixtureStageStateV1 $state}`);
  const observation=JSON.parse(output.trim());assert.ok(['QUALIFIED_READONLY_ANCESTORS','HELD_EXISTING_NAMESPACE'].includes(observation.status));assert.equal(observation.created,false);assert.equal(observation.runtimeQualificationGranted,false);t.diagnostic(JSON.stringify(observation));
});
test('create-only fixture descendants have the real protected owner and DACL without qualifying Temp ancestors',win,()=>{
 const f=fixture();try{
  const output=ps(`$sid=& $script:SFCStagePolicyV1 {SFPy-Sid}
$data=New-SourceFixtureStageStateV1 ${quoted(f.directory)} $sid 'TRANSPORT'
$policy=New-SourceFixtureStageStateV1 ${quoted(f.directory)} $sid 'STAGE'
try{
 $path=[IO.Path]::Combine(${quoted(f.directory)},'private','empty.txt')
 $pin=Write-SourceFixtureStageFileV1 $data $path ([byte[]]::new(0))
 Assert-SourceFixtureStageAclV1 $policy $pin.Handle $pin.Path $false
 $descriptor=Read-SourceFixtureStageDescriptorV1 $pin.Handle
 if($descriptor.Owner.Value-cne$sid-or($descriptor.ControlFlags-band[Security.AccessControl.ControlFlags]::DiscretionaryAclProtected)-eq0){throw 'DESCENDANT_DESCRIPTOR_UNPROVEN'}
 'REAL_DESCENDANT_DESCRIPTOR_PASS;ancestorQualification=CONTROLLED_UNQUALIFIED_FIXTURE'
}finally{Close-SourceFixtureStageStateV1 $data;Close-SourceFixtureStageStateV1 $policy}`);
  assert.match(output,/REAL_DESCENDANT_DESCRIPTOR_PASS/);
 }finally{f.dispose();}
});
test('exact query prefix changes only fixed Git environment while original limits and job custody remain',win,()=>{
 const output=ps(`$projected=Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText
if(-not$projected.Contains("'GIT_NO_LAZY_FETCH'")){throw 'ENVIRONMENT_MISSING'}
 if(-not$projected.Contains('Read-SourceFixtureStageQueryV1')-or$projected.Contains('ReadToEndAsync()')-or-not$projected.Contains('WriteInt32($limits,16,0x2200)')){throw 'QUERY_BOUND_MODEL_MISSING'}
try{Get-SourceFixtureStageJobScriptV1 ($policies.PrimitiveText+' ');throw 'MODIFIED_PRIMITIVE_ACCEPTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_JOB_PRIMITIVE_BYTES'){throw}}
'FIXED_QUERY_PROJECTION_PASS'`);
 assert.match(output,/FIXED_QUERY_PROJECTION_PASS/);
});
test('native x64 ABI and inner memory readback are real while SELF and later compiler scope remain uncapped',win,t=>{
 const f=fixture();try{
  const producer=String.raw`$ProgressPreference='SilentlyContinue'
$assembly=[AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('OwnedMemoryFixture'),[Reflection.Emit.AssemblyBuilderAccess]::Run)
$type=$assembly.DefineDynamicModule('Native').DefineType('OwnedMemoryFixture','Public,Abstract,Sealed')
foreach($row in @(@('VirtualAlloc',[IntPtr],@([IntPtr],[UIntPtr],[uint32],[uint32])),@('VirtualFree',[bool],@([IntPtr],[UIntPtr],[uint32])))){
 $method=$type.DefinePInvokeMethod($row[0],'C:\Windows\System32\kernel32.dll',$row[0],[Reflection.MethodAttributes]'Public,Static,PinvokeImpl',[Reflection.CallingConventions]::Standard,$row[1],[type[]]$row[2],[Runtime.InteropServices.CallingConvention]::Winapi,[Runtime.InteropServices.CharSet]::Unicode);$method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
}
$api=$type.CreateType();$small=$api::VirtualAlloc([IntPtr]::Zero,[UIntPtr]::new([uint64]16777216),0x3000,4)
if($small-eq[IntPtr]::Zero){throw 'SMALL_ALLOCATION_UNPROVEN'}
try{[Runtime.InteropServices.Marshal]::WriteByte($small,0,37)}finally{if(-not$api::VirtualFree($small,[UIntPtr]::Zero,0x8000)){throw 'SMALL_FREE_UNPROVEN'}}
$large=$api::VirtualAlloc([IntPtr]::Zero,[UIntPtr]::new([uint64]1342177280),0x3000,4)
if($large-ne[IntPtr]::Zero){[void]$api::VirtualFree($large,[UIntPtr]::Zero,0x8000);throw 'OVER_CAP_ALLOCATION_ADMITTED'}
[Console]::WriteLine('SMALL_ALLOCATION_PASS;OVER_CAP_ALLOCATION_REFUSED')`;
  const output=ps(`$assembly=[AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('QueryAbiFixture'),[Reflection.Emit.AssemblyBuilderAccess]::Run);$module=$assembly.DefineDynamicModule('Abi')
$layout=[Reflection.TypeAttributes]'Public,Sealed,SequentialLayout'
$basic=$module.DefineType('Basic',$layout,[ValueType])
foreach($row in @(@('ProcessTime',[long]),@('JobTime',[long]),@('Flags',[uint32]),@('Minimum',[UIntPtr]),@('Maximum',[UIntPtr]),@('Active',[uint32]),@('Affinity',[UIntPtr]),@('Priority',[uint32]),@('Scheduling',[uint32]))){[void]$basic.DefineField($row[0],$row[1],[Reflection.FieldAttributes]::Public)}
$basicType=$basic.CreateType();$io=$module.DefineType('Counters',$layout,[ValueType]);foreach($name in @('ReadOps','WriteOps','OtherOps','ReadBytes','WriteBytes','OtherBytes')){[void]$io.DefineField($name,[uint64],[Reflection.FieldAttributes]::Public)};$ioType=$io.CreateType()
$extended=$module.DefineType('Extended',$layout,[ValueType]);[void]$extended.DefineField('Basic',$basicType,[Reflection.FieldAttributes]::Public);[void]$extended.DefineField('Io',$ioType,[Reflection.FieldAttributes]::Public)
foreach($name in @('ProcessMemory','JobMemory','PeakProcess','PeakJob')){[void]$extended.DefineField($name,[UIntPtr],[Reflection.FieldAttributes]::Public)};$extendedType=$extended.CreateType()
if([Runtime.InteropServices.Marshal]::SizeOf([Activator]::CreateInstance($basicType))-ne64-or[Runtime.InteropServices.Marshal]::SizeOf([Activator]::CreateInstance($ioType))-ne48-or[Runtime.InteropServices.Marshal]::SizeOf([Activator]::CreateInstance($extendedType))-ne144-or[Runtime.InteropServices.Marshal]::OffsetOf($extendedType,'JobMemory').ToInt32()-ne120-or[Runtime.InteropServices.Marshal]::OffsetOf($basicType,'Flags').ToInt32()-ne16){throw 'ACTUAL_ABI_MISMATCH'}
$script:SFCStageControlV1=${quoted(f.directory)};$script:SFCStageReaderGitV1=${quoted(f.directory)};$script:SFCStageGitObjectsV1=${quoted(f.directory)};$script:SFCStageIndexV1=${quoted(join(f.directory,'unused.index'))}
. ([scriptblock]::Create((Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false
$nativeInfo=[Runtime.InteropServices.Marshal]::AllocHGlobal(144)
try{[uint32]$returned=0;if(-not$jobApi::QueryInformationJobObject($buildJob,9,$nativeInfo,144,[ref]$returned)-or$returned-ne144-or[Runtime.InteropServices.Marshal]::ReadInt32($nativeInfo,16)-ne0x2000-or[Runtime.InteropServices.Marshal]::ReadInt64($nativeInfo,120)-ne0){throw 'SELF_SCOPE_WAS_CAPPED'}}finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($nativeInfo)}
$compiler=${quoted(psImage)};$arguments=@('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',${quoted(Buffer.from(producer,'utf16le').toString('base64'))});$sdkBin='C:\Windows\System32';$output=${quoted(f.directory)}
$observed=Invoke-OwnerCompilerInJobV1
if($observed.ExitCode-ne0-or-not$observed.StandardOutput.Contains('SMALL_ALLOCATION_PASS;OVER_CAP_ALLOCATION_REFUSED')-or$observed.QueryLimits.limitFlags-ne0x2200-or$observed.QueryLimits.jobMemoryBytes-ne1073741824-or$observed.QueryLimits.scope-cne'OWNED_QUERY_INNER_JOB'){throw 'ACTUAL_MEMORY_BOUND_UNPROVEN'}
Assert-BuildDescendantsExited
$observed.QueryLimits|ConvertTo-Json -Compress`);
  const observed=JSON.parse(output.trim());assert.equal(observed.jobMemoryBytes,1073741824);assert.equal(observed.limitFlags,8704);assert.equal(observed.runtimeQualificationGranted,false);t.diagnostic(JSON.stringify(observed));
 }finally{f.dispose();}
});
test('low-memory stdout and stderr floods trigger the shared live cap and retain only owned cleanup',win,()=>{
 const f=fixture();try{
  const programs=[
   "$b=[byte[]]::new(8192);$s=[Console]::OpenStandardOutput();while($true){$s.Write($b,0,$b.Length)}",
   "$b=[byte[]]::new(8192);$s=[Console]::OpenStandardError();while($true){$s.Write($b,0,$b.Length)}",
   "$b=[byte[]]::new(8192);$o=[Console]::OpenStandardOutput();$e=[Console]::OpenStandardError();for($n=0;$n-lt75;$n++){$o.Write($b,0,$b.Length);$e.Write($b,0,$b.Length)}",
  ];
  const commands=programs.map(program=>Buffer.from("$ProgressPreference='SilentlyContinue';"+program,'utf16le').toString('base64'));
  const output=ps(`$script:SFCStageControlV1=${quoted(f.directory)};$script:SFCStageReaderGitV1=${quoted(f.directory)};$script:SFCStageGitObjectsV1=${quoted(f.directory)};$script:SFCStageIndexV1=${quoted(join(f.directory,'unused.index'))}
. ([scriptblock]::Create((Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false
foreach($program in @(${commands.map(quoted).join(',')})){
 $compiler=${quoted(psImage)};$arguments=@('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',$program);$sdkBin='C:\Windows\System32';$output=${quoted(f.directory)}
 $clock=[Diagnostics.Stopwatch]::StartNew()
 try{Invoke-OwnerCompilerInJobV1;throw 'FLOOD_ACCEPTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_QUERY_OUTPUT_BOUND'){throw}}
 if($clock.ElapsedMilliseconds-ge10000-or$script:OwnerObserverCompilerCustodyUnresolvedV1){throw 'FLOOD_TERMINAL_UNPROVEN'}
 Assert-BuildDescendantsExited
}
'STDOUT_STDERR_SHARED_BOUND_PASS;ownedJobsTerminal=true;runtimeQualificationGranted=false'`);
  assert.match(output,/STDOUT_STDERR_SHARED_BOUND_PASS/);
 }finally{f.dispose();}
});
test('exact byte-limit UTF8 is decoded only at owned terminal and invalid UTF8 remains held',win,()=>{
 const f=fixture();try{
  const good="$s=([string][char]233)*524288;$b=[Text.UTF8Encoding]::new($false,$true).GetBytes($s);[Console]::OpenStandardOutput().Write($b,0,$b.Length)";
  const bad="[Console]::OpenStandardOutput().Write([byte[]]@(255),0,1)";
  const output=ps(`$script:SFCStageControlV1=${quoted(f.directory)};$script:SFCStageReaderGitV1=${quoted(f.directory)};$script:SFCStageGitObjectsV1=${quoted(f.directory)};$script:SFCStageIndexV1=${quoted(join(f.directory,'unused.index'))}
. ([scriptblock]::Create((Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false;$compiler=${quoted(psImage)};$sdkBin='C:\Windows\System32';$output=${quoted(f.directory)}
$arguments=@('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',${quoted(Buffer.from(good,'utf16le').toString('base64'))});$positive=Invoke-OwnerCompilerInJobV1
if($positive.ExitCode-ne0-or$positive.RetainedBytes-ne1048576-or$positive.StandardOutput.Length-ne524288-or-not$positive.DescendantsExited){throw 'EXACT_BOUND_UTF8_UNPROVEN'}
$arguments=@('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',${quoted(Buffer.from(bad,'utf16le').toString('base64'))})
try{Invoke-OwnerCompilerInJobV1;throw 'INVALID_UTF8_ACCEPTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_QUERY_UTF8_UNPROVEN'){throw}}
if($script:OwnerObserverCompilerCustodyUnresolvedV1){throw 'UTF8_FAILURE_TERMINAL_UNPROVEN'};Assert-BuildDescendantsExited
'EXACT_BOUND_UTF8_PASS;invalidUtf8=HELD;runtimeQualificationGranted=false'`);
  assert.match(output,/EXACT_BOUND_UTF8_PASS/);
 }finally{f.dispose();}
});
test('actual lost inner-Job proof retains UNKNOWN handles and source pins until the dedicated fixture exits',win,()=>{
 const f=fixture();try{
  const file=join(f.directory,'source-held.txt');writeFileSync(file,'held through unknown');
  const producer=Buffer.from("$ProgressPreference='SilentlyContinue';[Console]::WriteLine('fixed short fixture')",'utf16le').toString('base64');
  const output=ps(`$sid=& $script:SFCStagePolicyV1 {SFPy-Sid};$transport=New-SourceFixtureStageStateV1 ${quoted(f.directory)} $sid 'TRANSPORT';$stage=$tool=$nodeState=$null
$null=Add-SourceFixtureStageFilePinV1 $transport ${quoted(file)} 2097152
$script:SFCStageControlV1=${quoted(f.directory)};$script:SFCStageReaderGitV1=${quoted(f.directory)};$script:SFCStageGitObjectsV1=${quoted(f.directory)};$script:SFCStageIndexV1=${quoted(join(f.directory,'unused.index'))}
. ([scriptblock]::Create((Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false
# Only this disposable negative fixture closes its OWN inner Job handle after
# observing root terminal. Its subsequent native accounting is truly unavailable.
function Read-SourceFixtureStageQueryV1 {
 if($jobApi::WaitForSingleObject($process,5000)-ne0){throw 'CONTROLLED_ROOT_TERMINAL_UNPROVEN'}
 if(-not$jobApi::CloseHandle($innerJob)){throw 'CONTROLLED_OWNED_HANDLE_CLOSE_UNPROVEN'}
 throw 'CONTROLLED_INNER_JOB_PROOF_LOST'
}
$compiler=${quoted(psImage)};$arguments=@('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',${quoted(producer)});$sdkBin='C:\Windows\System32';$output=${quoted(f.directory)}
try{Invoke-OwnerCompilerInJobV1;throw 'LOST_PROOF_ACCEPTED'}catch{if($_.Exception.Message-cne'CONTROLLED_INNER_JOB_PROOF_LOST'){throw}}
if(-not$script:OwnerObserverCompilerCustodyUnresolvedV1-or$script:OwnerObserverNativeCompilerFailureReadersV1.Count-ne2-or$script:OwnerObserverNativeCompilerFailureHandlesV1.Count-lt1){throw 'UNKNOWN_KERNEL_CUSTODY_RELEASED'}
$handler=@((Get-Command Invoke-SourceFixtureStageV1).ScriptBlock.Ast.FindAll({param($n) $n-is[System.Management.Automation.Language.TryStatementAst]-and$null-ne$n.Finally-and$n.Finally.Extent.Text.Contains('$script:SFCStageRetainedV1.Add($state)')},$true))
if($handler.Count-ne1){throw 'FINALIZER_BINDING'};$text=$handler[0].Finally.Extent.Text;$complete=$false;. ([scriptblock]::Create($text.Substring(1,$text.Length-2)))
if($transport.Closed-or$script:SFCStageRetainedV1.Count-ne1){throw 'UNKNOWN_SOURCE_PINS_RELEASED'}
$denied=$false;try{[IO.File]::WriteAllText(${quoted(file)},'bad')}catch{$denied=$true};if(-not$denied){throw 'UNKNOWN_SOURCE_NOT_PINNED'}
'UNKNOWN_CUSTODY_RETAINED;innerJobEmpty=UNPROVEN;runtimeQualificationGranted=false'`);
  assert.match(output,/UNKNOWN_CUSTODY_RETAINED;innerJobEmpty=UNPROVEN/);assert.equal(readFileSync(file,'utf8'),'held through unknown');
 }finally{f.dispose();}
});
test('real Git checkout-scoped EOL configuration preserves raw blobs and CRLF remains inadmissible',win,()=>{
 const f=fixture(),c=capsule();try{
  const repository=join(f.directory,'checkout'),git=join(repository,'.git');mkdirSync(join(git,'objects'),{recursive:true});mkdirSync(join(git,'refs'));
  for(const object of c.objects){mkdirSync(join(git,'objects',object.sha.slice(0,2)),{recursive:true});writeFileSync(join(git,'objects',object.sha.slice(0,2),object.sha.slice(2)),object.compressedBytes);}
  writeFileSync(join(git,'HEAD'),c.head+'\n');writeFileSync(join(git,'config'),'[core]\nrepositoryformatversion = 0\nbare = false\nautocrlf = true\nattributesfile = NUL\n');
  const output=ps(`$script:SFCStageControlV1=${quoted(f.directory)};$script:SFCStageReaderGitV1=${quoted(git)};$script:SFCStageGitObjectsV1=${quoted(join(git,'objects'))};$script:SFCStageIndexV1=${quoted(join(git,'index'))}
$query=Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText
$marker='    $environment[''GIT_GRAFT_FILE'']=''NUL'''
if($query.IndexOf($marker,[StringComparison]::Ordinal)-lt0){throw 'CHECKOUT_ENVIRONMENT_ANCHOR'}
$configuration=@'
    $environment['GIT_CONFIG_COUNT']='2';$environment['GIT_CONFIG_KEY_0']='core.autocrlf';$environment['GIT_CONFIG_VALUE_0']=$script:FixtureCheckoutAutocrlf
    $environment['GIT_CONFIG_KEY_1']='core.eol';$environment['GIT_CONFIG_VALUE_1']='lf'
'@
. ([scriptblock]::Create($query.Replace($marker,$marker+[Environment]::NewLine+$configuration)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false;$compiler=${quoted(String.raw`C:\Program Files\Git\cmd\git.exe`)};$sdkBin=${quoted(String.raw`C:\Windows\System32`)};$output=${quoted(f.directory)}
$arguments=@('--no-pager','--no-optional-locks','--no-replace-objects',${quoted('--work-tree='+repository)},'-c','core.fsmonitor=false','-c','core.hooksPath=NUL','-c','advice.graftFileDeprecated=false','read-tree','--reset','-u',${quoted(c.head)})
$script:FixtureCheckoutAutocrlf='true';$first=Invoke-OwnerCompilerInJobV1
if($first.ExitCode-ne0){throw 'CRLF_CONTROL_CHECKOUT_FAILED'}
$baseline=[IO.File]::ReadAllBytes(${quoted(join(repository,'source.txt'))})
[IO.File]::Delete(${quoted(join(repository,'source.txt'))});[IO.File]::Delete(${quoted(join(git,'index'))})
$script:FixtureCheckoutAutocrlf='false';$second=Invoke-OwnerCompilerInJobV1
if($second.ExitCode-ne0){throw 'RAW_CHECKOUT_FAILED'}
$raw=[IO.File]::ReadAllBytes(${quoted(join(repository,'source.txt'))});Assert-BuildDescendantsExited
[ordered]@{schemaVersion='stephanos.source-fixture-eol-control.v1';baselineBase64=[Convert]::ToBase64String($baseline);rawBase64=[Convert]::ToBase64String($raw);scope='CHECKOUT_ENVIRONMENT_ONLY';globalConfigurationChanged=$false;runtimeQualificationGranted=$false}|ConvertTo-Json -Compress`);
  const measured=JSON.parse(output.trim()),baseline=Buffer.from(measured.baselineBase64,'base64'),raw=Buffer.from(measured.rawBase64,'base64');
  assert.deepEqual(baseline,Buffer.from(c.bytes.toString().replaceAll('\n','\r\n')));assert.deepEqual(raw,c.bytes);
  assert.throws(()=>verifyCurrentSourceCapsuleV1({expectedHead:c.head,commitBytes:c.commit,lsTreeBytes:c.listing,members:[{path:'source.txt',bytes:baseline}]}),/BLOB_SHA/);
  assert.equal(verifyCurrentSourceCapsuleV1({expectedHead:c.head,commitBytes:c.commit,lsTreeBytes:c.listing,members:[{path:'source.txt',bytes:raw}]}).head,c.head);
  assert.equal(measured.globalConfigurationChanged,false);assert.equal(measured.runtimeQualificationGranted,false);
 }finally{f.dispose();}
});
test('opaque CRLF stays byte-exact and an explicit conflicting EOL attribute still refuses',win,()=>{
 for(const scenario of [
  {attributes:'source.txt -text\n',bytes:Buffer.from('opaque\r\n'),admitted:true},
  {attributes:'source.txt text eol=crlf\n',bytes:Buffer.from('canonical\n'),admitted:false},
 ]){
  const f=fixture(),c=capsule([{path:'.gitattributes',bytes:Buffer.from(scenario.attributes)},{path:'source.txt',bytes:scenario.bytes}]);try{
   const repository=join(f.directory,'checkout'),git=join(repository,'.git');mkdirSync(join(git,'objects'),{recursive:true});mkdirSync(join(git,'refs'));
   for(const object of c.objects){mkdirSync(join(git,'objects',object.sha.slice(0,2)),{recursive:true});writeFileSync(join(git,'objects',object.sha.slice(0,2),object.sha.slice(2)),object.compressedBytes);}
   writeFileSync(join(git,'HEAD'),c.head+'\n');writeFileSync(join(git,'config'),'[core]\nrepositoryformatversion = 0\nbare = false\nautocrlf = true\nattributesfile = NUL\n');
   const output=ps(`$script:SFCStageControlV1=${quoted(f.directory)};$script:SFCStageReaderGitV1=${quoted(git)};$script:SFCStageGitObjectsV1=${quoted(join(git,'objects'))};$script:SFCStageIndexV1=${quoted(join(git,'index'))}
$query=Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText;$marker='    $environment[''GIT_GRAFT_FILE'']=''NUL'''
$configuration=@'
    $environment['GIT_CONFIG_COUNT']='2';$environment['GIT_CONFIG_KEY_0']='core.autocrlf';$environment['GIT_CONFIG_VALUE_0']='false'
    $environment['GIT_CONFIG_KEY_1']='core.eol';$environment['GIT_CONFIG_VALUE_1']='lf'
'@
. ([scriptblock]::Create($query.Replace($marker,$marker+[Environment]::NewLine+$configuration)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false;$compiler=${quoted(String.raw`C:\Program Files\Git\cmd\git.exe`)};$sdkBin=${quoted(String.raw`C:\Windows\System32`)};$output=${quoted(f.directory)}
$arguments=@('--no-pager','--no-optional-locks','--no-replace-objects',${quoted('--work-tree='+repository)},'-c','core.fsmonitor=false','-c','core.hooksPath=NUL','-c','advice.graftFileDeprecated=false','read-tree','--reset','-u',${quoted(c.head)});$result=Invoke-OwnerCompilerInJobV1
if($result.ExitCode-ne0){throw 'ATTRIBUTE_CHECKOUT_FAILED'};Assert-BuildDescendantsExited
[Convert]::ToBase64String([IO.File]::ReadAllBytes(${quoted(join(repository,'source.txt'))}))`);
   const materialized=Buffer.from(output.trim(),'base64'),members=c.members.map(row=>row.path==='source.txt'?{path:row.path,bytes:materialized}:row);
   if(scenario.admitted){assert.deepEqual(materialized,scenario.bytes);assert.equal(verifyCurrentSourceCapsuleV1({expectedHead:c.head,commitBytes:c.commit,lsTreeBytes:c.listing,members}).head,c.head);}
   else{assert.notDeepEqual(materialized,scenario.bytes);assert.throws(()=>verifyCurrentSourceCapsuleV1({expectedHead:c.head,commitBytes:c.commit,lsTreeBytes:c.listing,members}),/BLOB_SHA/);}
  }finally{f.dispose();}
 }
});
test('root exit with a live descendant holding inherited pipes waits for owned Job empty',win,()=>{
 const f=fixture();try{
  const marker=join(f.directory,'descendant-started.txt');
  const descendant=`$ProgressPreference='SilentlyContinue';[IO.File]::WriteAllText(${quoted(marker)},'owned child active');[Console]::WriteLine('owned-descendant-active');[Threading.Thread]::Sleep(30000)`;
  const producer=`$ProgressPreference='SilentlyContinue';$start=[Diagnostics.ProcessStartInfo]::new(${quoted(psImage)},'-NoLogo -NoProfile -NonInteractive -EncodedCommand ${Buffer.from(descendant,'utf16le').toString('base64')}');$start.UseShellExecute=$false;$start.CreateNoWindow=$true;$child=[Diagnostics.Process]::Start($start);$clock=[Diagnostics.Stopwatch]::StartNew();while(-not[IO.File]::Exists(${quoted(marker)})){if($clock.ElapsedMilliseconds-gt5000){throw 'CHILD_START_UNPROVEN'};[Threading.Thread]::Sleep(5)};[Console]::WriteLine('owned-root-exiting')`;
  const output=ps(`$script:SFCStageControlV1=${quoted(f.directory)};$script:SFCStageReaderGitV1=${quoted(f.directory)};$script:SFCStageGitObjectsV1=${quoted(f.directory)};$script:SFCStageIndexV1=${quoted(join(f.directory,'unused.index'))}
. ([scriptblock]::Create((Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false;$compiler=${quoted(psImage)};$sdkBin='C:\Windows\System32';$output=${quoted(f.directory)}
$arguments=@('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',${quoted(Buffer.from(producer,'utf16le').toString('base64'))});$clock=[Diagnostics.Stopwatch]::StartNew();$result=Invoke-OwnerCompilerInJobV1
if($result.ExitCode-ne0-or-not$result.StandardOutput.Contains('owned-root-exiting')-or-not$result.DescendantsExited-or$clock.ElapsedMilliseconds-ge10000-or$script:OwnerObserverCompilerCustodyUnresolvedV1){throw 'HELD_PIPE_JOB_DRAIN_UNPROVEN'}
Assert-BuildDescendantsExited;'ROOT_EXIT_HELD_PIPE_PASS;ownedJobEmpty=true;runtimeQualificationGranted=false'`);
  assert.match(output,/ROOT_EXIT_HELD_PIPE_PASS/);assert.equal(readFileSync(marker,'utf8'),'owned child active');
 }finally{f.dispose();}
});
test('one pinned metadata manifest closes local commondir, shallow, graft and ambiguous-ref routing for both consumers',win,()=>{
 const f=fixture(),c=capsule();try{
  const sourceObjects=join(f.directory,'source-objects');mkdirSync(sourceObjects);
  for(const object of c.objects){mkdirSync(join(sourceObjects,object.sha.slice(0,2)),{recursive:true});writeFileSync(join(sourceObjects,object.sha.slice(0,2),object.sha.slice(2)),object.compressedBytes);}
  const decoy=join(f.directory,'local-decoy');mkdirSync(join(decoy,'objects'),{recursive:true});mkdirSync(join(decoy,'refs'));
  writeFileSync(join(decoy,'config'),'[core]\nrepositoryformatversion = 1\n[extensions]\nobjectFormat = sha256\n');writeFileSync(join(decoy,'HEAD'),'b'.repeat(40)+'\n');
  const evil=join(f.directory,'controlled-reader');mkdirSync(join(evil,'objects'),{recursive:true});mkdirSync(join(evil,'refs','tags'),{recursive:true});mkdirSync(join(evil,'info'));
  for(const object of c.objects){mkdirSync(join(evil,'objects',object.sha.slice(0,2)),{recursive:true});writeFileSync(join(evil,'objects',object.sha.slice(0,2),object.sha.slice(2)),object.compressedBytes);}
  writeFileSync(join(evil,'HEAD'),c.head+'\n');writeFileSync(join(evil,'commondir'),decoy+'\n');writeFileSync(join(evil,'shallow'),'invalid-local-shallow\n');writeFileSync(join(evil,'info','grafts'),'invalid-local-graft\n');
  writeFileSync(join(evil,'config'),'[core]\nrepositoryformatversion = 0\nbare = true\nwarnAmbiguousRefs = false\n');writeFileSync(join(evil,'refs','tags',c.head),c.head+'\n');
  const files=[],dirs=[];const visit=p=>{dirs.push(p);for(const name of readdirSync(p)){const child=join(p,name);if(lstatSync(child).isDirectory())visit(child);else files.push(child);}};visit(evil);
  const owner=join(f.directory,'owned');mkdirSync(owner);const validRepo=join(owner,'repository');
  const output=ps(`$sid=& $script:SFCStagePolicyV1 {SFPy-Sid};$inputState=New-SourceFixtureStageStateV1 ${quoted(sourceObjects)} $sid 'TRANSPORT';$ownerState=New-SourceFixtureStageStateV1 ${quoted(owner)} $sid 'TRANSPORT';$decoyState=New-SourceFixtureStageStateV1 ${quoted(evil)} $sid 'TRANSPORT'
try{
 foreach($path in @(${dirs.map(quoted).join(',')})){Add-SourceFixtureStageDirectoryPinV1 $decoyState $path};foreach($path in @(${files.map(quoted).join(',')})){$null=Add-SourceFixtureStageFilePinV1 $decoyState $path 2097152}
 $script:SFCStageControlV1=${quoted(f.directory)};$script:SFCStageReaderGitV1=${quoted(evil)};$script:SFCStageGitObjectsV1=${quoted(join(evil,'objects'))};$script:SFCStageIndexV1=${quoted(join(f.directory,'unused.index'))};$script:SFCStageHeadV1=${quoted(c.head)};$script:SFCStageNamespaceStateV1=$decoyState
 $script:SFCStageGitImageV1=& $script:SFCStagePolicyV1 {Read-SovereignSourceFixtureStageGitImageV1}
 . ([scriptblock]::Create((Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText)));$script:OwnerObserverCompilerCustodyUnresolvedV1=$false
 $commit=Invoke-SourceFixtureStageOwnedV1 'GIT_COMMIT';$listing=Invoke-SourceFixtureStageOwnedV1 'GIT_LISTING'
 if([Convert]::ToBase64String([Text.UTF8Encoding]::new($false,$true).GetBytes($commit))-cne${quoted(c.commit.toString('base64'))}-or[Convert]::ToBase64String([Text.UTF8Encoding]::new($false,$true).GetBytes($listing))-cne${quoted(c.listing.toString('base64'))}){throw 'EXPLICIT_CONTEXT_REDIRECTED'}
 New-SourceFixtureStageDirectoryV1 $ownerState ${quoted(validRepo)}
 foreach($kind in @('READER','STAGED')){
  $private=if($kind-ceq'STAGED'){${quoted(join(validRepo,'.git'))}}else{${quoted(join(owner,'reader.git'))}}
  Initialize-SourceFixtureStageGitMetadataV1 $ownerState $private ${quoted(c.head)} $kind
  $null=Copy-SourceFixtureStageGitTransportV1 $inputState $ownerState ${quoted(sourceObjects)} ([IO.Path]::Combine($private,'objects'))
  foreach($name in @('commondir','config','HEAD','shallow','info/grafts','objects/info/alternates','objects/info/http-alternates')){
   $denied=$false;try{[IO.File]::WriteAllText([IO.Path]::Combine($private,$name),${quoted(decoy)})}catch{$denied=$true};if(-not$denied){throw 'METADATA_MARKER_MUTABLE'}
  }
  if([IO.File]::ReadAllText([IO.Path]::Combine($private,'commondir'))-cne('.'+[char]10)){throw 'SELF_COMMONDIR_UNPROVEN'}
  Assert-SourceFixtureStageNamespaceV1 $ownerState $private
 }
 # Remove only the query-only metadata environment in this controlled fixture.
 # This exercises the later unchanged canonical-like detached HEAD peel.
 $legacy=Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText
 $kept=[Collections.Generic.List[string]]::new();$removed=0
 foreach($line in ($legacy-split[char]10)){
  $discard=$false;foreach($key in @('GIT_DIR','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY','GIT_INDEX_FILE','GIT_GRAFT_FILE','GIT_SHALLOW_FILE')){if($line.TrimStart().StartsWith('$environment['''+$key+''']=',[StringComparison]::Ordinal)){$discard=$true;$removed++}}
  if(-not$discard){$kept.Add($line)}
 }
 if($removed-ne6){throw ('CANONICAL_METADATA_ENVIRONMENT_PROJECTION_'+$removed)};$legacy=[string]::Join([string][char]10,$kept.ToArray())
 . ([scriptblock]::Create($legacy));$compiler=${quoted(String.raw`C:\Program Files\Git\cmd\git.exe`)};$sdkBin=${quoted(String.raw`C:\Windows\System32`)};$output=${quoted(f.directory)}
 $arguments=@('--no-replace-objects','-c','core.fsmonitor=false','-c','core.hooksPath=NUL','-C',${quoted(validRepo)},'rev-parse','--verify','HEAD^{commit}');$head=Invoke-OwnerCompilerInJobV1
 if($head.ExitCode-ne0-or$head.StandardOutput.Trim()-cne${quoted(c.head)}-or$head.StandardError.Length-ne0){throw 'CANONICAL_HEAD_PEEL_UNPROVEN'}
 Assert-BuildDescendantsExited;Assert-SourceFixtureStageStateV1 $ownerState
 'CLOSED_METADATA_CONTEXT_PASS;localDecoyOnly=true;canonicalLikeHeadPeel=true;namespaceQualification=CONTROLLED_UNQUALIFIED_FIXTURE'
}finally{Close-SourceFixtureStageStateV1 $inputState;Close-SourceFixtureStageStateV1 $ownerState;Close-SourceFixtureStageStateV1 $decoyState;if($null-ne$script:SFCStageGitImageV1){$script:SFCStageGitImageV1.Dispose()}}`);
  assert.match(output,/CLOSED_METADATA_CONTEXT_PASS/);
 }finally{f.dispose();}
});
test('closed transport snapshot excludes source alternate routes and real Git consumes only captured pack data',win,()=>{
 const f=fixture(),c=capsule(),p=pack(c.objects);try{
  const sourceObjects=join(f.directory,'source-objects');mkdirSync(join(sourceObjects,'pack'),{recursive:true});mkdirSync(join(sourceObjects,'info'));
  writeFileSync(join(sourceObjects,'pack',p.name+'.pack'),p.data);writeFileSync(join(sourceObjects,'pack',p.name+'.idx'),p.index);
  writeFileSync(join(sourceObjects,'info','alternates'),String.raw`\\unopened.invalid\must-not-be-read\objects`);
  writeFileSync(join(sourceObjects,'pack','multi-pack-index'),'untrusted excluded DATA');
  const destination=join(f.directory,'private');mkdirSync(destination);
  const reader=join(destination,'reader.git');
  const output=ps(`$sid=& $script:SFCStagePolicyV1 {SFPy-Sid}
$input=New-SourceFixtureStageStateV1 ${quoted(sourceObjects)} $sid 'TRANSPORT'
$destination=New-SourceFixtureStageStateV1 ${quoted(destination)} $sid 'TRANSPORT'
try{
 Initialize-SourceFixtureStageGitMetadataV1 $destination ${quoted(reader)} ${quoted(c.head)} 'READER'
 $captured=Copy-SourceFixtureStageGitTransportV1 $input $destination ${quoted(sourceObjects)} ${quoted(join(reader,'objects'))}
 if($captured.Files-ne2-or$captured.PackPairs-ne1-or$captured.RuntimeQualificationGranted-ne$false){throw 'TRANSPORT_INVENTORY'}
 foreach($name in @('alternates','http-alternates')){if([IO.File]::ReadAllBytes([IO.Path]::Combine(${quoted(join(reader,'objects'))},'info',$name)).Length-ne0){throw 'ALTERNATE_COPIED'}}
 foreach($name in @('alternates','http-alternates')){
  $denied=$false;try{[IO.File]::WriteAllText([IO.Path]::Combine(${quoted(join(reader,'objects'))},'info',$name),'unadmitted-data')}catch{$denied=$true}
  if(-not$denied){throw 'PRIVATE_ALTERNATE_MUTATION_ADMITTED'}
 }
 $script:SFCStageControlV1=${quoted(destination)};$script:SFCStageReaderGitV1=${quoted(reader)};$script:SFCStageGitObjectsV1=${quoted(join(reader,'objects'))};$script:SFCStageIndexV1=${quoted(join(destination,'index.output'))};$script:SFCStageHeadV1=${quoted(c.head)}
 $script:SFCStageNamespaceStateV1=$destination
 $extra=[IO.Path]::Combine(${quoted(join(reader,'objects','pack'))},'unadmitted.tmp');[IO.File]::WriteAllText($extra,'data')
 try{Assert-SourceFixtureStageNamespaceV1 $destination ${quoted(reader)};throw 'EXTRA_NAMESPACE_ADMITTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_NAMESPACE_EXTRA_UNPROVEN'){throw}}finally{[IO.File]::Delete($extra)}
 $script:SFCStageGitImageV1=& $script:SFCStagePolicyV1 {Read-SovereignSourceFixtureStageGitImageV1}
 . ([scriptblock]::Create((Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText)))
 $script:OwnerObserverCompilerCustodyUnresolvedV1=$false
 $commit=Invoke-SourceFixtureStageOwnedV1 'GIT_COMMIT';$listing=Invoke-SourceFixtureStageOwnedV1 'GIT_LISTING'
 if([Convert]::ToBase64String([Text.UTF8Encoding]::new($false,$true).GetBytes($commit))-cne${quoted(c.commit.toString('base64'))}){throw 'COMMIT_BYTES'}
 if([Convert]::ToBase64String([Text.UTF8Encoding]::new($false,$true).GetBytes($listing))-cne${quoted(c.listing.toString('base64'))}){throw 'LISTING_BYTES'}
 Assert-BuildDescendantsExited;Assert-SourceFixtureStageStateV1 $input;Assert-SourceFixtureStageStateV1 $destination
 'PRIVATE_PACK_GIT_PASS;namespaceQualification=CONTROLLED_UNQUALIFIED_DATA_FIXTURE;ownedQueriesTerminal=true'
}finally{Close-SourceFixtureStageStateV1 $input;Close-SourceFixtureStageStateV1 $destination;if($null-ne$script:SFCStageGitImageV1){$script:SFCStageGitImageV1.Dispose()}}`);
  assert.match(output,/PRIVATE_PACK_GIT_PASS/);
 }finally{f.dispose();}
});
test('real capsule driver validates fixed staged bytes and rejects a changed member with owned terminal proof',win,()=>{
 const f=fixture(),c=capsule();try{
  const repository=join(f.directory,'repository');mkdirSync(repository);writeFileSync(join(repository,'source.txt'),c.bytes);
  const wrong=join(f.directory,'changed');mkdirSync(wrong);writeFileSync(join(wrong,'source.txt'),'changed bytes');
  const modulePath=join(f.directory,'capsule.mjs');writeFileSync(modulePath,readFileSync(join(root,'scripts/sovereign-source-fixture-current-git-capsule-v1.mjs')));
  const input=join(f.directory,'input.json');writeFileSync(input,JSON.stringify({expectedHead:c.head,commitBase64:c.commit.toString('base64'),lsTreeBase64:c.listing.toString('base64')}));
  const result=join(f.directory,'result.json');
  const output=ps(`$sid=& $script:SFCStagePolicyV1 {SFPy-Sid}
$data=New-SourceFixtureStageStateV1 ${quoted(f.directory)} $sid 'TRANSPORT'
$script:SFCStageNodeImageV1=& $script:SFCStagePolicyV1 {Read-SovereignSourceFixtureStageNodeImageV1}
try{
 $null=Add-SourceFixtureStageFilePinV1 $data ${quoted(modulePath)} 2097152 'f052a76fd7f6f820c0916a4be8cca51b8ec52416ff5968f2c6c953a7463ecf1e'
 $script:SFCStageControlV1=${quoted(f.directory)};$script:SFCStageReaderGitV1=${quoted(f.directory)};$script:SFCStageGitObjectsV1=${quoted(f.directory)};$script:SFCStageIndexV1=${quoted(join(f.directory,'unused.index'))}
 if($script:SFCStageNodeImageV1.Path-ine${quoted(process.execPath)}){throw 'CAPTURED_NODE_NOT_ACTUAL_FIXTURE_INPUT'}
 $script:SFCStageCapsuleModuleV1=${quoted(modulePath)};$script:SFCStageInputV1=${quoted(input)};$script:SFCStageResultV1=${quoted(result)};$script:SFCStageRepositoryV1=${quoted(repository)}
 . ([scriptblock]::Create((Get-SourceFixtureStageJobScriptV1 $policies.PrimitiveText)))
 $script:OwnerObserverCompilerCustodyUnresolvedV1=$false
 $proof=Invoke-SourceFixtureStageOwnedV1 'CAPSULE' 'verify'|ConvertFrom-Json
 if($proof.head-cne${quoted(c.head)}-or$proof.tree-cne${quoted(c.tree)}-or$proof.files-ne1){throw 'DRIVER_RESULT'}
 $script:SFCStageRepositoryV1=${quoted(wrong)};$script:SFCStageResultV1=${quoted(join(f.directory,'wrong.json'))}
 try{Invoke-SourceFixtureStageOwnedV1 'CAPSULE' 'verify';throw 'CHANGED_SOURCE_ACCEPTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_QUERY_RESULT_UNPROVEN'){throw}}
 if($script:OwnerObserverCompilerCustodyUnresolvedV1){throw 'DRIVER_CUSTODY_UNKNOWN'}
 Assert-BuildDescendantsExited;Assert-SourceFixtureStageStateV1 $data;$null=$script:SFCStageNodeImageV1.AssertStable()
 'REAL_CAPSULE_DRIVER_PASS;namespaceQualification=CONTROLLED_UNQUALIFIED_DATA_FIXTURE;ownedQueriesTerminal=true'
}finally{Close-SourceFixtureStageStateV1 $data;if($null-ne$script:SFCStageNodeImageV1){$script:SFCStageNodeImageV1.Dispose()}}`);
  assert.match(output,/REAL_CAPSULE_DRIVER_PASS/);
  const packet=JSON.parse(readFileSync(result));assert.equal(packet.head,c.head);assert.equal(packet.tree,c.tree);
  for(const object of packet.objects){const raw=inflateSync(Buffer.from(object.compressedBase64,'base64'));assert.equal(hash(raw,'sha1'),object.sha);assert.equal(raw.length,object.rawBytes);}
 }finally{f.dispose();}
});
test('actual finalizer retains private data and image references on UNKNOWN and releases only its controlled complete branch',win,()=>{
 const f=fixture();try{
  const file=join(f.directory,'held.txt');writeFileSync(file,'held');
  writeFileSync(join(f.directory,'destination.txt'),'held fixture data');
  const output=ps(`$sid=& $script:SFCStagePolicyV1 {SFPy-Sid}
$transport=New-SourceFixtureStageStateV1 ${quoted(f.directory)} $sid 'TRANSPORT'
$stage=New-SourceFixtureStageStateV1 ${quoted(f.directory)} $sid 'TRANSPORT'
# These are explicit MODEL_ONLY disposal sentinels, not admitted image captures.
$script:SFCStageGitImageV1=[pscustomobject]@{Disposed=$false};$script:SFCStageNodeImageV1=[pscustomobject]@{Disposed=$false}
foreach($image in @($script:SFCStageGitImageV1,$script:SFCStageNodeImageV1)){$image|Add-Member -MemberType ScriptMethod -Name Dispose -Value {$this.Disposed=$true}}
$null=Add-SourceFixtureStageFilePinV1 $transport ${quoted(file)} 2097152
$null=Add-SourceFixtureStageFilePinV1 $stage ${quoted(join(f.directory,'destination.txt'))} 2097152
$ast=(Get-Command Invoke-SourceFixtureStageV1).ScriptBlock.Ast
$handlers=@($ast.FindAll({param($n) $n-is[System.Management.Automation.Language.TryStatementAst]-and$null-ne$n.Finally-and$n.Finally.Extent.Text.Contains('$script:SFCStageRetainedV1.Add($state)')},$true))
if($handlers.Count-ne1){throw 'FINALIZER_BINDING'}
$text=$handlers[0].Finally.Extent.Text;$body=[scriptblock]::Create($text.Substring(1,$text.Length-2))
$complete=$false;. $body
if($transport.Closed-or$stage.Closed-or$script:SFCStageGitImageV1.Disposed-or$script:SFCStageNodeImageV1.Disposed-or$script:SFCStageRetainedV1.Count-ne4){throw 'UNKNOWN_PINS_RELEASED'}
$denied=$false;try{[IO.File]::WriteAllText(${quoted(file)},'bad')}catch{$denied=$true};if(-not$denied){throw 'UNKNOWN_SOURCE_WRITABLE'}
$complete=$true;. $body
if(-not$transport.Closed-or-not$stage.Closed-or-not$script:SFCStageGitImageV1.Disposed-or-not$script:SFCStageNodeImageV1.Disposed){throw 'CONTROLLED_COMPLETE_NOT_CLOSED'}
[IO.File]::WriteAllText(${quoted(file)},'fixture-complete')
'ACTUAL_FINALIZER_PASS;terminalBranch=CONTROLLED_FIXTURE;imageSentinels=MODEL_ONLY;runtimeQualificationGranted=false'`);
  assert.match(output,/ACTUAL_FINALIZER_PASS/);assert.equal(readFileSync(file,'utf8'),'fixture-complete');
 }finally{f.dispose();}
});
test('literal entry captures its closed five-file dependency graph before any source evaluation',()=>{
 const script=renderSourceFixtureStageEntryV1();
 assert.equal(SOURCE_FIXTURE_STAGE_ENTRY_PATHS_V1.length,5);
 for(const path of SOURCE_FIXTURE_STAGE_ENTRY_PATHS_V1){assert.ok(script.includes(path));assert.ok(script.includes(hash(readFileSync(join(root,path)))));}
 assert.ok(script.indexOf("throw 'SOURCE_STAGE_ENTRY_LITERAL_HASH'")<script.indexOf('[scriptblock]::Create($body)'));
 assert.match(script,/SourceStageEntryRetainedPinsV1=\$pins/);
 assert.doesNotMatch(script,/-File |Add-Type|Start-Process|Process\]::Start|SetAccessControl|runas/i);
});
test('actual first entry refuses substituted source before evaluation and authentic bytes reach only the existing context gate',win,()=>{
 const f=fixture();try{
  for(const path of SOURCE_FIXTURE_STAGE_ENTRY_PATHS_V1){mkdirSync(dirname(join(f.directory,path)),{recursive:true});writeFileSync(join(f.directory,path),readFileSync(join(root,path)));}
  const stagePath=join(f.directory,SOURCE_FIXTURE_STAGE_ENTRY_PATHS_V1[0]);writeFileSync(stagePath,"[IO.File]::WriteAllText('UNTRUSTED_BODY','bad')\n");
  const entry=renderSourceFixtureStageEntryV1();
  function run(){
   const env={SystemRoot:String.raw`C:\Windows`,WINDIR:String.raw`C:\Windows`,PATH:String.raw`C:\Windows\System32`,PSModulePath:psModules,GITHUB_WORKSPACE:f.directory,STEPHANOS_SOURCE_FIXTURE_EXPECTED_HEAD:'a'.repeat(40)};
   for(const name of ['USERPROFILE','USERNAME','USERDOMAIN','LOCALAPPDATA','APPDATA','TEMP','TMP'])if(process.env[name])env[name]=process.env[name];
   try{execFileSync(psImage,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(entry,'utf16le').toString('base64')],{cwd:f.directory,env,stdio:['ignore','pipe','pipe'],timeout:30000,encoding:'utf8',maxBuffer:1024*1024});assert.fail('entry unexpectedly admitted');}catch(error){return String(error.stderr??error.message);}
  }
  assert.match(run(),/SOURCE_STAGE_ENTRY_LITERAL_HASH/);
  writeFileSync(stagePath,readFileSync(helper));
  assert.match(run(),/SOURCE_FIXTURE_STAGE_EXACT_GHA_SOURCE_CONTEXT_REQUIRED/);
  assert.equal(readdirSync(f.directory).includes('UNTRUSTED_BODY'),false);
 }finally{f.dispose();}
});
test('transport refuses missing pack pairs and promisor metadata without borrowing another object store',win,()=>{
 const f=fixture();try{
  const objects=join(f.directory,'objects');mkdirSync(join(objects,'pack'),{recursive:true});writeFileSync(join(objects,'pack','pack-'+'a'.repeat(40)+'.pack'),'not admitted');
  const destination=join(f.directory,'private');mkdirSync(destination);
  const output=ps(`$sid=& $script:SFCStagePolicyV1 {SFPy-Sid}
$input=New-SourceFixtureStageStateV1 ${quoted(objects)} $sid 'TRANSPORT';$destination=New-SourceFixtureStageStateV1 ${quoted(destination)} $sid 'TRANSPORT'
try{try{Copy-SourceFixtureStageGitTransportV1 $input $destination ${quoted(objects)} ${quoted(destination)};throw 'UNPAIRED_ACCEPTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_HOST_SOURCE_TRANSPORT_UNQUALIFIED'){throw}};'UNPAIRED_PACK_REFUSED'}finally{Close-SourceFixtureStageStateV1 $input;Close-SourceFixtureStageStateV1 $destination}`);
  assert.match(output,/UNPAIRED_PACK_REFUSED/);
  writeFileSync(join(objects,'pack','pack-'+'a'.repeat(40)+'.idx'),'paired data');writeFileSync(join(objects,'pack','pack-'+'a'.repeat(40)+'.promisor'),'excluded data');
  const promisor=ps(`$sid=& $script:SFCStagePolicyV1 {SFPy-Sid}
$inputState=New-SourceFixtureStageStateV1 ${quoted(objects)} $sid 'TRANSPORT';$destinationState=New-SourceFixtureStageStateV1 ${quoted(destination)} $sid 'TRANSPORT'
try{try{Copy-SourceFixtureStageGitTransportV1 $inputState $destinationState ${quoted(objects)} ${quoted(destination)};throw 'PROMISOR_ACCEPTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_HOST_SOURCE_TRANSPORT_UNQUALIFIED'){throw}};'PROMISOR_REFUSED'}finally{Close-SourceFixtureStageStateV1 $inputState;Close-SourceFixtureStageStateV1 $destinationState}`);
  assert.match(promisor,/PROMISOR_REFUSED/);assert.equal(readdirSync(destination).length,0);
 }finally{f.dispose();}
});
test('oversized transport is refused by the actual held-file primitive before copying or Git execution',win,()=>{
 const f=fixture();try{
  const objects=join(f.directory,'objects');mkdirSync(join(objects,'aa'),{recursive:true});const leaf=join(objects,'aa','b'.repeat(38));writeFileSync(leaf,'');
  const destination=join(f.directory,'private');mkdirSync(destination);
  const output=ps(`$file=[IO.FileStream]::new(${quoted(leaf)},[IO.FileMode]::Open,[IO.FileAccess]::Write);try{$file.SetLength(2097153)}finally{$file.Dispose()}
$sid=& $script:SFCStagePolicyV1 {SFPy-Sid};$inputState=New-SourceFixtureStageStateV1 ${quoted(objects)} $sid 'TRANSPORT';$destinationState=New-SourceFixtureStageStateV1 ${quoted(destination)} $sid 'TRANSPORT'
try{try{Copy-SourceFixtureStageGitTransportV1 $inputState $destinationState ${quoted(objects)} ${quoted(destination)};throw 'LOOSE_OVERBOUND_ACCEPTED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_STAGE_FILE_BOUND'){throw}};'TRANSPORT_OVERBOUND_REFUSED;gitInvoked=false'}finally{Close-SourceFixtureStageStateV1 $inputState;Close-SourceFixtureStageStateV1 $destinationState}`);
  assert.match(output,/TRANSPORT_OVERBOUND_REFUSED/);assert.equal(readdirSync(destination).length,0);
 }finally{f.dispose();}
});
