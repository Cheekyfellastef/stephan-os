import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createFixedSyncAndRefreshAdapter,
  SYNC_AND_REFRESH_CHILD_BUDGET_MS,
  SYNC_AND_REFRESH_MIN_REMAINING_MS,
  SYNC_AND_REFRESH_CHILD_TIMEOUTS_MS,
  SYNC_CONTENTION_WAIT_MS,
  SYNC_CONTENTION_POLL_MS,
  projectSyncAndRefreshStatus,
  writeSyncAndRefreshStatus,
  readPendingPostSyncRefresh,
  runBattleBridgeSyncAndRefresh as runSyncAndRefreshWithRealAncestry,
} from './battle-bridge-github-sync-and-refresh.mjs';
import { validateSharedWorkspaceRecord } from '../shared/agents/sharedAgentWorkspaceStore.mjs';
import { pendingPostSyncRefreshDebt } from './battle-bridge-github-sync-policy.mjs';
import { runBattleBridgeGitHubSync } from './battle-bridge-github-sync-executor.mjs';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const C = 'c'.repeat(40);
const paths = { repoRoot: '/canonical/repo', workspaceRoot: '/canonical/workspace' };
const linearAncestry = (before, after) => ({ ok: true, ancestor: before <= after });
const runBattleBridgeSyncAndRefresh = options => runSyncAndRefreshWithRealAncestry({
  capacityObservationHeartbeat: async () => ({ ok: true, capacityObservationOnly: true }),
  ...options, adapter: { isAncestor: linearAncestry, ...options.adapter },
});

test('refresh child ceiling exceeds every fixed inner refresh target while staying inside the parent child budget', () => {
  assert.equal(SYNC_AND_REFRESH_CHILD_TIMEOUTS_MS.refresh, 150_000);
  assert.ok(SYNC_AND_REFRESH_CHILD_TIMEOUTS_MS.refresh > 120_000);
  assert.ok(SYNC_AND_REFRESH_CHILD_TIMEOUTS_MS.refresh > 100_000);
  assert.ok(SYNC_AND_REFRESH_CHILD_TIMEOUTS_MS.refresh <= SYNC_AND_REFRESH_CHILD_BUDGET_MS);
  assert.equal(SYNC_AND_REFRESH_CHILD_BUDGET_MS, 180_000);
});

function completedRefresh(beforeHead = A, afterHead = B) {
  return { ok: true, phase: 'complete', beforeHead, afterHead, sourceHead: afterHead,
    classification: 'NO_RUNTIME_REFRESH_REQUIRED', finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_PASS',
    exactHeadProofOk: true, blocker: '', targetIds: [], resultTargets: [],
    changedPathCount: 1, noRuntimePathCount: 1, unknownPathCount: 0, unsafePathCount: 0,
    openClawPathCount: 0, pluginHostActivationRequired: false };
}

// Child processes use the real source/refresh writers with fixture Git/native
// adapters. This preserves the production synchronous child boundary and the
// on-disk handoff between separate invocations.
const debtChildProgram = `
const { readFile, writeFile } = await import('node:fs/promises');
const { join } = await import('node:path');
const input = JSON.parse(process.argv[1]);
const state = JSON.parse(await readFile(input.paths.sourceState, 'utf8'));
const ancestor = (before, after) => ({ ok: true, ancestor: before <= after });
let result;
if (input.mode === 'sync') {
  const { runBattleBridgeGitHubSync, FIXED_SYNC_GIT_COMMANDS: ids } = await import(input.syncModule);
  const rotationEvents = [];
  const outputs = {
    [ids.currentBranch.id]: () => 'main', [ids.originUrl.id]: () => 'https://github.com/Cheekyfellastef/stephan-os.git',
    [ids.statusPorcelain.id]: () => '', [ids.localHead.id]: () => state.local, [ids.remoteHead.id]: () => state.remote,
    [ids.mergeBase.id]: () => state.local, [ids.fetchOriginMain.id]: () => '',
    [ids.mergeFfOnlyOriginMain.id]: () => { rotationEvents.push({ kind: 'merge' }); state.local = state.remote; return ''; },
  };
  result = await runBattleBridgeGitHubSync({ paths: input.paths, expectedPaths: input.paths,
    git: { isAncestor: ancestor, run(id) { if (!outputs[id]) throw Error('unexpected fixture Git command'); return { ok: true, stdout: outputs[id](), stderr: '' }; } },
    rotationPreflightFn: ({ expectedHead, guardToken }) => {
      if (!input.rotationTransition) return { ok: true, required: false };
      rotationEvents.push({ kind: 'preflight', expectedHead, guardToken: guardToken || '' });
      return { ok: true, required: true, sourceHead: state.remote };
    },
    rotationGuardFn: operation => {
      rotationEvents.push({ kind: 'lock' });
      try { return operation({ token: 'fixture-epoch-token' }); }
      finally { rotationEvents.push({ kind: 'unlock' }); }
    } });
  if (input.rotationTransition) result = { ...result, fixtureRotationEvents: rotationEvents };
  await writeFile(input.paths.sourceState, JSON.stringify(state));
  if (input.legacyWriter) {
    // Exact old-writer record/return shape after source-forward: no retained
    // pendingRefresh field. The prior refresh report remains untouched.
    const filename = join(input.paths.workspaceRoot, 'status', 'battle-bridge-github-sync-current.json');
    const status = JSON.parse(await readFile(filename, 'utf8')); delete status.pendingRefresh;
    await writeFile(filename, JSON.stringify(status));
    if (result.facts) delete result.facts.pendingRefresh;
  }
} else {
  const { runBattleBridgePostSyncRefresh } = await import(input.refreshModule);
  const pass = () => ({ ok: true, exactHeadProofOk: true, sourceHead: input.afterHead });
  result = await runBattleBridgePostSyncRefresh({ paths: input.paths, expectedPaths: input.paths,
    beforeHead: input.beforeHead, afterHead: input.afterHead,
    adapter: {
      isAncestor: ancestor,
      inspectHeads: () => ({ ...pass(), ok: state.local === input.afterHead }),
      changedPaths: ({ beforeHead, afterHead }) => ({ ok: true, paths: [
        ...(beforeHead === input.originalBefore ? ['scripts/launcher-readiness-live-facts.mjs', 'stephanos-server/server.js', 'scripts/mission-orchestrator-worker.mjs'] : []),
        ...(afterHead === input.repairAfter ? ['shared/agents/postSyncRuntimeRefreshCoordinator.mjs', 'shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs'] : []),
      ] }),
      refreshUi: () => input.failUi ? { ok: false, exactHeadProofOk: false, sourceHead: input.beforeHead, blocker: 'UI_4173_EXACT_HEAD_PROOF_FAILED' } : pass(),
      restartApprovedTarget: pass, restartGitHubMailbox: pass, confirmNaturalReload: pass, reconcileControlPlane: pass,
    } });
}
process.stdout.write(JSON.stringify(result));
`;

async function productionDebtFixture(t, { startSynced = true } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'sync-refresh-debt-composition-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixturePaths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace'), sourceState: join(root, 'source-state.json') };
  await mkdir(fixturePaths.repoRoot);
  await writeFile(fixturePaths.sourceState, JSON.stringify({ local: A, remote: B }));
  const child = (mode, extra = {}) => {
    const input = { mode, paths: fixturePaths, originalBefore: A, repairAfter: C,
      syncModule: new URL('./battle-bridge-github-sync-executor.mjs', import.meta.url).href,
      refreshModule: new URL('./battle-bridge-post-sync-refresh.mjs', import.meta.url).href, ...extra };
    const executed = spawnSync(process.execPath, ['--input-type=module', '-e', debtChildProgram, JSON.stringify(input)], { encoding: 'utf8', timeout: 10_000, shell: false });
    assert.ifError(executed.error);
    assert.equal(executed.status, 0, executed.stderr);
    return { ok: true, result: JSON.parse(executed.stdout) };
  };
  if (startSynced) assert.equal(child('sync').result.sourceUpdated, true);
  const calls = [];
  const invoke = (failUi, legacyCaller = false) => runSyncAndRefreshWithRealAncestry({
    capacityObservationHeartbeat: async () => ({ ok: true, capacityObservationOnly: true }),
    paths: fixturePaths, expectedPaths: fixturePaths, platform: 'linux', ...safeGoalDiscoveryArgs(),
    ...(legacyCaller ? { pendingReader: async () => null } : {}),
    adapter: {
      isAncestor: linearAncestry,
      runSync: () => child('sync', { legacyWriter: legacyCaller }),
      runRefresh: ({ beforeHead, afterHead }) => { calls.push({ beforeHead, afterHead }); return child('refresh', { beforeHead, afterHead, failUi }); },
    },
  });
  return { paths: fixturePaths, calls, invoke, child };
}

