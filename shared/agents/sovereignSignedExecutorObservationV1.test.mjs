import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import childProcess from 'node:child_process';
import { existsSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { buildOwnerObservationClientBootstrapV1, renderOwnerObservationClientPowerShellV1, ownerObservationClientBootstrapPayloadV1 } from './sovereignOwnerObservationClientBootstrapV1.mjs';
import { withLiveSignedExecutorAbsenceV1 } from './sovereignSignedExecutorObservationV1.mjs';
const head='a'.repeat(40),artifact='f'.repeat(40),nonce='b'.repeat(64),boot='c'.repeat(32),digest='d'.repeat(64);
const binding=`${head}|${artifact}|keeper-${artifact}-123abc|${nonce}|${boot}`,prefix='STEPHANOS_SIGNED_EXECUTOR_V1';
function fixture(t,change={}) {
 const platform=Object.getOwnPropertyDescriptor(process,'platform');
 Object.defineProperty(process,'platform',{value:'win32',configurable:true});
 t.after(()=>Object.defineProperty(process,'platform',platform));
 const child=new EventEmitter();
 Object.assign(child,{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),killed:false,exitCode:null,signalCode:null,observations:0,finished:false});
 child.exit=code=>{child.exitCode=code;child.emit('exit',code);};
 child.kill=()=>{child.killed=true;child.signalCode='SIGTERM';child.emit('exit',null);return true;};
 child.stdin.on('data',chunk=>{
  const [verb,seq]=String(chunk).trim().split('|');
  if(verb==='OBSERVE') {
   child.observations++;
   const line=change.observe?.(seq,child)??`${prefix}|ABSENT|${binding}|${seq}|${new Date().toISOString()}|${digest}`;
   if(line)child.stdout.write(`${line}\n`);
  }else if(verb==='FINISH') {
   child.finished=true;
   const line=change.finish?.(seq,child)??`${prefix}|FINISHED|${binding}|${seq}`;
   if(line)child.stdout.write(`${line}\n`);
   if(child.exitCode===null)setImmediate(()=>child.exit(0));
  }
 });
 t.mock.method(childProcess,'spawn',(executable,args,options)=>{
  assert.equal(executable,'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(args.at(-2),'-EncodedCommand');assert.equal(options.shell,false);assert.equal(args.includes('-File'),false);
  assert.equal(Buffer.from(args.at(-1),'base64').toString('utf16le'),buildOwnerObservationClientBootstrapV1(head));
  assert.ok(args.at(-1).length<=32000);assert.equal(options.env.COR_ENABLE_PROFILING,undefined);assert.equal(options.env.PATH,'C:\\Windows\\System32');
  queueMicrotask(()=>child.stdout.write(`${change.ready??`${prefix}|READY|${binding}`}\n`));return child;
 });return child;
}
test('retains session across guarded callback, fresh verification and checked finish',async t=>{
 const child=fixture(t);
 const value=await withLiveSignedExecutorAbsenceV1({expectedSourceHead:head,run:async verify=>{
  assert.equal(child.finished,false);assert.equal(child.observations,1);
  const result=await verify();assert.equal(result.matchingExecutorCount,0);assert.equal(result.sessionRetained,true);
  assert.equal(result.sourceHead,head);assert.equal(result.artifactSourceHead,artifact);assert.equal(result.censusSha256,digest);return 'guarded-result';
 }});
 assert.equal(value,'guarded-result');assert.equal(child.observations,3);assert.equal(child.finished,true);assert.equal(child.exitCode,0);
});
test('normal caretaker projection equals the canonical literal bootstrap',()=>{
 const projection=readFileSync(new URL('../../scripts/windows/sovereign-owner-observation-client-v1.ps1',import.meta.url),'utf8').replace(/^\ufeff/,'').replaceAll('\r\n','\n');
 assert.equal(projection,renderOwnerObservationClientPowerShellV1());
 assert.throws(()=>buildOwnerObservationClientBootstrapV1("'; arbitrary-command"),/EXPECTED_HEAD_REFUSED/);
});
test('normal preflight has no registry-resolved COM activation or caller artifact selector',()=>{
 const source=renderOwnerObservationClientPowerShellV1();
 assert.doesNotMatch(source,/GetTypeFromProgID|GetTypeFromCLSID|Activator\.|Schedule\.Service|New-Object\s+-ComObject/);
 assert.match(source,/Select-SovereignOwnerObservationArtifactV1 \$protectedRoot/);
 assert.match(source,/\$head -cnotmatch '\^\[a-f0-9\]\{40\}\$'/);
 for(const name of ['SovereignOwnerObservationNativeV1.cs','SovereignOwnerObservationIdentityV1.cs','SovereignOwnerObservationPipeV1.cs'])
  assert.doesNotMatch(readFileSync(new URL('../../scripts/windows/'+name,import.meta.url),'utf8'),/GetTypeFromProgID|GetTypeFromCLSID|Activator\.CreateInstance/);
});
test('actual normal selector refuses missing, ambiguous, malformed and reparse artifacts',{skip:process.platform!=='win32'},()=>{
 const root=mkdtempSync(join(tmpdir(),'stph-observer-selector-')),cases=[];
 function directory(name){const value=join(root,name);mkdirSync(value);return value;}
 const empty=directory('empty');cases.push([empty,'HOLD']);
 const one=directory('one');mkdirSync(join(one,artifact));cases.push([one,artifact]);
 const multiple=directory('multiple');mkdirSync(join(multiple,artifact));mkdirSync(join(multiple,head));cases.push([multiple,'HOLD']);
 const malformed=directory('malformed');mkdirSync(join(malformed,'unqualified'));cases.push([malformed,'HOLD']);
 const uppercase=directory('uppercase');mkdirSync(join(uppercase,'A'.repeat(40)));cases.push([uppercase,'HOLD']);
 const file=directory('file');writeFileSync(join(file,artifact),'not a directory');cases.push([file,'HOLD']);
 const link=directory('link');symlinkSync(one,join(link,artifact),'junction');cases.push([link,'HOLD']);
 const rootLink=join(root,'root-link');symlinkSync(one,rootLink,'junction');cases.push([rootLink,'HOLD']);
 const literal=value=>"'"+value.replaceAll("'","''")+"'";
 const proof=cases.map(([path])=>`try{[Console]::WriteLine('SELECTION:'+ (Select-SovereignOwnerObservationArtifactV1 ${literal(path)}))}catch{[Console]::WriteLine('SELECTION:HOLD')}`).join(';');
 try {
  const result=childProcess.spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command','-'],{
   input:'& {\n'+renderOwnerObservationClientPowerShellV1()+proof+'\n}\n\n',windowsHide:true,encoding:'utf8',timeout:10000,env:{SystemRoot:'C:\\Windows',windir:'C:\\Windows',PATH:'C:\\Windows\\System32'},
  });
  assert.equal(result.status,0);assert.deepEqual(result.stdout.trim().split(/\r?\n/),cases.map(([,expected])=>'SELECTION:'+expected));
 }finally{assert.equal(dirname(root),tmpdir());rmSync(root,{recursive:true,force:true});}
});
test('fresh WindowsPowerShell executes exact literal preflight without module autoload or installation',{skip:process.platform!=='win32'},()=>{
 const encoded=Buffer.from(buildOwnerObservationClientBootstrapV1('0'.repeat(40)),'utf16le').toString('base64');
 const result=childProcess.spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand',encoded],{
  input:ownerObservationClientBootstrapPayloadV1()+'\n',windowsHide:true,encoding:'utf8',timeout:10000,env:{SystemRoot:'C:\\Windows',windir:'C:\\Windows',PATH:'C:\\Windows\\System32',USERPROFILE:'C:\\Users\\Stephan Callear'},
 });
 assert.equal(result.status,2);
 const canonical=existsSync('C:\\Users\\Stephan Callear\\Documents\\GitHub\\stephan-os\\.git\\refs\\heads\\main');
 assert.equal(result.stdout.trim(),`${prefix}|HOLD|${canonical?'OWNER_OBSERVATION_EXPECTED_HEAD_MISMATCH':'OWNER_OBSERVATION_PROTECTED_CLIENT_UNPROVEN'}`);
});
test('captured startup body exceeds argv capacity while immutable encoded entry stays bounded',()=>{
 assert.ok(Buffer.from(renderOwnerObservationClientPowerShellV1(),'utf16le').toString('base64').length>32767);
 assert.ok(Buffer.from(buildOwnerObservationClientBootstrapV1(head),'utf16le').toString('base64').length<32000);
 assert.equal(Buffer.from(ownerObservationClientBootstrapPayloadV1(),'base64').toString('utf8'),renderOwnerObservationClientPowerShellV1());
});
for(const [name,mutate,code] of [
 ['truncated',value=>value.slice(0,-4)+'\n','OWNER_OBSERVATION_STARTUP_TRUNCATED'],
 ['extra bytes',value=>value+'X\n','OWNER_OBSERVATION_STARTUP_FRAME_REFUSED'],
 ['invalid base64',value=>'!'+value.slice(1)+'\n','OWNER_OBSERVATION_STARTUP_UNPROVEN'],
 ['changed hash',value=>{const bytes=Buffer.from(value,'base64');bytes[3]^=1;return bytes.toString('base64')+'\n';},'OWNER_OBSERVATION_STARTUP_HASH_MISMATCH'],
])test(`actual startup refuses ${name} before evaluating captured body`,{skip:process.platform!=='win32'},()=>{
 const encoded=Buffer.from(buildOwnerObservationClientBootstrapV1(head),'utf16le').toString('base64');
 const result=childProcess.spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand',encoded],{
  input:mutate(ownerObservationClientBootstrapPayloadV1()),windowsHide:true,encoding:'utf8',timeout:10000,env:{SystemRoot:'C:\\Windows',windir:'C:\\Windows',PATH:'C:\\Windows\\System32'},
 });
 assert.equal(result.status,2);assert.equal(result.stdout.trim(),`${prefix}|HOLD|${code}`);
});
test('fresh no-autoload engine executes literal definitions and actual .NET JSON/method dependencies',{skip:process.platform!=='win32'},()=>{
 const proof=String.raw`[void][Reflection.Assembly]::Load('System.Web.Extensions, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35');$json=[Web.Script.Serialization.JavaScriptSerializer]::new();$value=$json.DeserializeObject('{"Complete":true}');$session=[pscustomobject]@{Value=$value};$session.PSObject.Methods.Add([Management.Automation.PSScriptMethod]::new('Probe',{if($this.Value.Complete -isnot [bool]){throw 'JSON_UNPROVEN'};return 'DOTNET_BOOTSTRAP_DEPENDENCIES_PASS'}));[Console]::WriteLine($session.Probe())`;
 const input='& {\n'+renderOwnerObservationClientPowerShellV1()+proof+'\n}\n\n';
 // Use fixed stdin for this test-only full-definition proof: the production
 // signed projection is shorter and separately enforces its32K argv budget.
 const result=childProcess.spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command','-'],{
  input,windowsHide:true,encoding:'utf8',timeout:10000,env:{SystemRoot:'C:\\Windows',windir:'C:\\Windows',PATH:'C:\\Windows\\System32'},
 });
 assert.equal(result.status,0);assert.match(result.stdout,/DOTNET_BOOTSTRAP_DEPENDENCIES_PASS/);
});
test('caretaker loader functions survive their first caller without changing its module policy',{skip:process.platform!=='win32'},()=>{
 const input="$before=$ExecutionContext.SessionState.PSVariable.GetValue('PSModuleAutoLoadingPreference');function LoadProjection {. {\n"+renderOwnerObservationClientPowerShellV1()+"\n}}\nLoadProjection\n$command=$ExecutionContext.SessionState.InvokeCommand.GetCommand('Read-SovereignOwnerCompanionFrameV1',[Management.Automation.CommandTypes]::Function);if($null -eq $command -or -not [Object]::Equals($before,$ExecutionContext.SessionState.PSVariable.GetValue('PSModuleAutoLoadingPreference'))){throw 'COMPANION_SCOPE_UNPROVEN'};[Console]::WriteLine('COMPANION_SCOPE_PASS')\n\n";
 const result=childProcess.spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command','-'],{
  input,windowsHide:true,encoding:'utf8',timeout:10000,env:{SystemRoot:'C:\\Windows',windir:'C:\\Windows',PATH:'C:\\Windows\\System32'},
 });
 assert.equal(result.status,0);assert.match(result.stdout,/COMPANION_SCOPE_PASS/);
});
test('actual fresh bootstrap native API pins a real directory with UInt32 WinPS binding',{skip:process.platform!=='win32'},()=>{
 const proof=String.raw`$native=New-SovereignOwnerObservationPinApiV1;$raw=$native::CreateFileW('C:\',2147483648,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero);$pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52);try{if($pin.IsInvalid -or -not $native::GetFileInformationByHandle($pin,$info) -or ([Runtime.InteropServices.Marshal]::ReadInt32($info)-band 0x410)-ne 0x10){throw 'REAL_PIN_UNPROVEN'};[Console]::WriteLine('REAL_BOOTSTRAP_DIRECTORY_PIN_PASS')}finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info);$pin.Dispose()}`;
 const input='& {\n'+renderOwnerObservationClientPowerShellV1()+proof+'\n}\n\n';
 const result=childProcess.spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command','-'],{
  input,windowsHide:true,encoding:'utf8',timeout:10000,env:{SystemRoot:'C:\\Windows',windir:'C:\\Windows',PATH:'C:\\Windows\\System32'},
 });
 assert.equal(result.status,0);assert.match(result.stdout,/REAL_BOOTSTRAP_DIRECTORY_PIN_PASS/);
});
test('closed API refuses supplied JSON proof',async()=>{
 await assert.rejects(withLiveSignedExecutorAbsenceV1({expectedSourceHead:head,run(){},observation:{complete:true}}),{code:'SIGNED_EXECUTOR_OBSERVATION_REQUEST_REFUSED'});
});
test('wrong installed head cannot enter guarded operation',async t=>{
 fixture(t,{ready:`${prefix}|READY|${'e'.repeat(40)}|${artifact}|keeper-${artifact}-123abc|${nonce}|${boot}`});
 await assert.rejects(withLiveSignedExecutorAbsenceV1({expectedSourceHead:head,run(){assert.fail('must hold');}}),{code:'SIGNED_EXECUTOR_KEEPER_BINDING_UNPROVEN'});
});
test('opaque or mismatched signed command stays HOLD',async t=>{
 fixture(t,{observe:()=>`${prefix}|HOLD|OWNER_OBSERVATION_SIGNED_EXECUTOR_COMMAND_MISMATCH`});
 await assert.rejects(withLiveSignedExecutorAbsenceV1({expectedSourceHead:head,run(){assert.fail('must hold');}}),{code:'SIGNED_EXECUTOR_NATIVE_OBSERVATION_HELD'});
});
test('replayed nonce is refused',async t=>{
 fixture(t,{observe:seq=>`${prefix}|ABSENT|${binding.replace(nonce,'e'.repeat(64))}|${seq}|${new Date().toISOString()}|${digest}`});
 await assert.rejects(withLiveSignedExecutorAbsenceV1({expectedSourceHead:head,run(){}}),{code:'SIGNED_EXECUTOR_KEEPER_IDENTITY_MISMATCH'});
});
test('stale native observation is refused',async t=>{
 fixture(t,{observe:seq=>`${prefix}|ABSENT|${binding}|${seq}|${new Date(Date.now()-10000).toISOString()}|${digest}`});
 await assert.rejects(withLiveSignedExecutorAbsenceV1({expectedSourceHead:head,run(){}}),{code:'SIGNED_EXECUTOR_KEEPER_OBSERVATION_STALE'});
});
test('client death holds; original callback settles before its fences release',async t=>{
 const child=fixture(t);let settled=false;
 await assert.rejects(withLiveSignedExecutorAbsenceV1({expectedSourceHead:head,run:async()=>{
  child.exit(2);await new Promise(resolve=>setImmediate(resolve));settled=true;
 }}),{code:'SIGNED_EXECUTOR_KEEPER_EXITED'});assert.equal(settled,true);
});
test('server death at FINISH cannot acknowledge terminal evidence',async t=>{
 fixture(t,{finish:(_,child)=>{child.exit(2);return '';}});
 await assert.rejects(withLiveSignedExecutorAbsenceV1({expectedSourceHead:head,run(){}}),{code:'SIGNED_EXECUTOR_KEEPER_EXITED'});
});
test('malformed FINISH acknowledgement is refused',async t=>{
 fixture(t,{finish:()=>`${prefix}|FINISHED|${binding}|99`});
 await assert.rejects(withLiveSignedExecutorAbsenceV1({expectedSourceHead:head,run(){}}),{code:'SIGNED_EXECUTOR_KEEPER_IDENTITY_MISMATCH'});
});
test('callback failure cleans up this owned keeper',async t=>{
 const child=fixture(t);
 await assert.rejects(withLiveSignedExecutorAbsenceV1({expectedSourceHead:head,run(){throw new Error('original-operation-held');}}),/original-operation-held/);
 assert.equal(child.killed,true);assert.equal(child.finished,false);
});
