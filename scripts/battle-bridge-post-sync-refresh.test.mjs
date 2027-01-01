import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile, symlink } from 'node:fs/promises';
import { readFileSync, realpathSync, constants as fsConstants } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import {
  createFixedPostSyncRuntimeAdapter,
  readBoundedWatchdogSource,
  projectControlPlaneFailureBlocker,
  runBattleBridgePostSyncRefresh,
} from './battle-bridge-post-sync-refresh.mjs';
import { buildBattleBridgeOutboundBeacon } from './battle-bridge-outbound-health-beacon.mjs';

const source = await readFile(new URL('./battle-bridge-post-sync-refresh.mjs', import.meta.url), 'utf8');

function currentResident(afterHead) {
  return { residentIdentityProven: true, residentPid: 222, residentHead: afterHead, afterProcessCount: 1,
    beforeProcessCount: 1, startedPid: 0, startRequested: false, previousOwnerRetired: false,
    handoffTarget: '', handoffCompleted: false, handoffDisposition: 'NO_HANDOFF_PROOF' };
}

function fixedRelayRefreshFixture(afterHead, { receipt = {}, exitStatus = 0, error, signal } = {}) {
  const calls = [];
  const owner = { schemaVersion: 'stephanos.sovereign-commander-watchdog.v1', taskName: 'Stephanos Sovereign Commander',
    daemonHealthy: true, healthyAfter: true, requiredCapabilityVersion: '2026-10-18-island-action-contract-v6',
    capabilityVersionAfter: '2026-10-18-island-action-contract-v6', vendorMeterRequired: false,
    externalSaasRelayRequired: false, arbitraryShellAllowed: false, pcRestartAllowed: false,
    visiblePowerShellRequired: false, blocker: '', relayDaemonHealthy: true, relayDaemonSourceHead: afterHead,
    relayDaemonSourceHeadMatchesLive: true, relayDaemonProcessCount: 1, relayDaemonHeartbeatAgeSeconds: 2,
    relayDaemonBlocker: '', ...currentResident(afterHead), ...receipt };
  const adapter = createFixedPostSyncRuntimeAdapter({ spawnSyncFn: (command, args) => {
    calls.push({ command, args });
    if (String(command).toLowerCase().includes('powershell')) {
      assert.equal(args[args.indexOf('-RequireCapabilityVersion') + 1], '2026-10-18-island-action-contract-v6');
      return { status: exitStatus, error, signal, stdout: JSON.stringify(owner), stderr: '' };
    }
    assert.deepEqual(args, ['rev-parse', 'HEAD']);
    return { status: 0, stdout: afterHead + '\n', stderr: '' };
  } });
  return { adapter, calls };
}

