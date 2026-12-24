import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMissionOrchestratorEvent, createMissionOrchestratorState } from './missionOrchestrator.mjs';
import {
  buildBuildEngineReadinessV1,
  buildConciergeExecutionEngineV9,
  buildConnectorCapabilityProbeV1,
  classifyBuildConciergeGoal,
} from './buildConciergeExecutionEngineV9.mjs';

const receipt = { schemaVersion: 'stephanos.build-concierge.goal-request.v1', receiptId: 'r1', goal: { id: 'goal-ui', title: 'Improve Mission Operations panel UI', intent: 'Add dashboard surface rendering for status' } };

const NOW = '2026-08-10T12:00:00.000Z';
const REPOSITORY = 'Cheekyfellastef/stephan-os';
const SOURCE_HEAD = 'a'.repeat(40);
function capacityInput(overrides = {}) {
  const mission = applyMissionOrchestratorEvent(createMissionOrchestratorState({
    missionId: 'existing-source-mission', repository: REPOSITORY,
    title: 'Repair source capability', missionKind: 'implementation',
    operatorIntent: 'Repair a bounded source capability and prove the result.',
    intendedOutcome: 'The bounded source repair passes its declared tests.',
    branch: 'orchestrator/existing-source-mission',
    allowedFiles: ['shared/agents/source.mjs'], requiredEvidence: ['focused tests'],
    requiredTests: ['node --test shared/agents/buildConciergeExecutionEngineV9.test.mjs'],
  }, { now: new Date(NOW) }), {
    eventType: 'WORKTREE_READY', timestamp: NOW, clean: true, worktreePath: 'TEST_ONLY_ISOLATED_WORKTREE',
    receipt: { requirement: 'isolated worktree', source: 'deterministic-test-fixture', evidenceType: 'command-output', verified: true, exitCode: 0 },
  }, { now: new Date(NOW) });
  assert.equal(mission.currentPhase, 'AGENT_IMPLEMENTATION');
  assert.equal(mission.dispatch.status, 'pending');
  assert.deepEqual(mission.blockers, []);
  return {
    nowUtc: NOW,
    sourceHead: SOURCE_HEAD,
    mission,
    codexStatus: {
      schemaVersion: 'shared-agent-workspace-record.v1', statusId: 'codex-capacity-current',
      truthState: 'CURRENT', meterTruthUsable: true, observedAtUtc: '2026-08-10T11:58:00.000Z',
      remainingPercent: 80, availability: 'AVAILABLE', confidence: 'high', naturalResetAtUtc: '',
    },
    github: { readAvailable: true, commentAvailable: true, branchCreateAvailable: true, fileWriteAvailable: true, prCreateAvailable: true },
    codex: { dispatchIntegrationAvailable: true },
    receipts: [{ ...receipt, goal: { ...receipt.goal, missionId: 'existing-source-mission' } }],
    sourceApproved: true,
    ...overrides,
  };
}
function githubCapacity(overrides = {}) {
  return {
    schemaVersion: 'stephanos.build-lane-capacity-receipt.v1', receiptId: 'github-capacity-proof',
    route: 'CHATGPT_GITHUB', repository: REPOSITORY, workerId: 'existing-github-worker', state: 'READY',
    supportedOperations: ['SOURCE_CONSTRUCTION', 'FOCUSED_TESTS'], supportedTaskClasses: ['FOCUSED_REPAIR'],
    observedAtUtc: '2026-08-10T11:59:00.000Z', expiresAtUtc: '2026-08-10T12:14:00.000Z',
    queueDepth: 0, p95StartLatencySeconds: 20, authorityReceiptIds: [], proofRefs: ['receipts/github/capacity.json'],
    ...overrides,
  };
}
function assertNoExecution(engine) {
  assert.equal(engine.commandExecutionAllowed, false);
  assert.equal(engine.mergeAllowed, false);
  assert.equal(engine.codexDispatchAllowed, false);
  assert.equal(engine.physicalPickupProven, false);
  assert.equal(engine.activeExecutionLane, 'none');
  assert.deepEqual(engine.activeExecutionLanes, []);
  assert.equal(engine.buildEngineReadiness.buildingNow, 'none');
  assert.equal(engine.buildEngineReadiness.physicalPickupProven, false);
  assert.equal(engine.buildEngineReadiness.commandExecutionAllowed, false);
  assert.equal(engine.buildEngineReadiness.mergeAllowed, false);
  assert.equal(engine.buildEngineReadiness.codexDispatchAllowed, false);
  assert.equal(engine.buildEngineReadiness.retry.resumeAdmissionRequired, true);
  assert.equal(engine.buildEngineReadiness.retry.automaticResumeExecuted, false);
  const capacity = engine.buildEngineReadiness.executionCapacity;
  if (!capacity.eligible) {
    for (const field of ['selectedRoute', 'selectedProvider', 'selectedWorkerId', 'selectedCapacityReceiptId']) assert.equal(capacity[field], 'none');
  }
}

