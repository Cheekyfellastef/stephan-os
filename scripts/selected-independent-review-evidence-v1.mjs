// Read-only shared evidence collection for the incumbent protected merge caller
// and a future separately qualified release owner. Trusted callers supply the
// existing authenticated read transport, never packet-selected URLs or credentials.
// Successful evidence is not admission, approval, signing or execution authority.
import { createHash } from 'node:crypto';
import { types } from 'node:util';
import {
  INDEPENDENT_REVIEW_WORKFLOW_NAME, INDEPENDENT_REVIEW_WORKFLOW_PATH, INDEPENDENT_REVIEW_JOB,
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
const strictIdentityKeys=['repository','prNumber','branch','sourceHead','baseSha','independentReviewWorkflowRunId',
  'independentReviewWorkflowRunAttempt','independentReviewArtifactId','independentReviewArtifactDigest','independentReviewPayloadSha256'];
const strictBindingKeys=['runId','attempt','repositoryId','headRepositoryId','headSha','headBranch'];
// Only the strict entry's internally validated pre-archive run can mint this
// ephemeral evidence binding. Not a replay store or an authentication grant.
const strictRunBindings=new WeakMap();
function closedOwnData(value,keys){
  if(!value||typeof value!=='object'||types.isProxy(value)||Object.getPrototypeOf(value)!==Object.prototype||
    Reflect.ownKeys(value).length!==keys.length)return null;
  const descriptors=keys.map(key=>Object.getOwnPropertyDescriptor(value,key));
  if(descriptors.some(d=>!d||!d.enumerable||!Object.hasOwn(d,'value')))return null;
  return Object.freeze(Object.fromEntries(keys.map((key,index)=>[key,descriptors[index].value])));
}
function captureStrictIdentity(input,fail){
  const identity=closedOwnData(input,strictIdentityKeys);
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
  return identity;
}
function captureStrictArchiveContext(context,rawBinding,fail){
  const captured=closedOwnData(context,['owner','repo','repository','dispatch']);
  const dispatch=closedOwnData(captured?.dispatch,['identity']);
  if(!captured||!dispatch||captured.owner!=='Cheekyfellastef'||captured.repo!=='stephan-os'||captured.repository!==repository)
    fail('Strict independent review archive context is invalid.');
  const identity=captureStrictIdentity(dispatch.identity,fail);
  const binding=closedOwnData(rawBinding,strictBindingKeys);
  const original=strictRunBindings.get(rawBinding);
  if(!binding||!original||strictIdentityKeys.some(key=>original[key]!==identity[key])||
    !exactPositiveInteger(binding.runId)||binding.runId!==identity.independentReviewWorkflowRunId||
    !exactPositiveInteger(binding.attempt)||binding.attempt!==identity.independentReviewWorkflowRunAttempt||
    binding.repositoryId!==1179385578||binding.headRepositoryId!==1179385578||
    typeof binding.headSha!=='string'||!/^[a-f0-9]{40}$/.test(binding.headSha)||
    typeof binding.headBranch!=='string'||!binding.headBranch||binding.headBranch.length>255||
    binding.headBranch.trim()!==binding.headBranch||/[\x00-\x1f\x7f]/.test(binding.headBranch))
    fail('Strict independent review archive run binding is missing.');
  return {context:{owner:captured.owner,repo:captured.repo,repository:captured.repository,dispatch:{identity}},binding};
}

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
export async function readSelectedReviewArtifactV1(context, { apiCollection, apiArtifactArchive, fail=defaultFail, strictSelection=false, strictRunBinding=null }) {
  if(strictSelection){
    // Strict refusal cannot depend on an injected callback throwing. Keep the
    // existing caller-supplied failure path only for ordinary legacy callers.
    fail=defaultFail;
    const captured=captureStrictArchiveContext(context,strictRunBinding,fail);
    context=captured.context;strictRunBinding=captured.binding;
  }
  const selected = context.dispatch.identity;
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
  if(strictSelection){
    // These exact raw GitHub listing fields bind the selected ZIP to the
    // previously captured workflow run, not an inferred PR head.
    const raw=artifactSet.artifact?.workflow_run;
    if(raw?.id!==strictRunBinding.runId || raw?.repository_id!==strictRunBinding.repositoryId ||
      raw?.head_repository_id!==strictRunBinding.headRepositoryId ||
      raw?.head_branch!==strictRunBinding.headBranch || raw?.head_sha!==strictRunBinding.headSha)
      fail('Strict independent review artifact workflow context does not match.');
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
  const identity=captureStrictIdentity(input,fail);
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
  if(!workflowValidation.valid || run?.status!=='completed' || run?.conclusion!=='success' || !exactPositiveInteger(run?.workflow_id))
    fail('Strict independent review run is not exact and successful.',{blockers:workflowValidation.blockers});
  if(run?.repository?.id!==1179385578)fail('Strict independent review numeric repository identity does not match.');
  // The shared legacy validator normalizes some identifiers using parseInt.
  // Machine evidence requires exact raw integer identities, not coercion.
  const bound=Array.isArray(run?.pull_requests)&&run.pull_requests.length===1?run.pull_requests[0]:null;
  if(!exactPositiveInteger(run?.id)||run.id!==identity.independentReviewWorkflowRunId||
    !exactPositiveInteger(run?.run_attempt)||run.run_attempt!==identity.independentReviewWorkflowRunAttempt||
    !exactPositiveInteger(bound?.number)||bound.number!==identity.prNumber)
    fail('Strict independent review raw run and PR identities do not match.');
  // Bind actual GitHub run context independently of the selected PR source.
  // pull_request_target run head/branch may legitimately differ from the PR.
  const repositoryId=1179385578,headRepositoryId=run?.head_repository?.id;
  const headSha=run?.head_sha,headBranch=run?.head_branch;
  if(bound?.head?.repo?.id!==repositoryId || bound?.base?.repo?.id!==repositoryId ||
    headRepositoryId!==repositoryId || bound?.head?.sha!==identity.sourceHead ||
    bound?.head?.ref!==identity.branch || bound?.base?.sha!==identity.baseSha ||
    bound?.base?.ref!=='main' || typeof headSha!=='string' || !/^[a-f0-9]{40}$/.test(headSha) ||
    typeof headBranch!=='string' || !headBranch || headBranch.length>255 ||
    headBranch.trim()!==headBranch || /[\x00-\x1f\x7f]/.test(headBranch))
    fail('Strict independent review PR repositories and raw workflow head do not match.');
  const reviewJobs=Array.isArray(jobs)?jobs.filter(job=>job?.name===INDEPENDENT_REVIEW_JOB):[];
  const reviewJob=reviewJobs.length===1?reviewJobs[0]:null;
  if(!exactPositiveInteger(reviewJob?.id) || reviewJob?.run_id!==identity.independentReviewWorkflowRunId ||
    reviewJob?.run_attempt!==identity.independentReviewWorkflowRunAttempt ||
    reviewJob?.head_sha!==headSha || reviewJob?.status!=='completed' || reviewJob?.conclusion!=='success')
    fail('Strict independent review raw job identity does not match.');
  const strictRunBinding=Object.freeze({runId:identity.independentReviewWorkflowRunId,
    attempt:identity.independentReviewWorkflowRunAttempt,repositoryId,headRepositoryId,headSha,headBranch});
  strictRunBindings.set(strictRunBinding,identity);
  const {artifact,archiveBytes,payloadBytes,artifactMetadata}=await readSelectedReviewArtifactV1(context,{...transport,strictSelection:true,strictRunBinding});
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

const MAX_PAGES = 20;
const PAGE_SIZE = 100;
const KEYS = Object.freeze(['workflows', 'jobs', 'artifacts']);
const flags = Object.freeze({
  evidenceOnly: true, transportAuthenticationVerified: false,
  producerAuthenticated: false, archiveRead: false, archiveVerified: false,
  approvalGranted: false, signingAuthority: false, installationAuthority: false,
  mergeAuthority: false, executionAuthority: false,
});
const held = reason => Object.freeze({ state: 'PAGINATION_COMPLETENESS_HELD', reason, ...flags });
const plain = value => !!value && typeof value === 'object' &&
  !types.isProxy(value) && Object.getPrototypeOf(value) === Object.prototype;
const own = (value, field) => {
  if (!plain(value)) return undefined;
  const d = Object.getOwnPropertyDescriptor(value, field);
  return d?.enumerable === true && Object.hasOwn(d, 'value') ? d.value : undefined;
};
function denseArray(value, max) {
  if (!value || typeof value !== 'object' || types.isProxy(value) ||
      !Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return null;
  const length = Object.getOwnPropertyDescriptor(value, 'length')?.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > max) return null;
  const items = [];
  for (let i = 0; i < length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !d.enumerable || !Object.hasOwn(d, 'value')) return null;
    items.push(d.value);
  }
  return items;
}

// Pure completeness projection over captured raw page-shaped data. It does not
// authenticate its producer, fetch, download, return item bytes or grant authority.
export function projectSelectedReviewPaginationCompletenessV1(collectionKey, rawPages) {
  if (!KEYS.includes(collectionKey)) return held('COLLECTION_KEY');
  const pages = denseArray(rawPages, MAX_PAGES);
  if (!pages || pages.length === 0) return held('PAGE_SHAPE_OR_BOUND');
  let declared = null, observed = 0;
  const seen = new Set();
  for (let index = 0; index < pages.length; index++) {
    const page = pages[index];
    if (!plain(page)) return held('PAGE_SHAPE_OR_BOUND');
    const total = own(page, 'total_count');
    const items = denseArray(own(page, collectionKey), PAGE_SIZE);
    if (!Number.isSafeInteger(total) || total < 0 || total > MAX_PAGES * PAGE_SIZE)
      return held('DECLARED_TOTAL_UNPROVEN');
    if (declared === null) declared = total;
    else if (declared !== total) return held('DECLARED_TOTAL_CHANGED');
    if (!items) return held('ITEM_SHAPE_OR_BOUND');
    for (const item of items) {
      const id = own(item, 'id');
      if (!Number.isSafeInteger(id) || id <= 0) return held('ITEM_IDENTITY_UNPROVEN');
      if (seen.has(id)) return held('ITEM_IDENTITY_DUPLICATE');
      seen.add(id);
    }
    observed += items.length;
    if (observed > declared) return held('DECLARED_TOTAL_MISMATCH');
    const last = index === pages.length - 1;
    if (items.length < PAGE_SIZE) {
      if (!last) return held('TRAILING_PAGE_AFTER_TERMINAL');
      if (observed !== declared) return held('DECLARED_TOTAL_MISMATCH');
      return Object.freeze({
        state: 'PAGINATION_STRUCTURALLY_COMPLETE_WITHOUT_AUTHORITY',
        collectionKey, pageCount: pages.length, declaredTotalCount: declared,
        observedItemCount: observed, distinctItemCount: seen.size, ...flags,
      });
    }
    if (last) return held('TERMINAL_SHORT_PAGE_UNPROVEN');
  }
  return held('TERMINAL_SHORT_PAGE_UNPROVEN');
}

const REPO = repository;
const PREFIX = '/repos/' + REPO;
const ARCHIVE_MAX = INDEPENDENT_REVIEW_ARTIFACT_MAX_BYTES;
const exactId = v => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const stop = () => { throw new Error('STRICT_RAW_PAGINATION_HELD'); };
const nonblankRawText = value => typeof value === 'string' && value.trim().length > 0;
// All raw rows must be classifiable before a selected match can establish
// uniqueness. Canonical collisions cannot hide behind malformed or padded data.
// Unrelated valid workflow labels and paths retain their exact original bytes.
function requireClassifiableRawRow(key, item) {
  const name = own(item, 'name');
  if (!nonblankRawText(name)) stop();
  if (key === 'workflows') {
    const path = own(item, 'path');
    if (!nonblankRawText(path)) stop();
    if (name.trim() === INDEPENDENT_REVIEW_WORKFLOW_NAME ||
        path.trim() === INDEPENDENT_REVIEW_WORKFLOW_PATH) {
      if (name !== INDEPENDENT_REVIEW_WORKFLOW_NAME ||
          path !== INDEPENDENT_REVIEW_WORKFLOW_PATH ||
          own(item, 'state') !== 'active') stop();
    }
  } else if (key === 'jobs') {
    if (name.trim() === INDEPENDENT_REVIEW_JOB && name !== INDEPENDENT_REVIEW_JOB) stop();
  } else if (key === 'artifacts') {
    // This collection has only the incumbent generated names (current/prior
    // exact attempts); the strict downstream validator checks their identity.
    if (name !== name.trim()) stop();
  } else stop();
}

// This producer binding is source-only: the incumbent read owner supplies
// existing decoded raw JSON and archive transports as code dependencies. No
// network client, auth or credentials here. Legacy collection remains unchanged.
export async function readStrictSelectedReviewThroughRawOwnerV1(identity, rawReader) {
  const repository = own(identity, 'repository');
  const run = own(identity, 'independentReviewWorkflowRunId');
  const attempt = own(identity, 'independentReviewWorkflowRunAttempt');
  const artifact = own(identity, 'independentReviewArtifactId');
  if (repository !== REPO || !exactId(run) || !exactId(attempt) || !exactId(artifact)) stop();
  const rawJson = own(rawReader, 'apiJson');
  const rawArchive = own(rawReader, 'apiArtifactArchive');
  if (typeof rawJson !== 'function' || types.isProxy(rawJson) ||
      typeof rawArchive !== 'function' || types.isProxy(rawArchive)) stop();

  const runPath = PREFIX + '/actions/runs/' + run;
  const steps = Object.freeze([
    [PREFIX + '/actions/workflows', 'workflows'],
    [runPath, null],
    [runPath + '/attempts/' + attempt + '/jobs?filter=all', 'jobs'],
    [runPath + '/artifacts', 'artifacts'],
    [PREFIX + '/actions/artifacts/' + artifact + '/zip', 'archive'],
  ]);
  let phase = 0;
  function take(path, key) {
    if (phase >= steps.length || path !== steps[phase][0] || key !== steps[phase][1]) stop();
    phase++;
  }
  const transport = Object.freeze({
    async apiCollection(path, key) {
      take(path, key);
      const sep = path.includes('?') ? '&' : '?', pages = [], items = [];
      let declared = null;
      const seen = new Set();
      for (let page = 1; page <= MAX_PAGES; page++) {
        const raw = await rawJson(path + sep + 'per_page=100&page=' + page);
        const total = own(raw, 'total_count'), pageItems = denseArray(own(raw, key), PAGE_SIZE);
        if (!Number.isSafeInteger(total) || total < 0 || total > MAX_PAGES * PAGE_SIZE || !pageItems) stop();
        if (declared === null) declared = total;
        else if (total !== declared) stop();
        for (const item of pageItems) {
          const id = own(item, 'id');
          if (!exactId(id) || seen.has(id)) stop();
          requireClassifiableRawRow(key, item);
          seen.add(id);
        }
        // Existing trusted producer decodes raw JSON; only the container is
        // snapshotted here. This is not authentication of nested object bytes.
        const pageSnapshot = Object.freeze({ total_count: total, [key]: Object.freeze(pageItems) });
        pages.push(pageSnapshot); items.push(...pageItems);
        if (items.length > declared) stop();
        if (pageItems.length < PAGE_SIZE) {
          const projected = projectSelectedReviewPaginationCompletenessV1(key, pages);
          if (projected.state !== 'PAGINATION_STRUCTURALLY_COMPLETE_WITHOUT_AUTHORITY') stop();
          return Object.freeze({ items: Object.freeze(items), totalCount: declared });
        }
      }
      stop();
    },
    async apiJson(path) {
      take(path, null);
      return rawJson(path);
    },
    async apiArtifactArchive(path, repo, maxBytes) {
      take(path, 'archive');
      if (repo !== REPO || maxBytes !== ARCHIVE_MAX) stop();
      // Current strict reader independently validates run/job/artifact metadata
      // before this callback; this wrapper establishes no signing or release right.
      return rawArchive(path, repo, maxBytes);
    },
  });
  return readStrictSelectedIndependentReviewV1(identity, transport);
}
