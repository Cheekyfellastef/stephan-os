// TEST-ONLY cryptographic evidence specimen for #1574. Not part of either
// native release-service or reviewer installation source roster. No real
// signing, profile selection, trust enrollment, policy change or installation.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { types } from 'node:util';
import { compareNativeReleasePlanEvidenceV1 } from '../reviewer-native-plan-evidence-v1.mjs';
import { validateIndependentReviewArtifact, validateIndependentReviewArtifactSet } from '../../shared/agents/operatorMergeReviewArtifactV1.mjs';
import { validateIndependentReviewWorkflowRun } from '../../shared/agents/operatorMergeApprovalGate.mjs';
const repository = 'Cheekyfellastef/stephan-os';
const digest = data => createHash('sha256').update(data).digest('hex');
const sha = value => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const check = (ok,code) => { if (!ok) throw Error(code); };
const noAuthority = Object.freeze({mergeAuthority:false,installationAuthority:false,
  enrolled:false,qualified:false,operatorApprovalGranted:false,reviewPerformed:false});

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
    cryptographicEvidenceVerified:false,fullNativePlanStructureMatched:false,independenceFromSoleAdministrator:false,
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
    // Fixture-only join to the complete native plan comparator. The bounded
    // observation is still caller-supplied; this cannot authenticate custody.
    const observed=expected.nativePlanObservation;
    check(observed&&typeof observed==='object'&&!Array.isArray(observed)&&
      JSON.stringify(Object.keys(observed).sort())===JSON.stringify(['git','inputDigests','moduleDigests'])&&
      compareNativeReleasePlanEvidenceV1(nativePlanBytes,e.mode,{machine:expected.machineName,
        head:expected.sourceHead,expiry:String(expiry/1000),now:Math.floor(now/1000),
        git:observed.git,moduleDigests:observed.moduleDigests,inputDigests:observed.inputDigests}),
      'MACHINE_NATIVE_PLAN_FULL_SCOPE_INVALID');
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
    // COUNTERSIGN has actual package and qualification digests in its fixed
    // input list. PROVISION has only mode.txt; neither is native authentication.
    if(e.mode==='COUNTERSIGN')check(observed.inputDigests[4]===e.qualificationSha256&&
      observed.inputDigests[5]===e.packageSha256&&observed.inputDigests[7]===e.rosterSha256&&
      rosterSignature!==null&&observed.inputDigests[8]===digest(rosterSignature),
      'MACHINE_NATIVE_PLAN_INPUT_BINDING_INVALID');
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
      cryptographicEvidenceVerified:true,fullNativePlanStructureMatched:true,structurallyQualifiedReview,requiredClaim,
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
