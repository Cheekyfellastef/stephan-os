// Read-only shared evidence collection for the incumbent protected merge caller
// and a future separately qualified release owner. Trusted callers supply the
// existing authenticated read transport, never packet-selected URLs or credentials.
// Successful evidence is not admission, approval, signing or execution authority.
import { createHash } from 'node:crypto';
import { types } from 'node:util';
import {
  INDEPENDENT_REVIEW_WORKFLOW_NAME, INDEPENDENT_REVIEW_WORKFLOW_PATH,
  validateIndependentReviewWorkflowRun,
} from '../shared/agents/operatorMergeApprovalGate.mjs';
import {
  INDEPENDENT_REVIEW_ARTIFACT_FILE, INDEPENDENT_REVIEW_ARTIFACT_MAX_BYTES,
  validateIndependentReviewArtifact, validateIndependentReviewArtifactSet,
} from '../shared/agents/operatorMergeReviewArtifactV1.mjs';
import { validateIndependentReviewWorkflowDispatchExecutionV1 } from '../shared/agents/independentReviewWorkflowDispatchExecutionV1.mjs';
import { independentReviewWorkflowDispatchRunNameV1 } from '../shared/agents/independentReviewWorkflowDispatchLaunchReceiptV1.mjs';
import { extractPersonalRepositoryArtifactZip } from '../shared/agents/operatorPersonalRepositoryMergeV1.mjs';

const text=value=>String(value??'').trim();
const exactPositiveInteger=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0?value:0;
const sha256=value=>createHash('sha256').update(value).digest('hex');
function defaultFail(message, details={}) { throw Object.assign(new Error(message),{details}); }
function parseJson(raw, message, fail) {
  try{return JSON.parse(raw);}catch(error){fail(message,{error:error instanceof Error?error.message:String(error)});}
}
const repository='Cheekyfellastef/stephan-os';

export async function readSelectedReviewRunV1(context, identity, { apiCollection, apiJson, fail=defaultFail }) {
  const definitions = (await apiCollection(
    `/repos/${context.owner}/${context.repo}/actions/workflows`,
    'workflows',
  )).items;
  const matches = definitions.filter((workflow) => workflow?.path === INDEPENDENT_REVIEW_WORKFLOW_PATH);
  const definition = matches[0];
  if (matches.length !== 1
    || definition?.name !== INDEPENDENT_REVIEW_WORKFLOW_NAME
    || definition?.state !== 'active'
    || !exactPositiveInteger(definition?.id)) {
    fail('Independent review workflow definition is unavailable or ambiguous.');
  }
  const selected = context.dispatch.identity;
  const run = await apiJson(
    `/repos/${context.owner}/${context.repo}/actions/runs/${selected.independentReviewWorkflowRunId}`,
  );
  const jobs = (await apiCollection(
    `/repos/${context.owner}/${context.repo}/actions/runs/${selected.independentReviewWorkflowRunId}/attempts/${selected.independentReviewWorkflowRunAttempt}/jobs?filter=all`,
    'jobs',
  )).items;
  const reviewEvent = text(run?.event);
  const workflowValidation = reviewEvent === 'workflow_dispatch'
    ? validateIndependentReviewWorkflowDispatchExecutionV1(run, jobs, {
      repository: context.repository,
      prNumber: identity.prNumber,
      expectedHead: identity.sourceHead,
      expectedBranch: identity.branch,
      expectedBaseSha: identity.baseSha,
      expectedWorkflowId: definition.id,
      workflowRunId: selected.independentReviewWorkflowRunId,
      workflowRunAttempt: selected.independentReviewWorkflowRunAttempt,
    })
    : validateIndependentReviewWorkflowRun(run, jobs, {
      repository: context.repository,
      prNumber: identity.prNumber,
      expectedHead: identity.sourceHead,
      expectedBranch: identity.branch,
      expectedBaseBranch: 'main',
      expectedBaseSha: identity.baseSha,
      expectedWorkflowId: definition.id,
      workflowRunId: selected.independentReviewWorkflowRunId,
      workflowRunAttempt: selected.independentReviewWorkflowRunAttempt,
      expectedWorkflowRunName: independentReviewWorkflowDispatchRunNameV1({
        prNumber: identity.prNumber,
        sourceHead: identity.sourceHead,
        handoffBindingSha256: 'legacy-pull-request-target',
      }),
    });
  return Object.freeze({run,jobs,workflowValidation});
}

