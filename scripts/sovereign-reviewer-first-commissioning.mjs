// Local commissioning coordinator for the existing #1574 custodian. No trigger,
// remote command, credential, registry writer, or alternative approval path.
import { readFileSync, lstatSync } from 'node:fs';
import { types } from 'node:util';
import { createHash, createPublicKey, verify, webcrypto } from 'node:crypto';
import { validateIndependentReviewArtifact, validateIndependentReviewArtifactSet } from '../shared/agents/operatorMergeReviewArtifactV1.mjs';
import { validateIndependentReviewWorkflowRun } from '../shared/agents/operatorMergeApprovalGate.mjs';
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
const policyModulus = '';

// Machine-separated release plan EVIDENCE ONLY. Disabled until a separate
// protected review and enrollment of the native service and policy verifier.
// Caller-supplied observations are never authenticated transport, proof of
// independence, or a release decision. The existing human/receipt paths and
// native policy signatures remain unchanged.
const machineReleasePolicy = Object.freeze({
  nativeServiceIdentitySha256: '',
  nativePolicySpkiSha256: '',
  protectedEvidenceVerifierSha256: '',
  protectedEvidenceVerifierRevision: '',
});

// Strict bounded UTF-8 canonical data, without executing JS accessors, Proxy
// traps, custom toJSON or typed-array overrides. This is not authentication.
function canonicalMachineObservationV1(value,max=1048576) {
  check(value&&typeof value==='object'&&!types.isProxy(value)&&Buffer.isBuffer(value)&&
    Object.getPrototypeOf(value)===Buffer.prototype,'MACHINE_OBSERVATION_NOT_DATA');
  const proto=Object.getPrototypeOf(Uint8Array.prototype);
  const raw=Object.getOwnPropertyDescriptor(proto,'buffer').get.call(value);
  const offset=Object.getOwnPropertyDescriptor(proto,'byteOffset').get.call(value);
  const len=Object.getOwnPropertyDescriptor(proto,'byteLength').get.call(value);
  check(len>0&&len<=max&&!types.isSharedArrayBuffer(raw),'MACHINE_OBSERVATION_BOUND');
  const copy=Buffer.from(new Uint8Array(raw,offset,len));
  const s=copy.toString('utf8'),v=JSON.parse(s);
  let items=0;
  const canonical=(o,depth=0)=>{
    check(depth<=24&&++items<=100000,'MACHINE_OBSERVATION_BOUND');
    if(o===null||typeof o!=='object')return JSON.stringify(o);
    if(Array.isArray(o))return '['+o.map(x=>canonical(x,depth+1)).join(',')+']';
    return '{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k],depth+1)).join(',')+'}';
  };
  check(v&&typeof v==='object'&&!Array.isArray(v)&&Buffer.from(s).equals(copy)&&canonical(v)===s,
    'MACHINE_OBSERVATION_NONCANONICAL');
  return v;
}




