import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { preflightBeforeProtectedApproval, loadReadyReviewForCheckSnapshot } from './operator-protected-personal-repository-merge.mjs';
import { PERSONAL_REPOSITORY_REQUIRED_WORKFLOWS, validatePersonalRepositoryConversationState, validatePersonalRepositoryEvidence } from '../shared/agents/operatorPersonalRepositoryMergeV1.mjs';
import { readyLifecycleFixture, clock } from '../shared/agents/fixtures/protectedReadyReviewLifecycleV1.fixture.mjs';

function preApprovalFixture({ lifecycleIdentity = null } = {}) {
  const repository = 'Cheekyfellastef/stephan-os';
  const identity = lifecycleIdentity ? {
    prNumber: lifecycleIdentity.prNumber,
    branch: lifecycleIdentity.branch,
    sourceHead: lifecycleIdentity.sourceHead,
    sourceTree: lifecycleIdentity.sourceTree,
    baseSha: lifecycleIdentity.baseSha,
  } : { prNumber: 3178, branch: 'feature/r7-test', sourceHead: 'a'.repeat(40),
    sourceTree: 'c'.repeat(40), baseSha: 'b'.repeat(40) };
  const context = { repository, dispatch: { identity } };
  const state = {
    pullRequest: { number: identity.prNumber, state: 'open', draft: false,
      head: { ref: identity.branch, sha: identity.sourceHead, repo: { full_name: repository } },
      base: { ref: 'main', sha: identity.baseSha, repo: { full_name: repository } } },
    liveMainRef: { object: { sha: identity.baseSha } },
    headCommit: { sha: identity.sourceHead, tree: { sha: identity.sourceTree } },
    review: { mergeable: 'MERGEABLE', mergeStateStatus: 'UNSTABLE', unresolvedThreadCount: 0, reviewDecision: null },
  };
  const definitions = PERSONAL_REPOSITORY_REQUIRED_WORKFLOWS.map((required, index) => ({
    id: 700 + index, name: required.name, path: required.path, state: 'active',
  }));
  const workflows = [
    { id: 100, name: 'Stephanos Exact-Head Review', path: '.github/workflows/stephanos-exact-head-review.yml', conclusion: 'failure' },
    { id: 101, name: 'Independent Merge Security Review', path: '.github/workflows/independent-merge-security-review.yml', conclusion: 'success' },
    ...PERSONAL_REPOSITORY_REQUIRED_WORKFLOWS.map((required, index) => ({
      id: 200 + index, ...required, workflow_id: definitions[index].id, conclusion: 'success',
    })),
  ].map((run) => ({ ...run, run_attempt: 1, check_suite_id: run.id + 1000,
    repository: { full_name: repository }, head_sha: identity.sourceHead,
    event: run.event || 'pull_request_target', status: 'completed',
    created_at: '2026-10-22T11:59:00.000Z',
    pull_requests: [{ number: identity.prNumber, head: state.pullRequest.head, base: state.pullRequest.base }] }));
  const snapshot = { workflowRuns: workflows, commitStatuses: [], checkRuns: workflows.map((run, index) => ({
    id: run.id + 2000, name: index ? 'independent-security-review' : 'exact-head-review',
    head_sha: identity.sourceHead, app: { id: 15368, slug: 'github-actions' },
    check_suite: { id: run.check_suite_id }, status: 'completed', conclusion: run.conclusion,
    details_url: `https://github.com/${repository}/actions/runs/${run.id}/job/${run.id + 2000}`,
  })) };
  const events = [];
  const adapters = {
    readExecution: async () => { events.push('execution'); return { definitions }; },
    readIdentity: async () => { events.push('identity'); return structuredClone(state); },
    readReview: async () => { events.push('review'); return { reviewMode: 'clean-independent', findings: [] }; },
    readChecks: async () => { events.push('checks'); return structuredClone(snapshot); },
  };
  return { context, state, snapshot, definitions, events, adapters };
}

test('pre-approval check rejects the R7 stale attached security failure despite clean selected review', async () => {
  const f = preApprovalFixture();
  f.snapshot.checkRuns[1].conclusion = 'failure';
  f.snapshot.workflowRuns[1].conclusion = 'failure';
  await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters), (error) =>
    error.details?.blockers?.includes('personal-repository-check-run-not-exact-green'));
  assert.deepEqual(f.events, ['execution', 'identity', 'review', 'checks']);
});

test('pre-approval success rechecks live identity and has no approval or mutation authority', async () => {
  const f = preApprovalFixture();
  const result = await preflightBeforeProtectedApproval(f.context, f.adapters);
  assert.deepEqual(f.events, ['execution', 'identity', 'review', 'checks', 'identity', 'checks', 'identity', 'review', 'execution']);
  assert.equal(result.checkEvidence.length, 2 + PERSONAL_REPOSITORY_REQUIRED_WORKFLOWS.length);
  assert.equal(result.requiredWorkflowEvidence.length, PERSONAL_REPOSITORY_REQUIRED_WORKFLOWS.length);
  assert.equal(result.operatorApproval, false);
  assert.equal(result.mutationAuthority, false);
  assert.equal(result.finalRevalidationRequired, true);
  assert.equal(result.advisoryOnly, true);
});

