import { foundryForgeWorkerCapacityStatusId } from './githubContinuityCapacityPublicationV1.mjs';
// Exercise the original #2002 runtime proof gate in existing GitHub-hosted dashboard CI.
import './goalBuildingAgentV1.observation.test.mjs';
import './goalBuildConveyorOverviewV1.controller-freshness.test.mjs';
import { projectGoalBuildConveyorOverviewV1 as project } from './goalBuildConveyorOverviewV1.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildGoalDashboardEstateSummary } from './goalDashboardEstateSummaryV1.mjs';

const NOW = Date.parse('2026-09-22T06:30:00.000Z');

function goals(count, status = 'ACTIVE') {
  return Array.from({ length: count }, (_, index) => ({
    goalId: `goal-${1200 + index}`,
    title: `Durable goal ${index + 1}`,
    status,
    timestampUtc: '2026-09-22T06:29:00.000Z',
  }));
}

test('the complete 86-goal estate is preserved without portfolio truncation', () => {
  const goalRecords = goals(86);
  const proofRecords = goalRecords.map((goal) => ({
    goalId: goal.goalId,
    status: 'PASS',
    timestampUtc: '2026-09-22T06:29:30.000Z',
  }));
  const summary = buildGoalDashboardEstateSummary({ goalRecords, proofRecords, nowMs: NOW });

  assert.equal(summary.totalOpenGoals, 86);
  assert.equal(summary.goals.length, 86);
  assert.equal(summary.stateCounts.active, 86);
  assert.equal(summary.proofCounts.current, 86);
  assert.equal(summary.goals[0].goalId, '#1200');
  assert.equal(summary.goals.at(-1).goalId, '#1285');
});

test('latest terminal state removes a goal while old active history cannot resurrect it', () => {
  const summary = buildGoalDashboardEstateSummary({
    nowMs: NOW,
    goalRecords: [
      { goalId: 'goal-1219', title: 'Old active state', status: 'ACTIVE', timestampUtc: '2026-09-22T06:00:00Z' },
      { goalId: 'goal-1219', title: 'Closed state', status: 'COMPLETED', timestampUtc: '2026-09-22T06:20:00Z' },
      { goalId: 'goal-1622', title: 'Still active', status: 'ACTIVE', timestampUtc: '2026-09-22T06:25:00Z' },
    ],
  });

  assert.equal(summary.totalOpenGoals, 1);
  assert.deepEqual(summary.goals.map((goal) => goal.goalId), ['#1622']);
});

test('estate state buckets remain explicit rather than collapsing into one green status', () => {
  const states = [
    ['goal-1', 'ELIGIBLE'],
    ['goal-2', 'BUILDING'],
    ['goal-3', 'PARKED_EXACT_BLOCKER'],
    ['goal-4', 'WAITING_DEPENDENCY'],
    ['goal-5', 'OPERATOR_READY_PARKED'],
    ['goal-6', 'SOMETHING_NEW'],
  ];
  const summary = buildGoalDashboardEstateSummary({
    nowMs: NOW,
    goalRecords: states.map(([goalId, status]) => ({ goalId, title: goalId, status, timestampUtc: '2026-09-22T06:29:00Z' })),
  });

  assert.deepEqual(summary.stateCounts, {
    eligible: 1,
    active: 1,
    parked: 1,
    waitingDependency: 1,
    operatorReady: 1,
    unknown: 1,
  });
  assert.equal(summary.proofCounts.unknown, 6);
});

test('proof freshness is tracked independently from open-goal state', () => {
  const summary = buildGoalDashboardEstateSummary({
    nowMs: NOW,
    staleAfterMs: 60_000,
    goalRecords: [
      { goalId: 'goal-10', title: 'Fresh proof', status: 'ACTIVE', timestampUtc: '2026-09-22T06:29:00Z' },
      { goalId: 'goal-11', title: 'Stale proof', status: 'ACTIVE', timestampUtc: '2026-09-22T06:29:00Z' },
      { goalId: 'goal-12', title: 'No proof', status: 'ACTIVE', timestampUtc: '2026-09-22T06:29:00Z' },
    ],
    proofRecords: [
      { goalId: 'goal-10', timestampUtc: '2026-09-22T06:29:30Z' },
      { goalId: 'goal-11', timestampUtc: '2026-09-22T06:00:00Z' },
    ],
  });

  assert.deepEqual(summary.proofCounts, { current: 1, stale: 1, unknown: 1 });
});

