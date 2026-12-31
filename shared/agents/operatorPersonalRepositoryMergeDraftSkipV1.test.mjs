import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validatePersonalRepositoryCheckRuns, validatePersonalRepositoryInitialDraftSecurityHold,
  validatePersonalRepositoryCheckRunsWithBoundedReread } from './operatorPersonalRepositoryMergeV1.mjs';
import { readyLifecycleFixture, fixtureArtifact, clock } from './fixtures/protectedReadyReviewLifecycleV1.fixture.mjs';
import { sealReadyReviewPayload, readyReviewRunName, READY_REVIEW_HANDOFF_FILE,
  READY_REVIEW_RECEIPT_FILE } from './protectedReadyReviewLifecycleV1.mjs';

function estate(f) {
  // Match the actual authenticated JSON envelope. ZIP buffers are test transport
  // conveniences, not authority fields; metadata/payload/archive hashes stay.
  f.proof = JSON.parse(JSON.stringify(f.proof));
  delete f.proof.handoff.artifact.zip;
  delete f.proof.review.artifact.zip;
  delete f.proof.independent.zip;
  const run = { id: 50, run_attempt: 1, name: 'Stephanos Exact-Head Review',
    path: '.github/workflows/stephanos-exact-head-review.yml', event: 'pull_request_target',
    repository: { full_name: f.identity.repository }, head_sha: f.identity.sourceHead, head_branch: f.identity.branch,
    check_suite_id: 2050, status: 'completed', conclusion: 'skipped', created_at: clock(-120),
    pull_requests: [{ number: f.identity.prNumber, head: { sha: f.identity.sourceHead, ref: f.identity.branch },
      base: { sha: f.identity.baseSha, ref: 'main' } }] };
  const check = { id: 51, name: 'exact-head-review', head_sha: f.identity.sourceHead,
    status: 'completed', conclusion: 'skipped', app: { id: 15368, slug: 'github-actions' },
    check_suite: { id: 2050 }, details_url: `https://github.com/${f.identity.repository}/actions/runs/50/job/51` };
  return { run, check, expected: { ...f.identity, mergeStateStatus: 'CLEAN' } };
}

test('obsolete #2094 clean-boolean draft-skip waiver remains rejected in every merge state', () => {
  const f = readyLifecycleFixture(), e = estate(f);
  for (const mergeStateStatus of ['CLEAN', 'BLOCKED', 'UNSTABLE']) {
    const result = validatePersonalRepositoryCheckRuns([e.check], [e.run], [], { ...e.expected, mergeStateStatus },
      { cleanIndependentReviewProved: true });
    assert.equal(result.valid, false);
    assert.ok(result.blockers.includes('personal-repository-check-run-not-exact-green'));
  }
});

test('a real artifact-bound lifecycle proof supersedes only the precise historical canonical draft skip', () => {
  const f = readyLifecycleFixture(), e = estate(f), before = JSON.stringify(e);
  const result = validatePersonalRepositoryCheckRuns([e.check], [e.run], [], e.expected,
    { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: f.proof });
  assert.equal(result.valid, true, result.blockers.join(','));
  assert.equal(result.evidence[0].disposition, 'reviewed-ready-lifecycle');
  assert.equal(result.evidence[0].conclusion, 'skipped');
  assert.equal(result.evidence[0].workflowRunId, 50);
  assert.equal(result.evidence[0].readyReviewLifecycle.workflowRunId, 200);
  assert.equal(JSON.stringify(e), before);
  for (const altered of [{ ...e.run, event: 'issue_comment' }, { ...e.run, path: '.github/workflows/other.yml' },
    { ...e.run, created_at: clock(99) }, { ...e.run, name: 'Other Review' }]) {
    assert.equal(validatePersonalRepositoryCheckRuns([e.check], [altered], [], e.expected,
      { readyReviewLifecycleEvidence: f.proof }).valid, false);
  }
});

