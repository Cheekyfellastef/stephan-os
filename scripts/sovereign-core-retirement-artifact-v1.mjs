// Pure source/artifact commitment, never an execution/owner/review grant.
import {createHash} from 'node:crypto';
export const CORE_RETIREMENT_SOURCE_PATHS_V1=Object.freeze([
 'scripts/windows/SovereignOwnerObservationNativeV1.cs',
 'scripts/windows/SovereignOwnerObservationIdentityV1.cs',
 'scripts/windows/SovereignOwnerObservationPipeV1.cs',
 'scripts/windows/SovereignOwnerObservationNativeSupportV1.h',
 'scripts/windows/StephanosCoreLockRecoveryV1.cs',
 'scripts/windows/SovereignCoreLockRetirementGuardV1.cs',
 'scripts/windows/SovereignCoreRetirementProtectedContextV1.cs',
 'scripts/windows/SovereignCoreLockRetirementBootstrapV1.cpp',
 'scripts/sovereign-core-retirement-artifact-v1.mjs',
 'scripts/build-sovereign-core-retirement-artifacts-v1.mjs',
 'scripts/windows/build-sovereign-core-retirement-native-v1.ps1',
 'scripts/windows/build-sovereign-owner-observer-native-v1.ps1',
 'shared/agents/sovereignOwnerObservationClientBootstrapV1.mjs',
]);
export const CORE_RETIREMENT_SOURCE_ROOT_V1=String.raw`C:\Users\Stephan Callear\Documents\GitHub\stephan-os`;
export const CORE_RETIREMENT_SELECTOR_V1='CURRENT_FIXED_PREBOOT_LOCK_WITH_EXPECTED_BYTES';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=code=>{throw new Error(code);};
function fields(value,allowed,required=allowed){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Object.getOwnPropertySymbols(value).length)fail('CORE_ARTIFACT_PLAIN_INPUT_REQUIRED');
 const descriptors=Object.getOwnPropertyDescriptors(value),keys=Object.keys(descriptors);
 if(keys.some(key=>!allowed.includes(key)||!Object.hasOwn(descriptors[key],'value'))||required.some(key=>!Object.hasOwn(descriptors,key)))fail('CORE_ARTIFACT_CLOSED_INPUT_REQUIRED');
 return Object.fromEntries(keys.map(key=>[key,descriptors[key].value]));
}
function capture(input){
 const value=fields(input,['expectedMain','sourceTree','operatorSid','records','sourceProof','packageNonce','preparedAtUtc','bootstrapPath','originalSourceFence','guardBytes','bootstrapBytes'],['expectedMain','sourceTree','operatorSid','records','sourceProof','packageNonce','preparedAtUtc','bootstrapPath']);
 const {expectedMain,sourceTree,operatorSid,packageNonce,preparedAtUtc,bootstrapPath,sourceProof}=value;
 if(typeof expectedMain!=='string'||!/^[a-f0-9]{40}$/.test(expectedMain)||typeof sourceTree!=='string'||!/^[a-f0-9]{40}$/.test(sourceTree)||
  typeof operatorSid!=='string'||operatorSid.length>184||!/^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$/.test(operatorSid)||typeof packageNonce!=='string'||!/^[a-f0-9]{32}$/.test(packageNonce)||
  typeof preparedAtUtc!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/.test(preparedAtUtc)||!Number.isFinite(Date.parse(preparedAtUtc))||new Date(preparedAtUtc).toISOString()!==preparedAtUtc)fail('CORE_ARTIFACT_IDENTITY_REQUIRED');
 const expectedBootstrap=String.raw`C:\Users\Stephan Callear\AppData\Local\Temp\CoreRetirementPrepared-${expectedMain}-${packageNonce}\core-retirement-bootstrap.exe`;
 if(typeof bootstrapPath!=='string'||bootstrapPath!==expectedBootstrap)fail('CORE_ARTIFACT_FIXED_BOOTSTRAP_PATH_REQUIRED');
 if(typeof sourceProof!=='string'||Buffer.byteLength(sourceProof)>3145728||!sourceProof.startsWith('STEPHANOS_FIXED_RUNTIME_SOURCE_V1 '+expectedMain+' ')||!/^[\x20-\x7e]+$/.test(sourceProof))fail('CORE_ARTIFACT_RAW_SOURCE_PROOF_REQUIRED');
 if(!Array.isArray(value.records)||Object.getPrototypeOf(value.records)!==Array.prototype||value.records.length!==CORE_RETIREMENT_SOURCE_PATHS_V1.length||Object.getOwnPropertySymbols(value.records).length||Object.keys(Object.getOwnPropertyDescriptors(value.records)).some(key=>key!=='length'&&(!/^(?:0|[1-9][0-9]*)$/.test(key)||!Object.hasOwn(Object.getOwnPropertyDescriptor(value.records,key),'value'))))fail('CORE_ARTIFACT_COMPLETE_SOURCE_REQUIRED');
 const seen=new Set(),records=[];let total=0;
 for(const row of value.records){
  const record=fields(row,['path','blobSha','contentBase64','materializedSha256']);
  if(typeof record.path!=='string'||!CORE_RETIREMENT_SOURCE_PATHS_V1.includes(record.path)||seen.has(record.path)||typeof record.blobSha!=='string'||!/^[a-f0-9]{40}$/.test(record.blobSha)||
   typeof record.materializedSha256!=='string'||!/^[a-f0-9]{64}$/.test(record.materializedSha256)||typeof record.contentBase64!=='string'||record.contentBase64.length>2796208||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(record.contentBase64))fail('CORE_ARTIFACT_SOURCE_RECORD_REQUIRED');
  const bytes=Buffer.from(record.contentBase64,'base64');total+=bytes.length;
  if(bytes.length<1||bytes.length>2097152||total>8388608||bytes.toString('base64')!==record.contentBase64||createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==record.blobSha)fail('CORE_ARTIFACT_SOURCE_BYTES_MISMATCH');
  new TextDecoder('utf-8',{fatal:true}).decode(bytes);seen.add(record.path);records.push({...record});
 }
 let originalSourceFence=null;
 if(value.originalSourceFence!==undefined&&value.originalSourceFence!==null){
  const fence=fields(value.originalSourceFence,['ownership','sourceLeaseSha256']),ownership=fields(fence.ownership,['directoryPath','ownerFileName','directoryIdentity','record']),identity=fields(ownership.directoryIdentity,['dev','ino']),record=fields(ownership.record,['schemaVersion','token','pid','hostname','acquiredAtUtc','processStartedAtUtc']);
  if(!Number.isSafeInteger(record.pid)||record.pid<1||record.pid>2147483647)fail('CORE_ARTIFACT_ACTUAL_SOURCE_FENCE_SELECTOR_REQUIRED');
  const directory=String.raw`C:\Users\Stephan Callear\Documents\Stephanos-openclaw-workspace\status\source-mutation-lease-operation.lock`;
  if(ownership.directoryPath!==directory||typeof record.token!=='string'||!new RegExp('^'+record.pid+'-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$').test(record.token)||ownership.ownerFileName!=='owner-'+record.token+'.json'||record.schemaVersion!=='stephanos.execution-receipt-lock.v1'||!Number.isSafeInteger(record.pid)||record.pid<1||record.pid>2147483647||
   typeof record.hostname!=='string'||!/^[a-z0-9._-]{1,255}$/.test(record.hostname)||typeof identity.dev!=='string'||!/^(?:0|[1-9][0-9]{0,19})$/.test(identity.dev)||typeof identity.ino!=='string'||!/^[1-9][0-9]{0,19}$/.test(identity.ino)||
   ![record.acquiredAtUtc,record.processStartedAtUtc].every(time=>typeof time==='string'&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/.test(time)&&Number.isFinite(Date.parse(time))&&new Date(time).toISOString()===time)||
   (fence.sourceLeaseSha256!=='ABSENT'&&(typeof fence.sourceLeaseSha256!=='string'||!/^[a-f0-9]{64}$/.test(fence.sourceLeaseSha256))))fail('CORE_ARTIFACT_ACTUAL_SOURCE_FENCE_SELECTOR_REQUIRED');
  originalSourceFence={ownership:{directoryPath:directory,ownerFileName:ownership.ownerFileName,directoryIdentity:{dev:identity.dev,ino:identity.ino},record:{schemaVersion:record.schemaVersion,token:record.token,pid:record.pid,hostname:record.hostname,acquiredAtUtc:record.acquiredAtUtc,processStartedAtUtc:record.processStartedAtUtc}},sourceLeaseSha256:fence.sourceLeaseSha256};
 }
 records.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 const protectedRoot=String.raw`C:\Program Files\Stephanos\CoreRetirementV1\${expectedMain}-${packageNonce}`;
 const manifest={SchemaVersion:'stephanos.core-retirement-manifest.v1',SourceHead:expectedMain,SourceTree:sourceTree,OperatorSid:operatorSid,
  PackageNonce:packageNonce,PreparedAtUtc:preparedAtUtc,ExpiresAtUtc:new Date(Date.parse(preparedAtUtc)+900000).toISOString(),SelectorPolicy:CORE_RETIREMENT_SELECTOR_V1,
  ProvenanceGoalId:2961,ProvenanceParentGoalId:2002,SourceRoot:CORE_RETIREMENT_SOURCE_ROOT_V1,BootstrapPath:bootstrapPath,ProtectedRoot:protectedRoot,
  OriginalSourceFence:originalSourceFence,Files:records.map(row=>({Path:row.path,GitBlobSha:row.blobSha,Sha256:row.materializedSha256})),SourceProof:sourceProof,SourceProofSha256:sha(Buffer.from(sourceProof,'utf8'))};
 const manifestBytes=Buffer.from(JSON.stringify(manifest),'utf8');return {...value,records,manifest,manifestBytes,manifestSha256:sha(manifestBytes)};
}
export function buildCoreRetirementSourceManifestV1(input){const value=capture(input);return Object.freeze({manifestBytes:Buffer.from(value.manifestBytes),manifestSha256:value.manifestSha256,sourceHead:value.expectedMain,sourceTree:value.sourceTree,operatorSid:value.operatorSid,packageNonce:value.packageNonce});}
function image(input,managed){
 if(!Buffer.isBuffer(input)||input.length<1024||input.length>8388608)fail('CORE_ARTIFACT_IMAGE_BOUND');const bytes=Buffer.from(input),pe=bytes.readUInt32LE(60);
 if(bytes.readUInt16LE(0)!==0x5a4d||pe<64||pe>bytes.length-264||bytes.readUInt32LE(pe)!==0x4550||bytes.readUInt16LE(pe+4)!==0x8664||bytes.readUInt16LE(pe+24)!==0x20b||bytes.readUInt16LE(pe+92)!==2||Boolean(bytes.readUInt32LE(pe+248))!==managed)fail('CORE_ARTIFACT_X64_GUI_IMAGE_ROLE_REQUIRED');return bytes;
}
function cppBytes(name,bytes){const lines=[];for(let offset=0;offset<bytes.length;offset+=24)lines.push(' '+[...bytes.subarray(offset,offset+24)].map(value=>'0x'+value.toString(16).padStart(2,'0')).join(','));return 'inline const unsigned char '+name+'[]={\n'+lines.join(',\n')+'\n};\ninline constexpr size_t '+name+'Size=sizeof('+name+');\n';}
const wide=value=>'L'+JSON.stringify(value);
export function buildCoreRetirementPackageV1(input){
 const value=capture(input),guardBytes=image(value.guardBytes,true),guardSha256=sha(guardBytes);
 let configHeader='#pragma once\n#include <cstddef>\nnamespace SovereignCoreRetirementPackageV1 {\n';
 for(const [name,text] of Object.entries({SourceHead:value.expectedMain,SourceTree:value.sourceTree,OperatorSid:value.operatorSid,PackageNonce:value.packageNonce,SourceRoot:CORE_RETIREMENT_SOURCE_ROOT_V1,BootstrapPath:value.bootstrapPath,ProtectedRoot:value.manifest.ProtectedRoot,
  OwnerDirectory:value.manifest.OriginalSourceFence?.ownership.directoryPath??'',OwnerDirectoryDev:value.manifest.OriginalSourceFence?.ownership.directoryIdentity.dev??'',OwnerDirectoryIno:value.manifest.OriginalSourceFence?.ownership.directoryIdentity.ino??''}))configHeader+='inline constexpr wchar_t '+name+'[]='+wide(text)+';\n';
 configHeader+='inline constexpr char GuardSha256[]='+JSON.stringify(guardSha256)+';\ninline constexpr char ManifestSha256[]='+JSON.stringify(value.manifestSha256)+';\n}\n';
 const packageHeader='#pragma once\n#include "SovereignCoreRetirementConfigV1.h"\nnamespace SovereignCoreRetirementPackageV1 {\n'+cppBytes('GuardImage',guardBytes)+
  'struct SourceMemberV1 {const wchar_t* Path;const char* GitBlobSha;const char* MaterializedSha256;};\ninline const SourceMemberV1 SourceMembers[]={\n'+value.records.map(row=>' {'+wide(row.path)+','+JSON.stringify(row.blobSha)+','+JSON.stringify(row.materializedSha256)+'}').join(',\n')+'\n};\ninline constexpr size_t SourceMemberCount=sizeof(SourceMembers)/sizeof(SourceMembers[0]);\n}\n';
 return Object.freeze({configHeader,packageHeader,guardBytes,guardSha256,manifestBytes:Buffer.from(value.manifestBytes),manifestSha256:value.manifestSha256});
}
export function buildCoreRetirementArtifactV1(input){
 const value=capture(input),pkg=buildCoreRetirementPackageV1(input),bootstrapBytes=image(value.bootstrapBytes,false);
 const binding={schemaVersion:'stephanos.core-retirement-artifact-binding.v1',sourceHead:value.expectedMain,sourceTree:value.sourceTree,operatorSid:value.operatorSid,packageNonce:value.packageNonce,selectorPolicy:CORE_RETIREMENT_SELECTOR_V1,
  sourceCaptureSha256:sha(Buffer.from(JSON.stringify(value.records))),manifestSha256:value.manifestSha256,guardSha256:pkg.guardSha256,bootstrapSha256:sha(bootstrapBytes)};
 return Object.freeze({...binding,artifactBinding:Object.freeze(binding),artifactBindingSha256:sha(Buffer.from(JSON.stringify(binding))),manifestBytes:Buffer.from(value.manifestBytes),guardBytes:Buffer.from(pkg.guardBytes),bootstrapBytes,
  artifactBuilt:true,operatorApprovalCreated:false,originalOwnerFenceProven:false,specialistQualified:false,installed:false,runtimeQualificationGranted:false,lockAccessed:false,lockRetired:false,coreStartRequested:false});
}
export function prepareSovereignCoreRetirementArtifactV1(input){
 if(arguments.length!==1)return Object.freeze({schemaVersion:'stephanos.core-retirement-artifact-preparation.v1',ok:false,blocker:'CORE_RETIREMENT_CAPTURED_SOURCE_AND_BUILD_REQUIRED',artifactBuilt:false,operatorApprovalCreated:false,originalOwnerFenceProven:false,specialistQualified:false,installed:false,runtimeQualificationGranted:false,lockAccessed:false,lockRetired:false,coreStartRequested:false});
 return buildCoreRetirementArtifactV1(input);
}
