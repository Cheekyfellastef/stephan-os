import assert from 'node:assert/strict';
import test from 'node:test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  POST_SYNC_GOVERNOR_DIAGNOSTIC_SCHEMA_V1,
  POST_SYNC_REFRESH_TARGETS,
  buildPostSyncRefreshProjection,
  capturePostSyncGovernorDiagnosticV1,
  classifyPostSyncRefresh,
  projectPostSyncGovernorDiagnosticV1,
  projectPostSyncRemainingIgnitionObligationsV1,
} from './postSyncRuntimeRefreshCoordinator.mjs';
import { createFixedPostSyncRuntimeAdapter } from '../../scripts/battle-bridge-post-sync-refresh.mjs';

const head = 'b'.repeat(40);
const before = 'a'.repeat(40);
const ownerBlocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN';
const parentBlocker = 'SOVEREIGN_GOVERNOR_REFRESH_PROOF_UNPROVEN';
function watchdog(extra = {}) {
  return {
    schemaVersion: 'stephanos.sovereign-commander-watchdog.v1',
    taskName: 'Stephanos Sovereign Commander', daemonHealthy: true,
    healthyAfter: true, requiredCapabilityVersion: 'fixed-version',
    capabilityVersionAfter: 'fixed-version', vrResourceGovernorHealthy: false,
    vrResourceGovernorBlocker: ownerBlocker,
    arbitraryShellAllowed: false, pcRestartAllowed: false,
    vendorMeterRequired: false, externalSaasRelayRequired: false,
    visiblePowerShellRequired: false, ...extra,
  };
}
const capture = (payload, options = {}) => capturePostSyncGovernorDiagnosticV1(payload,
  { sourceHead: head, expectedHead: head, watchdogExitStatus: 4, ...options });

test('actual fixed refresh retains typed caretaker refusal without manufacturing governor proof', () => {
  const calls = [];
  const adapter = createFixedPostSyncRuntimeAdapter({ spawnSyncFn(command, args) {
    calls.push({ command, args });
    return String(command).toLowerCase().includes('powershell')
      ? { status: 4, stdout: JSON.stringify(watchdog({
        vrResourceGovernorObservationAttempts: 24,
        vrResourceGovernorObservationExhausted: true,
        vrResourceGovernorOpaqueProcessCount: 5,
        tokenPath: 'PRIVATE_PATH_CANARY', startedPid: 987654,
      })), stderr: '' }
      : { status: 0, stdout: head, stderr: '' };
  } });
  const outcome = adapter.refreshSovereignCommander({ afterHead: head,
    paths: { repoRoot: resolve(dirname(fileURLToPath(import.meta.url)), '../..') },
    requireGovernorProof: true });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.blocker, parentBlocker);
  assert.equal(outcome.governorProof, null);
  assert.equal(outcome.freshProcessLoaded, false);
  assert.equal(outcome.governorDiagnostic.blocker, ownerBlocker);
  assert.equal(outcome.governorDiagnostic.observationAttempts, 24);
  assert.equal(outcome.governorDiagnostic.observationExhausted, true);
  assert.equal(outcome.governorDiagnostic.opaqueProcessCount, 5);
  assert.equal(calls.length, 2);
  assert.doesNotMatch(JSON.stringify(outcome), /PRIVATE_PATH_CANARY|987654/);
});

test('legacy caretaker refusal remains useful while missing observation counts stay unknown', () => {
  const diagnostic = capture(watchdog());
  assert.equal(diagnostic.blocker, ownerBlocker);
  assert.equal(diagnostic.observationAttempts, null);
  assert.equal(diagnostic.observationExhausted, null);
  assert.equal(diagnostic.opaqueProcessCount, null);
  assert.equal(diagnostic.executionAuthority, false);
  assert.equal(diagnostic.custodyReleased, false);
});

test('unbounded or invented diagnostic fields cannot expose private output or fabricate loop completion', () => {
  for (const value of [-1, 25, '24', true, NaN, Infinity, undefined]) {
    const diagnostic = capture(watchdog({ vrResourceGovernorObservationAttempts: value,
      vrResourceGovernorObservationExhausted: true,
      vrResourceGovernorBlocker: 'PRIVATE_FAILURE_CANARY',
      vrResourceGovernorOpaqueProcessCount: '5' }));
    assert.equal(diagnostic.observationAttempts, null);
    assert.equal(diagnostic.observationExhausted, null);
    assert.equal(diagnostic.opaqueProcessCount, null);
    assert.equal(diagnostic.blocker, 'UNKNOWN');
    assert.doesNotMatch(JSON.stringify(diagnostic), /PRIVATE_/);
  }
});

