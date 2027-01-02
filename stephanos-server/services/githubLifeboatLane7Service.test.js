import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

import {
  GITHUB_LIFEBOAT_LANE7_INBOX_COMMENT_ID,
  GITHUB_LIFEBOAT_LANE7_INBOX_MARKER,
  GITHUB_LIFEBOAT_LANE7_INBOX_SCHEMA,
  GITHUB_LIFEBOAT_LANE7_WORKER_ID,
  refreshGitHubLifeboatLane7Capacity,
  runGitHubLifeboatLane7,
} from './githubLifeboatLane7Service.js';

import { createMissionRecord, appendMissionEvent, readMissionRecord } from './missionOrchestratorStore.js';
import { collectAgentWorkerResult } from './missionOrchestratorWorkerService.js';

const NOW = new Date('2026-09-18T10:30:00.000Z');
const HEAD = 'a'.repeat(40);
const RESULT = 'd'.repeat(40);
const PATH = 'shared/agents/lane7-test.mjs';

function digestEscrow(escrow) {
  const files = escrow.changedFiles.map((file) => ({
    path: file.path,
    beforeBlobSha: file.beforeBlobSha,
    afterBlobSha: file.afterBlobSha,
    sha256: file.sha256,
  })).sort((a, b) => a.path.localeCompare(b.path));
  return createHash('sha256').update(JSON.stringify({
    commitSha: escrow.localCommitSha,
    resultTree: escrow.exactResultTree,
    changedFiles: files,
  }), 'utf8').digest('hex');
}

function inbox(state = 'READY', overrides = {}) {
  const body = {
    schemaVersion: GITHUB_LIFEBOAT_LANE7_INBOX_SCHEMA,
    state,
    workerId: GITHUB_LIFEBOAT_LANE7_WORKER_ID,
    observedAtUtc: NOW.toISOString(),
    expiresAtUtc: new Date(NOW.getTime() + 4 * 60 * 1000).toISOString(),
    sourceHead: HEAD,
    p95StartLatencySeconds: 10,
    claim: null,
    completion: null,
    ...overrides,
  };
  return {
    ok: true,
    authorLogin: 'Cheekyfellastef',
    body: `${GITHUB_LIFEBOAT_LANE7_INBOX_MARKER}\n\`\`\`json\n${JSON.stringify(body)}\n\`\`\``,
  };
}

function adapter(observed, writes = [], extra = {}) {
  return {
    readComment(commentId) {
      assert.equal(commentId, GITHUB_LIFEBOAT_LANE7_INBOX_COMMENT_ID);
      return observed;
    },
    writeComment(commentId, body) {
      writes.push({ commentId, body });
      return { ok: true };
    },
    ...extra,
  };
}

function baseOptions(observed, extra = {}) {
  const writes = [];
  const publications = [];
  return {
    writes,
    publications,
    options: {
      now: NOW,
      readWorkerHeartbeatAgeMs: () => 0,
      paths: { repoRoot: 'C:/repo', workspaceRoot: 'C:/workspace' },
      readSourceHead: async () => HEAD,
      adapter: adapter(observed, writes),
      readQueue: async () => [],
      writeProof: async () => ({ ok: true }),
      publishCapacity: async (observation) => {
        publications.push(observation);
        return { finalVerdict: 'GITHUB_CONTINUITY_CAPACITY_PUBLISHED', publication: { ok: true } };
      },
      writeOutbox: async (body) => {
        writes.push({ commentId: 'outbox', body });
        return { ok: true };
      },
      ...extra,
    },
  };
}

function queueEntry({ actionId = 'lane7-action-001', missionId = 'goal-1622-lane7', allowedFiles = [PATH] } = {}) {
  return {
    adapter: 'chatgpt-github',
    item: {
      schemaVersion: 'stephanos.mission-worker-queue-item.v1',
      adapter: 'chatgpt-github',
      actionId,
      missionId,
      createdAt: NOW.toISOString(),
      actionGrant: {
        repository: 'Cheekyfellastef/stephan-os', issueNumber: 1622, prNumber: 0,
        branch: 'fix/lane7-test', headSha: HEAD, sourceRevision: HEAD,
      },
      payload: {
        actionId, missionId, adapter: 'chatgpt-github', repository: 'Cheekyfellastef/stephan-os',
        branch: 'fix/lane7-test', allowedFiles, requiredTests: ['node --test lane7.test.mjs'],
        requiredEvidence: ['focused tests'], capacityReceiptId: 'lane7-capacity', capacityProofRefs: ['proof/lane7.json'],
      },
    },
  };
}

test('fresh authenticated Lane 7 heartbeat publishes canonical CHATGPT_GITHUB focused-repair capacity', async () => {
  const fixture = baseOptions(inbox());
  const result = await runGitHubLifeboatLane7(fixture.options);
  assert.equal(result.ok, true);
  assert.equal(result.capacity.available, true);
  assert.equal(fixture.publications.length, 1);
  assert.equal(fixture.publications[0].route, 'CHATGPT_GITHUB');
  assert.equal(fixture.publications[0].workerId, GITHUB_LIFEBOAT_LANE7_WORKER_ID);
  assert.deepEqual(fixture.publications[0].supportedTaskClasses, ['FOCUSED_REPAIR']);
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.runtimeMutationAuthority, false);
});

test('cached active Lane 7 inbox is freshly rebound before capacity or claim authority', async () => {
  const cached = { ...inbox('READY'), observationSource: 'SHARED_CACHE' };
  const fresh = { ...inbox('IDLE'), observationSource: 'FRESH_UPSTREAM' };
  const fixture = baseOptions(cached);
  let freshReads = 0;
  fixture.options.adapter = adapter(cached, fixture.writes, {
    readCommentFresh(commentId) {
      freshReads += 1;
      assert.equal(commentId, GITHUB_LIFEBOAT_LANE7_INBOX_COMMENT_ID);
      return fresh;
    },
  });
  const result = await runGitHubLifeboatLane7(fixture.options);
  assert.equal(freshReads, 1);
  assert.equal(result.capacity.available, false);
  assert.equal(result.inbox.state, 'IDLE');
});

