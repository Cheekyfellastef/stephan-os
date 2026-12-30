import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {runStarfield2VrAttendedFirstRun as run} from './windows/starfield2vr-attended-first-run.mjs';

// The mock identity/effect adapter lives only in this test. No native signer,
// commissioning state, filesystem access, save or game process is created.
const fixture=()=>{
 const a={scope:'starfield2vr-attended-playtest-v1',verdict:'REVIEWED_ONE_ATTENDED_RUN',
  attemptId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',uiChallenge:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  expiresAt:Date.now()+30000,hostId:'test-only',userSessionId:3,sourceTree:'e'.repeat(40),packageSha256:'a'.repeat(64),
  gameSha256:'b'.repeat(64),previousReceiptSha256:'c'.repeat(64),observerReceiptSha256:'d'.repeat(64),observerDllSha256:'a'.repeat(64),
  policy:{saveHandling:'OPERATOR_ONLY',steamCloud:'UNCHANGED_NORMAL_BEHAVIOR',allowUnattended:false}};
 const files=[{role:'injection-proxy',sha256:'e'.repeat(64)},{role:'openxr-loader',sha256:'f'.repeat(64)}];
 const grant={...a,state:'CONSUMED_EXACTLY_ONCE',admissionSha256:'f'.repeat(64),launchToken:'cccccccc-cccc-4ccc-8ccc-cccccccccccc'};
 const tx={...a,state:'COMMITTED',transactionId:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',provider:'starfield2vr',before:files};
 const proc={attemptId:a.attemptId,launchToken:grant.launchToken,exeSha256:a.gameSha256,pid:321,
  bornFiletime100ns:'1000',exitFiletime100ns:'1010',exitCode:0};
 const trace=Buffer.from(['observer_ready','session_created','end_frame','session_destroyed'].map((event,i)=>JSON.stringify({
   event,schemaVersion:'stephanos.openxr-visual-telemetry.v1',launchSessionId:grant.launchToken,gameId:'starfield',pid:proc.pid,
   processBornFiletime100ns:proc.bornFiletime100ns,droppedLogRows:0,witnessReturnedQpc:String(10+i),
   witnessUtcFiletime100ns:String(1001+i),sessionSerial:1,frame:1,result:0,projectionViews:2,
   visualFrameState:'SUBMISSION_PRESENT_PIXELS_UNOBSERVED'
 })).join('\n')+'\n');
 const effects=[];let consumed=false;
 const h={
  async readReviewedTrial(){return a},
  async readExactEstate(){return {...a,provider:'mutar-openxr',files}},
  async takeNativeButtonPress(){return {...a,origin:'NATIVE_BUTTON_FOUR',foreground:true,localInteractive:true}},
  async consumeReviewedTrial(){if(consumed) return null; consumed=true;return grant},
  async applyVerifiedSlot(){effects.push('slot');return tx},
  async launchForOperator(){effects.push('launch');return {process:proc,trace}},
  async restoreVerifiedSlot(){effects.push('restore');return {...tx,state:'ROLLED_BACK',restoredProvider:'mutar-openxr',launchAllowed:false,files}},
  async readRestoredSlot(){return {...tx,provider:'mutar-openxr',files}}
 };
 return {a,h,effects,proc,trace,tx,files,grant};
};
test('production default refuses before any write',async()=>assert.equal((await run()).reason,'REVIEWED_ATTENDED_HOST_NOT_COMMISSIONED'));
test('exact mocked attended run consumes once, restores, and grants no launch or headset proof',async()=>{
 const {h,effects}=fixture(); const x=await run(h);
 assert.equal(x.state,'ATTENDED_RUN_EXIT_AND_MUTAR_RESTORE_VERIFIED');assert.equal(x.launchAllowed,false);
 assert.equal(x.headsetAcceptance,'NOT_INFERRED');assert.equal(x.saveHandling,'OPERATOR_ONLY');
 assert.equal((await run(h)).reason,'ATTENDED_TRIAL_NOT_CONSUMED');assert.deepEqual(effects,['slot','launch','restore']);
});
for(const [name,modify,reason] of [
 ['unattended scope',({a})=>a.scope='title-screen-only','ATTENDED_TRIAL_NOT_ADMITTED'],
 ['expired approval',({a})=>a.expiresAt=Date.now()-1,'ATTENDED_TRIAL_NOT_ADMITTED'],
 ['flag instead of native date/press',({h})=>h.takeNativeButtonPress=async()=>({approved:true}),'ATTENDED_NATIVE_PRESS_DENIED'],
 ['foreign user session',({a,h})=>h.takeNativeButtonPress=async()=>({...a,userSessionId:4,foreground:true,localInteractive:true,origin:'NATIVE_BUTTON_FOUR'}),'ATTENDED_NATIVE_PRESS_DENIED'],
 ['different baseline',({a,h,files})=>h.readExactEstate=async()=>({...a,previousReceiptSha256:'1'.repeat(64),provider:'mutar-openxr',files}),'EXACT_PREVIOUS_PROVIDER_NOT_OBSERVED']
]) test(name,async()=>{const f=fixture();modify(f);assert.equal((await run(f.h)).reason,reason);assert.deepEqual(f.effects,[]);});
test('foreign process does not authorize restore',async()=>{
 const f=fixture();f.proc.pid=993;assert.equal((await run(f.h)).reason,'ATTENDED_GAME_EXIT_UNPROVEN');
 assert.deepEqual(f.effects,['slot','launch']);
});
test('missing XR release keeps the existing slot held',async()=>{
 const f=fixture();f.h.launchForOperator=async()=>({process:f.proc,trace:f.trace.subarray(0,f.trace.lastIndexOf(10,f.trace.length-2)+1)});
 assert.equal((await run(f.h)).reason,'ATTENDED_GAME_EXIT_UNPROVEN');
 assert.deepEqual(f.effects,['slot']);
});
test('unverified restored bytes never claim completion',async()=>{
 const f=fixture();f.h.readRestoredSlot=async()=>({...f.tx,provider:'mutar-openxr',files:[]});
 assert.equal((await run(f.h)).reason,'ATTENDED_RESTORE_READBACK_MISMATCH');assert.deepEqual(f.effects,['slot','launch','restore']);
});

test('change during the attended click cannot replace the rollback preimage',async()=>{
 const f=fixture();let count=0;
 f.h.readExactEstate=async()=>({...f.a,provider:'mutar-openxr',files:++count===1?f.files:[]});
 assert.equal((await run(f.h)).reason,'EXACT_PREVIOUS_PROVIDER_CHANGED');
 assert.deepEqual(f.effects,[]);
});

test('actual fourth splash callback reaches attended correlation only through local native host seam', {skip:process.platform!=='win32'}, t=>{
 const cwd=mkdtempSync(path.join(os.tmpdir(),'starfield-fourth-handler-test-'));
 t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const script=path.join(cwd,'attended-mock.mjs');
 const mod=new URL('./windows/starfield2vr-attended-first-run.mjs',import.meta.url).href;
 writeFileSync(script,"import {runStarfield2VrAttendedFirstRun as run} from "+JSON.stringify(mod)+";\n"+
  "const mock = ("+fixture.toString()+")(); const result=await run(mock.h); console.log(JSON.stringify({effects:mock.effects,result}));\n");
 const pwsh=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const p=(name)=>fileURLToPath(new URL('./windows/'+name,import.meta.url));
 const env={...process.env};delete env.PSModulePath;
 const r=spawnSync(pwsh,['-NoProfile','-NonInteractive','-File',p('Test-Starfield2VrAttendedFourthCard.ps1'),
   '-SplashSource',p('launch-starfield-vr-with-splash.ps1'),'-NodePath',process.execPath,'-FixturePath',script],
   {env,encoding:'utf8',windowsHide:true,timeout:15000});
 assert.equal(r.status,0,r.error?.message||r.stderr||r.stdout);
 assert.match(r.stdout,/PASS: real fourth callback/);
});
test('attended long gameplay sequence extends over title cap and across chunk boundaries',async()=>{
 const f=fixture();
 const [ready,created,first,destroy]=f.trace.toString('utf8').trim().split('\n').map(JSON.parse);
 const rows=[ready,created,...Array.from({length:12001},(_,i)=>({...first,frame:i+1})),destroy];
 const bytes=Buffer.from(rows.map(x=>JSON.stringify(x)).join('\n')+'\n');
 assert.ok(bytes.length>2*1024*1024);
 f.h.launchForOperator=async()=>({process:f.proc,traceStream:(async function*(){
   for(let i=0;i<bytes.length;i+=32749) yield bytes.subarray(i,i+32749);
 })()});
 const got=await run(f.h);
 assert.equal(got.state,'ATTENDED_RUN_EXIT_AND_MUTAR_RESTORE_VERIFIED');
 assert.equal(got.telemetry,'SESSION_TRACE_VERIFIED');
});
test('attended missing frame cannot be presented as continuous gameplay evidence',async()=>{
 const f=fixture(); f.trace=Buffer.from(f.trace.toString().replace('"event":"end_frame"', '"event":"end_frame"').replace(/("event":"end_frame"[^\n]+)"frame":1/, '$1"frame":2'));
 f.h.launchForOperator=async()=>({process:f.proc,trace:f.trace});
 assert.equal((await run(f.h)).reason,'ATTENDED_GAME_EXIT_UNPROVEN');assert.deepEqual(f.effects,['slot']);
});
test('independent exact native exit/XR custody can restore despite telemetry loss but not claim gameplay evidence',async()=>{
 const f=fixture();f.h.launchForOperator=async()=>({process:f.proc,trace:Buffer.from('torn trace')});
 const auth={...f.proc,...f.grant,...f.tx,receiptSha256:'d'.repeat(64),
   state:'VERIFIED_EXACT_NATIVE_EXIT_RESTORE_ONLY',cleanRetainedHandleExit:true,xrCustodyReleased:true,launchAllowed:false};
 f.h.readPostExitRestoreAuthority=async()=>auth;
 const got=await run(f.h);
 assert.equal(got.state,'ATTENDED_RUN_EXIT_AND_MUTAR_RESTORE_VERIFIED');
 assert.equal(got.telemetry,'INCOMPLETE_NOT_INFERRED');assert.deepEqual(f.effects,['slot','restore']);
});
test('restore-only authority cannot cover another transaction or unproven XR custody',async()=>{
 const f=fixture();f.h.launchForOperator=async()=>({process:f.proc,trace:Buffer.from('torn trace')});
 f.h.readPostExitRestoreAuthority=async()=>({...f.proc,...f.grant,...f.tx,
   transactionId:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
   state:'VERIFIED_EXACT_NATIVE_EXIT_RESTORE_ONLY',cleanRetainedHandleExit:true,xrCustodyReleased:false,launchAllowed:false,
   receiptSha256:'d'.repeat(64)});
 assert.equal((await run(f.h)).reason,'ATTENDED_GAME_EXIT_UNPROVEN');assert.deepEqual(f.effects,['slot']);
});

test('learning is derived only from the same attended run and independent receipt, not a MutaR/latest log',async()=>{
 const trial=()=>{
  const f=fixture(); const profileSha256='9'.repeat(64),receiptSha256='8'.repeat(64);
  f.a.profileSha256=profileSha256;f.grant.profileSha256=profileSha256;f.tx.profileSha256=profileSha256;
  f.h.launchForOperator=async()=>({process:f.proc,trace:f.trace,profileSha256});
  f.h.restoreVerifiedSlot=async()=>({...f.tx,state:'ROLLED_BACK',restoredProvider:'mutar-openxr',launchAllowed:false,files:f.files,receiptSha256});
  f.h.readRestoredSlot=async()=>({...f.tx,provider:'mutar-openxr',files:f.files,receiptSha256});
  return f;
 };
 const proven=await run(trial().h);
 assert.equal(proven.learning.state,'EXACT_ATTENDED_RUN_EVIDENCE');
 assert.equal(proven.learning.pixels,'UNOBSERVED');
 assert.equal(proven.learning.wearerFeedback,'NOT_COLLECTED');
 assert.equal(proven.learning.firstStereoQpc,'12');
 assert.equal(proven.learning.lastStereoQpc,'12');
 assert.equal(proven.learning.stereoSubmissions,1);
 assert.match(proven.learning.traceSha256,/^[a-f0-9]{64}$/);
 const stale=trial(); const old=stale.h.readRestoredSlot;
 stale.h.readRestoredSlot=async()=>({...await old(),receiptSha256:'6'.repeat(64)});
 assert.equal((await run(stale.h)).learning.state,'EXACT_ATTENDED_LEARNING_EVIDENCE_UNAVAILABLE');
 const foreign=trial();
 foreign.h.launchForOperator=async()=>({process:foreign.proc,trace:foreign.trace,profileSha256:'2'.repeat(64)});
 assert.equal((await run(foreign.h)).learning.state,'EXACT_ATTENDED_LEARNING_EVIDENCE_UNAVAILABLE');
 const unrelated=trial();
 unrelated.h.launchForOperator=async()=>({process:unrelated.proc,trace:Buffer.from(unrelated.trace.toString().replaceAll(unrelated.grant.launchToken,'old-mutar-run')),profileSha256:unrelated.a.profileSha256});
 const refused=await run(unrelated.h);
 assert.equal(refused.learning,undefined);
 assert.equal(refused.reason,'ATTENDED_GAME_EXIT_UNPROVEN');
});

import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
test('splash initializes idle state before constructing the attended card',()=>{
 const source=readFileSync(new URL('./windows/launch-starfield-vr-with-splash.ps1',import.meta.url),'utf8');
 const init=source.indexOf('$processState = [pscustomobject]@{');
 const card=source.indexOf('Enabled = (Test-Starfield2VrFourthCardUiEnabled)');
 assert.ok(init>=0 && init<card);
 assert.match(source.slice(init,card),/ProviderBusy = \$false/);
 assert.equal(source.lastIndexOf('$processState = [pscustomobject]@{'),init);
});
for (const size of [128, 48000, 0]) test('framed worker distinguishes trace budget from malformed data '+size,{timeout:15000},async()=>{
 const f=fixture();
 const child=spawn(process.execPath,[fileURLToPath(new URL('./windows/starfield2vr-attended-composition-worker.mjs',import.meta.url))]);
 const exit=new Promise(resolve=>child.once('exit',resolve));
 const id='a'.repeat(32);
 function send(frame){
  const body=Buffer.from(JSON.stringify(frame)), header=Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  child.stdin.write(Buffer.concat([header,body]));
 }
 const [ready,created,first]=f.trace.toString().trim().split('\n').map(JSON.parse);
 let pending=JSON.stringify(ready)+'\n'+JSON.stringify(created)+'\n', frame=0, chunks=0;
 f.h.nextTraceChunk=()=>{
  chunks++;
  if (!size) return '!!!';
  while(pending.length<size) pending+=JSON.stringify({...first,frame:++frame})+'\n';
  const part=pending.slice(0,size);
  pending=pending.slice(size);
  return Buffer.from(part).toString('base64');
 };
 f.h.launchForOperator=()=>({process:f.proc,nativeTraceAvailable:true});
 f.h.readPostExitRestoreAuthority=()=>({...f.proc,...f.grant,...f.tx,receiptSha256:'d'.repeat(64),
   state:'VERIFIED_EXACT_NATIVE_EXIT_RESTORE_ONLY',cleanRetainedHandleExit:true,xrCustodyReleased:true,launchAllowed:false});
 let buffer=Buffer.alloc(0), result;
 try {
  send({type:'start',version:1,id});
  for await(const part of child.stdout){
   buffer=Buffer.concat([buffer,part]);
   if(buffer.length<4 || buffer.length<4+buffer.readUInt32LE())continue;
   const row=JSON.parse(buffer.subarray(4));buffer=Buffer.alloc(0);
   if(row.type==='done'){result=row.result;break;}
   send({type:'answer',id,seq:row.seq,value:await f.h[row.port](...row.args)});
  }
  assert.equal(await exit,size?0:2);
  assert.equal(chunks,size===128?512:size?350:1);
  assert.deepEqual(f.effects,size?['slot','restore']:['slot']);
  if(size)assert.equal(result.telemetry,'INCOMPLETE_NOT_INFERRED');
 }finally{child.kill();}
});