test('foreign source and authority-bearing diagnostic flags cannot qualify a projection', () => {
  const diagnostic = capture(watchdog());
  assert.equal(capture(watchdog(), { sourceHead: before }), null);
  for (const field of ['executionAuthority', 'custodyReleased', 'sourceMutationAllowed', 'pcRestartAllowed']) {
    assert.equal(projectPostSyncGovernorDiagnosticV1({ ...diagnostic, [field]: true }, head), null);
  }
  assert.equal(projectPostSyncGovernorDiagnosticV1({ ...diagnostic, diagnosticOnly: false }, head), null);
  assert.equal(projectPostSyncGovernorDiagnosticV1({ ...diagnostic,
    schemaVersion: 'wrong' }, head), null);
});

test('malformed, inherited, proxy and accessor-mediated caretaker data degrade without being executed', () => {
  let invoked = 0;
  const getter = watchdog();
  Object.defineProperty(getter, 'vrResourceGovernorBlocker', { get() { invoked++; throw Error('PRIVATE'); } });
  const proxy = new Proxy({}, { get() { invoked++; throw Error('PRIVATE'); } });
  for (const payload of [null, [], 'PRIVATE', Object.create(watchdog()), getter, proxy,
    watchdog({ taskName: 'Other task' }), watchdog({ arbitraryShellAllowed: true })]) {
    const diagnostic = capture(payload);
    assert.equal(diagnostic.watchdogReceiptObserved, false);
    assert.equal(diagnostic.blocker, 'UNKNOWN');
    assert.equal(diagnostic.observationAttempts, null);
  }
  assert.equal(invoked, 0);
});

test('a diagnostic survives the shared status projection and cannot discharge adoption obligations', () => {
  const plan = classifyPostSyncRefresh(['scripts/windows/run-vr-resource-governor.ps1'],
    { beforeHead: before, afterHead: head });
  const entry = { targetId: POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,
    ok: false, exactHeadProofOk: true, sourceHead: head, blocker: parentBlocker,
    governorDiagnostic: capture(watchdog()) };
  const result = { ok: false, plan, blocker: parentBlocker,
    exactHeadProofOk: false, safeRefreshesCompleted: false, results: [entry] };
  const projected = buildPostSyncRefreshProjection(result, { beforeHead: before, afterHead: head });
  assert.equal(projected.resultTargets[0].governorDiagnostic.blocker, ownerBlocker);
  const original = projectPostSyncRemainingIgnitionObligationsV1(projected, head);
  assert.ok(original?.remaining.includes('governor'));
  const optimistic = capture(watchdog({ vrResourceGovernorBlocker: '',
    vrResourceGovernorObservationAttempts: 1, vrResourceGovernorObservationExhausted: false }),
  { watchdogExitStatus: 0 });
  const changed = buildPostSyncRefreshProjection({ ...result,
    results: [{ ...entry, governorDiagnostic: optimistic }] }, { beforeHead: before, afterHead: head });
  assert.deepEqual(projectPostSyncRemainingIgnitionObligationsV1(changed, head), original);
  assert.equal(changed.exactHeadProofOk, false);
  assert.equal(changed.finalVerdict, 'POST_SYNC_RUNTIME_REFRESH_BLOCKED');
  const invalid = buildPostSyncRefreshProjection({ ...result, results: [{ ...entry,
    governorDiagnostic: { ...optimistic, custodyReleased: true } }] },
  { beforeHead: before, afterHead: head });
  assert.equal(Object.hasOwn(invalid.resultTargets[0], 'governorDiagnostic'), false);
  assert.equal(POST_SYNC_GOVERNOR_DIAGNOSTIC_SCHEMA_V1, 'stephanos.post-sync-governor-diagnostic.v1');
});

test('advisory getters and non-string heads cannot execute during projection', () => {
  let invoked = 0;
  const diagnostic = capture(watchdog());
  const hostileHead = { toString() { invoked++; throw Error('HEAD_COERCION'); } };
  assert.equal(projectPostSyncGovernorDiagnosticV1(diagnostic, hostileHead), null);
  const plan = classifyPostSyncRefresh(['scripts/windows/run-vr-resource-governor.ps1'],
    { beforeHead: before, afterHead: head });
  for (const targetId of ['OTHER', POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]) {
    const entry = { targetId, ok: false, exactHeadProofOk: false, sourceHead: head, blocker: parentBlocker };
    Object.defineProperty(entry, 'governorDiagnostic', { enumerable: true,
      get() { invoked++; throw Error('ADVISORY_GETTER'); } });
    const projected = buildPostSyncRefreshProjection({ ok: false, plan,
      blocker: parentBlocker, exactHeadProofOk: false, results: [entry] },
    { beforeHead: before, afterHead: head });
    assert.equal(projected.resultTargets.length, 1);
    assert.equal(Object.hasOwn(projected.resultTargets[0], 'governorDiagnostic'), false);
    assert.equal(projected.finalVerdict, 'POST_SYNC_RUNTIME_REFRESH_BLOCKED');
  }
  assert.equal(invoked, 0);
});
