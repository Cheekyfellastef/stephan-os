import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,statSync,lstatSync,readdirSync,realpathSync,rmSync,existsSync,unlinkSync} from 'node:fs';
import {join,dirname,win32} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {projectCoreToolFixtureV1} from './fixtures/windows-source-proof-host-v1.mjs';
import {CORE_RETIREMENT_SOURCE_PATHS_V1,buildCoreRetirementSourceManifestV1,buildCoreRetirementPackageV1} from './sovereign-core-retirement-artifact-v1.mjs';
import {withOriginalSourceLeaseFenceGuard,readSourceMutationLease} from '../stephanos-server/services/programmeAuthorityService.js';
import {acquireSharedWorkspaceOperationLock} from '../shared/agents/executionReceiptV1.mjs';
import {setTimeout as delay} from 'node:timers/promises';
const root=fileURLToPath(new URL('..',import.meta.url)),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const ps='C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',git='C:\\Program Files\\Git\\cmd\\git.exe';
const environment={SystemRoot:'C:\\Windows',WINDIR:'C:\\Windows',PATH:'C:\\Windows\\System32',PSModulePath:'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules',TEMP:process.env.TEMP,TMP:process.env.TMP};
const literal=value=>"'"+value.replaceAll("'","''")+"'";
function runPs(script,args=[]){return new Promise((resolve,reject)=>{const child=spawn(ps,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,...args],{windowsHide:true,env:environment,stdio:['ignore','pipe','pipe']});let out='',err='';child.stdout.on('data',bytes=>out+=bytes);child.stderr.on('data',bytes=>err+=bytes);child.once('error',reject);child.once('exit',code=>{if(code!==0)reject(new Error('ENTRY_FIXTURE_DRIVER_FAILED:'+out+err));else resolve(out);});});}
function gitCommand(directory,args,binary=false){return execFileSync(git,['--no-replace-objects','-c','core.autocrlf=false','-c','core.hooksPath=NUL','-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false',...args],{cwd:directory,encoding:binary?null:'utf8',timeout:10000,env:{...environment,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'NUL',GIT_CONFIG_SYSTEM:'NUL',GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0'}});}
function rawProof(directory,head){
 const commit=gitCommand(directory,['cat-file','commit',head],true),tree=commit.toString('utf8').slice(5,45),objects=new Map();
 for(const path of CORE_RETIREMENT_SOURCE_PATHS_V1){let id=tree;const pieces=path.split('/');for(let i=0;i<pieces.length;i++){
  if(!objects.has(id))objects.set(id,gitCommand(directory,['cat-file','tree',id],true));const bytes=objects.get(id);let offset=0,found;
  while(offset<bytes.length){const space=bytes.indexOf(32,offset),zero=bytes.indexOf(0,space+1);if(bytes.subarray(space+1,zero).toString()===pieces[i])found={mode:bytes.subarray(offset,space).toString(),id:bytes.subarray(zero+1,zero+21).toString('hex')};offset=zero+21;}
  assert.ok(found);if(i<pieces.length-1){assert.equal(found.mode,'40000');id=found.id;}else assert.equal(found.mode,'100644');
 }}
 return {tree,sourceProof:['STEPHANOS_FIXED_RUNTIME_SOURCE_V1',head,commit.toString('base64'),...[...objects].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([id,bytes])=>id+':'+bytes.toString('base64'))].join(' ')};
}
function driver(directory){
 const existing=readFileSync(join(root,'scripts/windows/test-sovereign-core-retirement-guard-v1.ps1'),'utf8');
 const start=existing.indexOf('# Reuse the exact already-owned atomic compiler/child Job transaction.'),end=existing.indexOf('$common=@(',start);assert.ok(start>=0&&end>start);
 const prefix=existing.slice(start,end);
 const canonical=String.raw`param([ValidateSet('Guard','Bootstrap','RunBootstrap','RunGuard')][string]$Action)
$ErrorActionPreference='Stop'
$FixtureNodePath=__NODE__
$fixtureRoot=__ROOT__;if([IO.Path]::GetFileName($fixtureRoot)-cnotmatch '^stph-core-entry-fixture-[a-zA-Z0-9]+$'-or([IO.File]::GetAttributes($fixtureRoot)-band 0x410)-ne 0x10){throw 'ENTRY_FIXTURE_PHYSICAL_ROOT_UNPROVEN'}
$scratch=Join-Path $fixtureRoot 'build';[void][IO.Directory]::CreateDirectory($scratch)
$framework='C:\Windows\Microsoft.NET\Framework64\v4.0.30319'
$names=@('SovereignOwnerObservationNativeV1.cs','SovereignOwnerObservationIdentityV1.cs','SovereignOwnerObservationPipeV1.cs','StephanosCoreLockRecoveryV1.cs','SovereignCoreLockRetirementGuardV1.cs','SovereignCoreRetirementProtectedContextV1.cs')
$units=@($names|ForEach-Object{Join-Path $PSScriptRoot $_})
$sourcePaths=@(__SOURCES__)+@($PSCommandPath,(Join-Path $scratch 'Stephanos.CoreRetirement.ManifestV1'))
foreach($name in @('SovereignCoreRetirementConfigV1.h','SovereignCoreRetirementPackageV1.h')){$path=Join-Path $scratch $name;if([IO.File]::Exists($path)){$sourcePaths+=@($path)}}
$before=@{};foreach($path in $sourcePaths){$before[$path]=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()}
__PREFIX__
$guard=Join-Path $scratch 'core-retirement-guard.exe';$bootstrap=Join-Path $scratch 'core-retirement-bootstrap.exe'
if($Action-eq'Guard'){
 $lock=Join-Path $fixtureRoot 'fixture-state\stephanos-core-daemon.lock.json';[IO.File]::SetCreationTimeUtc($lock,[DateTime]'2001-01-01T00:00:00Z');[IO.File]::SetLastWriteTimeUtc($lock,[DateTime]'2001-01-01T00:00:00Z')
 $common=@('/nologo','/noconfig','/nostdlib+','/platform:x64','/target:winexe','/optimize+','/warnaserror+','/define:CORE_RETIREMENT_FIXTURE_V1','/main:Stephanos.Sovereign.CoreRetirement.SovereignCoreLockRetirementGuardEntryV1',('/out:'+$guard),('/resource:'+(Join-Path $scratch 'Stephanos.CoreRetirement.ManifestV1')+',Stephanos.CoreRetirement.ManifestV1'))
 foreach($name in @('mscorlib.dll','System.dll','System.Core.dll','System.Web.Extensions.dll')){$common+='/reference:'+(Join-Path $framework $name)}
 $null=Invoke-OwnedCompile (Join-Path $framework 'csc.exe') ($common+$units)
}elseif($Action-eq'Bootstrap'){
 $toolset='C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC\14.44.35207';$sdk='C:\Program Files (x86)\Windows Kits\10';$sdkVersion='10.0.26100.0'
 $values=@('/nologo','/std:c++17','/EHsc','/MT','/W4','/WX','/O2','/DUNICODE','/D_UNICODE','/DCORE_RETIREMENT_FIXTURE_V1','/D_WIN32_WINNT=0x0A00',('/I'+(Join-Path $toolset 'include')))
 foreach($name in @('ucrt','shared','um')){$values+='/I'+(Join-Path $sdk ('Include\'+$sdkVersion+'\'+$name))}
 $values+=@(('/FI'+(Join-Path $scratch 'SovereignCoreRetirementPackageV1.h')),(Join-Path $PSScriptRoot 'SovereignCoreLockRetirementBootstrapV1.cpp'),('/Fo'+(Join-Path $scratch 'fixture-bootstrap.obj')),('/Fe'+$bootstrap),'/link','/DEPENDENTLOADFLAG:0x800','/SUBSYSTEM:WINDOWS','/ENTRY:wmainCRTStartup','/MANIFEST:EMBED',"/MANIFESTUAC:level='asInvoker' uiAccess='false'",('/LIBPATH:'+(Join-Path $toolset 'lib\x64')),('/LIBPATH:'+(Join-Path $sdk ('Lib\'+$sdkVersion+'\um\x64'))),('/LIBPATH:'+(Join-Path $sdk ('Lib\'+$sdkVersion+'\ucrt\x64'))),'kernel32.lib','advapi32.lib','bcrypt.lib','ole32.lib','oleaut32.lib','taskschd.lib','uuid.lib')
 $null=Invoke-OwnedCompile (Join-Path $toolset 'bin\Hostx64\x64\cl.exe') $values
}else{
 $image=if($Action-eq'RunBootstrap'){$bootstrap}else{Join-Path $fixtureRoot 'package\core-retirement-guard.exe'}
 Pin-CoreRetirementProofInputV1 $image ''
 $compiler=$image;$arguments=@();$output=$scratch;$sdkBin='C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64';$result=Invoke-OwnerCompilerInJobV1;Assert-BuildDescendantsExited
 [Console]::WriteLine('ENTRY_FIXTURE_EXIT='+$result.ExitCode+';descendantsExited='+$result.DescendantsExited)
 [Console]::Write($result.StandardOutput);[Console]::Write($result.StandardError)
}
foreach($path in $sourcePaths){if((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()-cne$before[$path]){throw 'ENTRY_FIXTURE_PINNED_SOURCE_CHANGED'}}
`.replace('__ROOT__',literal(directory)).replace('__NODE__',literal(process.execPath)).replace('__SCRIPTS__',literal(join(directory,'scripts/windows'))).replace('__SOURCES__',[...CORE_RETIREMENT_SOURCE_PATHS_V1,'scripts/windows/sovereign-source-fixture-toolchain-v1.ps1'].map(path=>literal(join(directory,path))).join(',')).replace('__PREFIX__',prefix);
 const projection=projectCoreToolFixtureV1('entry-driver',canonical);
 writeFileSync(join(directory,'TEST_ONLY-entry-driver-projection.json'),JSON.stringify(projection.receipt));
 return projection.bytes.toString('utf8');
}
async function exerciseEntryScenario(scenario){
 const directory=mkdtempSync(join(realpathSync.native(tmpdir()),'stph-core-entry-fixture-')),originalReal=realpathSync(directory),original=statSync(directory,{bigint:true});let ownedOwner,driverPending,driverTerminal;
 try{
  for(const path of CORE_RETIREMENT_SOURCE_PATHS_V1){mkdirSync(dirname(join(directory,path)),{recursive:true});writeFileSync(join(directory,path),readFileSync(join(root,path)));}
  writeFileSync(join(directory,'scripts/windows/sovereign-source-fixture-toolchain-v1.ps1'),readFileSync(join(root,'scripts/windows/sovereign-source-fixture-toolchain-v1.ps1')));
  gitCommand(directory,['init','--quiet','--initial-branch=main']);gitCommand(directory,['add','--all']);gitCommand(directory,['commit','--quiet','-m','compile-bound Core entry source fixture']);
  const head=gitCommand(directory,['rev-parse','HEAD']).trim();gitCommand(directory,['update-ref','refs/remotes/origin/main',head]);const proof=rawProof(directory,head),nonce=randomBytes(16).toString('hex');
  const sid=execFileSync(ps,['-NoProfile','-NonInteractive','-Command','[Console]::Write([Security.Principal.WindowsIdentity]::GetCurrent().User.Value)'],{encoding:'utf8',env:environment,timeout:10000});
  const records=CORE_RETIREMENT_SOURCE_PATHS_V1.map(path=>{const bytes=readFileSync(join(directory,path));return{path,blobSha:gitCommand(directory,['rev-parse','HEAD:'+path]).trim(),contentBase64:bytes.toString('base64'),materializedSha256:sha(bytes)};});
  const input={expectedMain:head,sourceTree:proof.tree,operatorSid:sid,records,sourceProof:proof.sourceProof,packageNonce:nonce,preparedAtUtc:new Date().toISOString(),bootstrapPath:String.raw`C:\Users\Stephan Callear\AppData\Local\Temp\CoreRetirementPrepared-${head}-${nonce}\core-retirement-bootstrap.exe`};
  const build=join(directory,'build');mkdirSync(build);mkdirSync(join(directory,'fixture-state'));const lock=join(directory,'fixture-state/stephanos-core-daemon.lock.json');
  const oldBytes=JSON.stringify({schemaVersion:'stephanos.core-daemon-lock.v1',pid:2147483647,sourceHead:'d'.repeat(40),startedAtUtc:'2001-01-01T00:00:00.000Z'});writeFileSync(lock,oldBytes);
  const script=join(directory,'scripts/windows/full-entry-fixture.ps1');writeFileSync(script,driver(directory));
  const workspace=join(directory,'fixture-workspace');
  const gate=join(directory,'fixture-before-commit.gate'),ready=join(directory,'fixture-before-commit.ready');
  const waitReady=async()=>{for(let i=0;i<400;i++){if(existsSync(ready))return;if(driverTerminal!==undefined)throw new Error('ENTRY_FIXTURE_TERMINAL_BEFORE_READY:'+driverTerminal+(existsSync(join(directory,'package/fixture-result.txt'))?readFileSync(join(directory,'package/fixture-result.txt'),'utf8'):''));await delay(25);}throw new Error('ENTRY_FIXTURE_READY_DEADLINE');};
  const contender=()=>acquireSharedWorkspaceOperationLock(workspace,['status','source-mutation-lease-operation.lock'],{repoRoot:root,operationLockTimeoutMs:120,operationLockRetryMs:10,operationStaleLockMs:1});
  const action=async context=>{
   assert.equal(context.leaseOperationGuardIsAuthority,false);assert.equal(await context.verifyOwnership(),true);const lease=await readSourceMutationLease({root:workspace,repoRoot:root});assert.equal(lease.ok,true);assert.equal(lease.present,false);
   const manifest=JSON.parse(buildCoreRetirementSourceManifestV1(input).manifestBytes);manifest.SchemaVersion='stephanos.core-retirement-manifest.fixture.v1';manifest.SourceRoot=directory;manifest.ProtectedRoot=join(directory,'package');manifest.BootstrapPath=join(build,'core-retirement-bootstrap.exe');manifest.OriginalSourceFence={ownership:context.ownership,sourceLeaseSha256:'ABSENT'};
   if(scenario==='expired-window'){manifest.PreparedAtUtc='2001-01-01T00:00:00.000Z';manifest.ExpiresAtUtc='2001-01-01T00:15:00.000Z';}
   const manifestBytes=Buffer.from(JSON.stringify(manifest));writeFileSync(join(build,'Stephanos.CoreRetirement.ManifestV1'),manifestBytes);
   await runPs(script,['-Action','Guard']);const pkg=buildCoreRetirementPackageV1({...input,guardBytes:readFileSync(join(build,'core-retirement-guard.exe'))});let config=pkg.configHeader;
   for(const [name,value] of Object.entries({SourceRoot:directory,BootstrapPath:manifest.BootstrapPath,ProtectedRoot:manifest.ProtectedRoot,OwnerDirectory:context.ownership.directoryPath,OwnerDirectoryDev:context.ownership.directoryIdentity.dev,OwnerDirectoryIno:context.ownership.directoryIdentity.ino}))config=config.replace(new RegExp('inline constexpr wchar_t '+name+'\\[\\]=L"(?:\\\\.|[^"\\\\])*";'),'inline constexpr wchar_t '+name+'[]=L'+JSON.stringify(value)+';');
   config=config.replace(/inline constexpr char ManifestSha256\[\]="[a-f0-9]{64}";/,'inline constexpr char ManifestSha256[]="'+sha(manifestBytes)+'";');
   writeFileSync(join(build,'SovereignCoreRetirementConfigV1.h'),config);writeFileSync(join(build,'SovereignCoreRetirementPackageV1.h'),pkg.packageHeader);
   await runPs(script,['-Action','Bootstrap']);
   if(scenario==='stale-source')writeFileSync(join(directory,CORE_RETIREMENT_SOURCE_PATHS_V1[0]),'changed source fixture\n');
   if(['success','early-release','owner-exit'].includes(scenario))writeFileSync(gate,'COMPILE_BOUND_FIXTURE');
   driverPending=runPs(script,['-Action','RunBootstrap']).then(value=>{driverTerminal=value;return value;},error=>{driverTerminal=error.message;throw error;});
   if(scenario==='early-release'){await waitReady();return {ok:true,sourceOnly:true};}
   if(scenario==='owner-exit'){
    await waitReady();ownedOwner.send('EXIT');await new Promise(resolve=>ownedOwner.once('exit',resolve));
    const blocked=await contender();assert.equal(blocked.ok,false,'dead-owner namespace reused before native terminal/pin release');unlinkSync(gate);
   }else if(scenario==='success'){
    await waitReady();const ownerPath=join(context.ownership.directoryPath,context.ownership.ownerFileName),before=statSync(ownerPath).mtimeMs;
    await delay(5500);assert.ok(statSync(ownerPath).mtimeMs>before,'canonical heartbeat metadata blocked by read/delete owner pin');assert.equal(await context.verifyOwnership(),true);unlinkSync(gate);
   }
   const output=await driverPending;
   if(scenario!=='success'){
    assert.match(output,/ENTRY_FIXTURE_EXIT=2;/);assert.equal(readFileSync(lock,'utf8'),oldBytes);return {ok:true,sourceOnly:true};
   }
   assert.match(output,/ENTRY_FIXTURE_EXIT=0;descendantsExited=True/,existsSync(join(directory,'package/fixture-result.txt'))?readFileSync(join(directory,'package/fixture-result.txt'),'utf8'):output);assert.match(output,/CORE_RETIREMENT_NATIVE_TERMINAL/);
   assert.equal(existsSync(lock),false);assert.equal(readFileSync(join(directory,'package/retired',sha(Buffer.from(oldBytes))+'.json'),'utf8'),oldBytes);
   writeFileSync(lock,'successor-lock');const replay=await runPs(script,['-Action','RunBootstrap']);assert.match(replay,/ENTRY_FIXTURE_EXIT=2;/);assert.equal(readFileSync(lock,'utf8'),'successor-lock');
   const direct=await runPs(script,['-Action','RunGuard']);assert.match(direct,/ENTRY_FIXTURE_EXIT=2;/);assert.equal(readFileSync(lock,'utf8'),'successor-lock');assert.equal(await context.verifyOwnership(),true);
   return {ok:true,sourceOnly:true};
  };
  if(scenario==='owner-exit'){
   const ownerScript=join(directory,'normal-owner-fixture.mjs');const service=new URL('../stephanos-server/services/programmeAuthorityService.js',import.meta.url).href;
   writeFileSync(ownerScript,`import {withOriginalSourceLeaseFenceGuard} from ${JSON.stringify(service)};\nawait withOriginalSourceLeaseFenceGuard(async context=>{process.send({ownership:context.ownership,leaseOperationGuardIsAuthority:false});await new Promise(()=>{process.on('message',async value=>{if(value==='EXIT')process.exit(0);if(value?.operation==='VERIFY')process.send({verified:await context.verifyOwnership(),nonce:value.nonce});});});},{root:${JSON.stringify(workspace)},repoRoot:${JSON.stringify(root)}});\n`);
   ownedOwner=spawn(process.execPath,[ownerScript],{windowsHide:true,env:environment,stdio:['ignore','ignore','pipe','ipc']});
   const snapshot=await new Promise((resolve,reject)=>{ownedOwner.once('message',resolve);ownedOwner.once('error',reject);ownedOwner.once('exit',code=>{if(code!==0)reject(new Error('OWNED_SOURCE_OWNER_FAILED'));});});
   const verifyOwnership=()=>new Promise(resolve=>{const nonce=randomBytes(16).toString('hex');const listener=value=>{if(value.nonce===nonce){ownedOwner.off('message',listener);resolve(value.verified);}};ownedOwner.on('message',listener);ownedOwner.send({operation:'VERIFY',nonce});});
   await action({...snapshot,verifyOwnership});const acquired=await contender();assert.equal(acquired.ok,true,'namespace unavailable after native terminal');assert.equal(await acquired.release(),true);
  }else{
   const result=await withOriginalSourceLeaseFenceGuard(action,{root:workspace,repoRoot:root});
   if(scenario==='early-release'){
    assert.equal(result.ok,false);assert.equal(result.reason,'SOURCE_MUTATION_LEASE_OPERATION_GUARD_RELEASE_FAILED');const blocked=await contender();assert.equal(blocked.ok,false,'namespace reused while native handle still held');unlinkSync(gate);
    const output=await driverPending;assert.match(output,/ENTRY_FIXTURE_EXIT=2;/);assert.equal(readFileSync(lock,'utf8'),oldBytes);const acquired=await contender();assert.equal(acquired.ok,true);assert.equal(await acquired.release(),true);
   }else assert.equal(result.ok,true);
  }
 }finally{
  if(existsSync(join(directory,'fixture-before-commit.gate')))unlinkSync(join(directory,'fixture-before-commit.gate'));
  if(driverPending)await driverPending.catch(()=>{});
  if(ownedOwner&&ownedOwner.exitCode===null){ownedOwner.send('EXIT');await new Promise(resolve=>ownedOwner.once('exit',resolve));}
  assert.equal(realpathSync(directory),originalReal);const current=statSync(directory,{bigint:true});assert.equal(current.dev,original.dev);assert.equal(current.ino,original.ino);
  const stack=[directory];while(stack.length){for(const name of readdirSync(stack.pop(),{withFileTypes:true})){const parent=name.parentPath??name.path;const path=join(parent,name.name);assert.ok(win32.resolve(path).startsWith(win32.resolve(directory)+win32.sep));assert.equal(lstatSync(path).isSymbolicLink(),false);if(name.isDirectory())stack.push(path);}}
  rmSync(directory,{recursive:true,force:true});
 }
}
for(const scenario of ['success','early-release','owner-exit','stale-source','expired-window'])test('compiled Core entry '+scenario+';processCensus=CONTROLLED;runtimeQualified=false',{skip:process.platform!=='win32',timeout:120000},()=>exerciseEntryScenario(scenario));
