// Pure prepared artifact for the existing manually approved installation route.
// GitHub membership, exact operator approval and elevation are independent gates.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createBattleBridgeMinimalChildEnvironment} from '../shared/agents/battleBridgeExecutionBoundaryV1.mjs';
const closure=JSON.parse(readFileSync(new URL('../shared/agents/sovereignFixedRuntimeSourceClosureV1.json',import.meta.url)));
export const FIXED_RUNTIME_SOURCE_PATHS_V1=Object.freeze([...closure.paths]);
// Capacity for private capabilities, bounded Spatial preparation and the five
// caravan approval/readiness members, plus the exact Babel parser and license.
// This is only a bound:
// installation still requires every exact member of the checked-in closure.
export const FIXED_RUNTIME_SOURCE_MEMBER_LIMIT_V1=305;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
// Content identity only. Protected installation, current canonical main and
// native custody remain independent requirements at the existing parent.
export function fixedRuntimeGitClosureSha256V1(members) {
 if(!Array.isArray(members) || members.length<1 || members.length>FIXED_RUNTIME_SOURCE_MEMBER_LIMIT_V1)
   throw new Error('FIXED_RUNTIME_GIT_CLOSURE_UNPROVEN');
 const seen=new Set(), rows=[];
 for(const row of members) {
  if(!row || typeof row.Path!=='string' || !/^[A-Za-z0-9._/-]{1,240}$/.test(row.Path) ||
    row.Path.includes('..') || row.Path.includes('//') || row.Path.startsWith('/') || row.Path.endsWith('/') ||
    seen.has(row.Path.toLowerCase()) || row.GitMode!=='100644' || !/^[a-f0-9]{40}$/.test(row.GitBlobSha??''))
    throw new Error('FIXED_RUNTIME_GIT_CLOSURE_UNPROVEN');
  seen.add(row.Path.toLowerCase());rows.push(row);
 }
 rows.sort((a,b)=>a.Path<b.Path?-1:a.Path>b.Path?1:0);
 return sha('stephanos.fixed-runtime-git-closure.v1\0'+rows.map(row=>row.Path+'\0'+row.GitMode+'\0'+row.GitBlobSha+'\n').join(''));
}
export const OWNER_OBSERVER_SOURCE_PATHS_V1=Object.freeze([
 'scripts/windows/SovereignOwnerObservationNativeV1.cs',
 'scripts/windows/SovereignOwnerObservationIdentityV1.cs',
 'scripts/windows/SovereignOwnerObservationPipeV1.cs',
 'scripts/windows/SovereignOwnerObservationNativeSupportV1.h',
 'scripts/windows/SovereignOwnerObservationLauncherV1.cpp',
 'scripts/windows/SovereignOwnerObservationInstallerV1.cpp',
 'scripts/windows/build-sovereign-owner-observer-native-v1.ps1',
 'scripts/windows/run-sovereign-commander-hidden.ps1',
 'scripts/windows/run-vr-resource-governor.ps1',
 'scripts/windows/stephanos-core-process-observation.ps1',
 'scripts/windows/sovereign-owner-observation-client-v1.ps1',
 'scripts/windows/invoke-openclaw-github-operator-bridge.ps1',
 'scripts/openclaw-github-operator.mjs',
 'shared/agents/sovereignSignedExecutorObservationV1.mjs',
 'shared/agents/sovereignOwnerObservationClientBootstrapV1.mjs',
 'scripts/sovereign-fixed-runtime-installer-candidate-v1.mjs',
 'scripts/build-sovereign-owner-observer-artifacts-v1.mjs',
]);
const fixedInstallerConfig=Object.freeze({paths:FIXED_RUNTIME_SOURCE_PATHS_V1,limit:FIXED_RUNTIME_SOURCE_MEMBER_LIMIT_V1,
 closureValid:closure.schemaVersion==='stephanos.fixed-runtime-source-closure.v1',
 entry:'scripts/windows/install-sovereign-fixed-runtime-v1.ps1',slot:'FixedRuntimeInstallerPinnedBootstrapV1',
 prefix:'StephanosFixedRuntimeInstall-',schema:'stephanos.fixed-runtime-installer-candidate.v1'});