// The overview consumes this same estate and preserves its truth boundaries.
{
const NOW = Date.parse('2026-10-26T15:00:00Z');
const at = offset => new Date(NOW + offset).toISOString();
const options = { nowMs: NOW };
// Source-qualified signed-stage fixtures use an independent, timestamped Core
// witness. Do not re-age this witness from a fresh HTTP/dashboard request.
const signedOptions = { ...options, statusRecords: [{
  statusId: 'stephanos-core-daemon-current', timestampUtc: at(-1000), sourceHead: 'a'.repeat(40),
}] };
function input() {
  return {
    goalBuildGateObservatory: { schemaVersion: 'stephanos.goal-build-gate-observatory.v1',
      diagnosticOnly: true, approvalAuthority: false, mergeAuthority: false,
      sourceHead: 'a'.repeat(40), observedAtUtc: at(-1000), observationStatus: 'EVIDENCE_AVAILABLE',
      gates: [4, 5, 6, 7, 18, 19, 20, 21, 22].map(id => ({ id, title: 'Checkpoint '+id,
        owner: 'Existing owner', status: 'PASS', observedAtUtc: at(-1000), proofRef: 'workspace:proof/gate-'+id })),
      exactNextAction: 'Continue through the existing owner.' },
    stephanosBuildTruth: { schemaVersion: 'stephanos.sovereign-build-truth.v1', truth: 'CURRENT',
      sourceHead: 'a'.repeat(40), observedAtUtc: at(-1000), state: 'BUILDING', activeMaterialLaneCount: 2, targetMaterialLaneCount: 15,
      lastMaterialProgressAtUtc: at(-3000), blockers: [], nextAction: 'Continue bounded build.',
      goals: [1, 2].map(n => ({ issue: '#'+n, title: 'Goal '+n, state: 'BUILDING', builder: 'worker-one',
        lastMaterialProgressAtUtc: at(-3000), proofRefs: ['workspace:proof/gate-19', 'proof/material-'+n] })) },
    goalEstate: { schemaVersion: 'stephanos.goal-dashboard-estate-summary.v1', totalOpenGoals: 9,
      stateCounts: { eligible: 3, active: 2, parked: 2, waitingDependency: 1, operatorReady: 1 },
      goals: [{ statusTruth: 'CURRENT', observedAtUtc: at(-1000) }, { statusTruth: 'STALE', observedAtUtc: at(-900000) }] },
    controllerFleet: { controllers: [{ controllerId: 'controller-one', title: 'Controller one', freshness: 'CURRENT',
      activityState: 'BUILDING', timestampUtc: at(-1000), lastMaterialActionAtUtc: at(-3000), proofRefs: ['proof/material'] }] },
  };
}
test('keeps unsigned goal-to-worker attribution separate from generic signed stage gates', () => {
  const original = input(), snapshot = structuredClone(original), result = project(original, signedOptions);
  assert.equal(result.state, 'UNKNOWN');
  assert.equal(result.workers.length, 0);
  assert.equal(result.buildingGoalCount, 0);
  assert.equal(result.materialLanes, 2);
  assert.equal(result.targetMaterialLanes, 15);
  assert.equal(result.stages.find(s => s.id === 'commit').state, 'UNKNOWN');
  assert.equal(result.stages.find(s => s.id === 'pickup').state, 'DIAGNOSTIC');
  assert.equal(result.stages.find(s => s.id === 'edit').proofRefs[0], result.stages.find(s => s.id === 'test').proofRefs[0]);
  assert.equal(result.queueCounts.open, 9);
  assert.equal(result.uncertainGoalCount, 1);
  assert.equal(result.lastActivity.atUtc, at(-3000));
  assert.deepEqual(original, snapshot);
});
test('empty input has unknown counts and no invented zero workers or green stages', () => {
  const result = project({}, options);
  assert.equal(result.state, 'UNKNOWN');
  assert.equal(result.buildingGoalCount, null);
  assert.equal(result.queueCounts.open, null);
  assert.equal(result.lastActivity, null);
  assert.ok(result.stages.every(s => s.state === 'UNKNOWN'));
});
test('fresh HTTP/build observation cannot renew expired material proof or signed gate', () => {
  const data = input();
  data.stephanosBuildTruth.goals.forEach(g => g.lastMaterialProgressAtUtc = at(-600001));
  data.goalBuildGateObservatory.gates.find(g => g.id === 19).observedAtUtc = at(-600001);
  const result = project(data, signedOptions);
  assert.equal(result.workers.length, 0);
  assert.equal(result.state, 'UNKNOWN');
  assert.equal(result.stages.find(s => s.id === 'pickup').state, 'STALE');
});
test('expired and future build sources never report live building', () => {
  for (const offset of [-600001, 1]) {
    const data = input();data.stephanosBuildTruth.observedAtUtc = at(offset);
    const result = project(data, options);
    assert.equal(result.buildLive, false);
    assert.equal(result.buildingGoalCount, null);
    assert.equal(result.workers.length, 0);
  }
});
test('unsigned, stale, future or authority-bearing checkpoint objects cannot green physical pickup', () => {
  for (const change of [ledger => ledger.schemaVersion = 'raw-observation', ledger => ledger.observationStatus = 'UNVERIFIED',
    ledger => ledger.observedAtUtc = at(1), ledger => ledger.observedAtUtc = at(-600001),
    ledger => ledger.approvalAuthority = true, ledger => ledger.sourceHead = '']) {
    const data = input();change(data.goalBuildGateObservatory);
    const result = project(data, options);
    assert.notEqual(result.stages.find(s => s.id === 'pickup').state, 'PROVEN');
  }
});
test('selection, running controllers and forged summary counts never prove a material builder', () => {
  const data = input();data.stephanosBuildTruth.goals = [{ state: 'QUEUED', builder: 'claimed-worker' },
    { state: 'BUILDING', builder: 'no-proof', lastMaterialProgressAtUtc: at(-1) }];
  data.stephanosBuildTruth.buildingGoalCount = 15;
  const result = project(data, options);
  assert.equal(result.workers.length, 0);assert.equal(result.buildingGoalCount, 0);
});
test('Goal #2002: source-only BUILDING cannot green without signed, bound pickup evidence', () => {
  const valid = input();
  const unsigned = structuredClone(valid); delete unsigned.goalBuildGateObservatory;
  const arbitrary = project(unsigned, options);
  assert.equal(arbitrary.state, 'UNKNOWN');
  assert.equal(arbitrary.buildingGoalCount, 0);
  assert.equal(arbitrary.workers.length, 0);
  assert.notEqual(arbitrary.trafficLight, 'GREEN');
  assert.ok(arbitrary.octopusFleet.builders.every(builder => builder.light !== 'GREEN'));
  const mismatched = structuredClone(valid);
  mismatched.stephanosBuildTruth.goals.forEach(goal => goal.proofRefs = ['arbitrary-self-report']);
  assert.equal(project(mismatched, options).buildingGoalCount, 0);
  const wrongHead = structuredClone(valid);
  wrongHead.stephanosBuildTruth.sourceHead = 'b'.repeat(40);
  assert.equal(project(wrongHead, options).buildingGoalCount, 0);
  const positive = project(valid, options);
  assert.equal(positive.state, 'UNKNOWN');
  assert.equal(positive.buildingGoalCount, 0);
  assert.equal(positive.octopusFleet.builders[0].state, 'REPORTED_UNVERIFIED');
});
test('Goal #2002: one diagnostic pickup cannot be replayed across goals, workers or controllers', () => {
  const data = input();
  const ref = 'workspace:proof/gate-19';
  const original = structuredClone(data);
  // The original fixture already provides two goals that share one gate ref.
  // Even a current gate 18 and gate 19 pair has no authenticated goal or
  // worker execution identity in the verified *public* 23-gate schema.
  data.stephanosBuildTruth.goals[0].sourceHead = 'a'.repeat(40);
  data.stephanosBuildTruth.goals[1].builder = 'different-worker';
  data.stephanosBuildTruth.goals[1].sourceHead = 'a'.repeat(40);
  data.controllerFleet.controllers[0].trafficLight = 'GREEN';
  data.controllerFleet.controllers[0].proofRefs = [ref];
  data.controllerFleet.controllers[0].materialActionsSucceeded = 9;
  const duplicated = project(data, signedOptions);
  assert.equal(duplicated.stages.find(stage => stage.id === 'pickup').state, 'DIAGNOSTIC',
    'the separately signed diagnostic stage stays visible');
  assert.equal(duplicated.state, 'UNKNOWN');
  assert.equal(duplicated.buildingGoalCount, 0);
  assert.equal(duplicated.workers.length, 0);
  assert.equal(duplicated.controllers[0].trafficLight, 'AMBER');
  assert.equal(duplicated.octopusFleet.controllers[0].materialActions, null);
  assert.equal(duplicated.octopusFleet.provenMaterialLaneCount, 0);
  assert.ok(duplicated.octopusFleet.builders.every(builder => builder.light !== 'GREEN'));
  // A lone matching worker is still unsigned as an *identity*: a string match
  // is not a proof of which goal/claim/execution produced gate 19.
  data.stephanosBuildTruth.goals = [data.stephanosBuildTruth.goals[0]];
  assert.equal(project(data, signedOptions).buildingGoalCount, 0);
  data.stephanosBuildTruth.goals[0].sourceHead = '';
  assert.equal(project(data, signedOptions).buildingGoalCount, 0);
  assert.equal(original.goalBuildGateObservatory.gates.length, 9, 'fixture was not altered');
});
test('Goal #2002: pickup stage requires a current, successful claim without any gate veto', () => {
  const valid = input();
  assert.equal(project(valid, signedOptions).stages.find(stage => stage.id === 'pickup').state, 'DIAGNOSTIC');
  const noClaim = structuredClone(valid);
  noClaim.goalBuildGateObservatory.gates = noClaim.goalBuildGateObservatory.gates.filter(gate => gate.id !== 18);
  assert.notEqual(project(noClaim, signedOptions).stages.find(stage => stage.id === 'pickup').state, 'PROVEN');
  const failedClaim = structuredClone(valid);
  failedClaim.goalBuildGateObservatory.gates.find(gate => gate.id === 18).status = 'FAIL';
  assert.equal(project(failedClaim, signedOptions).state, 'BLOCKED');
  assert.equal(project(failedClaim, signedOptions).buildingGoalCount, 0);
  assert.notEqual(project(failedClaim, signedOptions).stages.find(stage => stage.id === 'pickup').state, 'PROVEN');
  const staleClaim = structuredClone(valid);
  staleClaim.goalBuildGateObservatory.gates.find(gate => gate.id === 18).observedAtUtc = at(-600001);
  assert.notEqual(project(staleClaim, signedOptions).stages.find(stage => stage.id === 'pickup').state, 'PROVEN');
  const separateVeto = structuredClone(valid);
  separateVeto.goalBuildGateObservatory.gates.push({
    id: 8, status: 'FAIL', observedAtUtc: at(-1000), proofRef: 'workspace:proof/veto',
    title: 'Original source custody', owner: 'Existing original owner', typedBlocker: 'CUSTODY_UNPROVEN',
  });
  assert.equal(project(separateVeto, signedOptions).state, 'BLOCKED');
  assert.notEqual(project(separateVeto, signedOptions).stages.find(stage => stage.id === 'pickup').state, 'PROVEN');
});
test('Goal #2002: global BLOCKED worker vetoes reported BUILDING and Octopus green', () => {
  const data = input();
  data.stephanosBuildTruth.state = 'BLOCKED';
  data.stephanosBuildTruth.blockers = ['CONTROL_TOWER_PREVIOUS_BUILD_UNRESOLVED'];
  const result = project(data, options);
  assert.equal(result.state, 'BLOCKED');
  assert.equal(result.trafficLight, 'RED');
  assert.equal(result.buildingGoalCount, 0);
  assert.equal(result.workers.length, 0);
  assert.ok(result.octopusFleet.builders.every(builder => builder.light !== 'GREEN'));
});
test('first real veto retains owner and proof even outside the nine display stages; stale veto clears', () => {
  const data = input();
  data.goalBuildGateObservatory.gates.unshift({ id: 8, title: 'Source custody', status: 'FAIL',
    owner: 'Original lease owner', typedBlocker: 'CUSTODY_UNPROVEN', observedAtUtc: at(-2000), proofRef: 'workspace:proof/custody' });
  let result = project(data, signedOptions);
  assert.equal(result.state, 'BLOCKED');assert.equal(result.bottleneck.owner, 'Original lease owner');
  assert.equal(result.bottleneck.proofRef, 'workspace:proof/custody');
  data.goalBuildGateObservatory.gates[0].observedAtUtc = at(-600001);
  result = project(data, signedOptions);assert.equal(result.bottleneck, null);
});
test('zero is a known empty estate and future heartbeat is never last material movement', () => {
  const data = input();data.goalEstate.totalOpenGoals = 0;
  data.controllerFleet.controllers[0].lastMaterialActionAtUtc = at(1000);
  data.stephanosBuildTruth.lastMaterialProgressAtUtc = '';
  const result = project(data, options);assert.equal(result.queueCounts.open, 0);assert.equal(result.lastActivity, null);
});
test('fresh wrapper does not make an upstream STALE build state live', () => {
  const data = input();data.stephanosBuildTruth.state = 'STALE';
  data.stephanosBuildTruth.blockers = ['SOURCE_CUSTODY_UNPROVEN'];
  const result = project(data, options);
  assert.equal(result.state, 'STALE');assert.equal(result.buildLive, false);
  assert.equal(result.buildingGoalCount, null);assert.equal(result.bottleneck, null);
  assert.equal(result.lastReportedBlocker, 'SOURCE_CUSTODY_UNPROVEN');
});
test('canonical mission trace remains visible without being promoted to physical pickup proof', () => {
  const data = input();delete data.goalBuildGateObservatory;
  data.goals = [{ issue: '#42', title: 'Exact canonical goal title', controllerTitle: 'Existing controller' }];
  data.autonomyBuildTrack = { schemaVersion: 'stephanos.autonomy-build-track.v1', sourceHead: 'b'.repeat(40),
    issueNumber: 42, missionId: 'mission-42', timestampUtc: at(-1000), currentGate: 'CLAIM', currentState: 'WAITING',
    gates: [{ id: 'SELECT', state: 'PASS' }, { id: 'CLAIM', state: 'WAITING' }, { id: 'WORKER', state: 'PASS' }] };
  const result = project(data, options);
  assert.equal(result.trace.title, 'Exact canonical goal title');
  assert.equal(result.trace.truth, 'CURRENT');
  assert.equal(result.stages.find(s => s.id === 'select').traceState, 'PASS');
  assert.equal(result.stages.find(s => s.id === 'pickup').traceState, 'PASS');
  assert.equal(result.stages.find(s => s.id === 'pickup').state, 'UNKNOWN');
  assert.equal(result.stages.find(s => s.id === 'merge').state, 'UNKNOWN');
  for (const timestampUtc of [at(-600001), at(1)]) {
    data.autonomyBuildTrack.timestampUtc=timestampUtc;
    assert.equal(project(data, options).stages.find(s => s.id === 'select').traceState, '');
  }
});
test('Goal #2961: unsigned logical PASS remains amber even when the original report is fresh', () => {
  const stamp = at(-1000);
  const track = { schemaVersion: 'stephanos.autonomy-build-track.v1',
    sourceHead: '', missionId: '', issueNumber: null, timestampUtc: stamp,
    gates: [{ id: 'SELECT', state: 'PASS' }, { id: 'CLAIM', state: 'PASS' },
      { id: 'WORKER', state: 'PASS' }] };
  const data = input(); delete data.goalBuildGateObservatory;
  const report = { statusId: 'autonomy-build-track-current', timestampUtc: stamp, autonomyTrack: track };
  const original = structuredClone(data);
  const result = project(data, { ...options, statusRecords: [report] });
  assert.deepEqual(data, original);
  assert.equal(result.trace.truth, 'CURRENT');
  assert.equal(result.trace.sourceBinding, 'SOURCE_HEAD_MISSING');
  for (const stageId of ['select', 'claim', 'pickup']) {
    const stage = result.stages.find(s => s.id === stageId);
    assert.equal(stage.state, 'UNKNOWN', 'no signed stage evidence');
    assert.equal(stage.operational.truth, 'CURRENT', 'keep fresh report visible');
    assert.equal(stage.operational.trafficLight, 'AMBER', 'reported PASS cannot be signed-green');
  }
});
test('Goal #2961: signed checkpoint stays independently green while a logical PASS stays amber', () => {
  const data = input();
  data.autonomyBuildTrack = { schemaVersion: 'stephanos.autonomy-build-track.v1',
    sourceHead: 'a'.repeat(40), missionId: 'mission-42', issueNumber: 42,
    timestampUtc: at(-1000), gates: [{ id: 'SELECT', state: 'PASS' }] };
  const stage = project(data, { ...signedOptions, statusRecords: [
    ...signedOptions.statusRecords,
    { statusId: 'autonomy-build-track-current', timestampUtc: at(-1000),
      autonomyTrack: data.autonomyBuildTrack },
  ] }).stages.find(s => s.id === 'select');
  assert.equal(stage.state, 'PROVEN');
  assert.equal(stage.trafficLight, 'GREEN', 'separate signed gate proof retains green');
  assert.equal(stage.operational.trafficLight, 'AMBER', 'the logical report does not self-approve');
});

test('a trace with a different source head cannot annotate the signed ledger', () => {
  const data = input();data.autonomyBuildTrack = { schemaVersion: 'stephanos.autonomy-build-track.v1',
    sourceHead: 'b'.repeat(40), issueNumber: 42, missionId: 'mission-42', timestampUtc: at(-1),
    gates: [{ id: 'SELECT', state: 'PASS' }] };
  const result = project(data, options);
  assert.equal(result.trace.truth, 'STALE');assert.equal(result.stages.find(s => s.id === 'select').traceState, '');
});

test('a canonical system cycle survives missing mission and source head without granting signed proof', () => {
  const data = input();delete data.goalBuildGateObservatory;
  const record = { statusId: 'autonomy-build-track-current', timestampUtc: at(-1000), autonomyTrack: {
    schemaVersion: 'stephanos.autonomy-build-track.v1', timestampUtc: at(-1000), sourceHead: '', missionId: '', issueNumber: null,
    currentGate: 'ELIGIBLE_GOAL', currentState: 'WAITING', materialActionsSucceeded: 0,
    cycleDecision: { safeEligibleWorkRemaining: 0 }, gates: [
      { id: 'ELIGIBLE_GOAL', state: 'WAITING', reason: 'NO_ELIGIBLE_GOAL_OBSERVED' },
      { id: 'WORKER', state: 'NOT_REACHED', reason: 'WORKER_PICKUP_NOT_OBSERVED' },
    ] } };
  const result = project(data, { ...options, statusRecords: [record] });
  assert.equal(result.trace.scope, 'SYSTEM');assert.equal(result.trace.issue, '');
  assert.equal(result.trace.sourceBinding, 'SOURCE_HEAD_MISSING');
  assert.equal(result.trace.readyWorkCount, 0);assert.equal(result.trace.materialActionsSucceeded, 0);
  assert.equal(result.stages.find(s => s.id === 'admission').operational.label, 'Waiting here');
  assert.equal(result.stages.find(s => s.id === 'pickup').operational.label, 'Not reached');
  assert.equal(result.stages.find(s => s.id === 'pickup').state, 'UNKNOWN');
  assert.equal(result.trace.observedAtUtc, record.timestampUtc);
  assert.equal(project({ ...data, autonomyBuildTrack: record.autonomyTrack }, options).trace, null,
    'A headless fallback object cannot replace the canonical publisher record');
  record.autonomyTrack.missionId = 'partial-mission';
  assert.equal(project(data, { ...options, statusRecords: [record] }).trace, null,
    'A partial mission identity cannot be attributed to a goal');
});
test('HTTP wrapper and inner timestamps cannot renew an expired or absent publisher record', () => {
  const data = input();delete data.goalBuildGateObservatory;
  data.autonomyBuildTrack = { schemaVersion: 'stephanos.autonomy-build-track.v1', sourceHead: 'a'.repeat(40),
    missionId: '', issueNumber: null, timestampUtc: at(-1), gates: [{ id: 'SELECT', state: 'PASS' }] };
  for (const offset of [-600001, 1]) {
    const result = project(data, { ...options, statusRecords: [{ statusId: 'autonomy-build-track-current',
      timestampUtc: at(offset), autonomyTrack: data.autonomyBuildTrack }] });
    assert.equal(result.trace.truth, 'STALE');
    assert.equal(result.stages.find(s => s.id === 'select').operational?.truth ?? 'NO_VALID_TIME', offset < 0 ? 'STALE' : 'NO_VALID_TIME');
  }
  assert.equal(project(data, { ...options, statusRecords: [] }).trace, null);
  const record = { statusId: 'autonomy-build-track-current', timestampUtc: at(-1),
    autonomyTrack: { ...data.autonomyBuildTrack, timestampUtc: at(-600001) } };
  assert.equal(project(data, { ...options, statusRecords: [record] }).trace.truth, 'STALE');
});
test('fresh Core health remains separate from stale builders and expires at its original observation', () => {
  const data = input();data.stephanosBuildTruth.state = 'STALE';
  const core = { statusId: 'stephanos-core-daemon-current', sourceHead: 'a'.repeat(40), timestampUtc: at(-1000),
    daemonHealthy: true, missionWorkerHealthy: false, backendHealthy: true,
    goalBuildGateSignedPublisherVerdict: 'GATE_SIGNING_AUTHORITY_NOT_COMMISSIONED' };
  let result = project(data, { ...options, statusRecords: [core] });
  assert.deepEqual(result.health.map(h => h.state), ['HEALTHY', 'UNHEALTHY', 'HEALTHY']);
  assert.equal(result.buildingGoalCount, null);assert.deepEqual(result.workers, []);
  assert.equal(result.lastActivity.atUtc, at(-3000));
  core.timestampUtc = at(-600001);
  result = project(data, { ...options, statusRecords: [core] });
  assert.ok(result.health.every(h => h.state === 'UNKNOWN'));
  assert.equal(result.signedProof.publisherVerdict, '');
});
test('current independent service health survives a stopped Core status publisher', () => {
  const data = input();
  const staleCore = { statusId: 'stephanos-core-daemon-current', sourceHead: 'a'.repeat(40),
    timestampUtc: at(-700000), daemonHealthy: true, missionWorkerHealthy: false, backendHealthy: false };
  data.captainsBridge = { runtimeHealth: { services: [
    { serviceId: 'mission-worker', sourceHead: 'a'.repeat(40),
      freshness: 'CURRENT', trafficLight: 'GREEN', observedAtUtc: at(-1000) },
    { serviceId: 'backend', sourceHead: 'a'.repeat(40),
      freshness: 'CURRENT', trafficLight: 'GREEN', observedAtUtc: at(-2000) },
  ] } };
  let result = project(data, { ...options, statusRecords: [staleCore] });
  assert.deepEqual(result.health.map(h => h.state), ['UNKNOWN', 'HEALTHY', 'HEALTHY']);
  assert.equal(result.health[1].evidenceSource, 'INDEPENDENT_SERVICE_HEALTH');
  assert.equal(result.health[2].observedAtUtc, at(-2000));

  // An expired independent worker publication must never borrow the backend's
  // heartbeat or its own newly generated HTTP response timestamp.
  data.captainsBridge.runtimeHealth.services[0].observedAtUtc = at(-600001);
  result = project(data, { ...options, statusRecords: [staleCore] });
  assert.deepEqual(result.health.map(h => h.state), ['UNKNOWN', 'UNKNOWN', 'HEALTHY']);
  data.captainsBridge.runtimeHealth.services[1].observedAtUtc = at(1000);
  result = project(data, { ...options, statusRecords: [staleCore] });
  assert.deepEqual(result.health.map(h => h.state), ['UNKNOWN', 'UNKNOWN', 'UNKNOWN']);

  data.captainsBridge.runtimeHealth.services[1] = {
    serviceId: 'backend', sourceHead: 'a'.repeat(40),
    freshness: 'CURRENT', trafficLight: 'AMBER', observedAtUtc: at(-1000) };
  result = project(data, { ...options, statusRecords: [staleCore] });
  assert.equal(result.health[2].state, 'DEGRADED');
});


test('live canonical watchdog and exact-head Backend refresh stay green with an expired Core', () => {
  const head = 'a'.repeat(40);
  const staleCore = { statusId: 'stephanos-core-daemon-current', sourceHead: 'b'.repeat(40),
    timestampUtc: at(-700000), daemonHealthy: true, missionWorkerHealthy: false, backendHealthy: false };
  const watchdog = {
    statusId: 'battle-bridge-worker-watchdog-current',
    timestampUtc: at(-8000), status: 'WORKER_WATCHDOG_HEALTHY',
    classification: 'WORKER_WATCHDOG_HEALTHY',
    finalAssessment: {
      finalVerdict: 'WORKER_WATCHDOG_HEALTHY', healthy: true, processHealthy: true,
      heartbeatFresh: true, heartbeatPidMatchesProcess: true, processLaunchIdentityValid: true,
      heartbeatLaunchIdentityMatchesProcess: true, repositoryFromCanonicalMain: true,
      heartbeatMatchesCanonicalRepositoryHead: true, remoteMainHeadProven: true,
      sourceHead: head, canonicalRepositoryHead: head, remoteMainHead: head,
    },
  };
  const refresh = {
    statusId: 'post-sync-runtime-refresh-current', timestampUtc: at(-15000),
    classification: 'BLOCKED_REFRESH_FAILED',
    blocker: 'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN',
    safeRefreshesCompleted: true, unknownPathCount: 0, unsafePathCount: 0,
    afterHead: head,
    resultTargets: [{ targetId: 'stephanos-backend-8787', ok: true,
      canonicalActionVerified: true, unrelatedTasksChanged: false,
      proofKind: 'canonical-target-readback', blocker: '',
      exactHeadProofOk: true, sourceHead: head }],
  };
  const statusRecords = [staleCore, watchdog, refresh];
  let v = project(input(), { ...options, statusRecords });
  assert.deepEqual(v.health.map(item => item.state), ['UNKNOWN', 'HEALTHY', 'HEALTHY']);
  assert.deepEqual(v.health.map(item => item.evidenceSource),
    ['CORE_DAEMON_AGGREGATE', 'CANONICAL_WORKER_WATCHDOG', 'EXACT_HEAD_BACKEND_REFRESH']);
  assert.equal(v.health[1].observedAtUtc, watchdog.timestampUtc);
  assert.equal(v.health[2].observedAtUtc, refresh.timestampUtc);
  assert.equal(v.health[0].expiresAtUtc, '');
  assert.equal(v.health[1].expiresAtUtc, at(112000));

  v = project(input(), { ...options, statusRecords: [staleCore,
    { ...watchdog, timestampUtc: at(-120001) }, refresh] });
  assert.deepEqual(v.health.map(item => item.state), ['UNKNOWN', 'UNKNOWN', 'HEALTHY']);

  v = project(input(), { ...options, statusRecords: [staleCore, watchdog,
    { ...refresh, timestampUtc: at(-120001) }] });
  assert.deepEqual(v.health.map(item => item.state), ['UNKNOWN', 'HEALTHY', 'UNKNOWN']);

  v = project(input(), { ...options, statusRecords: [staleCore,
    { ...watchdog, finalAssessment: { ...watchdog.finalAssessment, heartbeatPidMatchesProcess: false } },
    { ...refresh, resultTargets: [{ ...refresh.resultTargets[0], ok: false }] }] });
  assert.deepEqual(v.health.map(item => item.state), ['UNKNOWN', 'UNKNOWN', 'UNKNOWN']);

  v = project(input(), { ...options, statusRecords: [staleCore,
    { ...watchdog, finalAssessment: { ...watchdog.finalAssessment, remoteMainHead: 'c'.repeat(40) } },
    { ...refresh, afterHead: 'c'.repeat(40) }] });
  assert.deepEqual(v.health.map(item => item.state), ['UNKNOWN', 'UNKNOWN', 'UNKNOWN']);

  v = project(input(), { ...options, statusRecords: [staleCore,
    { ...watchdog, timestampUtc: at(2000) },
    { ...refresh, timestampUtc: at(1000) }] });
  assert.deepEqual(v.health.map(item => item.state), ['UNKNOWN', 'UNKNOWN', 'UNKNOWN']);
});

test('exact-head Backend fallback requires unique verified canonical target provenance', () => {
  const head = 'a'.repeat(40);
  const canonical = {
    targetId: 'stephanos-backend-8787', ok: true, exactHeadProofOk: true,
    sourceHead: head, canonicalActionVerified: true,
    unrelatedTasksChanged: false, proofKind: 'canonical-target-readback', blocker: '',
  };
  const refresh = {
    statusId: 'post-sync-runtime-refresh-current', timestampUtc: at(-15000),
    safeRefreshesCompleted: true, unknownPathCount: 0, unsafePathCount: 0,
    afterHead: head, resultTargets: [canonical],
  };
  const backend = targets => project(input(), { ...options,
    statusRecords: [{ ...refresh, resultTargets: targets }] })
    .health.find(item => item.id === 'backendHealthy');
  const omitted = key => { const value = { ...canonical }; delete value[key]; return value; };
  assert.equal(backend([canonical]).evidenceSource, 'EXACT_HEAD_BACKEND_REFRESH');
  for (const [reason, target] of [
    ['canonical false', { ...canonical, canonicalActionVerified: false }],
    ['canonical omitted', omitted('canonicalActionVerified')],
    ['unrelated changed', { ...canonical, unrelatedTasksChanged: true }],
    ['unrelated omitted', omitted('unrelatedTasksChanged')],
    ['noncanonical proof kind', { ...canonical, proofKind: 'unqualified-manual-observation' }],
    ['noncanonical whitespace proof kind', { ...canonical, proofKind: ' canonical-target-readback ' }],
    ['blank proofKind', { ...canonical, proofKind: '' }],
    ['proofKind omitted', omitted('proofKind')],
    ['nonempty blocker', { ...canonical, blocker: 'TARGET_EXECUTION_BLOCKED' }],
    ['blocker omitted', omitted('blocker')],
  ]) {
    assert.notEqual(backend([target]).evidenceSource, 'EXACT_HEAD_BACKEND_REFRESH', reason);
    assert.notEqual(backend([target]).state, 'HEALTHY', reason);
  }
  for (const targets of [[canonical, { ...canonical, ok: false }], [canonical, canonical]]) {
    assert.notEqual(backend(targets).evidenceSource, 'EXACT_HEAD_BACKEND_REFRESH');
    assert.notEqual(backend(targets).state, 'HEALTHY');
  }
  // A forged positive inherited from a prototype must not replace an own
  // producer field. These prove raw field presence, not merely truthy access.
  for (const key of Object.keys(canonical)) {
    const ownTarget = { ...canonical };
    delete ownTarget[key];
    const inheritedTarget = Object.assign(Object.create({ [key]: canonical[key] }), ownTarget);
    const result = backend([inheritedTarget]);
    assert.notEqual(result.evidenceSource, 'EXACT_HEAD_BACKEND_REFRESH',
      'inherited target field ' + key + ' must not become canonical proof');
    assert.notEqual(result.state, 'HEALTHY');
  }
  for (const key of ['statusId', 'timestampUtc', 'safeRefreshesCompleted',
    'unknownPathCount', 'unsafePathCount', 'afterHead', 'resultTargets']) {
    const ownRefresh = { ...refresh };
    delete ownRefresh[key];
    const inheritedRefresh = Object.assign(Object.create({ [key]: refresh[key] }), ownRefresh);
    const result = project(input(), { ...options, statusRecords: [inheritedRefresh] })
      .health.find(item => item.id === 'backendHealthy');
    assert.notEqual(result.evidenceSource, 'EXACT_HEAD_BACKEND_REFRESH',
      'inherited publisher field ' + key + ' must not become canonical proof');
    assert.notEqual(result.state, 'HEALTHY');
  }
});

}