test('production writers retain failed refresh across no-change retries and pay the original range after repair adoption', async t => {
  const fx = await productionDebtFixture(t);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const failed = await fx.invoke(true);
    assert.equal(failed.ok, false);
    assert.equal(failed.blocker, 'UI_4173_EXACT_HEAD_PROOF_FAILED');
    assert.equal((await readPendingPostSyncRefresh(fx.paths)).spans[0].beforeHead, A);
  }
  assert.deepEqual(fx.calls, [{ beforeHead: A, afterHead: B }, { beforeHead: A, afterHead: B }]);
  const oldReceipt = join(fx.paths.workspaceRoot, 'receipts', 'post-sync-runtime-refresh', `${B}-blocked.json`);
  const historical = await readFile(oldReceipt);
  await writeFile(fx.paths.sourceState, JSON.stringify({ local: B, remote: C }));
  const adopted = await fx.invoke(false);
  assert.equal(adopted.ok, true);
  assert.deepEqual(fx.calls.at(-1), { beforeHead: A, afterHead: C });
  assert.deepEqual(adopted.refreshes[0].result.targetIds, ['stephanos-ui-4173', 'stephanos-backend-8787', 'mission-orchestrator-worker', 'github-command-mailbox', 'natural-reload']);
  assert.deepEqual(await readFile(oldReceipt), historical);
  const sync = JSON.parse(await readFile(join(fx.paths.workspaceRoot, 'status', 'battle-bridge-github-sync-current.json'), 'utf8'));
  assert.equal(sync.pendingRefresh, null);
  assert.deepEqual((await readPendingPostSyncRefresh(fx.paths)).spans, []);
});

test('fresh refresh child recovers old debt when the already-loaded old caller supplies only the repair delta', async t => {
  const fx = await productionDebtFixture(t);
  assert.equal((await fx.invoke(true)).ok, false);
  await writeFile(fx.paths.sourceState, JSON.stringify({ local: B, remote: C }));
  const adopted = await fx.invoke(false, true);
  assert.equal(adopted.ok, true);
  assert.deepEqual(fx.calls.at(-1), { beforeHead: B, afterHead: C });
  assert.equal(adopted.refreshes[0].result.beforeHead, A);
  assert.equal(adopted.refreshes[0].result.afterHead, C);
  assert.ok(adopted.refreshes[0].result.targetIds.includes('stephanos-ui-4173'));
  assert.ok(adopted.refreshes[0].result.targetIds.includes('stephanos-backend-8787'));
  assert.ok(adopted.refreshes[0].result.targetIds.includes('mission-orchestrator-worker'));
});

test('no-change sync incorporates debt retained by a competing original sync invocation', async () => {
  const calls = [];
  const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths, ...nonWindowsRepairArgs(),
    pendingReader: async () => null,
    adapter: {
      runSync: () => ({ ok: true, result: { ...noChange(C), facts: { ...noChange(C).facts, pendingRefresh: pendingPostSyncRefreshDebt([{ beforeHead: B, afterHead: C }]) } } }),
      runRefresh: input => { calls.push(input); return { ok: true, result: { ok: false, blocker: 'FIXTURE_REFRESH_HELD' } }; },
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'FIXTURE_REFRESH_HELD');
  assert.equal(result.pendingRefreshObserved, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].beforeHead, B);
  assert.equal(calls[0].afterHead, C);
});

function noChange(head = B) {
  return { ok: true, evaluation: { classification: 'SYNC_NO_CHANGE' }, facts: { localHead: head, remoteHead: head } };
}

function updated(before = A, after = B) {
  return {
    ok: false,
    sourceUpdated: true,
    evaluation: { classification: 'BLOCKED_POST_SYNC_REFRESH_REQUIRED' },
    facts: { localHead: before, localHeadBefore: before, localHeadAfter: after, remoteHead: after },
  };
}

function blocked(classification = 'BLOCKED_DIRTY_SOURCE', head = A) {
  return {
    ok: false,
    sourceUpdated: false,
    evaluation: { classification },
    facts: { localHead: head, remoteHead: head },
  };
}

function safeGoalDiscoveryArgs() {
  return { goalDiscoveryHeartbeat: async () => ({ ok: true, finalVerdict: 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE' }) };
}

function nonWindowsRepairArgs() {
  return {
    platform: 'linux',
    controlPlaneReconciler() { throw new Error('must not run on non-Windows'); },
    ...safeGoalDiscoveryArgs(),
  };
}

function busySync() {
  return { ok: false, evaluation: { classification: 'BLOCKED_INSTALL_OR_PERMISSION_REQUIRED',
    exactNextAction: 'SYNC_ALREADY_RUNNING', performsGitMutation: false, performsShellExecution: false },
  lock: { ok: false, reason: 'SYNC_ALREADY_RUNNING' }, publication: null };
}

test('verified sync contention waits for normal executor admission without consuming a convergence cycle', async () => {
  let clock = 0, syncCalls = 0, refreshCalls = 0;
  const busy = busySync();
  const retained = JSON.stringify(busy);
  const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths, ...nonWindowsRepairArgs(),
    maxCycles: 1, nowMs: () => clock, sleepFn: async ms => { clock += ms; },
    pendingReader: async () => null,
    adapter: { runSync() { return { ok: true, result: ++syncCalls <= 2 ? busy : noChange(B) }; },
      runRefresh() { refreshCalls += 1; assert.fail('no refresh debt'); } },
  });
  assert.equal(result.ok, true);
  assert.equal(result.sourceHead, B);
  assert.equal(syncCalls, 3);
  assert.equal(refreshCalls, 0);
  assert.equal(clock, 2 * SYNC_CONTENTION_POLL_MS);
  assert.equal(JSON.stringify(busy), retained);
});

test('sync contention preserves retained runtime debt and every independent Spatial hold', async () => {
  let calls = 0, clock = 0;
  const debt = pendingPostSyncRefreshDebt([{ beforeHead: A, afterHead: B }], [], '', { spatialAdoptionRequired: true });
  const debtBytes = JSON.stringify(debt);
  const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths, ...nonWindowsRepairArgs(),
    maxCycles: 1, nowMs: () => clock, sleepFn: async ms => { clock += ms; },
    pendingReader: async () => ({ ok: true, ...debt }),
    adapter: { runSync() { return { ok: true, result: ++calls === 1 ? busySync() : noChange(B) }; },
      runRefresh(input) {
        assert.equal(input.beforeHead, A); assert.equal(input.afterHead, B);
        return { ok: true, result: { ok: false, blocker: 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN' } };
      } },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN');
  assert.equal(result.pendingRefreshObserved, true);
  assert.equal(calls, 2);
  assert.equal(JSON.stringify(debt), debtBytes);
});

test('a real live sync lock remains untouched with no Git calls while bounded contention becomes a typed hold', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sync-contention-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixturePaths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
  await mkdir(fixturePaths.repoRoot); await mkdir(join(fixturePaths.workspaceRoot, 'locks'), { recursive: true });
  const lockPath = join(fixturePaths.workspaceRoot, 'locks', 'battle-bridge-github-sync.lock');
  const lockBytes = JSON.stringify({ pid: process.pid, acquiredAtUtc: new Date().toISOString() });
  await writeFile(lockPath, lockBytes);
  let gitCalls = 0;
  const busy = await runBattleBridgeGitHubSync({ paths: fixturePaths, expectedPaths: fixturePaths,
    processIsAliveFn: () => true, bootStartedAtMs: Date.now() - 60_000,
    git: { run() { gitCalls += 1; assert.fail('a non-owner cannot inspect or mutate Git'); } } });
  let clock = 0, syncCalls = 0;
  const result = await runBattleBridgeSyncAndRefresh({ paths: fixturePaths, expectedPaths: fixturePaths,
    ...nonWindowsRepairArgs(), nowMs: () => clock, sleepFn: async ms => { clock += ms; },
    pendingReader: async () => ({ ok: true, spans: [{ beforeHead: A, afterHead: B }], requiredTargetIds: [] }),
    adapter: { runSync() { syncCalls += 1; return { ok: true, result: busy }; },
      runRefresh() { assert.fail('contention cannot authorize refresh'); } },
  });
  assert.equal(result.ok, false); assert.equal(result.blocker, 'SYNC_ALREADY_RUNNING');
  assert.equal(result.syncBlockerReason, 'SYNC_ALREADY_RUNNING'); assert.equal(result.pendingRefreshObserved, true);
  assert.equal(clock, SYNC_CONTENTION_WAIT_MS);
  assert.equal(syncCalls, 1 + SYNC_CONTENTION_WAIT_MS / SYNC_CONTENTION_POLL_MS);
  assert.equal(gitCalls, 0); assert.equal(await readFile(lockPath, 'utf8'), lockBytes);
});

test('frozen or invalid clocks and non-advancing sleeps cannot make sync contention unbounded', async () => {
  for (const invalidAfterSleep of [false, true]) {
    let calls = 0, invalid = false;
    const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths, ...nonWindowsRepairArgs(),
      nowMs: () => invalid ? NaN : 0, sleepFn: async () => { invalid = invalidAfterSleep; },
      pendingReader: async () => null,
      adapter: { runSync() { calls += 1; return { ok: true, result: busySync() }; } },
    });
    assert.equal(result.ok, false); assert.equal(result.syncBlockerReason, 'SYNC_ALREADY_RUNNING');
    assert.ok(calls <= 1 + SYNC_CONTENTION_WAIT_MS / SYNC_CONTENTION_POLL_MS);
    assert.equal(result.blocker, invalidAfterSleep ? 'SYNC_AND_REFRESH_PARENT_BUDGET_EXHAUSTED' : 'SYNC_ALREADY_RUNNING');
  }
});