// Raw readback only; the protected caller must validate the run first.
export async function readSelectedReviewArtifactV1(context, { apiCollection, apiArtifactArchive, fail=defaultFail, strictSelection=false }) {
  const selected = context.dispatch.identity;
  // Strict machine evidence must bind the selected immutable archive before
  // fetching any bytes. These values are shape checks, not authenticated trust.
  if (strictSelection && (!exactPositiveInteger(selected.independentReviewArtifactId)
    || typeof selected.independentReviewArtifactDigest!=='string'
    || !/^sha256:[a-f0-9]{64}$/.test(selected.independentReviewArtifactDigest)))
    fail('Strict independent review archive selection is invalid.');
  const artifactCollection = await apiCollection(
    `/repos/${context.owner}/${context.repo}/actions/runs/${selected.independentReviewWorkflowRunId}/artifacts`,
    'artifacts',
  );
  const artifactSet = validateIndependentReviewArtifactSet({
    total_count: artifactCollection.totalCount,
    artifacts: artifactCollection.items,
  }, {
    workflowRunId: selected.independentReviewWorkflowRunId,
    workflowRunAttempt: selected.independentReviewWorkflowRunAttempt,
    ...(strictSelection ? {expectedArtifactId:selected.independentReviewArtifactId,
      expectedArchiveDigest:selected.independentReviewArtifactDigest} : {}),
  });
  if (!artifactSet.valid || artifactSet.artifactId !== selected.independentReviewArtifactId
    || (strictSelection && artifactSet.artifact?.digest !== selected.independentReviewArtifactDigest)) {
    fail('Selected independent review artifact identity is missing, duplicate or stale.', {
      blockers: [...artifactSet.blockers, 'personal-repository-selected-review-artifact-mismatch'],
    });
  }
  const archiveBytes = await apiArtifactArchive(
    `/repos/${context.owner}/${context.repo}/actions/artifacts/${artifactSet.artifactId}/zip`,
    context.repository,
    INDEPENDENT_REVIEW_ARTIFACT_MAX_BYTES,
  );
  if (archiveBytes.length !== artifactSet.sizeInBytes) fail('Independent review artifact archive size changed.');
  const archiveDigest = `sha256:${sha256(archiveBytes)}`;
  if (archiveDigest !== artifactSet.archiveDigest
    || archiveDigest !== selected.independentReviewArtifactDigest) {
    fail('Independent review artifact archive digest changed or differs from the operator-selected identity.');
  }
  const payloadBytes=extractPersonalRepositoryArtifactZip(archiveBytes, INDEPENDENT_REVIEW_ARTIFACT_FILE);
  const artifact = parseJson(
    payloadBytes.toString('utf8'),
    'Independent review artifact payload is invalid JSON.', fail,
  );
  return Object.freeze({artifact,archiveBytes:Buffer.from(archiveBytes),payloadBytes:Buffer.from(payloadBytes),artifactMetadata:artifactCollection});
}

export function validateSelectedCleanReviewV1(context, identity, artifact, fail=defaultFail) {
  const selected = context.dispatch.identity;
  const validation = validateIndependentReviewArtifact(artifact, {
    repository: context.repository,
    prNumber: identity.prNumber,
    branch: identity.branch,
    expectedHead: identity.sourceHead,
    expectedBaseSha: identity.baseSha,
    workflowRunId: selected.independentReviewWorkflowRunId,
    workflowRunAttempt: selected.independentReviewWorkflowRunAttempt,
  });
  if (!validation.valid
    || artifact.payloadSha256 !== selected.independentReviewPayloadSha256
    || artifact.reviewMode !== 'clean-independent'
    || artifact.receipt?.verdict !== 'clean'
    || artifact.receipt?.blocker !== ''
    || !Array.isArray(artifact.receipt?.findings)
    || artifact.receipt.findings.length !== 0) {
    fail('Selected independent review payload is invalid, stale or not clean.', {
      blockers: validation.blockers,
    });
  }
  return Object.freeze({
    workflowRunId: selected.independentReviewWorkflowRunId,
    workflowRunAttempt: selected.independentReviewWorkflowRunAttempt,
    artifactId: selected.independentReviewArtifactId,
    artifactDigest: selected.independentReviewArtifactDigest,
    payloadSha256: selected.independentReviewPayloadSha256,
    reviewMode: artifact.reviewMode,
    findings: Object.freeze([]),
  });
}