test('capacity-only refresh uses the dispatched repository root without claim or outbox side effects', async () => {
  let observedRepoRoot = '';
  const fixture = baseOptions(inbox(), {
    readSourceHead: async (repoRoot) => {
      observedRepoRoot = repoRoot;
      return HEAD;
    },
  });
  const result = await refreshGitHubLifeboatLane7Capacity({
    ...fixture.options,
    repositoryRoot: '/custom/stephan-os',
    expectedSourceHead: HEAD,
  });

  assert.equal(result.ok, true);
  assert.equal(result.available, true);
  assert.equal(observedRepoRoot, resolve('/custom/stephan-os'));
  assert.equal(result.finalVerdict, 'GITHUB_LIFEBOAT_LANE7_CAPACITY_REFRESHED');
  assert.equal(fixture.publications.length, 1);
  assert.equal(fixture.publications[0].route, 'CHATGPT_GITHUB');
  assert.equal(fixture.writes.length, 0);
});

test('capacity-only refresh fails closed on an exact-head mismatch without publishing capacity', async () => {
  const fixture = baseOptions(inbox());
  const result = await refreshGitHubLifeboatLane7Capacity({
    ...fixture.options,
    expectedSourceHead: 'b'.repeat(40),
  });

  assert.equal(result.ok, false);
  assert.equal(result.available, false);
  assert.equal(result.reason, 'LANE7_SOURCE_HEAD_MISMATCH');
  assert.equal(fixture.publications.length, 0);
  assert.equal(fixture.writes.length, 0);
});

test('stale or wrong-head Lane 7 heartbeat never becomes build capacity', async () => {
  const stale = baseOptions(inbox('READY', {
    observedAtUtc: '2026-09-18T10:00:00.000Z',
    expiresAtUtc: '2026-09-18T10:04:00.000Z',
  }));
  assert.equal((await runGitHubLifeboatLane7(stale.options)).capacity.available, false);
  assert.equal(stale.publications.length, 0);

  const wrongHead = baseOptions(inbox('READY', { sourceHead: 'b'.repeat(40) }));
  assert.equal((await runGitHubLifeboatLane7(wrongHead.options)).capacity.available, false);
  assert.equal(wrongHead.publications.length, 0);
});

test('Lane 7 projects one existing canonical chatgpt-github queue item and preserves canonical glob scopes', async () => {
  const entry = queueEntry({ allowedFiles: ['shared/agents/**', 'scripts/**'] });
  const { actionId, missionId } = entry.item;
  const fixture = baseOptions(inbox(), {
    readQueue: async () => [entry],
    readWorkspaceHandoff: async () => ({ handoffId: actionId, toParticipantId: 'chatgpt', correlationId: missionId }),
  });
  const result = await runGitHubLifeboatLane7(fixture.options);
  assert.equal(result.outbox.payload.state, 'HANDOFF_READY');
  assert.equal(result.outbox.payload.handoff.actionId, actionId);
  assert.equal(result.outbox.payload.handoff.headSha, HEAD);
  assert.deepEqual(result.outbox.payload.handoff.allowedFiles, ['shared/agents/**', 'scripts/**']);
  assert.equal(result.outbox.payload.handoff.authority.mergeAuthority, false);
});

test('Lane 7 refuses to claim until the exact canonical handoff is validated', async () => {
  const entry = queueEntry();
  let claimCalls = 0;
  const claimed = inbox('CLAIMED', { claim: { actionId: entry.item.actionId, missionId: entry.item.missionId } });
  const fixture = baseOptions(claimed, {
    readQueue: async () => [entry],
    readWorkspaceHandoff: async () => null,
    claimNext: async () => { claimCalls += 1; return null; },
  });
  const result = await runGitHubLifeboatLane7(fixture.options);
  assert.equal(claimCalls, 0);
  assert.equal(result.claim.ok, false);
  assert.equal(result.claim.reason, 'LANE7_CLAIM_AUTHORITATIVE_HANDOFF_UNPROVEN');
});

