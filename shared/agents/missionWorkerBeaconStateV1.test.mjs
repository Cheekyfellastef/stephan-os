import assert from 'node:assert/strict';
import test from 'node:test';

import { projectMissionWorkerBeaconState } from './missionWorkerBeaconStateV1.mjs';

const HEAD = 'a'.repeat(40);
const OTHER_HEAD = 'b'.repeat(40);
const NOW = Date.parse('2026-08-26T18:45:00.000Z');

function heartbeat(overrides = {}) {
  return {
    timestampUtc: '2026-08-26T18:44:55.000Z',
    headSha: HEAD,
    branch: 'main',
    lastTickVerdict: 'MISSION_WORKER_TICK_PASS',
    ...overrides,
  };
}

test('fresh exact-head pass is IDLE and cannot be reported as building', () => {
  const state = projectMissionWorkerBeaconState(heartbeat(), { nowMs: NOW, expectedHead: HEAD });
  assert.equal(state.state, 'IDLE');
  assert.equal(state.exactHeadMatch, true);
  assert.equal(state.buildingProven, false);
  assert.equal(state.falseBuildingRejected, true);
  assert.equal(state.blocker, '');
});

test('RUNNING requires an exact active task, receipt and execution phase', () => {
  const state = projectMissionWorkerBeaconState(heartbeat({
    lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
    activeTaskId: 'task-1951-review',
    activeReceiptId: 'receipt-1951-running-1',
    executionPhase: 'deterministic-tests',
  }), { nowMs: NOW, expectedHead: HEAD });
  assert.equal(state.state, 'RUNNING');
  assert.equal(state.activeTaskId, 'task-1951-review');
  assert.equal(state.activeReceiptId, 'receipt-1951-running-1');
  assert.equal(state.executionPhase, 'deterministic-tests');
  assert.equal(state.activeExecutionIdentityComplete, true);
  assert.equal(state.buildingProven, true);
  assert.equal(state.falseBuildingRejected, false);
});

test('RUNNING without a receipt is live but fails closed as not building', () => {
  const state = projectMissionWorkerBeaconState(heartbeat({
    lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
    activeTaskId: 'task-1951-review',
    executionPhase: 'deterministic-tests',
  }), { nowMs: NOW, expectedHead: HEAD });
  assert.equal(state.state, 'RUNNING');
  assert.equal(state.buildingProven, false);
  assert.equal(state.falseBuildingRejected, true);
  assert.equal(state.blocker, 'MISSION_WORKER_ACTIVE_RECEIPT_UNPROVEN');
});

test('failed tick, stale heartbeat and wrong head classify BLOCKED or STALE', () => {
  const blocked = projectMissionWorkerBeaconState(heartbeat({
    lastTickVerdict: 'MISSION_WORKER_TICK_FAILED',
    blocker: 'WORKER_TICK_FAILED',
  }), { nowMs: NOW, expectedHead: HEAD });
  assert.equal(blocked.state, 'BLOCKED');
  assert.equal(blocked.blocker, 'WORKER_TICK_FAILED');
  assert.equal(blocked.buildingProven, false);

  const stale = projectMissionWorkerBeaconState(heartbeat({
    timestampUtc: '2026-08-26T18:40:00.000Z',
    lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
    activeTaskId: 'task-1',
    activeReceiptId: 'receipt-1',
    executionPhase: 'build',
  }), { nowMs: NOW, staleAfterMs: 180_000, expectedHead: HEAD });
  assert.equal(stale.state, 'STALE');
  assert.equal(stale.blocker, 'MISSION_WORKER_HEARTBEAT_STALE');
  assert.equal(stale.buildingProven, false);

  const wrongHead = projectMissionWorkerBeaconState(heartbeat({
    headSha: OTHER_HEAD,
    lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
    activeTaskId: 'task-1',
    activeReceiptId: 'receipt-1',
    executionPhase: 'build',
  }), { nowMs: NOW, expectedHead: HEAD });
  assert.equal(wrongHead.state, 'BLOCKED');
  assert.equal(wrongHead.exactHeadMatch, false);
  assert.equal(wrongHead.blocker, 'MISSION_WORKER_HEAD_MISMATCH');
  assert.equal(wrongHead.buildingProven, false);
});