test('pre-approval resolves an exact historical draft skip only through fresh authentic READY-review proof', async () => {
  const lifecycle = readyLifecycleFixture();
  // Production returns JSON metadata/payload/archive hashes, not fixture-only
  // transport ZIP buffers. Keep all sealed authority fields and assertions.
  lifecycle.proof = JSON.parse(JSON.stringify(lifecycle.proof));
  delete lifecycle.proof.handoff.artifact.zip;
  delete lifecycle.proof.review.artifact.zip;
  delete lifecycle.proof.independent.zip;
  const skipped = (fixture) => {
    fixture.state.review.mergeStateStatus = 'CLEAN';
    fixture.snapshot.workflowRuns[0].conclusion = 'skipped';
    fixture.snapshot.checkRuns[0].conclusion = 'skipped';
  };

  const missing = preApprovalFixture({ lifecycleIdentity: lifecycle.identity });
  skipped(missing);
  missing.adapters.readReadyReview = async () => null;
  await assert.rejects(preflightBeforeProtectedApproval(missing.context, missing.adapters), (error) =>
    error.details?.blockers?.includes('personal-repository-check-run-not-exact-green'));

  const admitted = preApprovalFixture({ lifecycleIdentity: lifecycle.identity });
  skipped(admitted);
  let lifecycleReads = 0;
  admitted.adapters.readReadyReview = async (_context, { snapshot, expected }) => {
    lifecycleReads += 1;
    assert.equal(snapshot.workflowRuns[0].id, 100);
    assert.equal(expected.sourceHead, lifecycle.identity.sourceHead);
    return lifecycle.proof;
  };
  const result = await preflightBeforeProtectedApproval(admitted.context, admitted.adapters);
  assert.equal(lifecycleReads, 2);
  assert.equal(result.checkEvidence.some((item) => item.disposition === 'reviewed-ready-lifecycle'), true);

  const changed = preApprovalFixture({ lifecycleIdentity: lifecycle.identity });
  skipped(changed);
  let changedReads = 0;
  changed.adapters.readReadyReview = async () => {
    changedReads += 1;
    if (changedReads === 1) return lifecycle.proof;
    const stale = structuredClone(lifecycle.proof);
    stale.review.run.head_sha = 'd'.repeat(40);
    return stale;
  };
  await assert.rejects(preflightBeforeProtectedApproval(changed.context, changed.adapters), (error) =>
    error.details?.blockers?.includes('personal-repository-check-run-not-exact-green'));
  assert.equal(changedReads, 2);
});

async function initialDraftPreApprovalFixture() {
  const lifecycle = readyLifecycleFixture(), f = preApprovalFixture({ lifecycleIdentity: lifecycle.identity });
  const proof = JSON.parse(JSON.stringify(lifecycle.proof));
  delete proof.handoff.artifact.zip; delete proof.review.artifact.zip; delete proof.independent.zip;
  f.snapshot.workflowRuns[0].conclusion = 'skipped'; f.snapshot.checkRuns[0].conclusion = 'skipped';
  const run = f.snapshot.workflowRuns[1], check = f.snapshot.checkRuns[1];
  const name = `stephanos-independent-review-pr-${lifecycle.identity.prNumber}-head-${lifecycle.identity.sourceHead}-binding-legacy-pull-request-target`;
  Object.assign(run, { name, display_title: name, head_branch: lifecycle.identity.branch,
    head_repository: { full_name: lifecycle.identity.repository },
    workflow_id: proof.independent.definition.id, conclusion: 'failure', created_at: clock(-120), updated_at: clock(-110) });
  check.conclusion = 'failure';
  const source = (await readFile(new URL('../.github/workflows/independent-merge-security-review.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  // GitHub's own setup/teardown frame surrounds the unchanged workflow steps.
  const stepNames = ['Set up job', ...[...source.matchAll(/^      - (name|uses): (.+)$/gm)]
    .map(match => match[1] === 'name' ? match[2] : 'Run ' + match[2]), 'Complete job'];
  const job = { id: check.id, run_id: run.id, run_attempt: 1, head_sha: run.head_sha,
    name: 'independent-security-review', status: 'completed', conclusion: 'failure',
    steps: stepNames.map((name, i) => ({ name, number: i + 1, status: 'completed',
      conclusion: i === 1 ? 'failure' : i === 0 || i === stepNames.length - 1 ? 'success' : 'skipped' })) };
  const log = ['env:', '  REVIEW_EVENT_KIND: pull_request_target', '  REVIEW_DRAFT_JSON: true', '##[endgroup]',
    '##[warning]INDEPENDENT_REVIEW_DRAFT_PRE_BUDGET_HOLD', '##[error]Process completed with exit code 1.',
    'Cleaning up orphan processes'].map(line => `2026-10-22T11:58:09.0000000Z ${line}`).join('\n') + '\n';
  const transport = { run: structuredClone(run), jobs: { total_count: 1, jobs: [job] },
    artifacts: { total_count: 0, artifacts: [] }, proof, log,
    source: { path: run.path, sha: '98b1b08881b6640edca788ff0a38be99cf32522a', encoding: 'base64',
      content: Buffer.from(source).toString('base64') } };
  const calls = [];
  const api = async path => {
    calls.push(path);
    if (path === '/actions/workflows/independent-merge-security-review.yml') return structuredClone(proof.independent.definition);
    if (path === `/actions/runs/${run.id}`) return structuredClone(transport.run);
    if (path.startsWith(`/actions/runs/${run.id}/attempts/1/jobs?`)) return structuredClone(transport.jobs);
    if (path.startsWith(`/actions/runs/${run.id}/artifacts?`)) return structuredClone(transport.artifacts);
    if (path === `/contents/.github/workflows/independent-merge-security-review.yml?ref=${lifecycle.identity.baseSha}`)
      return structuredClone(transport.source);
    throw Error('unexpected non-fixed GET: ' + path);
  };
  f.adapters.readReadyReview = (context, options) => loadReadyReviewForCheckSnapshot(context, {
    ...options, api, readJobLog: async id => { assert.equal(id, check.id); calls.push('log:' + id); return transport.log; },
    loadLifecycle: async input => {
      assert.deepEqual(input.skippedRunIds, [100, 101]);
      assert.equal(input.selectedReview, context.dispatch.identity);
      return structuredClone(transport.proof);
    },
  });
  return { ...f, transport, calls };
}

test('pre-approval authenticates and refreshes the original prebudget hold through fixed read-only provenance reads', async () => {
  for (const workflowName of [false, true]) {
    const f = await initialDraftPreApprovalFixture();
    if (workflowName) f.snapshot.workflowRuns[1].name = f.transport.run.name = 'Independent Merge Security Review';
    const result = await preflightBeforeProtectedApproval(f.context, f.adapters);
    const historical = result.checkEvidence.find(item => item.name === 'independent-security-review');
    assert.equal(historical.disposition, 'reviewed-initial-draft-security-hold');
    assert.equal(historical.conclusion, 'failure');
    assert.equal(historical.historicalDraftSecurityHold.mergeAuthority, false);
    assert.equal(f.calls.filter(path => path === '/actions/runs/101').length, 2);
    assert.equal(f.calls.filter(path => path === 'log:2101').length, 2);
    assert.equal(result.operatorApproval, false);
    assert.equal(result.mutationAuthority, false);
    assert.equal(f.state.review.mergeStateStatus, 'UNSTABLE');
  }
});

test('historical hold collection requires exact display title before provenance reads', async () => {
  for (const workflowName of [false, true]) {
    for (const mutate of [
      run => { delete run.display_title; },
      run => { run.display_title = 'Independent Merge Security Review'; },
      run => { run.display_title += ' '; },
      run => { run.display_title = run.display_title.replace(run.head_sha, 'f'.repeat(40)); },
      run => { run.display_title = run.display_title.replace('legacy-pull-request-target', 'f'.repeat(64)); },
      run => { run.name = 'Other Security Review'; },
    ]) {
      const f = await initialDraftPreApprovalFixture(), run = f.snapshot.workflowRuns[1];
      if (workflowName) run.name = 'Independent Merge Security Review';
      mutate(run);
      const result = await loadReadyReviewForCheckSnapshot(f.context, {
        snapshot: { checkRuns: [f.snapshot.checkRuns[1]], workflowRuns: [run], commitStatuses: [] },
        expected: { ...f.context.dispatch.identity, repository: f.context.repository, mergeStateStatus: 'UNSTABLE' },
        cleanIndependentReviewProved: true,
        loadLifecycle: async () => assert.fail('mismatched title must not load lifecycle proof'),
        api: async () => assert.fail('mismatched title must not read provenance'),
      });
      assert.equal(result, null, mutate.toString());
      assert.deepEqual(f.calls, []);
    }
  }
});

test('historical hold collection counts mixed run-name forms before loading provenance', async () => {
  for (const workflowName of [false, true]) {
    const f = await initialDraftPreApprovalFixture(), run = f.snapshot.workflowRuns[1];
    if (workflowName) run.name = f.transport.run.name = 'Independent Merge Security Review';
    f.snapshot.workflowRuns.push({ ...structuredClone(run), id: 102, check_suite_id: 9999,
      name: workflowName ? run.display_title : 'Independent Merge Security Review', status: 'queued', conclusion: null });
    await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters), /Initial draft security run inventory is ambiguous/);
    assert.deepEqual(f.calls, []);
  }
});

test('historical hold collection retains malformed runs in either name form in its ambiguity inventory', async () => {
  for (const workflowName of [false, true]) {
    for (const laterWorkflowName of [false, true]) {
      for (const display_title of [undefined, '', 'other-title']) {
        const f = await initialDraftPreApprovalFixture(), run = f.snapshot.workflowRuns[1];
        const name = laterWorkflowName ? 'Independent Merge Security Review' : run.display_title;
        if (workflowName) run.name = f.transport.run.name = 'Independent Merge Security Review';
        f.snapshot.workflowRuns.push({ ...structuredClone(run), id: 102, check_suite_id: 9999,
          name, display_title, status: 'queued', conclusion: null });
        await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters), /Initial draft security run inventory is ambiguous/);
        assert.deepEqual(f.calls, []);
      }
    }
  }
});