test('Lane 7 completion advances only after exact external escrow is proven', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lane7-'));
  const processing = join(root, 'processing');
  const completed = join(root, 'completed');
  const failed = join(root, 'failed');
  await Promise.all([mkdir(processing), mkdir(completed), mkdir(failed)]);
  const actionId = 'lane7-action-escrow';
  const missionId = 'goal-1622-lane7-escrow';
  const processingPath = join(processing, `${actionId}.json`);
  const actionGrant = {
    repository: 'Cheekyfellastef/stephan-os', issueNumber: 1622, prNumber: 0,
    branch: 'fix/lane7-test', headSha: HEAD, sourceRevision: HEAD,
  };
  const payload = {
    actionId, missionId, adapter: 'chatgpt-github', repository: 'Cheekyfellastef/stephan-os',
    branch: 'fix/lane7-test', allowedFiles: ['shared/agents/**'], requiredTests: ['node --test lane7.test.mjs'],
  };
  const item = { actionId, missionId, actionGrant, payload };
  await writeFile(processingPath, JSON.stringify(item));
  const escrow = {
    schemaVersion: 'stephanos.source-artifact-escrow.v1', artifactKind: 'EXACT_COMMIT', repository: 'Cheekyfellastef/stephan-os',
    missionId, actionId,
    canonicalIssue: 1622, canonicalPr: null, canonicalBranch: 'fix/lane7-test', exactParentHead: HEAD,
    exactParentTree: 'b'.repeat(40), exactResultTree: 'c'.repeat(40), localCommitSha: RESULT,
    completeArtifactSha256: '', artifactRef: `https://github.com/Cheekyfellastef/stephan-os/commit/${RESULT}`,
    externallyReadable: true, commitMessage: 'Lane 7 test', executorIdentity: 'chatgpt-github',
    changedFiles: [{ path: PATH, beforeBlobSha: '1'.repeat(40), afterBlobSha: '2'.repeat(40), sha256: '3'.repeat(64) }],
    testsRun: ['node --test lane7.test.mjs'], testVerdicts: ['PASS'], diffCheckVerdict: 'PASS',
    createdAtUtc: NOW.toISOString(), expiresAtUtc: new Date(NOW.getTime() + 10 * 60 * 1000).toISOString(),
  };
  escrow.completeArtifactSha256 = digestEscrow(escrow);
  const completion = {
    actionId, missionId, success: true, resultId: 'lane7-result-001', changedFiles: [PATH],
    receipt: { requirement: 'source proof', source: 'chatgpt-github', evidenceType: 'EXTERNAL_LANE_COMPLETION', verified: true, sha256: '4'.repeat(64) },
    evidenceReceipts: [{ requirement: 'focused tests', source: 'github-actions', evidenceType: 'TEST', verified: true, sha256: '5'.repeat(64), receiptPath: 'receipts/lane7-test.json' }],
    completedAtUtc: NOW.toISOString(), sourceArtifactEscrow: escrow,
  };
  let collected = null;
  const fixture = baseOptions(inbox('COMPLETED', { completion }), {
    readQueue: async () => [],
    loadProcessingClaim: async () => ({ adapter: 'chatgpt-github', item, processingPath, paths: { processing, completed, failed, pending: join(root, 'pending') } }),
    verifyPublishedEscrow: async () => ({ ok: true, branch: 'fix/lane7-test', parentHead: HEAD, resultCommit: RESULT }),
    collectResult: async (input) => {
      collected = input;
      return { state: { revision: 9, currentPhase: 'GITHUB_COMMIT' } };
    },
  });
  // No progress receipt exists in this fixture: expiry cannot depend on appendReceipt.
  for (const boundary of ['escrow', 'collection']) {
    let fresh = true; let collections = 0;
    const held = await runGitHubLifeboatLane7({ ...fixture.options,
      readWorkerHeartbeatAgeMs: () => fresh ? 0 : 120001,
      verifyPublishedEscrow: async (...args) => {
        const verified = await fixture.options.verifyPublishedEscrow(...args);
        if (boundary === 'escrow') fresh = false; return verified;
      },
      collectResult: async () => { collections++; await Promise.resolve(); fresh = false; return { state: {} }; },
    });
    assert.equal(held.blocker, 'MISSION_WORKER_CUSTODY_UNPROVEN');
    assert.equal(collections, boundary === 'escrow' ? 0 : 1);
    assert.equal(await readFile(processingPath, 'utf8'), JSON.stringify(item));
    await assert.rejects(readFile(join(completed, `${actionId}.result.json`)), { code: 'ENOENT' });
  }
  // Expire only after create-only result publication. Fresh retry must use
  // those exact bytes and finish the original processing rename.
  let samples = 0;
  const interrupted = await runGitHubLifeboatLane7({ ...fixture.options,
    readWorkerHeartbeatAgeMs: () => ++samples === 6 ? null : 0 });
  assert.equal(interrupted.blocker, 'MISSION_WORKER_CUSTODY_UNPROVEN');
  const persistedPath = join(completed, `${actionId}.result.json`);
  const persisted = await readFile(persistedPath);
  assert.equal(await readFile(processingPath, 'utf8'), JSON.stringify(item));
  const unrelated = Buffer.from(persisted); unrelated[0] = 33;
  await writeFile(persistedPath, unrelated);
  const conflicting = await runGitHubLifeboatLane7(fixture.options);
  assert.equal(conflicting.blocker, 'LANE7_FINALIZATION_RESULT_CONFLICT');
  assert.deepEqual(await readFile(persistedPath), unrelated);
  assert.equal(await readFile(processingPath, 'utf8'), JSON.stringify(item));
  await writeFile(persistedPath, persisted);
  const result = await runGitHubLifeboatLane7(fixture.options);
  assert.equal(result.completion.ok, true);
  assert.deepEqual(await readFile(persistedPath), persisted);
  assert.equal(result.completion.result.success, true);
  assert.equal(collected.adapter, 'chatgpt-github');
  assert.deepEqual(collected.changedFiles, [PATH]);
  assert.match(await readFile(join(completed, `${actionId}.result.json`), 'utf8'), /GITHUB_LIFEBOAT_LANE7_SOURCE_CHANGED_AND_TESTED/);

  const missingEscrow = baseOptions(inbox('COMPLETED', { completion: { ...completion, sourceArtifactEscrow: null } }), {
    readQueue: async () => [],
    loadProcessingClaim: async () => ({ adapter: 'chatgpt-github', item, processingPath: join(processing, 'missing.json'), paths: { processing, completed, failed, pending: join(root, 'pending') } }),
    verifyPublishedEscrow: async () => ({ ok: false, reason: 'LANE7_ESCROW_REQUIRED' }),
    collectResult: async () => { throw new Error('must not collect'); },
  });
  const blocked = await runGitHubLifeboatLane7(missingEscrow.options);
  assert.equal(blocked.completion.ok, false);
  assert.match(blocked.completion.reason, /ESCROW/);
});

