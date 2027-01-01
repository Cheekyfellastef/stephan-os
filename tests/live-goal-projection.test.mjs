import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBuildConciergeGoalRequest, readBuildConciergeGoalReceipts } from '../stephanos-server/services/buildConciergeGoalService.js';
import { buildLiveGoalProjection, readLiveGoalProjection } from '../stephanos-server/services/liveGoalProjectionService.js';
import { buildConciergeQueue } from '../shared/agents/battleBridgeBuildConciergeV2.mjs';

async function tempDir() { return mkdtemp(join(tmpdir(), 'stephanos-live-goal-projection-')); }

test('backend live projection route contract returns schema-valid projection with backend freshness', async () => {
  const projection = await readLiveGoalProjection({
    missionOperationsOptions: { directory: await tempDir() },
    buildConciergeGoals: { receipts: [], candidates: [] },
    updateStatus: { nextOperatorAction: 'Workspace current.' },
    backendStatus: { status: 'live', ok: true, healthRoute: '/api/health', freshness: 'test' },
    now: new Date('2026-07-02T00:00:00.000Z'),
  });
  assert.equal(projection.schemaVersion, 'stephanos.live-goal-projection.v1');
  assert.equal(projection.backendStatus.healthRoute, '/api/health');
  assert.equal(projection.commandExecutionAllowed, false);
  assert.equal(projection.mergeAllowed, false);
  assert.equal(projection.codexDispatchAllowed, false);
});

test('projection aggregates Build Concierge queue state and created goal receipts', async () => {
  const directory = await tempDir();
  await createBuildConciergeGoalRequest({ title: 'Live projection goal', intent: 'Queue without proof claims.', priority: 'high', requestedBy: 'Stephan', sourceSurface: 'Mission Control' }, { directory, now: new Date('2026-07-02T00:00:00.000Z') });
  const goals = await readBuildConciergeGoalReceipts({ directory });
  const projection = buildLiveGoalProjection({
    now: new Date('2026-07-02T00:00:01.000Z'),
    backendStatus: { status: 'live', ok: true, healthRoute: '/api/health' },
    missionOperationsFeed: { status: 'ready', source: 'external-receipt-directory', missions: [], errors: [] },
    buildConcierge: { createdGoalReceipts: goals.receipts },
    createdGoalCandidates: goals.candidates,
  });
  assert.equal(projection.sourceTruth, 'live');
  assert.equal(projection.queuedGoalCount, 1);
  assert.equal(projection.queuedCandidates[0].title, 'Live projection goal');
  assert.equal(projection.receipts[0].receiptType, 'build-concierge-goal-create');
});

test('projection does not claim GitHub local or browser proof without receipts', () => {
  const projection = buildLiveGoalProjection({
    backendStatus: { status: 'live', ok: true, healthRoute: '/api/health' },
    missionOperationsFeed: { status: 'empty', source: 'external-receipt-directory', missions: [], errors: [], projectionSource: 'static-goal-dashboard-seed', githubTruth: 'not-live-readonly-static-seed' },
    buildConcierge: {},
  });
  assert.equal(projection.proofTruth.github, 'unknown');
  assert.equal(projection.proofTruth.local, 'unknown');
  assert.equal(projection.proofTruth.browser, 'unknown');
  assert.equal(projection.currentAgentStates.github.state, 'adapter_unavailable');
  assert.equal(projection.staleWarnings.includes('Static goal-dashboard seed is not presented as live truth.'), true);
});

test('goal ingestion imports unfinished pasted goals, dedupes, and projects imported_unverified V9 candidates', async () => {
  const { importGoalSummaries, readImportedGoalReceipts } = await import('../stephanos-server/services/goalIngestionService.js');
  const directory = await tempDir();
  const payload = { goals: [{ title: 'Historical Mission Control API', intent: 'Add backend API projection for old goals.', source: 'operator-paste', status: 'blocked', lastKnownPR: '#123', blockers: ['needs proof'], nextAction: 'Inspect receipts.' }] };
  const first = await importGoalSummaries(payload, { directory, now: new Date('2026-07-02T00:00:00.000Z') });
  const second = await importGoalSummaries(payload, { directory, now: new Date('2026-07-02T00:00:01.000Z') });
  assert.equal(first.imported.length, 1);
  assert.equal(second.duplicates.length, 1);
  const importedGoals = await readImportedGoalReceipts({ directory });
  const projection = buildLiveGoalProjection({
    now: new Date('2026-07-02T00:00:02.000Z'),
    backendStatus: { status: 'live', ok: true, healthRoute: '/api/health' },
    missionOperationsFeed: { status: 'ready', source: 'external-receipt-directory', missions: [], errors: [] },
    importedGoals,
  });
  assert.equal(projection.importedGoals.verificationState, 'imported_unverified');
  assert.equal(projection.queuedCandidates[0].title, 'Historical Mission Control API');
  assert.equal(projection.executionEngine.watchedGoalCount, 1);
  assert.equal(projection.executionEngine.classifiedGoalCount, 1);
  assert.equal(projection.executionEngine.enrichedCandidates[0].dispatchReadiness, 'MANUAL_DISPATCH_REQUIRED');
  assert.equal(projection.proofTruth.github, 'unknown');
  assert.equal(projection.proofTruth.local, 'unknown');
  assert.equal(projection.proofTruth.browser, 'unknown');
});