// Strict evidence-only entry for a future protected machine reader. No
// compatibility or bootstrap exception is reachable through this function.
// The supplied reader is a trusted code dependency, not part of identity.
export async function readStrictSelectedIndependentReviewV1(input, reader) {
  const fail=defaultFail;
  const keys=['repository','prNumber','branch','sourceHead','baseSha','independentReviewWorkflowRunId',
    'independentReviewWorkflowRunAttempt','independentReviewArtifactId','independentReviewArtifactDigest','independentReviewPayloadSha256'];
  if(!input || typeof input!=='object' || types.isProxy(input) || Object.getPrototypeOf(input)!==Object.prototype ||
    Reflect.ownKeys(input).length!==keys.length ||
    keys.some(key=>!Object.getOwnPropertyDescriptor(input,key) ||
      !Object.hasOwn(Object.getOwnPropertyDescriptor(input,key),'value'))) {
    fail('Strict independent review identity is invalid.');
  }
  const identity=Object.freeze(Object.fromEntries(keys.map(key=>[key,Object.getOwnPropertyDescriptor(input,key).value])));
  if(!identity || identity.repository!==repository ||
    !exactPositiveInteger(identity.prNumber) ||
    typeof identity.branch!=='string' || !identity.branch || identity.branch.length>255 ||
    typeof identity.sourceHead!=='string' || !/^[a-f0-9]{40}$/.test(identity.sourceHead) ||
    typeof identity.baseSha!=='string' || !/^[a-f0-9]{40}$/.test(identity.baseSha) ||
    !exactPositiveInteger(identity.independentReviewWorkflowRunId) ||
    !exactPositiveInteger(identity.independentReviewWorkflowRunAttempt) ||
    !exactPositiveInteger(identity.independentReviewArtifactId) ||
    typeof identity.independentReviewArtifactDigest!=='string' || !/^sha256:[a-f0-9]{64}$/.test(identity.independentReviewArtifactDigest) ||
    typeof identity.independentReviewPayloadSha256!=='string' || !/^[a-f0-9]{64}$/.test(identity.independentReviewPayloadSha256)) {
    fail('Strict independent review identity is invalid.');
  }
  const readerKeys=['apiCollection','apiJson','apiArtifactArchive'];
  if(!reader || typeof reader!=='object' || types.isProxy(reader) || Object.getPrototypeOf(reader)!==Object.prototype)fail('Strict independent review reader is unavailable.');
  const readerDescriptors=readerKeys.map(key=>Object.getOwnPropertyDescriptor(reader,key));
  if(readerDescriptors.some(d=>!d || !Object.hasOwn(d,'value') || typeof d.value!=='function' || types.isProxy(d.value)))fail('Strict independent review reader is unavailable.');
  const transport=Object.freeze(Object.fromEntries(readerKeys.map((key,index)=>[key,readerDescriptors[index].value])));
  const context={owner:'Cheekyfellastef',repo:'stephan-os',repository,dispatch:{identity}};
  const {run,jobs,workflowValidation}=await readSelectedReviewRunV1(context,identity,transport);
  // The incumbent dispatch validator does not alone authenticate the exact
  // coordinator handoff. Machine evidence is held until that binding exists.
  if(run?.event!=='pull_request_target')fail('Strict independent review dispatch handoff is not authenticated.');
  if(!workflowValidation.valid)fail('Strict independent review run is not exact and successful.',{blockers:workflowValidation.blockers});
  if(run?.repository?.id!==1179385578)fail('Strict independent review numeric repository identity does not match.');
  // The shared legacy validator normalizes some identifiers using parseInt.
  // Machine evidence requires exact raw integer identities, not coercion.
  const bound=Array.isArray(run?.pull_requests)&&run.pull_requests.length===1?run.pull_requests[0]:null;
  if(!exactPositiveInteger(run?.id)||run.id!==identity.independentReviewWorkflowRunId||
    !exactPositiveInteger(run?.run_attempt)||run.run_attempt!==identity.independentReviewWorkflowRunAttempt||
    !exactPositiveInteger(bound?.number)||bound.number!==identity.prNumber)
    fail('Strict independent review raw run and PR identities do not match.');
  const {artifact,archiveBytes,payloadBytes,artifactMetadata}=await readSelectedReviewArtifactV1(context,{...transport,strictSelection:true});
  // Machine evidence must retain exact downloaded bytes, not a reconstructed
  // JSON serialization. Native authentication and live source checks are absent.
  try { new TextDecoder('utf-8',{fatal:true}).decode(payloadBytes); }
  catch { fail('Strict independent review payload is not valid UTF-8.'); }
  const summary=validateSelectedCleanReviewV1(context,identity,artifact,fail);
  return Object.freeze({summary,artifact,run,jobs,archiveBytes,payloadBytes,artifactMetadata,
    rawArchiveSha256:sha256(archiveBytes),rawPayloadSha256:sha256(payloadBytes),
    evidenceOnly:true,transportAuthenticationVerified:false,requiresProtectedReader:true,
    repositoryNumericIdentityMatched:true,repositoryNumericIdentityVerified:false,liveSourceTreeVerified:false,nativeReceiptAuthenticated:false,
    approvalGranted:false,installationAuthority:false,signingAuthority:false,mergeAuthority:false});
}
