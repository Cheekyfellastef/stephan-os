import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {posix} from 'node:path';
import {CORE_RETIREMENT_SOURCE_PATHS_V1,prepareSovereignCoreRetirementArtifactV1,buildCoreRetirementSourceManifestV1,buildCoreRetirementPackageV1,buildCoreRetirementArtifactV1} from './sovereign-core-retirement-artifact-v1.mjs';
import {fixtureGitObject,fixtureSha256,makeFixedRuntimeSourceProofFixtureV1} from './fixtures/sovereign-fixed-runtime-source-proof-fixture-v1.mjs';
const sourceFiles=CORE_RETIREMENT_SOURCE_PATHS_V1.map(path=>({path,content:'// synthetic Core artifact source '+path+'\n'})),sourceFixture=makeFixedRuntimeSourceProofFixtureV1({files:sourceFiles});
function input(){const head=sourceFixture.head,nonce='c'.repeat(32);return{expectedMain:head,sourceTree:sourceFixture.tree,operatorSid:'S-1-5-21-1-2-3-1000',packageNonce:nonce,preparedAtUtc:'2026-12-13T10:00:00.000Z',bootstrapPath:String.raw`C:\Users\Stephan Callear\AppData\Local\Temp\CoreRetirementPrepared-${head}-${nonce}\core-retirement-bootstrap.exe`,sourceProof:sourceFixture.raw,
 records:sourceFiles.map(row=>({path:row.path,contentBase64:Buffer.from(row.content).toString('base64'),blobSha:fixtureGitObject('blob',row.content).sha,materializedSha256:fixtureSha256(row.content)}))};}
