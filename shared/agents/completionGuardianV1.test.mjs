import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPLETION_GUARDIAN_STATE,
  buildCompletionGuardianProjection,
  classifyCompletionMission,
} from './completionGuardianV1.mjs';

function mission(overrides = {}) {
  return {
    missionId: 'critical-1284-1286-completion-controller',
    title: 'Complete autonomous programme completion controller',
    currentPhase: 'CREATE_WORKTREE',
    blockers: [],
    continuity: { parkingStatus: 'ACTIVE', repairOwner: '', reason: '' },
    approval: { status: 'not-requested' },
    pullRequest: { merged: false, mergeCommitSha: '' },
    deployment: {
      sync: { status: 'pending' },
      build: { status: 'pending' },
      verify: { status: 'pending' },
      restart: { status: 'pending' },
    },
    evidenceReceipts: [],
    nextAction: { type: 'CREATE_WORKTREE' },
    ...overrides,
  };
}
const backlog = [{
  issueNumbers: [1284, 1286],
  mission: { missionId: 'critical-1284-1286-completion-controller' },
}];

test('orphan-parked mission becomes buildable repair, not forgotten work', () => {
  const state = classifyCompletionMission(mission({
    currentPhase: 'BLOCKED',
    blockers: ['ORPHANED_ACTIVE_MISSION: no active claim and no progress.'],
    continuity: {
      parkingStatus: 'PARKED_BLOCKED',
      repairOwner: 'goal-building-agent',
      reason: 'ORPHANED_ACTIVE_MISSION: no progress.',
    },
  }));
  assert.equal(state, COMPLETION_GUARDIAN_STATE.BUILDABLE_REPAIR);
});

test('approval gate remains parked and never auto-repairs', () => {
  const state = classifyCompletionMission(mission({
    currentPhase: 'AWAITING_OPERATOR_APPROVAL',
    approval: { status: 'pending' },
  }));
  assert.equal(state, COMPLETION_GUARDIAN_STATE.APPROVAL_GATED);
});

test('complete requires merge, deterministic evidence, and all runtime deployment steps', () => {
  const complete = mission({
    currentPhase: 'COMPLETE',
    pullRequest: { merged: true, mergeCommitSha: 'a'.repeat(40) },
    deployment: {
      sync: { status: 'success' },
      build: { status: 'success' },
      verify: { status: 'success' },
      restart: { status: 'success' },
    },
    evidenceReceipts: [{ receiptId: 'proof-1', verified: true }],
  });
  assert.equal(classifyCompletionMission(complete), COMPLETION_GUARDIAN_STATE.COMPLETE_PROVEN);
  assert.equal(
    classifyCompletionMission({ ...complete, deployment: { ...complete.deployment, restart: { status: 'pending' } } }),
    COMPLETION_GUARDIAN_STATE.PROOF_PENDING,
  );
});

test('live runtime investigation is complete from canonical evidence without merge or deployment', () => {
  const state = classifyCompletionMission(mission({
    missionKind: 'live-runtime-investigation',
    currentPhase: 'COMPLETE',
    evidenceReceipts: [{ receiptId: 'runtime-proof', verified: true }],
  }));
  assert.equal(state, COMPLETION_GUARDIAN_STATE.COMPLETE_PROVEN);
});

test('elastic mission id preserves canonical durable goal ownership', () => {
  const projected = buildCompletionGuardianProjection({
    missions: [mission({ missionId: 'critical-2434-elastic-goal' })],
    goals: [{ issueNumber: 2434, state: 'READY', mirrorBuildPickupAllowed: true }],
    backlog: [],
  });
  assert.deepEqual(projected.missionRows[0].issueNumbers, [2434]);
  assert.deepEqual(projected.readyUnownedGoalIssueNumbers, []);
});

test('regression reopens previously complete mission', () => {
  assert.equal(
    classifyCompletionMission(mission({ currentPhase: 'COMPLETE' }), {
      regressedMissionIds: ['critical-1284-1286-completion-controller'],
    }),
    COMPLETION_GUARDIAN_STATE.REGRESSION_REPAIR_REQUIRED,
  );
});

