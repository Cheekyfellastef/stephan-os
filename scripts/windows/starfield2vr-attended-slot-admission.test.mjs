import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {createAttendedSlotAdmissionVerifier as make} from './starfield2vr-attended-slot-admission.mjs';

const k=generateKeyPairSync('ed25519');
const der=k.publicKey.export({format:'der',type:'spki'});
const pin=createHash('sha256').update(der).digest('hex');
const check=make({authoritySpki:der,authoritySpkiSha256:pin});
const a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64),d='d'.repeat(64);
const fields=['scope','action','attemptId','transactionId','launchToken','admissionSha256','gameSha256',
'previousReceiptSha256','packageSha256','hostId','userSessionId','issuedAt','expiresAt','before','after'];
const exit=['pid','bornFiletime100ns','exitFiletime100ns','xrReleasedFiletime100ns','exitCode','xrCustodyReleased','launchAllowed','committedReceiptSha256'];
function receipt(p,key=k.privateKey){
 const order=[...fields,...(p.action==='restore'?exit:[])];
 const bytes=Buffer.from(JSON.stringify(['step-1904-attended-provider-slot-v1',...order.map(i=>p[i])]));
 return {payload:p,signature:sign(null,bytes,key).toString('base64url')};
}
function fixture(action='apply'){
 const restore=action==='restore';
 const p={scope:'starfield2vr-attended-playtest-v1',action,
 attemptId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 transactionId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
 launchToken:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
 admissionSha256:a,gameSha256:b,previousReceiptSha256:c,packageSha256:d,
 hostId:'internal-test',userSessionId:4,issuedAt:1000,expiresAt:2010,
 before:[a,null],after:[b,c]};
 const proc={pid:311,bornFiletime100ns:'134000000000000001',exitFiletime100ns:'134000000000000010',exitCode:0};
 if(restore) Object.assign(p,proc,{xrReleasedFiletime100ns:'134000000000000008',xrCustodyReleased:true,launchAllowed:false,committedReceiptSha256:c});
 return {receipt:receipt(p),binding:{...p,admissionState:'CONSUMED_EXACTLY_ONCE',launchExpiresAt:restore?900:1999},
 live:{gameSha256:b,transactionId:p.transactionId,state:restore?'COMMITTED':'PREPARED',provider:restore?'starfield2vr':'mutar-openxr',
 receiptSha256:c,committedReceiptSha256:c,files:restore?p.after:p.before,process:proc},now:1100};
}
test('refuse unregistered issuer digest',()=>assert.throws(()=>make({authoritySpki:der,authoritySpkiSha256:d}),/unregistered/));
test('admit exact signed apply, independently deny launch authority',()=>{const r=check(fixture()); assert.equal(r.ok,true); assert.equal(r.launchAllowed,false);});
test('restore bound to exact process after launch permission expires',()=>{ const r=check(fixture('restore')); assert.equal(r.ok,true);assert.equal(r.action,'restore');assert.equal(r.launchAllowed,false);});
for(const [name, mutate] of [
 ['foreign signature',x=>x.receipt=receipt(x.receipt.payload,generateKeyPairSync('ed25519').privateKey)],
 ['signature vs mutation',x=>x.receipt.payload.expiresAt=2011],
 ['wrong target',x=>x.live.transactionId='other'],
 ['changed MutaR image',x=>x.live.files=[b,null]],
 ['missing consumed approval',x=>delete x.binding.admissionState],
 ['expired launch approval on apply',x=>x.binding.launchExpiresAt=1000],
 ['expired receipt',x=>x.now=2010],
 ['unbound optional flags',x=>x.receipt=receipt({...x.receipt.payload,force:true})],
 ['other provider',x=>x.live.provider='vorpx'],
 ['wrong game digest',x=>x.live.gameSha256=a]
]) test(name,()=>{let x=fixture(); mutate(x);assert.equal(check(x).ok,false)});
for(const [name, mutate] of [
 ['wrong exited PID',x=>x.live.process.pid++],
 ['candidate changed',x=>x.live.files=[c,b]],
 ['incomplete XR release',x=>x.receipt=receipt({...x.receipt.payload,xrCustodyReleased:false})],
 ['release from a different instance',x=>x.receipt=receipt({...x.receipt.payload,xrReleasedFiletime100ns:'134000000000000000'})],
 ['restore receipt cannot authorise launch',x=>x.receipt=receipt({...x.receipt.payload,launchAllowed:true})]
]) test(name,()=>{let x=fixture('restore'); mutate(x);assert.equal(check(x).ok,false)});
