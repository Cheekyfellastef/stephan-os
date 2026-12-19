import {createHash, createPublicKey, verify} from 'node:crypto';

const scope = 'starfield2vr-attended-playtest-v1';
const policy = 'step-1904-attended-provider-slot-v1';
const h = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const id = s => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
const time = x => Number.isSafeInteger(x) && x > 0;
const ticks = x => typeof x === 'string' && /^[1-9][0-9]{0,18}$/.test(x) && BigInt(x) <= 9223372036854775807n;
const validImage = (p,i) => h(p) || (i === 1 && p === null);
const files = p => Array.isArray(p) && p.length === 2 && validImage(p[0],0) && validImage(p[1],1);
const eqFiles = (x,y) => files(x) && files(y) && x.every((v,i)=>v===y[i]);
const same = (a,b,keys) => !!a && !!b && keys.every(k=>a[k]===b[k]);
const sorted = (x,y) => Object.keys(x).sort().join(',') === [...y].sort().join(',');
const core = ['scope','action','attemptId','transactionId','launchToken','admissionSha256','gameSha256',
 'previousReceiptSha256','packageSha256','hostId','userSessionId','issuedAt','expiresAt','before','after'];
const exitKeys = ['pid','bornFiletime100ns','exitFiletime100ns','xrReleasedFiletime100ns','exitCode','xrCustodyReleased','launchAllowed','committedReceiptSha256'];
const identity = ['scope','attemptId','transactionId','launchToken','admissionSha256','gameSha256',
 'previousReceiptSha256','packageSha256','hostId','userSessionId'];

// Internal serialization only. No private key, signing function, CLI or issuer.
// Use the existing reviewed host's pinned public key and exact locked readbacks.
const message = payload => Buffer.from(JSON.stringify([policy,
 ...core.map(k=>payload[k]), ...(payload.action==='restore' ? exitKeys.map(k=>payload[k]) : [])]),'utf8');

export function createAttendedSlotAdmissionVerifier({authoritySpki, authoritySpkiSha256}={}) {
 if (!Buffer.isBuffer(authoritySpki) || authoritySpki.length > 128 || !h(authoritySpkiSha256) ||
     createHash('sha256').update(authoritySpki).digest('hex') !== authoritySpkiSha256) {
   throw new Error('attended-slot-unregistered-authority');
 }
 const issuer = createPublicKey({key:Buffer.from(authoritySpki),format:'der',type:'spki'});
 if (issuer.asymmetricKeyType!=='ed25519') throw new Error('attended-slot-wrong-authority-key');
 return function check({receipt, binding, live, now=Date.now()}={}) {
   const no = (reason)=>Object.freeze({ok:false,reason,launchAllowed:false});
   const p=receipt?.payload,s=receipt?.signature;
   if (!p || typeof p !== 'object' || !['apply','restore'].includes(p.action) || p.scope!==scope ||
       !sorted(p,p.action==='restore' ? core.concat(exitKeys) : core) ||
       typeof s!=='string' || !/^[A-Za-z0-9_-]{86}$/.test(s) ||
       !same(p,binding,identity) || !id(p.attemptId) || !id(p.transactionId) || !id(p.launchToken) ||
       new Set([p.attemptId,p.transactionId,p.launchToken]).size!==3 ||
       ![p.admissionSha256,p.gameSha256,p.previousReceiptSha256,p.packageSha256].every(h) ||
       typeof p.hostId !== 'string' || !/^[A-Za-z0-9._:-]{1,100}$/.test(p.hostId) ||
       !time(p.userSessionId) || !time(p.issuedAt) || !time(p.expiresAt) || !time(now) ||
       p.issuedAt>now || p.expiresAt<=now || p.expiresAt-p.issuedAt>120000 ||
       !eqFiles(p.before,binding?.before) || !eqFiles(p.after,binding?.after)) return no('INVALID_EXACT_BINDING');
   const signature=Buffer.from(s,'base64url');
   if (signature.length!==64 || signature.toString('base64url')!==s ||
       !verify(null,message(p),issuer,signature)) return no('INVALID_AUTHORITY_SIGNATURE');
   if (live?.gameSha256!==p.gameSha256 || live.transactionId!==p.transactionId) return no('LIVE_IDENTITY_CHANGED');
   if (p.action==='apply') {
     if (binding.admissionState!=='CONSUMED_EXACTLY_ONCE'|| !time(binding.launchExpiresAt)||binding.launchExpiresAt<=now ||
         live.state!=='PREPARED'||live.provider!=='mutar-openxr'||live.receiptSha256!==p.previousReceiptSha256 ||
         !eqFiles(live.files,p.before)) return no('LIVE_PREIMAGE_NOT_VERIFIED');
   } else {
     const admittedImage = live.state==='COMMITTED' ? eqFiles(live.files,p.after) :
       live.state==='RESTORING' && Array.isArray(live.files) && files(live.files.map((hash,i)=>hash===null ? p.before[i] : hash)) &&
       live.files.length===2 && live.files.every((hash,i)=>[null,p.before[i],p.after[i]].includes(hash));
     if (!admittedImage||live.provider!=='starfield2vr'|| !h(p.committedReceiptSha256)||
         live.committedReceiptSha256!==p.committedReceiptSha256||
         !same(p,live.process,['pid','bornFiletime100ns','exitFiletime100ns','exitCode']) ||
         !time(p.pid) || !ticks(p.bornFiletime100ns)||!ticks(p.exitFiletime100ns)||!ticks(p.xrReleasedFiletime100ns) ||
         BigInt(p.exitFiletime100ns)<=BigInt(p.bornFiletime100ns) ||
         BigInt(p.xrReleasedFiletime100ns)<BigInt(p.bornFiletime100ns) ||
         p.exitCode!==0||p.xrCustodyReleased!==true||p.launchAllowed!==false) return no('LIVE_EXIT_OR_XR_RELEASE_NOT_VERIFIED');
   }
   return Object.freeze({ok:true,scope,action:p.action,attemptId:p.attemptId,
      transactionId:p.transactionId,launchAllowed:false});
 };
}