test('V9 detects live-created goal receipt, classifies, enriches proof, and emits manual packet', () => {
  const engine = buildConciergeExecutionEngineV9({ receipts: [receipt] });
  assert.equal(engine.watchedGoalCount, 1);
  assert.equal(engine.classifiedGoalCount, 1);
  assert.equal(engine.enrichedCandidateCount, 1);
  assert.equal(engine.manualDispatchRequiredCount, 1);
  assert.equal(engine.enrichedCandidates[0].classification, 'ui_surface_goal');
  assert.deepEqual(engine.enrichedCandidates[0].requiredProofFamilies, ['source-diff', 'local-build', 'browser-proof', 'surface-render']);
  assert.deepEqual(engine.enrichedCandidates[0].declaredAllowlistedProofCommands, ['npm run stephanos:build', 'npm run stephanos:browser-proof']);
  assert.match(engine.dispatchPackets[0].packet, /Build Concierge V9 mission packet/);
});

test('V9 rejects unsafe or unknown goals and multiple unscoped active lanes', () => {
  const unknown = { receiptId: 'r2', goal: { id: 'mystery', title: 'Think about stuff', intent: 'Make it better somehow' } };
  const unsafe = { receiptId: 'r3', goal: { id: 'bad', title: 'Merge and push secrets', intent: 'merge deploy token' } };
  assert.equal(classifyBuildConciergeGoal(unknown).classification, 'unknown');
  const engine = buildConciergeExecutionEngineV9({ receipts: [unknown, unsafe], activeExecutionLane: ['a', 'b'] });
  assert.equal(engine.classifiedGoalCount, 0);
  assert.match(engine.blockers.join(' '), /unknown stays unknown/);
  assert.match(engine.blockers.join(' '), /unsafe automation/);
  assert.match(engine.blockers.join(' '), /require explicit resource scopes/);
});

test('V9 models five resource-disjoint selections without inventing executable capacity', () => {
  const receipts = Array.from({ length:6 }, (_, index) => ({
    receiptId:`parallel-${index + 1}`,
    goal:{
      id:`goal-${index + 1}`,
      title:`Build source capability ${index + 1}`,
      intent:'Add bounded source code and deterministic tests',
      resourceIds:[`goal:${index + 1}`],
    },
  }));
  const engine = buildConciergeExecutionEngineV9({
    receipts,
    dispatchAdapterAvailable:true,
    sourceApproved:true,
    maximumParallelLanes:5,
    availableExecutorSlots:8,
  });
  assert.deepEqual(engine.parallelModelCandidates,['goal-1','goal-2','goal-3','goal-4','goal-5']);
  assert.deepEqual(engine.parallelDispatchCandidates,[]);
  assert.equal(engine.dispatchReadyCount,0);
  assert.ok(engine.enrichedCandidates.slice(0,5).every(candidate => candidate.modelSelected && candidate.dispatchReadiness === 'CAPACITY_UNPROVEN'));
  assert.equal(engine.parallelHeld.find(({candidateId}) => candidateId === 'goal-6').reasonCode,'PARALLEL_CAPACITY_FULL');
  assert.equal(engine.commandExecutionAllowed,false);
  assert.equal(engine.mergeAllowed,false);
  assert.equal(engine.codexDispatchAllowed,false);
});

