import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DESKTOP_COMMANDER_CONSERVATIVE_START_LATENCY_SECONDS,
  DESKTOP_COMMANDER_WORKER_ID,
  DESKTOP_COMMANDER_REPOSITORY,
  DESKTOP_COMMANDER_TASK_CLASSES,
  refreshDesktopCommanderCapacity,
} from './desktopCommanderCapacityService.js';
import {
  BUILD_LANE_CAPACITY_RECEIPT_SCHEMA,
  MISSION_CONTROLLER_ROUTE,
  validateBuildLaneCapacityReceipt,
} from '../../shared/agents/missionControllerCapacityRouterV1.mjs';

const HEAD = 'a'.repeat(40);
const NOW = new Date('2026-09-28T01:00:00.000Z');

function baseOptions(overrides = {}) {
  const calls = [];
  return {
    options: {
      paths: { repoRoot: 'C:/repo', workspaceRoot: 'C:/workspace' },
      now: NOW,
      readSourceHead: async () => HEAD,
      allowNonWindowsForTest: true,
      spawnSyncFn: () => ({ status: 0, stdout: JSON.stringify({ healthy: true, commanderProcessCount: 1, watchdogTaskState: 'Ready' }) }),
      readQueue: async () => { calls.push('queue'); throw Error('unexpected queue read'); },
      writeProof: async () => { calls.push('proof'); throw Error('unexpected proof write'); },
      publishCapacity: async () => { calls.push('publication'); throw Error('unexpected capacity publication'); },
      ...overrides,
    },
    calls,
  };
}

test('a pure inert fixture retains the existing capacity receipt schema', () => {
  // This fixture is not a producer or authenticated remote device witness.
  // No production proof/write/publication callback is reachable from it.
  const proofRef = 'proof/desktop-commander-capacity-' + HEAD + '.json';
  const receipt = {
    schemaVersion: BUILD_LANE_CAPACITY_RECEIPT_SCHEMA,
    receiptId: 'desktop-commander-fixture-only',
    route: MISSION_CONTROLLER_ROUTE.DESKTOP_COMMANDER,
    repository: DESKTOP_COMMANDER_REPOSITORY,
    sourceHead: HEAD,
    workerId: DESKTOP_COMMANDER_WORKER_ID,
    state: 'READY',
    supportedOperations: ['SOURCE_CONSTRUCTION', 'FOCUSED_TESTS'],
    supportedTaskClasses: DESKTOP_COMMANDER_TASK_CLASSES,
    observedAtUtc: NOW.toISOString(),
    expiresAtUtc: new Date(NOW.getTime() + 4 * 60 * 1000).toISOString(),
    queueDepth: 1,
    p95StartLatencySeconds: DESKTOP_COMMANDER_CONSERVATIVE_START_LATENCY_SECONDS,
    authorityReceiptIds: [],
    proofRefs: [proofRef],
  };
  assert.equal(validateBuildLaneCapacityReceipt(receipt, {
    repository: DESKTOP_COMMANDER_REPOSITORY, taskClass: DESKTOP_COMMANDER_TASK_CLASSES[0],
    nowUtc: NOW.toISOString(), sourceHead: HEAD,
  }).valid, true);
  assert.deepEqual(receipt.authorityReceiptIds, []);
  assert.equal(Date.parse(receipt.expiresAtUtc) - Date.parse(receipt.observedAtUtc), 240000);
});

test('default watchdog probe never promotes a local match into remote capacity', async () => {
  for (const row of [
    { healthy: true, commanderProcessCount: 1, watchdogTaskState: 'Ready' },
    { healthy: true, commanderProcessCount: 1, watchdogTaskState: 'Running' },
    { healthy: true, commanderProcessCount: 1, watchdogTaskState: 'Ready', remoteConnectionProven: true, remoteConnectionState: 'ONLINE' },
  ]) {
    const fixture = baseOptions({
      remoteConnectionProven: true,
      spawnSyncFn: () => ({ status: 0, stdout: JSON.stringify(row) }),
    });
    const result = await refreshDesktopCommanderCapacity(fixture.options);
    assert.equal(result.available, false);
    assert.equal(result.reason, 'DESKTOP_COMMANDER_REMOTE_CONNECTION_UNPROVEN');
    assert.equal(result.localProcessMatchObserved, true);
    assert.equal(result.remoteConnectionProven, false);
    assert.equal(result.remoteConnectionState, 'UNPROVEN');
    assert.equal(result.sourceHead, HEAD);
    for(const flag of ['mergeAuthority','runtimeMutationAuthority','leaseSeizureAllowed','arbitraryCommandAllowed']) assert.equal(result[flag],false);
    assert.deepEqual(fixture.calls, []);
  }
});