export function buildFixedRuntimeInstallerCandidateV1({expectedMain,sourceTree,operatorSid,records}={}) {
 const config=fixedInstallerConfig;
 if(!/^[a-f0-9]{40}$/.test(expectedMain??'') || !/^[a-f0-9]{40}$/.test(sourceTree??'') ||
   !/^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$/.test(operatorSid??'') ||
    !config.closureValid || FIXED_RUNTIME_SOURCE_PATHS_V1.length>FIXED_RUNTIME_SOURCE_MEMBER_LIMIT_V1)
   throw new Error('FIXED_INSTALL_EXACT_SOURCE_REQUIRED');
 const captured=captureInstallerRecordsV1(records,config.paths);
 const payload=Buffer.from(JSON.stringify({SchemaVersion:'stephanos.fixed-runtime-install-input.v1',
  SourceHead:expectedMain,SourceTree:sourceTree,OperatorSid:operatorSid,Records:captured}));
 const payloadSha256=sha(payload);
 const payloadPath='C:\\Users\\Stephan Callear\\AppData\\Local\\Temp\\'+config.prefix+expectedMain+'.json';
 const installer=captured.find(row=>row.Path===config.entry);
 if(!installer)throw new Error('FIXED_INSTALL_ENTRY_SOURCE_REQUIRED');
 const script=String.raw`$ErrorActionPreference='Stop'
$PSModuleAutoLoadingPreference='None'
Import-Module 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1' -ErrorAction Stop
function Read-FixedBootstrapBoundedBytesV1([IO.Stream]$stream){
 try{
  if($null -eq $stream -or -not $stream.CanRead -or -not $stream.CanSeek -or $stream.Position -ne 0){throw 'FIXED_BOOTSTRAP_INPUT_BOUND'}
  $length=$stream.Length
  if($length -lt 0 -or $length -gt 16777216){throw 'FIXED_BOOTSTRAP_INPUT_BOUND'}
  $bytes=[byte[]]::new([int]$length);$offset=0
  while($offset -lt $bytes.Length){
   $count=$stream.Read($bytes,$offset,$bytes.Length-$offset)
   if($count -le 0 -or $count -gt ($bytes.Length-$offset)){throw 'FIXED_BOOTSTRAP_INPUT_BOUND'}
   $offset+=$count
  }
  if($stream.ReadByte() -ne -1 -or $stream.Length -ne $length -or $stream.Position -ne $length){throw 'FIXED_BOOTSTRAP_INPUT_BOUND'}
  return ,$bytes
 }catch{throw 'FIXED_BOOTSTRAP_INPUT_BOUND'}
}
$path='__PAYLOAD_PATH__'
$handle=$null
try{
 $info=[IO.FileInfo]::new($path)
 if(($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $info.Length -gt 16777216){throw 'FIXED_BOOTSTRAP_INPUT_UNSAFE'}
 $handle=[IO.FileStream]::new($path,'Open','Read','Read')
 $bytes=Read-FixedBootstrapBoundedBytesV1 $handle
 $sha=[Security.Cryptography.SHA256]::Create()
 try{$actual=([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
 if($actual -cne '__PAYLOAD_SHA__'){throw 'FIXED_BOOTSTRAP_INPUT_CHANGED'}
 $data=([Text.UTF8Encoding]::new($false,$true).GetString($bytes))|ConvertFrom-Json
 if($data.SchemaVersion -cne 'stephanos.fixed-runtime-install-input.v1' -or $data.SourceHead -cne '__HEAD__' -or $data.SourceTree -cne '__TREE__'){
  throw 'FIXED_BOOTSTRAP_SOURCE_IDENTITY_CHANGED'
 }
 $entry=@($data.Records|Where-Object{$_.Path -ceq 'scripts/windows/install-sovereign-fixed-runtime-v1.ps1'})
 if($entry.Count -ne 1 -or $entry[0].Sha256 -cne '__ENTRY_SHA__'){throw 'FIXED_BOOTSTRAP_ENTRY_UNPROVEN'}
 $entryBytes=[Convert]::FromBase64String($entry[0].ContentBase64)
 $sha=[Security.Cryptography.SHA256]::Create()
 try{$actual=([BitConverter]::ToString($sha.ComputeHash($entryBytes))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
 if($actual -cne '__ENTRY_SHA__'){throw 'FIXED_BOOTSTRAP_ENTRY_CHANGED'}
 $script:FixedRuntimeInstallerPinnedBootstrapV1=$data
 . ([scriptblock]::Create([Text.UTF8Encoding]::new($false,$true).GetString($entryBytes))) -OperatorApproved -ExpectedMain '__HEAD__'
}finally{
 $script:FixedRuntimeInstallerPinnedBootstrapV1=$null
 if($null -ne $handle){$handle.Dispose()}
}`.replaceAll('scripts/windows/install-sovereign-fixed-runtime-v1.ps1',config.entry)
 .replaceAll('FixedRuntimeInstallerPinnedBootstrapV1',config.slot)
 .replaceAll('__PAYLOAD_PATH__',payloadPath).replaceAll('__PAYLOAD_SHA__',payloadSha256)
 .replaceAll('__HEAD__',expectedMain).replaceAll('__TREE__',sourceTree).replaceAll('__ENTRY_SHA__',installer.Sha256);
 const encodedCommand=Buffer.from(script,'utf16le').toString('base64');
 if(encodedCommand.length>30000)throw new Error('FIXED_BOOTSTRAP_COMMAND_BUDGET');
 return Object.freeze({schemaVersion:config.schema,
  expectedMain,sourceTree,operatorSid,payloadPath,payloadBytes:payload,payloadSha256,
  script,scriptSha256:sha(script),encodedCommand,
  powershellExecutable:'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  environment:createBattleBridgeMinimalChildEnvironment(),
  independentSourceAuthorityProven:false,operatorApprovalProven:false,
  elevationPerformed:false,installed:false,custodyReleased:false});
}