test('sync contention waiting respects the original parent deadline', async () => {
  let clock = 0, calls = 0, waited = 0;
  const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths, ...nonWindowsRepairArgs(),
    nowMs: () => clock, sleepFn: async ms => { waited += ms; clock += ms; },
    pendingReader: async () => null,
    adapter: { runSync() { calls += 1; clock = SYNC_AND_REFRESH_CHILD_BUDGET_MS - SYNC_AND_REFRESH_MIN_REMAINING_MS - 250; return { ok: true, result: busySync() }; } },
  });
  assert.equal(result.ok, false); assert.equal(result.blocker, 'SYNC_AND_REFRESH_PARENT_BUDGET_EXHAUSTED');
  assert.equal(result.syncBlockerReason, 'SYNC_ALREADY_RUNNING'); assert.equal(waited, 250); assert.equal(calls, 1);
});

test('real permission failures, malformed refusals and possible side effects are never retried', async () => {
  const variants = [
    { ...busySync(), evaluation: { ...busySync().evaluation, exactNextAction: 'LOCK_ACQUISITION_FAILED' }, lock: { ok: false, reason: 'LOCK_ACQUISITION_FAILED' } },
    { ...busySync(), publication: undefined }, { ...busySync(), publication: { receipt: 'existing' } },
    { ...busySync(), sourceUpdated: true }, { ...busySync(), sourceUpdated: false },
    { ...busySync(), facts: { localHead: B } }, { ...busySync(), lock: { reason: 'SYNC_ALREADY_RUNNING' } },
    { ...busySync(), evaluation: { ...busySync().evaluation, performsGitMutation: true } },
    { ...busySync(), evaluation: { ...busySync().evaluation, performsShellExecution: undefined } },
    { ...busySync(), evaluation: { ...busySync().evaluation, exactNextAction: 'C:\\private\\path' } },
  ];
  for (const [index, refusal] of variants.entries()) {
    let calls = 0, waits = 0;
    const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths, ...nonWindowsRepairArgs(),
      pendingReader: async () => null, sleepFn: async () => { waits += 1; },
      adapter: { runSync() { calls += 1; return { ok: true, result: refusal }; },
        runRefresh() { assert.fail('unsafe refusal reached refresh'); } },
    });
    // Explicit undefined cannot occur in the fixed child's JSON; these two
    // injected graphs fail at the shared boundary, still before any retry.
    assert.equal(result.ok, false); assert.equal(result.blocker,
      [1, 8].includes(index) ? 'SYNC_AND_REFRESH_OWNER_EVIDENCE_INVALID' : 'BLOCKED_INSTALL_OR_PERMISSION_REQUIRED');
    assert.equal(calls, 1); assert.equal(waits, 0);
    assert.ok(['', 'SYNC_ALREADY_RUNNING', 'LOCK_ACQUISITION_FAILED'].includes(result.syncBlockerReason));
    assert.doesNotMatch(JSON.stringify(projectSyncAndRefreshStatus(result)), /private|receipt|existing/);
  }
});

test('a parsed busy-shaped reply from an uncertain child exit cannot authorize a retry', async () => {
  for (const execution of [{ status: null, errorCode: 'EIO' }, { status: 1, errorCode: '' }, { status: 0, errorCode: '' }]) {
    let calls = 0, waits = 0;
    const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths, ...nonWindowsRepairArgs(),
      pendingReader: async () => null, sleepFn: async () => { waits += 1; },
      adapter: { runSync() { calls += 1; return { ok: true, result: busySync(), execution }; } },
    });
    assert.equal(result.ok, false); assert.equal(result.blocker, 'BLOCKED_INSTALL_OR_PERMISSION_REQUIRED');
    assert.equal(calls, 1); assert.equal(waits, 0);
  }
});

test('unchanged exact source observes Forge once before unrelated runtime debt while retaining every hold', async () => {
  for (const blocker of ['BLOCKED_UNCLASSIFIED_RUNTIME_PATH',
    'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN', 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN']) {
    const calls = [];
    const debt = pendingPostSyncRefreshDebt([{ beforeHead: A, afterHead: B }], [], '',
      { spatialAdoptionRequired: true });
    const debtBytes = JSON.stringify(debt);
    const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths, platform: 'win32',
      pendingReader: async () => ({ ok: true, ...debt }),
      adapter: {
        runSync: () => { calls.push('sync'); return { ok: true, result: {
          ...noChange(B), facts: { ...noChange(B).facts, pendingRefresh: debt } } }; },
        runRefresh: () => { calls.push('refresh'); return { ok: true, result: {
          ok: false, blocker, exactHeadProofOk: false, spatialAdoptionRequired: true,
          pluginHostActivationRequired: true, safeRefreshesCompleted: false } }; },
        runMailboxPulse: () => assert.fail('runtime hold reached mailbox pulse'),
      },
      capacityObservationHeartbeat: async options => {
        calls.push('capacity'); assert.equal(options.expectedSourceHead, B);
        assert.ok(options.budgetMs > 0 && options.budgetMs <= 30000);
        return { ok: true, sourceHead: B, workerObservationProven: true,
          capacityObservationOnly: true, admissionAttempted: false, sourceBuildAttempted: false,
          lifeboatCapacity: { ok: true, available: true } };
      },
      goalDiscoveryHeartbeat: () => assert.fail('runtime hold reached full admission heartbeat'),
      controlPlaneReconciler: () => assert.fail('runtime hold reached auxiliary repair'),
    });
    assert.deepEqual(calls, ['sync', 'capacity', 'refresh']);
    assert.equal(result.ok, false);
    assert.equal(result.blocker, blocker);
    assert.equal(result.capacityObservationObserved, true);
    assert.equal(result.refreshes[0].result.exactHeadProofOk, false);
    assert.equal(result.refreshes[0].result.pluginHostActivationRequired, true);
    assert.equal(JSON.stringify(debt), debtBytes, 'capacity observation cannot pay or alter debt');
    const status = projectSyncAndRefreshStatus(result);
    assert.equal(status.ok, false);
    assert.equal(status.capacityObservation.capacityAvailable, true);
    assert.equal(status.capacityObservation.admissionAttempted, false);
    assert.equal(status.capacityObservation.idleProven, false);
    assert.equal(status.capacityObservation.physicalExclusionGranted, false);
    assert.equal(status.capacityObservation.workAuthorized, false);
  }
});