test('early Commander transition denial is retained without granting source or runtime proof', () => {
  const afterHead = 'b'.repeat(40);
  const receipt = { schemaVersion: 'stephanos.sovereign-commander-watchdog.v1', taskName: 'Stephanos Sovereign Commander',
    healthy: false, daemonHealthy: false, handoffCompleted: false, handoffDisposition: 'NO_HANDOFF_PROOF',
    blocker: 'SOVEREIGN_COMMANDER_TRANSITION_BUSY', runtimeActivationGranted: false, sourceMutationAllowed: false,
    arbitraryShellAllowed: false, pcRestartAllowed: false, finalVerdict: 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED' };
  const adapter = createFixedPostSyncRuntimeAdapter({ spawnSyncFn: command => String(command).toLowerCase().includes('powershell')
    ? { status: 2, stdout: JSON.stringify(receipt), stderr: '' } : { status: 0, stdout: afterHead, stderr: '' } });
  const observed = adapter.refreshSovereignCommander({ afterHead, paths: { repoRoot: 'C:/fixture/repo' } });
  assert.equal(observed.blocker, receipt.blocker);
  assert.equal(observed.watchdogExitStatus, 2);
  for (const key of ['ok', 'exactHeadProofOk', 'freshProcessLoaded', 'handoffCompleted']) assert.equal(observed[key], false);
});

test('fixed Commander adapter requires resident identity and never infers a prior retirement from ordinary health', () => {
  const afterHead = 'b'.repeat(40), paths = { repoRoot: 'C:/fixture/repo' };
  const observe = receipt => fixedRelayRefreshFixture(afterHead, { receipt }).adapter.refreshSovereignCommander({ afterHead, paths });
  const verified = { handoffCompleted: true, previousOwnerRetired: true, handoffTarget: afterHead,
    handoffDisposition: 'VERIFIED_THIS_INVOCATION', startRequested: true, startedPid: 222 };
  assert.equal(observe(verified).handoffCompleted, true);
  assert.equal(observe(verified).ok, true);
  for (const receipt of [{ ...verified, handoffTarget: 'c'.repeat(40) }, { ...verified, startedPid: 111 },
    { ...verified, handoffDisposition: 'RETIRED_WITHOUT_SUCCESSOR_PROOF' },
    { ...verified, previousOwnerRetired: false }, { residentIdentityProven: false }, { residentHead: 'a'.repeat(40) },
    { residentPid: '222' }, { afterProcessCount: 2 }, { handoffDisposition: 'PRIVATE_SECRET' },
    { handoffDisposition: 'RETIREMENT_UNPROVEN' }]) {
    const failed = observe(receipt);
    assert.equal(failed.ok, false);
    assert.equal(failed.exactHeadProofOk, false);
    assert.equal(failed.freshProcessLoaded, false);
    assert.equal(failed.handoffCompleted, false);
    assert.doesNotMatch(JSON.stringify(failed), /PRIVATE_SECRET/);
  }
  for (const current of [observe({ beforeProcessCount: 0, startRequested: true, startedPid: 222 }), observe({})]) {
    assert.equal(current.ok, true);
    assert.equal(current.handoffCompleted, false);
    assert.equal(current.handoffDisposition, 'NO_HANDOFF_PROOF');
  }
});

test('Commander requires the requested capability and a closed child outcome even with coherent healthy stdout', () => {
  const afterHead = 'b'.repeat(40), paths = { repoRoot: 'C:/fixture/repo' };
  const verified = { handoffCompleted: true, previousOwnerRetired: true, handoffTarget: afterHead,
    handoffDisposition: 'VERIFIED_THIS_INVOCATION', startRequested: true, startedPid: 222 };
  const invalid = [
    ...[2, 99, null, '0', '3', -1, 3.5].map(exitStatus => ({ exitStatus })),
    { error: { code: 'EIO' } }, { error: new Error('no code') }, { signal: 'SIGTERM' },
    { error: { code: 'ETIMEDOUT' }, exitStatus: null }, { error: { code: 'ENOBUFS' }, exitStatus: 3 },
    { receipt: { requiredCapabilityVersion: 'other' } }, { receipt: { capabilityVersionAfter: 'other' } },
    ...['2026-10-02-mailbox-rollover-v2', 'other', ' 2026-10-18-island-action-contract-v6 ',
      ['2026-10-18-island-action-contract-v6']].map(version => ({
      receipt: { requiredCapabilityVersion: version, capabilityVersionAfter: version },
    })),
  ];
  for (const identity of [{}, verified]) {
    for (const requireSovereignRelayProof of [false, true]) {
      for (const mutation of invalid) {
        const { adapter } = fixedRelayRefreshFixture(afterHead,
          { ...mutation, receipt: { ...identity, ...mutation.receipt } });
        const result = adapter.refreshSovereignCommander({ afterHead, paths, requireSovereignRelayProof });
        assert.equal(result.blocker, 'SOVEREIGN_COMMANDER_REFRESH_PROOF_INVALID', JSON.stringify(mutation));
        for (const key of ['ok', 'exactHeadProofOk', 'freshProcessLoaded', 'handoffCompleted']) assert.equal(result[key], false);
        assert.equal(result.sovereignRelayProof, null);
        assert.equal(result.governorProof, null);
      }
      for (const exitStatus of [0, 3, 4, 5]) {
        const { adapter } = fixedRelayRefreshFixture(afterHead, { exitStatus, receipt: identity });
        const result = adapter.refreshSovereignCommander({ afterHead, paths, requireSovereignRelayProof });
        assert.equal(result.ok, true);
        assert.equal(result.exactHeadProofOk, true);
        assert.equal(result.freshProcessLoaded, true);
        assert.equal(result.handoffCompleted, identity === verified);
      }
    }
  }
});

test('actual fixed adapter refuses missing failed stale ambiguous or unsuccessful relay receipts only when required', () => {
  const afterHead = 'b'.repeat(40), paths = { repoRoot: 'C:/fixture/repo' };
  const invalid = [
    { receipt: { relayDaemonHealthy: false, relayDaemonSourceHead: 'a'.repeat(40), relayDaemonSourceHeadMatchesLive: false,
      relayDaemonBlocker: 'SOVEREIGN_RELAY_DAEMON_STALE_RECYCLE_FAILED' } },
    { receipt: { relayDaemonHealthy: undefined } },
    { receipt: { relayDaemonSourceHead: 'a'.repeat(40) } },
    { receipt: { relayDaemonSourceHeadMatchesLive: false } },
    { receipt: { relayDaemonProcessCount: 0 } }, { receipt: { relayDaemonProcessCount: 2 } },
    { receipt: { relayDaemonProcessCount: '1' } },
    { receipt: { relayDaemonHeartbeatAgeSeconds: -1 } }, { receipt: { relayDaemonHeartbeatAgeSeconds: 31 } },
    { receipt: { relayDaemonHeartbeatAgeSeconds: '2' } },
    { receipt: { relayDaemonBlocker: 'PRIVATE_ARBITRARY_FAILURE' } },
  ];
  for (const mutation of invalid) {
    const fx = fixedRelayRefreshFixture(afterHead, mutation);
    const denied = fx.adapter.refreshSovereignCommander({ afterHead, paths, requireSovereignRelayProof: true });
    assert.equal(denied.ok, false);
    assert.equal(denied.blocker, 'SOVEREIGN_RELAY_REFRESH_PROOF_UNPROVEN');
    assert.equal(denied.freshProcessLoaded, false);
    assert.equal(denied.sovereignRelayProof, null);
    assert.equal(fx.calls.length, 2, 'Only the existing watchdog and bounded current-head read are invoked');
    assert.doesNotMatch(JSON.stringify(denied), /PRIVATE_/);
    const unrelated = fx.adapter.refreshSovereignCommander({ afterHead, paths });
    assert.equal(unrelated.ok, true, 'Unrelated Commander behavior retains its original optional-relay contract');
  }
  const valid = fixedRelayRefreshFixture(afterHead).adapter.refreshSovereignCommander({ afterHead, paths, requireSovereignRelayProof: true });
  assert.equal(valid.ok, true);
  assert.equal(valid.sovereignRelayProof.sourceHead, afterHead);
  assert.equal(valid.sovereignRelayProof.processCount, 1);
  assert.equal(Object.hasOwn(valid, 'loadedSourceBytesProven'), false);
});

test('original refresh owner migrates legacy completion and rejects generic checkpoint before actual relay proof', async t => {
  const root = await mkdtemp(join(tmpdir(), 'post-sync-relay-proof-recovery-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const paths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
  await mkdir(paths.repoRoot);
  const beforeHead = 'a'.repeat(40), afterHead = 'b'.repeat(40);
  const success = () => ({ ok: true, exactHeadProofOk: true, sourceHead: afterHead });
  const base = { inspectHeads: success, isAncestor: (before, after) => ({ ok: true, ancestor: before <= after }),
    changedPaths: () => ({ ok: true, paths: ['scripts/sovereign-commander-http.mjs'] }),
    refreshSovereignCommander: success, reconcileControlPlane: success };
  const first = await runBattleBridgePostSyncRefresh({ paths, expectedPaths: paths, beforeHead, afterHead, adapter: base });
  assert.equal(first.ok, true);
  const statusPath = join(paths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json');
  const completePath = join(paths.workspaceRoot, 'receipts', 'post-sync-runtime-refresh', afterHead + '-complete.json');
  const historicalComplete = await readFile(completePath, 'utf8');
  const legacy = JSON.parse(await readFile(statusPath, 'utf8'));
  delete legacy.sovereignRelayRefreshRequired;
  delete legacy.resultTargets[0].sovereignRelayProof;
  await writeFile(statusPath, JSON.stringify(legacy));
  const failed = fixedRelayRefreshFixture(afterHead, { receipt: { relayDaemonHealthy: false } });
  const denied = await runBattleBridgePostSyncRefresh({ paths, expectedPaths: paths, beforeHead, afterHead,
    adapter: { ...base, ...failed.adapter, inspectHeads: success, isAncestor: base.isAncestor,
      changedPaths: () => ({ ok: true, paths: ['scripts/control-tower-build-consumer-v1.mjs'] }), reconcileControlPlane: success } });
  assert.equal(denied.ok, false);
  assert.equal(denied.blocker, 'SOVEREIGN_RELAY_REFRESH_PROOF_UNPROVEN');
  assert.equal(denied.retainedCompletionReused, undefined);
  assert.equal(failed.calls.length, 2);
  assert.equal(await readFile(completePath, 'utf8'), historicalComplete);
  const checkpoint = JSON.parse(await readFile(statusPath, 'utf8'));
  assert.equal(checkpoint.sovereignRelayRefreshRequired, true);
  checkpoint.phase = 'checkpoint-1'; checkpoint.classification = 'REFRESH_READY'; checkpoint.blocker = '';
  checkpoint.resultTargets = [{ targetId: 'sovereign-commander', ...success(), blocker: '' }];
  await writeFile(statusPath, JSON.stringify(checkpoint));
  const valid = fixedRelayRefreshFixture(afterHead);
  const repaired = await runBattleBridgePostSyncRefresh({ paths, expectedPaths: paths, beforeHead, afterHead,
    adapter: { ...base, inspectHeads: success,
      // A net revert retains the obligation even when no changed runtime path remains.
      changedPaths: () => ({ ok: true, paths: ['docs/reverted-control-source.md'] }),
      refreshSovereignCommander: input => {
        const plan = JSON.parse(readFileSync(statusPath, 'utf8'));
        assert.deepEqual(plan.resultTargets, [], 'Unproven HTTP-only checkpoint must not become resumable');
        assert.equal(input.requireSovereignRelayProof, true);
        return valid.adapter.refreshSovereignCommander(input);
      } } });
  assert.equal(repaired.ok, true);
  assert.equal(valid.calls.length, 2);
  assert.equal(repaired.sovereignRelayRefreshRequired, true);
  assert.equal(repaired.resultTargets[0].sovereignRelayProof.sourceHead, afterHead);
  const reused = await runBattleBridgePostSyncRefresh({ paths, expectedPaths: paths, beforeHead, afterHead,
    adapter: { ...base, refreshSovereignCommander: () => assert.fail('Paid relay proof must not replay the owner') } });
  assert.equal(reused.ok, true);
  assert.equal(reused.retainedCompletionReused, true);
});

test('target failure remains observable while the same-head retry publishes its next plan', async t => {
  const root = await mkdtemp(join(tmpdir(), 'post-sync-target-outcome-continuity-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const paths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
  await mkdir(paths.repoRoot);
  const beforeHead = 'a'.repeat(40), afterHead = 'b'.repeat(40);
  const targetId = 'sovereign-commander';
  const blocker = 'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN';
  const statusPath = join(paths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json');
  const blockedPath = join(paths.workspaceRoot, 'receipts', 'post-sync-runtime-refresh', `${afterHead}-blocked.json`);
  const success = () => ({ ok: true, sourceHead: afterHead, exactHeadProofOk: true });
  const adapter = {
    inspectHeads: success,
    isAncestor: () => ({ ok: true, ancestor: true }),
    changedPaths: () => ({ ok: true, paths: ['main.js', 'scripts/sovereign-commander-http.mjs'] }),
    refreshUi: success,
    refreshSovereignCommander: () => ({ ok: false, sourceHead: afterHead, exactHeadProofOk: true, blocker }),
    reconcileControlPlane: () => { throw new Error('Target failure must not reach reconciliation'); },
  };
  const first = await runBattleBridgePostSyncRefresh({ beforeHead, afterHead, paths, expectedPaths: paths, adapter });
  assert.equal(first.blocker, blocker);
  assert.equal(first.resultTargets.find(row => row.targetId === targetId).ok, false);
  const originalBlockedReceipt = await readFile(blockedPath, 'utf8');
  let retryPlan, retryBeacon, blockedReceiptDuringRetry;
  await runBattleBridgePostSyncRefresh({ beforeHead, afterHead, paths, expectedPaths: paths, adapter: {
    ...adapter,
    refreshUi: () => { throw new Error('The previous exact UI success must be resumed'); },
    refreshSovereignCommander: async () => {
      retryPlan = JSON.parse(await readFile(statusPath, 'utf8'));
      blockedReceiptDuringRetry = await readFile(blockedPath, 'utf8');
      retryBeacon = buildBattleBridgeOutboundBeacon({ sourceHead: afterHead,
        statusRecords: { postSyncRefresh: retryPlan }, now: new Date() });
      return { ok: false, sourceHead: afterHead, exactHeadProofOk: true, blocker };
    },
  } });
  const runtime = retryBeacon.surfaces.find(surface => surface.id === 'postSyncRefresh').runtimeRefresh;
  t.diagnostic(JSON.stringify({ firstClassification: first.classification, firstFailedTarget: first.resultTargets.find(row => row.targetId === targetId),
    retryClassification: retryPlan.classification, retryResultTargets: retryPlan.resultTargets,
    blockedReceiptRetainedDuringRetry: blockedReceiptDuringRetry === originalBlockedReceipt,
    currentStatusRetainsFailure: JSON.stringify(retryPlan).includes(blocker), publicBeaconRetainsFailure: JSON.stringify(runtime).includes(blocker) }));
  assert.equal(blockedReceiptDuringRetry, originalBlockedReceipt);
  assert.equal(retryPlan.classification, 'REFRESH_READY');
  assert.equal(retryPlan.resultTargets.some(row => row.targetId === targetId), false);
  assert.ok(JSON.stringify(runtime).includes(blocker), 'The current beacon must retain the previous observed target denial while the retry is unresolved');
  assert.deepEqual(retryPlan.targetFailureHistory, JSON.parse(originalBlockedReceipt).targetFailureHistory);
  assert.equal(runtime.targetFailureHistory.expectedSourceHead, afterHead);
  assert.equal(runtime.targetFailureHistory.sourceHeadMatchesExpected, true);
  assert.equal(runtime.targetFailureHistory.historical, true);
  const retriedFailure = JSON.parse(await readFile(statusPath, 'utf8')).targetFailureHistory;
  let thirdPlan;
  const completed = await runBattleBridgePostSyncRefresh({ beforeHead, afterHead, paths, expectedPaths: paths, adapter: {
    ...adapter,
    refreshUi: () => { throw new Error('A diagnostic history must not replay proven work'); },
    refreshSovereignCommander: async () => {
      thirdPlan = JSON.parse(await readFile(statusPath, 'utf8'));
      return success();
    },
    reconcileControlPlane: success,
  } });
  assert.deepEqual(thirdPlan.targetFailureHistory, retriedFailure);
  assert.equal(completed.ok, true);
  assert.deepEqual(completed.targetFailureHistory.failures, []);
});

test('retry success checkpoint preserves another target refusal and its original time and head', async t => {
  const root = await mkdtemp(join(tmpdir(), 'post-sync-target-checkpoint-history-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const paths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
  await mkdir(paths.repoRoot);
  const beforeHead = 'a'.repeat(40), afterHead = 'b'.repeat(40);
  const statusPath = join(paths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json');
  const success = () => ({ ok: true, sourceHead: afterHead, exactHeadProofOk: true });
  const refusal = () => ({ ok: false, sourceHead: afterHead, exactHeadProofOk: false,
    blocker: 'SOVEREIGN_COMMANDER_NORMAL_OPERATOR_REQUIRED' });
  const adapter = { inspectHeads: success, isAncestor: () => ({ ok: true, ancestor: true }),
    changedPaths: () => ({ ok: true, paths: ['main.js', 'scripts/sovereign-commander-http.mjs'] }),
    refreshUi: success, refreshSovereignCommander: refusal, reconcileControlPlane: success };
  await runBattleBridgePostSyncRefresh({ beforeHead, afterHead, paths, expectedPaths: paths, adapter });
  const previous = JSON.parse(await readFile(statusPath, 'utf8'));
  const originalHistory = previous.targetFailureHistory;
  // Absence of a usable earlier success requires re-observation, never a skip
  // authorized by diagnostic history. The canonical debt parser admits this
  // incomplete result set and still requires both selected targets.
  previous.resultTargets = previous.resultTargets.filter(row => row.targetId === 'sovereign-commander');
  await writeFile(statusPath, JSON.stringify(previous));
  let plan, checkpoint;
  const result = await runBattleBridgePostSyncRefresh({ beforeHead, afterHead, paths, expectedPaths: paths, adapter: {
    ...adapter,
    refreshUi: async () => { plan = JSON.parse(await readFile(statusPath, 'utf8')); return success(); },
    refreshSovereignCommander: async () => { checkpoint = JSON.parse(await readFile(statusPath, 'utf8')); return refusal(); },
  } });
  assert.equal(result.ok, false);
  assert.deepEqual(plan.targetFailureHistory, originalHistory);
  assert.deepEqual(checkpoint.targetFailureHistory, originalHistory);
  assert.equal(checkpoint.classification, 'REFRESH_READY');
  assert.equal(checkpoint.phase, 'checkpoint-1');
  assert.deepEqual(checkpoint.resultTargets.map(row => row.targetId), ['stephanos-ui-4173']);
  const beacon = buildBattleBridgeOutboundBeacon({ sourceHead: afterHead,
    statusRecords: { postSyncRefresh: checkpoint }, now: new Date() });
  const historical = beacon.surfaces.find(row => row.id === 'postSyncRefresh').runtimeRefresh.targetFailureHistory;
  assert.equal(historical.failures[0].observedAtUtc, originalHistory.failures[0].observedAtUtc);
  assert.equal(historical.expectedSourceHead, originalHistory.expectedSourceHead);
});

test('legacy target refusal uses its validated original status timestamp during retry', async t => {
  const fx = await retainedRefreshFixture(t);
  const original = JSON.parse(await readFile(fx.statusPath, 'utf8'));
  delete original.targetFailureHistory;
  await writeFile(fx.statusPath, JSON.stringify(original));
  let plan;
  const result = await runBattleBridgePostSyncRefresh({ beforeHead: fx.A, afterHead: fx.B, paths: fx.paths, expectedPaths: fx.paths,
    adapter: fx.adapter(fx.B, ['main.js', 'scripts/mission-orchestrator-worker.mjs'], {
      restartApprovedTarget: async () => {
        plan = JSON.parse(await readFile(fx.statusPath, 'utf8'));
        return { ok: true, exactHeadProofOk: true, sourceHead: fx.B };
      },
    }) });
  assert.equal(plan.targetFailureHistory.failures[0].observedAtUtc, original.timestampUtc);
  assert.equal(plan.targetFailureHistory.expectedSourceHead, fx.B);
  assert.equal(plan.targetFailureHistory.failures[0].blocker, 'REFRESH_TARGET_PROOF_FAILED');
  assert.equal(result.ok, true);
  assert.deepEqual(result.targetFailureHistory.failures, []);
});

test('real checkpoint write failure preserves proven target success and creates no native refusal', async t => {
  const root = await mkdtemp(join(tmpdir(), 'post-sync-checkpoint-write-failure-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const paths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
  await mkdir(paths.repoRoot);
  const beforeHead = 'a'.repeat(40), afterHead = 'b'.repeat(40);
  const success = () => ({ ok: true, sourceHead: afterHead, exactHeadProofOk: true });
  const adapter = { inspectHeads: success, isAncestor: () => ({ ok: true, ancestor: true }),
    changedPaths: () => ({ ok: true, paths: ['main.js'] }),
    refreshUi: () => ({ ok: false, sourceHead: afterHead, exactHeadProofOk: false }),
    reconcileControlPlane: () => { throw new Error('Publication failure must hold before reconciliation'); } };
  const first = await runBattleBridgePostSyncRefresh({ beforeHead, afterHead, paths, expectedPaths: paths, adapter });
  assert.equal(first.targetFailureHistory.failures.length, 1);
  await mkdir(join(paths.workspaceRoot, 'receipts', 'post-sync-runtime-refresh', `${afterHead}-checkpoint-1.json`));
  const result = await runBattleBridgePostSyncRefresh({ beforeHead, afterHead, paths, expectedPaths: paths,
    adapter: { ...adapter, refreshUi: success } });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'REFRESH_CHECKPOINT_PUBLICATION_FAILED:stephanos-ui-4173');
  assert.equal(result.resultTargets[0].ok, true);
  assert.deepEqual(result.targetFailureHistory.failures, []);
  const status = JSON.parse(await readFile(join(paths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json'), 'utf8'));
  assert.equal(status.phase, 'blocked');
  assert.equal(status.classification, 'BLOCKED_REFRESH_FAILED');
  assert.equal(status.blocker, result.blocker);
});

async function retainedRefreshFixture(t, { complete = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'post-sync-retained-debt-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const paths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
  await mkdir(paths.repoRoot);
  const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40), D = 'd'.repeat(40);
  const calls = [];
  const adapter = (head, changedPaths, options = {}) => ({
    inspectHeads: () => ({ ok: true, exactHeadProofOk: true, sourceHead: head }),
    isAncestor: (before, after) => ({ ok: true, ancestor: before <= after }),
    changedPaths: input => { calls.push({ kind: 'diff', beforeHead: input.beforeHead, afterHead: input.afterHead }); return { ok: true, paths: changedPaths }; },
    refreshUi: () => { calls.push({ kind: 'ui' }); return { ok: true, exactHeadProofOk: true, sourceHead: head }; },
    restartApprovedTarget: () => { calls.push({ kind: 'worker' }); return { ok: complete, exactHeadProofOk: complete, sourceHead: head, blocker: complete ? '' : 'FIXTURE_WORKER_HELD' }; },
    reconcileControlPlane: () => ({ ok: true, exactHeadProofOk: true, sourceHead: head }),
    ...options,
  });
  const initial = await runBattleBridgePostSyncRefresh({ paths, expectedPaths: paths, beforeHead: A, afterHead: B,
    adapter: adapter(B, ['main.js', 'scripts/mission-orchestrator-worker.mjs']) });
  assert.equal(initial.ok, complete);
  calls.length = 0;
  const statusPath = join(paths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json');
  return { paths, A, B, C, D, adapter, calls, statusPath };
}

test('a reverted or missing retained target holds before replacing the original failed report', async t => {
  const fx = await retainedRefreshFixture(t);
  const before = await readFile(fx.statusPath);
  // UI was proven, worker was not. Both original selected targets remain due.
  const result = await runBattleBridgePostSyncRefresh({ paths: fx.paths, expectedPaths: fx.paths, beforeHead: fx.B, afterHead: fx.C,
    adapter: fx.adapter(fx.C, ['main.js']) });
  assert.equal(result.blocker, 'POST_SYNC_RETAINED_TARGET_COVERAGE_UNPROVEN');
  assert.deepEqual(fx.calls, [{ kind: 'diff', beforeHead: fx.A, afterHead: fx.C }]);
  assert.deepEqual(await readFile(fx.statusPath), before);
});

test('unrelated, future or malformed retained refresh reports hold without replacing evidence', async t => {
  for (const scenario of ['unrelated', 'future', 'malformed']) {
    const fx = await retainedRefreshFixture(t);
    let adapter = fx.adapter(fx.C, ['main.js', 'scripts/mission-orchestrator-worker.mjs']);
    if (scenario === 'unrelated') adapter.isAncestor = () => ({ ok: true, ancestor: false });
    if (scenario === 'future') {
      const record = JSON.parse(await readFile(fx.statusPath, 'utf8')); record.afterHead = fx.D;
      await writeFile(fx.statusPath, JSON.stringify(record));
    }
    if (scenario === 'malformed') {
      const record = JSON.parse(await readFile(fx.statusPath, 'utf8')); delete record.classification;
      await writeFile(fx.statusPath, JSON.stringify(record));
    }
    const before = await readFile(fx.statusPath);
    const result = await runBattleBridgePostSyncRefresh({ paths: fx.paths, expectedPaths: fx.paths, beforeHead: fx.B, afterHead: fx.C, adapter });
    assert.equal(result.ok, false, scenario);
    assert.match(result.blocker, /^PENDING_POST_SYNC_/);
    assert.deepEqual(fx.calls, [], scenario);
    assert.deepEqual(await readFile(fx.statusPath), before, scenario);
  }
});

test('exact covered completed receipt is reused without replaying its native target handlers', async t => {
  const fx = await retainedRefreshFixture(t, { complete: true });
  const before = await readFile(fx.statusPath);
  const result = await runBattleBridgePostSyncRefresh({ paths: fx.paths, expectedPaths: fx.paths, beforeHead: fx.A, afterHead: fx.B,
    adapter: fx.adapter(fx.B, ['main.js', 'scripts/mission-orchestrator-worker.mjs']) });
  assert.equal(result.ok, true);
  assert.equal(result.retainedCompletionReused, true);
  assert.deepEqual(fx.calls, []);
  assert.deepEqual(await readFile(fx.statusPath), before);
});

test('fresh child uses the new delta after old completion so an intermediate UI revert cannot disappear', async t => {
  const fx = await retainedRefreshFixture(t, { complete: true });
  await writeFile(join(fx.paths.workspaceRoot, 'status', 'battle-bridge-github-sync-current.json'), JSON.stringify({
    schemaVersion: 'shared-agent-workspace-record.v1', kind: 'stephanos.shared_workspace.status', statusId: 'battle-bridge-github-sync-current',
    classification: 'BLOCKED_POST_SYNC_REFRESH_REQUIRED', localHeadBefore: fx.A, localHeadAfter: fx.B,
  }));
  const result = await runBattleBridgePostSyncRefresh({ paths: fx.paths, expectedPaths: fx.paths, beforeHead: fx.B, afterHead: fx.C,
    adapter: fx.adapter(fx.C, ['main.js']) });
  assert.equal(result.ok, true);
  assert.equal(result.beforeHead, fx.B);
  assert.deepEqual(fx.calls, [{ kind: 'diff', beforeHead: fx.B, afterHead: fx.C }, { kind: 'ui' }]);
});

test('fixed refresh ancestry is bounded, primitive-only and never treats probe errors as ancestry', () => {
  const A = 'a'.repeat(40), B = 'b'.repeat(40), calls = [];
  const adapter = createFixedPostSyncRuntimeAdapter({ spawnSyncFn: (command, args, options) => { calls.push({ command, args, options }); return { status: 0, error: { code: 'ETIMEDOUT' }, stdout: '', stderr: '' }; } });
  assert.equal(adapter.isAncestor(A, B, '/fixture').ok, false);
  for (const value of [[A], A.toUpperCase(), ` ${A}`, 'main']) assert.equal(adapter.isAncestor(value, B, '/fixture').ok, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.shell, false);
  assert.ok(calls[0].options.timeout <= 1000);
  assert.equal(calls[0].options.maxBuffer, 64 * 1024);
});

test('fresh coordinator compares immutable heads through fixed shell-free git argv', () => {
  assert.match(source, /merge-base', '--is-ancestor'/);
  assert.match(source, /diff', '--name-status', '--find-renames', '--diff-filter=ACDMRT'/);
  assert.match(source, /shell: false/);
  assert.doesNotMatch(source, /reset --hard|git clean|git checkout|git push|Invoke-Expression/);
});

test('runtime adapters are fixed to UI backend worker mailbox Sovereign Commander natural reload and bounded control-plane repair', () => {
  assert.match(source, /refreshStephanosUi4173/);
  assert.match(source, /restart-approved-stephanos-runtime\.ps1/);
  assert.match(source, /target: 'backend'/);
  assert.match(source, /target: 'mission-worker'/);
  assert.match(source, /install-battle-bridge-github-command-mailbox\.ps1/);
  assert.match(source, /restartGitHubMailbox/);
  assert.match(source, /refreshSovereignCommander/);
  assert.match(source, /run-sovereign-commander-hidden\.ps1/);
  assert.match(source, /requiredCapabilityVersion/);
  assert.match(source, /capabilityVersionAfter/);
  assert.match(source, /'-StartNow'/);
  assert.match(source, /confirmNaturalReload/);
  assert.match(source, /reconcileBattleBridgeControlPlane/);
  assert.doesNotMatch(source, /reconcile-battle-bridge-control-plane\.ps1/);
  assert.doesNotMatch(source, /WAKE_BATTLE_BRIDGE_RECOVERY_MESH/);
  assert.match(source, /refreshUiFn\(\{ expectedHead: afterHead \}\)/);
});

test('mailbox restart proof accepts no-stale-instance and requires successful attempted quiesce', () => {
  const afterHead = 'e'.repeat(40);
  const calls = [];
  const mailboxPayloads = [
    {
      installed: true,
      startedNow: true,
      quiesceAttempted: false,
      staleRunningInstanceQuiesced: false,
    },
    {
      installed: true,
      startedNow: true,
      quiesceAttempted: true,
      staleRunningInstanceQuiesced: true,
    },
    {
      installed: true,
      startedNow: true,
      quiesceAttempted: true,
      staleRunningInstanceQuiesced: false,
    },
  ];
  let mailboxCall = 0;
  const spawnSyncFn = (command, args) => {
    calls.push({ command, args });
    if (String(command).toLowerCase().includes('powershell')) {
      const payload = mailboxPayloads[Math.min(mailboxCall, mailboxPayloads.length - 1)];
      mailboxCall += 1;
      return { status: 0, stdout: JSON.stringify(payload), stderr: '' };
    }
    if (args[0] === 'rev-parse' && args[1] === 'HEAD') {
      return { status: 0, stdout: afterHead + '\n', stderr: '' };
    }
    return { status: 1, stdout: '', stderr: 'unexpected' };
  };
  const adapter = createFixedPostSyncRuntimeAdapter({ spawnSyncFn });
  const paths = {
    repoRoot: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os',
    mailboxInstaller: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os\\scripts\\windows\\install-battle-bridge-github-command-mailbox.ps1',
  };
  const noStale = adapter.restartGitHubMailbox({ afterHead, paths });
  assert.equal(noStale.ok, true);
  assert.equal(noStale.blocker, '');
  assert.equal(noStale.staleRunningInstanceQuiesced, false);

  const quiesced = adapter.restartGitHubMailbox({ afterHead, paths });
  assert.equal(quiesced.ok, true);
  assert.equal(quiesced.staleRunningInstanceQuiesced, true);

  const failedQuiesce = adapter.restartGitHubMailbox({ afterHead, paths });
  assert.equal(failedQuiesce.ok, false);
  assert.equal(failedQuiesce.blocker, 'GITHUB_MAILBOX_RESTART_PROOF_INVALID');
});

test('fixed Sovereign refresh proves current capability and exact source head without arbitrary shell', () => {
  const afterHead = 'f'.repeat(40);
  const calls = [];
  const spawnSyncFn = (command, args) => {
    calls.push({ command, args });
    if (String(command).toLowerCase().includes('powershell')) {
      return {
        status: 0,
        stdout: JSON.stringify({
          schemaVersion: 'stephanos.sovereign-commander-watchdog.v1',
          taskName: 'Stephanos Sovereign Commander',
          daemonHealthy: true,
          healthyAfter: true, ...currentResident(afterHead),
          requiredCapabilityVersion: '2026-10-18-island-action-contract-v6',
          capabilityVersionAfter: '2026-10-18-island-action-contract-v6',
          staleCapabilityRecycleRequested: true,
          vendorMeterRequired: false,
          externalSaasRelayRequired: false,
          arbitraryShellAllowed: false,
          pcRestartAllowed: false,
          visiblePowerShellRequired: false,
          blocker: '',
        }),
        stderr: '',
      };
    }
    if (args[0] === 'rev-parse' && args[1] === 'HEAD') {
      return { status: 0, stdout: afterHead + '\n', stderr: '' };
    }
    return { status: 1, stdout: '', stderr: 'unexpected' };
  };
  const adapter = createFixedPostSyncRuntimeAdapter({ spawnSyncFn });
  const result = adapter.refreshSovereignCommander({
    afterHead,
    paths: { repoRoot: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os' },
  });
  assert.equal(result.ok, true);
  assert.equal(result.exactHeadProofOk, true);
  assert.equal(result.capabilityVersion, '2026-10-18-island-action-contract-v6');
  assert.equal(result.requiredCapabilityVersion, result.capabilityVersion);
  assert.equal(result.staleCapabilityRecycleRequested, true);
  const powershell = calls.find((entry) => String(entry.command).toLowerCase().includes('powershell'));
  assert.ok(powershell);
  assert.ok(powershell.args.some((value) => String(value).endsWith('run-sovereign-commander-hidden.ps1')));
  assert.equal(JSON.stringify(calls).includes('Invoke-Expression'), false);
});

test('healthy exact-head Relay proof survives unrelated watchdog subhealth exit codes', () => {
  const afterHead = '9'.repeat(40);
  for (const watchdogStatus of [3, 4, 5]) {
    const spawnSyncFn = (command, args) => {
      if (String(command).toLowerCase().includes('powershell')) {
        return {
          status: watchdogStatus,
          stdout: JSON.stringify({
            schemaVersion: 'stephanos.sovereign-commander-watchdog.v1',
            taskName: 'Stephanos Sovereign Commander',
            daemonHealthy: true,
            healthyAfter: true, ...currentResident(afterHead),
            requiredCapabilityVersion: '2026-10-18-island-action-contract-v6',
            capabilityVersionAfter: '2026-10-18-island-action-contract-v6',
            vendorMeterRequired: false,
            externalSaasRelayRequired: false,
            arbitraryShellAllowed: false,
            pcRestartAllowed: false,
            visiblePowerShellRequired: false,
            blocker: watchdogStatus === 3
              ? 'SOVEREIGN_COMMANDER_FLEET_GOAL_SUPERVISOR_FAILED'
              : watchdogStatus === 4
                ? 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BLOCKED'
                : 'SOVEREIGN_COMMANDER_CORE_DAEMON_BLOCKED',
            relayDaemonHealthy: true,
            relayDaemonSourceHead: afterHead,
            relayDaemonSourceHeadMatchesLive: true,
            relayDaemonProcessCount: 1,
            relayDaemonHeartbeatAgeSeconds: 2,
            relayDaemonBlocker: '',
          }),
          stderr: '',
        };
      }
      if (args[0] === 'rev-parse' && args[1] === 'HEAD') {
        return { status: 0, stdout: afterHead + '\n', stderr: '' };
      }
      return { status: 1, stdout: '', stderr: 'unexpected' };
    };
    const adapter = createFixedPostSyncRuntimeAdapter({ spawnSyncFn });
    const result = adapter.refreshSovereignCommander({
      afterHead,
      paths: { repoRoot: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os' },
      requireSovereignRelayProof: true,
    });
    assert.equal(result.ok, true, String(watchdogStatus));
    assert.equal(result.sovereignRelayProof?.watchdogSucceeded, true);
    assert.equal(result.sovereignRelayObservation?.watchdogSucceeded, true);
    assert.equal(result.sovereignRelayProof?.healthy, true);
    assert.equal(result.sovereignRelayProof?.processCount, 1);
    assert.equal(result.sovereignRelayProof?.sourceHead, afterHead);
  }
});

test('unknown watchdog failure cannot manufacture Relay success from healthy-looking fields', () => {
  const afterHead = '8'.repeat(40);
  const spawnSyncFn = (command, args) => {
    if (String(command).toLowerCase().includes('powershell')) {
      return {
        status: 1,
        stdout: JSON.stringify({
          schemaVersion: 'stephanos.sovereign-commander-watchdog.v1',
          taskName: 'Stephanos Sovereign Commander',
          daemonHealthy: true,
          healthyAfter: true, ...currentResident(afterHead),
          requiredCapabilityVersion: '2026-10-18-island-action-contract-v6',
          capabilityVersionAfter: '2026-10-18-island-action-contract-v6',
          vendorMeterRequired: false,
          externalSaasRelayRequired: false,
          arbitraryShellAllowed: false,
          pcRestartAllowed: false,
          visiblePowerShellRequired: false,
          blocker: '',
          relayDaemonHealthy: true,
          relayDaemonSourceHead: afterHead,
          relayDaemonSourceHeadMatchesLive: true,
          relayDaemonProcessCount: 1,
          relayDaemonHeartbeatAgeSeconds: 2,
          relayDaemonBlocker: '',
        }),
        stderr: '',
      };
    }
    if (args[0] === 'rev-parse' && args[1] === 'HEAD') {
      return { status: 0, stdout: afterHead + '\n', stderr: '' };
    }
    return { status: 1, stdout: '', stderr: 'unexpected' };
  };
  const adapter = createFixedPostSyncRuntimeAdapter({ spawnSyncFn });
  const result = adapter.refreshSovereignCommander({
    afterHead,
    paths: { repoRoot: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os' },
    requireSovereignRelayProof: true,
  });
  assert.equal(result.ok, false);
  assert.equal(result.sovereignRelayProof, null);
  assert.equal(result.sovereignRelayObservation?.watchdogSucceeded, false);
});

test('control-plane repair runs only after normal exact-head refresh execution passes', () => {
  const executeIndex = source.indexOf('executePostSyncRefreshPlan({');
  const reconcileIndex = source.indexOf('adapter.reconcileControlPlane({ afterHead: normalizedAfter, paths })');
  assert.ok(executeIndex >= 0);
  assert.ok(reconcileIndex > executeIndex);
  assert.match(source, /execution\.ok === true\s*\? adapter\.reconcileControlPlane/);
  assert.match(source, /exactHeadProofOk: effectiveExecution\.exactHeadProofOk === true && controlPlaneReconcile\.ok === true/);
});

test('control-plane failure telemetry appends only canonical fixed task identities', () => {
  assert.equal(
    projectControlPlaneFailureBlocker({
      blocker: 'CONTROL_PLANE_FIXED_INSTALLER_FAILED',
      failedTaskId: 'recoveryMesh',
    }),
    'CONTROL_PLANE_FIXED_INSTALLER_FAILED:recoveryMesh',
  );
  assert.equal(
    projectControlPlaneFailureBlocker({
      blocker: 'CONTROL_PLANE_FIXED_INSTALLER_FAILED',
      failedTaskId: '../../secrets',
    }),
    'CONTROL_PLANE_FIXED_INSTALLER_FAILED',
  );
  assert.equal(projectControlPlaneFailureBlocker({ failedTaskId: 'recoveryMesh' }), '');
});

test('fixed control-plane failure identity is persisted into remote-readable post-sync status', async () => {
  const root = await mkdtemp(join(tmpdir(), 'post-sync-control-plane-failure-'));
  try {
    const paths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace'), restartScript: join(root, 'unused.ps1') };
    await mkdir(paths.repoRoot, { recursive: true });
    const beforeHead = 'c'.repeat(40);
    const afterHead = 'd'.repeat(40);
    const result = await runBattleBridgePostSyncRefresh({
      beforeHead,
      afterHead,
      paths,
      expectedPaths: paths,
      now: new Date('2026-08-26T14:00:00.000Z'),
      adapter: {
        inspectHeads: () => ({ ok: true, sourceHead: afterHead, exactHeadProofOk: true }),
        changedPaths: () => ({ ok: true, paths: ['docs/runtime-proof.md'] }),
        reconcileControlPlane: () => ({
          ok: false,
          blocker: 'CONTROL_PLANE_FIXED_INSTALLER_FAILED',
          failedTaskId: 'recoveryMesh',
          sourceHead: afterHead,
          exactHeadProofOk: false,
        }),
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.blocker, 'CONTROL_PLANE_FIXED_INSTALLER_FAILED:recoveryMesh');
    assert.equal(result.controlPlaneReconcile.failedTaskId, 'recoveryMesh');
    const status = JSON.parse(await readFile(join(paths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json'), 'utf8'));
    assert.equal(status.blocker, 'CONTROL_PLANE_FIXED_INSTALLER_FAILED:recoveryMesh');
    assert.equal(status.classification, 'BLOCKED_REFRESH_FAILED');
    assert.equal(status.finalVerdict, 'POST_SYNC_RUNTIME_REFRESH_BLOCKED');
    assert.doesNotMatch(JSON.stringify(status), /\.\.\/|secrets/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('caretaker failure remains diagnosed during a same-head retry and clears only on actual reconciliation', async t => {
  const root = await mkdtemp(join(tmpdir(), 'post-sync-caretaker-evidence-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const paths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
  await mkdir(paths.repoRoot);
  const beforeHead = 'c'.repeat(40), afterHead = 'd'.repeat(40);
  const evidence = { schemaVersion: 'stephanos.sovereign-caretaker-execution.v1',
    expectedSourceHead: afterHead, observedAtUtc: '2026-10-31T00:06:31.000Z', exitStatus: 2,
    spawnErrorCode: '', terminationSignal: '', failureReceiptRecognized: true,
    reportedBlocker: 'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN',
    reportedVerdict: 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED', diagnosticOnly: true };
  const pass = () => ({ ok: true, sourceHead: afterHead, exactHeadProofOk: true });
  const adapter = {
    inspectHeads: pass,
    changedPaths: () => ({ ok: true, paths: ['main.js'] }),
    refreshUi: pass,
    reconcileControlPlane: () => ({ ok: false, blocker: 'SOVEREIGN_COMMANDER_WATCHDOG_EXECUTION_FAILED',
      sourceHead: afterHead, sovereignCaretakerExecution: { ...evidence, stdout: 'PRIVATE_OUTPUT' } }),
  };
  const first = await runBattleBridgePostSyncRefresh({ paths, expectedPaths: paths, beforeHead, afterHead, adapter });
  assert.equal(first.ok, false);
  assert.equal(first.classification, 'BLOCKED_REFRESH_FAILED');
  assert.equal(first.finalVerdict, 'POST_SYNC_RUNTIME_REFRESH_BLOCKED');
  assert.deepEqual(first.lastSovereignCaretakerFailure, evidence);
  const statusPath = join(paths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json');
  const failed = JSON.parse(await readFile(statusPath, 'utf8'));
  assert.deepEqual(failed.sovereignCaretakerExecution, evidence);
  assert.deepEqual(failed.lastSovereignCaretakerFailure, evidence);
  assert.doesNotMatch(JSON.stringify(failed), /PRIVATE_/);
  const blockedReceiptPath = join(paths.workspaceRoot, 'receipts', 'post-sync-runtime-refresh', `${afterHead}-blocked.json`);
  const blockedReceipt = await readFile(blockedReceiptPath);
  let observedPlan = false;
  const second = await runBattleBridgePostSyncRefresh({ paths, expectedPaths: paths, beforeHead, afterHead,
    adapter: { ...adapter, reconcileControlPlane: () => {
      const plan = JSON.parse(readFileSync(statusPath, 'utf8'));
      assert.equal(plan.phase, 'plan');
      assert.equal(plan.classification, 'REFRESH_READY');
      assert.equal(plan.finalVerdict, 'POST_SYNC_RUNTIME_REFRESH_BLOCKED');
      assert.deepEqual(plan.lastSovereignCaretakerFailure, evidence);
      observedPlan = true;
      return pass();
    } } });
  assert.equal(observedPlan, true);
  assert.equal(second.ok, true);
  assert.equal(second.lastSovereignCaretakerFailure, null);
  const complete = JSON.parse(await readFile(statusPath, 'utf8'));
  assert.equal(complete.phase, 'complete');
  assert.equal(complete.lastSovereignCaretakerFailure, null);
  assert.deepEqual(await readFile(blockedReceiptPath), blockedReceipt);
});

test('workspace publication contains bounded projections and relative proof refs', () => {
  assert.match(source, /receipts', 'post-sync-runtime-refresh'/);
  assert.match(source, /post-sync-runtime-refresh-current\.json/);
  assert.match(source, /buildPostSyncRefreshProjection/);
  assert.doesNotMatch(source, /proofRefs:\s*\[[^\]]*repoRoot/);
});

test('runtime projection cannot overwrite required Shared Workspace record schemas', () => {
  const proofProjection = source.indexOf('...projection,', source.indexOf('const proof = Object.freeze'));
  const proofRecord = source.indexOf('...createSharedWorkspaceProofRecord', source.indexOf('const proof = Object.freeze'));
  const statusProjection = source.indexOf('...projection,', source.indexOf('const status = Object.freeze'));
  const statusRecord = source.indexOf('...createSharedWorkspaceStatusRecord', source.indexOf('const status = Object.freeze'));
  assert.ok(proofProjection >= 0 && proofRecord > proofProjection);
  assert.ok(statusProjection >= 0 && statusRecord > statusProjection);
});

test('real workspace publication preserves proof and status schemas when projection has its own schema', async () => {
  const root = await mkdtemp(join(tmpdir(), 'post-sync-schema-regression-'));
  try {
    const paths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace'), restartScript: join(root, 'unused.ps1') };
    await mkdir(paths.repoRoot, { recursive: true });
    const beforeHead = 'a'.repeat(40);
    const afterHead = 'b'.repeat(40);
    const result = await runBattleBridgePostSyncRefresh({
      beforeHead,
      afterHead,
      paths,
      expectedPaths: paths,
      now: new Date('2026-08-09T01:00:00.000Z'),
      adapter: {
        inspectHeads: () => ({ ok: true, sourceHead: afterHead, exactHeadProofOk: true }),
        changedPaths: () => ({ ok: true, paths: ['docs/runtime-proof.md'] }),
        reconcileControlPlane: () => ({ ok: true, sourceHead: afterHead, exactHeadProofOk: true }),
      },
    });
    assert.equal(result.ok, true);
    const proof = JSON.parse(await readFile(join(paths.workspaceRoot, 'receipts', 'post-sync-runtime-refresh', `${afterHead}-complete.json`), 'utf8'));
    const status = JSON.parse(await readFile(join(paths.workspaceRoot, 'status', 'post-sync-runtime-refresh-current.json'), 'utf8'));
    assert.equal(proof.schemaVersion, 'shared-agent-workspace-record.v1');
    assert.equal(proof.kind, 'stephanos.shared_workspace.proof');
    assert.equal(status.schemaVersion, 'shared-agent-workspace-record.v1');
    assert.equal(status.kind, 'stephanos.shared_workspace.status');
    assert.equal(status.afterHead, afterHead);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('coordinator resumes exact-head target checkpoints without replaying completed work', () => {
  assert.match(source, /loadResumeResults/);
  assert.match(source, /completedResults/);
  assert.match(source, /checkpoint-\$\{results\.length\}/);
  assert.ok(
    source.indexOf('loadResumeResults(paths.workspaceRoot')
      < source.indexOf("phase: 'plan'"),
  );
});

test('CLI accepts only before and after SHAs and emits one result marker', () => {
  assert.match(source, /POST_SYNC_REFRESH_RESULT=/);
  assert.match(source, /POST_SYNC_REFRESH_ARGUMENT_NOT_ALLOWED/);
  assert.match(source, /POST_SYNC_HEADS_INVALID/);
});

test('fixed Commander adapter projects only closed governor refusal with before/after fixed-source observations', () => {
  const afterHead='b'.repeat(40), otherHead='c'.repeat(40), paths={repoRoot:'C:/fixture/repo'};
  const canonical=Buffer.from('fixed fixture source\n');
  const blob=createHash('sha1').update('blob '+canonical.length+'\0').update(canonical).digest('hex');
  const baseline={schemaVersion:'stephanos.sovereign-commander-watchdog.v1',taskName:'Stephanos Sovereign Commander',
    healthy:false,healthyAfter:false,vrResourceGovernorHealthy:false,vrResourceGovernorRefusalStage:'RECOVERY_EPOCH',
    vrResourceGovernorBlocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN',
    arbitraryShellAllowed:false,pcRestartAllowed:false,vendorMeterRequired:false,externalSaasRelayRequired:false,
    visiblePowerShellRequired:false,privateDiagnostic:'PRIVATE_STAGE_RAW',tokenPath:'PRIVATE_STAGE_RAW'};
  function observe(exitStatus, extra={}, opts={}) {
    let heads=0, bytesReads=0, hits=0;
    const receipt={...baseline,daemonHealthy:exitStatus===4,finalVerdict:exitStatus===2
      ? 'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED' : 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BLOCKED',
      blocker:exitStatus===2?'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN':baseline.vrResourceGovernorBlocker,...extra};
    const material=opts.crlf?Buffer.from('fixed fixture source\r\n'):canonical;
    const a=createFixedPostSyncRuntimeAdapter({readWatchdogSourceFn(file) {
      assert.match(file,/run-sovereign-commander-hidden\.ps1$/);
      bytesReads++;
      if(opts.readFailure===bytesReads)throw Error('private read error');
      return opts.changedBytes===bytesReads?Buffer.from('DIFFERENT'):material;
    },spawnSyncFn(command,args) {
      if(String(command).toLowerCase().includes('powershell')) {
        hits++; assert.equal(args[args.indexOf('-RequireCapabilityVersion')+1],'2026-10-18-island-action-contract-v6');
        return {status:exitStatus,signal:opts.signal,stdout:JSON.stringify(receipt),stderr:''};
      }
      if(args[0]==='ls-tree') {
        assert.deepEqual(args,['ls-tree',afterHead,'--','scripts/windows/run-sovereign-commander-hidden.ps1']);
        return {status:opts.treeFailure?1:0,stdout:'100644 blob '+(opts.wrongBlob?otherHead:blob)+'\tscripts/windows/run-sovereign-commander-hidden.ps1\n'};
      }
      assert.deepEqual(args,['rev-parse','HEAD']);heads++;
      return {status:opts.headFailure===heads?1:0,stdout:(opts.changedHead===heads?otherHead:afterHead)+'\n'};
    }});
    const result=a.refreshSovereignCommander({afterHead,paths,requireGovernorProof:true});
    assert.equal(hits,1);
    return result;
  }
  for(const exitStatus of [2,4]) {
    const result=observe(exitStatus), observation=result.governorRefusalObservation;
    assert.equal(result.ok,false);assert.equal(result.governorProof,null);
    assert.equal(observation?.stage,'RECOVERY_EPOCH');assert.equal(observation.sourceHead,afterHead);
    assert.equal(observation.watchdogSourceBlob,blob);
    assert.equal(observation.sourceAttribution,'FIXED_WATCHDOG_SOURCE_OBSERVED_BEFORE_AFTER');
    assert.equal(observation.watchdogExitStatus,exitStatus);assert.equal(observation.executionAuthority,false);
    assert.equal(observation.diagnosticOnly,true);
    assert.ok(Date.parse(observation.invocationStartedAtUtc)<=Date.parse(observation.observedAtUtc));
    assert.doesNotMatch(JSON.stringify(observation),/PRIVATE_STAGE_RAW/);
    const deadlineBlocker='SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN';
    const deadline={vrResourceGovernorRefusalStage:'OBSERVATION_RETRY_DEADLINE',vrResourceGovernorBlocker:deadlineBlocker,
      ...(exitStatus===4?{blocker:deadlineBlocker}:{})};
    assert.equal(observe(exitStatus,deadline).governorRefusalObservation?.stage,'OBSERVATION_RETRY_DEADLINE');
    const impossible='SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_SCRIPT_MISSING';
    for(const bad of [{vrResourceGovernorRefusalStage:'NONE'},{vrResourceGovernorRefusalStage:'PRIVATE_STAGE_RAW'},
      {vrResourceGovernorRefusalStage:'recovery_epoch'},{vrResourceGovernorBlocker:'PRIVATE_STAGE_RAW'},
      {vrResourceGovernorBlocker:impossible,...(exitStatus===4?{blocker:impossible}:{})},
      {vrResourceGovernorHealthy:true},{healthy:true},{daemonHealthy:exitStatus!==4},
      {finalVerdict:'SOVEREIGN_COMMANDER_WATCHDOG_HEALTHY'},{pcRestartAllowed:true}]) {
      assert.equal(observe(exitStatus,bad).governorRefusalObservation,undefined);
    }
    assert.ok(observe(exitStatus,{}, {crlf:true}).governorRefusalObservation);
    for(const badSource of [{changedHead:1},{changedHead:2},{headFailure:1},{headFailure:2},{treeFailure:true},
      {wrongBlob:true},{readFailure:1},{readFailure:2},{changedBytes:1},{changedBytes:2},{signal:'SIGTERM'}]) {
      assert.equal(observe(exitStatus,{},badSource).governorRefusalObservation,undefined);
    }
  }
  const transition={schemaVersion:'stephanos.sovereign-commander-watchdog.v1',taskName:'Stephanos Sovereign Commander',
    healthy:false,daemonHealthy:false,handoffCompleted:false,handoffDisposition:'NO_HANDOFF_PROOF',
    blocker:'SOVEREIGN_COMMANDER_TRANSITION_BUSY',runtimeActivationGranted:false,sourceMutationAllowed:false,
    arbitraryShellAllowed:false,pcRestartAllowed:false,finalVerdict:'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED',
    vrResourceGovernorHealthy:undefined,vrResourceGovernorRefusalStage:undefined,vrResourceGovernorBlocker:undefined,
    vendorMeterRequired:undefined,externalSaasRelayRequired:undefined,visiblePowerShellRequired:undefined};
  for(const stage of ['CONTENDED','ABANDONED','ACQUISITION_ERROR']){
    const result=observe(2,{...transition,transitionObservation:stage}), observation=result.transitionRefusalObservation;
    assert.equal(result.ok,false);assert.equal(result.exactHeadProofOk,false);assert.equal(result.blocker,transition.blocker);
    assert.equal(observation?.stage,stage);assert.equal(observation.sourceHead,afterHead);
    assert.equal(observation.watchdogSourceBlob,blob);assert.equal(observation.watchdogExitStatus,2);
    assert.equal(observation.diagnosticOnly,true);assert.equal(observation.executionAuthority,false);
    assert.equal(result.governorRefusalObservation,undefined);
    assert.doesNotMatch(JSON.stringify(observation),/PRIVATE_STAGE_RAW/);
  }
  for(const bad of [{transitionObservation:undefined},{transitionObservation:'ACQUIRED'},{transitionObservation:'contended'},
    {transitionObservation:'PRIVATE_STAGE_RAW'},{handoffCompleted:true},{runtimeActivationGranted:true},
    {sourceMutationAllowed:true},{daemonHealthy:true},{finalVerdict:'SOVEREIGN_COMMANDER_WATCHDOG_HEALTHY'}]){
    assert.equal(observe(2,{...transition,transitionObservation:'CONTENDED',...bad}).transitionRefusalObservation,undefined);
  }
  assert.equal(observe(4,{...transition,transitionObservation:'CONTENDED'}).transitionRefusalObservation,undefined);
  for(const badSource of [{changedHead:1},{changedHead:2},{headFailure:1},{headFailure:2},{treeFailure:true},
    {wrongBlob:true},{readFailure:1},{readFailure:2},{changedBytes:1},{changedBytes:2},{signal:'SIGTERM'}]){
    assert.equal(observe(2,{...transition,transitionObservation:'CONTENDED'},badSource).transitionRefusalObservation,undefined);
  }
});

test('watchdog source preflight refuses links, special files and changed identities before opening or reading',()=>{
  const root=resolve('watchdog-source-fixture'), file=join(root,'scripts','windows','run-sovereign-commander-hidden.ps1');
  const paths=[root,join(root,'scripts'),join(root,'scripts','windows'),file], bytes=Buffer.from('source bytes');
  const stat=(i,kind=i===3?'file':'directory',identity=BigInt(i+10))=>({
    isSymbolicLink:()=>kind==='link',isFile:()=>kind==='file',isDirectory:()=>kind==='directory',
    dev:1n,ino:identity,size:i===3?BigInt(bytes.length):0n,nlink:1n,mtimeNs:100n,ctimeNs:100n,
  });
  function fixture(opts={}) {
    let opens=0,reads=0,closes=0,checks=0,fstats=0;
    const io={lstatSync(item){const i=paths.indexOf(item);assert.ok(i>=0);checks++;
      if(i===opts.linkAt)return stat(i,'link');
      if(i===3&&opts.special)return stat(i,'fifo');
      if(i===3&&opts.hardlink)return {...stat(i),nlink:2n};
      if(i===2&&opts.changedAncestor&&checks>4)return stat(i,'directory',99n);
      return stat(i);
    },realpathSync(item){return paths.indexOf(item)===opts.aliasAt?join(root,'unexpected-source'):item;},
    openSync(item,flags){assert.equal(item,file);assert.equal(flags,fsConstants.O_RDONLY|(fsConstants.O_NOFOLLOW??0)|(fsConstants.O_NONBLOCK??0));opens++;return 123;},
    fstatSync(fd){assert.equal(fd,123);fstats++;return opts.swap&&fstats===1?stat(3,'file',99n):opts.lateSwap&&fstats===2?stat(3,'file',99n):stat(3);},
    readSync(fd,buffer,offset,length,position){assert.equal(fd,123);reads++;if(position>=bytes.length)return 0;
      return bytes.copy(buffer,offset,position,position+length);},
    closeSync(fd){assert.equal(fd,123);closes++;if(opts.closeFailure)throw Error('PRIVATE_CLOSE_FAILURE');}};
    const output=readBoundedWatchdogSource(opts.wrongFile?join(root,'other.ps1'):file,root,io);
    return {output,opens,reads,closes};
  }
  assert.deepEqual(fixture(),{output:bytes,opens:1,reads:2,closes:1});
  for(const opts of [{linkAt:0},{linkAt:1},{linkAt:2},{linkAt:3},{aliasAt:0},{aliasAt:2},{aliasAt:3},
    {special:true},{hardlink:true},{wrongFile:true}]) {
    assert.deepEqual(fixture(opts),{output:null,opens:0,reads:0,closes:0});
  }
  for(const opts of [{swap:true},{changedAncestor:true}])assert.deepEqual(fixture(opts),{output:null,opens:1,reads:0,closes:1});
  assert.deepEqual(fixture({lateSwap:true}),{output:null,opens:1,reads:2,closes:1});
  assert.deepEqual(fixture({closeFailure:true}),{output:null,opens:1,reads:2,closes:1});
});

test('actual isolated fixed watchdog source reader accepts normal file and rejects noncanonical root',async()=>{
  const temporary=await mkdtemp(join(tmpdir(),'governor-source-check-'));
  try{
    const root=realpathSync.native(temporary), folder=join(root,'scripts','windows');
    const file=join(folder,'run-sovereign-commander-hidden.ps1'), data=Buffer.from('source fixture\n');
    await mkdir(folder,{recursive:true});await writeFile(file,data);
    assert.deepEqual(readBoundedWatchdogSource(file,root),data);
    assert.equal(readBoundedWatchdogSource(file,folder),null);
  }finally{await rm(temporary,{recursive:true,force:true});}
});

test('actual isolated watchdog symlink suppresses diagnostic without changing original lifecycle',{skip:process.platform==='win32'},async()=>{
  const temporary=await mkdtemp(join(tmpdir(),'governor-source-link-'));
  try{
    const root=realpathSync.native(temporary), folder=join(root,'scripts','windows');
    const file=join(folder,'run-sovereign-commander-hidden.ps1'), target=join(root,'fixture-target.ps1'), afterHead='b'.repeat(40);
    await mkdir(folder,{recursive:true});await writeFile(target,'fixture-only bytes');await symlink(target,file);
    assert.equal(readBoundedWatchdogSource(file,root),null);
    const blocker='SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN';
    let watchdogCalls=0,gitCalls=0;
    const a=createFixedPostSyncRuntimeAdapter({spawnSyncFn(command,args){
      if(String(command).toLowerCase().includes('powershell')){
        watchdogCalls++;return {status:2,stdout:JSON.stringify({schemaVersion:'stephanos.sovereign-commander-watchdog.v1',
          healthy:false,daemonHealthy:false,vrResourceGovernorHealthy:false,blocker}),stderr:''};
      }
      gitCalls++;assert.deepEqual(args,['rev-parse','HEAD']);return {status:0,stdout:afterHead,stderr:''};
    }});
    const result=a.refreshSovereignCommander({afterHead,paths:{repoRoot:root}});
    assert.equal(result.ok,false);assert.equal(result.blocker,blocker);
    assert.equal(result.governorRefusalObservation,undefined);assert.equal(watchdogCalls,1);assert.equal(gitCalls,1);
  }finally{await rm(temporary,{recursive:true,force:true});}
});

test('retained generic completion cannot return PASS with an unqualified reader marker', async t => {
  const fx = await retainedRefreshFixture(t, { complete: true });
  const ordinary = JSON.parse(await readFile(fx.statusPath, 'utf8'));
  for (const key of ['readerDebt', 'readerSourceInstall']) {
    await writeFile(fx.statusPath, JSON.stringify({ ...ordinary, [key]: { state: 'SOURCE_ONLY', liveVerified: false } }));
    const before = await readFile(fx.statusPath);
    const result = await runBattleBridgePostSyncRefresh({ paths: fx.paths, expectedPaths: fx.paths,
      beforeHead: fx.A, afterHead: fx.B, adapter: fx.adapter(fx.B, ['main.js', 'scripts/mission-orchestrator-worker.mjs']) });
    assert.equal(result.ok, false);
    assert.equal(result.blocker, 'PENDING_POST_SYNC_READER_OBLIGATION_UNQUALIFIED');
    assert.equal(result.retainedCompletionReused, undefined);
    assert.deepEqual(fx.calls, []); assert.deepEqual(await readFile(fx.statusPath), before);
    assert.doesNotMatch(JSON.stringify(result), /SOURCE_ONLY/);
  }
});