test('pre-approval refuses refreshed run, artifact, log, source or lifecycle drift instead of reusing an initial disposition', async () => {
  for (const mutate of [
    f => { f.transport.run.run_attempt = 2; },
    f => { f.transport.artifacts = { total_count: 1, artifacts: [{ id: 12 }] }; },
    f => { f.transport.log = f.transport.log.replace('REVIEW_DRAFT_JSON: true', 'REVIEW_DRAFT_JSON: false'); },
    f => { f.transport.source.sha = 'f'.repeat(40); },
    f => { f.transport.proof.review.run.conclusion = 'failure'; },
  ]) {
    const f = await initialDraftPreApprovalFixture(); const read = f.adapters.readIdentity; let reads = 0;
    f.adapters.readIdentity = async context => { if (++reads === 2) mutate(f); return read(context); };
    await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters), mutate.toString());
    assert.equal(f.events.filter(event => event === 'checks').length, 2);
  }
});

test('the collector refuses ambiguous old holds and incomplete artifact/source responses', async () => {
  for (const mutate of [
    f => { f.snapshot.workflowRuns.push({ ...f.snapshot.workflowRuns[1], id: 102 }); },
    f => { f.transport.artifacts = { total_count: 1, artifacts: [] }; },
    f => { f.transport.source.path = '.github/workflows/other.yml'; },
    f => { f.transport.source.content = 'not base64?'; },
  ]) {
    const f = await initialDraftPreApprovalFixture(); mutate(f);
    await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters), mutate.toString());
  }
});

test('pre-approval stops on a consumed attempt before collecting or approving anything', async () => {
  const f = preApprovalFixture();
  f.adapters.readExecution = async () => { throw Error('prior attempt consumed'); };
  await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters), /prior attempt consumed/);
  assert.deepEqual(f.events, []);
});

test('pre-approval rereads newly pending or failed checks after identity refresh', async () => {
  for (const conclusion of [null, 'failure']) {
    const f = preApprovalFixture();
    const readIdentity = f.adapters.readIdentity;
    let observations = 0;
    f.adapters.readIdentity = async () => {
      if (++observations === 2) {
        f.state.review.mergeStateStatus = 'BLOCKED';
        f.snapshot.checkRuns[1].status = conclusion === null ? 'in_progress' : 'completed';
        f.snapshot.checkRuns[1].conclusion = conclusion;
      }
      return readIdentity();
    };
    await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters), (error) =>
      error.details?.blockers?.includes(conclusion === null
        ? 'personal-repository-check-run-not-terminal' : 'personal-repository-check-run-not-exact-green'));
    assert.equal(f.events.filter((event) => event === 'checks').length, 2);
  }
});