test('projection exposes repair queue and ready goals without inventing another scheduler', () => {
  const projected = buildCompletionGuardianProjection({
    observedAtUtc: '2026-09-27T12:50:00.000Z',
    backlog,
    missions: [mission({
      currentPhase: 'BLOCKED',
      blockers: ['ORPHANED_ACTIVE_MISSION: no progress.'],
      continuity: {
        parkingStatus: 'PARKED_BLOCKED',
        repairOwner: 'goal-building-agent',
        reason: 'ORPHANED_ACTIVE_MISSION: no progress.',
      },
    })],
    goals: [
      { issueNumber: 1284, state: 'READY', mirrorBuildPickupAllowed: true },
      { issueNumber: 1286, state: 'READY', mirrorBuildPickupAllowed: true },
      { issueNumber: 2434, state: 'READY', mirrorBuildPickupAllowed: true },
    ],
  });
  assert.equal(projected.finalVerdict, 'COMPLETION_GUARDIAN_ACTION_REQUIRED');
  assert.equal(projected.repairQueue.length, 1);
  assert.deepEqual(projected.readyUnownedGoalIssueNumbers, [2434]);
  assert.equal(projected.duplicateSchedulerCreated, false);
  assert.equal(projected.mergeAuthority, false);
});

test('an agent phase with no durable pickup is pending and requires existing-owner reconciliation, not progress or a new handoff', () => {
  for (const currentPhase of ['AGENT_IMPLEMENTATION', 'LIVE_RUNTIME_INVESTIGATION', 'REPAIR_REQUIRED']) {
    const queued = mission({ currentPhase, dispatch: { status: 'pending', startedAt: '' } });
    assert.equal(classifyCompletionMission(queued), 'PICKUP_PENDING');
    const p = buildCompletionGuardianProjection({ missions: [queued], backlog });
    assert.equal(p.finalVerdict, 'COMPLETION_GUARDIAN_ACTION_REQUIRED');
    assert.equal(p.counts.PICKUP_PENDING, 1);
    assert.equal(p.counts.IN_PROGRESS, 0);
    assert.equal(p.actionableCount, 1);
    assert.equal(p.pickupPendingCount, 1);
    assert.deepEqual(p.repairQueue, []);
    assert.deepEqual(p.pickupFollowUps, [{
      missionId: queued.missionId, issueNumbers: [1284, 1286],
      owner: 'mission-orchestrator-worker', nextAction: 'RECONCILE_EXISTING_MISSION_PICKUP',
      pickupProven: false, responsibilityRetained: true,
      duplicateDispatchAllowed: false, publicationIsTerminal: false,
    }]);
  }
});
test('running label without valid start or with unresolved physical pickup audit stays pending', () => {
  for (const overrides of [
    { dispatch: { status: 'running', startedAt: '' } },
    { dispatch: { status: 'running', startedAt: 'malformed' } },
    { dispatch: { status: 'running', startedAt: '0' } },
    { dispatch: { status: 'running', startedAt: '2027-01-01T15:00:00Z' } },
    { dispatch: { status: 'running', startedAt: '2027-01-01T16:30:00.000Z' } },
    { dispatch: { status: 'running', startedAt: '2027-01-01T15:00:00.000Z' }, storeMetadata: { pendingWorkerPickupAuditV1: {} } },
    { dispatch: undefined },
  ]) assert.equal(classifyCompletionMission(mission({ currentPhase: 'AGENT_IMPLEMENTATION', ...overrides }), { observedAtUtc: '2027-01-01T16:00:00.000Z' }), 'PICKUP_PENDING');
  const running = mission({ currentPhase: 'AGENT_IMPLEMENTATION', dispatch: { status: 'running', startedAt: '2027-01-01T15:00:00.000Z' } });
  assert.equal(classifyCompletionMission(running, { observedAtUtc: '2027-01-01T16:00:00.000Z' }), COMPLETION_GUARDIAN_STATE.IN_PROGRESS);
  assert.deepEqual(buildCompletionGuardianProjection({ missions: [running], observedAtUtc: '2027-01-01T16:00:00.000Z' }).pickupFollowUps, []);
});
test('approval, cancellation and blocked repair remain distinct from pickup follow-up', () => {
  const pending = mission({ currentPhase: 'AGENT_IMPLEMENTATION', dispatch: { status: 'pending', startedAt: '' } });
  assert.equal(classifyCompletionMission({ ...pending, currentPhase: 'CANCELLED' }), COMPLETION_GUARDIAN_STATE.TERMINAL_INACTIVE);
  assert.equal(classifyCompletionMission({ ...pending, approval: { status: 'pending' } }), COMPLETION_GUARDIAN_STATE.APPROVAL_GATED);
  assert.equal(classifyCompletionMission({ ...pending, pullRequest: { merged: true, mergeCommitSha: 'a'.repeat(40) } }), COMPLETION_GUARDIAN_STATE.PROOF_PENDING);
  const blocked = mission({ missionId: 'critical-1645-parked', currentPhase: 'BLOCKED', blockers: ['ORPHANED_ACTIVE_MISSION'], continuity: { parkingStatus: 'PARKED_BLOCKED', repairOwner: 'goal-building-agent' } });
  const p = buildCompletionGuardianProjection({ missions: [pending, blocked], backlog });
  assert.equal(p.actionableCount, 2);
  assert.equal(p.pickupPendingCount, 1);
  assert.equal(p.repairQueue.length, 1);
  assert.equal(p.repairQueue[0].missionId, blocked.missionId);
  assert.equal(p.pickupFollowUps[0].missionId, pending.missionId);
});