test('lifecycle proof cannot suppress unrelated pending, failed, skipped checks or failed commit statuses', () => {
  const f = readyLifecycleFixture(), e = estate(f);
  for (const [status, conclusion] of [['in_progress', null], ['completed', 'failure'], ['completed', 'skipped']]) {
    const extra = { ...e.check, id: 52, name: 'some-other-required-proof', status, conclusion,
      details_url: `https://github.com/${f.identity.repository}/actions/runs/50/job/52` };
    assert.equal(validatePersonalRepositoryCheckRuns([e.check, extra], [e.run], [], e.expected,
      { readyReviewLifecycleEvidence: f.proof }).valid, false);
  }
  assert.equal(validatePersonalRepositoryCheckRuns([e.check], [e.run], [{ sha: f.identity.sourceHead, state: 'failure' }],
    e.expected, { readyReviewLifecycleEvidence: f.proof }).valid, false);
});

test('missing tree, failed producer, forged clean result and changed source still block the original skip', () => {
  const cases = [
    f => { f.proof.handoff.run.conclusion = 'failure'; },
    f => { f.proof.review.artifact.payload = { ...f.proof.review.artifact.payload, qualification: { ok: true } }; },
    f => { f.proof.review.run.head_sha = f.identity.sourceHead; },
    f => { f.identity = { ...f.identity, sourceTree: '' }; },
  ];
  for (const mutate of cases) {
    const f = readyLifecycleFixture(); mutate(f); const e = estate(f);
    assert.equal(validatePersonalRepositoryCheckRuns([e.check], [e.run], [], e.expected,
      { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: f.proof }).valid, false);
  }
});