test('Octopus named lanes remain visible but unbound self-reported proof cannot turn green', () => {
  const nowMs=Date.parse('2026-10-26T15:00:00Z'), at=ms=>new Date(nowMs+ms).toISOString();
  const projection={
    controllerFleet:{controllers:Array.from({length:5},(_,i)=>({
      controllerId:'octopus-'+i,title:'Controller '+i,observedEnabled:true,
      freshness:'CURRENT',timestampUtc:at(i===4?-700000:-1000),
      activityState:i===0?'BUILDING':'WAITING_OR_BLOCKED',
      proofRefs:i===0?['proof/lane-1']:[],materialActionsSucceeded:i===0?1:0,
      materialLanes:i===0?[{laneId:'lane-1',workerId:'native-worker',
        lastMaterialActionAtUtc:at(-1000),proofRef:'proof/lane-1'}]:[],
      activeLanes:i===1?['lane-2']:[],parkedLanes:i===2?['lane-3']:[],
    }))},
    stephanosBuildTruth:{schemaVersion:'stephanos.sovereign-build-truth.v1',
      truth:'CURRENT',state:'BUILDING',observedAtUtc:at(-1000),targetMaterialLaneCount:15,
      goals:[{issue:'#100',builder:'native-worker',state:'BUILDING',proofRefs:['proof/build'],lastMaterialProgressAtUtc:at(-1000)},
        {issue:'#101',builder:'queued-worker',state:'QUEUED'}]},
    logicalGoalControllers:{schemaVersion:'stephanos.logical-goal-controller-dashboard.v1',truth:'CURRENT',
      controllers:Array.from({length:23},(_,i)=>({logicalControllerId:'logical-'+i,
        goalRef:'#'+(500+i),title:'Goal '+i,hostControllerTitle:'Foreman',
        continuityState:'TRACKING'}))},
  };
  const value=project(projection,{nowMs});
  assert.equal(value.octopusFleet.controllerCount,5);
  assert.deepEqual(value.octopusFleet.lanes.map(lane=>lane.laneId),['lane-1','lane-2','lane-3']);
  assert.equal(value.octopusFleet.observedLaneCount,3);
  assert.equal(value.octopusFleet.targetMaterialLanes,15);
  assert.equal(value.octopusFleet.provenMaterialLaneCount,0);
  assert.equal(value.octopusFleet.lanes[0].state,'REPORTED_UNVERIFIED');
  assert.equal(value.octopusFleet.controllers[0].materialActions,null);
  assert.notEqual(value.octopusFleet.builders[0].light,'GREEN');
  assert.equal(value.octopusFleet.lanes[1].state,'ACTIVE_CLAIM');
  assert.equal(value.octopusFleet.lanes[1].light,'AMBER');
  assert.equal(value.octopusFleet.lanes[2].state,'PARKED_CLAIM');
  assert.equal(value.octopusFleet.builders.length,2);
  assert.equal(value.octopusFleet.builders[1].light,'AMBER');
  assert.equal(value.octopusFleet.logicalLaneCount,23);
  assert.equal(value.octopusFleet.logicalLanes.every(lane=>!lane.physicalBuildProven),true);
  projection.controllerFleet.controllers[0].materialLanes[0].proofRef='not-verified';
  assert.notEqual(project(projection,{nowMs}).octopusFleet.lanes[0].light,'GREEN');
  projection.controllerFleet.controllers[0].materialLanes[0].proofRef='proof/lane-1';
  projection.controllerFleet.controllers[0].timestampUtc=at(-700000);
  assert.equal(project(projection,{nowMs}).octopusFleet.lanes[0].state,'STALE');
  projection.logicalGoalControllers.truth='STALE';
  assert.equal(project(projection,{nowMs}).octopusFleet.logicalLaneCount,null);
});