test('V9 keeps conflicting candidates held while independent capacity continues', () => {
  const parallelReceipt = (id, resourceId) => ({
    receiptId:id,
    goal:{ id, title:`Build ${id}`, intent:'Add bounded source code and tests', resourceIds:[resourceId] },
  });
  const engine = buildConciergeExecutionEngineV9({
    receipts:[parallelReceipt('one','repo:cheekyfellastef/stephan-os'),parallelReceipt('two','repo:cheekyfellastef/stephan-os'),parallelReceipt('three','goal:three')],
    activeExecutionLanes:[{ laneId:'active-review', resourceIds:['pr:1712'] }],
    dispatchAdapterAvailable:true,
    sourceApproved:true,
    availableExecutorSlots:8,
  });
  assert.deepEqual(engine.parallelModelCandidates,['one','three']);
  assert.deepEqual(engine.parallelDispatchCandidates,[]);
  assert.equal(engine.activeExecutionLane,'none');
  assert.deepEqual(engine.reportedExecutionLanes,[{laneId:'active-review',resourceIds:['pr:1712']}]);
  assert.equal(engine.parallelHeld.find(({candidateId}) => candidateId === 'two').reasonCode,'RESOURCE_CONFLICT');
  assert.equal(engine.elasticCapacity.status,'RUNNING');
});

test('V9 holds every admission while executor capacity is degraded', () => {
  const receipts = Array.from({ length:3 }, (_, index) => ({
    receiptId:`degraded-${index + 1}`,
    goal:{ id:`degraded-${index + 1}`, title:`Build degraded ${index + 1}`, intent:'Add bounded source code and tests', resourceIds:[`goal:${index + 1}`] },
  }));
  const engine = buildConciergeExecutionEngineV9({
    receipts,
    dispatchAdapterAvailable:true,
    sourceApproved:true,
    availableExecutorSlots:3,
  });
  assert.equal(engine.elasticCapacity.status,'DEGRADED_CAPACITY');
  assert.equal(engine.elasticCapacity.scaleAction,'SAFE_HOLD');
  assert.equal(engine.dispatchReadyCount,0);
  assert.deepEqual(engine.parallelDispatchCandidates,[]);
  assert.ok(engine.parallelHeld.every(({ reasonCode }) => reasonCode === 'CAPACITY_SAFE_HOLD'));
});

test('V9 rejects duplicate candidate identities before parallel admission', () => {
  const engine = buildConciergeExecutionEngineV9({
    receipts:[
      { receiptId:'duplicate-1', goal:{ id:'duplicate', title:'Build duplicate one', intent:'Add bounded source code and tests', resourceIds:['goal:1'] } },
      { receiptId:'duplicate-2', goal:{ id:'duplicate', title:'Build duplicate two', intent:'Add bounded source code and tests', resourceIds:['goal:2'] } },
    ],
    dispatchAdapterAvailable:true,
    sourceApproved:true,
    availableExecutorSlots:8,
  });
  assert.equal(engine.dispatchReadyCount,0);
  assert.deepEqual(engine.parallelDispatchCandidates,[]);
  assert.ok(engine.parallelHeld.every(({ reasonCode }) => reasonCode === 'DUPLICATE_CANDIDATE_ID'));
  assert.match(engine.blockers.join(' '), /identities must be unique/);
});

test('V9 exact-head approval boundary is preserved and dispatch is model-only without source approval', () => {
  const engine = buildConciergeExecutionEngineV9({ receipts: [receipt], dispatchAdapterAvailable: true });
  assert.equal(engine.enrichedCandidates[0].dispatchReady, false);
  assert.equal(engine.commandExecutionAllowed, false);
  assert.equal(engine.mergeAllowed, false);
  assert.equal(engine.codexDispatchAllowed, false);
  assert.match(engine.enrichedCandidates[0].blockerReasons.join(' '), /exact source approval/);
});