// Controlled API-shaped fixtures, never hosted review/READY evidence. The
// canonical workflow bytes are unchanged; only its immutable Git LF form is
// used here, independently of Windows working-copy line endings.
function initialDraftEstate(options = {}) {
  const f = readyLifecycleFixture(options), e = estate(f);
  const name = `stephanos-independent-review-pr-${f.identity.prNumber}-head-${f.identity.sourceHead}-binding-legacy-pull-request-target`;
  const run = { ...structuredClone(e.run), id: 60, name, display_title: name, workflow_id: f.proof.independent.definition.id,
    head_repository: { full_name: f.identity.repository },
    path: '.github/workflows/independent-merge-security-review.yml', check_suite_id: 2060,
    conclusion: 'failure', created_at: clock(-120), updated_at: clock(-110) };
  const check = { ...e.check, id: 61, name: 'independent-security-review', conclusion: 'failure',
    check_suite: { id: 2060 }, details_url: `https://github.com/${f.identity.repository}/actions/runs/60/job/61` };
  const names = ['Set up job', 'Hold draft reviews before installation GitHub API reads',
    'Gate hosted review on its own GitHub installation API budget', 'Check out trusted exact-base reviewer',
    'Check out trusted current-main reviewer', 'Run actions/setup-node@v4',
    'Resolve exact immutable coordinator handoff artifact', 'Download exact immutable coordinator handoff receipt',
    'Build exact workflow-dispatch review preflight', 'Prove bounded specialist policy',
    'Review the complete exact-head and exact-base diff without mutation authority',
    'Upload the exact-run immutable independent review result', 'Surface terminal exact-head findings or pre-artifact failure',
    'Upload exact-run pre-artifact failure receipt', 'Complete job'];
  const job = { id: 61, run_id: 60, run_attempt: 1, head_sha: f.identity.sourceHead,
    name: 'independent-security-review', status: 'completed', conclusion: 'failure',
    steps: names.map((name, i) => ({ name, number: i + 1, status: 'completed',
      conclusion: i === 1 ? 'failure' : i === 0 || i === names.length - 1 ? 'success' : 'skipped' })) };
  const content = readFileSync(new URL('../../.github/workflows/independent-merge-security-review.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const log = ['env:', '  REVIEW_EVENT_KIND: pull_request_target', '  REVIEW_DRAFT_JSON: true', '##[endgroup]',
    '##[warning]INDEPENDENT_REVIEW_DRAFT_PRE_BUDGET_HOLD', '##[error]Process completed with exit code 1.',
    'Cleaning up orphan processes'].map(line => `2026-10-22T11:58:09.0000000Z ${line}`).join('\n') + '\n';
  const hold = { checkId: 61, definition: structuredClone(f.proof.independent.definition), run,
    jobs: { total_count: 1, jobs: [job] }, artifacts: { total_count: 0, artifacts: [] },
    workflowSource: { repository: f.identity.repository, baseSha: f.identity.baseSha,
      path: run.path, gitBlob: '98b1b08881b6640edca788ff0a38be99cf32522a', content },
    log: { runId: 60, jobId: 61, runAttempt: 1, body: log } };
  f.proof.historicalDraftSecurityHolds = [hold];
  return { f, e, run, check, hold, expected: { ...e.expected, mergeStateStatus: 'UNSTABLE' } };
}

function initialDraftResult(x) {
  return validatePersonalRepositoryCheckRuns([x.e.check, x.check], [x.e.run, x.run], [], x.expected,
    { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: x.f.proof });
}

// Reseal only synthetic fixtures so malformed lifecycle combinations are
// rejected by their semantic contract, not merely by a stale payload digest.
function resealFixtureHandoff(x, changes) {
  const { handoff, review } = x.f.proof;
  const { payloadSha256: ignoredHandoffSeal, ...body } = handoff.artifact.payload;
  const payload = sealReadyReviewPayload({ ...body, ...changes });
  handoff.artifact = fixtureArtifact(501, handoff.artifact.metadata.name,
    READY_REVIEW_HANDOFF_FILE, payload, handoff.run, clock(9));
  delete handoff.artifact.zip;
  review.run.display_title = readyReviewRunName({ ...x.f.identity,
    readyRunId: handoff.run.id, handoffSha256: payload.payloadSha256 });
  const { payloadSha256: ignoredReviewSeal, ...receipt } = review.artifact.payload;
  review.artifact = fixtureArtifact(502, review.artifact.metadata.name,
    READY_REVIEW_RECEIPT_FILE, sealReadyReviewPayload({ ...receipt,
      handoffArtifactDigest: handoff.artifact.metadata.digest,
      handoffPayloadSha256: payload.payloadSha256 }), review.run, clock(51));
  delete review.artifact.zip;
}

test('historical draft nonexecution accepts either authenticated current readiness form without rewriting history', () => {
  for (const alreadyReady of [false, true]) {
    for (const engineFindings of [false, true]) {
      const x = initialDraftEstate({ alreadyReady, engineFindings });
      const before = JSON.stringify(x);
      const direct = validatePersonalRepositoryInitialDraftSecurityHold(x.hold, x.f.proof, x.check, x.run, x.expected);
      assert.equal(direct.valid, true, JSON.stringify({ alreadyReady, engineFindings, blocker: direct.blocker }));
      const result = initialDraftResult(x);
      assert.equal(result.valid, true, result.blockers.join(','));
      assert.equal(result.admittedHistoricalDraftSecurityHolds, 1);
      assert.equal(result.evidence[1].conclusion, 'failure');
      assert.equal(result.evidence[1].historicalDraftSecurityHold.reviewExecuted, false);
      assert.equal(result.evidence[1].historicalDraftSecurityHold.mergeAuthority, false);
      assert.equal(x.f.proof.handoff.artifact.payload.beforeDraft, !alreadyReady);
      assert.equal(x.f.proof.handoff.artifact.payload.lifecycleResult,
        alreadyReady ? 'ALREADY_READY' : 'READY_FOR_REVIEW_PROVEN');
      assert.equal(JSON.stringify(x), before);
    }
  }
});

test('all resealed readiness field combinations retain the shared lifecycle contract', () => {
  for (const beforeDraft of [true, false, null]) {
    for (const lifecycleResult of ['READY_FOR_REVIEW_PROVEN', 'ALREADY_READY', 'UNKNOWN']) {
      for (const unresolvedReviewThreads of [0, null, 1]) {
        const x = initialDraftEstate();
        resealFixtureHandoff(x, { beforeDraft, lifecycleResult, unresolvedReviewThreads });
        const valid = (beforeDraft === true && lifecycleResult === 'READY_FOR_REVIEW_PROVEN' && unresolvedReviewThreads === 0)
          || (beforeDraft === false && lifecycleResult === 'ALREADY_READY' && unresolvedReviewThreads === null);
        const direct = validatePersonalRepositoryInitialDraftSecurityHold(x.hold, x.f.proof, x.check, x.run, x.expected);
        assert.equal(direct.valid, valid, JSON.stringify({ beforeDraft, lifecycleResult, unresolvedReviewThreads, blocker: direct.blocker }));
        assert.equal(initialDraftResult(x).valid, valid);
      }
    }
  }
});

test('already-ready evidence cannot admit bootstrap findings, changed identity or actual failed review execution', () => {
  const bootstrap = initialDraftEstate({ alreadyReady: true, bootstrap: true, engineFindings: true });
  assert.equal(initialDraftResult(bootstrap).valid, false);
  for (const mutate of [
    x => { x.f.proof.handoff.ownerComment.user.id += 1; },
    x => { x.f.proof.handoff.artifact.payload.beforeDraft = true; },
    x => { x.f.proof.review.artifact.payload.engineReceipt.verdict = 'STEPHANOS_REVIEW_FAIL'; },
    x => { x.f.proof.review.run.conclusion = 'failure'; },
    x => { x.hold.jobs.jobs[0].steps[1].conclusion = 'success'; },
    x => { x.hold.jobs.jobs[0].steps[10].conclusion = 'failure'; },
    x => { x.hold.artifacts = { total_count: 1, artifacts: [{ id: 99 }] }; },
    x => { x.hold.log.body = x.hold.log.body.replace('REVIEW_DRAFT_JSON: true', 'REVIEW_DRAFT_JSON: false'); },
    x => { x.hold.workflowSource.content += '\n'; },
    x => { x.expected.sourceTree = 'f'.repeat(40); },
    x => { x.run.updated_at = clock(30); },
  ]) {
    const x = initialDraftEstate({ alreadyReady: true });
    mutate(x);
    assert.equal(initialDraftResult(x).valid, false, mutate.toString());
  }
  const x = initialDraftEstate({ alreadyReady: true });
  assert.equal(validatePersonalRepositoryCheckRuns([x.e.check, x.check], [x.e.run, x.run], [], x.expected,
    { cleanIndependentReviewProved: true }).valid, false, 'an old READY observation alone supplies no review proof');
  assert.equal(validatePersonalRepositoryCheckRuns([x.e.check, x.check], [x.e.run, x.run],
    [{ sha: x.expected.sourceHead, state: 'failure' }], x.expected,
    { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: x.f.proof }).valid, false);
});

test('authentic initial draft non-execution plus full READY/CLEAN proof has a typed failure disposition and distinct UNSTABLE cause', () => {
  const x = initialDraftEstate(), before = JSON.stringify(x);
  const positive = validatePersonalRepositoryInitialDraftSecurityHold(x.hold, x.f.proof, x.check, x.run, x.expected);
  assert.equal(positive.valid, true, positive.blocker);
  const result = initialDraftResult(x);
  assert.equal(result.valid, true, result.blockers.join(','));
  assert.equal(result.admittedReviewEscalations, 0);
  assert.equal(result.admittedHistoricalDraftSecurityHolds, 1);
  assert.equal(result.rawMergeStateStatus, 'UNSTABLE');
  assert.equal(result.evidence[0].disposition, 'reviewed-ready-lifecycle');
  assert.equal(result.evidence[1].disposition, 'reviewed-initial-draft-security-hold');
  assert.equal(result.evidence[1].conclusion, 'failure');
  assert.equal(result.evidence[1].historicalDraftSecurityHold.reviewExecuted, false);
  assert.equal(JSON.stringify(x), before);
  x.hold.log.body = '\ufeff' + x.hold.log.body;
  assert.equal(initialDraftResult(x).valid, true, 'one GitHub raw-log BOM is framing, not a digest rewrite');
});

test('the workflow-name form retains exact title binding and the raw historical failure', () => {
  const x = initialDraftEstate();
  x.run.name = 'Independent Merge Security Review';
  const before = JSON.stringify(x);
  assert.equal(validatePersonalRepositoryInitialDraftSecurityHold(x.hold, x.f.proof, x.check, x.run, x.expected).valid, true);
  const result = initialDraftResult(x);
  assert.equal(result.valid, true, result.blockers.join(','));
  assert.equal(result.admittedHistoricalDraftSecurityHolds, 1);
  assert.equal(result.rawMergeStateStatus, 'UNSTABLE');
  assert.equal(result.evidence[1].disposition, 'reviewed-initial-draft-security-hold');
  assert.equal(result.evidence[1].conclusion, 'failure');
  assert.equal(result.evidence[1].historicalDraftSecurityHold.mergeAuthority, false);
  assert.equal(JSON.stringify(x), before);
});

test('both historical run-name forms reject missing or mismatched content-addressed titles', () => {
  for (const workflowName of [false, true]) {
    for (const mutate of [
      x => { delete x.run.display_title; },
      x => { x.run.display_title = ''; },
      x => { x.run.display_title = 'Independent Merge Security Review'; },
      x => { x.run.display_title += ' '; },
      x => { x.run.display_title = x.run.display_title.replace(`pr-${x.expected.prNumber}-`, 'pr-9999-'); },
      x => { x.run.display_title = x.run.display_title.replace(x.expected.sourceHead, 'f'.repeat(40)); },
      x => { x.run.display_title = x.run.display_title.replace('legacy-pull-request-target', 'f'.repeat(64)); },
    ]) {
      const x = initialDraftEstate();
      if (workflowName) x.run.name = 'Independent Merge Security Review';
      mutate(x);
      assert.equal(validatePersonalRepositoryInitialDraftSecurityHold(x.hold, x.f.proof, x.check, x.run, x.expected).valid, false);
      assert.equal(initialDraftResult(x).valid, false, mutate.toString());
    }
  }
});

test('mixed historical run-name forms do not hide a second run without a check', () => {
  for (const workflowName of [false, true]) {
    const x = initialDraftEstate(), title = x.run.display_title;
    if (workflowName) x.run.name = 'Independent Merge Security Review';
    const later = { ...structuredClone(x.run), id: 99, check_suite_id: 9999,
      name: workflowName ? title : 'Independent Merge Security Review', status: 'queued', conclusion: null };
    assert.equal(validatePersonalRepositoryInitialDraftSecurityHold(x.hold, x.f.proof, x.check, x.run, x.expected).valid, true);
    const result = validatePersonalRepositoryCheckRuns([x.e.check, x.check], [x.e.run, x.run, later], [], x.expected,
      { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: x.f.proof });
    assert.equal(result.valid, false);
    assert.equal(result.admittedHistoricalDraftSecurityHolds, 0);
  }
});

test('malformed titles cannot hide later runs in either recognized name form', () => {
  for (const workflowName of [false, true]) {
    for (const laterWorkflowName of [false, true]) {
      for (const display_title of [undefined, '', 'other-title']) {
        const x = initialDraftEstate(), name = laterWorkflowName ? 'Independent Merge Security Review' : x.run.display_title;
        if (workflowName) x.run.name = 'Independent Merge Security Review';
        const later = { ...structuredClone(x.run), id: 99, check_suite_id: 9999,
          name, display_title, status: 'queued', conclusion: null };
        const result = validatePersonalRepositoryCheckRuns([x.e.check, x.check], [x.e.run, x.run, later], [], x.expected,
          { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: x.f.proof });
        assert.equal(result.valid, false);
        assert.equal(result.admittedHistoricalDraftSecurityHolds, 0);
      }
    }
  }
});

test('each missing or changed non-execution predicate refuses both historical run-name forms', () => {
  const mutations = [
    x => { x.f.proof.historicalDraftSecurityHolds = []; },
    x => { x.f.proof.historicalDraftSecurityHolds.push(structuredClone(x.hold)); },
    x => { x.hold.checkId = 999; }, x => { x.hold.definition.id += 1; },
    x => { x.hold.definition.path = '.github/workflows/other.yml'; },
    x => { x.hold.run.run_attempt = 2; }, x => { x.run.event = 'workflow_dispatch'; },
    x => { x.run.name = 'Other Security Review'; },
    x => { x.run.head_sha = 'f'.repeat(40); },
    x => { x.run.head_branch = 'other-branch'; },
    x => { x.run.pull_requests[0].base.sha = 'f'.repeat(40); },
    x => { x.hold.jobs.total_count = 2; }, x => { x.hold.jobs.jobs.push(structuredClone(x.hold.jobs.jobs[0])); },
    x => { x.hold.jobs.jobs[0].steps[1].conclusion = 'success'; },
    x => { x.hold.jobs.jobs[0].steps[2].conclusion = 'failure'; },
    x => { x.hold.jobs.jobs[0].steps[10].conclusion = 'success'; },
    x => { x.hold.jobs.jobs[0].steps.pop(); },
    x => { x.hold.artifacts.total_count = 1; }, x => { x.hold.artifacts.artifacts.push({ id: 1 }); },
    x => { x.hold.workflowSource.baseSha = 'f'.repeat(40); },
    x => { x.hold.workflowSource.gitBlob = 'f'.repeat(40); },
    x => { x.hold.workflowSource.content += '\n'; },
    x => { x.hold.workflowSource.content = x.hold.workflowSource.content.replaceAll('\n', '\r\n'); },
    x => { x.hold.log.body = ''; }, x => { x.hold.log.body = 'x'.repeat(250001); },
    x => { x.hold.log.body = x.hold.log.body.replace('REVIEW_DRAFT_JSON: true', 'REVIEW_DRAFT_JSON: false'); },
    x => { x.hold.log.body = x.hold.log.body.replace('REVIEW_DRAFT_JSON: true', 'REVIEW_DRAFT_JSON: "false"'); },
    x => { x.hold.log.body = x.hold.log.body.replace('REVIEW_EVENT_KIND: pull_request_target', 'REVIEW_EVENT_KIND: workflow_dispatch'); },
    x => { x.hold.log.body = x.hold.log.body.replace('##[warning]', 'echo ::warning::'); },
    x => { x.hold.log.body += x.hold.log.body; },
    x => { x.hold.log.body = x.hold.log.body.replace('Cleaning up orphan processes\n', ''); },
    x => { x.hold.run.updated_at = clock(30); },
    x => { x.f.proof.review.run.conclusion = 'failure'; },
    x => { x.f.proof.independent.payload.reviewMode = 'qualified-operator-bootstrap'; },
    x => { x.expected.sourceTree = 'f'.repeat(40); },
  ];
  for (const workflowName of [false, true]) {
    for (const mutate of mutations) {
      const x = initialDraftEstate();
      if (workflowName) x.run.name = 'Independent Merge Security Review';
      mutate(x);
      assert.equal(initialDraftResult(x).valid, false, mutate.toString());
    }
  }
});

test('a historical draft hold never suppresses other failures or explains an unknown UNSTABLE state', () => {
  for (const [status, conclusion] of [['in_progress', null], ['completed', 'failure'], ['completed', 'skipped']]) {
    const x = initialDraftEstate();
    const extra = { ...x.check, id: 62, name: 'unrelated-check', status, conclusion,
      details_url: `https://github.com/${x.expected.repository}/actions/runs/60/job/62` };
    assert.equal(validatePersonalRepositoryCheckRuns([x.e.check, x.check, extra], [x.e.run, x.run], [], x.expected,
      { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: x.f.proof }).valid, false);
  }
  const x = initialDraftEstate();
  assert.equal(validatePersonalRepositoryCheckRuns([x.e.check, x.check], [x.e.run, x.run],
    [{ sha: x.expected.sourceHead, state: 'failure' }], x.expected,
    { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: x.f.proof }).valid, false);
  assert.equal(validatePersonalRepositoryCheckRuns([x.e.check], [x.e.run], [], x.expected,
    { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: x.f.proof }).valid, false,
  'a successful lifecycle/engine skip alone cannot explain GitHub UNSTABLE');
  for (const mergeStateStatus of ['CLEAN', 'UNSTABLE']) {
    assert.equal(validatePersonalRepositoryCheckRuns([x.e.check, x.check, { ...x.check }], [x.e.run, x.run], [],
      { ...x.expected, mergeStateStatus }, { cleanIndependentReviewProved: true,
        readyReviewLifecycleEvidence: x.f.proof }).valid, false, 'duplicate hold rows never gain authority');
    assert.equal(validatePersonalRepositoryCheckRuns([x.e.check, x.check], [x.e.run, x.run,
      { ...x.run, id: 99, check_suite_id: 9999, status: 'queued', conclusion: null }], [],
    { ...x.expected, mergeStateStatus }, { cleanIndependentReviewProved: true,
      readyReviewLifecycleEvidence: x.f.proof }).valid, false, 'a later run without a check yet is not invisible');
  }
});

test('new non-execution evidence refuses inherited facts, accessors and proxies without invoking them', () => {
  let calls = 0;
  const cases = [x => { x.hold.log = Object.create(x.hold.log); },
    x => { Object.defineProperty(x.hold, 'jobs', { get() { calls++; return {}; } }); },
    x => { x.hold.workflowSource.content = { toString() { calls++; return ''; } }; },
    x => { x.hold.jobs = new Proxy({}, { get() { calls++; }, getPrototypeOf() { calls++; } }); },
    x => { Object.defineProperty(x.f.proof.review, 'run', { get() { calls++; return {}; } }); }];
  for (const mutate of cases) {
    const x = initialDraftEstate(); mutate(x);
    assert.equal(validatePersonalRepositoryInitialDraftSecurityHold(x.hold, x.f.proof, x.check, x.run, x.expected).valid, false);
  }
  assert.equal(calls, 0);
});

test('transient check collection reloads raw review/hold proof for each new snapshot', async () => {
  for (const changed of [false, true]) {
    const x = initialDraftEstate(); let now = 0, reviewReads = 0;
    const result = await validatePersonalRepositoryCheckRunsWithBoundedReread({
      expected: x.expected, options: { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: x.f.proof },
      monotonicNow: () => now, waitBeforeReread: async ms => { now += ms; },
      readSnapshot: async attempt => ({ checkRuns: [x.e.check, x.check],
        workflowRuns: attempt === 1 ? [] : [x.e.run, x.run], commitStatuses: [] }),
      readReviewEvidence: async (_snapshot, attempt) => {
        reviewReads++;
        if (changed && attempt === 2) x.hold.artifacts = { total_count: 1, artifacts: [{ id: 99 }] };
        return x.f.proof;
      },
    });
    assert.equal(reviewReads, 2);
    assert.equal(result.valid, !changed);
    if (changed) assert.ok(result.blockers.includes('personal-repository-check-run-not-exact-green'));
  }
});

test('the whole classifier admits inert dense JSON arrays before any legacy lifecycle callback', () => {
  let calls = 0;
  const poison = (array, method) => {
    const prototype = Object.create(Array.prototype);
    Object.defineProperty(prototype, method, { get() { calls++; return Array.prototype[method]; } });
    Object.setPrototypeOf(array, prototype);
  };
  const mutations = [
    x => { poison(x.f.proof.independent.payload.receipt.findings, 'map'); },
    x => { poison(x.f.proof.review.artifact.payload.engineReceipt.findings, 'every'); },
    x => { Object.defineProperty(x.f.proof.independent.payload.receipt.findings, 'map', {
      get() { calls++; return Array.prototype.map; } }); },
    x => { x.f.proof.independent.payload.receipt.findings = new Array(1); },
    x => { x.f.proof.independent.payload.receipt.findings = new Array(1000000000); },
    x => { x.f.proof.independent.payload.receipt.findings.extra = 1; },
    x => { x.f.proof.independent.payload.receipt.findings.toJSON = () => { calls++; return []; }; },
    x => { const review = x.f.proof.review; Object.defineProperty(x.f.proof, 'review', {
      get() { calls++; return review; } }); },
  ];
  for (const mutate of mutations) {
    const x = initialDraftEstate(); mutate(x);
    assert.equal(initialDraftResult(x).valid, false, mutate.toString());
  }
  assert.equal(calls, 0, 'neither the earlier engine-skip branch nor the new hold branch may execute supplied callbacks');
  const ordinary = initialDraftEstate();
  Object.freeze(ordinary.f.proof.independent.payload.receipt.findings);
  Object.freeze(ordinary.f.proof.review.artifact.payload.engineReceipt.findings);
  assert.equal(initialDraftResult(ordinary).valid, true);
});

test('all historical ordering instants must be canonical finite UTC values before comparison', () => {
  for (const field of ['created_at', 'updated_at']) {
    for (const value of ['not-a-time', '', '0', '2026-02-30T00:00:00Z', '2026-10-22 11:58:00Z',
      '2026-10-22T11:58:00+00:00', '2026-10-22T11:58:00.1234Z', '2026-10-22T11:58:00Z\n', undefined, null, 0, Infinity]) {
      const x = initialDraftEstate(); x.run[field] = value;
      const direct = validatePersonalRepositoryInitialDraftSecurityHold(x.hold, x.f.proof, x.check, x.run, x.expected);
      assert.equal(direct.valid, false, field + ':' + String(value));
      assert.equal(initialDraftResult(x).valid, false);
    }
  }
  for (const mutate of [
    x => { x.run.created_at = clock(-100); },
    x => { x.run.updated_at = clock(-80); },
    x => { x.f.proof.independent.run.created_at = '0'; },
    x => { x.f.proof.handoff.run.created_at = 'not-a-time'; },
    x => { x.f.proof.review.run.created_at = '0'; },
    x => { x.e.run.created_at = '0'; },
    x => { x.e.run.created_at = 'not-a-time'; },
  ]) {
    const x = initialDraftEstate(); mutate(x);
    assert.equal(initialDraftResult(x).valid, false);
  }
  const milliseconds = initialDraftEstate();
  milliseconds.run.created_at = '2026-10-22T11:58:00.123Z';
  assert.equal(initialDraftResult(milliseconds).valid, true, 'canonical milliseconds retain their actual ordering');
});

test('protected classifier retains the draft hold and checks the separately selected later legacy success', () => {
  const make = () => {
    const x = initialDraftEstate({ alreadyReady: true });
    const run = { ...structuredClone(x.f.proof.independent.run), updated_at: clock(-40) };
    const check = { ...structuredClone(x.check), id: 91, conclusion: 'success',
      check_suite: { id: run.check_suite_id }, details_url: x.f.proof.independent.jobs[0].html_url };
    return { x, run, check };
  };
  const evaluate = ({ x, run, check, extra = [], proof = x.f.proof }) =>
    validatePersonalRepositoryCheckRuns([x.e.check, x.check, check], [x.e.run, x.run, run, ...extra], [],
      x.expected, { cleanIndependentReviewProved: true, readyReviewLifecycleEvidence: proof });
  const positive = make(), baseline = JSON.stringify(positive);
  const accepted = evaluate(positive);
  assert.equal(accepted.valid, true, accepted.blockers.join(','));
  assert.equal(accepted.admittedHistoricalDraftSecurityHolds, 1);
  assert.equal(accepted.evidence.find(e => e.workflowRunId === 60).historicalDraftSecurityHold.mergeAuthority, false);
  assert.equal(accepted.evidence.find(e => e.workflowRunId === 90).conclusion, 'success');
  assert.equal(JSON.stringify(positive), baseline);
  for (const mutate of [
    row => { row.run.id += 1; row.check.details_url = row.check.details_url.replace('/90/', '/91/'); },
    row => { row.run.status = 'in_progress'; row.run.conclusion = null; },
    row => { row.run.conclusion = 'failure'; row.check.conclusion = 'failure'; },
    row => { row.run.display_title += '-foreign'; },
    row => { row.run.pull_requests[0].base.sha = 'f'.repeat(40); },
    row => { row.run.head_repository.full_name = 'foreign/clone'; },
    row => { row.run.created_at = clock(-115); },
    row => { row.run.run_attempt = 2; },
    row => { row.extra = [{ ...row.run, id: 92 }]; },
    row => { row.extra = [structuredClone(row.run)]; },
    row => { row.check.app.id = 1; },
    row => { row.proof = null; },
  ]) {
    const row = make(); mutate(row);
    assert.equal(evaluate(row).valid, false, mutate.toString());
  }
});
