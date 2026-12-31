// Local commissioning coordinator for the existing #1574 custodian. No trigger,
// remote command, credential, registry writer, or alternative approval path.
import { readFileSync, lstatSync } from 'node:fs';
import { types } from 'node:util';
import { createHash, createPublicKey, verify, webcrypto } from 'node:crypto';
import { validateIndependentReviewArtifact } from '../shared/agents/operatorMergeReviewArtifactV1.mjs';
import { preflight } from './sovereign-reviewer-preflight.mjs';

const repository = 'Cheekyfellastef/stephan-os';
// One exact pair, never an opt-in for future changes or the consumer PR.
const targets = [
  {
    "prNumber": 3779,
    "branch": "codex/reviewer-attended-first-install-1574",
    "sourceHead": "39009cc7aadb6cf9cef2bf5b1337d42c1e32c086",
    "baseSha": "5eafb4abe17fc353cf6ab09c6c6609cd081956ce",
    "requestId": 8130710117,
    "responseId": 8130742935,
    "requestHash": "555aa35d745416cee8a0a8a8d0b50f680c9de8415606c1df94000e629482e15c",
    "responseHash": "dcf09310ff6cacc448fa983f0d58bd5b9c98a87f800018b8b52f35e0edbc84eb",
    "paths": [
      "scripts/sovereign-commander-reviewer-install.mjs",
      "scripts/sovereign-windows-review-calibration-v1.test.mjs",
      "scripts/tests/reviewer-first-install.test.mjs",
      "scripts/windows/confirm-sovereign-reviewer-first-install.ps1"
    ]
  },
  {
    "prNumber": 3780,
    "branch": "codex/1574-independent-specialist-signing-v1",
    "sourceHead": "abfff4fcf9627e5e667bd5e2d0f7c63d715d628d",
    "baseSha": "fdda73a381a4242e62ee03c7181c9c1e713a87bc",
    "requestId": 8131767586,
    "responseId": 8131820505,
    "requestHash": "21333821f81c0dee7cdff918d4f50aaed9a6915dea3c1436568390aa8228e214",
    "responseHash": "c58cb80bf834ee7ed25dcffa6ef51513631593d9c193d7c0a86802083ecc7931",
    "paths": [
      "scripts/windows/install-sovereign-signer-deposit-v1.ps1",
      "shared/agents/fixtures/sovereign-qualified-specialist-fixture-v1.mjs",
      "shared/agents/localReviewCapabilityExamV1.test.mjs",
      "shared/agents/sovereignQualifiedSpecialistReviewV1.mjs",
      "shared/agents/sovereignQualifiedSpecialistReviewV1.test.mjs",
      "shared/agents/sovereignSpecialistAuthorityClosureV1.json",
      "shared/agents/sovereignSpecialistSigningV1.mjs",
      "shared/agents/sovereignWindowsSignerStoreV1.mjs",
      "shared/agents/sovereignWindowsSignerStoreV1.test.mjs"
    ]
  }
];
const digest = data => createHash('sha256').update(data).digest('hex');
const sha = value => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const check = (ok,code) => { if (!ok) throw Error(code); };
const noAuthority = Object.freeze({mergeAuthority:false,installationAuthority:false,
  enrolled:false,qualified:false,operatorApprovalGranted:false,reviewPerformed:false});

// Only the existing authenticated review-artifact owner supplies immutable run
// metadata and bytes. A mutable bot status or a chat approval is not an artifact.
function audit(target, input) {
  const {artifact,run} = input;
  check(run?.headSha===target.sourceHead && run?.baseSha===target.baseSha &&
    run.repository===repository && run.prNumber===target.prNumber &&
    run.conclusion==='success' && sha(run.payloadSha256),'AUDIT_RUN_UNPROVEN');
  const verified=validateIndependentReviewArtifact(artifact,{repository,prNumber:target.prNumber,
    branch:target.branch,expectedHead:target.sourceHead,expectedBaseSha:target.baseSha,
    expectedPayloadSha256:run.payloadSha256,workflowRunId:run.id,workflowRunAttempt:run.attempt});
  check(verified.valid,'INDEPENDENT_ARTIFACT_REQUIRED');
  // Existing protected decisions remain independently mandatory. The pinned
  // advisory comment never substitutes for the authenticated workflow result.
  const comment=observeCommissioningAuditV1(input);
  check(comment.state==='CODEX_SOURCE_COMMENT_MATCHED' && comment.prNumber===target.prNumber,
    'CODEX_AUDIT_SCOPE_UNPROVEN');
  return Object.freeze({prNumber:target.prNumber,sourceHead:target.sourceHead,
    requestId:target.requestId,responseId:comment.responseId,artifactSha256:artifact.payloadSha256});
}