test('pre-approval rechecks source identity and merge state after the second check read', async () => {
  for (const move of [
    state => { state.pullRequest.head.sha = 'd'.repeat(40); },
    state => { state.review.mergeStateStatus = 'BLOCKED'; },
  ]) {
    const f = preApprovalFixture(); const read = f.adapters.readChecks;
    let reads = 0;
    f.adapters.readChecks = async () => { const value = await read(); if (++reads === 2) move(f.state); return value; };
    await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters));
    assert.equal(reads, 2);
  }
});

test('pre-approval requires every mandatory workflow even when all present checks pass', async () => {
  for (let index = 0; index < PERSONAL_REPOSITORY_REQUIRED_WORKFLOWS.length; index++) {
    for (const phase of ['initial', 'refresh']) {
      const f = preApprovalFixture(); const read = f.adapters.readChecks; let reads = 0;
      f.adapters.readChecks = async () => {
        const snapshot = await read();
        if (++reads === (phase === 'initial' ? 1 : 2)) {
          const removed = snapshot.workflowRuns.splice(index + 2, 1)[0];
          snapshot.checkRuns = snapshot.checkRuns.filter((check) => check.check_suite.id !== removed.check_suite_id);
        }
        return snapshot;
      };
      await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters), (error) =>
        error.details?.blockers?.includes('personal-repository-workflow-run-not-exact-green:'
          + PERSONAL_REPOSITORY_REQUIRED_WORKFLOWS[index].name));
    }
  }
});

test('pre-approval rejects missing, disabled, duplicated or wrongly bound workflow definitions', async () => {
  for (const mutate of [
    f => { f.definitions.pop(); },
    f => { f.definitions[0].state = 'disabled_manually'; },
    f => { f.definitions.push({ ...f.definitions[0] }); },
    f => { f.snapshot.workflowRuns[2].workflow_id++; },
  ]) {
    const f = preApprovalFixture(); mutate(f);
    await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters));
  }
});

test('pre-approval rejects identity, review and collection gaps and concurrent movement', async () => {
  for (const mutate of [
    f => { f.state.pullRequest.draft = true; },
    f => { f.state.headCommit.tree.sha = 'd'.repeat(40); },
    f => { f.state.review.unresolvedThreadCount = 1; },
    f => { f.state.review.reviewDecision = 'CHANGES_REQUESTED'; },
    f => { delete f.snapshot.commitStatuses; },
    f => { f.snapshot.checkRuns[1].status = 'in_progress'; },
    f => { f.adapters.readReview = async () => { throw Error('artifact not authenticated'); }; },
    f => { f.adapters.readReview = async () => ({ reviewMode: 'qualified-operator-bootstrap', findings: [] }); },
    f => { const read = f.adapters.readChecks; f.adapters.readChecks = async () => {
      const result = await read(); f.state.liveMainRef.object.sha = 'd'.repeat(40); return result;
    }; },
    f => { const read = f.adapters.readChecks; f.adapters.readChecks = async () => {
      const result = await read(); f.state.review.mergeStateStatus = 'CLEAN'; return result;
    }; },
  ]) {
    const f = preApprovalFixture(); mutate(f);
    await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters));
  }
});

test('pre-approval and protected evidence share the review and conversation acceptance contract', async () => {
  for (const decision of [null, '', 'APPROVED', ' approved ', undefined,
    'REVIEW_REQUIRED', 'CHANGES_REQUESTED', 'UNKNOWN', 'changes_requested', 'review_required']) {
    const review = { reviewDecision: decision, mergeable: 'MERGEABLE', unresolvedThreadCount: 0 };
    const expected = [null, '', 'APPROVED', ' approved ', undefined].includes(decision);
    const contract = validatePersonalRepositoryConversationState(review);
    assert.equal(contract.valid, expected, String(decision));
    const final = validatePersonalRepositoryEvidence(review);
    for (const blocker of contract.blockers) assert.ok(final.blockers.includes(blocker));
    const f = preApprovalFixture();
    f.state.review.reviewDecision = decision;
    if (expected) await preflightBeforeProtectedApproval(f.context, f.adapters);
    else await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters),
      error => contract.blockers.every(blocker => error.details?.blockers?.includes(blocker)));
  }
});

test('every pre-approval identity read rejects unsupported or missing review state', async () => {
  for (const readNumber of [1, 2, 3]) {
    for (const mutate of [
      review => { review.reviewDecision = 'REVIEW_REQUIRED'; },
      review => { review.reviewDecision = 'CHANGES_REQUESTED'; },
      review => { review.reviewDecision = 'UNKNOWN'; },
      review => { delete review.reviewDecision; },
      review => { review.mergeable = 'UNKNOWN'; },
      review => { delete review.mergeable; },
      review => { review.unresolvedThreadCount = 1; },
      review => { delete review.unresolvedThreadCount; },
    ]) {
      const f = preApprovalFixture();
      const readIdentity = f.adapters.readIdentity;
      let observations = 0;
      f.adapters.readIdentity = async () => {
        if (++observations === readNumber) mutate(f.state.review);
        return readIdentity();
      };
      await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters));
      assert.equal(observations, readNumber);
    }
  }
});

test('pre-approval rejects replay or artifact changes discovered by closing reauthentication', async () => {
  for (const adapter of ['readExecution', 'readReview']) {
    for (const checkNumber of [1, 2]) {
      const f = preApprovalFixture();
      const original = f.adapters[adapter];
      const readChecks = f.adapters.readChecks;
      let invalidated = false;
      let observations = 0;
      let authentications = 0;
      f.adapters[adapter] = async () => {
        authentications++;
        if (invalidated) throw Error('new dispatch or changed artifact binding');
        return original();
      };
      f.adapters.readChecks = async () => {
        const result = await readChecks();
        if (++observations === checkNumber) invalidated = true;
        return result;
      };
      await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters),
        /new dispatch or changed artifact binding/);
      assert.equal(authentications, 2);
    }
  }
});