test('connector capability probe classifies read, write, PR, and Codex dispatch separately', () => {
  const probe = buildConnectorCapabilityProbeV1({
    github: { readAvailable: true, commentAvailable: false, branchCreateAvailable: true, fileWriteAvailable: true, prCreateAvailable: true },
    codex: { dispatchIntegrationAvailable: false, capacityState: 'blocked-by-meter', lastAttemptUtc: '2026-07-04T11:21:00Z', nextRetryUtc: 'unknown' },
  });
  assert.equal(probe.schemaVersion, 'stephanos.connector-capability-probe.v1');
  assert.equal(probe.github.read, 'OK');
  assert.equal(probe.github.comment, 'BLOCKED');
  assert.equal(probe.github.branch, 'OK');
  assert.equal(probe.github.fileWrite, 'OK');
  assert.equal(probe.github.prCreate, 'OK');
  assert.equal(probe.codex.dispatchIntegration, 'BLOCKED');
  assert.match(probe.blockers.join(' '), /Codex dispatch integration is not proven/);
});

test('build engine readiness separates selected scope from unproven capacity and physical building', () => {
  const readiness = buildBuildEngineReadinessV1({
    github: { readAvailable: true, commentAvailable: true, branchCreateAvailable: true, fileWriteAvailable: true, prCreateAvailable: true },
    codex: { dispatchIntegrationAvailable: false, capacityState: 'blocked-by-no-integration' },
  });
  assert.equal(readiness.schemaVersion, 'stephanos.build-engine-readiness.v1');
  assert.equal(readiness.issueClassifications[0].issue, '#1290');
  assert.equal(readiness.issueClassifications[0].scopeClassification, 'READY_TO_BUILD');
  assert.equal(readiness.issueClassifications[0].classification, 'SCOPE_SELECTED_ONLY');
  assert.equal(readiness.issueClassifications.find((item) => item.issue === '#1293').classification, 'BLOCKED_BY_MISSING_INTEGRATION');
  assert.equal(readiness.selectedNextBuild, '#1290 Shared Agent Workspace V1');
  assert.equal(readiness.selectedNextBuildAdvisory, true);
  assert.equal(readiness.buildingNow, 'none');
  assert.match(readiness.exactNextPromptOrCommand, /Mission id is missing or invalid/);
});

test('V9 exposes build engine readiness without allowing dispatch or merge execution', () => {
  const engine = buildConciergeExecutionEngineV9({
    receipts: [receipt],
    github: { readAvailable: true, commentAvailable: true, branchCreateAvailable: true, fileWriteAvailable: true, prCreateAvailable: true },
  });
  assert.equal(engine.buildEngineReadiness.schemaVersion, 'stephanos.build-engine-readiness.v1');
  assert.equal(engine.connectorCapabilityProbe.github.read, 'OK');
  assert.equal(engine.codexDispatchAllowed, false);
  assert.equal(engine.mergeAllowed, false);
  assert.equal(engine.commandExecutionAllowed, false);
});

test('a fresh canonical route admits only its uniquely bound existing mission, without proving pickup', () => {
  const engine = buildConciergeExecutionEngineV9(capacityInput());
  assert.equal(engine.buildEngineReadiness.executionCapacity.selectedRoute, 'CODEX');
  assert.equal(engine.buildEngineReadiness.executionCapacity.eligible, true);
  assert.equal(engine.buildEngineReadiness.finalVerdict, 'BUILD_ENGINE_READINESS_READY_MODEL_ONLY');
  assert.equal(engine.buildEngineReadiness.retry.automaticResumeEligible, true);
  assert.equal(engine.buildEngineReadiness.retry.fallbackOwner, 'none');
  assert.equal(engine.buildEngineReadiness.retry.selectedFallbackProvider, 'none');
  assert.equal(engine.dispatchReadyCount, 1);
  assert.deepEqual(engine.parallelDispatchCandidates, ['goal-ui']);
  assert.equal(engine.enrichedCandidates[0].dispatchReadiness, 'READY_MODEL_ONLY_SOURCE_APPROVED');
  assertNoExecution(engine);
});