test('legacy post-merge candidate labels are not completed live goals', () => {
  const queue = buildConciergeQueue({ completedCandidateIds: ['source-1', 'source-1', 'source-2'] });
  assert.equal(queue.postMergeSyncRequired, true);
  assert.equal(queue.completedCandidates.length, 3, 'legacy source observations are not mutated');
  const projection = buildLiveGoalProjection({
    backendStatus: { ok: true },
    missionOperationsFeed: { status: 'ready' },
    buildConcierge: { queue },
  });
  assert.equal(projection.completedGoalCount, null);
  assert.equal(projection.completionTruth, 'unknown');
  assert.deepEqual(projection.completedCandidates, []);
  assert.equal(projection.sourceCompletionCandidateCount, 2);
  assert.equal(projection.postMergePendingCandidateCount, 2);
  assert.equal(projection.totalGoals, 2);
  assert.deepEqual(projection.sourceCompletionCandidates, [
    { candidateId: 'source-1', postMergeSyncRequired: true },
    { candidateId: 'source-2', postMergeSyncRequired: true },
  ]);
  assert.deepEqual(projection.postMergePendingCandidates, projection.sourceCompletionCandidates);
  assert.equal(projection.proofTruth.local, 'unknown');
  assert.equal(projection.proofTruth.browser, 'unknown');
  assert.equal(projection.commandExecutionAllowed, false);
  assert.equal(projection.mergeAllowed, false);
  assert.equal(projection.codexDispatchAllowed, false);
});

test('ambiguous source-stage candidates remain visible without fabricated acceptance', () => {
  const projection = buildLiveGoalProjection({
    buildConcierge: { queue: { completedCandidates: [
      { candidateId: 'conflict', postMergeSyncRequired: false, completionAccepted: true },
      { candidateId: 'conflict', postMergeSyncRequired: true },
      { candidateId: 'conflict', postMergeSyncRequired: true },
      { candidateId: 'pending', postMergeSyncRequired: true },
      { candidateId: 'label-only', postMergeSyncRequired: false, proofRefs: ['proof/caller-claim'] },
      { candidateId: '' }, { candidateId: ['alias'] }, { candidateId: ' padded ' },
    ] } },
  });
  assert.equal(projection.completedGoalCount, null);
  assert.deepEqual(projection.completedCandidates, []);
  assert.equal(projection.sourceCompletionCandidateCount, 3);
  assert.equal(projection.sourceCompletionIdentityUnprovenCount, 3);
  assert.equal(projection.postMergePendingCandidateCount, 1);
  assert.deepEqual(projection.postMergePendingCandidates, [{ candidateId: 'pending', postMergeSyncRequired: true }]);
  assert.deepEqual(projection.sourceCompletionCandidates, [
    { candidateId: 'conflict', postMergeSyncRequired: null },
    { candidateId: 'pending', postMergeSyncRequired: true },
    { candidateId: 'label-only', postMergeSyncRequired: null },
  ]);
  const empty = buildLiveGoalProjection({});
  assert.equal(empty.completedGoalCount, null, 'no current acceptance producer is not a proven numerical zero');
  assert.equal(empty.sourceCompletionCandidateCount, 0);
  assert.equal(empty.postMergePendingCandidateCount, 0);
});

