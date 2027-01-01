import { createHash } from 'node:crypto';
import { decodeBoundedSingleJsonArchiveV1 } from './mailboxFreeGoalNominationV1.mjs';
import { readMailboxFreeGitHubJsonV1, readMailboxFreeGitHubArchiveV1 } from './mailboxFreeGitHubEvidenceReaderV1.mjs';
import { CONTROL_TOWER_BUILD_KEYS, CONTROL_TOWER_BUILD_FILE, CONTROL_TOWER_BUILD_WORKFLOW,
  CONTROL_TOWER_OBSERVE_OPERATION, CONTROL_TOWER_OWNER_COMMENT_KEYS,
  validateControlTowerOwnerCommentV1, validateControlTowerBuildRequestV1,
  validateHistoricalControlTowerBuildRequestV1 } from './controlTowerBuildRequestV1.mjs';

const authenticated = new WeakSet();
export const isAuthenticatedControlTowerBuildRequestV1 = request => authenticated.has(request);
const held = blocker => Object.freeze({ ok: false, blocker, request: null });
const SHA = /^[a-f0-9]{40}$/;
const positive = n => Number.isSafeInteger(n) && n > 0;
const main = value => value?.ref === 'refs/heads/main' && SHA.test(value?.object?.sha) ? value.object.sha : '';
const workflow = '/actions/workflows/stephanos-control-tower-build.yml';
const exactRunCreatedAtMs = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return NaN;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return NaN;
  const iso = new Date(ms).toISOString();
  return (value.length === 20 ? iso.replace('.000Z', 'Z') : iso) === value ? ms : NaN;
};

// There is no caller-selected endpoint, executable, free-form operation or goal grant.
// Only this authenticated acquisition path can mint a live request object.
export async function readHistoricalControlTowerBuildRequestV1({
  token, runId, now = () => new Date().toISOString(), fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof token !== 'string' || !token || token.length > 4096) return held('CONTROL_TOWER_READ_CREDENTIAL_UNAVAILABLE');
  if (!positive(runId)) return held('CONTROL_TOWER_BUILD_REQUEST_ID_INVALID');
  try {
    const deadline = AbortSignal.timeout(15000);
    const get = path => readMailboxFreeGitHubJsonV1(fetchImpl, path, token, deadline);
    const definition = await get(workflow);
    if (!positive(definition?.id) || definition.path !== CONTROL_TOWER_BUILD_WORKFLOW || definition.state !== 'active')
      return held('CONTROL_TOWER_BUILD_WORKFLOW_UNAVAILABLE');
    const run = await get('/actions/runs/' + runId);
    if (run.id !== runId || run.workflow_id !== definition.id || run.path !== definition.path
      || run.status !== 'completed' || run.conclusion !== 'success')
      return held('LATEST_CONTROL_TOWER_BUILD_REQUEST_NOT_READY');
    const jobs = await get('/actions/runs/' + run.id + '/jobs?per_page=100');
    if (jobs.total_count !== 2 || !Array.isArray(jobs.jobs) || jobs.jobs.length !== 2
      || !jobs.jobs.every(j => j.run_id === run.id && j.status === 'completed')
      || jobs.jobs.filter(j => j.name === 'request-build' && j.conclusion === 'success').length !== 1
      || jobs.jobs.filter(j => j.name === 'contract-test' && j.conclusion === 'skipped').length !== 1)
      return held('CONTROL_TOWER_BUILD_JOB_ESTATE_INVALID');
    const estate = await get('/actions/runs/' + run.id + '/artifacts?per_page=100');
    const artifact = estate.artifacts?.[0];
    if (estate.total_count !== 1 || !Array.isArray(estate.artifacts) || estate.artifacts.length !== 1
      || !positive(artifact?.id) || artifact.name !== 'stephanos-control-tower-build-' + run.id
      || artifact.expired !== false || !Number.isSafeInteger(artifact.size_in_bytes)
      || artifact.size_in_bytes < 22 || artifact.size_in_bytes > 65536
      || artifact.workflow_run?.id !== run.id || artifact.workflow_run?.repository_id !== 1179385578
      || artifact.workflow_run?.head_repository_id !== 1179385578
      || artifact.workflow_run?.head_sha !== run.head_sha || artifact.workflow_run?.head_branch !== 'main')
      return held('CONTROL_TOWER_BUILD_ARTIFACT_INVALID');
    const archive = await readMailboxFreeGitHubArchiveV1(fetchImpl, artifact.id, token, deadline);
    const digest = createHash('sha256').update(archive).digest('hex');
    if (archive.length !== artifact.size_in_bytes || artifact.digest !== 'sha256:' + digest)
      return held('CONTROL_TOWER_BUILD_ARTIFACT_DIGEST_INVALID');
    const request = decodeBoundedSingleJsonArchiveV1(archive, CONTROL_TOWER_BUILD_FILE,
      run.event === 'issue_comment' ? CONTROL_TOWER_OWNER_COMMENT_KEYS : CONTROL_TOWER_BUILD_KEYS);
    const validation = validateHistoricalControlTowerBuildRequestV1(request, run, run.head_sha, now());
    if (!validation.ok) return held(validation.blocker);
    return Object.freeze({ ok: true, blocker: '', request: Object.freeze({
      ...request, artifactId: artifact.id, artifactSha256: digest,
      proofRef: 'https://github.com/Cheekyfellastef/stephan-os/actions/runs/' + run.id,
    }) });
  } catch { return held('CONTROL_TOWER_AUTHENTICATED_BUILD_READ_FAILED'); }
}