test('independent provider capacity receipts enumerate worker identities but can never be physical-building green', () => {
  const nowMs=Date.parse('2026-10-26T15:00:00Z'),at=t=>new Date(nowMs+t).toISOString();
  const record=(workerId,route,statusId,offset=-1000)=>({
    kind:'stephanos.shared_workspace.status',statusId,participantId:workerId,timestampUtc:at(offset),
    capacityReceipt:{schemaVersion:'stephanos.build-lane-capacity-receipt.v1',route,
      repository:'Cheekyfellastef/stephan-os',workerId,state:'READY',
      receiptId:'receipt-'+workerId,queueDepth:0,observedAtUtc:at(offset),expiresAtUtc:at(offset+240000)},
  });
  const data={};
  const statuses=[
    record('stephanos-sovereign-builder-08','SOVEREIGN_COMMANDER','sovereign-commander-build-capacity-current'),
    record('forge-worker-1','FOUNDRY_FORGE',foundryForgeWorkerCapacityStatusId('forge-worker-1')),
    record('old-worker','CHATGPT_GITHUB','chatgpt-github-build-capacity-current',-700000),
    {...record('forged','DESKTOP_COMMANDER','desktop-commander-build-capacity-current'),participantId:'someone-else'},
  ];
  statuses[1].workerScopedCapacity=true;
  const result=project(data,{nowMs,statusRecords:statuses});
  assert.equal(result.octopusFleet.capacityBuilderCount,3);
  assert.deepEqual(result.octopusFleet.capacityBuilders.map(a=>a.workerId),
    ['old-worker','forge-worker-1','stephanos-sovereign-builder-08']);
  assert.equal(result.octopusFleet.capacityBuilders.find(a=>a.workerId==='old-worker').state,'STALE');
  assert.equal(result.octopusFleet.capacityBuilders.find(a=>a.workerId==='stephanos-sovereign-builder-08').state,'READY');
  assert.equal(result.octopusFleet.capacityBuilders.every(a=>a.trafficLight!=='GREEN'&&!a.physicalBuildProven),true);
  statuses[0].capacityReceipt.expiresAtUtc=at(-100);
  assert.equal(project(data,{nowMs,statusRecords:statuses}).octopusFleet.capacityBuilders
    .find(a=>a.workerId==='stephanos-sovereign-builder-08').state,'STALE');
});