test('Lane 7 rejects an exact commit whose complete GitHub diff contains undeclared files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lane7-hidden-diff-'));
  const processing = join(root, 'processing');
  const completed = join(root, 'completed');
  const failed = join(root, 'failed');
  await Promise.all([mkdir(processing), mkdir(completed), mkdir(failed)]);
  const actionId = 'lane7-action-hidden';
  const missionId = 'goal-1622-lane7-hidden';
  const actionGrant = { repository: 'Cheekyfellastef/stephan-os', issueNumber: 1622, prNumber: 0, branch: 'fix/lane7-hidden', headSha: HEAD, sourceRevision: HEAD };
  const payload = { actionId, missionId, adapter: 'chatgpt-github', repository: 'Cheekyfellastef/stephan-os', branch: 'fix/lane7-hidden', allowedFiles: ['shared/agents/**'], requiredTests: ['node --test lane7.test.mjs'] };
  const item = { actionId, missionId, actionGrant, payload };
  const processingPath = join(processing, `${actionId}.json`);
  await writeFile(processingPath, JSON.stringify(item));
  const escrow = {
    schemaVersion: 'stephanos.source-artifact-escrow.v1', artifactKind: 'EXACT_COMMIT', repository: 'Cheekyfellastef/stephan-os', missionId, actionId,
    canonicalIssue: 1622, canonicalPr: null, canonicalBranch: 'fix/lane7-hidden', exactParentHead: HEAD, exactParentTree: 'b'.repeat(40), exactResultTree: 'c'.repeat(40), localCommitSha: RESULT,
    completeArtifactSha256: '', artifactRef: `https://github.com/Cheekyfellastef/stephan-os/commit/${RESULT}`, externallyReadable: true, commitMessage: 'hidden diff test', executorIdentity: 'chatgpt-github',
    changedFiles: [{ path: PATH, beforeBlobSha: '1'.repeat(40), afterBlobSha: '2'.repeat(40), sha256: '3'.repeat(64) }],
    testsRun: ['node --test lane7.test.mjs'], testVerdicts: ['PASS'], diffCheckVerdict: 'PASS', createdAtUtc: NOW.toISOString(), expiresAtUtc: new Date(NOW.getTime() + 10 * 60 * 1000).toISOString(),
  };
  escrow.completeArtifactSha256 = digestEscrow(escrow);
  const completion = {
    actionId, missionId, success: true, resultId: 'lane7-result-hidden', changedFiles: [PATH], sourceArtifactEscrow: escrow, completedAtUtc: NOW.toISOString(),
    receipt: { requirement: 'source proof', source: 'chatgpt-github', evidenceType: 'EXTERNAL_LANE_COMPLETION', verified: true, sha256: '4'.repeat(64) },
    evidenceReceipts: [{ requirement: 'tests', source: 'gha', evidenceType: 'TEST', verified: true, sha256: '5'.repeat(64) }],
  };
  const observed = inbox('COMPLETED', { completion });
  const fixture = baseOptions(observed, {
    adapter: adapter(observed, [], {
      readGitCommit: async (sha) => sha === RESULT ? { ok: true, treeSha: 'c'.repeat(40), parents: [HEAD] } : { ok: true, treeSha: 'b'.repeat(40), parents: [] },
      readBranchHead: async () => ({ ok: true, sha: RESULT }),
      readCommitChangedFiles: async () => ({ ok: true, files: [PATH, 'shared/agents/hidden.mjs'] }),
      readFileAt: async () => ({ ok: true, blobSha: '2'.repeat(40), sha256: '3'.repeat(64) }),
    }),
    readQueue: async () => [],
    loadProcessingClaim: async () => ({ adapter: 'chatgpt-github', item, processingPath, paths: { processing, completed, failed, pending: join(root, 'pending') } }),
    collectResult: async () => { throw new Error('must not collect hidden diff'); },
  });
  const result = await runGitHubLifeboatLane7(fixture.options);
  assert.equal(result.completion.ok, false);
  assert.equal(result.completion.reason, 'LANE7_ESCROW_COMPLETE_DIFF_MISMATCH');
});

test('Lane 7 rechecks custody after awaited handoff validation before claiming', async () => {
  const entry = queueEntry(); let fresh = true; let claims = 0;
  const fixture = baseOptions(inbox('CLAIMED', { claim: { actionId: entry.item.actionId, missionId: entry.item.missionId } }), {
    readWorkerHeartbeatAgeMs: () => fresh ? 119999 : 120001,
    readQueue: async () => [entry],
    readWorkspaceHandoff: async () => {
      await Promise.resolve(); fresh = false;
      return { handoffId: entry.item.actionId, toParticipantId: 'chatgpt', correlationId: entry.item.missionId };
    },
    claimNext: async () => { claims++; return null; },
  });
  const result = await runGitHubLifeboatLane7(fixture.options);
  assert.equal(claims, 0); assert.equal(result.blocker, 'MISSION_WORKER_CUSTODY_UNPROVEN');
});

test('Lane 7 samples custody again after queue awaits before outbox publication', async () => {
  let reads = 0; let fresh = true;
  const fixture = baseOptions(inbox(), { readWorkerHeartbeatAgeMs: () => fresh ? 0 : null,
    readQueue: async () => { if (++reads === 2) fresh = false; return []; } });
  await assert.rejects(runGitHubLifeboatLane7(fixture.options), /MISSION_WORKER_CUSTODY_UNPROVEN/);
  assert.equal(fixture.writes.length, 0);
});

test('capacity writes each resample custody after preceding awaited work on both entry points', async () => {
  for (const run of [runGitHubLifeboatLane7, refreshGitHubLifeboatLane7Capacity]) {
    for (const expireAt of ['queue', 'proof']) {
      let fresh = true; let proofs = 0; let publications = 0;
      const fixture = baseOptions(inbox(), {
        readWorkerHeartbeatAgeMs: () => fresh ? 0 : 120001,
        readQueue: async () => { await Promise.resolve(); if (expireAt === 'queue') fresh = false; return []; },
        writeProof: async () => { proofs++; await Promise.resolve(); fresh = false; return { ok: true }; },
        publishCapacity: async () => { publications++; return { publication: { ok: true } }; },
      });
      await assert.rejects(run(fixture.options), /MISSION_WORKER_CUSTODY_UNPROVEN/);
      assert.equal(proofs, expireAt === 'queue' ? 0 : 1); assert.equal(publications, 0);
    }
  }
});

test('custody lost after proved pickup retains processing ownership without a receipt', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lane7-held-pickup-'));
  const processing = join(root, 'processing'), pending = join(root, 'pending');
  await mkdir(processing); await mkdir(pending);
  const entry = queueEntry(); const processingPath = join(processing, 'held.json');
  await writeFile(processingPath, 'original-claim'); let fresh = true;
  const fixture = baseOptions(inbox('CLAIMED', { claim: { actionId: entry.item.actionId, missionId: entry.item.missionId } }), {
    readWorkerHeartbeatAgeMs: () => fresh ? 0 : null,
    readQueue: async () => [entry],
    readWorkspaceHandoff: async () => ({ handoffId: entry.item.actionId, toParticipantId: 'chatgpt', correlationId: entry.item.missionId }),
    claimNext: async () => { await Promise.resolve(); fresh = false; return { item: entry.item, processingPath, paths: { pending } }; },
  });
  const result = await runGitHubLifeboatLane7(fixture.options);
  assert.equal(result.blocker, 'MISSION_WORKER_CUSTODY_UNPROVEN');
  assert.equal(await readFile(processingPath, 'utf8'), 'original-claim');
  await assert.rejects(readFile(join(pending, 'held.json')), { code: 'ENOENT' });
});