test('capacity observation does not run for dirty or unproven source and a failed observation cannot erase refresh failure', async () => {
  for (const syncResult of [blocked('BLOCKED_DIRTY_SOURCE'), noChange('invalid')]) {
    let observations = 0;
    const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths,
      ...nonWindowsRepairArgs(), pendingReader: async () => null,
      adapter: { runSync: () => ({ ok: true, result: syncResult }) },
      capacityObservationHeartbeat: async () => { observations++; return { ok: true }; } });
    assert.equal(result.ok, false);
    assert.equal(observations, 0);
  }
  const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths,
    ...nonWindowsRepairArgs(), pendingReader: async () => ({ ok: true, beforeHead: A, afterHead: B }),
    adapter: { runSync: () => ({ ok: true, result: noChange(B) }),
      runRefresh: () => ({ ok: true, result: { ok: false, blocker: 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN' } }) },
    capacityObservationHeartbeat: async () => ({ ok: false, blocker: 'CAPACITY_OBSERVATION_WORKER_UNPROVEN' }),
  });
  assert.equal(result.blocker, 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN');
  assert.equal(result.capacityObservation.blocker, 'CAPACITY_OBSERVATION_WORKER_UNPROVEN');
});

test('capacity side stage is not repeated while the same wrapper reconverges after refresh', async () => {
  let observations = 0;
  const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths,
    ...nonWindowsRepairArgs(), pendingReader: async () => ({ ok: true, beforeHead: A, afterHead: B }),
    adapter: { runSync: () => ({ ok: true, result: noChange(B) }),
      runRefresh: () => ({ ok: true, result: completedRefresh(A, B) }) },
    capacityObservationHeartbeat: async () => { observations++; return { ok: true }; },
  });
  assert.equal(result.ok, true);
  assert.equal(observations, 1);
});