export function inspectFirstCommissioningV1(observations) {
  const blockers=[],audits=[];
  for(const target of targets) {
    const entries=Array.isArray(observations)?observations.filter(x=>x?.prNumber===target.prNumber):[];
    try {
      check(entries.length===1,'SINGLE_AUDIT_REQUIRED');
      audits.push(audit(target,entries[0]));
    } catch (error) {
      const reason=/^[A-Z_]+$/.test(error.message)?error.message:'INVALID_AUDIT';
      blockers.push(target.prNumber+'_'+reason);
    }
  }
  if (!Array.isArray(observations) || observations.length!==targets.length) blockers.push('AUDIT_SET_MISMATCH');
  if (audits.length===2 && audits[0].responseId===audits[1].responseId) blockers.push('REUSED_AUDIT');
  return Object.freeze({state:blockers.length?'HOLD':'SOURCE_AUDITS_CHECKED',
    blockers:Object.freeze(blockers),audits:Object.freeze(audits),...noAuthority});
}

// Build an expiring handoff for a separately qualified exact-main wrapper.
// No public caller gets a claim, an approval, or a qualified.txt file. The
// existing Windows installer retains the durable exclusive first-install.claim.
export function prepareFirstCommissioningV1(observations, approvedPackage) {
  const result=inspectFirstCommissioningV1(observations);
  check(result.state==='SOURCE_AUDITS_CHECKED','AUDITS_INCOMPLETE');
  const {sourceHead,sourceTree,artifactSha256,bytes,qualificationSha256,operatorApprovalRef,
    expiresAtUtc}=approvedPackage;
  check(sha(qualificationSha256) && sha(artifactSha256) &&
    /^https:\/\/github\.com\/Cheekyfellastef\/stephan-os\/issues\/1574#issuecomment-[1-9][0-9]*$/.test(operatorApprovalRef),
    'CUSTODIAN_AND_OPERATOR_REFERENCES_REQUIRED');
  const expiry=Date.parse(expiresAtUtc),now=Date.now();
  check(expiry>now && expiry-now<=3600000 && new Date(expiry).toISOString()===expiresAtUtc,'RELEASE_EXPIRED');
  const probe=preflight(['--expected-main',sourceHead]);
  check(probe.sourceTree===sourceTree && probe.artifactSha256===artifactSha256 && probe.bytes===bytes,
    'REBUILD_MISMATCH');
  const packet=Object.freeze({repository,audits:result.audits,reviewerPreflight:Object.freeze(probe),
    qualificationSha256,operatorApprovalRef,expiresAtUtc});
  const packetSha256=digest(JSON.stringify(packet));
  let used=false;
  return Object.freeze({packet,packetSha256,...noAuthority,takeOnce(){
    check(!used,'HANDOFF_ALREADY_USED');
    used=true;
    const current=preflight(['--expected-main',sourceHead]);
    check(Date.now()<expiry && JSON.stringify(current)===JSON.stringify(probe),'RELEASE_CHANGED');
    return Object.freeze({packet,packetSha256,state:'HANDOFF_FOR_NATIVE_VERIFICATION',...noAuthority});
  }});
}