test('observation timestamp must be coherent before running can retain nominal progress', () => {
  const running = mission({ currentPhase: 'AGENT_IMPLEMENTATION', dispatch: { status: 'running', startedAt: '2027-01-01T15:00:00.000Z' } });
  for (const observedAtUtc of ['0', '9999', 'not-a-date', '2027-01-01T14:59:59.999Z']) {
    assert.equal(classifyCompletionMission(running, { observedAtUtc }), 'PICKUP_PENDING');
  }
  assert.equal(classifyCompletionMission(running, { observedAtUtc: '2027-01-01T15:00:00Z' }), COMPLETION_GUARDIAN_STATE.IN_PROGRESS);
});

test('projection cannot coerce explicit invalid observation into fresh evidence', () => {
  const running = mission({ currentPhase: 'AGENT_IMPLEMENTATION', dispatch: { status: 'running', startedAt: '2027-01-01T15:00:00.000Z' } });
  for (const observedAtUtc of ['', ' 2027-01-01T16:00:00.000Z ', ['2027-01-01T16:00:00.000Z'], { toString(){ throw Error('not a timestamp'); } }]) {
    const p = buildCompletionGuardianProjection({ missions: [running], observedAtUtc });
    assert.equal(p.missionRows[0].classification, 'PICKUP_PENDING');
    assert.equal(p.finalVerdict, 'COMPLETION_GUARDIAN_ACTION_REQUIRED');
  }
});

test('terminal complete labels without required proof stay proof pending, never active progress or fresh pickup', () => {
  const completion = mission({currentPhase: 'COMPLETE', dispatch: {status: 'complete'}});
  const investigation = {...completion, missionKind: 'live-runtime-investigation'};
  const implementation = {...completion, missionKind: 'implementation'};
  const merged = {...implementation, pullRequest: {merged:true, mergeCommitSha: 'a'.repeat(40)}, deployment: {sync:{status:'success'},build:{status:'success'},verify:{status:'success'},restart:{status:'success'}}};
  const unproven = [investigation, {...investigation, evidenceReceipts:[{receiptId:'old',verified:false}]},
    implementation, {...implementation, evidenceReceipts:[{receiptId:'proof',verified:true}]},
    merged, {...merged, pullRequest:{merged:true,mergeCommitSha:''}, evidenceReceipts:[{receiptId:'proof',verified:true}]},
    {...merged, deployment:{...merged.deployment,restart:{status:'pending'}}, evidenceReceipts:[{receiptId:'proof',verified:true}]}];
  for (const row of unproven) {
    assert.equal(classifyCompletionMission(row), COMPLETION_GUARDIAN_STATE.PROOF_PENDING);
    const p = buildCompletionGuardianProjection({missions:[row]});
    assert.equal(p.counts.PROOF_PENDING, 1);
    assert.equal(p.counts.IN_PROGRESS, 0);
    assert.equal(p.counts.COMPLETE_PROVEN, 0);
    assert.equal(p.pickupFollowUps.length, 0);
    assert.equal(p.repairQueue.length, 0);
    assert.equal(p.mergeAuthority, false);
    assert.equal(p.runtimeMutationAuthority, false);
  }
  assert.equal(classifyCompletionMission({...investigation,evidenceReceipts:[{receiptId:'proof',verified:true}]}), COMPLETION_GUARDIAN_STATE.COMPLETE_PROVEN);
  assert.equal(classifyCompletionMission({...merged,evidenceReceipts:[{receiptId:'proof',verified:true}]}), COMPLETION_GUARDIAN_STATE.COMPLETE_PROVEN);
  assert.equal(classifyCompletionMission({...completion,approval:{status:'pending'}}), COMPLETION_GUARDIAN_STATE.APPROVAL_GATED);
  assert.equal(classifyCompletionMission({...completion,currentPhase:'CANCELLED'}), COMPLETION_GUARDIAN_STATE.TERMINAL_INACTIVE);
  assert.equal(classifyCompletionMission(completion,{regressedMissionIds:[completion.missionId]}), COMPLETION_GUARDIAN_STATE.REGRESSION_REPAIR_REQUIRED);
});
