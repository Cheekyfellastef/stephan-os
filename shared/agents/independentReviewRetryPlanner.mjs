import {
  INDEPENDENT_REVIEW_WORKFLOW_NAME,
  INDEPENDENT_REVIEW_WORKFLOW_PATH,
} from './operatorMergeApprovalGate.mjs';

export const INDEPENDENT_REVIEW_RETRY_SCHEMA_VERSION = 'stephanos.independent-review-retry-plan.v1';
export const INDEPENDENT_REVIEW_MAX_RUN_ATTEMPT = 2;
export const INDEPENDENT_REVIEW_POST_SPECIALIST_MAX_RUN_ATTEMPT = 3;

export const INDEPENDENT_REVIEW_RETRY_DECISION = Object.freeze({
  INVALID_INPUT: 'INVALID_INPUT',
  NO_MATCHING_RUN: 'NO_MATCHING_RUN',
  WAIT_RUNNING: 'WAIT_RUNNING',
  ALREADY_SUCCESSFUL: 'ALREADY_SUCCESSFUL',
  RERUN_FAILED_JOBS: 'RERUN_FAILED_JOBS',
  RETRY_BUDGET_EXHAUSTED: 'RETRY_BUDGET_EXHAUSTED',
  BLOCKED_CONCLUSION: 'BLOCKED_CONCLUSION',
});

const FULL_SHA = /^[0-9a-f]{40}$/i;
const RETRYABLE_CONCLUSIONS = new Set(['failure']);
const RUNNING_STATES = new Set(['queued', 'in_progress', 'waiting', 'requested', 'pending']);

function text(value) {
  return String(value ?? '').trim();
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 0;
}

function sameSha(left, right) {
  return FULL_SHA.test(text(left))
    && FULL_SHA.test(text(right))
    && text(left).toLowerCase() === text(right).toLowerCase();
}

function normalizedRepository(value) {
  return text(value).toLowerCase();
}

function exactPullRequestBinding(run, pr) {
  const candidates = Array.isArray(run?.pull_requests) ? run.pull_requests : [];
  return candidates.some((candidate) => (
    positiveInteger(candidate?.number) === positiveInteger(pr?.number)
    && text(candidate?.head?.ref) === text(pr?.headRef)
    && sameSha(candidate?.head?.sha, pr?.headSha)
    && text(candidate?.base?.ref) === 'main'
    && sameSha(candidate?.base?.sha, pr?.baseSha)
  ));
}

function exactDynamicRunName(pr) {
  return `stephanos-independent-review-pr-${positiveInteger(pr?.number)}-head-${text(pr?.headSha).toLowerCase()}-binding-legacy-pull-request-target`;
}

function exactRawFeatureIdentity(run, pr) {
  return typeof run?.head_sha === 'string'
    && FULL_SHA.test(run.head_sha)
    && run.head_sha === text(pr?.headSha).toLowerCase()
    && typeof run?.head_branch === 'string'
    && run.head_branch === text(pr?.headRef);
}

function exactDynamicRunBinding(run, pr) {
  const name = exactDynamicRunName(pr);
  const bound = Array.isArray(run?.pull_requests) && run.pull_requests.length === 1
    ? run.pull_requests[0] : null;
  return run?.name === name
    && run?.display_title === name
    && exactRawFeatureIdentity(run, pr)
    && bound?.number === positiveInteger(pr?.number)
    && bound?.head?.ref === text(pr?.headRef)
    && bound?.head?.sha === text(pr?.headSha).toLowerCase()
    && bound?.base?.ref === 'main'
    && bound?.base?.sha === text(pr?.baseSha).toLowerCase();
}

function exactCanonicalRunIdentity(run, { repository, workflowId, pr }) {
  return positiveInteger(run?.id) > 0
    && positiveInteger(run?.workflow_id) === workflowId
    && typeof run?.name === 'string'
    && (text(run.name) === INDEPENDENT_REVIEW_WORKFLOW_NAME || exactDynamicRunBinding(run, pr))
    && text(run?.path) === INDEPENDENT_REVIEW_WORKFLOW_PATH
    && text(run?.event) === 'pull_request_target'
    && normalizedRepository(run?.repository?.full_name) === normalizedRepository(repository)
    && exactPullRequestBinding(run, pr);
}