test('unsafe receipt identity is rejected rather than echoed into telemetry', () => {
  const state = projectMissionWorkerBeaconState(heartbeat({
    lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
    activeTaskId: 'task-1',
    activeReceiptId: '../private/receipt',
    executionPhase: 'build',
  }), { nowMs: NOW, expectedHead: HEAD });
  assert.equal(state.activeReceiptId, '');
  assert.equal(state.buildingProven, false);
  assert.equal(state.blocker, 'MISSION_WORKER_ACTIVE_RECEIPT_UNPROVEN');
});

test('future-dated RUNNING heartbeat cannot promote unobserved physical pickup', () => {
  const state = projectMissionWorkerBeaconState(heartbeat({
    timestampUtc: '2026-08-26T18:46:00.000Z',
    lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
    activeTaskId: 'task-physical-1', activeReceiptId: 'receipt-physical-1',
    executionPhase: 'source-build',
  }), { nowMs: NOW, expectedHead: HEAD });
  assert.equal(state.futureDated, true);
  assert.equal(state.state, 'BLOCKED');
  assert.equal(state.blocker, 'MISSION_WORKER_HEARTBEAT_FUTURE_DATED');
  assert.equal(state.buildingProven, false);
  assert.equal(state.falseBuildingRejected, true);
});

test('bounded five-second clock skew retains legitimate running exact-head proof', () => {
  const state = projectMissionWorkerBeaconState(heartbeat({
    timestampUtc: '2026-08-26T18:45:03.000Z',
    lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
    activeTaskId: 'task-physical-2', activeReceiptId: 'receipt-physical-2',
    executionPhase: 'source-build',
  }), { nowMs: NOW, expectedHead: HEAD });
  assert.equal(state.futureDated, false);
  assert.equal(state.state, 'RUNNING');
  assert.equal(state.buildingProven, true);
});

test('extra SHA suffix is not an exact head despite matching 40-hex prefix', () => {
  for (const invalid of [HEAD + 'b', HEAD + '-suffix']) {
    const state = projectMissionWorkerBeaconState(heartbeat({
      headSha: invalid,
      lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
      activeTaskId: 'task-physical-3', activeReceiptId: 'receipt-physical-3',
      executionPhase: 'source-build',
    }), { nowMs: NOW, expectedHead: HEAD });
    assert.equal(state.head, '', invalid);
    assert.equal(state.exactHeadMatch, false, invalid);
    assert.equal(state.blocker, 'MISSION_WORKER_HEAD_MISMATCH', invalid);
    assert.equal(state.buildingProven, false, invalid);
  }
});

test('overlong task or receipt identity cannot be truncated into false BUILDING proof', () => {
  for (const [field, invalid] of [
    ['activeTaskId', 't'.repeat(128) + '!'],
    ['activeReceiptId', 'r'.repeat(128) + '!'],
    ['executionPhase', 'p'.repeat(160) + '!'],
  ]) {
    const state = projectMissionWorkerBeaconState(heartbeat({
      lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
      activeTaskId: 'task-exact',
      activeReceiptId: 'receipt-exact',
      executionPhase: 'source-build',
      [field]: invalid,
    }), { nowMs: NOW, expectedHead: HEAD });
    assert.equal(state.state, 'RUNNING', field);
    assert.equal(state[field], '', field);
    assert.equal(state.activeExecutionIdentityComplete, false, field);
    assert.equal(state.buildingProven, false, field);
    assert.equal(state.falseBuildingRejected, true, field);
    assert.equal(state.blocker, 'MISSION_WORKER_ACTIVE_RECEIPT_UNPROVEN', field);
  }
});

test('maximum valid full-length worker identities retain legitimate running proof', () => {
  const state = projectMissionWorkerBeaconState(heartbeat({
    lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
    activeTaskId: 't'.repeat(128),
    activeReceiptId: 'r'.repeat(128),
    executionPhase: 'p'.repeat(160),
  }), { nowMs: NOW, expectedHead: HEAD });
  assert.equal(state.activeExecutionIdentityComplete, true);
  assert.equal(state.buildingProven, true);
  assert.equal(state.blocker, '');
});