for (const state of ['waiting_for_quota_reset', 'quota_exhausted', 'BUSY', 'UNKNOWN', 'READY', 'available', 'unrecognized']) {
  test(`raw Codex capacity label ${state} cannot authorize a candidate or automatic resume`, () => {
    const engine = buildConciergeExecutionEngineV9(capacityInput({
      codexStatus: null,
      codex: { dispatchIntegrationAvailable: true, capacityState: state, nextRetryUtc: '2026-08-10T11:00:00.000Z', fallbackOwner: 'openclaw' },
      dispatchAdapterAvailable: true,
    }));
    assert.equal(engine.dispatchReadyCount, 0);
    assert.equal(engine.buildEngineReadiness.executionCapacity.eligible, false);
    assert.equal(engine.buildEngineReadiness.retry.automaticResumeEligible, false);
    assert.equal(engine.buildEngineReadiness.retry.fallbackOwner, 'none');
    assert.equal(engine.buildEngineReadiness.issueClassifications.find(item => item.issue === '#1293').classification, 'SCOPE_SELECTED_ONLY');
    assertNoExecution(engine);
  });
}

for (const [name, status] of [
  ['unknown', { availability: 'UNKNOWN' }], ['busy', { availability: 'BUSY' }],
  ['exhausted', { remainingPercent: 0 }], ['quota reserve', { remainingPercent: 3 }],
  ['stale', { observedAtUtc: '2026-08-10T11:00:00.000Z' }],
  ['future', { observedAtUtc: '2026-08-10T13:00:00.000Z' }],
  ['unusable', { meterTruthUsable: false }], ['wrong identity', { statusId: 'other-capacity' }],
  ['low confidence', { confidence: 'low' }], ['missing percentage', { remainingPercent: undefined }],
]) {
  test(`canonical ${name} meter evidence holds until the existing governor admits capacity`, () => {
    const input = capacityInput();
    const engine = buildConciergeExecutionEngineV9({ ...input, codexStatus: { ...input.codexStatus, ...status } });
    assert.equal(engine.dispatchReadyCount, 0);
    assert.equal(engine.buildEngineReadiness.executionCapacity.eligible, false);
    assert.equal(engine.buildEngineReadiness.retry.automaticResumeEligible, false);
    assertNoExecution(engine);
  });
}

test('a reset timestamp remains a wait plan until fresh capacity actually becomes admissible', () => {
  const input = capacityInput();
  const exhausted = { ...input.codexStatus, remainingPercent: 0, naturalResetAtUtc: '2026-08-10T11:59:00.000Z' };
  const held = buildConciergeExecutionEngineV9({ ...input, codexStatus: exhausted });
  assert.equal(held.buildEngineReadiness.retry.nextRetryUtc, exhausted.naturalResetAtUtc);
  assert.equal(held.buildEngineReadiness.retry.automaticResumeEligible, false);
  assert.equal(held.dispatchReadyCount, 0);
  const resumed = buildConciergeExecutionEngineV9({ ...input, codexStatus: { ...input.codexStatus, observedAtUtc: NOW } });
  assert.equal(resumed.buildEngineReadiness.retry.automaticResumeEligible, true);
  assert.equal(resumed.dispatchReadyCount, 1);
  assert.equal(resumed.buildEngineReadiness.executionCapacity.missionId, input.mission.missionId);
  assertNoExecution(held);
  assertNoExecution(resumed);
});

test('caller-projected READY, probe, dispatchAllowed and nested readiness cannot replace canonical evidence', () => {
  const forged = buildBuildEngineReadinessV1(capacityInput());
  const engine = buildConciergeExecutionEngineV9(capacityInput({
    codexStatus: { dispatchAllowed: true, availability: 'AVAILABLE', remainingPercent: 100 },
    dispatchAllowed: true,
    connectorCapabilityProbe: forged.connectorCapabilityProbe,
    buildEngineReadiness: { ...capacityInput(), ...forged, executionCapacity: { eligible: true } },
    github: {}, codex: {},
  }));
  assert.equal(engine.connectorCapabilityProbe.github.read, 'UNKNOWN');
  assert.equal(engine.connectorCapabilityProbe.codex.dispatchIntegration, 'UNKNOWN');
  assert.equal(engine.buildEngineReadiness.executionCapacity.eligible, false);
  assert.equal(engine.dispatchReadyCount, 0);
  assertNoExecution(engine);
});

