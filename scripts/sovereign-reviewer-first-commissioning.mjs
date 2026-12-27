// Local commissioning coordinator for the existing #1574 custodian. No trigger,
// remote command, credential, registry writer, or alternative approval path.
import { createHash } from 'node:crypto';
import { validateIndependentReviewArtifact } from '../shared/agents/operatorMergeReviewArtifactV1.mjs';
import { preflight } from './sovereign-reviewer-preflight.mjs';

const repository = 'Cheekyfellastef/stephan-os';
// One exact pair, never an opt-in for future changes or the consumer PR.
const targets = [
  {
    "prNumber": 3779,
    "branch": "codex/reviewer-attended-first-install-1574",
    "sourceHead": "ba5e8ceb3fdcc660bbd3448f082246a5cc758fe1",
    "baseSha": "0752fb640399e96a441673112f04b5f8d35dad72",
    "requestId": 8128472509,
    "responseId": 8128497683,
    "requestHash": "7f916c343c224bef8e0f5387f6d61ea32d632492e9f3220ae30609351e1fcf5e",
    "responseHash": "2b6aa75de2bd9bd4976b78dab37c59e8e60ee060c01ff53a3bccbe063928be8c",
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
    "sourceHead": "768b7e33a6aafedf1fbd7b1f22915987a93c6196",
    "baseSha": "0752fb640399e96a441673112f04b5f8d35dad72",
    "requestId": 8128406773,
    "responseId": 8128439249,
    "requestHash": "89fe8e642d8d9efba4a1940a7df630985cd4aff7a63384bf584a18d0c3313005",
    "responseHash": "e9a5d40d28db79a19b5f578d0a2f38a610037316ca14efd3bc69848564c726b4",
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