// Private cryptographic evidence primitive. This is a read-only computation,
// not an approval/signing path. Its caller must already establish protected
// native host identity, pinned verifier bytes and authenticated GitHub metadata.
// Passing a self-reported anchor to this primitive does not establish trust.
// The disabled public inspection must not substitute this result for authority.
export function verifyMachineSeparatedEvidenceBytesV1(input) {
  const hold = reason => Object.freeze({state:'MACHINE_EVIDENCE_HELD',reason,
    cryptographicEvidenceVerified:false,independenceFromSoleAdministrator:false,
    independentApproval:false,durableNonceClaimed:false,authenticatedReviewProven:false,
    authenticatedNativePlanProven:false,protectedAnchorEnrolled:false,authenticatedNativeCustody:false,...noAuthority});
  try {
    const wire=canonicalMachineObservationV1(input);
    const wireKeys=['envelopeBytes','evidenceSignature','nativePlanBytes','nativePlanSignature','rosterBytes',
      'rosterSignature','reviewArchiveBytes','reviewArtifactBytes','reviewRunMetadata','reviewJobs','reviewArtifactSet',
      'anchor','expected','current','revocation'];
    check(JSON.stringify(Object.keys(wire).sort())===JSON.stringify(wireKeys.sort()),'MACHINE_OBSERVATION_SCHEMA');
    const binary=(name,max,optional=false)=>{
      const value=wire[name]; if(optional&&value===null)return null;
      check(typeof value==='string'&&value.length<=Math.ceil(max/3)*4&&/^[A-Za-z0-9+/]+={0,2}$/.test(value),
        'MACHINE_EVIDENCE_BYTES_REQUIRED');
      const b=Buffer.from(value,'base64');
      check(b.length>0&&b.length<=max&&b.toString('base64')===value,'MACHINE_EVIDENCE_BYTES_REQUIRED');return b;
    };
    const envelopeBytes=binary('envelopeBytes',16384),evidenceSignature=binary('evidenceSignature',1024),
      nativePlanBytes=binary('nativePlanBytes',16384),nativePlanSignature=binary('nativePlanSignature',1024),
      rosterBytes=binary('rosterBytes',8192,true),rosterSignature=binary('rosterSignature',1024,true),
      reviewArchiveBytes=binary('reviewArchiveBytes',256*1024),reviewArtifactBytes=binary('reviewArtifactBytes',256*1024);
    const {anchor,expected,current,revocation,reviewRunMetadata,reviewJobs,reviewArtifactSet}=wire;
    const bounded=(b,max)=>Buffer.isBuffer(b)&&b.length>0&&b.length<=max;
    const commit=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
    const int=v=>Number.isSafeInteger(v)&&v>0;
    const exact=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
    const canonical=o=>o===null||typeof o!=='object'?JSON.stringify(o):Array.isArray(o)?
      '['+o.map(canonical).join(',')+']':'{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k])).join(',')+'}';
    const decode=(b,max)=>{
      check(bounded(b,max),'MACHINE_EVIDENCE_BYTES_REQUIRED');
      const s=b.toString('utf8'),v=JSON.parse(s);
      check(v&&typeof v==='object'&&!Array.isArray(v)&&Buffer.from(s).equals(b)&&canonical(v)===s,
        'MACHINE_EVIDENCE_NONCANONICAL');
      return v;
    };
    const e=decode(envelopeBytes,16384);
    const keys=['schemaVersion','repository','repositoryId','route','mode','sourceHead','sourceTree',
      'baseSha','reviewHead','reviewTree','reviewPr','reviewBranch','reviewRun','reviewAttempt','reviewAppId','reviewBotId',
      'reviewWorkflowPath','reviewWorkflowId','reviewWorkflowRevision','reviewWorkflowSha256','reviewEvent','reviewConclusion','reviewP0','reviewP1',
      'reviewRunMetadataSha256','reviewJobsSha256','reviewArtifactSetSha256',
      'reviewArtifactId','reviewArchiveSha256','reviewArtifactBytesSha256','reviewPayloadSha256','verifierRevision','verifierSha256',
      'serviceIdentitySha256','serviceSid','machineIdentitySha256','nativePolicySpkiSha256','evidenceSpkiSha256',
      'operatorSpkiSha256','packageSha256','planSha256','qualificationSha256','statementSha256',
      'rosterSha256','nonceSha256','revocationEpoch','issuedAtUtc','expiresAtUtc','decision'];
    check(JSON.stringify(Object.keys(e).sort())===JSON.stringify([...keys].sort()),'MACHINE_EVIDENCE_SCHEMA');
    check(e.schemaVersion==='stephanos.machine-separated-evidence.v1'&&
      e.route==='MACHINE_SEPARATED_PLAN_EVIDENCE'&&e.repository===repository&&e.repositoryId==='1179385578'&&
      ['PROVISION','COUNTERSIGN'].includes(e.mode)&&e.decision==='PLAN_EVIDENCE_ONLY','MACHINE_EVIDENCE_PURPOSE');
    check(['sourceHead','sourceTree','baseSha','reviewHead','reviewTree','verifierRevision','reviewWorkflowRevision'].every(k=>commit(e[k]))&&
      ['reviewArchiveSha256','reviewArtifactBytesSha256','reviewPayloadSha256','reviewWorkflowSha256','reviewRunMetadataSha256','reviewJobsSha256','reviewArtifactSetSha256','verifierSha256','serviceIdentitySha256',
      'machineIdentitySha256','nativePolicySpkiSha256','evidenceSpkiSha256','operatorSpkiSha256',
      'packageSha256','planSha256','qualificationSha256','statementSha256','nonceSha256'].every(k=>sha(e[k]))&&
      ['reviewPr','reviewRun','reviewAttempt','reviewArtifactId','reviewWorkflowId','revocationEpoch'].every(k=>int(e[k]))&&
      typeof e.reviewBranch==='string'&&/^[a-z0-9][a-z0-9._/-]{0,239}$/i.test(e.reviewBranch)&&!e.reviewBranch.includes('..'),
      'MACHINE_EVIDENCE_SCOPE_FORMAT');
    check(e.reviewAppId===1144995&&e.reviewBotId===199175422,'MACHINE_REVIEW_PROVIDER_UNRECOGNIZED');
    // Dispatch uses the different incumbent authenticated coordinator handoff validator.
    // It is not in the fixed native package roster yet; do not accept its label alone.
    check(e.reviewEvent!=='workflow_dispatch','MACHINE_DISPATCH_HANDOFF_VERIFIER_UNENROLLED');
    check(e.reviewWorkflowPath==='.github/workflows/independent-merge-security-review.yml'&&
      e.reviewEvent==='pull_request_target'&&e.reviewConclusion==='success'&&e.reviewP0===0&&e.reviewP1===0&&
      e.reviewTree===e.sourceTree,'MACHINE_REVIEW_WORKFLOW_SCOPE_INVALID');
    check(typeof e.serviceSid==='string'&&/^S-1-5-80(?:-[0-9]{1,10}){5}$/.test(e.serviceSid)&&
      e.serviceSid.split('-').slice(4).every(n=>Number(n)<=4294967295&&String(Number(n))===n)&&
      digest('Stephanos.MachineServiceIdentity.v1\n'+e.machineIdentitySha256+'\n'+e.serviceSid)===e.serviceIdentitySha256,
      'MACHINE_SERVICE_IDENTITY_INVALID');
    check(exact(e,anchor,['verifierRevision','verifierSha256','serviceIdentitySha256','serviceSid','reviewWorkflowId','reviewWorkflowRevision','reviewWorkflowSha256',
      'nativePolicySpkiSha256','evidenceSpkiSha256','operatorSpkiSha256']), 'MACHINE_TRUST_ANCHOR_MISMATCH');
    // Exact local and review scope are supplied by protected host observations,
    // NOT by the proposed evidence envelope or an operator receipt.
    check(exact(e,expected,['mode','sourceHead','sourceTree','baseSha','reviewHead','reviewTree','reviewPr','reviewBranch',
      'reviewWorkflowId','reviewWorkflowRevision','reviewWorkflowSha256','reviewWorkflowPath','reviewEvent','reviewConclusion','reviewP0','reviewP1','serviceSid',
      'reviewRunMetadataSha256','reviewJobsSha256','reviewArtifactSetSha256',
      'reviewRun','reviewAttempt','reviewArtifactId','reviewArchiveSha256','reviewArtifactBytesSha256','reviewPayloadSha256',
      'machineIdentitySha256','packageSha256','planSha256','qualificationSha256','statementSha256',
      'rosterSha256','nonceSha256','expiresAtUtc'])&&
      exact(e,current,['sourceHead','sourceTree','verifierRevision','verifierSha256','machineIdentitySha256','serviceSid',
      'packageSha256','planSha256']), 'MACHINE_CURRENT_SCOPE_MISMATCH');
    const now=Date.now(),issued=typeof e.issuedAtUtc==='string'?Date.parse(e.issuedAtUtc):NaN,
      expiry=typeof e.expiresAtUtc==='string'?Date.parse(e.expiresAtUtc):NaN;
    check(Number.isFinite(issued)&&Number.isFinite(expiry)&&new Date(issued).toISOString()===e.issuedAtUtc&&
      new Date(expiry).toISOString()===e.expiresAtUtc&&issued<=now&&issued<expiry&&expiry>now&&
      expiry-issued<=3600000,'MACHINE_EVIDENCE_EXPIRED');
    // A durable nonce claim and live revocation lookup must be established by
    // the native service; here we only verify the exact observed state.
    check(revocation?.epoch===e.revocationEpoch&&revocation?.revoked===false&&
      revocation?.nonceSha256===e.nonceSha256&&revocation?.alreadyClaimed===false,
      'MACHINE_EVIDENCE_REVOKED_OR_REPLAYED');
    const keysByRole={evidence:anchor.evidenceSpki,nativePolicy:anchor.nativePolicySpki,operator:anchor.operatorSpki};
    const pub={};
    for(const role of Object.keys(keysByRole)){
      check(typeof keysByRole[role]==='string'&&keysByRole[role].startsWith('-----BEGIN PUBLIC KEY-----\n'),
        'MACHINE_RSA_PIN_INVALID');
      const key=createPublicKey(keysByRole[role]);
      const der=key.export({format:'der',type:'spki'});
      check(key.asymmetricKeyType==='rsa'&&key.asymmetricKeyDetails.modulusLength>=3072&&
        key.asymmetricKeyDetails.publicExponent===65537n&&Buffer.from(der).length<=2048&&
        key.export({format:'pem',type:'spki'})===keysByRole[role]&&
        digest(der)===e[role+'SpkiSha256'],'MACHINE_RSA_PIN_INVALID');
      pub[role]=key;
    }
    check(new Set([e.evidenceSpkiSha256,e.nativePolicySpkiSha256,e.operatorSpkiSha256]).size===3,
      'MACHINE_DISTINCT_KEYS_REQUIRED');
    const signatureOk=(key,bytes,sig)=>bounded(sig,1024)&&verify('sha256',bytes,key,sig);
    check(signatureOk(pub.evidence,Buffer.concat([Buffer.from('Stephanos.MachineSeparatedEvidence.v1\n'),envelopeBytes]),evidenceSignature),
      'MACHINE_EVIDENCE_SIGNATURE_INVALID');
    check(bounded(nativePlanBytes,16384)&&digest(nativePlanBytes)===e.planSha256&&
      signatureOk(pub.nativePolicy,nativePlanBytes,nativePlanSignature),'MACHINE_NATIVE_PLAN_SIGNATURE_INVALID');
    const planText=nativePlanBytes.toString('utf8'),planLines=planText.split('\n');
    check(Buffer.from(planText).equals(nativePlanBytes)&&planLines[0]==='Stephanos.FirstReleaseSigner.v1'&&
      planLines[1]===repository&&planLines[2]===expected.machineName&&
      digest('Stephanos.MachineIdentity.v1\n'+planLines[2])===e.machineIdentitySha256&&
      planLines[3]===e.mode&&planLines[4]===e.sourceHead&&/^[0-9]{10}$/.test(planLines[5])&&
      planLines[5]===String(expiry/1000)&&
      planText.endsWith('\n'),'MACHINE_NATIVE_PLAN_SCOPE_INVALID');
    check(bounded(reviewArchiveBytes,256*1024)&&digest(reviewArchiveBytes)===e.reviewArchiveSha256&&
      bounded(reviewArtifactBytes,256*1024)&&digest(reviewArtifactBytes)===e.reviewArtifactBytesSha256,
      'MACHINE_REVIEW_ARCHIVE_MISMATCH');
    // Archive extraction and exact artifact association must be proven by the
    // protected reader; this primitive binds both byte digests, but does not unzip.
    const reviewText=reviewArtifactBytes.toString('utf8'),artifact=JSON.parse(reviewText);
    // Exact existing producer format, not reserialized normalized archive bytes.
    // Comparing against its own parsed serialization also rejects duplicate keys.
    check(artifact&&typeof artifact==='object'&&!Array.isArray(artifact)&&
      Buffer.from(reviewText).equals(reviewArtifactBytes)&&JSON.stringify(artifact,null,2)+'\n'===reviewText,
      'MACHINE_REVIEW_ARTIFACT_SERIALIZATION_INVALID');
    if(e.mode==='PROVISION'){
      check(e.rosterSha256===null&&rosterBytes==null&&rosterSignature==null,'MACHINE_UNEXPECTED_PROVISION_ROSTER');
    }else{
      check(sha(e.rosterSha256)&&bounded(rosterBytes,8192)&&digest(rosterBytes)===e.rosterSha256&&
        signatureOk(pub.nativePolicy,Buffer.concat([Buffer.from('Stephanos.FirstReleaseRoster.v1\n'),rosterBytes]),rosterSignature),
        'MACHINE_NATIVE_ROSTER_SIGNATURE_INVALID');
      const roster=decode(rosterBytes,8192);
      check(roster?.statementSha256===e.statementSha256&&sha(roster.operator?.principalSha256)&&
        sha(roster.independent?.principalSha256)&&roster.operator.principalSha256!==roster.independent.principalSha256,
        'MACHINE_NATIVE_ROSTER_SCOPE_INVALID');
      const op=createPublicKey(roster.operator.spki),ind=createPublicKey(roster.independent.spki);
      check(op.asymmetricKeyType==='ed25519'&&ind.asymmetricKeyType==='ed25519'&&
        op.export({format:'pem',type:'spki'})===roster.operator.spki&&
        ind.export({format:'pem',type:'spki'})===roster.independent.spki&&
        roster.operator.spki!==roster.independent.spki&&
        exact(roster.operator,anchor.rosterOperator,['principalSha256','spki'])&&
        exact(roster.independent,anchor.rosterIndependent,['principalSha256','spki']),
        'MACHINE_NATIVE_ROSTER_ROLE_INVALID');
    }
    // Check the incumbent exact PR-target workflow and artifact-set semantics, not
    // merely mutually agreeing fields. Actual API origin is a separate native requirement.
    check(reviewRunMetadata?.repository?.id===1179385578&&
      reviewRunMetadata.event===e.reviewEvent&&
      // The exact trusted workflow revision must come from the protected base. The
      // incumbent validator binds the API run's sole PR head/base, not API head_sha.
      e.reviewWorkflowRevision===e.baseSha&&digest(canonical(reviewRunMetadata))===e.reviewRunMetadataSha256&&
      digest(canonical(reviewJobs))===e.reviewJobsSha256&&digest(canonical(reviewArtifactSet))===e.reviewArtifactSetSha256,
      'MACHINE_REVIEW_WORKFLOW_METADATA_MISMATCH');
    const expectedWorkflowRunName='stephanos-independent-review-pr-'+e.reviewPr+'-head-'+e.reviewHead+'-binding-legacy-pull-request-target';
    const runValidation=validateIndependentReviewWorkflowRun(reviewRunMetadata,reviewJobs,{repository,prNumber:e.reviewPr,
      expectedHead:e.reviewHead,expectedBranch:e.reviewBranch,expectedBaseBranch:'main',expectedBaseSha:e.baseSha,
      expectedWorkflowId:e.reviewWorkflowId,workflowRunId:e.reviewRun,workflowRunAttempt:e.reviewAttempt,expectedWorkflowRunName});
    check(runValidation.valid,'MACHINE_REVIEW_WORKFLOW_RUNTIME_INVALID');
    const artifactSetValidation=validateIndependentReviewArtifactSet(reviewArtifactSet,{workflowRunId:e.reviewRun,
      workflowRunAttempt:e.reviewAttempt,expectedArtifactId:e.reviewArtifactId,expectedArchiveDigest:'sha256:'+e.reviewArchiveSha256});
    check(artifactSetValidation.valid,'MACHINE_REVIEW_ARTIFACT_SET_INVALID');
    const reviewed=validateIndependentReviewArtifact(artifact,{repository,prNumber:e.reviewPr,
      branch:e.reviewBranch,expectedHead:e.reviewHead,expectedBaseSha:e.baseSha,
      expectedPayloadSha256:e.reviewPayloadSha256,workflowRunId:e.reviewRun,workflowRunAttempt:e.reviewAttempt});
    // Recognize the installed external app only through the already-qualified
    // exact specialist artifact, never through a generic clean or bootstrap.
    check(reviewed.valid===true,'MACHINE_REVIEW_ARTIFACT_INVALID');
    const structurallyQualifiedReview=reviewed.review?.reviewMode==='clean-independent'&&
      reviewed.review?.operatorBootstrapRequired===false&&reviewed.specialist?.valid===true&&
      artifact.specialistReviewArtifact?.response?.appId===e.reviewAppId&&
      artifact.specialistReviewArtifact?.response?.userId===e.reviewBotId;
    const requiredClaim=Object.freeze({namespace:'REVIEWER_MACHINE_FIRST_RELEASE_V1',
      claimKeySha256:digest('Stephanos.MachineClaimKey.v1\n'+e.machineIdentitySha256+'\n'+e.serviceSid+'\n'+e.nonceSha256),
      bindingSha256:digest(Buffer.concat([Buffer.from('Stephanos.MachineClaimBinding.v1\n'),envelopeBytes])),
      expiresAtUtc:e.expiresAtUtc,revocationEpoch:e.revocationEpoch});
    return Object.freeze({state:'MACHINE_FIXTURE_CRYPTOGRAPHY_CHECKED',
      cryptographicEvidenceVerified:true,structurallyQualifiedReview,requiredClaim,
      independenceFromSoleAdministrator:false,independentApproval:false,
      durableNonceClaimed:false,authenticatedReviewProven:false,authenticatedNativePlanProven:false,
      protectedAnchorEnrolled:false,authenticatedNativeCustody:false,...noAuthority});
  }catch(error){return hold(/^[A-Z_]+$/.test(error?.message)?error.message:'MACHINE_EVIDENCE_MALFORMED');}
}