test('source completion diagnostic rejects identity accessors and proxy rows without invoking them', () => {
  let traps = 0;
  const getter = { get candidateId() { traps++; throw Error('unexpected identity getter'); } };
  const proxy = new Proxy({}, {getOwnPropertyDescriptor() { traps++; throw Error('unexpected proxy'); }});
  const flag = { candidateId: 'flag-accessor', get postMergeSyncRequired() { traps++; throw Error('unexpected flag getter'); } };
  const result = buildLiveGoalProjection({ buildConcierge: { queue: {
    completedCandidates: [getter, proxy, flag],
  } } });
  assert.equal(traps, 0);
  assert.equal(result.completedGoalCount, null);
  assert.equal(result.sourceCompletionIdentityUnprovenCount, 2);
  assert.equal(result.totalGoals, null);
  assert.deepEqual(result.sourceCompletionCandidates, [{candidateId:'flag-accessor',postMergeSyncRequired:null}]);
});

test('overlapping canonical queued and source-completion stages count one exact candidate identity', () => {
  const queue = buildConciergeQueue({
    goals: [{ id: 'same', title: 'Same candidate' }],
    completedCandidateIds: ['same'],
  });
  assert.equal(queue.queuedCandidates[0].candidateId, 'same');
  assert.equal(queue.completedCandidates[0].candidateId, 'same');
  const result = buildLiveGoalProjection({ buildConcierge: { queue } });
  assert.equal(result.totalGoals, 1);
  assert.equal(result.totalGoalIdentityTruth, 'unique-candidate-ids');
  assert.equal(result.queuedGoalCount, 1);
  assert.equal(result.sourceCompletionCandidateCount, 1);
  assert.equal(result.completedGoalCount, null);
});

test('all three candidate buckets contribute exact unique IDs, never stage sum', () => {
  const rows = (...ids) => ids.map(candidateId => ({ candidateId }));
  const result = buildLiveGoalProjection({ buildConcierge: { queue: {
    queuedCandidates: rows('a', 'a', 'b'),
    rejectedCandidates: rows('b', 'c', 'c'),
    completedCandidates: rows('a', 'c', 'd'),
  } } });
  assert.equal(result.totalGoals, 4);
  assert.equal(result.queuedGoalCount, 3);
  assert.equal(result.rejectedCandidates.length, 3);
  assert.equal(result.sourceCompletionCandidateCount, 3);
  assert.equal(result.completedGoalCount, null);
  const empty = buildLiveGoalProjection({});
  assert.equal(empty.totalGoals, 0);
  assert.equal(empty.totalGoalIdentityTruth, 'unique-candidate-ids');
});

test('missing or malformed bounded bucket cannot certify a total', () => {
  const valid = { queuedCandidates: [], rejectedCandidates: [], completedCandidates: [] };
  let traps = 0;
  const getter = { get candidateId() { traps++; throw Error('identity getter'); } };
  const hostile = new Proxy([], { get() { traps++; throw Error('array proxy'); } });
  const oversized = Array(4097);
  Object.defineProperty(oversized, 0, {get() { traps++; throw Error('oversized getter'); }});
  const sparse = Array(1);
  for (const key of Object.keys(valid)) {
    for (const value of [undefined, null, {}, sparse, oversized, hostile, [getter], [{ candidateId: 7 }], [{ candidateId: ' bad ' }]]) {
      const queue = { ...valid, [key]: value };
      const result = buildLiveGoalProjection({ buildConcierge: { queue } });
      assert.equal(result.totalGoals, null, key);
      assert.equal(result.totalGoalIdentityTruth, 'unknown');
      assert.equal(result.completedGoalCount, null);
    }
  }
  assert.equal(traps, 0);
});

test('dense buckets use own numeric rows and never caller iterator or indexed getters', () => {
  let traps = 0;
  const a = [{ candidateId: 'x' }];
  Object.defineProperty(a, Symbol.iterator, { value() { traps++; throw Error('iterator'); } });
  const b = Array(1);
  Object.defineProperty(b, 0, { get() { traps++; throw Error('index getter'); } });
  const valid = { queuedCandidates: a, rejectedCandidates: a, completedCandidates: a };
  const result = buildLiveGoalProjection({ buildConcierge: { queue: valid } });
  assert.equal(result.totalGoals, 1);
  assert.equal(result.queuedGoalCount, 1);
  const malformed = buildLiveGoalProjection({ buildConcierge: { queue: { ...valid, completedCandidates: b } } });
  assert.equal(malformed.totalGoals, null);
  assert.equal(malformed.sourceCompletionIdentityUnprovenCount, 1);
  assert.equal(traps, 0);
});