export async function readControlTowerBuildRequestV1({
  token, now = () => new Date().toISOString(), fetchImpl = globalThis.fetch, isRecorded = () => false,
  observationOnly = false, isRequestRecorded = () => false,
} = {}) {
  if (typeof token !== 'string' || !token || token.length > 4096) return held('CONTROL_TOWER_READ_CREDENTIAL_UNAVAILABLE');
  if (typeof observationOnly !== 'boolean') return held('CONTROL_TOWER_REQUEST_OPERATION_FILTER_INVALID');
  try {
    const deadline = AbortSignal.timeout(15000);
    const get = path => readMailboxFreeGitHubJsonV1(fetchImpl, path, token, deadline);
    const first = main(await get('/git/ref/heads/main'));
    if (!first) return held('CONTROL_TOWER_MAIN_UNPROVEN');
    const definition = await get(workflow);
    if (!positive(definition?.id) || definition.path !== CONTROL_TOWER_BUILD_WORKFLOW || definition.state !== 'active')
      return held('CONTROL_TOWER_BUILD_WORKFLOW_UNAVAILABLE');
    // Issue-comment triggers create skipped runs for unrelated comments. The
    // authenticated API filters successful runs BEFORE the unchanged ten-run
    // bound, so unrelated discussion cannot crowd out an admitted request.
    const list = await get(workflow + '/runs?status=success&per_page=10&head_sha=' + first);
    if (!Array.isArray(list.workflow_runs) || !Number.isSafeInteger(list.total_count)
      || list.total_count < 0 || list.workflow_runs.length !== Math.min(list.total_count, 10))
      return held('CONTROL_TOWER_RUN_INVENTORY_INVALID');
    if (typeof isRecorded !== 'function' || typeof isRequestRecorded !== 'function') return held('CONTROL_TOWER_REQUEST_HISTORY_INVALID');
    const observedAt = Date.parse(now());
    const cutoff = observedAt - 600000;
    if (!Number.isFinite(cutoff)) return held('CONTROL_TOWER_BUILD_CLOCK_INVALID');
    // The successful current-head query is a bounded, newest-first inventory.
    // Refuse contradictions before consulting history or opening an artifact;
    // silently filtering a malformed row can conceal the oldest eligible run.
    const inventory = [];
    const seen = new Set();
    let previousCreatedAt = Infinity;
    for (const row of list.workflow_runs) {
      const createdAt = exactRunCreatedAtMs(row?.created_at);
      if (!positive(row?.id) || seen.has(row.id) || !positive(row.run_attempt)
        || row.workflow_id !== definition.id || row.path !== definition.path || row.head_sha !== first
        || row.status !== 'completed' || row.conclusion !== 'success'
        || !['workflow_dispatch', 'push', 'issue_comment', 'pull_request'].includes(row.event)
        || !Number.isFinite(createdAt) || createdAt > observedAt || createdAt > previousCreatedAt)
        return held('CONTROL_TOWER_RUN_INVENTORY_INVALID');
      seen.add(row.id);
      inventory.push({ row, createdAt });
      previousCreatedAt = createdAt;
    }
    if (list.total_count > 10 && previousCreatedAt >= cutoff)
      return held('CONTROL_TOWER_BUILD_ACTIVE_WINDOW_OVERFLOW');
    // A legitimate pull_request contract-test run is not an execution intent.
    // Equal timestamps are ordered by run ID, independent of provider tie order.
    const candidates = inventory.filter(({ row, createdAt }) =>
      createdAt >= cutoff && ['workflow_dispatch', 'push', 'issue_comment'].includes(row.event)
      && !isRecorded(row.id))
      .sort((a, b) => a.createdAt - b.createdAt || a.row.id - b.row.id)
      .map(({ row }) => row);
    if (!candidates.length) return held('NO_CONTROL_TOWER_BUILD_REQUEST');
    // When the ORIGINAL ledger retains an unresolved build, a new build must
    // not starve a later read-only inspection. Inspect at most the existing
    // ten-run bound under the same deadline. Skip only AFTER full artifact
    // authentication; skipped runs remain unseen, unreserved and unexecuted.
    for (const candidate of candidates) {
      const run = await get('/actions/runs/' + candidate.id);
      if (run.id !== candidate.id || run.workflow_id !== definition.id || run.path !== definition.path
        || run.head_sha !== first || run.status !== 'completed' || run.conclusion !== 'success'
        || run.event !== candidate.event || run.run_attempt !== candidate.run_attempt
        || run.created_at !== candidate.created_at)
        return held('LATEST_CONTROL_TOWER_BUILD_REQUEST_NOT_READY');
      const jobs = await get('/actions/runs/' + run.id + '/jobs?per_page=100');
      if (jobs.total_count !== 2 || !Array.isArray(jobs.jobs) || jobs.jobs.length !== 2
        || !jobs.jobs.every(j => j.run_id === run.id && j.status === 'completed')
        || jobs.jobs.filter(j => j.name === 'request-build' && j.conclusion === 'success').length !== 1
        || jobs.jobs.filter(j => j.name === 'contract-test' && j.conclusion === 'skipped').length !== 1)
        return held('CONTROL_TOWER_BUILD_JOB_ESTATE_INVALID');
      const estate = await get('/actions/runs/' + run.id + '/artifacts?per_page=100');
      const artifact = estate.artifacts?.[0];
      if (estate.total_count !== 1 || !Array.isArray(estate.artifacts) || estate.artifacts.length !== 1
        || !positive(artifact?.id) || artifact.name !== 'stephanos-control-tower-build-' + run.id
        || artifact.expired !== false || !Number.isSafeInteger(artifact.size_in_bytes)
        || artifact.size_in_bytes < 22 || artifact.size_in_bytes > 65536
        || artifact.workflow_run?.id !== run.id || artifact.workflow_run?.repository_id !== 1179385578
        || artifact.workflow_run?.head_repository_id !== 1179385578
        || artifact.workflow_run?.head_sha !== first || artifact.workflow_run?.head_branch !== 'main')
        return held('CONTROL_TOWER_BUILD_ARTIFACT_INVALID');
      const archive = await readMailboxFreeGitHubArchiveV1(fetchImpl, artifact.id, token, deadline);
      const digest = createHash('sha256').update(archive).digest('hex');
      if (archive.length !== artifact.size_in_bytes || artifact.digest !== 'sha256:' + digest)
        return held('CONTROL_TOWER_BUILD_ARTIFACT_DIGEST_INVALID');
      const request = decodeBoundedSingleJsonArchiveV1(archive, CONTROL_TOWER_BUILD_FILE,
        run.event === 'issue_comment' ? CONTROL_TOWER_OWNER_COMMENT_KEYS : CONTROL_TOWER_BUILD_KEYS);
      const validation = validateControlTowerBuildRequestV1(request, run, first, now());
      if (!validation.ok) return held(validation.blocker);
      if (run.event === 'issue_comment') {
        // The immutable event/artifact alone is not a current comment readback.
        // Fetch exact API identities, never a URL or identity supplied by chat.
        const comment = await get('/issues/comments/' + request.ownerCommentId);
        const issue = await get('/issues/' + request.ownerCommentIssueNumber);
        const commentProof = validateControlTowerOwnerCommentV1(comment, issue, first, now());
        if (!commentProof.ok || comment.id !== request.ownerCommentId
          || commentProof.operation !== request.operation || commentProof.createdAtUtc !== request.createdAtUtc
          || commentProof.expiresAtUtc !== request.expiresAtUtc
          || createHash('sha256').update(comment.body).digest('hex') !== request.ownerCommentSha256)
          return held('CONTROL_TOWER_OWNER_COMMENT_READBACK_INVALID');
      }
      const last = main(await get('/git/ref/heads/main'));
      if (last !== first) return held('CONTROL_TOWER_MAIN_MOVED');
      const closingValidation = validateControlTowerBuildRequestV1(request, run, last, now());
      if (!closingValidation.ok) return held(closingValidation.blocker);
      if (isRequestRecorded(request.requestId)) continue;
      if (observationOnly && request.operation !== CONTROL_TOWER_OBSERVE_OPERATION) continue;
      const bound = Object.freeze({ ...request, artifactId: artifact.id, artifactSha256: digest,
        proofRef: 'https://github.com/Cheekyfellastef/stephan-os/actions/runs/' + run.id });
      authenticated.add(bound);
      return Object.freeze({ ok: true, blocker: '', request: bound });
    }
    return held('NO_CONTROL_TOWER_BUILD_REQUEST');
  } catch { return held('CONTROL_TOWER_AUTHENTICATED_BUILD_READ_FAILED'); }
}