function exactCanonicalRun(run, context) {
  return exactCanonicalRunIdentity(run, context)
    && Number.isSafeInteger(run?.run_attempt) && run.run_attempt > 0
    && Number.isSafeInteger(run?.run_number) && run.run_number > 0;
}

// Detail hydration is an authority fence, not a retry or dispatch decision.
// A contradictory response must not be discarded as a missing run.
export function assertExactPullRequestTargetRunDetailV1(run, { expectedRunId, workflowId, repository, pr } = {}) {
  if (!Number.isSafeInteger(expectedRunId) || expectedRunId <= 0
    || run?.id !== expectedRunId
    || !Number.isSafeInteger(workflowId) || workflowId <= 0
    || run?.workflow_id !== workflowId
    || !Number.isSafeInteger(run?.run_attempt) || run.run_attempt <= 0
    || !Number.isSafeInteger(run?.run_number) || run.run_number <= 0
    || run?.event !== 'pull_request_target'
    || run?.path !== INDEPENDENT_REVIEW_WORKFLOW_PATH
    || typeof run?.repository?.full_name !== 'string'
    || normalizedRepository(run.repository.full_name) !== normalizedRepository(repository)
    || !exactRawFeatureIdentity(run, pr)
    || !exactCanonicalRun(run, { repository, workflowId, pr })) {
    throw new Error('canonical pull_request_target run detail identity is unproven');
  }
  return run;
}

function compareRuns(left, right) {
  const leftRunNumber = positiveInteger(left?.run_number);
  const rightRunNumber = positiveInteger(right?.run_number);
  if (leftRunNumber !== rightRunNumber) return leftRunNumber - rightRunNumber;
  const leftCreated = Date.parse(text(left?.created_at));
  const rightCreated = Date.parse(text(right?.created_at));
  if (Number.isFinite(leftCreated) && Number.isFinite(rightCreated) && leftCreated !== rightCreated) {
    return leftCreated - rightCreated;
  }
  return positiveInteger(left?.id) - positiveInteger(right?.id);
}

function basePlan({ repository, workflowId, pr }) {
  return {
    schemaVersion: INDEPENDENT_REVIEW_RETRY_SCHEMA_VERSION,
    repository: text(repository),
    prNumber: positiveInteger(pr?.number) || null,
    branch: text(pr?.headRef),
    exactHead: text(pr?.headSha).toLowerCase(),
    exactBase: text(pr?.baseSha).toLowerCase(),
    workflowId: workflowId || null,
    workflowName: INDEPENDENT_REVIEW_WORKFLOW_NAME,
    workflowPath: INDEPENDENT_REVIEW_WORKFLOW_PATH,
    mutationAllowed: false,
    operation: 'none',
    runId: null,
    runAttempt: null,
  };
}