// Advisory comparison only. The trusted GitHub reader supplies fresh metadata.
// A matched comment is never a protected review artifact or Windows approval.
export function observeCommissioningAuditV1({pr,comments,paths,threads}={}) {
  const target=targets.find(t=>t.prNumber===pr?.number);
  const hold=reason=>Object.freeze({state:'HOLD',reason,...noAuthority});
  if(!target || pr.head_repo_full_name!==repository || pr.head!==target.branch ||
      pr.head_sha!==target.sourceHead || pr.base!=='main' || pr.base_sha!==target.baseSha ||
      pr.changed_files!==target.paths.length || !Array.isArray(paths) ||
      JSON.stringify([...paths].sort())!==JSON.stringify(target.paths)) return hold('REVISION_OR_SCOPE_CHANGED');
  if(!Array.isArray(comments)||!Array.isArray(threads)) return hold('LIVE_EVIDENCE_MISSING');
  const url='https://github.com/'+repository+'/pull/'+target.prNumber+'#issuecomment-';
  const one=id=>{
    const matches=comments.filter(c=>c?.id===id && c.url===url+id);
    return matches.length===1?matches[0]:null;
  };
  const request=one(target.requestId), reply=one(target.responseId);
  if(!request || request.user?.id!==267490109 || request.user.login!=='Cheekyfellastef' ||
      request.created_at!==request.updated_at || digest(request.body)!==target.requestHash ||
      !target.paths.every(p=>request.body.includes(p)) || !request.body.includes(target.sourceHead) ||
      !request.body.includes(target.baseSha)) return hold('OPERATOR_REQUEST_MISSING_OR_CHANGED');
  if(!reply || reply.user?.id!==199175422 || reply.user.login!=='chatgpt-codex-connector[bot]' ||
      reply.created_at!==reply.updated_at || digest(reply.body)!==target.responseHash ||
      !reply.body.includes('**Reviewed commit:** `'+target.sourceHead.slice(0,10)+'`') ||
      !reply.body.startsWith("<!-- codex-review-receipt:v1 -->\n\nCodex Review: Didn't find any major issues.")) return hold('CODEX_RECEIPT_MISSING_OR_CHANGED');
  const delay=Date.parse(reply.created_at)-Date.parse(request.created_at);
  if(!Number.isFinite(delay)||delay<=0||delay>1800000) return hold('RECEIPT_TIME_UNBOUND');
  if(threads.some(t=>t?.is_resolved!==true)) return hold('UNRESOLVED_REVIEW_THREADS');
  return Object.freeze({state:'CODEX_SOURCE_COMMENT_MATCHED',prNumber:pr.number,head:pr.head_sha,
    requestId:request.id,responseId:reply.id,...noAuthority});
}

// Offline first-release custodian only. No caller-selected keys, bypass flag,
// filesystem publication, or elevation. An independently protected change must
// pin the operator and out-of-band authority (canonical Ed25519 SPKI PEM and
// principalSha256) before first use. Never use keys from the proposed install.
// The same RSA-3072+ public modulus (exponent 65537) as the protected
// host. The one-release roster may only be published after provisioning.

// Fixed native release-profile seam. Default human mode retains the original
// raw RSA roster and all original role/statement/permit checks. Neither caller
// arguments, mode.txt, ambient environment nor sidecar omission selects it.
const releaseProfileKind = 'HUMAN_V1';
const machineProfileDigest = '';
const machineProfileMachine = '';
const machineProfileServiceSid = '';
const machineProfileProducerSid = '';
const machineProfileVerifierRevision = '';
const machineProfileVerifierDigest = '';
const machineProfilePolicySpki = '';
const machineProfileEvidenceSpki = '';
const humanProfileSpki = 'UNENROLLED';
const operatorProfileSpki = 'b5301b18840790c10acf7feb4fe860e18291af153466c075f5924cef28b56673';
const profileSid = value=>typeof value==='string'&&/^S-1-5-80(?:-[0-9]{1,10}){5}$/.test(value)&&
  value.split('-').slice(4).every(n=>Number(n)<=4294967295&&String(Number(n))===n);