test('pre-approval applies closing workflow definitions and rejects a later nonclean review', async () => {
  for (const mutate of [
    f => { const original = f.adapters.readExecution; let reads = 0;
      f.adapters.readExecution = async () => {
        const result = await original();
        return ++reads === 2 ? { definitions: result.definitions.slice(1) } : result;
      };
    },
    f => { const original = f.adapters.readReview; let reads = 0;
      f.adapters.readReview = async () => ++reads === 2
        ? { reviewMode: 'clean-independent', findings: [{ code: 'new-finding' }] }
        : original();
    },
    f => { const original = f.adapters.readReview; let reads = 0;
      f.adapters.readReview = async () => ++reads === 2
        ? { reviewMode: 'qualified-operator-bootstrap', findings: [] }
        : original();
    },
  ]) {
    const f = preApprovalFixture();
    mutate(f);
    await assert.rejects(preflightBeforeProtectedApproval(f.context, f.adapters));
  }
});

test('read-only preflight precedes approval and does not replace protected final validation', async () => {
  const source = await readFile(new URL('../.github/workflows/operator-merge-approval-gate.yml', import.meta.url), 'utf8');
  const early = source.slice(source.indexOf('  personal-repository-evidence:'), source.indexOf('  operator-personal-repository-approval:'));
  assert.match(early, /run: node scripts\/operator-protected-personal-repository-merge\.mjs preflight/);
  assert.doesNotMatch(early.replace(/^\s*#.*$/gm, ''), /environment:|contents: write|issues: write|pull-requests: write|STEPHANOS_RULESET_PROOF_TOKEN/);
  const final = source.slice(source.indexOf('  operator-personal-repository-squash-merge:'));
  assert.match(final, /environment: operator-merge-approval/);
  assert.match(final, /operator-protected-personal-repository-merge\.mjs evidence/);
  assert.match(final, /operator-protected-personal-repository-merge\.mjs approve/);
  assert.match(final, /operator-protected-personal-repository-merge\.mjs merge/);
});

const publishScript = new URL('./repository-native-publish-merge-lane.mjs', import.meta.url);
const protectedMergeScript = new URL('./operator-protected-merge-gate-v2.mjs', import.meta.url);
const personalRepositoryMergeScript = new URL('./operator-protected-personal-repository-merge.mjs', import.meta.url);
const independentReviewScript = new URL('./independent-merge-security-review-v2.mjs', import.meta.url);
const personalRepositoryMergeContract = new URL('../shared/agents/operatorPersonalRepositoryMergeV1.mjs', import.meta.url);
const protectedWorkflow = new URL('../.github/workflows/operator-merge-approval-gate.yml', import.meta.url);
const independentWorkflow = new URL('../.github/workflows/independent-merge-security-review.yml', import.meta.url);
const packageFile = new URL('../package.json', import.meta.url);

test('ordinary publication path cannot mark ready or merge', async () => {
  const source = await readFile(publishScript, 'utf8');
  assert.match(source, /--draft/);
  assert.match(source, /AWAITING_PROTECTED_OPERATOR_APPROVAL/);
  assert.match(source, /mergeAuthority: false/);
  assert.doesNotMatch(source, /\['pr', 'ready'/);
  assert.doesNotMatch(source, /\['pr', 'merge'/);
  assert.doesNotMatch(source, /APPROVE_REPOSITORY_NATIVE_EXACT_HEAD_MERGE/);
});

test('no local npm command exposes merge authority', async () => {
  const packageJson = JSON.parse(await readFile(packageFile, 'utf8'));
  assert.equal(packageJson.scripts['stephanos:approved-merge'], undefined);
  assert.equal(packageJson.scripts['stephanos:publish-merge'], 'node scripts/repository-native-publish-merge-lane.mjs');
});

test('protected boundary keeps the native queue and adds only the exact mobile-safe user-owned dispatch fallback', async () => {
  const protectedSource = await readFile(protectedWorkflow, 'utf8');
  const independentSource = await readFile(independentWorkflow, 'utf8');
  assert.match(protectedSource, /^  merge_group:\s*$/m);
  assert.match(protectedSource, /^    types: \[checks_requested\]\s*$/m);
  assert.match(protectedSource, /^  workflow_dispatch:\s*$/m);
  assert.match(protectedSource, /run-name: Protected operator merge \$\{\{ github\.event\.merge_group\.head_sha \|\| inputs\.expected_head \|\| github\.run_id \}\}/);
  assert.doesNotMatch(protectedSource, /pull_request_target:|^\s+pull_request:\s*$/m);
  assert.equal(
    [...protectedSource.matchAll(/ref: \$\{\{ github\.event\.merge_group\.base_sha \}\}/g)].length,
    2,
  );
  assert.equal([...protectedSource.matchAll(/ref: \$\{\{ github\.sha \}\}/g)].length, 3);
  assert.equal([...protectedSource.matchAll(/persist-credentials: false/g)].length, 5);
  assert.match(protectedSource, /merge-group-evidence:/);
  assert.match(protectedSource, /operator-merge-queue-boundary:/);
  assert.match(protectedSource, /needs: \[merge-group-evidence\]/);
  assert.match(protectedSource, /operator-protected-merge-gate-v2\.mjs evidence/);
  assert.match(protectedSource, /operator-protected-merge-gate-v2\.mjs approve/);
  assert.match(protectedSource, /group: protected-operator-merge-\$\{\{ github\.event\.merge_group\.head_sha \|\| inputs\.expected_head \|\| github\.run_id \}\}/);
  assert.match(protectedSource, /cancel-in-progress: false/);
  assert.match(protectedSource, /personal-repository-evidence:/);
  assert.match(protectedSource, /operator-personal-repository-approval:/);
  assert.match(protectedSource, /operator-personal-repository-squash-merge:/);
  assert.match(protectedSource, /needs: \[personal-repository-evidence, operator-personal-repository-approval\]/);
  assert.equal([...protectedSource.matchAll(/contents: write/g)].length, 1);
  assert.equal([...protectedSource.matchAll(/issues: write/g)].length, 1);
  assert.equal([...protectedSource.matchAll(/issues: read/g)].length, 1);
  assert.equal([...protectedSource.matchAll(/pull-requests: write/g)].length, 1);
  assert.equal([...protectedSource.matchAll(/actions\/create-github-app-token@v2/g)].length, 3);
  assert.equal([...protectedSource.matchAll(/secrets\.STEPHANOS_RULESET_PROOF_APP_ID/g)].length, 3);
  assert.equal([...protectedSource.matchAll(/secrets\.STEPHANOS_RULESET_PROOF_APP_PRIVATE_KEY/g)].length, 3);
  assert.equal([...protectedSource.matchAll(/STEPHANOS_RULESET_PROOF_TOKEN:/g)].length, 3);
  assert.equal([...protectedSource.matchAll(/permission-administration: write/g)].length, 3);
  assert.equal([...protectedSource.matchAll(/steps\.ruleset-proof-token\.outputs\.token/g)].length, 3);
  assert.doesNotMatch(protectedSource, /permission-(?!administration: write)/);
  assert.doesNotMatch(protectedSource, /skip-token-revoke:/);
  assert.equal([...protectedSource.matchAll(/name: operator-merge-approval/g)].length, 1);
  assert.match(protectedSource, /readonly CANONICAL_OPERATOR='Cheekyfellastef'/);
  const mergeQueueJob = protectedSource.slice(
    protectedSource.indexOf('  operator-merge-queue-boundary:'),
    protectedSource.indexOf('  personal-repository-evidence:'),
  );
  const evidenceJob = protectedSource.slice(
    protectedSource.indexOf('  personal-repository-evidence:'),
    protectedSource.indexOf('  operator-personal-repository-approval:'),
  );
  const approvalJob = protectedSource.slice(
    protectedSource.indexOf('  operator-personal-repository-approval:'),
    protectedSource.indexOf('  operator-personal-repository-squash-merge:'),
  );
  const mergeJob = protectedSource.slice(
    protectedSource.indexOf('  operator-personal-repository-squash-merge:'),
  );
  assert.match(mergeQueueJob, /environment:\s*\n      name: operator-merge-approval/);
  assert.match(evidenceJob, /actions\/create-github-app-token@v2/);
  assert.match(evidenceJob, /STEPHANOS_RULESET_PROOF_TOKEN: \$\{\{ steps\.ruleset-proof-token\.outputs\.token \}\}/);
  assert.doesNotMatch(evidenceJob, /environment:\s*\n      name: operator-merge-approval/);
  assert.match(evidenceJob, /Collect exact personal-repository evidence after protected admission/);
  assert.match(evidenceJob, /issues: read/);
  assert.doesNotMatch(evidenceJob, /contents: write|issues: write|pull-requests: write/);
  assert.match(approvalJob, /actions\/create-github-app-token@v2/);
  assert.match(approvalJob, /STEPHANOS_RULESET_PROOF_TOKEN: \$\{\{ steps\.ruleset-proof-token\.outputs\.token \}\}/);
  assert.match(approvalJob, /needs: \[personal-repository-evidence\]/);
  assert.match(approvalJob, /Re-prove immutable evidence after protected approval/);
  assert.doesNotMatch(approvalJob, /environment:\s*\n      name: operator-merge-approval/);
  assert.doesNotMatch(approvalJob, /contents: write|issues: write|pull-requests: write/);
  assert.match(mergeJob, /actions\/create-github-app-token@v2/);
  assert.match(mergeJob, /STEPHANOS_RULESET_PROOF_TOKEN: \$\{\{ steps\.ruleset-proof-token\.outputs\.token \}\}/);
  assert.match(mergeJob, /needs: \[personal-repository-evidence, operator-personal-repository-approval\]/);
  assert.match(mergeJob, /Re-prove, squash exact head and publish the bounded receipt/);
  assert.doesNotMatch(mergeJob, /environment:\s*\n      name: operator-merge-approval/);
  assert.doesNotMatch(protectedSource, /\b(?:actions|deployments|statuses|checks): write\b/);
  assert.doesNotMatch(protectedSource, /recover|repository_dispatch|workflow_call|continue-on-error/);
  assert.doesNotMatch(protectedSource, /STEPHANOS_RULESET_PROOF_TOKEN[^\n]*(?:GITHUB_OUTPUT|GITHUB_ENV|upload-artifact)/i);

  assert.match(independentSource, /pull_request_target:/);
  assert.match(independentSource, /^  workflow_dispatch:\s*$/m);
  assert.match(independentSource, /ref: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/);
  assert.match(independentSource, /ref: \$\{\{ github\.sha \}\}/);
  assert.equal([...independentSource.matchAll(/persist-credentials: false/g)].length, 2);
  assert.match(independentSource, /independent-merge-security-review-entry-v1\.mjs/);
});

test('personal-repository executor is workflow-dispatch-only and performs one exact-head squash without branch deletion', async () => {
  const source = await readFile(personalRepositoryMergeScript, 'utf8');
  assert.match(source, /GITHUB_EVENT_NAME !== 'workflow_dispatch'/);
  assert.match(source, /triggering_actor\?\.login \|\| run\?\.actor\?\.login/);
  assert.match(source, /validatePersonalRepositoryEvidence/);
  assert.match(source, /validatePersonalRepositoryCheckRunsWithBoundedReread/);
  assert.match(source, /validatePersonalRepositoryWorkflowRunHydration/);
  assert.match(source, /hydrateExactHeadWorkflowRuns/);
  assert.match(source, /actions\/runs\/\$\{run\?\.id\}/);
  assert.doesNotMatch(source, /CHECK_SNAPSHOT_REREAD_DELAY_MS/);
  assert.match(source, /if \(attempt === 1\) return initialCheckSnapshot/);
  assert.match(source, /snapshotAttempts: checks\.snapshotAttempts/);
  assert.match(source, /acceptedWorkflowRuns = checks\.selectedSnapshot\.workflowRuns/);
  assert.match(source, /validatePersonalRepositoryWorkflowRuns\([\s\S]*?acceptedWorkflowRuns/);
  assert.match(source, /validatePersonalRepositoryConfiguration/);
  assert.match(source, /validatePersonalRepositoryWorkflowRuns/);
  assert.match(source, /authorization === 'omit' && \(method !== 'GET' \|\| body !== null\)/);
  assert.match(source, /validatePersonalRepositoryRulesetProofRequest/);
  assert.match(source, /executeBoundedPersonalRepositoryRead/);
  assert.match(source, /request: \(\) => fetch/);
  assert.match(source, /redirect: authorization === 'ruleset-proof' \? 'error' : 'follow'/);
  assert.match(source, /validatePersonalRepositoryRulesetProofResponse/);
  assert.match(source, /consume: async \(boundedResponse\) => Buffer\.from\(await boundedResponse\.arrayBuffer\(\)\)/);
  assert.equal([...source.matchAll(/executeBoundedPersonalRepositoryRead/g)].length, 2);
  assert.match(source, /executePersonalRepositoryArtifactArchiveTransport/);
  assert.match(source, /accept = 'application\/vnd\.github\+json'/);
  assert.match(source, /requestApiRedirect: \(request\) => fetch\(request\.url/);
  assert.match(source, /requestArchive: \(request\) => fetch\(request\.url/);
  assert.doesNotMatch(source, /accept: 'application\/octet-stream'/);
  assert.match(source, /personal-repository-public-rules-api/);
  assert.match(source, /repos\/\$\{context\.owner\}\/\$\{context\.repo\}`, \{ authorization: 'ruleset-proof' \}/);
  assert.match(source, /rules\/branches\/main[\s\S]*?authorization: 'ruleset-proof'/);
  assert.match(source, /rulesets\/\$\{rulesetId\}[\s\S]*?authorization: 'ruleset-proof'/);
  assert.match(source, /STEPHANOS_RULESET_PROOF_TOKEN/);
  assert.match(source, /extractPersonalRepositoryArtifactZip\(archiveBytes, INDEPENDENT_REVIEW_ARTIFACT_FILE\)/);
  assert.doesNotMatch(source, /node:child_process|\bspawn(?:Sync)?\b|\bexec(?:File|Sync)?\b|\bunzip\b|shell\s*:/i);
  assert.doesNotMatch(source, /mkdtempSync|writeFileSync|rmSync|node:os|node:path/);
  assert.doesNotMatch(source, /adm-zip|jszip|yauzl|unzipper|node-stream-zip/i);
  assert.match(source, /Ruleset proof token is restricted to bounded repository-configuration GET requests/);
  assert.doesNotMatch(source, /GH_TOKEN[^\n]*rules|GITHUB_TOKEN[^\n]*rules/);
  assert.match(source, /loadSelectedIndependentReview/);
  assert.match(source, /personal-repository-prior-attempt-exists/);
  assert.match(source, /execution\.replayRunIds\.length > PERSONAL_REPOSITORY_PRIOR_ATTEMPT_JOB_PROOF_MAX/);
  assert.match(source, /execution\.blockers\.includes\('personal-repository-prior-run-attempt-limit-exceeded'\)/);
  assert.match(source, /actions\/runs\/\$\{runId\}\/jobs/);
  assert.match(source, /jobs\?filter=all/);
  assert.match(source, /retryablePriorFailures: execution\.retryablePriorFailures/);
  assert.match(source, /retryablePriorFailures: collected\.packet\.retryablePriorFailures/);
  assert.match(source, /expectedDisplayTitle = `Protected operator merge \$\{context\.dispatch\.identity\.sourceHead\}`/);
  assert.doesNotMatch(source, /expectedDisplayTitle = `Protected operator merge PR #/);
  assert.match(source, /mismatches: runIdentityMismatches/);
  assert.doesNotMatch(source, /mismatches:[^\n]*run\?\./);
  assert.doesNotMatch(source, /jobs\?filter=latest/);
  assert.match(source, /validatePersonalRepositoryApprovalReceipt/);
  assert.match(source, /PERSONAL_REPOSITORY_EVIDENCE_READY_AFTER_PROTECTED_ADMISSION/);
  assert.match(source, /PERSONAL_REPOSITORY_PROTECTED_APPROVAL_READY/);
  assert.match(source, /PERSONAL_REPOSITORY_PROTECTED_SQUASH_MERGED/);
  // A read-only early rejection may precede approval; reusable authority
  // evidence must still be produced only inside the protected final job.
  assert.doesNotMatch(source, /PERSONAL_REPOSITORY_EVIDENCE_READY_BEFORE_PROTECTED_ENVIRONMENT|Pre-environment personal-repository evidence/i);
  const earlyMode = source.slice(source.indexOf("  if (mode === 'preflight') {"), source.indexOf("  if (mode === 'evidence') {"));
  assert.doesNotMatch(earlyMode, /appendOutputs|collectEvidence|buildPersonalRepositoryApprovalReceipt|apiJson/);
  assert.match(earlyMode, /preflightBeforeProtectedApproval\(context\)/);
  assert.match(source, /method: 'PUT',[\s\S]*?merge_method: 'squash',[\s\S]*?sha: receipt\.sourceHead/);
  assert.equal([...source.matchAll(/pulls\/\$\{receipt\.prNumber\}\/merge/g)].length, 1);
  assert.doesNotMatch(source, /delete_branch|DELETE|git\s+(?:push|reset|clean|rebase)|--force/);
  assert.doesNotMatch(source, /\b(?:eval|execSync)\s*\(|shell\s*:\s*true/);
});

test('native and personal merge executors share one bounded artifact transport contract', async () => {
  const [nativeSource, personalSource, contractSource] = await Promise.all([
    readFile(protectedMergeScript, 'utf8'),
    readFile(personalRepositoryMergeScript, 'utf8'),
    readFile(personalRepositoryMergeContract, 'utf8'),
  ]);
  for (const source of [nativeSource, personalSource]) {
    assert.match(source, /executePersonalRepositoryArtifactArchiveTransport/);
    assert.match(source, /requestApiRedirect: \(request\) => fetch\(request\.url/);
    assert.match(source, /requestArchive: \(request\) => fetch\(request\.url/);
    assert.doesNotMatch(source, /application\/octet-stream/);
    const archiveRequest = source.slice(
      source.indexOf('    requestArchive:'),
      source.indexOf('\n    }),', source.indexOf('    requestArchive:')),
    );
    assert.match(archiveRequest, /\.\.\.request\.headers/);
    assert.doesNotMatch(archiveRequest, /Authorization|GH_TOKEN|GITHUB_TOKEN|STEPHANOS_RULESET_PROOF_TOKEN/);
    assert.match(source, /extractPersonalRepositoryArtifactZip\(archiveBytes, INDEPENDENT_REVIEW_ARTIFACT_FILE\)/);
    assert.doesNotMatch(source, /node:child_process|\bspawn(?:Sync)?\b|\bexec(?:File|Sync)?\b|\bunzip\b|shell\s*:/i);
  }
  assert.match(contractSource, /buildPersonalRepositoryArtifactApiRequest/);
  assert.match(contractSource, /Accept: 'application\/vnd\.github\+json'/);
  assert.match(contractSource, /validatePersonalRepositoryArtifactArchiveRedirect/);
  assert.match(contractSource, /buildPersonalRepositoryArtifactArchiveRequest/);
  assert.match(contractSource, /validatePersonalRepositoryArtifactArchiveResponse/);
  assert.match(contractSource, /readBoundedPersonalRepositoryResponseBody/);
  assert.match(contractSource, /redirect: 'manual'/);
});

test('independent review binds the complete review to the exact base without merge authority', async () => {
  const source = await readFile(independentReviewScript, 'utf8');
  assert.match(source, /event\?\.pull_request\?\.base\?\.sha/);
  assert.match(source, /buildIndependentReviewArtifact/);
  assert.match(source, /validatePullRequestBaseBinding/);
  assert.match(source, /validateMainRefBaseBinding/);
  assert.match(source, /git\/ref\/heads\/main/);
  assert.doesNotMatch(source, /\bgh\s+pr\s+(?:ready|merge)\b/);
  assert.doesNotMatch(source, /git\s+(?:push|reset|clean|rebase)/);
});

test('protected executor only verifies the exact merge group and never mutates or claims delivery', async () => {
  const source = await readFile(protectedMergeScript, 'utf8');
  assert.match(source, /GITHUB_ACTIONS !== 'true'/);
  assert.match(source, /GITHUB_EVENT_NAME !== 'merge_group'/);
  assert.match(source, /event\.action !== 'checks_requested'/);
  assert.match(source, /commits\/\$\{context\.mergeGroupSha\}\/pulls/);
  assert.doesNotMatch(source, /merge_group\?\.head_ref|merge_group\.head_ref/);
  assert.match(source, /validateMergeGroupEvidence/);
  assert.match(source, /validateMergeQueueConfiguration/);
  assert.match(source, /native change-request state/);
  assert.match(source, /Object\.hasOwn\(pullRequest, 'reviewDecision'\)/);
  assert.match(source, /buildMergeQueueApprovalReceipt/);
  assert.match(source, /validateMergeQueueApprovalReceipt/);
  assert.match(source, /validateIndependentReviewArtifact/);
  assert.match(source, /git\/ref\/heads\/main/);
  assert.match(source, /rules\/branches\/main/);
  assert.match(source, /CONFIGURATION_NOT_PROVED:ruleset-detail-read/);
  assert.match(source, /MERGE_QUEUE_REQUIRED_CHECK_READY/);
  assert.match(source, /mutationAuthority: false/);
  assert.doesNotMatch(source, /\bgit\s+(?:push|reset|clean|rebase)|--force-with-lease|commit-tree|merge-tree/);
  assert.doesNotMatch(source, /pulls\/\$\{[^}]+\}\/merge|\/statuses|check-runs|dispatches/);
  assert.doesNotMatch(source, /MERGED|DELIVERED|PAGES_DEPLOY|windowsRuntimeStatus|browserRuntimeStatus/);
});

test('single-owner queue policy does not depend on impossible native self-approval', async () => {
  const source = await readFile(
    new URL('../shared/agents/operatorMergeBaseBindingV1.mjs', import.meta.url),
    'utf8',
  );
  assert.match(source, /required_approving_review_count !== 0/);
  assert.match(source, /merge-group-changes-requested/);
  assert.match(source, /require_last_push_approval !== false/);
  assert.match(source, /require_code_owner_review !== false/);
  assert.doesNotMatch(source, /reviewDecision !== 'APPROVED'/);
  assert.doesNotMatch(source, /required_approving_review_count < 1/);
});

test('pre-approval collects both immutable proofs when the later success is the selected review', async () => {
  const f = await initialDraftPreApprovalFixture();
  const selected = f.transport.proof.independent.run;
  Object.assign(f.context.dispatch.identity, {
    independentReviewWorkflowRunId: selected.id,
    independentReviewWorkflowRunAttempt: selected.run_attempt,
  });
  f.snapshot.workflowRuns.push({ ...structuredClone(selected), updated_at: clock(-40) });
  f.snapshot.checkRuns.push({
    ...structuredClone(f.snapshot.checkRuns[1]), id: 91, conclusion: 'success',
    check_suite: { id: selected.check_suite_id },
    details_url: f.transport.proof.independent.jobs[0].html_url,
  });
  const result = await preflightBeforeProtectedApproval(f.context, f.adapters);
  assert.equal(result.checkEvidence.find(x => x.workflowRunId === 101).disposition,
    'reviewed-initial-draft-security-hold');
  assert.equal(result.checkEvidence.find(x => x.workflowRunId === selected.id).conclusion, 'success');
  assert.equal(result.mutationAuthority, false);
  assert.equal(result.operatorApproval, false);
});