test('Goal #2961: non-string worker identities cannot be coerced into false BUILDING', () => {
  const ordinary = heartbeat({
    lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
    activeTaskId: 'task-1', activeReceiptId: 'receipt-1',
    executionPhase: 'source-build',
  });
  const baseline = projectMissionWorkerBeaconState(ordinary, { nowMs: NOW, expectedHead: HEAD });
  assert.equal(baseline.buildingProven, true);
  const adversarial = [
    ['activeTaskId-array', { activeTaskId: ['task-1'] }],
    ['activeReceiptId-array', { activeReceiptId: ['receipt-1'] }],
    ['executionPhase-array', { executionPhase: ['source-build'] }],
    ['headSha-array', { headSha: [HEAD] }],
    ['timestampUtc-array', { timestampUtc: ['2026-08-26T18:44:55.000Z'] }],
    ['activeTaskId-number', { activeTaskId: 123 }],
    ['activeReceiptId-boolean', { activeReceiptId: true }],
    ['lastTickVerdict-array', { lastTickVerdict: ['MISSION_WORKER_TICK_RUNNING'] }],
    ['executionPhase-object', { executionPhase: { value: 'source-build' } }],
  ];
  for (const [label, change] of adversarial) {
    const result = projectMissionWorkerBeaconState({ ...ordinary, ...change },
      { nowMs: NOW, expectedHead: HEAD });
    assert.equal(result.buildingProven, false, label);
    assert.equal(result.falseBuildingRejected, true, label);
    assert.notEqual(result.blocker, '', label);
  }
  const wrongExpected = projectMissionWorkerBeaconState(ordinary,
    { nowMs: NOW, expectedHead: [HEAD] });
  assert.equal(wrongExpected.buildingProven, false);
  assert.equal(wrongExpected.exactHeadMatch, false);
});

test('Goal #2961: hostile object coercion is never called for trusted worker fields', () => {
  const hostile = { toString() { throw new Error('Untrusted coercion executed'); } };
  const valid = heartbeat({
    lastTickVerdict: 'MISSION_WORKER_TICK_RUNNING',
    activeTaskId: 'task-1', activeReceiptId: 'receipt-1',
    executionPhase: 'source-build',
  });
  for (const key of ['headSha', 'activeTaskId', 'activeReceiptId',
    'executionPhase', 'timestampUtc', 'lastTickVerdict']) {
    const result = projectMissionWorkerBeaconState({ ...valid, [key]: hostile },
      { nowMs: NOW, expectedHead: HEAD });
    assert.equal(result.buildingProven, false, key);
    assert.equal(result.falseBuildingRejected, true, key);
  }
});

test('desired heads and conflicting observed sources never prove current worker building', () => {
  const running = { timestampUtc:'2026-08-26T18:44:55.000Z',lastTickVerdict:'MISSION_WORKER_TICK_RUNNING',
    activeTaskId:'task-1',activeReceiptId:'receipt-1',executionPhase:'source-build' };
  for (const row of [
    { expectedHead: HEAD },
    { headSha: HEAD, sourceHead: OTHER_HEAD },
    { schemaVersion:'stephanos.mission-orchestrator-worker-heartbeat.v1', headSha: '', sourceHead: HEAD },
    { headSha: ' '+HEAD, sourceHead: HEAD },
    { schemaVersion:'stephanos.mission-orchestrator-worker-heartbeat.v1', headSha: null, sourceHead: HEAD },
    { headSha: HEAD, sourceHead: [HEAD] },
  ]) {
    const observed=projectMissionWorkerBeaconState({...running,...row},{nowMs:NOW,expectedHead:HEAD});
    assert.equal(observed.head,'');
    assert.equal(observed.exactHeadMatch,false);
    assert.equal(observed.buildingProven,false);
    assert.equal(observed.blocker,'MISSION_WORKER_HEAD_MISMATCH');
  }
  for (const row of [{sourceHead:HEAD},{headSha:HEAD,sourceHead:''},{headSha:'',sourceHead:HEAD},{headSha:HEAD.toUpperCase(),sourceHead:HEAD,expectedHead:OTHER_HEAD}]) {
    const observed=projectMissionWorkerBeaconState({...running,...row},{nowMs:NOW,expectedHead:HEAD});
    assert.equal(observed.head,HEAD);assert.equal(observed.buildingProven,true);
  }
});

