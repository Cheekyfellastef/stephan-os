// Private child of ReviewerReleaseServiceV1.cs. No sockets, arguments or
// caller-selected paths. Inputs belong to the protected commissioning owner.
import { createHash, createPrivateKey, createPublicKey, webcrypto } from 'node:crypto';
import { closeSync, fsyncSync, lstatSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { runFirstReleaseSignerV1, requireHumanReleaseProfileV1 } from './sovereign-reviewer-first-commissioning.mjs';

const root=String.raw`C:\Program Files\Stephanos\FirstReleaseSignerV1`;
const input=root+'\\input\\';
const claim=root+'\\state\\first-release.claim';
const hash=value=>createHash('sha256').update(value).digest('hex');
function requireTrue(ok){ if(!ok)throw Error('SERVICE_POLICY_HOLD'); }
function read(name,max){
  const path=input+name;
  const stat=lstatSync(path);
  requireTrue(stat.isFile() && stat.nlink===1 && stat.size>0 && stat.size<=max);
  const data=readFileSync(path);
  requireTrue(data.length===stat.size);
  return data;
}
const json=(name,max)=>JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(read(name,max)));
export function checkServicePermitV1(policy,snapshot,identity){
  const {approvedPackage:p,sid,evidence,gate,wrapper}=snapshot;
  requireTrue(policy.schema==='stephanos.first-release-permit.v1' &&
    policy.decision==='APPROVE_FIRST_INSTALL_ONLY' && policy.revoked===false &&
    policy.servicePrincipalSha256===hash(identity) && policy.reviewerSid===sid && sid!==identity &&
    policy.sourceHead===p.sourceHead && policy.sourceTree===p.sourceTree &&
    policy.wrapperSha256===hash(wrapper) && policy.gateSha256===hash(gate) &&
    policy.qualificationSha256===hash(evidence) && policy.operatorApprovalRef===p.operatorApprovalRef &&
    policy.expiresAtUtc===p.expiresAtUtc && Date.parse(policy.expiresAtUtc)>Date.now() &&
    Date.parse(policy.expiresAtUtc)<=Date.now()+3600000 &&
    /^[0-9a-f]{64}$/.test(policy.statementSha256));
  return policy;
}
async function main(){
  requireTrue(process.platform==='win32' && process.argv.length===2 &&
    process.argv[1]===root+'\\scripts\\reviewer-release-service.mjs' && process.cwd()===root);
  requireHumanReleaseProfileV1();
  const data=readFileSync(0);
  try {
    const end=data.indexOf(10), second=data.indexOf(10,end+1);
    requireTrue(end>0 && second>end && data.length<256);
    const mode=data.subarray(0,end).toString().trim();
    const identity=data.subarray(end+1,second).toString().trim();
    requireTrue(/^S-1-5-80-(?:[0-9]{1,10}-){4}[0-9]{1,10}$/.test(identity));
    const key=data.subarray(second+1);
    if(mode==='PROVISION'){
      requireTrue(key.length===48);
      const privateKey=createPrivateKey({key,type:'pkcs8',format:'der'});
      requireTrue(privateKey.asymmetricKeyType==='ed25519');
      writeFileSync(1,createPublicKey(privateKey).export({type:'spki',format:'der'}));
      return;
    }
    requireTrue(mode==='COUNTERSIGN' && key.length===48);
    const take=()=>{
      const {observations,approvedPackage,sid}=json('snapshot.json',4194304);
      requireTrue(approvedPackage.sourceHead===read('main.txt',40).toString('utf8') &&
        Math.floor(Date.parse(approvedPackage.expiresAtUtc)/1000).toString()===read('expiry.txt',10).toString('utf8'));
      return {observations,approvedPackage,sid,evidence:read('qualification.bin',1048576),
        gate:read('confirm-sovereign-reviewer-first-install.ps1',65536),wrapper:read('package.ps1',16777216)};
    };
    const snapshot=take();
    const original=hash(JSON.stringify(snapshot));
    const live=()=>{
      const fresh=take();
      requireTrue(hash(JSON.stringify(fresh))===original);
      return checkServicePermitV1(json('permit.json',8192),fresh,identity);
    };
    const host={
      readIndependentSnapshot:()=>snapshot,
      readPermit:live,
      protectedSigningHandle:()=>webcrypto.subtle.importKey('pkcs8',key,'Ed25519',false,['sign']),
      reserveOnce:(purpose,binding)=>{
        requireTrue(purpose==='REVIEWER_FIRST_INSTALL_V1' && binding===live().statementSha256);
        const fd=openSync(claim,'wx');
        try{writeFileSync(fd,binding);fsyncSync(fd);}finally{closeSync(fd);}
        return true;
      }
    };
    const result=await runFirstReleaseSignerV1(host,read('operator.sig',88).toString('utf8'));
    requireTrue(live().statementSha256===result.statementSha256);
    writeFileSync(1,Buffer.from(result.independent,'base64'));
  }finally{data.fill(0);}
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  main().catch(()=>{process.exitCode=1;});
}