// Pure structural check for the installed profile; the caller-supplied
// parameters are NOT authority. Actual child checks only its compiled pins.
export function inspectNativeReleaseProfileV1(kind,pin,profile,machine,serviceSid,producerSid,
  verifierRevision,verifierDigest,machinePolicySpki,evidenceSpki,humanPolicySpki,operatorSpki) {
  if(kind==='HUMAN_V1')return 'HUMAN_DEFAULT';
  if(kind!=='MACHINE_V1'||!sha(pin)||!sha(machine)||!profileSid(serviceSid)||!profileSid(producerSid)||serviceSid===producerSid||
    typeof verifierRevision!=='string'||!/^[a-f0-9]{40}$/.test(verifierRevision)||!sha(verifierDigest)||
    !sha(machinePolicySpki)||!sha(evidenceSpki)||!sha(operatorSpki)||
    (humanPolicySpki!=='UNENROLLED'&&!sha(humanPolicySpki))||
    new Set([machinePolicySpki,evidenceSpki,operatorSpki,humanPolicySpki]).size!==4) return 'HOLD';
  try {
    if(!profile||typeof profile!=='object'||types.isProxy(profile)||!Buffer.isBuffer(profile)||
      Object.getPrototypeOf(profile)!==Buffer.prototype)return 'HOLD';
    const proto=Object.getPrototypeOf(Uint8Array.prototype);
    const raw=Object.getOwnPropertyDescriptor(proto,'buffer').get.call(profile);
    const offset=Object.getOwnPropertyDescriptor(proto,'byteOffset').get.call(profile);
    const len=Object.getOwnPropertyDescriptor(proto,'byteLength').get.call(profile);
    if(len<=0||len>2048||types.isSharedArrayBuffer(raw))return 'HOLD';
    const copy=Buffer.from(new Uint8Array(raw,offset,len));
    const expected=Buffer.from(['Stephanos.NativeReleaseProfile.v1','MACHINE_V1',machine,serviceSid,producerSid,
      verifierRevision,verifierDigest,machinePolicySpki,evidenceSpki,humanPolicySpki,operatorSpki,''].join('\n'));
    if(digest(copy)!==pin||!copy.equals(expected))return 'HOLD';
    return 'MACHINE_PROFILE_STRUCTURE_CHECKED_NOT_ENABLED';
  }catch{return 'HOLD';}
}
// Actual entry guard has no arguments; both child operations independently
// require the same default profile. Machine pin enrollment alone is not
// sufficient: no machine raw policy/signing/approval path is implemented here.
export function requireHumanReleaseProfileV1() {
  if(releaseProfileKind==='HUMAN_V1')return;
  check(releaseProfileKind==='MACHINE_V1'&&sha(machineProfileDigest)&&
    sha(machineProfileMachine)&&profileSid(machineProfileServiceSid)&&profileSid(machineProfileProducerSid)&&
    machineProfileServiceSid!==machineProfileProducerSid,'MACHINE_PROFILE_UNENROLLED');
  const dir='C:\\Program Files\\Stephanos\\FirstReleaseSignerV1\\profile';
  const file=dir+'\\release-profile.txt';
  const directory=lstatSync(dir),stat=lstatSync(file);
  check(directory.isDirectory()&&!directory.isSymbolicLink()&&stat.isFile()&&stat.nlink===1&&
    stat.size>0&&stat.size<=2048,'MACHINE_PROFILE_FILE_REQUIRED');
  const bytes=readFileSync(file);
  check(bytes.length===stat.size&&inspectNativeReleaseProfileV1(releaseProfileKind,machineProfileDigest,bytes,
    machineProfileMachine,machineProfileServiceSid,machineProfileProducerSid,machineProfileVerifierRevision,machineProfileVerifierDigest,
    machineProfilePolicySpki,machineProfileEvidenceSpki,humanProfileSpki,operatorProfileSpki)
    ==='MACHINE_PROFILE_STRUCTURE_CHECKED_NOT_ENABLED','MACHINE_PROFILE_INVALID');
  // Existing C# native owner/ACL/custody must also independently validate the
  // profile. This supplementary structural check cannot authorize a release.
  throw Error('MACHINE_PROFILE_NOT_COMMISSIONED');
}