test('canonical failed tick and contradictory state aliases cannot become RUNNING',()=>{
  const running=heartbeat({lastTickVerdict:'MISSION_WORKER_TICK_RUNNING',activeTaskId:'task-1',activeReceiptId:'receipt-1',executionPhase:'source-build'});
  for (const row of [
    {lastTickVerdict:'MISSION_WORKER_TICK_FAILED',workerState:'RUNNING'},
    {lastTickVerdict:'MISSION_WORKER_TICK_RUNNING',workerState:'BLOCKED'},
    {lastTickVerdict:'MISSION_WORKER_TICK_RUNNING',status:'IDLE'},
    {lastTickVerdict:'',workerState:'RUNNING'},
  ]) {
    const result=projectMissionWorkerBeaconState({...running,...row},{nowMs:NOW,expectedHead:HEAD});
    assert.equal(result.state,'BLOCKED');
    assert.equal(result.buildingProven,false);
    assert.equal(result.blocker,'MISSION_WORKER_STATE_CONFLICT');
  }
  const same=projectMissionWorkerBeaconState({...running,workerState:'RUNNING',status:'RUNNING'},{nowMs:NOW,expectedHead:HEAD});
  assert.equal(same.buildingProven,true);
});

test('explicit absent or conflicting active identities cannot borrow stored legacy task or receipt',()=>{
  const running=heartbeat({lastTickVerdict:'MISSION_WORKER_TICK_RUNNING',activeTaskId:'task-1',activeReceiptId:'receipt-1',executionPhase:'source-build'});
  for (const row of [
    {activeTaskId:'',taskId:'stale-task'},
    {activeReceiptId:'',receiptId:'stale-receipt'},
    {executionPhase:null,activeExecutionPhase:'source-build'},
    {activeTaskId:'task-1',taskId:'another-task'},
    {activeReceiptId:'receipt-1',receiptId:'another-receipt'},
    {executionPhase:'source-build',activeExecutionPhase:'another-phase'},
  ]) {
    const observed=projectMissionWorkerBeaconState({...running,...row},{nowMs:NOW,expectedHead:HEAD});
    assert.equal(observed.state,'RUNNING');
    assert.equal(observed.activeExecutionIdentityComplete,false);
    assert.equal(observed.buildingProven,false);
    assert.equal(observed.blocker,'MISSION_WORKER_ACTIVE_RECEIPT_UNPROVEN');
  }
  const validLegacy={sourceHead:HEAD,timestampUtc:running.timestampUtc,workerState:'RUNNING',
    taskId:'task-1',executionId:'task-1',receiptId:'receipt-1',activeExecutionPhase:'source-build'};
  assert.equal(projectMissionWorkerBeaconState(validLegacy,{nowMs:NOW,expectedHead:HEAD}).buildingProven,true);
  const paired=projectMissionWorkerBeaconState({...running,taskId:'task-1',receiptId:'receipt-1',activeExecutionPhase:'source-build'},{nowMs:NOW,expectedHead:HEAD});
  assert.equal(paired.buildingProven,true);
});

test('actual canonical heartbeat producer keeps startup/legacy aliases distinct from active execution',async()=>{
  const {createMissionWorkerHeartbeatRecord}=await import('../../scripts/mission-orchestrator-worker-heartbeat.mjs');
  const input={timestampUtc:'2026-08-26T18:44:55.000Z',repositoryRoot:'/synthetic/repo',branch:'main',
    headSha:HEAD,pid:123,launchIdentityId:'c'.repeat(64),workerStartedAtUtc:'2026-08-26T18:44:50.000Z',
    activeClaim:{activeTaskId:'task-1',activeReceiptId:'receipt-1',executionPhase:'source-build'}};
  const options={nowMs:NOW,expectedHead:HEAD};
  const active=createMissionWorkerHeartbeatRecord({...input,lastTickVerdict:'MISSION_WORKER_TICK_RUNNING'});
  assert.equal(projectMissionWorkerBeaconState(active,options).buildingProven,true);
  const startup=createMissionWorkerHeartbeatRecord({...input,lastTickVerdict:'MISSION_WORKER_RUNNING'});
  assert.equal(Object.hasOwn(startup,'activeTaskId'),false);
  assert.equal(projectMissionWorkerBeaconState({...startup,...input.activeClaim},options).buildingProven,false);
  const idle=createMissionWorkerHeartbeatRecord({...input,lastTickVerdict:'MISSION_WORKER_TICK_RUNNING',activeClaim:null});
  assert.equal(projectMissionWorkerBeaconState(idle,options).state,'IDLE');
  const missingHead={...active,sourceHead:HEAD,expectedHead:HEAD};delete missingHead.headSha;
  const missingTick={...active,workerState:'RUNNING'};delete missingTick.lastTickVerdict;
  const missingClaim={...active,taskId:'task-1',receiptId:'receipt-1',activeExecutionPhase:'source-build'};
  delete missingClaim.activeTaskId;delete missingClaim.activeReceiptId;delete missingClaim.executionPhase;
  for(const record of [missingHead,missingTick,missingClaim,{...active,schemaVersion:'unrelated-schema'}])
    assert.equal(projectMissionWorkerBeaconState(record,options).buildingProven,false);
  const legacy={...missingClaim};delete legacy.schemaVersion;
  assert.equal(projectMissionWorkerBeaconState(legacy,options).buildingProven,true);
});