test('actual failed collector reconciles the original Lane 7 claim after late custody expiry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lane7-failed-result-'));
  const processing = join(root, 'processing'), failed = join(root, 'failed'), completed = join(root, 'completed');
  await Promise.all([mkdir(processing), mkdir(failed), mkdir(completed)]);
  const missionId = 'lane7-failed-result-replay', actionId = 'lane7-failed-action-001';
  const store = { root: join(root, 'missions'), snapshotRoot: join(root, 'snapshots') };
  await createMissionRecord({ missionId, operatorIntent: 'Reconcile a bounded failed result.',
    intendedOutcome: 'Preserve failed source custody.', missionKind: 'implementation',
    repository: 'Cheekyfellastef/stephan-os', repositoryRoot: 'C:/repo', branch: 'fix/lane7-failed-result-replay',
    worktreePath: 'C:/worktree', allowedFiles: [PATH], requiredEvidence: [], requiredTests: ['node --test lane7.test.mjs'],
  }, store);
  await appendMissionEvent(missionId, { eventId: 'failed-result-worktree', eventType: 'WORKTREE_READY',
    worktreePath: 'C:/worktree', clean: true, receipt: { receiptId: 'failed-worktree-proof',
      requirement: 'isolated worktree', source: 'test', evidenceType: 'command-output', verified: true, exitCode: 0 } }, store);
  await appendMissionEvent(missionId, { eventId: 'failed-result-dispatch', eventType: 'AGENT_DISPATCHED',
    agentId: 'chatgpt-github', adapter: 'chatgpt-github' }, store);
  const item = { missionId, actionId, payload: { missionId, actionId, adapter: 'chatgpt-github' } };
  const processingPath = join(processing, `${actionId}.json`);
  await writeFile(processingPath, JSON.stringify(item)); let fresh = true;
  const fixture = baseOptions(inbox('COMPLETED', { completion: { missionId, actionId,
    success: false, error: 'bounded source task failed', changedFiles: [] } }), {
    ...store, readWorkerHeartbeatAgeMs: () => fresh ? 0 : null,
    loadProcessingClaim: async () => ({ item, processingPath, paths: { processing, failed, completed } }),
    collectResult: async (input, options) => {
      const collected = await collectAgentWorkerResult(input, options); fresh = false; return collected;
    },
  });
  const interrupted = await runGitHubLifeboatLane7(fixture.options);
  assert.equal(interrupted.blocker, 'MISSION_WORKER_CUSTODY_UNPROVEN');
  const before = (await readMissionRecord(missionId, store)).state;
  assert.equal(before.dispatch.status, 'failed');
  assert.equal(await readFile(processingPath, 'utf8'), JSON.stringify(item));
  fresh = true;
  const resumed = await runGitHubLifeboatLane7({ ...fixture.options, collectResult: collectAgentWorkerResult });
  assert.equal(resumed.completion.ok, true); assert.equal(resumed.completion.result.success, false);
  assert.equal((await readMissionRecord(missionId, store)).state.revision, before.revision);
  await assert.rejects(readFile(processingPath), { code: 'ENOENT' });
  assert.equal(await readFile(join(failed, `${actionId}.json`), 'utf8'), JSON.stringify(item));
});

test('missing receipt cannot report external build claimed and never returns processing to pending', async () => {
  const root=await mkdtemp(join(tmpdir(),'lane7-no-receipt-'));
  const processing=join(root,'processing'),pending=join(root,'pending');
  await mkdir(processing);await mkdir(pending);
  const entry=queueEntry();const processingPath=join(processing,'held.json');
  await writeFile(processingPath,'original');
  const fixture=baseOptions(inbox('CLAIMED',{claim:{actionId:entry.item.actionId,missionId:entry.item.missionId}}),{
    readQueue:async()=>[entry],
    readWorkspaceHandoff:async()=>({handoffId:entry.item.actionId,toParticipantId:'chatgpt',correlationId:entry.item.missionId}),
    claimNext:async()=>({item:entry.item,processingPath,paths:{pending}}),
  });
  try {
    const result=await runGitHubLifeboatLane7(fixture.options);
    assert.equal(result.ok,false);
    assert.equal(result.blocker,'LANE7_CURRENT_PICKUP_UNPROVEN');
    assert.equal(await readFile(processingPath,'utf8'),'original');
    await assert.rejects(readFile(join(pending,'held.json')),{code:'ENOENT'});
  } finally {await import('node:fs/promises').then(({rm})=>rm(root,{recursive:true,force:true}));}
});