test('estate proof index matches aliases, picks newest and preserves first ties', () => {
  const nowMs = Date.parse('2026-12-07T10:00:00Z');
  const build = proofRecords => buildGoalDashboardEstateSummary({
    nowMs,
    staleAfterMs: 1_000,
    goalRecords: [7, 8, 9, 10, 11, 12].map(n => ({
      issueNumber: n, status: 'ACTIVE', timestampUtc: '2026-12-07T10:00:00Z',
    })),
    proofRecords,
  });
  const proofs = [
    { relatedGoal: ' Goal-7 ', relatedIssue: '#8', publishedAtUtc: '2026-12-07T09:55:00Z' },
    { correlationId: ' 7 ', checkedAtUtc: '2026-12-07T10:00:00Z' },
    { issue: '#9', goalId: 'GOAL-10', timestampUtc: 'bad' },
    { issueNumber: 9, timestampUtc: '1970-01-01T00:00:00Z' },
    { issueNumber: 11, timestampUtc: '1970-01-01T00:00:00Z' },
    { issueNumber: 11, timestampUtc: 'bad' },
    { issueNumber: 120, timestampUtc: '2026-12-07T10:00:00Z' },
  ];
  assert.deepEqual(Object.fromEntries(build(proofs).goals.map(goal => [goal.issue, goal.proofTruth])), {
    '#7': 'CURRENT', '#8': 'STALE', '#9': 'UNKNOWN', '#10': 'UNKNOWN', '#11': 'STALE', '#12': 'UNKNOWN',
  });
});