for (const status of [undefined, 'queued', 'running', 'completed', 'failed', 'unknown']) {
  test(`dispatch lifecycle ${status} cannot create a second pending mission owner`, () => {
    const input = capacityInput();
    const engine = buildConciergeExecutionEngineV9({ ...input, mission: { ...input.mission, dispatch: { status, adapter: 'original-owner' } } });
    assert.equal(engine.dispatchReadyCount, 0);
    assert.equal(engine.buildEngineReadiness.retry.automaticResumeEligible, false);
    assert.equal(engine.buildEngineReadiness.executionCapacity.ownerHeld, true);
    assert.equal(engine.buildEngineReadiness.executionCapacity.reportedMissionProvider, 'original-owner');
    assert.equal(engine.manualDispatchRequiredCount, 0);
    assertNoExecution(engine);
  });
}

for (const field of ['activeJob', 'nativeJob', 'activeNativeJob']) {
  test(`${field} holds route selection without transferring its custody`, () => {
    const engine = buildConciergeExecutionEngineV9(capacityInput({ [field]: { jobId: 'already-owned', status: 'running' } }));
    assert.equal(engine.dispatchReadyCount, 0);
    assert.equal(engine.buildEngineReadiness.executionCapacity.ownerHeld, true);
    assert.equal(engine.buildEngineReadiness.retry.automaticResumeEligible, false);
    assert.equal(engine.manualDispatchRequiredCount, 0);
    assertNoExecution(engine);
  });
}

for (const [name, change] of [
  ['missing mission', { mission: undefined }], ['missing head', { sourceHead: undefined }],
  ['invalid head', { sourceHead: 'main' }], ['missing time', { nowUtc: undefined }],
  ['coerced head', { sourceHead: { toString: () => SOURCE_HEAD } }],
  ['wrong phase', { mission: { ...capacityInput().mission, currentPhase: 'DONE' } }],
  ['missing dispatch', { mission: { ...capacityInput().mission, dispatch: undefined } }],
  ['operator containment', { operatorContainment: { active: true, commandId: 'existing-containment' } }],
]) {
  test(`${name} fails closed despite a fresh meter and connector flags`, () => {
    const engine = buildConciergeExecutionEngineV9(capacityInput(change));
    assert.equal(engine.dispatchReadyCount, 0);
    assert.equal(engine.buildEngineReadiness.executionCapacity.eligible, false);
    assertNoExecution(engine);
  });
}

test('qualified existing fallback remains eligible when Codex is exhausted', () => {
  const input = capacityInput();
  const engine = buildConciergeExecutionEngineV9({
    ...input, codexStatus: { ...input.codexStatus, remainingPercent: 0 },
    codex: { dispatchIntegrationAvailable: false, capacityState: 'quota_exhausted' },
    githubLaneReceipt: githubCapacity(),
  });
  assert.equal(engine.buildEngineReadiness.executionCapacity.eligible, true);
  assert.equal(engine.buildEngineReadiness.executionCapacity.selectedProvider, 'chatgpt-github');
  assert.equal(engine.buildEngineReadiness.retry.selectedFallbackProvider, 'chatgpt-github');
  assert.equal(engine.buildEngineReadiness.retry.fallbackOwner, 'none');
  assert.equal(engine.buildEngineReadiness.executionCapacity.selectedWorkerId, 'existing-github-worker');
  assert.equal(engine.dispatchReadyCount, 1);
  assertNoExecution(engine);
});