export function planIndependentReviewRetry(input = {}) {
  const repository = text(input.repository);
  const workflow = input.workflow || {};
  const pr = input.pr || {};
  const workflowId = positiveInteger(workflow.id);
  const base = basePlan({ repository, workflowId, pr });
  const valid = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)
    && workflowId > 0
    && text(workflow.name) === INDEPENDENT_REVIEW_WORKFLOW_NAME
    && text(workflow.path) === INDEPENDENT_REVIEW_WORKFLOW_PATH
    && text(workflow.state).toLowerCase() === 'active'
    && positiveInteger(pr.number) > 0
    && text(pr.state).toLowerCase() === 'open'
    && typeof pr.draft === 'boolean'
    && pr.sameRepository === true
    && text(pr.baseRef) === 'main'
    && text(pr.headRef)
    && FULL_SHA.test(text(pr.headSha))
    && FULL_SHA.test(text(pr.baseSha));
  if (!valid) {
    return Object.freeze({
      ...base,
      decision: INDEPENDENT_REVIEW_RETRY_DECISION.INVALID_INPUT,
      reason: 'canonical workflow and exact open same-repository PR identity are required',
    });
  }

  const context = { repository, workflowId, pr };
  const exactRuns = (Array.isArray(input.runs) ? input.runs : [])
    .filter((run) => exactCanonicalRunIdentity(run, context));
  // An exact identity with incomplete or contradictory run chronology is
  // not a missing run. Suppress both retry and missing-run launch decisions.
  const heldAttempt = () => Object.freeze({
    ...base,
    decision: INDEPENDENT_REVIEW_RETRY_DECISION.INVALID_INPUT,
    reason: 'exact canonical review run attempt evidence is missing or contradictory',
  });
  const byRunId = new Map();
  const runNumberOwners = new Map();
  for (const candidate of exactRuns) {
    if (!exactCanonicalRun(candidate, context)) return heldAttempt();
    const id = positiveInteger(candidate.id);
    const attempt = candidate.run_attempt;
    const runNumber = candidate.run_number;
    const owner = runNumberOwners.get(runNumber);
    if (owner !== undefined && owner !== id) return heldAttempt();
    runNumberOwners.set(runNumber, id);
    let group = byRunId.get(id);
    if (!group) {
      group = { runNumber, latest: candidate, attempts: new Map() };
      byRunId.set(id, group);
    } else if (group.runNumber !== runNumber) return heldAttempt();
    const previous = group.attempts.get(attempt);
    if (previous && (text(previous.status).toLowerCase() !== text(candidate.status).toLowerCase()
      || text(previous.conclusion).toLowerCase() !== text(candidate.conclusion).toLowerCase()
      || text(previous.created_at) !== text(candidate.created_at)
      || previous.name !== candidate.name)) return heldAttempt();
    if (!previous) group.attempts.set(attempt, candidate);
    if (attempt > group.latest.run_attempt) group.latest = candidate;
  }
  const run = [...byRunId.values()].map(group => group.latest).sort(compareRuns).at(-1) || null;
  if (!run) {
    return Object.freeze({
      ...base,
      decision: INDEPENDENT_REVIEW_RETRY_DECISION.NO_MATCHING_RUN,
      reason: 'no canonical pull_request_target review run matches the exact PR head and base',
    });
  }

  const runId = positiveInteger(run.id);
  const runAttempt = positiveInteger(run.run_attempt);
  const status = text(run.status).toLowerCase();
  const conclusion = text(run.conclusion).toLowerCase();
  const postSpecialistRetryAllowed = input.postSpecialistRetryAllowed === true;
  const retryLimit = postSpecialistRetryAllowed
    ? INDEPENDENT_REVIEW_POST_SPECIALIST_MAX_RUN_ATTEMPT
    : INDEPENDENT_REVIEW_MAX_RUN_ATTEMPT;
  const selected = {
    ...base,
    runId,
    runAttempt,
    runNumber: positiveInteger(run.run_number) || null,
    runStatus: status,
    runConclusion: conclusion || null,
    postSpecialistRetryAllowed,
    retryLimit,
  };

  if (RUNNING_STATES.has(status) || status !== 'completed') {
    return Object.freeze({
      ...selected,
      decision: INDEPENDENT_REVIEW_RETRY_DECISION.WAIT_RUNNING,
      reason: 'the latest exact canonical review run is not terminal',
    });
  }
  if (conclusion === 'success') {
    return Object.freeze({
      ...selected,
      decision: INDEPENDENT_REVIEW_RETRY_DECISION.ALREADY_SUCCESSFUL,
      reason: 'the latest exact canonical review run is already successful',
    });
  }
  if (!RETRYABLE_CONCLUSIONS.has(conclusion)) {
    return Object.freeze({
      ...selected,
      decision: INDEPENDENT_REVIEW_RETRY_DECISION.BLOCKED_CONCLUSION,
      reason: `review conclusion ${conclusion || 'unknown'} is not eligible for failed-job-only retry`,
    });
  }
  if (runAttempt >= retryLimit) {
    return Object.freeze({
      ...selected,
      decision: INDEPENDENT_REVIEW_RETRY_DECISION.RETRY_BUDGET_EXHAUSTED,
      reason: `review attempt ${runAttempt} reached the bounded retry limit`,
    });
  }
  return Object.freeze({
    ...selected,
    decision: INDEPENDENT_REVIEW_RETRY_DECISION.RERUN_FAILED_JOBS,
    reason: postSpecialistRetryAllowed && runAttempt >= INDEPENDENT_REVIEW_MAX_RUN_ATTEMPT
      ? 'late exact-head specialist evidence admits one final failed-job-only reproof retry'
      : 'the latest exact canonical review failed before a receipt and is eligible for one failed-job-only retry',
    mutationAllowed: true,
    operation: 'rerun-failed-jobs',
  });
}