function image(managed){const bytes=Buffer.alloc(2048);bytes.writeUInt16LE(0x5a4d);bytes.writeUInt32LE(128,60);bytes.writeUInt32LE(0x4550,128);bytes.writeUInt16LE(0x8664,132);bytes.writeUInt16LE(0x20b,152);bytes.writeUInt16LE(2,220);bytes.writeUInt32LE(managed?1:0,376);return bytes;}
test('missing source/build evidence holds and caller incident JSON grants nothing',()=>{
 const result=prepareSovereignCoreRetirementArtifactV1();assert.equal(result.ok,false);assert.equal(result.blocker,'CORE_RETIREMENT_CAPTURED_SOURCE_AND_BUILD_REQUIRED');
 for(const field of ['artifactBuilt','lockAccessed','lockRetired','coreStartRequested','operatorApprovalCreated','specialistQualified','installed','runtimeQualificationGranted'])assert.equal(result[field],false);
 for(const value of [{},{approved:true},{sourceHead:'a'.repeat(40),bootGuid:'b'.repeat(32),lockDigest:'c'.repeat(64)}])assert.throws(()=>prepareSovereignCoreRetirementArtifactV1(value),/CORE_ARTIFACT_/);
 assert.equal(new Set(CORE_RETIREMENT_SOURCE_PATHS_V1).size,CORE_RETIREMENT_SOURCE_PATHS_V1.length);
});
test('separate guard consumes in-process census and has no mutable or caller-selected production entry',()=>{
 const code=readFileSync(new URL('./windows/SovereignCoreLockRetirementGuardV1.cs',import.meta.url),'utf8');
 assert.match(code,/NativeOwnerObservationV1\.Capture\(sid\)/);assert.match(code,/NativeOwnerObservationV1\.RevalidateOwner/);assert.match(code,/NtQuerySystemInformation\(3,buffer,48/);
 assert.doesNotMatch(code,/DeserializeObject|ConvertFrom-Json|Process\.Start|File\.Delete|NamedPipeClientStream/);
 assert.match(code,/handle\.Commit\(incident\.Digest\);\s*handle\.Dispose\(\)/);
 assert.match(code,/archive\.Revalidate\(bytes\);evidence\.AssertSource\(incident\);before\.Revalidate\(\);after\.Revalidate\(\);/);
 const bootstrap=readFileSync(new URL('./windows/SovereignCoreLockRetirementBootstrapV1.cpp',import.meta.url),'utf8');assert.doesNotMatch(bootstrap,/ShellExecute\w*\s*\(|powershell\.exe|RegisterTaskDefinition/i);assert.match(bootstrap,/RunObserverInJob\(root/);
 assert.doesNotMatch(code,/INGRESS_UNIMPLEMENTED/);assert.match(code,/CaptureCurrent\(handle,context\)/);assert.match(code,/VerifyCommitBoundary\(\)/);
 const proof=readFileSync(new URL('./windows/test-sovereign-core-retirement-guard-v1.ps1',import.meta.url),'utf8');
 assert.match(proof,/Invoke-OwnerCompilerInJobV1/);assert.match(proof,/Assert-BuildDescendantsExited/);assert.doesNotMatch(proof,/ProcessStartInfo|Process\]::Start|\.Kill\(/);
});
test('complete13 source commitment and valid artifact bytes grant no review or execution',()=>{
 const request=input(),manifest=buildCoreRetirementSourceManifestV1(request),parsed=JSON.parse(manifest.manifestBytes);assert.equal(parsed.Files.length,13);assert.equal(parsed.SelectorPolicy,'CURRENT_FIXED_PREBOOT_LOCK_WITH_EXPECTED_BYTES');assert.equal(parsed.OriginalSourceFence,null);
 const pkg=buildCoreRetirementPackageV1({...request,guardBytes:image(true)});assert.match(pkg.packageHeader,/GuardImage/);assert.match(pkg.configHeader,/OwnerDirectory\[\]=L""/);
 const result=buildCoreRetirementArtifactV1({...request,guardBytes:image(true),bootstrapBytes:image(false)});assert.equal(result.artifactBuilt,true);
 for(const field of ['operatorApprovalCreated','originalOwnerFenceProven','specialistQualified','installed','runtimeQualificationGranted','lockAccessed','lockRetired','coreStartRequested'])assert.equal(result[field],false);
});
for(const kind of ['missing','duplicate','substituted','badblob','badbase64','wrongrole'])test('Core artifact rejects '+kind+' evidence',()=>{
 const request=input();if(kind==='missing')request.records.pop();if(kind==='duplicate')request.records[0]={...request.records[1]};if(kind==='substituted')request.records[0].path='scripts/unqualified.mjs';if(kind==='badblob')request.records[0].blobSha='0'.repeat(40);if(kind==='badbase64')request.records[0].contentBase64+='=';
 assert.throws(()=>kind==='wrongrole'?buildCoreRetirementPackageV1({...request,guardBytes:image(false)}):buildCoreRetirementSourceManifestV1(request),/CORE_ARTIFACT_/);
});
test('Core source inputs refuse accessors, symbols and coercion without invoking them',()=>{
 let invoked=false;const getter=input();Object.defineProperty(getter,'sourceProof',{enumerable:true,get(){invoked=true;return sourceFixture.raw;}});assert.throws(()=>buildCoreRetirementSourceManifestV1(getter),/CORE_ARTIFACT_/);assert.equal(invoked,false);
 const array=input();Object.defineProperty(array.records,'0',{get(){invoked=true;return{};}});assert.throws(()=>buildCoreRetirementSourceManifestV1(array),/CORE_ARTIFACT_/);assert.equal(invoked,false);
 const symbolic=input();symbolic[Symbol('grant')]=true;assert.throws(()=>buildCoreRetirementSourceManifestV1(symbolic),/CORE_ARTIFACT_/);
});
test('artifact images and returned buffers are captured copies',()=>{
 const guard=image(true),bootstrap=image(false),result=buildCoreRetirementArtifactV1({...input(),guardBytes:guard,bootstrapBytes:bootstrap}),before=result.guardSha256;guard.fill(0);bootstrap.fill(0);assert.equal(fixtureSha256(result.guardBytes),before);assert.notEqual(result.bootstrapBytes.readUInt16LE(0),0);
});
function selector(){const token='53-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';return{ownership:{directoryPath:String.raw`C:\Users\Stephan Callear\Documents\Stephanos-openclaw-workspace\status\source-mutation-lease-operation.lock`,ownerFileName:'owner-'+token+'.json',directoryIdentity:{dev:'123',ino:'456'},record:{schemaVersion:'stephanos.execution-receipt-lock.v1',token,pid:53,hostname:'fixture-host',acquiredAtUtc:'2026-12-13T09:59:59.000Z',processStartedAtUtc:'2026-12-13T09:00:00.000Z'}},sourceLeaseSha256:'ABSENT'};}
test('original-source selector is constrained data and cannot manufacture owner authority',()=>{
 const request={...input(),originalSourceFence:selector()},result=buildCoreRetirementArtifactV1({...request,guardBytes:image(true),bootstrapBytes:image(false)});
 assert.equal(result.originalOwnerFenceProven,false);assert.equal(JSON.parse(result.manifestBytes).OriginalSourceFence.ownership.record.pid,53);
 for(const change of [value=>value.held=true,value=>value.ownership.directoryPath='C:\\other',value=>value.ownership.record.pid=54,value=>value.sourceLeaseSha256='true',value=>value.ownership.directoryIdentity.ino='0001']){const value=selector();change(value);assert.throws(()=>buildCoreRetirementSourceManifestV1({...input(),originalSourceFence:value}),/CORE_ARTIFACT_/);}
 let evaluated=false;const value=selector();Object.defineProperty(value.ownership.record,'token',{get(){evaluated=true;return'fake';}});assert.throws(()=>buildCoreRetirementSourceManifestV1({...input(),originalSourceFence:value}),/CORE_ARTIFACT_/);assert.equal(evaluated,false);
});
test('Core commitment closes actual local producer imports and compiled context member set',()=>{
 for(const path of CORE_RETIREMENT_SOURCE_PATHS_V1.filter(path=>path.endsWith('.mjs'))){const source=readFileSync(new URL('../'+path,import.meta.url),'utf8');for(const match of source.matchAll(/(?:from\s*|import\s*\()\s*['"]([^'"]+)['"]/g)){
  const dependency=match[1];if(dependency.startsWith('.'))assert.ok(CORE_RETIREMENT_SOURCE_PATHS_V1.includes(posix.normalize(posix.join(posix.dirname(path),dependency))),path+' missing '+dependency);else assert.ok(dependency.startsWith('node:'),path+' unexpected bare import');
 }}
 const context=readFileSync(new URL('./windows/SovereignCoreRetirementProtectedContextV1.cs',import.meta.url),'utf8'),block=context.match(/RequiredSourcePaths=\{([\s\S]*?)\};/)[1];const paths=[...block.matchAll(/"([^"\r\n]+)"/g)].map(match=>match[1]);assert.deepEqual(paths.sort(),[...CORE_RETIREMENT_SOURCE_PATHS_V1].sort());
 assert.match(context,/isDirectory\?3u:5u/);assert.match(context,/CORE_ORIGINAL_SOURCE_OWNER_FILE_RELEASED_OR_CHANGED/);
});
test('actual normal native guard source/fixture proof',{skip:process.platform!=='win32',timeout:120000},()=>{
 const script=fileURLToPath(new URL('./windows/test-sovereign-core-retirement-guard-v1.ps1',import.meta.url));
 const output=execFileSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-FixtureNodePath',process.execPath],{encoding:'utf8',timeout:120000,maxBuffer:1048576,
  env:{SystemRoot:'C:\\Windows',WINDIR:'C:\\Windows',PATH:'C:\\Windows\\System32',PSModulePath:'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules',TEMP:process.env.TEMP,TMP:process.env.TMP}});
 assert.match(output,/CORE_RETIREMENT_GUARD_FIXTURES_PASS;assertions=[1-9][0-9]+/);assert.match(output,/CORE_RETIREMENT_SOURCE_PROOF_PASS;productionCompile=true;nativeBootstrapCompile=true;productionImagesExecuted=false/);
});