// Native observer preparation has no elevated interpreter or compiler. These
// pure artifacts must still pass exact-source review, real build proof and the
// existing parent's held-image Windows approval route before execution.
function captureInstallerRecordsV1(records,paths) {
 if(!Array.isArray(records) || records.length!==paths.length)throw new Error('FIXED_INSTALL_EXACT_SOURCE_REQUIRED');
 const seen=new Set(),captured=[];let total=0;
 for(const row of records) {
  const keys=row && typeof row==='object' && !Array.isArray(row)
    ? Object.keys(row).sort().join(',') : '';
  const legacy=keys==='blobSha,contentBase64,path';
  const materialized=keys==='blobSha,contentBase64,materializedSha256,path';
  if(!row || (!legacy && !materialized) ||
    !paths.includes(row.path) || seen.has(row.path) ||
    !/^[a-f0-9]{40}$/.test(row.blobSha??'') || typeof row.contentBase64!=='string' ||
    row.contentBase64.length>2796208 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(row.contentBase64))
    throw new Error('FIXED_INSTALL_SOURCE_RECORD_INVALID');
  const bytes=Buffer.from(row.contentBase64,'base64');total+=bytes.length;
  const blobSha256=sha(bytes);
  const materializedSha256=materialized?row.materializedSha256:blobSha256;
  if(bytes.length>2097152 || total>8388608 ||
    createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==row.blobSha)
    throw new Error('FIXED_INSTALL_SOURCE_BLOB_MISMATCH');
  if(!/^[a-f0-9]{64}$/.test(materializedSha256??''))
    throw new Error('FIXED_INSTALL_SOURCE_RECORD_INVALID');
  new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  seen.add(row.path);captured.push({Path:row.path,GitBlobSha:row.blobSha,GitMode:'100644',Sha256:blobSha256,
    MaterializedSha256:materializedSha256,ContentBase64:row.contentBase64});
 }
 captured.sort((a,b)=>a.Path.localeCompare(b.Path));
 return captured;
}
function ownerObserverCaptureV1({expectedMain,sourceTree,operatorSid,records}={}) {
 if(typeof expectedMain!=='string' || !/^[a-f0-9]{40}$/.test(expectedMain) ||
   typeof sourceTree!=='string' || !/^[a-f0-9]{40}$/.test(sourceTree) ||
   typeof operatorSid!=='string' || !/^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$/.test(operatorSid))
   throw new Error('OWNER_OBSERVER_EXACT_SOURCE_REQUIRED');
 const captured=captureInstallerRecordsV1(records,OWNER_OBSERVER_SOURCE_PATHS_V1);
 // The unmanaged package validates ordinal path order. Keep the legacy fixed
 // installer's transport ordering independent from this native package ABI.
 captured.sort((a,b)=>a.Path<b.Path?-1:a.Path>b.Path?1:0);
 const manifestBytes=Buffer.from(JSON.stringify({SchemaVersion:'stephanos.owner-observer-manifest.v1',
  SourceHead:expectedMain,SourceTree:sourceTree,OperatorSid:operatorSid,
  Files:captured.map(row=>({Path:row.Path,GitBlobSha:row.GitBlobSha,Sha256:row.MaterializedSha256}))}));
 return {expectedMain,sourceTree,operatorSid,captured,manifestBytes,manifestSha256:sha(manifestBytes)};
}
export function buildOwnerObserverSourceManifestV1(input={}) {
 const value=ownerObserverCaptureV1(input);
 return Object.freeze({sourceHead:value.expectedMain,sourceTree:value.sourceTree,operatorSid:value.operatorSid,
  manifestBytes:value.manifestBytes,manifestSha256:value.manifestSha256});
}
function ownerObserverImageV1(input,managed) {
 if(!Buffer.isBuffer(input) || input.length<1024 || input.length>8388608)throw new Error('OWNER_OBSERVER_IMAGE_BOUND');
 const bytes=Buffer.from(input);
 const offset=bytes.readUInt32LE(60);
 if(bytes.readUInt16LE(0)!==0x5a4d || offset<64 || offset>bytes.length-264 ||
   bytes.readUInt32LE(offset)!==0x4550 || bytes.readUInt16LE(offset+4)!==0x8664 ||
   bytes.readUInt16LE(offset+24)!==0x20b)throw new Error('OWNER_OBSERVER_X64_IMAGE_REQUIRED');
 const clr=bytes.readUInt32LE(offset+24+112+14*8);
 if(managed ? clr===0 : clr!==0)throw new Error('OWNER_OBSERVER_IMAGE_ROLE_MISMATCH');
 return bytes;
}
const ownerCppWideV1=value=>'L'+JSON.stringify(value);
function ownerCppBytesV1(name,bytes) {
 const lines=[];
 for(let offset=0;offset<bytes.length;offset+=24)lines.push(' '+[...bytes.subarray(offset,offset+24)]
  .map(value=>'0x'+value.toString(16).padStart(2,'0')).join(','));
 return 'inline const unsigned char '+name+'[]={\n'+lines.join(',\n')+'\n};\n'
  +'inline constexpr size_t '+name+'Size=sizeof('+name+');\n';
}
function ownerObserverConfigV1(value,observerBytes) {
 return '#pragma once\n#include <cstddef>\nnamespace SovereignOwnerObservationPackageV1 {\n'
  +'inline constexpr wchar_t SourceHead[]='+ownerCppWideV1(value.expectedMain)+';\n'
  +'inline constexpr wchar_t SourceTree[]='+ownerCppWideV1(value.sourceTree)+';\n'
  +'inline constexpr wchar_t OperatorSid[]='+ownerCppWideV1(value.operatorSid)+';\n'
  +'inline constexpr char ObserverSha256[]='+JSON.stringify(sha(observerBytes))+';\n'
  +'inline constexpr char ManifestSha256[]='+JSON.stringify(value.manifestSha256)+';\n}\n';
}
export function buildOwnerObserverLauncherHeaderV1(input={}) {
 const value=ownerObserverCaptureV1(input),observerBytes=ownerObserverImageV1(input.observerBytes,true);
 return Object.freeze({configHeader:ownerObserverConfigV1(value,observerBytes),
  observerSha256:sha(observerBytes),manifestSha256:value.manifestSha256});
}
function ownerObserverPackageV1(input) {
 const value=ownerObserverCaptureV1(input),observerBytes=ownerObserverImageV1(input.observerBytes,true),
  launcherBytes=ownerObserverImageV1(input.launcherBytes,false);
 const observerSha256=sha(observerBytes),launcherSha256=sha(launcherBytes);
 const installationReceiptBytes=Buffer.from(JSON.stringify({SchemaVersion:'stephanos.owner-observer-installation.v1',
  SourceHead:value.expectedMain,SourceTree:value.sourceTree,OperatorSid:value.operatorSid,
  HelperSha256:observerSha256,LauncherSha256:launcherSha256,ManifestSha256:value.manifestSha256}));
 const packageHeader='#pragma once\n#include "SovereignOwnerObservationConfigV1.h"\n'
  +'namespace SovereignOwnerObservationPackageV1 {\n'
  +'inline constexpr char LauncherSha256[]='+JSON.stringify(launcherSha256)+';\n'
  +'inline constexpr char InstallationReceiptSha256[]='+JSON.stringify(sha(installationReceiptBytes))+';\n'
  +ownerCppBytesV1('ObserverImage',observerBytes)+ownerCppBytesV1('LauncherImage',launcherBytes)
  +ownerCppBytesV1('InstallationReceipt',installationReceiptBytes)
  +'struct SourceMemberV1 {const wchar_t* Path;const char* GitBlobSha;const char* MaterializedSha256;};\n'
  +'inline const SourceMemberV1 SourceMembers[]={\n'+value.captured.map(row=>' {'
   +ownerCppWideV1(row.Path)+','+JSON.stringify(row.GitBlobSha)+','+JSON.stringify(row.MaterializedSha256)+'}').join(',\n')
  +'\n};\ninline constexpr size_t SourceMemberCount=sizeof(SourceMembers)/sizeof(SourceMembers[0]);\n}\n';
 return {...value,observerBytes,launcherBytes,observerSha256,launcherSha256,installationReceiptBytes,
  configHeader:ownerObserverConfigV1(value,observerBytes),packageHeader};
}
export function buildOwnerObserverInstallerHeaderV1(input={}) {
 const value=ownerObserverPackageV1(input);
 return Object.freeze({configHeader:value.configHeader,packageHeader:value.packageHeader,
  installationReceiptBytes:value.installationReceiptBytes,installationReceiptSha256:sha(value.installationReceiptBytes),
  observerSha256:value.observerSha256,launcherSha256:value.launcherSha256,manifestSha256:value.manifestSha256});
}
export function buildOwnerObserverInstallerCandidateV1(input={}) {
 const value=ownerObserverPackageV1(input),installerBytes=ownerObserverImageV1(input.installerBytes,false);
 const binding={schemaVersion:'stephanos.owner-observer-native-artifact-binding.v1',
  sourceHead:value.expectedMain,sourceTree:value.sourceTree,operatorSid:value.operatorSid,
  sourceCaptureSha256:sha(Buffer.from(JSON.stringify(value.captured))),manifestSha256:value.manifestSha256,
  observerSha256:value.observerSha256,launcherSha256:value.launcherSha256,
  installationReceiptSha256:sha(value.installationReceiptBytes),installerSha256:sha(installerBytes)};
 return Object.freeze({...binding,schemaVersion:'stephanos.owner-observer-installer-candidate.v1',
  artifactBinding:Object.freeze(binding),artifactBindingSha256:sha(Buffer.from(JSON.stringify(binding))),
  installerBytes,observerBytes:value.observerBytes,launcherBytes:value.launcherBytes,
  installationReceiptBytes:value.installationReceiptBytes,installerFileName:'observer-installer.exe',
  installerArguments:Object.freeze([]),requiresHeldNativeImageApproval:true,
  independentSourceAuthorityProven:false,operatorApprovalProven:false,nativeBuildProven:false,
  elevationPerformed:false,installed:false,custodyReleased:false,pcRestartAllowed:false});
}