test('default watchdog probe holds malformed, duplicate or absent local matches', async () => {
  for (const [row, reason] of [
    [{ healthy: false, commanderProcessCount: 1, watchdogTaskState: 'Ready' }, 'DESKTOP_COMMANDER_NOT_HEALTHY'],
    [{ healthy: true, commanderProcessCount: '1', watchdogTaskState: 'Ready' }, 'DESKTOP_COMMANDER_NOT_HEALTHY'],
    [{ healthy: true, commanderProcessCount: 0, watchdogTaskState: 'Ready' }, 'DESKTOP_COMMANDER_NOT_HEALTHY'],
    [{ healthy: true, commanderProcessCount: 1, watchdogTaskState: 'Disabled' }, 'DESKTOP_COMMANDER_NOT_HEALTHY'],
    [{ healthy: true, commanderProcessCount: 2, watchdogTaskState: 'Running' }, 'DESKTOP_COMMANDER_LOCAL_PROCESS_MATCH_AMBIGUOUS'],
  ]) {
    const fixture = baseOptions({ spawnSyncFn: () => ({ status: 0, stdout: JSON.stringify(row) }) });
    const result = await refreshDesktopCommanderCapacity(fixture.options);
    assert.equal(result.available, false);
    assert.equal(result.reason, reason);
    assert.equal(result.remoteConnectionProven, false);
    assert.deepEqual(fixture.calls, []);
  }
});

test('no probe override is admitted even in the Node test context', async () => {
  let traps=0;
  const forbidden=()=>{traps++;throw Error('override invoked');};
  const fixture=baseOptions({readSourceHead:forbidden});
  const getter={...fixture.options,get probeDesktopCommander(){traps++;return forbidden;}};
  const inherited=Object.assign(Object.create({probeDesktopCommander:forbidden}),fixture.options);
  const proxy=new Proxy(fixture.options,{get:forbidden,has:forbidden,getOwnPropertyDescriptor:forbidden});
  for(const options of [
    {...fixture.options,probeDesktopCommander:forbidden},
    {...fixture.options,probeDesktopCommander:undefined},
    {...fixture.options,probeDesktopCommander:null},
    getter,inherited,proxy,
  ]) {
    const result=await refreshDesktopCommanderCapacity(options);
    assert.equal(result.available,false);
    assert.equal(result.reason,'DESKTOP_COMMANDER_PROBE_OVERRIDE_NOT_ALLOWED');
    assert.equal(result.remoteConnectionProven,false);
  }
  assert.equal(traps,0);
  assert.deepEqual(fixture.calls,[]);
});

test('default observer preserves exact-head and failed-probe refusals', async () => {
  const head=baseOptions({readSourceHead:async()=>'',spawnSyncFn:()=>assert.fail('no head must not probe')});
  assert.equal((await refreshDesktopCommanderCapacity(head.options)).reason,'DESKTOP_COMMANDER_SOURCE_HEAD_UNPROVEN');
  assert.deepEqual(head.calls,[]);
  for(const [native,reason] of [
    [{status:1,stdout:''},'DESKTOP_COMMANDER_HEALTH_PROBE_FAILED'],
    [{status:0,stdout:'not json'},'DESKTOP_COMMANDER_HEALTH_PROBE_INVALID_JSON'],
  ]) {
    const fixture=baseOptions({spawnSyncFn:()=>native});
    const result=await refreshDesktopCommanderCapacity(fixture.options);
    assert.equal(result.available,false);assert.equal(result.reason,reason);
    assert.equal(result.remoteConnectionProven,false);assert.deepEqual(fixture.calls,[]);
  }
});