for (const mode of ['complete','custody-loss-after-queued','receipt-loss-before-completion']) test('actual canonical Lane 7 grant accountability: '+mode, async t => {
  const root=await mkdtemp(join(tmpdir(),'lane7-native-current-pickup-'));
  t.after(()=>import('node:fs/promises').then(({rm})=>rm(root,{recursive:true,force:true})));
  const stateRoot=join(root,'state'),queueRoot=join(root,'queue'),workspaceRoot=join(root,'workspace'),repoRoot=join(root,'repo');
  await mkdir(repoRoot);await mkdir(workspaceRoot);
  const {exactElasticExternalGrant}=await import('./criticalBacklogConveyorServiceCore.js');
  const {publishMissionWorkerAction,readMissionWorkerQueue}=await import('./missionOrchestratorWorkerService.js');
  const {readExecutionReceiptHistory}=await import('../../shared/agents/executionReceiptV1.mjs');
  const {refreshGitHubLifeboatLane7ClaimAck,observeGitHubLifeboatLane7CurrentPickupV1}=await import('./githubLifeboatLane7ClaimAckKeeper.js');
  const {buildCompletionGuardianProjection}=await import('../../shared/agents/completionGuardianV1.mjs');
  const {runCompletionGuardian}=await import('../../scripts/completion-guardian.mjs');
  const laneOwnerModule=await import('./githubLifeboatLane7Service.js');
  assert.equal(Object.hasOwn(laneOwnerModule,'defaultReadSourceHead'),false);
  assert.equal(typeof laneOwnerModule.readGitHubLifeboatLane7LocalHeadV1,'function');
  assert.equal(laneOwnerModule.readGitHubLifeboatLane7LocalHeadV1.length,1);
  assert.match(laneOwnerModule.readGitHubLifeboatLane7LocalHeadV1.toString(), /timeout: 5000, maxBuffer: 4096/);
  const guardian = (state, lane7PickupObservation=null) => buildCompletionGuardianProjection({missions:[state], lane7PickupObservation, observedAtUtc:new Date(Date.parse(state.dispatch.startedAt)+1).toISOString()});
  const checkPending = state => { const projection=guardian(state); assert.equal(projection.missionRows[0].classification,'PICKUP_PENDING'); assert.equal(projection.pickupFollowUps.length,1); assert.equal(projection.pickupFollowUps[0].duplicateDispatchAllowed,false); };
  const verifyRunner = async (state, expected) => {
    const writes=[];
    const result=await runCompletionGuardian({testOnly:true,missionRoot:stateRoot,repoRoot,workspaceRoot,goals:[],missions:[state],backlog:[],env:{},
      observedAtUtc:new Date(Date.parse(state.dispatch.startedAt)+1).toISOString(),
      lane7PickupTestOptions:{queueRoot,readSourceHead:()=>HEAD,readWorkerHeartbeatAgeMs:()=>0,
        writeOutbox:async()=>{throw new Error('guardian must not publish outbox')}},
      writeRecord:async(_root,segments)=>{writes.push(segments.join('/'));return {ok:true}}});
    assert.equal(result.projection.missionRows[0].classification,expected);
    assert.deepEqual(writes,['proof/completion-guardian-current.json','status/completion-guardian-current.json']);
    assert.equal(result.projection.mergeAuthority,false);
    assert.equal(result.projection.runtimeMutationAuthority,false);
  };
  const options={root:stateRoot,queueRoot,sharedWorkspaceRoot:workspaceRoot,repoRoot,snapshotRoot:join(root,'proof'),env:{},now:NOW};
  const missionId='critical-9843-elastic-goal';
  const created=await createMissionRecord({missionId,operatorIntent:'Synthetic focused repair',intendedOutcome:'Native test fixture only',
    missionKind:'implementation',repository:'Cheekyfellastef/stephan-os',repositoryRoot:repoRoot,
    branch:'openclaw/elastic-goal-9843',worktreePath:repoRoot,allowedFiles:[PATH],
    requiredEvidence:['focused tests'],requiredTests:['node --test lane7.test.mjs']},options);
  const ready=await appendMissionEvent(missionId,{eventId:'native-lane7-worktree',eventType:'WORKTREE_READY',worktreePath:repoRoot,clean:true,
    receipt:{receiptId:'worktree-native',requirement:'isolated worktree',source:'test',evidenceType:'command-output',verified:true,exitCode:0}},options);
  const grant=exactElasticExternalGrant(ready.state,{route:'CHATGPT_GITHUB',adapter:'chatgpt-github',
    workerId:GITHUB_LIFEBOAT_LANE7_WORKER_ID,receiptId:'native-lane7-capacity',proofRefs:['proof/lane7-capacity.json']},HEAD,NOW);
  assert.ok(grant);assert.equal(grant.headSha,null);
  const admission=await publishMissionWorkerAction(ready.state,{...options,actionGrant:grant});
  assert.equal(admission.published,true,JSON.stringify(admission));
  const prior=await readExecutionReceiptHistory(workspaceRoot,{executionId:grant.actionId,leaseKey:`${missionId}-r${grant.missionRevision}-lease`.slice(0,80)},{repoRoot});
  assert.equal(prior.latestReceipt,null);
  const {readFileSync}=await import('node:fs');
  const receiptFile=join(workspaceRoot,'receipts','execution-receipts.jsonl');
  const fixture=baseOptions(inbox('CLAIMED',{claim:{actionId:grant.actionId,missionId}}),{
    ...options,paths:{repoRoot,workspaceRoot,orchestratorRoot:stateRoot},
    readQueue:()=>readMissionWorkerQueue(options),
    readWorkerHeartbeatAgeMs:()=>{
      if(mode!=='custody-loss-after-queued')return 0;
      try {return readFileSync(receiptFile,'utf8').length?null:0;}catch{return 0;}
    },
  });
  const result=await runGitHubLifeboatLane7(fixture.options);
  if(mode==='custody-loss-after-queued'){
    assert.equal(result.blocker,'MISSION_WORKER_CUSTODY_UNPROVEN',JSON.stringify(result));
    const persisted=await readExecutionReceiptHistory(workspaceRoot,{executionId:grant.actionId},{repoRoot});
    assert.deepEqual(persisted.receipts.map(row=>row.state),['queued']);
    assert.equal((await readMissionRecord(missionId,options)).state.dispatch.status,'running');
    assert.ok(await readFile(join(queueRoot,'chatgpt-github','processing',grant.actionId+'.json')));
    await assert.rejects(readFile(join(queueRoot,'chatgpt-github','pending',grant.actionId+'.json')),{code:'ENOENT'});
    const ack=await refreshGitHubLifeboatLane7ClaimAck({...options,sourceHead:HEAD,workerWorkspaceRoot:workspaceRoot,readWorkerHeartbeatAgeMs:()=>0,writeOutbox:async()=>{throw new Error('must not publish')}});
    assert.equal(ack.pickupProven,false);
    const held=(await readMissionRecord(missionId,options)).state;
    assert.ok(Number.isFinite(Date.parse(held.dispatch.startedAt)));
    assert.equal(Boolean(held.storeMetadata?.pendingWorkerPickupAuditV1),false);
    const observed=await observeGitHubLifeboatLane7CurrentPickupV1({...options,testOnly:true,readSourceHead:()=>HEAD,workerWorkspaceRoot:workspaceRoot,readWorkerHeartbeatAgeMs:()=>0,writeOutbox:async()=>{throw new Error('must not publish')}});
    assert.equal(observed,null);
    checkPending(held);
    await verifyRunner(held,'PICKUP_PENDING');
    return;
  }
  assert.equal(result.claim?.pickupProven,true,JSON.stringify(result));
  assert.equal(result.claim.materialProgressProven,false);
  assert.equal(result.claim.executionReceipt.state,'accepted');
  const history=await readExecutionReceiptHistory(workspaceRoot,{executionId:grant.actionId,leaseKey:`${missionId}-r${grant.missionRevision}-lease`.slice(0,80)},{repoRoot});
  assert.deepEqual(history.receipts.map(row=>row.state),['queued','accepted']);
  const current=await readMissionRecord(missionId,options);
  assert.equal(current.state.dispatch.status,'running');
  assert.equal(current.state.storeMetadata.lastEventId,`pickup-${grant.actionId}`);
  const ack=await refreshGitHubLifeboatLane7ClaimAck({...options,sourceHead:HEAD,workerWorkspaceRoot:workspaceRoot,readWorkerHeartbeatAgeMs:()=>0,writeOutbox:async()=>({ok:true})});
  assert.equal(ack.pickupProven,true,JSON.stringify(ack));assert.equal(ack.materialProgressProven,false);
  assert.equal(ack.actionId,grant.actionId);
  checkPending(current.state); // Owner evidence is independently required.
  const observer = {...options,testOnly:true,readSourceHead:()=>HEAD,workerWorkspaceRoot:workspaceRoot,readWorkerHeartbeatAgeMs:()=>0,writeOutbox:async()=>{throw new Error('observer must never publish')}};
  const observed=await observeGitHubLifeboatLane7CurrentPickupV1(observer);
  assert.equal(observed.state,'CURRENT_PICKUP_OBSERVED');
  assert.equal(observed.published,false);
  assert.equal(observed.materialProgressProven,false);
  assert.equal(observed.actionId,grant.actionId);
  assert.equal(observed.repository,grant.repository);
  assert.equal(observed.branch,grant.branch);
  assert.equal(observed.currentPhase,grant.currentPhase);
  assert.equal(guardian(current.state,observed).missionRows[0].classification,'IN_PROGRESS');
  assert.equal(guardian(current.state,observed).pickupFollowUps.length,0);
  for(const wrong of [{...observed,actionId:'wrong-action'},{...observed,runningRevision:observed.runningRevision+1},{...observed,missionId:'other-mission'},{...observed,materialProgressProven:true},{...observed,published:true},{...observed,repository:'foreign/repo'},{...observed,branch:'foreign/branch'},{...observed,currentPhase:'LIVE_RUNTIME_INVESTIGATION'},{...observed,repository:['Cheekyfellastef/stephan-os']},{...observed,branch:''},{...observed,currentPhase:null}]){
    assert.equal(guardian(current.state,wrong).missionRows[0].classification,'PICKUP_PENDING');
  }
  for (const stale of [
    {...current.state,repository:undefined},
    {...current.state,repository:'foreign/repo'},
    {...current.state,git:{}},
    {...current.state,git:{...current.state.git,branch:'foreign/branch'}},
    {...current.state,currentPhase:'LIVE_RUNTIME_INVESTIGATION'},
  ]) assert.equal(guardian(stale,observed).missionRows[0].classification,'PICKUP_PENDING');
  let reads=0;
  assert.equal(await observeGitHubLifeboatLane7CurrentPickupV1({...observer,readSourceHead:()=>++reads===1?HEAD:RESULT}),null);
  assert.equal(reads,2);
  // The last local-head observation must not carry earlier proof past an
  // awaited mutation of original custody, immutable queue bytes or receipt.
  const processingPath=join(queueRoot,'chatgpt-github','processing',grant.actionId+'.json');
  const statePath=join(stateRoot,missionId+'.state.json');
  for(const [file,damage] of [
    [statePath,bytes=>JSON.stringify({...JSON.parse(bytes),revision:current.state.revision+1})],
    [processingPath,bytes=>JSON.stringify({...JSON.parse(bytes),actionId:'wrong-action'})],
    [receiptFile,()=>null],
  ]) {
    const original=await readFile(file);
    let visits=0;
    try {
      const stale=await observeGitHubLifeboatLane7CurrentPickupV1({...observer,readSourceHead:async()=>{
        if(++visits===2) {
          const next=damage(original);
          if(next===null) await import('node:fs/promises').then(({rm})=>rm(file));
          else await writeFile(file,next);
        }
        return HEAD;
      }});
      assert.equal(visits,2);
      assert.equal(stale,null,`stale owner observation after ${file}`);
    } finally { await writeFile(file,original); }
  }
  await verifyRunner(current.state,'IN_PROGRESS');

  const escrow = {
    schemaVersion:'stephanos.source-artifact-escrow.v1',artifactKind:'EXACT_COMMIT',repository:grant.repository,
    missionId,actionId:grant.actionId,canonicalIssue:grant.issueNumber,canonicalPr:null,canonicalBranch:grant.branch,
    exactParentHead:HEAD,exactParentTree:'b'.repeat(40),exactResultTree:'c'.repeat(40),localCommitSha:RESULT,
    completeArtifactSha256:'',artifactRef:`https://github.com/${grant.repository}/commit/${RESULT}`,
    externallyReadable:true,commitMessage:'Synthetic bounded source evidence',executorIdentity:'chatgpt-github',
    changedFiles:[{path:PATH,beforeBlobSha:'1'.repeat(40),afterBlobSha:'2'.repeat(40),sha256:'3'.repeat(64)}],
    testsRun:['node --test lane7.test.mjs'],testVerdicts:['PASS'],diffCheckVerdict:'PASS',
    createdAtUtc:NOW.toISOString(),expiresAtUtc:new Date(NOW.getTime()+10*60*1000).toISOString(),
  };
  escrow.completeArtifactSha256=digestEscrow(escrow);
  const completion={missionId,actionId:grant.actionId,success:true,resultId:'native-lane7-result',changedFiles:[PATH],
    receipt:{requirement:'source proof',source:'chatgpt-github',evidenceType:'EXTERNAL_LANE_COMPLETION',verified:true,sha256:'4'.repeat(64)},
    evidenceReceipts:[{requirement:'focused tests',source:'github-actions',evidenceType:'TEST',verified:true,sha256:'5'.repeat(64),receiptPath:'receipts/lane7-test.json'}],
    completedAtUtc:NOW.toISOString(),sourceArtifactEscrow:escrow};
  const finished=baseOptions(inbox('COMPLETED',{completion}),{...options,
    paths:{repoRoot,workspaceRoot,orchestratorRoot:stateRoot},readQueue:()=>readMissionWorkerQueue(options),
    adapter: adapter(inbox('COMPLETED',{completion}),[],{
      readGitCommit:async sha=>sha===RESULT?{ok:true,parents:[HEAD],treeSha:'c'.repeat(40)}:{ok:true,parents:[],treeSha:'b'.repeat(40)},
      readBranchHead:async()=>({ok:true,sha:RESULT}),readCommitChangedFiles:async()=>({ok:true,files:[PATH]}),
      readFileAt:async(path,sha)=>({ok:true,blobSha:sha===HEAD?'1'.repeat(40):'2'.repeat(40),sha256:'3'.repeat(64)}),
    }),
  });
  if(mode==='receipt-loss-before-completion'){
    await import('node:fs/promises').then(({rm})=>rm(receiptFile));
    const refused=await runGitHubLifeboatLane7(finished.options);
    assert.equal(refused.blocker,'LANE7_COMPLETION_RECEIPT_UNPROVEN',JSON.stringify(refused));
    assert.equal((await readMissionRecord(missionId,options)).state.dispatch.status,'running');
    assert.ok(await readFile(join(queueRoot,'chatgpt-github','processing',grant.actionId+'.json')));
    const lostAck=await refreshGitHubLifeboatLane7ClaimAck({...options,sourceHead:HEAD,workerWorkspaceRoot:workspaceRoot,readWorkerHeartbeatAgeMs:()=>0,writeOutbox:async()=>{throw new Error('must not publish after lost receipt')}});
    assert.equal(lostAck.pickupProven,false);
    assert.equal(await observeGitHubLifeboatLane7CurrentPickupV1(observer),null);
    const lostState=(await readMissionRecord(missionId,options)).state;
    checkPending(lostState);
    await verifyRunner(lostState,'PICKUP_PENDING');
    return;
  }
  const final=await runGitHubLifeboatLane7(finished.options);
  assert.equal(final.completion?.ok,true,JSON.stringify(final));
  assert.equal(final.finalVerdict,'GITHUB_LIFEBOAT_LANE7_SOURCE_CHANGED_AND_TESTED');
  const settled=await readExecutionReceiptHistory(workspaceRoot,{executionId:grant.actionId,leaseKey:`${missionId}-r${grant.missionRevision}-lease`.slice(0,80)},{repoRoot});
  assert.deepEqual(settled.receipts.map(row=>row.state),['queued','accepted','started','completed']);
  assert.equal(settled.latestReceipt.phase,'external-github-lifeboat-result-validated');
  const terminalState=(await readMissionRecord(missionId,options)).state;
  assert.equal(terminalState.dispatch.status,'complete');
  assert.notEqual(guardian(terminalState).missionRows[0].classification,'COMPLETE_PROVEN');
  await assert.rejects(readFile(join(queueRoot,'chatgpt-github','processing',grant.actionId+'.json')),{code:'ENOENT'});
});