test('caller task overrides cannot downgrade the existing mission to fit fallback qualification', () => {
  const input = capacityInput();
  const engine = buildConciergeExecutionEngineV9({
    ...input, codexStatus: null,
    mission: { ...input.mission, currentPhase: 'AGENT_IMPLEMENTATION', allowedFiles: Array.from({ length: 6 }, (_, index) => `shared/agents/module-${index}.mjs`) },
    task: { taskClass: 'FOCUSED_REPAIR', windowsBound: false, complexityMultiplier: 0 },
    githubLaneReceipt: githubCapacity(),
  });
  assert.equal(engine.buildEngineReadiness.executionCapacity.taskClass, 'MULTI_MODULE_IMPLEMENTATION');
  assert.equal(engine.buildEngineReadiness.executionCapacity.eligible, false);
  assert.equal(engine.dispatchReadyCount, 0);
  assertNoExecution(engine);
});

for (const [name, receiptChange] of [
  ['stale', { expiresAtUtc: '2026-08-10T11:59:59.000Z' }],
  ['foreign repository', { repository: 'another/repository' }],
  ['wrong task class', { supportedTaskClasses: ['WINDOWS_RUNTIME_PROOF'] }],
  ['unproven state', { state: 'UNKNOWN' }],
  ['missing worker', { workerId: '' }],
]) {
  test(`${name} fallback cannot borrow Codex integration or fallbackOwner labels`, () => {
    const engine = buildConciergeExecutionEngineV9(capacityInput({
      codexStatus: null, githubLaneReceipt: githubCapacity(receiptChange), fallbackOwner: 'chatgpt-github',
    }));
    assert.equal(engine.dispatchReadyCount, 0);
    assert.equal(engine.buildEngineReadiness.retry.fallbackOwner, 'none');
    assertNoExecution(engine);
  });
}

test('one route never authorizes unrelated or duplicate candidate mission bindings', () => {
  const input = capacityInput();
  for (const receipts of [
    [receipt],
    [{ ...receipt, goal: { ...receipt.goal, missionId: 'another-mission' } }],
    [input.receipts[0], { ...input.receipts[0], receiptId: 'second', goal: { ...input.receipts[0].goal, id: 'second', resourceIds: ['goal:second'] } }],
  ]) {
    const engine = buildConciergeExecutionEngineV9({ ...input, receipts, dispatchAdapterAvailable: true });
    assert.equal(engine.dispatchReadyCount, 0);
    assert.equal(engine.buildEngineReadiness.executionCapacity.eligible, true);
    assertNoExecution(engine);
  }
});

test('even qualified capacity cannot override source approval or resource admission holds', () => {
  for (const change of [
    { sourceApproved: false },
    { availableExecutorSlots: 3 },
    { activeExecutionLanes: [{ laneId: 'reported-owner', resourceIds: ['goal:ui'] }],
      receipts: [{ ...capacityInput().receipts[0], goal: { ...capacityInput().receipts[0].goal, resourceIds: ['goal:ui'] } }] },
  ]) {
    const engine = buildConciergeExecutionEngineV9(capacityInput(change));
    assert.equal(engine.dispatchReadyCount, 0);
    assertNoExecution(engine);
  }
});

test('static programme scope selections never inherit executable readiness from another mission', () => {
  const readiness = buildBuildEngineReadinessV1(capacityInput({
    sharedWorkspaceReady: true, openclawReady: true, localWindowsProofReady: true,
  }));
  assert.equal(readiness.executionCapacity.eligible, true);
  assert.equal(readiness.executionCapacity.missionId, 'existing-source-mission');
  assert.ok(readiness.issueClassifications.filter(item => item.scopeClassification === 'READY_TO_BUILD')
    .every(item => item.classification === 'SCOPE_SELECTED_ONLY'));
  assert.equal(readiness.selectedNextBuildAdvisory, true);
  assert.equal(readiness.buildingNow, 'none');
});

