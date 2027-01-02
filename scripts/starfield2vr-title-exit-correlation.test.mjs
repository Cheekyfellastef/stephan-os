import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateTitleExit as go,evaluateTitleRestoration as finish} from './windows/starfield2vr-title-exit-correlation.mjs';
const a={attemptId:'test',slotTransactionId:'11111111-2222-3333-4444-555555555555',launchToken:'aaaaaaaa-2222-3333-4444-555555555555',admissionSha256:'c'.repeat(64),exeSha256:'d'.repeat(64)};
const p={attemptId:a.attemptId,launchToken:a.launchToken,exeSha256:a.exeSha256,pid:44,bornFiletime100ns:'100000000000000000',exitFiletime100ns:'100000000000000010',exitCode:0};
const mk=(event,n,x={})=>({event,schemaVersion:'stephanos.openxr-visual-telemetry.v1',launchSessionId:a.launchToken,gameId:'starfield',pid:p.pid,processBornFiletime100ns:p.bornFiletime100ns,droppedLogRows:0,witnessReturnedQpc:String(n+10),witnessUtcFiletime100ns:String(100000000000000000n+BigInt(n)),result:0,...x});
const rows=()=>[mk('observer_ready',1),mk('session_created',2,{sessionSerial:1}),mk('end_frame',3,{sessionSerial:1,projectionViews:2,visualFrameState:'SUBMISSION_PRESENT_PIXELS_UNOBSERVED'}),mk('session_created',4,{sessionSerial:2}),mk('session_destroyed',5,{sessionSerial:1}),mk('session_destroyed',6,{sessionSerial:2})];
const bytes=rs=>Buffer.from(rs.map(x=>JSON.stringify(x)).join('\n')+'\n');
const hold=(v)=>assert.equal(v.state,'HOLD_SLOT');
test('only exact transaction with both sessions released',()=>assert.equal(go(a,p,bytes(rows())).transactionId,a.slotTransactionId));
for(const [key,value] of [['attemptId','foreign'],['pid',45],['bornFiletime100ns','99999999999999999'],['exitCode',4],['launchToken',a.slotTransactionId]])
 test('process '+key,()=>hold(go(a,{...p,[key]:value},bytes(rows()))));
for(const [key,value] of [['sessionSerial',3],['droppedLogRows',1],['witnessUtcFiletime100ns','100000000000000011'],['witnessReturnedQpc','11'],['launchSessionId',a.slotTransactionId]])
 test('observer '+key,()=>hold(go(a,p,bytes(rows().map((x,i)=>i===5?{...x,[key]:value}:x)))));
for(const idx of [1,2,5]) test('missing event index '+idx,()=>hold(go(a,p,bytes(rows().filter((_,i)=>i!==idx)))));
test('separate final matching rollback and readback',()=>{
 const pre=go(a,p,bytes(rows()));
 const result={ok:true,verdict:'STARFIELD_VR_PROVIDER_SLOT_RESTORED',provider:'starfield2vr',launchAllowed:false,transactionId:a.slotTransactionId};
 const current={schemaVersion:'stephanos.starfield-vr-provider-slot-receipt.v1',verdict:result.verdict,provider:result.provider,scope:'title-screen-only',titleAdmissionSha256:a.admissionSha256,transaction:{id:a.slotTransactionId,state:'ROLLED_BACK'},applied:true,launchAllowed:false};
 hold(finish(pre,result,null));hold(finish(pre,{...result,transactionId:a.launchToken},current));hold(finish(pre,result,{...current,transaction:{...current.transaction,state:'COMMITTED'}}));
 assert.equal(finish(pre,result,current).state,'EXACT_RESTORATION_READBACK_MATCH');
});