test('Guardian fixed local-head reader uses bounded incumbent Git command without injectable export', async () => {
 const owner=await import('./githubLifeboatLane7Service.js');
 const cp=await import('node:child_process');
 const {syncBuiltinESMExports}=await import('node:module');
 const boundary=await import('../../shared/agents/battleBridgeExecutionBoundaryV1.mjs');
 const original=cp.default.spawnSync;
 const root=resolve('synthetic-fixed-local-repo');
 const read=owner.readGitHubLifeboatLane7LocalHeadV1;
 const responses=[
   [{status:0,stdout:HEAD+'\n',signal:null},HEAD],
   [{status:0,stdout:HEAD,signal:'SIGTERM'},''],
   [{status:null,stdout:HEAD,error:{code:'ETIMEDOUT'}},''],
   [{status:null,stdout:HEAD,error:{code:'ENOBUFS'}},''],
   [{status:1,stdout:HEAD,signal:null},''],
   [{status:0,stdout:HEAD.toUpperCase(),signal:null},''],
   [{status:0,stdout:HEAD+'a',signal:null},''],
   [{status:0,stdout:{toString:()=>HEAD},signal:null},''],
 ];
 // HEAD is a lowercase all-a fixture, so its uppercase form is distinct.
 let calls=0,response;
 try {
   cp.default.spawnSync=(cmd,args,options)=>{
     calls++;
     assert.equal(cmd,boundary.resolveBattleBridgeGitExecutable());
     assert.deepEqual(args,[...boundary.battleBridgeGitFixedConfigArgs(),...boundary.battleBridgeCanonicalRepositoryArgs(root),'rev-parse','--verify','HEAD']);
     assert.equal(options.cwd,root);assert.equal(options.timeout,5000);assert.equal(options.maxBuffer,4096);
     assert.equal(options.shell,false);assert.equal(options.windowsHide,true);assert.equal(options.encoding,'utf8');
     assert.deepEqual(options.stdio,['ignore','pipe','pipe']);
     assert.deepEqual(options.env,boundary.createBattleBridgeMinimalChildEnvironment(process.env,{git:true}));
     return response;
   };
   syncBuiltinESMExports();
   for(const [raw,expected] of responses){response=raw;assert.equal(read(root),expected);}
   assert.equal(read(''), '');assert.equal(read('relative-repo'),'');assert.equal(read(null),'');
   assert.equal(calls,responses.length);
 } finally {cp.default.spawnSync=original;syncBuiltinESMExports();}
 assert.equal(Object.hasOwn(owner,'defaultReadSourceHead'),false);
 assert.equal(read.length,1);
});