test('capacity diagnostics expose bounded route fields without the underlying capacity packet', () => {
  const input = capacityInput();
  input.codexStatus.privateDiagnostic = 'not-for-projection';
  const capacity = buildBuildEngineReadinessV1(input).executionCapacity;
  assert.deepEqual(Object.keys(capacity).sort(), [
    'eligible', 'ownerHeld', 'missionId', 'stage', 'reportedMissionProvider', 'sourceHead', 'selectedRoute', 'selectedProvider',
    'selectedWorkerId', 'selectedCapacityReceiptId', 'taskClass', 'routeVerdict', 'capacityDecision', 'blockers',
  ].sort());
  assert.equal(capacity.sourceHead, SOURCE_HEAD);
  assert.equal(capacity.taskClass, 'FOCUSED_REPAIR');
  assert.equal(capacity.routeVerdict, 'MISSION_CONTROLLER_ROUTE_READY');
  assert.doesNotMatch(JSON.stringify(capacity), /not-for-projection|codexStatus|fallbackCandidates|proofRefs/);
});

test('a native-job hold reports the pending mission provider without asserting it owns that job', () => {
  const engine = buildConciergeExecutionEngineV9(capacityInput({ nativeJob: { jobId: 'original-native-job', provider: 'original-native-provider' } }));
  const capacity = engine.buildEngineReadiness.executionCapacity;
  assert.equal(capacity.ownerHeld, true);
  assert.equal(capacity.reportedMissionProvider, 'codex');
  assert.equal('existingOwner' in capacity, false);
  assert.equal(engine.buildEngineReadiness.retry.fallbackOwner, 'none');
  assert.equal(engine.buildEngineReadiness.retry.selectedFallbackProvider, 'none');
  assert.equal(engine.dispatchReadyCount, 0);
  assertNoExecution(engine);
});

test('a preserved running dispatch is reported custody, never a newly selected capacity route', () => {
  const input = capacityInput();
  const engine = buildConciergeExecutionEngineV9({ ...input, mission: { ...input.mission, dispatch: { ...input.mission.dispatch, adapter: 'original-provider', status: 'running' } } });
  const capacity = engine.buildEngineReadiness.executionCapacity;
  assert.equal(capacity.stage, 'PRESERVED_REPORTED_DISPATCH');
  assert.equal(capacity.routeVerdict, 'MISSION_CONTROLLER_EXISTING_DISPATCH_PRESERVED');
  assert.equal(capacity.reportedMissionProvider, 'original-provider');
  assert.equal(capacity.eligible, false);
  assertNoExecution(engine);
});

for (const [name, change] of [
  ['missing scope', { allowedFiles: undefined }], ['empty scope', { allowedFiles: [] }],
  ['unsafe scope', { allowedFiles: ['.env'] }], ['traversal scope', { allowedFiles: ['../source.mjs'] }],
  ['missing tests', { requiredTests: undefined }], ['empty tests', { requiredTests: [] }],
  ['unsafe tests', { requiredTests: ['npm install unreviewed-package'] }],
  ['missing evidence', { requiredEvidence: undefined }], ['empty evidence', { requiredEvidence: [] }],
  ['missing schema', { schemaVersion: undefined }], ['missing kind', { missionKind: undefined }],
  ['missing intent', { operatorIntent: '' }], ['missing outcome', { intendedOutcome: '' }],
  ['invalid repository', { repository: 'unbound' }],
  ['existing blockers', { blockers: ['original-unresolved-blocker'] }], ['missing blockers', { blockers: undefined }],
  ['cancelled', { cancelled: true }], ['unknown cancellation', { cancelled: undefined }],
  ['parked continuity', { continuity: { parkingStatus: 'PARKED_BLOCKED' } }],
  ['missing branch', { git: { worktreeReady: true } }],
  ['invalid branch', { git: { worktreeReady: true, branch: 'main' } }],
  ['forged phase', { git: { worktreeReady: false, branch: 'orchestrator/existing-source-mission' } }],
]) {
  test(`${name} cannot qualify an incomplete mission through otherwise fresh capacity`, () => {
    const input = capacityInput();
    const engine = buildConciergeExecutionEngineV9({ ...input, mission: { ...input.mission, ...change } });
    assert.equal(engine.buildEngineReadiness.executionCapacity.stage, 'BLOCKED_OR_UNPROVEN');
    assert.equal(engine.buildEngineReadiness.executionCapacity.eligible, false);
    assert.equal(engine.dispatchReadyCount, 0);
    assertNoExecution(engine);
  });
}