test('actual wrapper reads legacy Commander completion as pending and accepts only covering relay proof from its child', async t => {
  for (const relayProven of [false, true]) {
    const root = await mkdtemp(join(tmpdir(), 'sync-wrapper-relay-debt-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const fixturePaths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
    await mkdir(join(fixturePaths.workspaceRoot, 'status'), { recursive: true });
    const targetId = 'sovereign-commander';
    const legacy = { ...completedRefresh(), schemaVersion: 'shared-agent-workspace-record.v1',
      kind: 'stephanos.shared_workspace.status', statusId: 'post-sync-runtime-refresh-current',
      classification: 'REFRESH_COMPLETE', noRuntimePathCount: 0, targetIds: [targetId],
      resultTargets: [{ targetId, ok: true, exactHeadProofOk: true, sourceHead: B, blocker: '' }] };
    await writeFile(join(fixturePaths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json'), JSON.stringify(legacy));
    const debt = pendingPostSyncRefreshDebt([{ beforeHead: A, afterHead: C }], [targetId], '', { sovereignRelayRefreshRequired: true });
    const calls = [];
    const result = await runBattleBridgeSyncAndRefresh({ paths: fixturePaths, expectedPaths: fixturePaths,
      ...nonWindowsRepairArgs(),
      adapter: {
        runSync: () => ({ ok: true, result: { ...noChange(C), facts: { ...noChange(C).facts, pendingRefresh: debt } } }),
        runRefresh: ({ beforeHead, afterHead }) => {
          calls.push({ beforeHead, afterHead });
          const sovereignRelayProof = { schemaVersion: 'stephanos.post-sync-sovereign-relay-proof.v1', watchdogSucceeded: true,
            healthy: true, sourceHead: C, sourceHeadMatchesLive: true, processCount: 1, heartbeatAgeSeconds: 2, blocker: '' };
          return { ok: true, result: { ...completedRefresh(beforeHead, afterHead), classification: 'REFRESH_COMPLETE',
            noRuntimePathCount: 0, targetIds: [targetId], sovereignRelayRefreshRequired: relayProven,
            resultTargets: [{ targetId, ok: true, exactHeadProofOk: true, sourceHead: C, blocker: '',
              ...(relayProven ? { sovereignRelayProof } : {}) }] } };
        },
      } });
    assert.deepEqual(calls, [{ beforeHead: A, afterHead: C }]);
    assert.equal(result.ok, relayProven);
    if (!relayProven) assert.equal(result.blocker, 'PENDING_POST_SYNC_COMPLETION_COVERAGE_UNPROVEN');
    else assert.equal(result.refreshes.length, 1, 'A proven paid obligation must not repeatedly invoke the owner');
  }
});

test('pending old-executor refresh is paid after a safe source observation and then reconverges', async () => {
  const calls = [];
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    ...nonWindowsRepairArgs(),
    pendingReader: async () => ({ ok: true, beforeHead: A, afterHead: B }),
    adapter: {
      runRefresh(input) { calls.push(['refresh', input.beforeHead, input.afterHead]); return { ok: true, result: completedRefresh(input.beforeHead, input.afterHead) }; },
      runSync() { calls.push(['sync']); return { ok: true, result: noChange(B) }; },
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, [['sync'], ['refresh', A, B], ['sync']]);
  assert.equal(result.pendingRefreshObserved, true);
  assert.equal(result.sourceForwardedBeforeRefresh, false);
  assert.equal(result.refreshDebtCoalesced, false);
  assert.equal(result.freshCoordinatorProcessUsed, true);
  assert.equal(result.controlPlaneRepair.classification, 'CONTROL_PLANE_REPAIR_SKIPPED_NON_WINDOWS');
  assert.equal(result.goalDiscoveryObserved, true);
});

test('stale refresh debt cannot strand delivery of its own repair and is coalesced to newest exact head', async () => {
  const calls = [];
  const syncResults = [updated(B, C), noChange(C)];
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    ...nonWindowsRepairArgs(),
    pendingReader: async () => ({ ok: true, beforeHead: A, afterHead: B }),
    adapter: {
      runSync() { calls.push('sync'); return { ok: true, result: syncResults.shift() }; },
      runRefresh(input) {
        calls.push(`refresh:${input.beforeHead}:${input.afterHead}`);
        return { ok: true, result: completedRefresh(input.beforeHead, input.afterHead) };
      },
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['sync', `refresh:${A}:${C}`, 'sync']);
  assert.equal(result.sourceHead, C);
  assert.equal(result.pendingRefreshObserved, true);
  assert.equal(result.sourceForwardedBeforeRefresh, true);
  assert.equal(result.refreshDebtCoalesced, true);
  assert.equal(result.refreshes[0].pendingAfterHead, B);
  assert.equal(result.refreshes[0].debtCoalesced, true);
});

test('new source update without old debt refreshes and then runs a second sync for current-state convergence', async () => {
  const calls = [];
  const syncResults = [updated(), noChange()];
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    ...nonWindowsRepairArgs(),
    pendingReader: async () => null,
    adapter: {
      runSync() { calls.push('sync'); return { ok: true, result: syncResults.shift() }; },
      runRefresh(input) { calls.push(`refresh:${input.beforeHead}:${input.afterHead}`); return { ok: true, result: completedRefresh(input.beforeHead, input.afterHead) }; },
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['sync', `refresh:${A}:${B}`, 'sync']);
  assert.equal(result.sourceForwardedBeforeRefresh, false);
  assert.equal(result.refreshDebtCoalesced, false);
});

test('converged Windows sync wakes goal discovery and reconciles the fixed recovery mesh', async () => {
  const repairs = [];
  const wakeups = [];
  const calls = [];
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    platform: 'win32',
    pendingReader: async () => null,
    adapter: {
      runSync() { return { ok: true, result: noChange() }; },
      runRefresh() { throw new Error('refresh should not run'); },
    },
    controlPlaneReconciler(input) {
      calls.push('repair');
      repairs.push(input);
      return {
        ok: true,
        finalVerdict: 'BATTLE_BRIDGE_CONTROL_PLANE_RECONCILED',
        arbitraryTaskNameAllowed: false,
        arbitraryShellAllowed: false,
        sourceMutationAllowed: false,
        gitMutationAllowed: false,
        pcRestartAllowed: false,
      };
    },
    goalDiscoveryHeartbeat: async () => {
      calls.push('goal-discovery');
      wakeups.push('goal-discovery');
      return { ok: true, finalVerdict: 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE' };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.controlPlaneRepair.classification, 'CONTROL_PLANE_RECONCILED');
  assert.equal(result.controlPlaneRepair.repairAttempted, true);
  assert.deepEqual(repairs, [{ repoRoot: paths.repoRoot, expectedHead: B, platform: 'win32' }]);
  assert.deepEqual(wakeups, ['goal-discovery']);
  assert.deepEqual(calls, ['goal-discovery', 'repair']);
  assert.equal(result.goalDiscoveryObserved, true);
  assert.equal(result.workConservingGoalDiscoveryPreserved, true);
});

test('converged Windows sync pulses the bounded mailbox even when Recovery Mesh repair remains blocked', async () => {
  const calls = [];
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    platform: 'win32',
    pendingReader: async () => null,
    adapter: {
      runSync() { return { ok: true, result: noChange() }; },
      runRefresh() { throw new Error('refresh should not run'); },
      runMailboxPulse() {
        calls.push('mailbox-pulse');
        return {
          ok: true,
          blocker: '',
          result: {
            ok: true,
            finalVerdict: 'MAILBOX_WITH_RECEIPT_INDEX_READY',
          },
        };
      },
    },
    controlPlaneReconciler() {
      calls.push('repair');
      return { ok: false, blocker: 'CONTROL_PLANE_FIXED_INSTALLER_FAILED' };
    },
    goalDiscoveryHeartbeat: async () => {
      calls.push('goal-discovery');
      return { ok: true, finalVerdict: 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE' };
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'CONTROL_PLANE_FIXED_INSTALLER_FAILED');
  assert.deepEqual(calls, ['goal-discovery', 'mailbox-pulse', 'repair']);
  assert.equal(result.mailboxPulseObserved, true);
  assert.equal(result.mailboxPulse.ok, true);
  assert.equal(result.mailboxPulse.classification, 'MAILBOX_PULSE_READY');
  assert.equal(result.workConservingMailboxPulsePreserved, true);
});

test('mailbox pulse preserves the child guard blocker even when the child exits nonzero', () => {
  const adapter = createFixedSyncAndRefreshAdapter({
    spawnSyncFn: () => ({
      status: 1,
      stdout: JSON.stringify({
        ok: false,
        blocker: 'MAILBOX_OUTBOX_GUARD_FAILED',
        error: 'MAILBOX_OUTBOX_GUARD_ALREADY_RUNNING',
        finalVerdict: 'MAILBOX_OUTBOX_GUARD_BLOCKED',
      }),
      stderr: '',
    }),
  });
  const pulse = adapter.runMailboxPulse({ repoRoot: '/canonical/repo', mailboxRunner: '/canonical/repo/mailbox.mjs' });
  assert.equal(pulse.ok, false);
  assert.equal(pulse.blocker, 'MAILBOX_OUTBOX_GUARD_FAILED');
  assert.equal(pulse.result.error, 'MAILBOX_OUTBOX_GUARD_ALREADY_RUNNING');
  assert.equal(pulse.result.finalVerdict, 'MAILBOX_OUTBOX_GUARD_BLOCKED');
});

test('sync status projection exposes bounded mailbox pulse truth without secrets or arbitrary authority', () => {
  const record = projectSyncAndRefreshStatus({
    ok: false,
    sourceHead: B,
    blocker: 'CONTROL_PLANE_FIXED_INSTALLER_FAILED:recoveryMesh',
    finalVerdict: 'SYNC_AND_REFRESH_CONTROL_PLANE_REPAIR_BLOCKED',
    mailboxPulseObserved: true,
    mailboxPulse: {
      ok: false,
      classification: 'MAILBOX_PULSE_BLOCKED',
      blocker: 'MAILBOX_OUTBOX_GUARD_FAILED',
      detailCode: 'MAILBOX_OUTBOX_GUARD_ALREADY_RUNNING',
      finalVerdict: 'MAILBOX_OUTBOX_GUARD_BLOCKED',
      pulseAttempted: true,
      secret: 'must-not-leak',
    },
    controlPlaneRepair: {
      ok: false,
      classification: 'CONTROL_PLANE_REPAIR_BLOCKED',
      blocker: 'CONTROL_PLANE_FIXED_INSTALLER_FAILED:recoveryMesh',
      repairAttempted: true,
      privatePath: 'C:/private',
    },
  }, { observedAtUtc: '2026-10-02T17:40:00.000Z' });

  assert.equal(record.schemaVersion, 'shared-agent-workspace-record.v1');
  assert.equal(record.kind, 'stephanos.shared_workspace.status');
  assert.equal(record.statusId, 'battle-bridge-sync-and-refresh-current');
  assert.equal(record.schema, 'stephanos.battle-bridge-sync-and-refresh-status.v1');
  assert.equal(record.sourceHead, B);
  assert.equal(record.mailboxPulseObserved, true);
  assert.deepEqual(record.mailboxPulse, {
    ok: false,
    classification: 'MAILBOX_PULSE_BLOCKED',
    blocker: 'MAILBOX_OUTBOX_GUARD_FAILED',
    detailCode: 'MAILBOX_OUTBOX_GUARD_ALREADY_RUNNING',
    finalVerdict: 'MAILBOX_OUTBOX_GUARD_BLOCKED',
    pulseAttempted: true,
  });
  assert.equal(record.controlPlaneRepair.blocker, 'CONTROL_PLANE_FIXED_INSTALLER_FAILED:recoveryMesh');
  assert.equal(record.arbitraryShellAllowed, false);
  assert.equal(record.sourceMutationAllowed, false);
  assert.equal(Object.hasOwn(record, 'secretValuesPublished'), false);
  const validation = validateSharedWorkspaceRecord(record, {
    nowMs: Date.parse('2026-10-02T17:40:00.000Z'),
  });
  assert.equal(validation.valid, true, validation.errors.join(','));
  assert.doesNotMatch(JSON.stringify(record), /must-not-leak|C:\/private/);
});

test('actual sync status writer retains bounded caretaker cause from both existing execution paths', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sync-caretaker-status-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const localPaths = { workspaceRoot: root, syncAndRefreshStatusPath: join(root, 'status', 'battle-bridge-sync-and-refresh-current.json') };
  const evidence = { schemaVersion: 'stephanos.sovereign-caretaker-execution.v1',
    expectedSourceHead: B, observedAtUtc: '2026-10-31T00:06:31.000Z', exitStatus: 2,
    spawnErrorCode: '', terminationSignal: '', failureReceiptRecognized: true,
    reportedBlocker: 'SOVEREIGN_COMMANDER_NORMAL_OPERATOR_REQUIRED',
    reportedVerdict: 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED', diagnosticOnly: true };
  for (const path of ['no-change-control-plane', 'post-sync-refresh']) {
    const dirtyEvidence = { ...evidence, stderr: 'PRIVATE_STDERR', secret: 'PRIVATE_TOKEN' };
    const input = { ok: false, sourceHead: B, blocker: 'SOVEREIGN_COMMANDER_WATCHDOG_EXECUTION_FAILED',
      ...(path === 'no-change-control-plane'
        ? { controlPlaneRepair: { ok: false, repairAttempted: true, repair: { sovereignCaretakerExecution: dirtyEvidence } } }
        : { refreshes: [{ beforeHead: A, afterHead: B, result: { sovereignCaretakerExecution: dirtyEvidence, lastSovereignCaretakerFailure: dirtyEvidence } }] }) };
    const record = await writeSyncAndRefreshStatus(input, { paths: localPaths });
    assert.deepEqual(record.controlPlaneRepair.sovereignCaretakerExecution, evidence, path);
    const persisted = JSON.parse(await readFile(localPaths.syncAndRefreshStatusPath, 'utf8'));
    assert.deepEqual(persisted.controlPlaneRepair.sovereignCaretakerExecution, evidence, path);
    assert.equal(persisted.ok, false);
    assert.doesNotMatch(JSON.stringify(persisted), /PRIVATE_/);
    if (path === 'post-sync-refresh') assert.deepEqual(persisted.lastSovereignCaretakerFailure, evidence);
  }
  const foreign = projectSyncAndRefreshStatus({ sourceHead: A,
    controlPlaneRepair: { repair: { sovereignCaretakerExecution: evidence } } });
  assert.equal(foreign.controlPlaneRepair.sovereignCaretakerExecution, null);
  assert.equal(projectSyncAndRefreshStatus({
    controlPlaneRepair: { repair: { sovereignCaretakerExecution: evidence } },
  }).controlPlaneRepair.sovereignCaretakerExecution, null);
});

test('control-plane repair failure still blocks wrapper completion after one work-conserving goal-discovery tick', async () => {
  let wakeups = 0;
  const calls = [];
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    platform: 'win32',
    pendingReader: async () => null,
    adapter: {
      runSync() { return { ok: true, result: noChange() }; },
      runRefresh() { throw new Error('refresh should not run'); },
    },
    controlPlaneReconciler() {
      calls.push('repair');
      return { ok: false, blocker: 'CONTROL_PLANE_FIXED_INSTALLER_FAILED' };
    },
    goalDiscoveryHeartbeat: async () => {
      calls.push('goal-discovery');
      wakeups += 1;
      return { ok: true, finalVerdict: 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE' };
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'CONTROL_PLANE_FIXED_INSTALLER_FAILED');
  assert.equal(result.finalVerdict, 'SYNC_AND_REFRESH_CONTROL_PLANE_REPAIR_BLOCKED');
  assert.equal(result.controlPlaneRepair.repairAttempted, true);
  assert.equal(wakeups, 1);
  assert.deepEqual(calls, ['goal-discovery', 'repair']);
  assert.equal(result.goalDiscoveryObserved, true);
  assert.equal(result.workConservingGoalDiscoveryPreserved, true);
});

test('goal discovery failure blocks otherwise converged completion', async () => {
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    ...nonWindowsRepairArgs(),
    pendingReader: async () => null,
    adapter: {
      runSync() { return { ok: true, result: noChange() }; },
      runRefresh() { throw new Error('refresh should not run'); },
    },
    goalDiscoveryHeartbeat: async () => ({ ok: false, blocker: 'NO_QUALIFIED_CAPACITY', finalVerdict: 'GOAL_DISCOVERY_HEARTBEAT_BLOCKED' }),
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'NO_QUALIFIED_CAPACITY');
  assert.equal(result.finalVerdict, 'SYNC_AND_REFRESH_GOAL_DISCOVERY_BLOCKED');
});

test('in-flight refresh contention is observed to completion and then reconverges instead of blocking Ignition', async () => {
  let pendingReads = 0;
  let syncCalls = 0;
  let refreshCalls = 0;
  let clock = 0;
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    ...nonWindowsRepairArgs(),
    nowMs: () => clock,
    sleepFn: async ms => { clock += ms; },
    pendingReader: async () => {
      pendingReads += 1;
      if (pendingReads < 3) return { ok: true, spans: [{ beforeHead: A, afterHead: B }], requiredTargetIds: [], completion: null };
      return null;
    },
    adapter: {
      runSync() {
        syncCalls += 1;
        return { ok: true, result: syncCalls === 1 ? updated(A, B) : noChange(B) };
      },
      runRefresh() {
        refreshCalls += 1;
        return { ok: true, result: { ok: false, blocker: 'POST_SYNC_REFRESH_ALREADY_RUNNING' } };
      },
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.sourceHead, B);
  assert.equal(refreshCalls, 1);
  assert.equal(syncCalls, 2);
  assert.equal(pendingReads, 3);
  assert.equal(result.pendingRefreshObserved, true);
});

test('refresh blocker stops without starting another sync cycle', async () => {
  let syncCalls = 0;
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    ...nonWindowsRepairArgs(),
    pendingReader: async () => null,
    adapter: {
      runSync() { syncCalls += 1; return { ok: true, result: updated() }; },
      runRefresh() { return { ok: true, result: { ok: false, blocker: 'OPENCLAW_REFRESH_APPROVAL_REQUIRED' } }; },
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'OPENCLAW_REFRESH_APPROVAL_REQUIRED');
  assert.equal(syncCalls, 1);
});

test('retained Spatial debt cannot settle through concurrent disappearance or generic completion', async () => {
  for (const laterPending of [null, { ok: true, spans: [], requiredTargetIds: [], completion: completedRefresh() }]) {
    const calls = { pending: 0, sync: 0, refresh: 0, sleep: 0, repair: 0, mailbox: 0, discovery: 0 };
    const result = await runBattleBridgeSyncAndRefresh({
      paths,
      expectedPaths: paths,
      platform: 'win32',
      nowMs: () => 0,
      sleepFn: async () => { calls.sleep += 1; },
      pendingReader: async () => ++calls.pending === 1
        ? { ok: true, spans: [{ beforeHead: A, afterHead: B }], requiredTargetIds: [], spatialAdoptionRequired: true, completion: null }
        : laterPending,
      adapter: {
        runSync() { calls.sync += 1; return { ok: true, result: noChange(B) }; },
        runRefresh() { calls.refresh += 1; return { ok: true, result: { ok: false, blocker: 'POST_SYNC_REFRESH_ALREADY_RUNNING' } }; },
        runMailboxPulse() { calls.mailbox += 1; return { ok: true }; },
      },
      controlPlaneReconciler() { calls.repair += 1; return { ok: true }; },
      goalDiscoveryHeartbeat: async () => { calls.discovery += 1; return { ok: true }; },
    });
    assert.equal(result.ok, false);
    assert.equal(result.blocker, 'POST_SYNC_REFRESH_ALREADY_RUNNING');
    assert.equal(result.finalVerdict, 'SYNC_AND_REFRESH_BLOCKED');
    assert.deepEqual(calls, { pending: 1, sync: 1, refresh: 1, sleep: 0, repair: 0, mailbox: 0, discovery: 0 });
  }
});

test('Spatial debt first observed during concurrent refresh polling remains held', async () => {
  for (const laterPending of [null, { ok: true, spans: [], requiredTargetIds: [], completion: completedRefresh() }]) {
    const calls = { pending: 0, sync: 0, refresh: 0, sleep: 0, repair: 0, mailbox: 0, discovery: 0 };
    const pending = { ok: true, spans: [{ beforeHead: A, afterHead: B }], requiredTargetIds: [], completion: null };
    const result = await runBattleBridgeSyncAndRefresh({
      paths,
      expectedPaths: paths,
      platform: 'win32',
      nowMs: () => 0,
      sleepFn: async () => { calls.sleep += 1; },
      pendingReader: async () => {
        calls.pending += 1;
        if (calls.pending === 1) return pending;
        if (calls.pending === 2) return { ...pending, spatialAdoptionRequired: true };
        return laterPending;
      },
      adapter: {
        runSync() { calls.sync += 1; return { ok: true, result: noChange(B) }; },
        runRefresh() { calls.refresh += 1; return { ok: true, result: { ok: false, blocker: 'POST_SYNC_REFRESH_ALREADY_RUNNING' } }; },
        runMailboxPulse() { calls.mailbox += 1; return { ok: true }; },
      },
      controlPlaneReconciler() { calls.repair += 1; return { ok: true }; },
      goalDiscoveryHeartbeat: async () => { calls.discovery += 1; return { ok: true }; },
    });
    assert.equal(result.ok, false);
    assert.equal(result.blocker, 'POST_SYNC_REFRESH_ALREADY_RUNNING');
    assert.equal(result.finalVerdict, 'SYNC_AND_REFRESH_BLOCKED');
    assert.deepEqual(calls, { pending: 2, sync: 1, refresh: 1, sleep: 1, repair: 0, mailbox: 0, discovery: 0 });
  }
});

test('malformed refresh debt cannot block a safe source-forward but still blocks runtime completion', async () => {
  let refreshCalls = 0;
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    ...nonWindowsRepairArgs(),
    pendingReader: async () => ({ ok: false, blocker: 'PENDING_POST_SYNC_HEADS_INVALID' }),
    adapter: {
      runSync() { return { ok: true, result: updated(A, B) }; },
      runRefresh() { refreshCalls += 1; },
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'PENDING_POST_SYNC_HEADS_INVALID');
  assert.equal(result.sourceHead, B);
  assert.equal(result.sourceForwardedBeforeRefresh, true);
  assert.equal(result.finalVerdict, 'SYNC_AND_REFRESH_REFRESH_DEBT_BLOCKED');
  assert.equal(refreshCalls, 0);
});

test('unsafe source state still fails closed before any pending refresh execution', async () => {
  let refreshCalls = 0;
  const result = await runBattleBridgeSyncAndRefresh({
    paths,
    expectedPaths: paths,
    ...nonWindowsRepairArgs(),
    pendingReader: async () => ({ ok: true, beforeHead: A, afterHead: B }),
    adapter: {
      runSync() { return { ok: true, result: blocked('BLOCKED_DIRTY_SOURCE', B) }; },
      runRefresh() { refreshCalls += 1; },
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'BLOCKED_DIRTY_SOURCE');
  assert.equal(refreshCalls, 0);
});

test('default transport launches only fixed Node scripts without a shell and uses fixed control-plane and goal-discovery owners', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('./battle-bridge-github-sync-and-refresh.mjs', import.meta.url), 'utf8');
  assert.match(source, /battle-bridge-github-sync-executor\.mjs/);
  assert.match(source, /battle-bridge-post-sync-refresh\.mjs/);
  assert.match(source, /battle-bridge-github-command-mailbox-outbox-guard-v1\.mjs/);
  assert.doesNotMatch(source, /mailboxRunner: path\.resolve\(repoRoot, 'scripts', 'battle-bridge-github-command-mailbox-with-receipt-index\.mjs'\)/);
  assert.match(source, /runMailboxPulse/);
  assert.match(source, /battleBridgeControlPlaneSelfRepairV1\.mjs/);
  assert.match(source, /battle-bridge-goal-discovery-heartbeat\.mjs/);
  assert.match(source, /reconcileBattleBridgeControlPlane/);
  assert.match(source, /runBattleBridgeGoalDiscoveryHeartbeat/);
  assert.match(source, /platform !== 'win32'/);
  assert.match(source, /shell: false/);
  assert.doesNotMatch(source, /reset --hard|git clean|git checkout|git push|Invoke-Expression|cmd\.exe/i);
});

test('fixed Windows sync task and coordinator leave a positive bounded cleanup window', async () => {
  const { readFile } = await import('node:fs/promises');
  const script = await readFile(new URL('./windows/install-battle-bridge-github-sync.ps1', import.meta.url), 'utf8');
  const match = script.match(/-ExecutionTimeLimit \(New-TimeSpan -Minutes (\d+)\)/);
  assert.ok(match, 'scheduled-task outer deadline must remain explicit');
  assert.ok(Number(match[1]) * 60_000 - SYNC_AND_REFRESH_CHILD_BUDGET_MS >= 120_000,
    'the cumulative child budget must preserve two minutes for status/cleanup and other host work');
  assert.equal(SYNC_AND_REFRESH_MIN_REMAINING_MS, 5_000);
});

test('default adapter caps every fixed child and treats a timed-out refresh as failure even with forged success stdout', () => {
  const observed = [];
  const adapter = createFixedSyncAndRefreshAdapter({
    spawnSyncFn: (_node, args, options) => {
      observed.push({ script: args[0], timeout: options.timeout });
      if (args[0] === 'refresh-script') {
        return { status: null, error: { code: 'ETIMEDOUT' },
          stdout: 'POST_SYNC_REFRESH_RESULT=' + JSON.stringify({ ok: true }) };
      }
      return { status: 0, stdout: JSON.stringify({ ok: true, evaluation: { classification: 'SYNC_NO_CHANGE' }, facts: { localHead: B, remoteHead: B } }) };
    },
  });
  const p = { repoRoot: '/canonical/repo', syncExecutor: 'sync-script', refreshCoordinator: 'refresh-script', mailboxRunner: 'mailbox-script' };
  assert.equal(adapter.runSync(p, { timeoutMs: 900_000 }).ok, true);
  assert.equal(adapter.runRefresh({ paths: p, beforeHead: A, afterHead: B, timeoutMs: 900_000 }).blocker, 'POST_SYNC_REFRESH_TIMEOUT');
  adapter.runMailboxPulse(p, { timeoutMs: 900_000 });
  assert.deepEqual(observed.map(x => x.timeout), [
    SYNC_AND_REFRESH_CHILD_TIMEOUTS_MS.sync,
    SYNC_AND_REFRESH_CHILD_TIMEOUTS_MS.refresh,
    SYNC_AND_REFRESH_CHILD_TIMEOUTS_MS.mailbox,
  ]);
  assert.equal(adapter.runSync(p, { timeoutMs: 0 }).blocker, 'SYNC_AND_REFRESH_CHILD_BUDGET_MISSING');
  assert.equal(adapter.runMailboxPulse(p, { timeoutMs: 0 }).blocker, 'SYNC_AND_REFRESH_CHILD_BUDGET_MISSING');
});

// Run the actual source/debt writer and both guarded preflights in a synchronous
// child. Only elapsed transport time is virtual: the fixed adapter's timeout
// still decides whether the completed child can be consumed by its parent.
async function timedEpochSyncFixture(t, elapsedSyncMs) {
  const fx = await productionDebtFixture(t, { startSynced: false });
  const timedPaths = { ...fx.paths, syncExecutor: 'fixture-sync-executor' };
  let clock = 0;
  const calls = [];
  const fixedAdapter = createFixedSyncAndRefreshAdapter({
    spawnSyncFn: (_node, args, options) => {
      assert.deepEqual(args, ['fixture-sync-executor']);
      const child = fx.child('sync', { rotationTransition: true });
      const elapsed = child.result.sourceUpdated ? elapsedSyncMs : 1_000;
      calls.push({ phase: 'sync', timeout: options.timeout, elapsed,
        events: child.result.fixtureRotationEvents });
      clock += elapsed;
      return { status: elapsed > options.timeout ? null : 0,
        ...(elapsed > options.timeout ? { error: { code: 'ETIMEDOUT' } } : {}),
        stdout: JSON.stringify(child.result) };
    },
  });
  const result = await runBattleBridgeSyncAndRefresh({
    paths: timedPaths, expectedPaths: timedPaths, nowMs: () => clock,
    platform: 'linux', ...safeGoalDiscoveryArgs(),
    adapter: {
      runSync: fixedAdapter.runSync,
      runRefresh: ({ beforeHead, afterHead, timeoutMs }) => {
        calls.push({ phase: 'refresh', timeout: timeoutMs });
        clock += 1_000;
        return fx.child('refresh', { beforeHead, afterHead, failUi: false });
      },
    },
  });
  assert.deepEqual(calls[0].events, [
    { kind: 'preflight', expectedHead: B, guardToken: '' },
    { kind: 'lock' },
    { kind: 'preflight', expectedHead: B, guardToken: 'fixture-epoch-token' },
    { kind: 'merge' },
    { kind: 'unlock' },
  ]);
  return { fx, result, calls, clock };
}

test('two guarded epoch preflights can exceed sixty seconds without exceeding the existing child envelope', async t => {
  // Two bounded 70s proof collections plus 5s for the surrounding source reads.
  const { fx, result, calls, clock } = await timedEpochSyncFixture(t, 145_000);
  assert.equal(result.ok, true);
  assert.deepEqual(calls.map(call => call.phase), ['sync', 'refresh', 'sync']);
  assert.equal(calls[0].timeout, 175_000);
  assert.equal(calls[1].timeout, 30_000);
  assert.equal(calls[2].timeout, 29_000);
  assert.equal(clock, 147_000);
  assert.equal(result.refreshes[0].beforeHead, A);
  assert.equal(result.refreshes[0].afterHead, B);
  assert.deepEqual((await readPendingPostSyncRefresh(fx.paths)).spans, []);
});

test('an exhausted epoch sync leaves durable refresh debt for the next scheduled invocation', async t => {
  const { fx, result, calls } = await timedEpochSyncFixture(t, 175_000);
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'SYNC_AND_REFRESH_PARENT_BUDGET_EXHAUSTED');
  assert.equal(result.budgetPhase, 'POST_SYNC');
  assert.deepEqual(calls.map(call => call.phase), ['sync']);
  assert.deepEqual(result.refreshes, []);
  assert.deepEqual(JSON.parse(await readFile(fx.paths.sourceState, 'utf8')), { local: B, remote: B });
  const retained = await readPendingPostSyncRefresh(fx.paths);
  assert.equal(retained.ok, true);
  assert.deepEqual(retained.spans, [{ beforeHead: A, afterHead: B }]);
  const resumed = await fx.invoke(false);
  assert.equal(resumed.ok, true);
  assert.deepEqual(fx.calls, [{ beforeHead: A, afterHead: B }]);
  assert.deepEqual((await readPendingPostSyncRefresh(fx.paths)).spans, []);
});

test('a slow sync does not launch a 15-minute post-sync refresh after the parent budget is exhausted', async () => {
  let clock = 0, refreshCalls = 0, syncCalls = 0;
  const result = await runBattleBridgeSyncAndRefresh({
    paths, expectedPaths: paths, nowMs: () => clock, ...nonWindowsRepairArgs(),
    pendingReader: async () => null,
    adapter: {
      runSync(_paths, { timeoutMs }) {
        syncCalls += 1;
        assert.ok(timeoutMs <= SYNC_AND_REFRESH_CHILD_BUDGET_MS);
        clock = SYNC_AND_REFRESH_CHILD_BUDGET_MS;
        return { ok: true, result: updated() };
      },
      runRefresh() { refreshCalls += 1; throw Error('must not run after budget'); },
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'SYNC_AND_REFRESH_PARENT_BUDGET_EXHAUSTED');
  assert.equal(result.budgetPhase, 'POST_SYNC');
  assert.equal(syncCalls, 1);
  assert.equal(refreshCalls, 0);
});

test('an over-budget goal-discovery callback does not trigger mailbox or maintenance writes or claim READY', async () => {
  let clock = 0, repairCalls = 0, pulseCalls = 0;
  const result = await runBattleBridgeSyncAndRefresh({
    paths, expectedPaths: paths, nowMs: () => clock, platform: 'win32',
    pendingReader: async () => null,
    adapter: {
      runSync() { return { ok: true, result: noChange() }; },
      runMailboxPulse() { pulseCalls += 1; },
      runRefresh() { throw Error('unexpected refresh'); },
    },
    controlPlaneReconciler() { repairCalls += 1; },
    goalDiscoveryHeartbeat: async () => {
      clock = SYNC_AND_REFRESH_CHILD_BUDGET_MS;
      return { ok: true };
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'SYNC_AND_REFRESH_PARENT_BUDGET_EXHAUSTED');
  assert.equal(result.budgetPhase, 'POST_GOAL_DISCOVERY');
  assert.equal(repairCalls, 0);
  assert.equal(pulseCalls, 0);
});

test('actual sync wrapper carries scoped Governor debt through fresh child evidence and requires covering proof', async () => {
  for (const governorProven of [false, true]) {
    const targetId = 'sovereign-commander';
    const debt = pendingPostSyncRefreshDebt([{ beforeHead: A, afterHead: C }], [targetId], '',
      { sovereignRelayRefreshRequired: false, governorRefreshRequired: true });
    const calls = [];
    const result = await runBattleBridgeSyncAndRefresh({ paths, expectedPaths: paths, ...nonWindowsRepairArgs(),
      pendingReader: async () => ({ ok: true, spans: [], requiredTargetIds: [], sovereignRelayRefreshRequired: false }),
      adapter: {
        runSync: () => ({ ok: true, result: { ...noChange(C), facts: { ...noChange(C).facts, pendingRefresh: debt } } }),
        runRefresh: ({ beforeHead, afterHead }) => {
          calls.push({ beforeHead, afterHead });
          const governorProof = { schemaVersion: 'stephanos.post-sync-governor-proof.v1', watchdogSucceeded: true,
  normalOperatorObserved: true, healthy: true, inventoryComplete: true, processCount: 1,
  identityVerified: true, progressVerified: true, currentSourceVerified: true,
  sourceHead: C, sourceHeadMatchesLive: true, sourceSha256: 'a'.repeat(64), blocker: '' };
          return { ok: true, result: { ...completedRefresh(beforeHead, afterHead), classification: 'REFRESH_COMPLETE',
            noRuntimePathCount: 0, targetIds: [targetId], sovereignRelayRefreshRequired: false, governorRefreshRequired: governorProven,
            resultTargets: [{ targetId, ok: true, exactHeadProofOk: true, sourceHead: C, blocker: '',
              ...(governorProven ? { governorProof } : {}) }] } };
        },
      } });
    assert.equal(result.ok, governorProven);
    assert.deepEqual(calls, [{ beforeHead: A, afterHead: C }]);
    if (!governorProven) assert.equal(result.blocker, 'PENDING_POST_SYNC_COMPLETION_COVERAGE_UNPROVEN');
  }
});

test('concurrent waiter cannot settle a source-only reader marker discovered by the canonical reader', async t => {
  const root = await mkdtemp(join(tmpdir(), 'reader-obligation-fixture-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixturePaths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
  await mkdir(fixturePaths.repoRoot); await mkdir(join(fixturePaths.workspaceRoot, 'status'), { recursive: true });
  const syncPath = join(fixturePaths.workspaceRoot, 'status', 'battle-bridge-github-sync-current.json');
  const refreshPath = join(fixturePaths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json');
  await writeFile(syncPath, JSON.stringify({ schemaVersion: 'shared-agent-workspace-record.v1',
    kind: 'stephanos.shared_workspace.status', statusId: 'battle-bridge-github-sync-current',
    classification: 'SYNC_NO_CHANGE', localHeadBefore: B, remoteHeadObserved: B, pendingRefresh: null }));
  await writeFile(refreshPath, JSON.stringify({ ...completedRefresh(), schemaVersion: 'shared-agent-workspace-record.v1',
    kind: 'stephanos.shared_workspace.status', statusId: 'post-sync-runtime-refresh-current',
    readerSourceInstall: { state: 'SOURCE_ONLY', liveVerified: false } }));
  const before = await readFile(refreshPath);
  const held = await readPendingPostSyncRefresh(fixturePaths);
  assert.equal(held.ok, false); assert.equal(held.blocker, 'PENDING_POST_SYNC_READER_OBLIGATION_UNQUALIFIED');
  const calls = { pending: 0, sync: 0, refresh: 0, sleep: 0, repair: 0, mailbox: 0, discovery: 0 };
  const result = await runBattleBridgeSyncAndRefresh({ paths: fixturePaths, expectedPaths: fixturePaths,
    platform: 'win32', nowMs: () => 0, sleepFn: async () => { calls.sleep++; },
    pendingReader: async () => ++calls.pending === 1
      ? { ok: true, spans: [{ beforeHead: A, afterHead: B }], requiredTargetIds: [], completion: null }
      : readPendingPostSyncRefresh(fixturePaths),
    adapter: {
      runSync() { calls.sync++; return { ok: true, result: noChange(B) }; },
      runRefresh() { calls.refresh++; return { ok: true, result: { ok: false, blocker: 'POST_SYNC_REFRESH_ALREADY_RUNNING' } }; },
      runMailboxPulse() { calls.mailbox++; return { ok: true }; },
    },
    controlPlaneReconciler() { calls.repair++; return { ok: true }; },
    goalDiscoveryHeartbeat: async () => { calls.discovery++; return { ok: true }; },
  });
  assert.equal(result.ok, false); assert.equal(result.blocker, held.blocker);
  assert.equal(calls.sync, 1); assert.equal(calls.refresh, 1); assert.equal(calls.pending, 2);
  assert.equal(calls.repair + calls.mailbox + calls.discovery, 0);
  assert.deepEqual(await readFile(refreshPath), before);
});