const policyModulus = '';
function releaseAuthority() {
  requireHumanReleaseProfileV1();
  if(!policyModulus || process.platform!=='win32')return null;
  const dir='C:\\Program Files\\Stephanos\\FirstReleaseSignerV1\\input\\';
  const read=(name,max)=>{
    const path=dir+name,stat=lstatSync(path);
    check(stat.isFile() && stat.nlink===1 && stat.size>0 && stat.size<=max,'ROSTER_FILE_REQUIRED');
    const bytes=readFileSync(path);
    check(bytes.length===stat.size,'ROSTER_FILE_CHANGED');
    return bytes;
  };
  const encoded=read('authority.json',8192);
  const modulus=Buffer.from(policyModulus,'base64');
  check(modulus.length>=384,'POLICY_PIN_REQUIRED');
  const key=createPublicKey({format:'jwk',key:{kty:'RSA',n:modulus.toString('base64url'),e:'AQAB'}});
  const signed=Buffer.concat([Buffer.from('Stephanos.FirstReleaseRoster.v1\n'),encoded]);
  check(verify('sha256',signed,key,read('authority.sig',1024)),'ROSTER_SIGNATURE_INVALID');
  const roster=JSON.parse(encoded.toString('utf8'));
  check(sha(roster.statementSha256),'ROSTER_SCOPE_REQUIRED');
  return roster;
}
const gateDigest='fd5d250c2cabf3166aae84aa5851002e858138409a0ae3f53624cdf9edfe1452';
const nodeDigest='f5109dc868ec38703ad8f305e0aceece717cb60d4889873f434017af4e96cccb';
const sidPattern=/^S-1-5-21-(?:[0-9]{1,10}-){3}[0-9]{1,10}$/;
const roles=['operator','independent'];
function releaseInput(observations,approvedPackage,reviewerSid,evidence,gate,wrapper) {
  check(typeof reviewerSid==='string' && sidPattern.test(reviewerSid),'REVIEWER_SID_REQUIRED');
  check(Buffer.isBuffer(evidence) && evidence.length>0 && evidence.length<=1048576 &&
    digest(evidence)===approvedPackage.qualificationSha256,'QUALIFICATION_CHANGED');
  check(Buffer.isBuffer(gate) && digest(gate)===gateDigest,'GATE_CHANGED');
  check(Buffer.isBuffer(wrapper) && wrapper.length===approvedPackage.bytes &&
    digest(wrapper)===approvedPackage.artifactSha256,'WRAPPER_CHANGED');
  const handoff=prepareFirstCommissioningV1(observations,approvedPackage);
  const statement=Object.freeze({schema:'stephanos.reviewer-first-release.v1',repository,
    purpose:'FIRST_INSTALL_ONLY',machine:'Battle Bridge',reviewerSid,gateDigest,nodeDigest,
    packetSha256:handoff.packetSha256});
  return {handoff,statement};
}
function message(statement,role) {
  return Buffer.from(JSON.stringify({role,statement}),'utf8');
}
// Signers independently verify the FULL packet, machine evidence and source
// before signing their own role-specific UTF-8 message. No signing here.
export function firstReleaseRequestV1(observations,approvedPackage,sid,evidence,gate,wrapper) {
  const {handoff,statement}=releaseInput(observations,approvedPackage,sid,evidence,gate,wrapper);
  return Object.freeze({packet:handoff.packet,statement,...noAuthority,
    operator:message(statement,'operator').toString(),
    independent:message(statement,'independent').toString()});
}
export function issueFirstReleaseV1(observations,approvedPackage,sid,evidence,gate,wrapper,signatures) {
  const firstReleaseAuthority=releaseAuthority();
  check(firstReleaseAuthority,'FIRST_RELEASE_AUTHORITY_UNENROLLED');
  const qualification=Buffer.from(evidence),script=Buffer.from(gate),pkg=Buffer.from(wrapper);
  const {handoff,statement}=releaseInput(observations,approvedPackage,sid,qualification,script,pkg);
  check(firstReleaseAuthority.statementSha256===digest(message(statement,'independent')),'ROSTER_MISMATCH');
  const principals=new Set(),publicKeys=new Set();
  for(const role of roles) {
    const pin=firstReleaseAuthority[role];
    check(sha(pin?.principalSha256) && !principals.has(pin.principalSha256),'DISTINCT_PRINCIPALS_REQUIRED');
    principals.add(pin.principalSha256);
    const key=createPublicKey(pin.spki);
    check(key.asymmetricKeyType==='ed25519' && key.export({format:'pem',type:'spki'})===pin.spki &&
      !publicKeys.has(pin.spki),'DISTINCT_KEYS_REQUIRED');
    publicKeys.add(pin.spki);
    const signature=signatures?.[role];
    check(typeof signature==='string' && /^[A-Za-z0-9+/]{86}==$/.test(signature) &&
      Buffer.from(signature,'base64').toString('base64')===signature &&
      verify(null,message(statement,role),key,Buffer.from(signature,'base64')),'SIGNATURE_REQUIRED');
  }
  const {packet}=handoff.takeOnce();
  const p=packet.reviewerPreflight;
  const expiry=Math.floor(Date.parse(packet.expiresAtUtc)/1000);
  check(expiry>Math.floor(Date.now()/1000),'RELEASE_EXPIRED');
  const record=['REVIEWER_FIRST_INSTALL_V1',p.sourceHead,p.sourceTree,p.artifactSha256,
    p.bytes,expiry,sid,digest(qualification)].join('|');
  // Keep evidence byte-identical to the signed digest. The native protected
  // directory and exclusive first-install.claim enforce machine-wide one use.
  return Object.freeze({state:'FOR_PROTECTED_LOCAL_PUBLICATION',...noAuthority,
    'qualified.txt':Buffer.from(record,'ascii'),'qualification.bin':qualification,
    'package.ps1':pkg,'confirm-sovereign-reviewer-first-install.ps1':script});
}

