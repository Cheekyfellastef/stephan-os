import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {win32} from 'node:path';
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