export function inspectMachineSeparatedReleasePlanV1(input) {
  let observation;
  try { observation=canonicalMachineObservationV1(input,512*1024); }
  catch { observation=null; }
  const {plan, current, artifact, run} = observation??{};
  const blockers = ['MACHINE_RELEASE_POLICY_UNENROLLED','AUTHENTICATED_NATIVE_EVIDENCE_VERIFIER_REQUIRED'];
  const add = (ok, code) => { if (!ok) blockers.push(code); };
  const commit = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
  const positive = value => Number.isSafeInteger(value) && value > 0;
  const now = Date.now();
  const validScope = plan?.repositoryId === '1179385578' &&
    plan.repository === repository && plan.route === 'MACHINE_SEPARATED_PLAN_EVIDENCE' &&
    ['PROVISION','COUNTERSIGN'].includes(plan.mode) && commit(plan.sourceHead) &&
    commit(plan.sourceTree) && sha(plan.planSha256) && sha(plan.qualificationSha256) &&
    sha(plan.statementSha256) && sha(plan.nonceSha256) && sha(plan.machineIdentitySha256) &&
    sha(plan.packageSha256) && commit(plan.verifierRevision);
  add(validScope, 'MACHINE_PLAN_SCOPE_INVALID');
  const expiry = typeof plan?.expiresAtUtc==='string'?Date.parse(plan.expiresAtUtc):NaN;
  add(Number.isFinite(expiry) && expiry > now && expiry - now <= 3600000 &&
      new Date(expiry).toISOString() === plan.expiresAtUtc, 'MACHINE_PLAN_EXPIRY_INVALID');
  add(validScope && current?.repository === repository &&
      current?.repositoryId === plan.repositoryId && current?.sourceHead === plan.sourceHead &&
      current?.sourceTree === plan.sourceTree && current?.machineIdentitySha256 === plan.machineIdentitySha256 &&
      current?.packageSha256 === plan.packageSha256 && current?.verifierRevision === plan.verifierRevision, 'CURRENT_RELEASE_SCOPE_UNPROVEN');
  // A merge-tree equivalence must be proven independently if the PR was
  // reviewed prior to merge; comparing self-reported trees alone is insufficient.
  const runShape = run?.repository === repository && run?.repositoryId === '1179385578' &&
    run?.conclusion === 'success' && run?.sourceTree === plan?.sourceTree &&
    commit(run?.headSha) && commit(run?.baseSha) && positive(run?.id) &&
    positive(run?.attempt) && positive(run?.prNumber) && typeof run?.branch === 'string' &&
    sha(run?.payloadSha256);
  add(runShape, 'EXACT_REVIEW_RUN_SCOPE_UNPROVEN');
  let structurallyValidReview = false;
  if (validScope && runShape) {
    try {
      const reviewed = validateIndependentReviewArtifact(artifact, {
        repository, prNumber: run.prNumber, branch: run.branch, expectedHead: run.headSha,
        expectedBaseSha: run.baseSha, expectedPayloadSha256: run.payloadSha256,
        workflowRunId: run.id, workflowRunAttempt: run.attempt,
      });
      structurallyValidReview = reviewed.valid === true && reviewed.specialist?.valid === true;
    } catch { /* malformed evidence stays held */ }
  }
  add(structurallyValidReview, 'QUALIFIED_EXACT_REVIEW_ARTIFACT_REQUIRED');
  add(sha(machineReleasePolicy.nativeServiceIdentitySha256) && sha(machineReleasePolicy.nativePolicySpkiSha256) &&
      sha(machineReleasePolicy.protectedEvidenceVerifierSha256) && commit(machineReleasePolicy.protectedEvidenceVerifierRevision) &&
      plan?.verifierRevision === machineReleasePolicy.protectedEvidenceVerifierRevision, 'NATIVE_SERVICE_AND_POLICY_PINS_REQUIRED');
  // Intentionally unconditional until protected source review of an actual
  // authenticated native verifier, service enrollment, and independent policy
  // pin. No configuration setting or caller-provided boolean can enable it.
  return Object.freeze({state:'HOLD',route:'MACHINE_SEPARATED_PLAN_EVIDENCE',
    blockers:Object.freeze(blockers), structurallyValidReview,
    independenceFromSoleAdministrator:false, independentApproval:false,
    nativeSignaturesVerified:false, durableNonceClaimed:false,authenticatedReviewProven:false,
    authenticatedNativePlanProven:false,protectedAnchorEnrolled:false,authenticatedNativeCustody:false,
    ...noAuthority});
}

function releaseAuthority() {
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