// Single job inside an independently commissioned service, never a generic
// signing endpoint. The protected host owns these adapters, not the requester.
// readPermit must authenticate live machine evidence, current protected main,
// revocation and the separate policy decision. reserveOnce must durably claim
// the sole first release across restarts, even on a later failure. No defaults.
export async function runFirstReleaseSignerV1(host,operatorSignature) {
  const firstReleaseAuthority=releaseAuthority();
  check(firstReleaseAuthority,'FIRST_RELEASE_AUTHORITY_UNENROLLED');
  const {operator,independent}=firstReleaseAuthority;
  check(sha(operator.principalSha256) && sha(independent.principalSha256) &&
    operator.principalSha256!==independent.principalSha256,'DISTINCT_PRINCIPALS_REQUIRED');
  const keys=[operator,independent].map(pin=>{
    const key=createPublicKey(pin.spki);
    check(key.asymmetricKeyType==='ed25519' && key.export({format:'pem',type:'spki'})===pin.spki,
      'INVALID_SIGNER_PIN');
    return key;
  });
  check(operator.spki!==independent.spki,'DISTINCT_KEYS_REQUIRED');
  const {observations,approvedPackage,sid,evidence,gate,wrapper}=await host.readIndependentSnapshot();
  const {handoff,statement}=releaseInput(observations,approvedPackage,sid,evidence,gate,wrapper);
  const bytes=message(statement,'independent');
  const binding=digest(bytes);
  check(firstReleaseAuthority.statementSha256===binding,'ROSTER_MISMATCH');
  check(typeof operatorSignature==='string' && /^[A-Za-z0-9+/]{86}==$/.test(operatorSignature) &&
    Buffer.from(operatorSignature,'base64').toString('base64')===operatorSignature &&
    verify(null,message(statement,'operator'),keys[0],Buffer.from(operatorSignature,'base64')),
    'OPERATOR_SIGNATURE_REQUIRED');
  const expiry=Date.parse(handoff.packet.expiresAtUtc);
  async function live(){
    const permit=await host.readPermit();
    check(permit?.statementSha256===binding && permit.servicePrincipalSha256===independent.principalSha256 &&
      permit.expiresAtUtc===handoff.packet.expiresAtUtc && permit.revoked===false &&
      Number.isFinite(expiry) && Date.now()<expiry,'INDEPENDENT_PERMIT_REQUIRED');
  }
  await live();
  const handle=await host.protectedSigningHandle();
  check(handle instanceof CryptoKey && handle.type==='private' && !handle.extractable &&
    handle.algorithm.name==='Ed25519' && handle.usages.length===1 && handle.usages[0]==='sign',
    'PROTECTED_ED25519_HANDLE_REQUIRED');
  check(await host.reserveOnce('REVIEWER_FIRST_INSTALL_V1',binding)===true,'RELEASE_ALREADY_RESERVED');
  await live();
  handoff.takeOnce();
  const signature=Buffer.from(await webcrypto.subtle.sign('Ed25519',handle,bytes));
  check(verify(null,bytes,keys[1],signature),'SIGNER_PIN_MISMATCH');
  await live();
  return Object.freeze({state:'FIRST_RELEASE_COUNTERSIGNED',statementSha256:binding,
    independent:signature.toString('base64'),...noAuthority});
}
