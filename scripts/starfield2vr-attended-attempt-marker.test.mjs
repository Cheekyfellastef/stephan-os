import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,realpath,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {readAttendedAttemptMarker,reserveAttendedAttemptMarker} from './windows/starfield2vr-attended-attempt-marker.mjs';

const launch=promisify(execFile);
const binding={scope:'starfield2vr-attended-playtest-v1',provider:'starfield2vr',
  attemptId:'00000000-0000-4000-8000-000000000001',launchToken:'00000000-0000-4000-8000-000000000002',
  hostId:'isolated-only',userSessionId:1,sourceTree:'a'.repeat(40)};
for(const k of ['profile','package','game','previousReceipt','observerReceipt','observerDll','admission']) binding[k+'Sha256']='b'.repeat(64);
const markerModule=new URL('./windows/starfield2vr-attended-attempt-marker.mjs',import.meta.url).href;
const slotModule=new URL('./starfield-vr-provider-slot.mjs',import.meta.url).href;
const worker=`
 const {reserveAttendedAttemptMarker}=await import(${JSON.stringify(markerModule)});
 const {withProviderSlotLock}=await import(${JSON.stringify(slotModule)});
 const [root,binding,lock]=process.argv.slice(1);
 const invoke=()=>reserveAttendedAttemptMarker(root,JSON.parse(binding));
 let result;
 if(lock==='yes') {
  for(let i=0;i<20;i++) try {result=await withProviderSlotLock(root,invoke);break;}
   catch(e){ if(e.message!=='provider-slot-busy')throw e; await new Promise(r=>setTimeout(r,20)); }
 } else result=await invoke();
 console.log(JSON.stringify(result));
`;
const child=async (root,b,lock='no')=>JSON.parse((await launch(process.execPath,['--input-type=module','--eval',worker,'--',root,JSON.stringify(b),lock])).stdout);
const temp=async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'attended-attempt-temp-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 return realpath(root);
};
for(const lock of ['no','yes']) test('two real processes race '+(lock==='yes'?'with canonical native mutex':'the create-new marker'),async t=>{
 const root=await temp(t);
 const results=await Promise.all([child(root,binding,lock),child(root,binding,lock)]);
 assert.deepEqual(results.map(x=>x.state).sort(),['MARKER_NEW_AND_SYNCED','REFUSED']);
 assert.ok(results.every(r=>r.launchAllowed===false));
 const replay=await child(root,binding,lock);
 assert.equal(replay.reason,'attended-attempt-already-marked');
 assert.equal((await readAttendedAttemptMarker(root,binding)).state,'EXACT_ATTEMPT_RESTORE_READBACK_ONLY');
 const changed={...binding,previousReceiptSha256:'d'.repeat(64)};
 assert.equal((await child(root,changed,lock)).reason,'attended-attempt-already-marked');
 assert.equal((await readAttendedAttemptMarker(root,changed)).state,'REFUSED');
});
test('interrupted create-new and damaged deliveries remain tombstones, not forged readback',async t=>{
 const root=await temp(t), dir=path.join(root,'starfield2vr-attended-consumed');
 await mkdir(dir);
 const file=path.join(dir,binding.attemptId+'.json');
 for(const bytes of ['','{"truncated":','not a receipt']) {
  await writeFile(file,bytes);
  assert.equal((await reserveAttendedAttemptMarker(root,binding)).reason,'attended-attempt-already-marked');
  assert.equal((await readAttendedAttemptMarker(root,binding)).state,'REFUSED');
  assert.equal(await readFile(file,'utf8'),bytes);
 }
});