test('identity and state alias getters are never observed or coerced into building',()=>{
  for(const key of ['headSha','sourceHead','lastTickVerdict','workerState','activeTaskId','receiptId','executionPhase']){
    const record=heartbeat({lastTickVerdict:'MISSION_WORKER_TICK_RUNNING',activeTaskId:'task-1',activeReceiptId:'receipt-1',executionPhase:'source-build'});
    let reads=0;Object.defineProperty(record,key,{get(){reads++;return key==='headSha'?HEAD:'RUNNING';}});
    const result=projectMissionWorkerBeaconState(record,{nowMs:NOW,expectedHead:HEAD});
    assert.equal(reads,0,key);
    assert.equal(result.buildingProven,false,key);
  }
});

test('existing legacy status placeholder and phase preserve actual IDLE observation',()=>{
  const row={timestampUtc:'2026-08-26T18:44:55.000Z',status:'',phase:'MISSION_WORKER_TICK_PASS',headSha:HEAD,sourceHead:''};
  const observed=projectMissionWorkerBeaconState(row,{nowMs:NOW,expectedHead:HEAD});
  assert.equal(observed.state,'IDLE');assert.equal(observed.head,HEAD);assert.equal(observed.exactHeadMatch,true);
  assert.equal(observed.buildingProven,false);assert.equal(observed.blocker,'');
});

test('canonical timestamps cannot borrow legacy freshness or hide contradictory times',()=>{
  const schemaVersion='stephanos.mission-orchestrator-worker-heartbeat.v1';
  const timestampUtc='2026-08-26T18:44:55.000Z',old='2026-08-26T18:30:00.000Z';
  const base={schemaVersion,headSha:HEAD,timestampUtc,lastTickVerdict:'MISSION_WORKER_TICK_RUNNING',
    activeTaskId:'task-1',activeReceiptId:'receipt-1',executionPhase:'source-build'};
  const missing={...base,observedAtUtc:timestampUtc};delete missing.timestampUtc;
  const options={nowMs:NOW,expectedHead:HEAD};
  for(const row of [missing,{...base,timestampUtc:'',observedAtUtc:timestampUtc},
    {...base,observedAtUtc:old},{...base,heartbeatAt:old},{...base,timestampUtc:'2026-08-26T18:44:55'},
    {...base,timestampUtc:[timestampUtc]}]) {
    const state=projectMissionWorkerBeaconState(row,options);
    assert.equal(state.state,'STALE');assert.equal(state.buildingProven,false);
    assert.equal(state.blocker,'MISSION_WORKER_HEARTBEAT_STALE');
  }
  for(const key of ['timestampUtc','observedAtUtc','heartbeatAt','updatedAtUtc']) {
    const row={...base};let reads=0;Object.defineProperty(row,key,{get(){reads++;return timestampUtc}});
    const state=projectMissionWorkerBeaconState(row,options);
    assert.equal(reads,0);assert.equal(state.buildingProven,false);
  }
  assert.equal(projectMissionWorkerBeaconState({...base,observedAtUtc:'2026-08-26T19:44:55+01:00'},options).buildingProven,true);
  const {schemaVersion:ignored,...legacy}=missing;
  assert.equal(projectMissionWorkerBeaconState(legacy,options).buildingProven,true);
  assert.equal(projectMissionWorkerBeaconState({...legacy,timestampUtc:''},options).buildingProven,true);
  assert.equal(projectMissionWorkerBeaconState({...legacy,heartbeatAt:old},options).buildingProven,false);
  assert.equal(projectMissionWorkerBeaconState(base,{...options,nowMs:NaN}).buildingProven,false);
  assert.equal(projectMissionWorkerBeaconState(base,{...options,staleAfterMs:NaN}).buildingProven,false);
  let observerReads=0;const hostileClock={valueOf(){observerReads++;throw new Error('observer coercion')}};
  assert.equal(projectMissionWorkerBeaconState(base,{...options,nowMs:hostileClock}).buildingProven,false);
  assert.equal(observerReads,0);
});
