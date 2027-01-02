import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POST_SYNC_REFRESH_CLASSIFICATIONS,
  POST_SYNC_REFRESH_TARGETS,
  buildPostSyncRefreshProjection,
  classifyPostSyncRefresh,
  executePostSyncRefreshPlan,
  postSyncRefreshTargetResultPass,
  parseGitChangedPathStatus,
  projectPostSyncSovereignRelayProof,
  projectPostSyncTargetFailureHistory,
  projectPostSyncGovernorWatchdogRefusal,
  projectPostSyncTransitionWatchdogRefusal,
  projectPostSyncTransitionRefusalObservation,
  projectPostSyncRemainingIgnitionObligationsV1,
  projectIgnitionSettledRefreshEvidenceV1,
  reducePostSyncTargetFailureHistory as reduceTargetFailureHistory,
} from './postSyncRuntimeRefreshCoordinator.mjs';
import { collectPostSyncRefreshDebt, projectPostSyncSovereignRelayProof as projectSyncPolicyRelayProof }
  from '../../scripts/battle-bridge-github-sync-policy.mjs';
import { getPostSyncOpenClawAdoptionScope } from './postSyncPluginSourceAdoptionV1.mjs';
import { refreshStephanosUi4173, waitForExactHeadProof } from '../../scripts/refresh-stephanos-ui-4173.mjs';
import { buildBattleBridgeOutboundBeacon, buildBattleBridgeOutboundBeaconBody,
  buildBattleBridgeOutboundBeaconMaterialBody } from '../../scripts/battle-bridge-outbound-health-beacon-core.mjs';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const SOVEREIGN_RELAY_CONTROL_RUNTIME_PATHS = Object.freeze([
  'scripts/battle-bridge-sovereign-relay-daemon.mjs',
  'scripts/control-tower-build-consumer-v1.mjs',
  'scripts/sovereign-commander-native-inspect.mjs',
]);

function pass(sourceHead = B) {
  return { ok: true, exactHeadProofOk: true, sourceHead };
}

function relayProof(sourceHead = B) {
  return { schemaVersion: 'stephanos.post-sync-sovereign-relay-proof.v1', watchdogSucceeded: true,
    healthy: true, sourceHead, sourceHeadMatchesLive: true, processCount: 1, heartbeatAgeSeconds: 2, blocker: '' };
}

test('fresh execution and retained-debt admission share the identical closed relay proof projector', () => {
  assert.equal(projectPostSyncSovereignRelayProof, projectSyncPolicyRelayProof);
  assert.deepEqual(projectPostSyncSovereignRelayProof(relayProof(), B), relayProof());
  let accessed = false;
  const hostile = relayProof();
  Object.defineProperty(hostile, 'sourceHead', { enumerable: true, get() { accessed = true; return B; } });
  assert.equal(projectPostSyncSovereignRelayProof(hostile, B), null);
  assert.equal(accessed, false);
});

test('guarded Ignition sync preflight is loaded fresh and requires no runtime refresh', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/battle-bridge-ignition-sync-preflight.mjs',
    'scripts/battle-bridge-ignition-sync-preflight.test.mjs',
  ]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(plan.noRuntimePathCount, 2);
  assert.deepEqual(plan.targetIds, []);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('the exact frozen Core reviewer status fixture is offline; siblings and actual status keep existing refresh targets', () => {
  const fixture = 'shared/agents/fixtures/stephanosCoreReviewedStatusV1.json';
  const tests = [
    'shared/agents/stephanosCoreProcessObservationV1.test.mjs',
    'shared/agents/windowsAuthorityStephanosCoreDaemonReviewV1.test.mjs',
  ];
  const offline = classifyPostSyncRefresh([fixture, ...tests]);
  assert.equal(offline.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(offline.noRuntimePathCount, 3);
  assert.deepEqual(offline.targetIds, []);
  assert.deepEqual(offline.internal.noRuntimePaths, [fixture, ...tests]);
  const actualStatus = 'scripts/windows/status-stephanos-core-daemon.ps1';
  const mixed = classifyPostSyncRefresh([actualStatus, fixture, ...tests]);
  assert.equal(mixed.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(mixed.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  assert.equal(mixed.noRuntimePathCount, 3);
  for (const sibling of [
    'shared/agents/fixtures/stephanosCoreReviewedStatusV2.json',
    'shared/agents/fixtures/stephanosCoreReviewedStatusV1.json.copy',
    'shared/agents/fixtures/other-historical-status.json',
    'shared/agents/fixtures/nested/stephanosCoreReviewedStatusV1.json',
  ]) {
    const unchanged = classifyPostSyncRefresh([sibling]);
    assert.equal(unchanged.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY, sibling);
    assert.deepEqual(unchanged.targetIds, [POST_SYNC_REFRESH_TARGETS.BACKEND_8787, POST_SYNC_REFRESH_TARGETS.MISSION_WORKER], sibling);
    assert.equal(unchanged.noRuntimePathCount, 0, sibling);
    assert.deepEqual(unchanged.internal.noRuntimePaths, [], sibling);
  }
  const unsafe = classifyPostSyncRefresh(['shared/agents/fixtures/../fixtures/stephanosCoreReviewedStatusV1.json']);
  assert.equal(unsafe.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  assert.equal(unsafe.noRuntimePathCount, 0);
});

test('one-shot Starfield telemetry and Sovereign reviewer calibration engines are exact no-runtime paths', () => {
  const exact = [
    'scripts/starfield-vr-project-performance-loop.mjs',
    'scripts/sovereign-windows-review-calibration-v1-engine.mjs',
  ];
  const plan = classifyPostSyncRefresh(exact);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(plan.noRuntimePathCount, exact.length);
  assert.equal(plan.unknownPathCount, 0);
  assert.deepEqual(plan.targetIds, []);
  assert.deepEqual(plan.internal.noRuntimePaths, exact);

  for (const sibling of [
    'scripts/starfield-vr-project-performance-loop-v2.mjs',
    'scripts/sovereign-windows-review-calibration-v2-engine.mjs',
  ]) {
    const refused = classifyPostSyncRefresh([sibling]);
    assert.equal(refused.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH, sibling);
    assert.deepEqual(refused.internal.unknownPaths, [sibling], sibling);
    assert.equal(refused.automaticExecutionAllowed, false, sibling);
  }
});


test('exact shared Spatial telemetry projection refreshes every existing resident consumer owner', () => {
  // #3854 changed this source and its test. Browser command-deck imports it
  // directly; backend VR feed, supervised worker and Core Daemon import it
  // through the existing VR research/teaching and Flywheel dependency chain.
  const source = 'shared/vr/spatialWorkspaceTelemetryProjectionV1.mjs';
  const fixture = 'tests/spatial-workspace-telemetry-state-fidelity.test.mjs';
  for (const changedPaths of [[source, fixture], [fixture, source], [source, source]]) {
    const plan = classifyPostSyncRefresh(changedPaths);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
    assert.deepEqual(plan.targetIds, [
      POST_SYNC_REFRESH_TARGETS.UI_4173, POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
      POST_SYNC_REFRESH_TARGETS.MISSION_WORKER, POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,
    ]);
    assert.equal(plan.unknownPathCount, 0);
    assert.equal(plan.unsafePathCount, 0);
    assert.equal(plan.spatialAdoptionRequired, false);
    assert.equal(plan.openClawApprovalRequired, false);
    assert.equal(plan.sovereignRelayRefreshRequired, false);
    assert.equal(plan.governorRefreshRequired, false);
    assert.equal(plan.automaticExecutionAllowed, true);
  }
  assert.equal(classifyPostSyncRefresh([fixture]).classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  for (const sibling of ['shared/vr/spatialWorkspaceTelemetryProjectionV2.mjs',
    'shared/vr/spatialWorkspaceTelemetryProjectionV1.extra.mjs', 'shared/vr/unclassified-consumer.mjs']) {
    const plan = classifyPostSyncRefresh([source,sibling]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(plan.internal.unknownPaths, [sibling]);
    assert.equal(plan.automaticExecutionAllowed, false);
  }
  const resident = classifyPostSyncRefresh([source, 'shared/vr/spatialDesktopSurfaceContractV1.mjs']);
  assert.equal(resident.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
  assert.equal(resident.spatialAdoptionRequired,true);
  const unsafe = classifyPostSyncRefresh([source,'../shared/vr/unclassified.mjs']);
  assert.equal(unsafe.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  assert.equal(unsafe.automaticExecutionAllowed,false);
});

test('telemetry projection retains guarded Commander refusal after earlier owners pass', async () => {
  const source = 'shared/vr/spatialWorkspaceTelemetryProjectionV1.mjs';
  const calls = [];
  const result = await executePostSyncRefreshPlan({beforeHead:A, afterHead:B, changedPaths:[source],
    adapters:{
      refreshUi:async()=>{calls.push('ui');return pass();},
      restartBackend:async()=>{calls.push('backend');return pass();},
      restartMissionWorker:async()=>{calls.push('worker');return pass();},
      refreshSovereignCommander:async()=>{calls.push('commander');return {ok:false,exactHeadProofOk:false,
        blocker:'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN'};},
    }});
  assert.deepEqual(calls,['ui','backend','worker','commander']);
  assert.equal(result.ok,false);
  assert.equal(result.exactHeadProofOk,false);
  assert.equal(result.blocker,'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN');
  assert.equal(result.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED);
  const refused = await executePostSyncRefreshPlan({beforeHead:A,afterHead:B,changedPaths:[source,'shared/vr/neighbor-v2.mjs'],
    adapters:{refreshUi:async()=>{throw Error('must not execute');}}});
  assert.equal(refused.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.deepEqual(refused.results,[]);
});

test('maintenance custody store changes refresh Sovereign Commander instead of fail-closing as unclassified', () => {
  const source = 'scripts/sovereign-maintenance-custody-store-v1.mjs';
  const plan = classifyPostSyncRefresh([source, source.replace('.mjs', '.test.mjs')]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
  assert.equal(plan.sovereignRelayRefreshRequired, false);
});

test('native installer package source is not mistaken for a live runtime', () => {
  const nativeSource = [
    'scripts/windows/SovereignFixedRuntimeHostV1.cs',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidenceHost/Program.cs',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidenceHost/Stephanos.CanonicalMailboxNativeEvidenceHost.csproj',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidenceHost/packages.lock.json',
  ];
  const native = classifyPostSyncRefresh(nativeSource);
  assert.equal(native.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(native.noRuntimePathCount, nativeSource.length);
  assert.equal(native.unknownPathCount, 0);
  assert.equal(native.automaticExecutionAllowed, true);
  assert.deepEqual(native.targetIds, []);
  // A new installed native host or unrelated C# path still requires explicit review.
  for (const unknown of [
    'scripts/windows/SovereignFixedRuntimeHostV2.cs',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidenceHostV2/Program.cs',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidenceHostProxy/Program.cs',
  ]) {
    const refused = classifyPostSyncRefresh([...nativeSource, unknown]);
    assert.equal(refused.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(refused.internal.unknownPaths, [unknown]);
  }
});

test('offline OpenClaw specialist review source refreshes backend and worker but not gateway', () => {
  const model = 'shared/agents/openClawBuilderProviderSpecialistReviewSuccessorV1.mjs';
  const safe = classifyPostSyncRefresh([
    model, 'scripts/windows/SovereignFixedRuntimeHostV1.cs', 'stephanos-ui/src/App.jsx',
  ]);
  assert.equal(safe.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(safe.unknownPathCount, 0);
  assert.equal(safe.openClawPathCount, 0);
  assert.equal(safe.automaticExecutionAllowed, true);
  assert.ok(safe.targetIds.includes(POST_SYNC_REFRESH_TARGETS.UI_4173));
  assert.ok(safe.targetIds.includes(POST_SYNC_REFRESH_TARGETS.BACKEND_8787));
  assert.ok(safe.targetIds.includes(POST_SYNC_REFRESH_TARGETS.MISSION_WORKER));
  // Actual OpenClaw gateway/plugin source remains approval-gated.
  const gateway = classifyPostSyncRefresh([model, 'integrations/openclaw/stephanos-ignite-command/index.mjs']);
  assert.equal(gateway.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.APPROVAL_REQUIRED_OPENCLAW);
  assert.equal(gateway.openClawPathCount, 1);
  assert.equal(gateway.automaticExecutionAllowed, true);
});

const CAPABILITY_DISCOVERY_SOURCE = 'shared/capability-radar/capabilitySources.mjs';
const AUTO_REPLY_FIXTURE_PATHS = [
  'shared/agents/fixtures/openclawAutoReplyCrashWorkerV1.mjs',
  'shared/agents/fixtures/openclawAutoReplyTestFixturesV1.mjs',
];
const AUTO_REPLY_PRODUCT_PATHS = [
  'shared/agents/openclawAutoReplyIntegrationV1.mjs',
  'shared/agents/openclawChatTunnelOwnershipHandoffV1.mjs',
];
const CLASSIFIER_CORRECTION_PATHS = [
  CAPABILITY_DISCOVERY_SOURCE, ...AUTO_REPLY_FIXTURE_PATHS, ...AUTO_REPLY_PRODUCT_PATHS,
];
const CURRENT_GATEWAY_ADOPTION_PATHS = [
  'integrations/openclaw/stephanos-builder-provider/index.js',
  'integrations/openclaw/stephanos-builder-provider/lib/oc2-deterministic-test-build.mjs',
  'integrations/openclaw/stephanos-builder-provider/lib/oc2-gateway-provider.mjs',
  'integrations/openclaw/stephanos-builder-provider/openclaw.plugin.json',
  'scripts/battle-bridge-github-sync-policy.mjs',
];

function classifierCorrectionAdapters(calls) {
  return {
    refreshUi: async () => { calls.push('ui'); return pass(); },
    restartBackend: async () => { calls.push('backend'); return pass(); },
    restartMissionWorker: async () => { calls.push('worker'); return pass(); },
    adoptOpenClawSource: async () => assert.fail('non-Gateway source must not invoke Gateway adoption'),
  };
}

test('exact classifier correction routes Capability Discovery source only to the existing UI target', async () => {
  const plan = classifyPostSyncRefresh([CAPABILITY_DISCOVERY_SOURCE]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173]);
  assert.equal(plan.noRuntimePathCount, 0);
  assert.equal(plan.openClawPathCount, 0);
  assert.equal(plan.unknownPathCount, 0);
  const calls = [];
  const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
    changedPaths: [CAPABILITY_DISCOVERY_SOURCE], adapters: classifierCorrectionAdapters(calls) });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['ui']);
});

test('exact classifier correction gives the two automatic-reply test fixtures no runtime effects', async () => {
  for (const changedPaths of AUTO_REPLY_FIXTURE_PATHS.map(path => [path]).concat([AUTO_REPLY_FIXTURE_PATHS])) {
    const plan = classifyPostSyncRefresh(changedPaths);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
    assert.deepEqual(plan.targetIds, []);
    assert.deepEqual(plan.internal.noRuntimePaths, changedPaths);
    assert.equal(plan.openClawPathCount, 0);
    const calls = [];
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths, adapters: classifierCorrectionAdapters(calls) });
    assert.equal(result.ok, true);
    assert.deepEqual(calls, []);
  }
});

test('exact classifier correction retains backend and worker adoption for both unbound product modules', async () => {
  for (const changedPaths of AUTO_REPLY_PRODUCT_PATHS.map(path => [path]).concat([AUTO_REPLY_PRODUCT_PATHS])) {
    const plan = classifyPostSyncRefresh(changedPaths);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
    assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.BACKEND_8787, POST_SYNC_REFRESH_TARGETS.MISSION_WORKER]);
    assert.equal(plan.noRuntimePathCount, 0);
    assert.equal(plan.openClawPathCount, 0);
    const calls = [];
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths, adapters: classifierCorrectionAdapters(calls) });
    assert.equal(result.ok, true);
    assert.deepEqual(calls, ['backend', 'worker']);
    assert.equal(result.openClawAdoptionProof, null);
  }
});

test('exact classifier correction composes all five paths without adding a Gateway lifecycle', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
    changedPaths: CLASSIFIER_CORRECTION_PATHS, adapters: classifierCorrectionAdapters(calls) });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['ui', 'backend', 'worker']);
  assert.deepEqual(result.plan.internal.noRuntimePaths, AUTO_REPLY_FIXTURE_PATHS);
  assert.equal(result.plan.unknownPathCount, 0);
  assert.equal(result.plan.openClawApprovalRequired, false);
  assert.equal(result.openClawAdoptionProof, null);
});

test('exact classifier correction preserves the unchanged finite Gateway adoption scope', () => {
  const nonGateway = [...AUTO_REPLY_FIXTURE_PATHS, ...AUTO_REPLY_PRODUCT_PATHS];
  for (const paths of nonGateway.map(path => [path]).concat([nonGateway])) {
    assert.equal(getPostSyncOpenClawAdoptionScope(paths), null);
  }
  assert.equal(getPostSyncOpenClawAdoptionScope(CURRENT_GATEWAY_ADOPTION_PATHS)?.pathCount, 5);
  assert.equal(getPostSyncOpenClawAdoptionScope([...CURRENT_GATEWAY_ADOPTION_PATHS, ...nonGateway]), null);
});

test('exact classifier correction does not exempt OpenClaw siblings or unrelated Gateway plugins', () => {
  for (const path of [
    ...AUTO_REPLY_FIXTURE_PATHS.map(path => path.replace('V1.mjs', 'V2.mjs')),
    ...AUTO_REPLY_PRODUCT_PATHS.map(path => path.replace('V1.mjs', 'V2.mjs')),
    'integrations/openclaw/unregistered-plugin/index.mjs',
  ]) {
    const plan = classifyPostSyncRefresh([...CLASSIFIER_CORRECTION_PATHS, path]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.APPROVAL_REQUIRED_OPENCLAW, path);
    assert.deepEqual(plan.internal.openClawPaths, [path]);
    assert.equal(getPostSyncOpenClawAdoptionScope(plan.internal.openClawPaths), null);
    assert.equal(plan.openClawApprovalRequired, true);
  }
});

test('exact classifier correction retains genuine Gateway, Spatial, governor and relay obligations together', () => {
  const spatial = ['scripts/spatial-window-host.mjs', 'shared/vr/spatialDesktopSurfaceContractV1.mjs'];
  const plan = classifyPostSyncRefresh([...CLASSIFIER_CORRECTION_PATHS, ...CURRENT_GATEWAY_ADOPTION_PATHS,
    ...spatial, 'scripts/windows/run-vr-resource-governor.ps1', 'scripts/battle-bridge-sovereign-relay-daemon.mjs']);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.APPROVAL_REQUIRED_OPENCLAW);
  assert.deepEqual(plan.internal.openClawPaths, CURRENT_GATEWAY_ADOPTION_PATHS);
  assert.deepEqual(plan.internal.spatialAdoptionPaths, spatial);
  assert.equal(plan.openClawApprovalRequired, true);
  assert.equal(plan.spatialAdoptionRequired, true);
  assert.equal(plan.governorRefreshRequired, true);
  assert.equal(plan.sovereignRelayRefreshRequired, true);
  assert.equal(plan.unknownPathCount, 0);
});

test('exact classifier correction does not clear carried Spatial, governor or relay debt', () => {
  const plan = classifyPostSyncRefresh(CLASSIFIER_CORRECTION_PATHS, {
    spatialAdoptionRequired: true, governorRefreshRequired: true, sovereignRelayRefreshRequired: true,
  });
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
  assert.equal(plan.spatialAdoptionPathCount, 0);
  assert.equal(plan.spatialAdoptionRequired, true);
  assert.equal(plan.governorRefreshRequired, true);
  assert.equal(plan.sovereignRelayRefreshRequired, true);
  assert.ok(plan.targetIds.includes(POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER));
});

test('exact classifier correction still refuses unknown capability siblings and unsafe paths before effects', async () => {
  for (const [path, classification] of [
    ['shared/capability-radar/capabilitySourcesV2.mjs', POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH],
    ['../shared/capability-radar/capabilitySources.mjs', POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH],
  ]) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths: [...CLASSIFIER_CORRECTION_PATHS, path], adapters: classifierCorrectionAdapters(calls) });
    assert.equal(result.ok, false);
    assert.equal(result.classification, classification);
    assert.equal(result.plan.automaticExecutionAllowed, false);
    assert.deepEqual(calls, []);
  }
});

test('only the inspected offline installer package preparer is exempt from runtime refresh', async () => {
  const source = 'scripts/sovereign-fixed-runtime-install-source-package-v1.mjs';
  const paths = [source, source.replace('.mjs', '.test.mjs'),
    'docs/architecture/sovereign-fixed-runtime-job-custody-v1.md', '.github/workflows/sovereign-core-repair-custody.yml'];
  const plan = classifyPostSyncRefresh(paths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(plan.noRuntimePathCount, paths.length);
  assert.deepEqual(plan.targetIds, []);
  assert.equal(plan.sovereignRelayRefreshRequired, false);
  let calls = 0;
  const adapters = Object.fromEntries(['refreshUi', 'proveVrAtlas', 'restartBackend', 'restartMissionWorker',
    'restartGitHubMailbox', 'refreshSovereignCommander', 'confirmNaturalReload'].map(id => [id, () => { calls++; return pass(); }]));
  const offline = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: paths, adapters });
  assert.equal(offline.ok, true);
  for (const unknown of [source.replace('-v1.mjs', '-v2.mjs'), source.replace('.mjs', '.ps1'),
    source.replace('-package-', '-packages-'), source.replace('-v1.mjs', '-runtime-v1.mjs')]) {
    const refused = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: [source, unknown], adapters });
    assert.equal(refused.ok, false);
    assert.equal(refused.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  }
  assert.equal(calls, 0);
});

const OUTCOME_TIME = '2026-10-31T01:00:00.000Z';
const NEXT_OUTCOME_TIME = '2026-10-31T01:01:00.000Z';
const reducePostSyncTargetFailureHistory = (history, event) => reduceTargetFailureHistory(history,
  { nowMs: Date.parse(NEXT_OUTCOME_TIME), ...event });
function targetRefusal(history, targetId, overrides = {}) {
  return reducePostSyncTargetFailureHistory(history, { expectedSourceHead: B, observedAtUtc: OUTCOME_TIME,
    targetId, failureKind: 'RESULT_UNPROVEN', result: { ok: false, exactHeadProofOk: true, sourceHead: B }, ...overrides });
}

test('target refusal model preserves every target through retry prefixes and retires only its new exact success', () => {
  const ids = Object.values(POST_SYNC_REFRESH_TARGETS);
  let history = null;
  for (const targetId of ids) history = targetRefusal(history, targetId);
  assert.equal(history.failures.length, ids.length);
  const original = JSON.parse(JSON.stringify(history));
  for (let retry = 1; retry <= 3; retry++) {
    history = projectPostSyncTargetFailureHistory(history, { expectedSourceHead: B, nowMs: Date.parse(OUTCOME_TIME) + retry * 60_000 });
    assert.deepEqual(history, original);
    for (const targetId of ids) {
      const replay = reducePostSyncTargetFailureHistory(history, { expectedSourceHead: B, observedAtUtc: NEXT_OUTCOME_TIME,
        targetId, result: { ...pass(), resumed: true } });
      assert.deepEqual(replay, history, 'Resume is not a new terminal observation');
    }
  }
  for (const targetId of ids) {
    const previous = history.failures;
    history = reducePostSyncTargetFailureHistory(history, { expectedSourceHead: B,
      observedAtUtc: NEXT_OUTCOME_TIME, targetId, result: pass() });
    assert.deepEqual(history.failures, previous.filter(row => row.targetId !== targetId));
  }
  assert.deepEqual(history.failures, []);
});

test('target history rejects contradictory identities and never promotes a wrong-head or stale success', () => {
  const targetId = POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER;
  const history = targetRefusal(null, targetId);
  for (const result of [pass(A), { ...pass(), sourceHead: [B] }, { ...pass(), exactHeadProofOk: false },
    { ...pass(), blocker: 'SOVEREIGN_COMMANDER_NOT_HEALTHY' }]) {
    assert.deepEqual(reducePostSyncTargetFailureHistory(history, { expectedSourceHead: B,
      observedAtUtc: NEXT_OUTCOME_TIME, targetId, result }), history);
  }
  assert.deepEqual(reducePostSyncTargetFailureHistory(history, { expectedSourceHead: B,
    observedAtUtc: '2026-10-31T00:59:59.000Z', targetId, result: pass() }), history);
  const twoTargets = targetRefusal(history, POST_SYNC_REFRESH_TARGETS.UI_4173);
  assert.deepEqual(reducePostSyncTargetFailureHistory(twoTargets, { expectedSourceHead: B,
    observedAtUtc: '2026-10-31T00:58:59.000Z', targetId, result: pass() }), twoTargets);
  assert.deepEqual(reducePostSyncTargetFailureHistory(twoTargets, { expectedSourceHead: B,
    observedAtUtc: NEXT_OUTCOME_TIME, targetId, result: pass(), failureKind: 'RESULT_UNPROVEN' }), twoTargets);
  assert.equal(projectPostSyncTargetFailureHistory(history, { expectedSourceHead: A, nowMs: Date.parse(NEXT_OUTCOME_TIME) }), null);
  const mismatch = targetRefusal(history, targetId, { observedAtUtc: NEXT_OUTCOME_TIME, result: pass(A) });
  assert.equal(mismatch.failures[0].reportedSourceHead, A);
  assert.equal(mismatch.expectedSourceHead, B);
  assert.equal(mismatch.failures[0].failureKind, 'RESULT_UNPROVEN');
});

test('Commander handoff refusals survive the refresh checkpoint and retained history without accepting other strings', async () => {
  for (const blocker of ['SOVEREIGN_COMMANDER_HANDOFF_UNPROVEN', 'SOVEREIGN_COMMANDER_HANDOFF_TARGET_CHANGED',
    'SOVEREIGN_COMMANDER_SUCCESSOR_UNPROVEN', 'SOVEREIGN_COMMANDER_HANDOFF_UNPROVEN_PRIVATE',
    'SOVEREIGN_COMMANDER_TRANSITION_BUSY', 'SOVEREIGN_COMMANDER_TRANSITION_BUSY_PRIVATE']) {
    let history;
    const outcome = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: ['scripts/sovereign-commander-http.mjs'],
      adapters: { refreshSovereignCommander: () => ({ ok: false, sourceHead: B, exactHeadProofOk: true, blocker }) },
      onTargetComplete: (_, observation) => {
        history = reducePostSyncTargetFailureHistory(null, { expectedSourceHead: B, observedAtUtc: OUTCOME_TIME, ...observation });
      },
    });
    assert.equal(outcome.ok, false);
    const retained = projectPostSyncTargetFailureHistory(history, { expectedSourceHead: B, nowMs: Date.parse(NEXT_OUTCOME_TIME) });
    assert.equal(retained.failures.length, 1);
    assert.equal(retained.failures[0].targetId, POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER);
    assert.equal(retained.failures[0].blocker, blocker.endsWith('_PRIVATE') ? 'REFRESH_TARGET_PROOF_FAILED' : blocker);
  }
});

test('target history is bounded closed-schema diagnostic data with no favorable-prefix selection', () => {
  const history = targetRefusal(null, POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER, {
    result: { ok: false, sourceHead: B, blocker: 'PRIVATE_ARBITRARY_UPPERCASE_SECRET', stdout: 'PRIVATE_STDOUT', stderr: 'PRIVATE_STDERR' },
  });
  assert.equal(history.failures[0].blocker, 'REFRESH_TARGET_PROOF_FAILED');
  assert.equal(JSON.stringify(history).includes('PRIVATE_'), false);
  const row = history.failures[0];
  const invalid = [
    { ...history, expectedSourceHead: [B] },
    { ...history, failures: [row, row] },
    { ...history, failures: Array(8).fill(row) },
    ...[{ targetId: 'private-unknown-target' }, { observedAtUtc: '2026-10-31T01:03:00.000Z' },
      { observedAtUtc: 'not-a-time' }, { reportedSourceHead: [B] }, { failureKind: 'HEALTHY' },
      { blocker: 'PRIVATE_ARBITRARY_UPPERCASE_SECRET' },
      { failureKind: 'INVOCATION_FAILED', blocker: 'REFRESH_TARGET_INVOCATION_FAILED', reportedSourceHead: B },
    ].map(change => ({ ...history, failures: [{ ...row, ...change }] })),
  ];
  for (const value of invalid) assert.equal(projectPostSyncTargetFailureHistory(value,
    { expectedSourceHead: B, nowMs: Date.parse(NEXT_OUTCOME_TIME) }), null);
  const stripped = projectPostSyncTargetFailureHistory({ ...history, token: 'PRIVATE_TOKEN',
    failures: [{ ...row, stdout: 'PRIVATE_STDOUT', path: 'PRIVATE_PATH' }] },
  { expectedSourceHead: B, nowMs: Date.parse(NEXT_OUTCOME_TIME) });
  assert.deepEqual(stripped, history);
});

test('terminal target observation distinguishes refusal invocation and missing handler without raw error history', async () => {
  for (const kind of ['RESULT_UNPROVEN', 'INVOCATION_FAILED', 'HANDLER_MISSING']) {
    const observations = [];
    let history = null;
    const adapter = kind === 'HANDLER_MISSING' ? undefined : () => {
      if (kind === 'INVOCATION_FAILED') throw new Error('PRIVATE_RAW_HANDLER_ERROR');
      return { ...pass(), exactHeadProofOk: false, blocker: 'PRIVATE_RAW_HANDLER_DENIAL' };
    };
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: ['main.js'],
      adapters: { refreshUi: adapter }, onTargetComplete: (results, observation) => {
        observations.push({ results, observation });
        history = reducePostSyncTargetFailureHistory(history,
          { expectedSourceHead: B, observedAtUtc: OUTCOME_TIME, ...observation });
      } });
    assert.equal(result.ok, false);
    assert.equal(observations.length, 1);
    assert.equal(observations[0].observation.failureKind, kind);
    assert.equal(history.failures[0].failureKind, kind);
    assert.equal(history.failures[0].reportedSourceHead, kind === 'RESULT_UNPROVEN' ? B : '');
    assert.equal(JSON.stringify(history).includes('PRIVATE_'), false);
  }
});

test('UI failure observation survives the actual refresh invocation and canonical history without authorizing later targets', async () => {
  let history = null;
  const calls = [];
  const execution = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: ['main.js'],
    adapters: {
      refreshUi: ({ afterHead }) => refreshStephanosUi4173({ expectedHead: afterHead,
        currentHeadFn: () => B,
        runStepFn: label => { calls.push(label); if (label === 'verify-current-ui') throw new SyntaxError('PRIVATE_COMMAND_PATH_AND_STACK'); },
        probeHealthFn: async () => { calls.push('health'); return { reachable: false }; },
      }),
      restartBackend: () => { calls.push('backend'); return pass(); },
    },
    onTargetComplete: (results, observation) => {
      assert.deepEqual(results, []);
      history = reducePostSyncTargetFailureHistory(history, { expectedSourceHead: B, observedAtUtc: OUTCOME_TIME, ...observation });
    },
  });
  assert.equal(execution.ok, false);
  assert.equal(execution.exactHeadProofOk, false);
  assert.deepEqual(execution.results, []);
  assert.deepEqual(calls, ['build-current-ui', 'verify-current-ui']);
  const row = history.failures[0];
  assert.equal(row.failureKind, 'INVOCATION_FAILED');
  assert.equal(row.blocker, 'REFRESH_TARGET_INVOCATION_FAILED');
  assert.equal(row.reportedSourceHead, '');
  assert.deepEqual(row.uiRefreshFailure, { phase: 'VERIFY', errorClass: 'SYNTAX_ERROR' });
  assert.doesNotMatch(JSON.stringify(history), /PRIVATE_/);
  assert.deepEqual(projectPostSyncTargetFailureHistory(JSON.parse(JSON.stringify(history)),
    { expectedSourceHead: B, nowMs: Date.parse(NEXT_OUTCOME_TIME) }), history);
});

test('UI failure observation falls back to unknown for unannotated errors and never evaluates diagnostic getters', async () => {
  let accessed = false;
  const withGetter = new Error('PRIVATE_RAW_ERROR');
  Object.defineProperty(withGetter, 'uiRefreshFailure', { get() { accessed = true; throw new Error('PRIVATE_DIAGNOSTIC_GETTER'); } });
  const inherited = Object.create({ phase: 'BUILD', errorClass: 'TYPE_ERROR' });
  const withInherited = Object.assign(new Error('PRIVATE_RAW_ERROR'), { uiRefreshFailure: inherited });
  for (const thrown of [new Error('PRIVATE_UNANNOTATED'), withGetter, withInherited]) {
    let observed;
    const execution = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: ['main.js'],
      adapters: { refreshUi: () => { throw thrown; } }, onTargetComplete: (_, value) => { observed = value; } });
    assert.equal(execution.ok, false);
    assert.deepEqual(observed.uiRefreshFailure, { phase: 'UNKNOWN', errorClass: 'UNKNOWN' });
    assert.doesNotMatch(JSON.stringify(observed), /PRIVATE_/);
  }
  assert.equal(accessed, false);
});

test('UI failure observation preserves legacy absence and ignores diagnostics outside UI invocation failures', () => {
  const raw = { schemaVersion: 'stephanos.post-sync-target-failure-history.v1', expectedSourceHead: B,
    failures: [{ targetId: POST_SYNC_REFRESH_TARGETS.UI_4173, failureKind: 'INVOCATION_FAILED',
      observedAtUtc: OUTCOME_TIME, reportedSourceHead: '', blocker: 'REFRESH_TARGET_INVOCATION_FAILED' }] };
  const project = value => projectPostSyncTargetFailureHistory(value, { expectedSourceHead: B, nowMs: Date.parse(NEXT_OUTCOME_TIME) });
  assert.equal(Object.hasOwn(project(raw).failures[0], 'uiRefreshFailure'), false, 'Do not invent historical phase observations');
  const enriched = { ...raw, failures: [{ ...raw.failures[0], uiRefreshFailure: {
    phase: 'PRIVATE_PHASE', errorClass: 'PRIVATE_CLASS', message: 'PRIVATE_RAW', stack: 'PRIVATE_STACK', path: 'PRIVATE_PATH',
  } }] };
  assert.deepEqual(project(enriched).failures[0].uiRefreshFailure, { phase: 'UNKNOWN', errorClass: 'UNKNOWN' });
  assert.doesNotMatch(JSON.stringify(project(enriched)), /PRIVATE_/);
  for (const change of [
    { targetId: POST_SYNC_REFRESH_TARGETS.BACKEND_8787 },
    { failureKind: 'HANDLER_MISSING', blocker: 'REFRESH_TARGET_HANDLER_MISSING' },
    { failureKind: 'RESULT_UNPROVEN', blocker: 'REFRESH_TARGET_PROOF_FAILED' },
  ]) {
    const other = project({ ...enriched, failures: [{ ...enriched.failures[0], ...change }] });
    assert.equal(Object.hasOwn(other.failures[0], 'uiRefreshFailure'), false);
  }
});

test('UI failure observation reaches the canonical public beacon as bounded historical data only', () => {
  const now = new Date(NEXT_OUTCOME_TIME);
  const history = reducePostSyncTargetFailureHistory(null, { expectedSourceHead: B,
    observedAtUtc: OUTCOME_TIME, targetId: POST_SYNC_REFRESH_TARGETS.UI_4173,
    failureKind: 'INVOCATION_FAILED', uiRefreshFailure: { phase: 'VERIFY', errorClass: 'SYNTAX_ERROR' },
  });
  const input = { timestampUtc: now.toISOString(), afterHead: B, classification: 'REFRESH_READY',
    targetIds: [POST_SYNC_REFRESH_TARGETS.UI_4173], resultTargets: [], exactHeadProofOk: false,
    targetFailureHistory: { ...history, failures: [{ ...history.failures[0],
      uiRefreshFailure: { ...history.failures[0].uiRefreshFailure, message: 'PRIVATE_MESSAGE', stack: 'PRIVATE_STACK',
        path: 'PRIVATE_PATH', command: 'PRIVATE_COMMAND', cause: { token: 'PRIVATE_TOKEN' } },
    }] } };
  const beacon = buildBattleBridgeOutboundBeacon({ sourceHead: B, now, statusRecords: { postSyncRefresh: input } });
  const runtime = beacon.surfaces.find(surface => surface.id === 'postSyncRefresh').runtimeRefresh;
  const row = runtime.targetFailureHistory.failures[0];
  assert.deepEqual(row.uiRefreshFailure, { phase: 'VERIFY', errorClass: 'SYNTAX_ERROR' });
  assert.equal(row.ageMs, 60_000);
  assert.equal(row.historical, true);
  assert.equal(row.diagnosticOnly, true);
  assert.deepEqual(runtime.resultTargets, []);
  assert.equal(runtime.classification, 'REFRESH_READY');
  assert.doesNotMatch(buildBattleBridgeOutboundBeaconBody(beacon), /PRIVATE_/);

  const changed = { ...input, targetFailureHistory: { ...history,
    failures: [{ ...history.failures[0], uiRefreshFailure: { phase: 'BUILD', errorClass: 'SYNTAX_ERROR' } }] } };
  const changedBeacon = buildBattleBridgeOutboundBeacon({ sourceHead: B, now, statusRecords: { postSyncRefresh: changed } });
  assert.notEqual(buildBattleBridgeOutboundBeaconMaterialBody(buildBattleBridgeOutboundBeaconBody(changedBeacon)),
    buildBattleBridgeOutboundBeaconMaterialBody(buildBattleBridgeOutboundBeaconBody(beacon)),
    'A newly observed different phase must remain a material public update');
});

test('UI proof sample crosses actual refresh execution history and public beacon without admitting later targets', async () => {
  let history = null;
  const calls = [];
  const execution = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: ['main.js'],
    adapters: {
      refreshUi: ({ afterHead }) => refreshStephanosUi4173({ expectedHead: afterHead, currentHeadFn: () => B,
        runStepFn: label => { calls.push(label); return true; },
        probeHealthFn: async () => { calls.push('health'); return { reachable: false }; },
        startServerFn: () => { calls.push('start'); return { pid: 123, logPath: 'PRIVATE_STARTUP_PATH' }; },
        waitForExactHeadFn: ({ currentHead }) => waitForExactHeadProof({ currentHead, timeoutMs: 0,
          proofFn: async () => { calls.push('proof'); return { ready: false,
            healthOk: true, distOk: false, gitCommitMatches: true, runtimeMarkerMatches: false,
            health: { token: 'PRIVATE_HEALTH' }, marker: 'PRIVATE_MARKER', command: 'PRIVATE_COMMAND' }; },
        }),
      }),
      restartBackend: () => { calls.push('backend'); return pass(); },
    },
    onTargetComplete: (results, observation) => {
      assert.deepEqual(results, []);
      history = reducePostSyncTargetFailureHistory(history, { expectedSourceHead: B, observedAtUtc: OUTCOME_TIME, ...observation });
    },
  });
  const sample = { outcome: 'NEGATIVE', healthOk: true, distOk: false, gitCommitMatches: true, runtimeMarkerMatches: false };
  assert.equal(execution.ok, false);
  assert.equal(execution.exactHeadProofOk, false);
  assert.deepEqual(execution.results, []);
  assert.deepEqual(calls, ['build-current-ui', 'verify-current-ui', 'health', 'start', 'proof']);
  assert.deepEqual(execution.uiRefreshFailure.proofSample, sample);
  assert.deepEqual(history.failures[0].uiRefreshFailure, { phase: 'EXACT_HEAD_PROOF', errorClass: 'ERROR', proofSample: sample });
  assert.equal(history.failures[0].reportedSourceHead, '');
  const roundtrip = projectPostSyncTargetFailureHistory(JSON.parse(JSON.stringify(history)),
    { expectedSourceHead: B, nowMs: Date.parse(NEXT_OUTCOME_TIME) });
  assert.deepEqual(roundtrip, history);
  const beacon = buildBattleBridgeOutboundBeacon({ sourceHead: B, now: new Date(NEXT_OUTCOME_TIME),
    statusRecords: { postSyncRefresh: { timestampUtc: NEXT_OUTCOME_TIME, afterHead: B,
      classification: 'BLOCKED_REFRESH_FAILED', targetIds: [POST_SYNC_REFRESH_TARGETS.UI_4173],
      resultTargets: [], exactHeadProofOk: false, targetFailureHistory: roundtrip } } });
  const runtime = beacon.surfaces.find(surface => surface.id === 'postSyncRefresh').runtimeRefresh;
  assert.deepEqual(runtime.targetFailureHistory.failures[0].uiRefreshFailure.proofSample, sample);
  assert.equal(runtime.targetFailureHistory.failures[0].diagnosticOnly, true);
  assert.deepEqual(runtime.resultTargets, []);
  assert.doesNotMatch(buildBattleBridgeOutboundBeaconBody(beacon), /PRIVATE_/);
});

test('UI proof sample history projects own booleans only and never evaluates malformed diagnostic getters', () => {
  let getterCalls = 0;
  const noSample = { outcome: 'NO_SAMPLE', healthOk: null, distOk: null, gitCommitMatches: null, runtimeMarkerMatches: null };
  const valid = { outcome: 'NEGATIVE', healthOk: false, distOk: true, gitCommitMatches: false, runtimeMarkerMatches: true };
  const hostile = Object.assign(Object.create({ runtimeMarkerMatches: true }), { outcome: 'NEGATIVE', healthOk: false,
    gitCommitMatches: 'PRIVATE_BOOLEAN', rawError: 'PRIVATE_ERROR', health: { token: 'PRIVATE_HEALTH' } });
  Object.defineProperty(hostile, 'distOk', { get() { getterCalls += 1; throw new Error('PRIVATE_GETTER'); } });
  const outcomeGetter = { get outcome() { getterCalls += 1; throw new Error('PRIVATE_OUTCOME_GETTER'); }, ...valid };
  Object.defineProperty(outcomeGetter, 'outcome', { get() { getterCalls += 1; throw new Error('PRIVATE_OUTCOME_GETTER'); } });
  const proxy = new Proxy(valid, { getOwnPropertyDescriptor() { getterCalls += 1; throw new Error('PRIVATE_PROXY'); } });
  for (const [input, expected] of [
    [hostile, { outcome: 'NEGATIVE', healthOk: false, distOk: null, gitCommitMatches: null, runtimeMarkerMatches: null }],
    [outcomeGetter, noSample], [proxy, noSample], [null, noSample],
    [{ ...valid, outcome: 'PRIVATE_OUTCOME' }, noSample],
    [{ ...valid, outcome: 'THREW' }, { ...noSample, outcome: 'THREW' }],
    [Object.assign([], valid), noSample],
  ]) {
    const history = reducePostSyncTargetFailureHistory(null, { expectedSourceHead: B, observedAtUtc: OUTCOME_TIME,
      targetId: POST_SYNC_REFRESH_TARGETS.UI_4173, failureKind: 'INVOCATION_FAILED',
      uiRefreshFailure: { phase: 'EXACT_HEAD_PROOF', errorClass: 'ERROR', proofSample: input, message: 'PRIVATE_MESSAGE' },
    });
    assert.deepEqual(history.failures[0].uiRefreshFailure.proofSample, expected);
    assert.equal(Object.isFrozen(history.failures[0].uiRefreshFailure.proofSample), true);
    assert.doesNotMatch(JSON.stringify(history), /PRIVATE_/);
  }
  assert.equal(getterCalls, 0);
});

test('UI proof sample history keeps only the latest failure and cannot revive older completed predicates', () => {
  const complete = { outcome: 'NEGATIVE', healthOk: true, distOk: true, gitCommitMatches: true, runtimeMarkerMatches: true };
  const failed = { outcome: 'THREW', healthOk: null, distOk: null, gitCommitMatches: null, runtimeMarkerMatches: null };
  const observe = (previous, observedAtUtc, proofSample) => reducePostSyncTargetFailureHistory(previous,
    { expectedSourceHead: B, observedAtUtc, targetId: POST_SYNC_REFRESH_TARGETS.UI_4173,
      failureKind: 'INVOCATION_FAILED', uiRefreshFailure: { phase: 'EXACT_HEAD_PROOF', errorClass: 'ERROR', proofSample } });
  const earlier = observe(null, OUTCOME_TIME, complete);
  const latest = observe(earlier, NEXT_OUTCOME_TIME, { ...complete, outcome: 'THREW' });
  assert.equal(latest.failures.length, 1);
  assert.deepEqual(latest.failures[0].uiRefreshFailure.proofSample, failed);
  assert.deepEqual(observe(latest, OUTCOME_TIME, complete), latest, 'Older evidence cannot replace the latest refusal');
  assert.deepEqual(projectPostSyncTargetFailureHistory(JSON.parse(JSON.stringify(latest)),
    { expectedSourceHead: B, nowMs: Date.parse(NEXT_OUTCOME_TIME) }), latest);
  assert.equal(latest.historical, true);
  assert.equal(latest.diagnosticOnly, true);
  const body = history => buildBattleBridgeOutboundBeaconBody(buildBattleBridgeOutboundBeacon({ sourceHead: B,
    now: new Date(NEXT_OUTCOME_TIME), statusRecords: { postSyncRefresh: { timestampUtc: NEXT_OUTCOME_TIME,
      afterHead: B, classification: 'BLOCKED_REFRESH_FAILED', targetIds: [POST_SYNC_REFRESH_TARGETS.UI_4173],
      resultTargets: [], exactHeadProofOk: false, targetFailureHistory: history } } }));
  assert.notEqual(buildBattleBridgeOutboundBeaconMaterialBody(body(earlier)),
    buildBattleBridgeOutboundBeaconMaterialBody(body(latest)), 'A changed latest-sample outcome is a material diagnostic update');
});

test('UI proof sample history preserves legacy absence and ignores samples outside the exact-head phase', () => {
  let getterCalls = 0;
  const sample = { outcome: 'NEGATIVE', healthOk: true, distOk: false, gitCommitMatches: true, runtimeMarkerMatches: false };
  const exact = { phase: 'EXACT_HEAD_PROOF', errorClass: 'ERROR' };
  const accessor = { ...exact, get proofSample() { getterCalls += 1; throw new Error('PRIVATE_GETTER'); } };
  for (const input of [exact, accessor, { phase: 'VERIFY', errorClass: 'ERROR', proofSample: sample }]) {
    const history = reducePostSyncTargetFailureHistory(null, { expectedSourceHead: B, observedAtUtc: OUTCOME_TIME,
      targetId: POST_SYNC_REFRESH_TARGETS.UI_4173, failureKind: 'INVOCATION_FAILED', uiRefreshFailure: input });
    assert.equal(Object.hasOwn(history.failures[0].uiRefreshFailure, 'proofSample'), false);
  }
  assert.equal(getterCalls, 0);
});

test('UI proof sample history and public beacon tolerate a revoked diagnostic proxy', () => {
  const { proxy, revoke } = Proxy.revocable({ outcome: 'NEGATIVE', healthOk: true }, {});
  revoke();
  const history = reducePostSyncTargetFailureHistory(null, { expectedSourceHead: B, observedAtUtc: OUTCOME_TIME,
    targetId: POST_SYNC_REFRESH_TARGETS.UI_4173, failureKind: 'INVOCATION_FAILED',
    uiRefreshFailure: { phase: 'EXACT_HEAD_PROOF', errorClass: 'ERROR', proofSample: proxy } });
  const noSample = { outcome: 'NO_SAMPLE', healthOk: null, distOk: null, gitCommitMatches: null, runtimeMarkerMatches: null };
  assert.deepEqual(history.failures[0].uiRefreshFailure.proofSample, noSample);
  assert.equal(history.failures[0].blocker, 'REFRESH_TARGET_INVOCATION_FAILED');
  assert.equal(history.failures[0].reportedSourceHead, '');
  const beacon = buildBattleBridgeOutboundBeacon({ sourceHead: B, now: new Date(NEXT_OUTCOME_TIME),
    statusRecords: { postSyncRefresh: { timestampUtc: NEXT_OUTCOME_TIME, afterHead: B,
      classification: 'BLOCKED_REFRESH_FAILED', targetIds: [POST_SYNC_REFRESH_TARGETS.UI_4173],
      resultTargets: [], exactHeadProofOk: false, targetFailureHistory: history } } });
  const runtime = beacon.surfaces.find(surface => surface.id === 'postSyncRefresh').runtimeRefresh;
  assert.deepEqual(runtime.targetFailureHistory.failures[0].uiRefreshFailure.proofSample, noSample);
  assert.deepEqual(runtime.resultTargets, []);
});

test('checkpoint publication failure after a proven handler is never a target invocation failure', async () => {
  const targetId = POST_SYNC_REFRESH_TARGETS.UI_4173;
  const otherTarget = POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER;
  let history = targetRefusal(targetRefusal(null, targetId), otherTarget);
  const otherFailure = history.failures.find(row => row.targetId === otherTarget);
  const observations = [];
  const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: ['main.js'],
    adapters: { refreshUi: () => pass() }, onTargetComplete: (results, observation) => {
      observations.push(observation);
      history = reducePostSyncTargetFailureHistory(history,
        { expectedSourceHead: B, observedAtUtc: NEXT_OUTCOME_TIME, ...observation });
      throw new Error('PRIVATE_STATUS_WRITE_ERROR');
    } });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, `REFRESH_CHECKPOINT_PUBLICATION_FAILED:${targetId}`);
  assert.equal(result.results[0].ok, true);
  assert.equal(observations.length, 1);
  assert.equal(observations[0].failureKind, '');
  assert.deepEqual(history.failures, [otherFailure]);
  assert.equal(JSON.stringify(result).includes('PRIVATE_'), false);
});

test('fixed native inspector uses the existing guarded Commander refresh and its exact fixture has no runtime action', async () => {
  const parent = 'scripts/sovereign-fixed-runtime-parent-v1.mjs';
  const fixture = 'scripts/fixtures/sovereign-fixed-runtime-inspection-diagnostics-fixture-v1.mjs';
  const plan = classifyPostSyncRefresh([parent, fixture, 'scripts/sovereign-fixed-runtime-parent-v1.test.mjs']);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.noRuntimePathCount, 2);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  assert.equal(classifyPostSyncRefresh([fixture]).classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  let calls = 0;
  const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: [parent, fixture],
    adapters: { refreshSovereignCommander: () => { calls++; return { ok: false, exactHeadProofOk: false,
      blocker: 'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN' }; } } });
  assert.equal(calls, 1);
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN');
});

test('native inspector classification remains exact and refuses unknown neighboring runtime or fixture paths', () => {
  for (const path of ['scripts/sovereign-fixed-runtime-parent-v2.mjs',
    'scripts/sovereign-fixed-runtime-extra.mjs',
    'scripts/fixtures/sovereign-fixed-runtime-inspection-diagnostics-fixture-v2.mjs']) {
    const plan = classifyPostSyncRefresh([path]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.equal(plan.automaticExecutionAllowed, false);
  }
});

test('Sovereign control runtime imports share their existing Commander lifecycle for every changed subset', () => {
  // The watchdog owns the relay, which statically imports the consumer, which
  // statically imports the inspector. The inspector's CLI is not its only loader.
  for (let mask = 1; mask < 1 << SOVEREIGN_RELAY_CONTROL_RUNTIME_PATHS.length; mask++) {
    const paths = SOVEREIGN_RELAY_CONTROL_RUNTIME_PATHS.filter((_, index) => mask & (1 << index));
    for (const changedPaths of [paths, [...paths].reverse(), [...paths, ...paths],
      paths.map(path => path.replaceAll('/', '\\'))]) {
      const plan = classifyPostSyncRefresh(changedPaths);
      assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
      assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
      assert.equal(plan.noRuntimePathCount, 0);
      assert.equal(plan.unknownPathCount, 0);
      assert.equal(plan.unsafePathCount, 0);
      assert.equal(plan.openClawApprovalRequired, false);
      assert.equal(plan.automaticExecutionAllowed, true);
    }
  }
});

test('Sovereign control runtime cannot complete from natural reload without its existing Commander handler', async () => {
  for (const path of SOVEREIGN_RELAY_CONTROL_RUNTIME_PATHS) {
    let naturalCalls = 0;
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths: [path],
      adapters: { confirmNaturalReload: () => { naturalCalls++; return pass(); } } });
    assert.equal(result.ok, false);
    assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED);
    assert.equal(result.blocker, `REFRESH_HANDLER_MISSING:${POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER}`);
    assert.equal(result.exactHeadProofOk, false);
    assert.deepEqual(result.results, []);
    assert.equal(naturalCalls, 0);
  }
});

test('Sovereign control runtime preserves existing native refusal and exact-head proof requirements', async () => {
  for (const outcome of [
    { result: { ok: false, exactHeadProofOk: false, blocker: 'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN' },
      blocker: 'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN' },
    { result: pass(A), blocker: `REFRESH_PROOF_FAILED:${POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER}` },
    { result: { ...pass(), exactHeadProofOk: false }, blocker: `REFRESH_PROOF_FAILED:${POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER}` },
  ]) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths: SOVEREIGN_RELAY_CONTROL_RUNTIME_PATHS,
      adapters: {
        refreshSovereignCommander: ({ targetId }) => { calls.push(targetId); return outcome.result; },
        confirmNaturalReload: () => { assert.fail('Cached relay imports cannot fall through to natural reload'); },
      } });
    assert.equal(result.ok, false);
    assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED);
    assert.equal(result.blocker, outcome.blocker);
    assert.equal(result.exactHeadProofOk, false);
    assert.deepEqual(calls, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  }
});

test('unregistered Sovereign control runtime neighbors block before any existing target is invoked', async () => {
  for (const unknown of [
    'scripts/battle-bridge-sovereign-relay-daemon-extra.mjs',
    'scripts/control-tower-build-consumer-v2.mjs',
    'scripts/sovereign-commander-native-inspect-v2.mjs',
    'scripts/unregistered-runtime.mjs',
  ]) {
    const changedPaths = [...SOVEREIGN_RELAY_CONTROL_RUNTIME_PATHS, unknown];
    const plan = classifyPostSyncRefresh(changedPaths);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(plan.internal.unknownPaths, [unknown]);
    assert.equal(plan.automaticExecutionAllowed, false);
    let calls = 0;
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths,
      adapters: { refreshSovereignCommander: () => { calls++; return pass(); } } });
    assert.equal(result.ok, false);
    assert.equal(result.blocker, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(result.results, []);
    assert.equal(calls, 0);
  }
});

test('merged PR3333 full 43-path range selects existing owners and retains the separate plugin activation gate', async () => {
  // Exact merged 78899d5..30ba156 range; no Git or host execution is needed.
  const beforeHead = '78899d5f6298f6ca1df1f1ee080194d532d52415';
  const afterHead = '30ba1567ba01e77fd7f4db421cc3133abc258e1b';
  const changedPaths = [
    '.github/workflows/stephanos-control-tower-build.yml',
    'apps/stephanos-ai/controlSurface.mjs',
    'apps/stephanos-ai/index.html',
    'apps/stephanos-ai/workspace.css',
    'apps/stephanos-ai/workspace.js',
    'docs/architecture/control-tower-build-start-v1.md',
    'docs/architecture/sovereign-conversational-control-v1.md',
    'package.json',
    'plugins/sovereign-commander/.codex-plugin/plugin.json',
    'plugins/sovereign-commander/plugin.json',
    'plugins/sovereign-commander/skills/repair-stephanos-continuously/SKILL.md',
    'plugins/sovereign-commander/skills/saturated-mailbox-sovereign-recovery/SKILL.md',
    'plugins/sovereign-commander/skills/use-sovereign-commander/SKILL.md',
    'plugins/sovereign-commander/skills/use-sovereign-commander/references/conversational-control-v1.md',
    'plugins/sovereign-commander/skills/verify-sovereign-runtime/SKILL.md',
    'scripts/battle-bridge-sovereign-relay-daemon.mjs',
    'scripts/canonical-mailbox-control-tower-observation.test.mjs',
    'scripts/canonical-mailbox-execution-ledger-v1.mjs',
    'scripts/control-tower-build-consumer-v1.mjs',
    'scripts/control-tower-build-consumer-v1.test.mjs',
    'scripts/sovereign-commander-native-inspect.mjs',
    'scripts/sovereign-commander-native-inspect.test.mjs',
    'shared/agents/controlTowerBuildBeaconFactsV1.mjs',
    'shared/agents/controlTowerBuildBeaconFactsV1.test.mjs',
    'shared/agents/controlTowerBuildReaderV1.mjs',
    'shared/agents/controlTowerBuildReaderV1.test.mjs',
    'shared/agents/controlTowerBuildRequestV1.mjs',
    'shared/agents/controlTowerBuildRequestV1.test.mjs',
    'shared/agents/controlTowerRequestObservationV1.mjs',
    'shared/agents/controlTowerRequestObservationV1.test.mjs',
    'shared/agents/originalSourceCustodyInspectionV1.test.mjs',
    'shared/agents/sovereignCommanderDesktopPlugin.test.mjs',
    'shared/agents/sovereignControlConversationV1.mjs',
    'shared/agents/sovereignControlConversationV1.test.mjs',
    'shared/agents/sovereignControlSystemStatusV1.mjs',
    'shared/agents/sovereignControlSystemStatusV1.test.mjs',
    'shared/agents/stephanosConversationRouterV1.mjs',
    'stephanos-server/routes/ai.js',
    'stephanos-server/services/sovereignControlConversationService.js',
    'stephanos-server/services/sovereignControlConversationService.test.js',
    'tests/stephanos-ai-control-surface.test.mjs',
    'tests/stephanos-ai-sovereign-control.browser.test.mjs',
    'tests/stephanos-conversation-router-v1.test.mjs',
  ];
  const expectedTargets = [
    POST_SYNC_REFRESH_TARGETS.UI_4173,
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
    POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ];
  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(plan.changedPathCount, 43);
  assert.equal(new Set(changedPaths).size, 43);
  assert.equal(plan.noRuntimePathCount, 23);
  assert.deepEqual(plan.internal.unknownPaths, []);
  assert.equal(plan.unsafePathCount, 0);
  assert.equal(plan.openClawApprovalRequired, false);
  assert.equal(plan.automaticExecutionAllowed, true);
  assert.equal(plan.pluginHostActivationRequired, true);
  assert.deepEqual(plan.targetIds, expectedTargets);

  const calls = [];
  const proveTarget = ({ targetId }) => { calls.push(targetId); return { ...pass(afterHead),
    ...(targetId === POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER ? { sovereignRelayProof: relayProof(afterHead) } : {}) }; };
  const result = await executePostSyncRefreshPlan({ beforeHead, afterHead, changedPaths,
    adapters: { refreshUi: proveTarget, restartBackend: proveTarget, restartMissionWorker: proveTarget,
      refreshSovereignCommander: proveTarget, confirmNaturalReload: proveTarget } });
  assert.deepEqual(calls, expectedTargets);
  assert.equal(result.ok, false);
  assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED);
  assert.equal(result.blocker, 'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN');
  assert.equal(result.exactHeadProofOk, false);
  assert.equal(result.safeRefreshesCompleted, true);
  assert.equal(result.pluginHostActivationRequired, true);
});

test('relay source proof is required before fresh success checkpoint history and serialized resume', async () => {
  const targetId = POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER;
  const invalidProofs = [undefined, null, {}, ...[
    { watchdogSucceeded: false }, { healthy: false }, { sourceHead: A }, { sourceHeadMatchesLive: false },
    { processCount: 0 }, { processCount: 2 }, { processCount: '1' },
    { heartbeatAgeSeconds: -1 }, { heartbeatAgeSeconds: 31 }, { heartbeatAgeSeconds: '2' },
    { blocker: 'SOVEREIGN_RELAY_DAEMON_STALE_RECYCLE_FAILED' }, { extra: 'PRIVATE_VALUE' },
  ].map(change => ({ ...relayProof(), ...change }))];
  for (const sovereignRelayProof of invalidProofs) {
    let history = null;
    const blocked = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths: SOVEREIGN_RELAY_CONTROL_RUNTIME_PATHS,
      adapters: { refreshSovereignCommander: () => ({ ...pass(), sovereignRelayProof }) },
      onTargetComplete: (rows, observation) => {
        assert.equal(rows[0].ok, false);
        assert.equal(observation.failureKind, 'RESULT_UNPROVEN');
        history = reducePostSyncTargetFailureHistory(history, { expectedSourceHead: B,
          observedAtUtc: OUTCOME_TIME, ...observation });
      } });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.blocker, 'SOVEREIGN_RELAY_REFRESH_PROOF_UNPROVEN');
    assert.equal(history.failures[0].blocker, blocked.blocker);
    let calls = 0;
    const repaired = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths: SOVEREIGN_RELAY_CONTROL_RUNTIME_PATHS,
      completedResults: [{ targetId, ...pass(), sovereignRelayProof }],
      adapters: { refreshSovereignCommander: () => { calls++; return { ...pass(), sovereignRelayProof: relayProof() }; } } });
    assert.equal(calls, 1, 'Generic or malformed old proof cannot skip the existing owner');
    assert.equal(repaired.ok, true);
    const persisted = JSON.parse(JSON.stringify(buildPostSyncRefreshProjection(repaired, { beforeHead: A, afterHead: B })));
    assert.equal(persisted.sovereignRelayRefreshRequired, true);
    assert.deepEqual(persisted.resultTargets[0].sovereignRelayProof, relayProof());
    const resumed = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths: SOVEREIGN_RELAY_CONTROL_RUNTIME_PATHS, completedResults: persisted.resultTargets,
      adapters: { refreshSovereignCommander: () => { assert.fail('Validated same-head proof must resume'); } } });
    assert.equal(resumed.ok, true);
    assert.equal(resumed.results[0].resumed, true);
  }
});

test('retained relay obligation survives a net revert without making unrelated Commander refresh relay-mandatory', async () => {
  const targetId = POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER;
  const unrelated = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
    changedPaths: ['scripts/sovereign-commander-http.mjs'], adapters: { refreshSovereignCommander: () => pass() } });
  assert.equal(unrelated.ok, true);
  assert.equal(unrelated.plan.sovereignRelayRefreshRequired, false);
  const retained = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
    changedPaths: ['docs/reverted-runtime.md'], sovereignRelayRefreshRequired: true,
    adapters: { refreshSovereignCommander: () => ({ ...pass(), sovereignRelayProof: relayProof() }) } });
  assert.equal(retained.ok, true);
  assert.deepEqual(retained.plan.targetIds, [targetId]);
  assert.equal(retained.plan.sovereignRelayRefreshRequired, true);
  const blocked = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
    changedPaths: ['scripts/unregistered-runtime.mjs'], sovereignRelayRefreshRequired: true,
    adapters: { refreshSovereignCommander: () => { assert.fail('Retained debt cannot exempt unknown source'); } } });
  assert.equal(blocked.blocker, 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
});

test('Git changed-path status parser includes deletions and both rename sides', () => {
  const parsed = parseGitChangedPathStatus([
    'D\tstephanos-server/server.js',
    'R100\tstephanos-server/legacy.js\tdocs/legacy.md',
    'M\tmain.js',
  ].join('\n'));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.paths, [
    'stephanos-server/server.js',
    'stephanos-server/legacy.js',
    'docs/legacy.md',
    'main.js',
  ]);
  assert.equal(parseGitChangedPathStatus('R100\tonly-one-path').ok, false);
});

test('classifies docs and tests as no-runtime changes', () => {
  const plan = classifyPostSyncRefresh(['docs/runbook.md', 'scripts/example.test.mjs']);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(plan.targetIds, []);
  assert.equal(plan.noRuntimePathCount, 2);
});

test('Button Five Xbox launcher test is offline while exact launchers remain fresh-invocation only', () => {
  const fixture = 'scripts/windows/test-starfield-vr-xbox-steam-profile.ps1';
  const plan = classifyPostSyncRefresh([fixture]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(plan.internal.noRuntimePaths, [fixture]);
  assert.deepEqual(plan.targetIds, []);
  const launchers = [
    'scripts/windows/launch-starfield-vr-with-splash.ps1',
    'scripts/windows/launch-starfield-vr.ps1',
  ];
  const delta = classifyPostSyncRefresh([...launchers, fixture]);
  assert.equal(delta.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(delta.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(delta.unknownPathCount, 0);
  const sibling = fixture.replace('.ps1', '-v2.ps1');
  const unknown = classifyPostSyncRefresh([...launchers, fixture, sibling]);
  assert.equal(unknown.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.deepEqual(unknown.internal.unknownPaths, [sibling]);
  assert.equal(unknown.automaticExecutionAllowed, false);
  const unsafe = classifyPostSyncRefresh([fixture, '../' + fixture]);
  assert.equal(unsafe.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  assert.equal(unsafe.automaticExecutionAllowed, false);
});

test('one-shot PR estate source is no-runtime, but unregistered sibling scripts stay blocked', () => {
  const exact = classifyPostSyncRefresh(['scripts/pr-estate-reconcile.mjs']);
  assert.equal(exact.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(exact.targetIds, []);
  assert.equal(exact.noRuntimePathCount, 1);
  assert.equal(exact.unknownPathCount, 0);
  const sibling = classifyPostSyncRefresh(['scripts/pr-estate-reconcile-unregistered.mjs']);
  assert.equal(sibling.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.deepEqual(sibling.internal.unknownPaths, ['scripts/pr-estate-reconcile-unregistered.mjs']);
  assert.equal(sibling.automaticExecutionAllowed, false);
});

test('imported Stephanos card stylesheet requires exact UI refresh without widening shared styles', () => {
  const css = 'shared/styles/stephanos-card-layout.css';
  const exact = classifyPostSyncRefresh([css, 'stephanos-ui/src/main.jsx']);
  assert.equal(exact.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(exact.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173]);
  assert.equal(exact.unknownPathCount, 0);
  const sibling = classifyPostSyncRefresh(['shared/styles/stephanos-card-layout-other.css']);
  assert.equal(sibling.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.deepEqual(sibling.internal.unknownPaths, ['shared/styles/stephanos-card-layout-other.css']);
});

test('both exact 9 November unknowns clear while Spatial host and unsafe-path holds survive', () => {
  const sources = ['scripts/pr-estate-reconcile.mjs', 'shared/styles/stephanos-card-layout.css'];
  const clear = classifyPostSyncRefresh(sources);
  assert.equal(clear.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(clear.unknownPathCount, 0);
  assert.equal(clear.noRuntimePathCount, 1);
  assert.deepEqual(clear.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173]);
  const spatial = classifyPostSyncRefresh([...sources, 'scripts/spatial-window-host.mjs']);
  assert.equal(spatial.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
  assert.equal(spatial.spatialAdoptionRequired, true);
  assert.equal(spatial.unknownPathCount, 0);
  assert.deepEqual(spatial.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173]);
  const unsafe = classifyPostSyncRefresh([...sources, '../untrusted.js']);
  assert.equal(unsafe.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  assert.equal(unsafe.unsafePathCount, 1);
  assert.equal(unsafe.automaticExecutionAllowed, false);
});

test('classifies the exact GitHub-hosted review toolchain as no-runtime', () => {
  const hostedReviewPaths = [
    'scripts/exact-head-qualified-escalation-v1.mjs',
    'scripts/exact-head-review.mjs',
    'scripts/exact-head-review-dispatch.mjs',
    'scripts/exact-head-review-current-main-admission-v1.mjs',
    'scripts/bind-independent-review-handoff-provenance-v1.mjs',
    'scripts/retry-independent-review.mjs',
    'scripts/launch-missing-independent-review-v1.mjs',
    'scripts/recover-successful-independent-review-v1.mjs',
  ];
  const plan = classifyPostSyncRefresh(hostedReviewPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(plan.targetIds, []);
  assert.equal(plan.noRuntimePathCount, hostedReviewPaths.length);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('classifies the exact GitHub-hosted mobile recovery attester as no-runtime', () => {
  const plan = classifyPostSyncRefresh([
    '.github/workflows/battle-bridge-mobile-recovery-attestation-v1.yml',
    'scripts/battle-bridge-mobile-recovery-attestation-v1.mjs',
    'scripts/battle-bridge-mobile-recovery-attestation-v1.test.mjs',
  ]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(plan.targetIds, []);
  assert.equal(plan.noRuntimePathCount, 3);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('mobile recovery attester allowance remains exact and does not admit arbitrary scripts', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/battle-bridge-mobile-recovery-attestation-v1-unregistered.mjs',
  ]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.deepEqual(plan.targetIds, []);
  assert.equal(plan.unknownPathCount, 1);
  assert.equal(plan.automaticExecutionAllowed, false);
});

test('hosted review dispatch changes do not poison unrelated safe runtime refresh targets', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/exact-head-review.mjs',
    'scripts/exact-head-review-dispatch.mjs',
    'shared/agents/unattendedReadinessV1.mjs',
  ]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
  ]);
  assert.equal(plan.noRuntimePathCount, 2);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('deterministic hosted review engine exemption is exact and keeps resident adoption gates', () => {
  const review = 'scripts/exact-head-review.mjs';
  const only = classifyPostSyncRefresh([review]);
  assert.equal(only.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(only.targetIds, []);
  assert.equal(only.noRuntimePathCount, 1);
  assert.equal(only.unknownPathCount, 0);
  assert.equal(only.automaticExecutionAllowed, true);
  const sibling = 'scripts/exact-head-review-unregistered.mjs';
  const unknown = classifyPostSyncRefresh([review, sibling, 'stephanos-server/server.js']);
  assert.deepEqual(unknown.internal.unknownPaths, [sibling]);
  assert.equal(unknown.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.equal(unknown.automaticExecutionAllowed, false);
  const spatial = classifyPostSyncRefresh([review, 'scripts/spatial-window-host.mjs', 'stephanos-server/server.js']);
  assert.equal(spatial.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
  assert.equal(spatial.spatialAdoptionRequired, true);
  assert.equal(spatial.unknownPathCount, 0);
  const openClaw = classifyPostSyncRefresh([review, 'scripts/battle-bridge-github-sync-policy.mjs', 'stephanos-server/server.js']);
  assert.equal(openClaw.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.APPROVAL_REQUIRED_OPENCLAW);
  assert.equal(openClaw.openClawApprovalRequired, true);
  assert.equal(openClaw.unknownPathCount, 0);
  const unsafe = classifyPostSyncRefresh([review, '../untrusted.js']);
  assert.equal(unsafe.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  assert.equal(unsafe.automaticExecutionAllowed, false);
});

test('classifies UI backend worker and natural reload targets deterministically', () => {
  const plan = classifyPostSyncRefresh([
    'stephanos-ui/src/main.jsx',
    'stephanos-server/server.js',
    'shared/agents/missionOrchestratorV1.mjs',
    'scripts/battle-bridge-github-command-mailbox.mjs',
  ]);
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.UI_4173,
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
    POST_SYNC_REFRESH_TARGETS.GITHUB_MAILBOX,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ]);
});


test('continuous repair script is a natural-reload source and never becomes an unclassified runtime blocker', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/sovereign-commander-stephanos-repair.mjs',
    'scripts/sovereign-commander-stephanos-repair.test.mjs',
  ]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.deepEqual(plan.internal.unknownPaths, []);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('the existing Starfield splash monitor closure adopts source without starting a game', () => {
  const directory = 'scripts/windows/starfield-native-monitor/';
  const runtime = [
    'splash_monitor_bridge.py',
    'run_native_eye_output_monitor.py',
    'start_native_eye_output_session.py',
    'analyze_native_eye_output_session.py',
    'analyze_paired_source_session.py',
    'monitor_session_custody.py',
    'paired_session_adapter.py',
  ].map(name => directory + name);
  const fixtures = [
    'test_splash_monitor_bridge.py',
    'test_run_native_eye_output_monitor.py',
    'test_start_native_eye_output_session.py',
    'test_analyze_native_eye_output_session.py',
    'test_analyze_paired_source_session.py',
    'test_monitor_session_custody.py',
    'test_paired_session_adapter.py',
  ].map(name => directory + name);
  fixtures.push('scripts/windows/Test-StarfieldMonitorSplash.ps1');
  const plan = classifyPostSyncRefresh([
    'scripts/windows/launch-starfield-vr-with-splash.ps1',
    ...runtime,
    ...fixtures,
  ]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.noRuntimePathCount, fixtures.length);
  assert.equal(plan.automaticExecutionAllowed, true);

  for (const unexpected of ['splash_monitor_bridge_v2.py', 'launch_game.py', 'test_unreviewed.py']) {
    const refused = classifyPostSyncRefresh([directory + unexpected]);
    assert.equal(refused.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(refused.internal.unknownPaths, [directory + unexpected]);
    assert.equal(refused.automaticExecutionAllowed, false);
  }
  const neighboringFixture = classifyPostSyncRefresh(['scripts/windows/Test-StarfieldMonitorSplashV2.ps1']);
  assert.equal(neighboringFixture.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.equal(neighboringFixture.automaticExecutionAllowed, false);
});

test('the complete Starfield monitor delivery change set has no unclassified probe', () => {
  const changedPaths = [
    '.gitattributes',
    '.github/workflows/sovereign-commander-capability-parity.yml',
    'scripts/starfield-native-monitor-source.test.mjs',
    'scripts/starfield-vr-delivery-truth-probe.mjs',
    'scripts/starfield-vr-delivery-truth-probe.test.mjs',
    'scripts/starfield-vr-launcher-source.test.mjs',
    'scripts/starfield-vr-monitor-splash.test.mjs',
    'scripts/starfield-vr-provider-cockpit.test.mjs',
    'scripts/windows/Test-StarfieldMonitorSplash.ps1',
    'scripts/windows/launch-starfield-vr-with-splash.ps1',
    'scripts/windows/starfield-native-monitor/README.md',
    'scripts/windows/starfield-native-monitor/analyze_native_eye_output_session.py',
    'scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py',
    'scripts/windows/starfield-native-monitor/splash_monitor_bridge.py',
    'scripts/windows/starfield-native-monitor/start_native_eye_output_session.py',
    'scripts/windows/starfield-native-monitor/test_analyze_native_eye_output_session.py',
    'scripts/windows/starfield-native-monitor/test_run_native_eye_output_monitor.py',
    'scripts/windows/starfield-native-monitor/test_splash_monitor_bridge.py',
    'scripts/windows/starfield-native-monitor/test_start_native_eye_output_session.py',
    'shared/agents/postSyncRuntimeRefreshCoordinator.mjs',
    'shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs',
    'shared/agents/starfieldVrBattleBridgeMailboxV1.mjs',
    'shared/agents/starfieldVrBattleBridgeMailboxV1.test.mjs',
  ];
  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(plan.unknownPathCount, 0);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER, POST_SYNC_REFRESH_TARGETS.GITHUB_MAILBOX,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(plan.automaticExecutionAllowed, true);

  const probe = classifyPostSyncRefresh(['scripts/starfield-vr-delivery-truth-probe.mjs']);
  assert.deepEqual(probe.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(probe.automaticExecutionAllowed, true);
  for (const unknown of ['scripts/starfield-vr-delivery-truth-probe-v2.mjs',
    'scripts/Starfield-vr-delivery-truth-probe.mjs', 'scripts/windows/starfield-vr-delivery-truth-probe.mjs']) {
    const refused = classifyPostSyncRefresh([...changedPaths, unknown]);
    assert.equal(refused.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(refused.internal.unknownPaths, [unknown]);
    assert.equal(refused.automaticExecutionAllowed, false);
  }
});

test('exact six-path mailbox starvation delivery is installable through natural reload', () => {
  const plan = classifyPostSyncRefresh([
    '.github/workflows/battle-bridge-mailbox-outbox-starvation-v1.yml',
    'scripts/battle-bridge-github-command-mailbox-outbox-guard-v1.mjs',
    'scripts/battle-bridge-github-command-mailbox-outbox-guard-v1.test.mjs',
    'scripts/battle-bridge-github-command-mailbox.mjs',
    'scripts/battle-bridge-github-command-mailbox.test.mjs',
    'scripts/windows/run-battle-bridge-github-command-mailbox-hidden.ps1',
  ]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.GITHUB_MAILBOX,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ]);
  assert.equal(plan.changedPathCount, 6);
  assert.equal(plan.noRuntimePathCount, 3);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('complete mailbox ledger and guardian-chain repair range has no unclassified runtime path', () => {
  const changedPaths = [
    '.github/workflows/battle-bridge-mailbox-outbox-starvation-v1.yml',
    'scripts/battle-bridge-github-command-mailbox-outbox-guard-v1.mjs',
    'scripts/battle-bridge-github-command-mailbox-outbox-guard-v1.test.mjs',
    'scripts/battle-bridge-github-command-mailbox-with-receipt-index.test.mjs',
    'scripts/battle-bridge-github-command-mailbox.mjs',
    'scripts/battle-bridge-github-command-mailbox.test.mjs',
    'scripts/battle-bridge-recovery-mesh-guardian.test.mjs',
    'scripts/windows/install-battle-bridge-github-command-mailbox.ps1',
    'scripts/windows/run-battle-bridge-github-command-mailbox-hidden.ps1',
    'scripts/windows/run-battle-bridge-recovery-mesh-guardian-hidden.ps1',
    'shared/agents/postSyncRuntimeRefreshCoordinator.mjs',
    'shared/agents/postSyncRuntimeRefreshCoordinator.test.mjs',
    'shared/agents/windowsAuthorityMailboxRecoveryGuardianReviewV1.mjs',
    'shared/agents/windowsAuthorityMailboxRecoveryGuardianReviewV1.test.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1.mjs',
  ];
  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.GITHUB_MAILBOX,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ]);
  assert.equal(plan.changedPathCount, changedPaths.length);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('merged #3302 saturated-mailbox foundation has no unclassified uninstalled source', () => {
  const changedPaths = [
    'docs/architecture/canonical-mailbox-saturated-control-v1.md',
    'scripts/battle-bridge-github-command-mailbox-outbox-guard-v1.mjs',
    'scripts/canonical-mailbox-execution-ledger-v1.mjs',
    'scripts/canonical-mailbox-rotation-drain-inputs-v2.test.mjs',
    'scripts/canonical-mailbox-rotation-transaction-v2.mjs',
    'scripts/canonical-mailbox-rotation-transaction-v2.test.mjs',
    'scripts/sovereign-commander-native-inspect.test.mjs',
    'shared/agents/canonicalMailboxNativeEvidenceCodecV2.mjs',
    'shared/agents/canonicalMailboxNativeEvidenceCodecV2.test.mjs',
    'shared/agents/canonicalMailboxNativeEvidenceEnrollmentV2.mjs',
    'shared/agents/canonicalMailboxNativeEvidenceVerifierV2.mjs',
    'shared/agents/canonicalMailboxNativeEvidenceVerifierV2.test.mjs',
    'shared/agents/canonicalMailboxRotationOwnerControlGitHubV2.mjs',
    'shared/agents/canonicalMailboxRotationOwnerControlGitHubV2.test.mjs',
    'shared/agents/canonicalMailboxRotationOwnerControlV2.mjs',
    'shared/agents/canonicalMailboxRotationOwnerControlV2.test.mjs',
    'shared/agents/canonicalMailboxRotationPublicDrainInputsV2.test.mjs',
    'shared/agents/canonicalMailboxSaturatedPhaseModelV2.mjs',
    'shared/agents/canonicalMailboxSaturatedPhaseModelV2.test.mjs',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidence/CanonicalMailboxNativeEvidenceProducer.cs',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidence/README.md',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidence/Stephanos.CanonicalMailboxNativeEvidence.csproj',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidence/THIRD_PARTY_NOTICES.txt',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidence/packages.lock.json',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidence/tests/NativeEvidenceInteropFixture.cs',
    'src/windows/Stephanos.CanonicalMailboxNativeEvidence/tests/native-producer.test.mjs',
  ];
  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
  assert.ok(plan.internal.noRuntimePaths.includes('src/windows/Stephanos.CanonicalMailboxNativeEvidence/CanonicalMailboxNativeEvidenceProducer.cs'));
  assert.ok(plan.internal.noRuntimePaths.includes('src/windows/Stephanos.CanonicalMailboxNativeEvidence/Stephanos.CanonicalMailboxNativeEvidence.csproj'));
  assert.ok(plan.internal.noRuntimePaths.includes('src/windows/Stephanos.CanonicalMailboxNativeEvidence/packages.lock.json'));
  assert.ok(plan.targetIds.includes(POST_SYNC_REFRESH_TARGETS.BACKEND_8787));
  assert.ok(plan.targetIds.includes(POST_SYNC_REFRESH_TARGETS.MISSION_WORKER));
  assert.ok(plan.targetIds.includes(POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD));
  assert.deepEqual(plan.internal.unknownPaths, []);
});

test('mailbox native source-only allowance stays bounded to the exact project prefix', () => {
  const neighbor = classifyPostSyncRefresh(['src/windows/Stephanos.CanonicalMailboxNativeEvidenceV3/Producer.cs']);
  assert.equal(neighbor.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.deepEqual(neighbor.internal.unknownPaths, ['src/windows/Stephanos.CanonicalMailboxNativeEvidenceV3/Producer.cs']);
});

test('mailbox runtime changes require a fresh mailbox process before natural reload proof', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A,
    afterHead: B,
    changedPaths: ['scripts/battle-bridge-github-command-mailbox.mjs'],
    adapters: {
      restartGitHubMailbox: async () => { calls.push('mailbox'); return pass(); },
      confirmNaturalReload: async () => { calls.push('natural'); return pass(); },
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['mailbox', 'natural']);
});

test('launcher-critical shell sources select the UI refresh target', () => {
  for (const path of [
    'main.js',
    'style.css',
    'modules/command-deck/command-deck.js',
    'system/module_loader.js',
    'system/workspace.js',
  ]) {
    const plan = classifyPostSyncRefresh([path]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
    assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173]);
  }
});

test('canonical launcher stylesheet requires served UI proof and cannot use natural reload proof', async () => {
  const calls = [];
  const stale = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: ['style.css'],
    adapters: {
      refreshUi: async () => { calls.push('ui'); return pass(A); },
      confirmNaturalReload: async () => { calls.push('natural'); return pass(); },
    },
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.exactHeadProofOk, false);
  assert.equal(stale.blocker, `REFRESH_PROOF_FAILED:${POST_SYNC_REFRESH_TARGETS.UI_4173}`);
  assert.deepEqual(calls, ['ui']);

  const missing = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: ['style.css'],
    adapters: { confirmNaturalReload: () => assert.fail('Stylesheet needs the served UI owner') },
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.blocker, `REFRESH_HANDLER_MISSING:${POST_SYNC_REFRESH_TARGETS.UI_4173}`);
});

test('Control Tower launcher update refreshes its established owners while retaining Spatial adoption debt', async () => {
  const changedPaths = [
    'apps/control-tower/app.json', 'apps/control-tower/index.html', 'apps/index.json',
    'main.js', 'modules/command-deck/command-deck.js', 'style.css',
    'shared/runtime/launcherTileLayout.mjs', 'shared/runtime/launcherTileLayout.test.mjs',
    'shared/runtime/paneOrder.mjs', 'shared/runtime/stephanosSessionMemory.mjs',
    'stephanos-ui/src/utils/paneOrderPersistence.js', 'system/apps/app_discovery.js',
    'tests/control-tower-launcher-entry.test.mjs', 'tests/session-memory-launcher-order.test.mjs',
    'scripts/spatial-window-host.mjs', 'shared/vr/spatialDesktopSurfaceContractV1.mjs',
  ];
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths,
    adapters: {
      refreshUi: async () => { calls.push('ui'); return pass(); },
      restartBackend: async () => { calls.push('backend'); return pass(); },
    },
  });
  assert.deepEqual(result.plan.internal.unknownPaths, []);
  assert.equal(result.plan.automaticExecutionAllowed, true);
  assert.deepEqual(result.plan.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173, POST_SYNC_REFRESH_TARGETS.BACKEND_8787]);
  assert.deepEqual(calls, ['ui', 'backend']);
  assert.equal(result.safeRefreshesCompleted, true);
  assert.equal(result.plan.spatialAdoptionPathCount, 2);
  assert.equal(result.ok, false);
  assert.equal(result.exactHeadProofOk, false);
  assert.equal(result.blocker, 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN');
});

test('unregistered root stylesheets still block every refresh before invoking an owner', async () => {
  for (const path of ['styles.css', 'style-v2.css', 'style.css.bak', 'unknown-root.css']) {
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: ['style.css', path],
      adapters: { refreshUi: () => assert.fail('Unknown neighboring CSS must retain its hold') },
    });
    assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH, path);
    assert.equal(result.plan.automaticExecutionAllowed, false, path);
    assert.deepEqual(result.plan.internal.unknownPaths, [path], path);
    assert.deepEqual(result.results, [], path);
  }
});

test('merged Music Intelligence Centre changes automatically select the served UI refresh', () => {
  const plan = classifyPostSyncRefresh([
    'apps/music-tile/index.html',
    'apps/music-tile/main.js',
    'apps/music-tile/style.css',
  ]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173]);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('actual UI build verify serve and exact-proof tools select UI refresh', () => {
  for (const path of [
    'scripts/build-stephanos-ui.mjs',
    'scripts/clean-stephanos-dist.mjs',
    'scripts/stephanos-build-utils.mjs',
    'scripts/verify-stephanos-dist.mjs',
    'scripts/serve-stephanos-dist.mjs',
    'scripts/refresh-stephanos-ui-4173.mjs',
    'scripts/battle-bridge-ignition-supervisor.mjs',
  ]) {
    const plan = classifyPostSyncRefresh([path]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY, path);
    assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173], path);
  }
});

test('merged Control Tower commissioning range refreshes the existing UI backend and worker owners', async () => {
  // Exact d729d17..02f5dea merge range that previously blocked all refreshes.
  const changedPaths = [
    'docs/architecture/launcher-publication-readiness-separation-2961.md',
    'docs/architecture/source-worker-grant-custody-contract-2961.md',
    'scripts/battle-bridge-ignition-supervisor.mjs',
    'scripts/battle-bridge-ignition-supervisor.test.mjs',
    'scripts/battle-bridge-ui-4173-repair.mjs',
    'scripts/battle-bridge-ui-4173-repair.test.mjs',
    'scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs',
    'scripts/launcher-publication-readiness.test.mjs',
    'scripts/launcher-readiness-live-facts.mjs',
    'scripts/launcher-readiness-live-facts.test.mjs',
    'scripts/launcher-readiness-planner.mjs',
    'scripts/mission-orchestrator-worker-supervised.mjs',
    'scripts/mission-orchestrator-worker-supervised.test.mjs',
    'scripts/mission-orchestrator-worker.mjs',
    'scripts/sovereign-fixed-runtime-worker-v1.test.mjs',
    'scripts/sovereign-maintenance-installer-source-job-v3.test.mjs',
    'shared/agents/battleBridgePublisher.mjs',
    'shared/agents/durableFlywheelControllerVNext.mjs',
    'shared/agents/engineeringIncidentMethodMemoryV1.mjs',
    'shared/agents/engineeringIncidentMethodMemoryV1.test.mjs',
    'shared/agents/missionOrchestratorWorker.mjs',
    'shared/agents/missionWorkerGrantCompositionV1.test.mjs',
    'shared/agents/sharedWorkspaceOperationalFactsV1.mjs',
    'stephanos-server/services/criticalBacklogConveyorServiceCore.js',
    'stephanos-server/services/missionOrchestratorWorkerConsumer.js',
    'stephanos-server/services/missionOrchestratorWorkerConsumer.test.js',
    'stephanos-server/services/missionOrchestratorWorkerService.js',
    'stephanos-server/services/missionOrchestratorWorkerService.test.js',
  ];
  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(plan.changedPathCount, 28);
  assert.equal(plan.automaticExecutionAllowed, true);
  assert.deepEqual(plan.internal.unknownPaths, []);
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.UI_4173,
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
  ]);

  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths,
    adapters: {
      refreshUi: async () => { calls.push('ui'); return pass(); },
      restartBackend: async () => { calls.push('backend'); return pass(); },
      restartMissionWorker: async () => { calls.push('worker'); return pass(); },
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.exactHeadProofOk, true);
  assert.deepEqual(calls, ['ui', 'backend', 'worker']);
});

test('each launcher readiness dependency requires served UI proof and cannot use natural reload proof', async () => {
  for (const path of [
    'scripts/launcher-readiness-live-facts.mjs',
    'scripts/launcher-readiness-planner.mjs',
  ]) {
    const plan = classifyPostSyncRefresh([path]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY, path);
    assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173], path);
    const calls = [];
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: [path],
      adapters: {
        refreshUi: async () => { calls.push('ui'); return pass(A); },
        confirmNaturalReload: async () => { calls.push('natural'); return pass(); },
      },
    });
    assert.equal(result.ok, false, path);
    assert.equal(result.exactHeadProofOk, false, path);
    assert.equal(result.blocker, `REFRESH_PROOF_FAILED:${POST_SYNC_REFRESH_TARGETS.UI_4173}`, path);
    assert.deepEqual(calls, ['ui'], path);
  }
});

test('the parse-only fixed-runtime closure fixture needs no runtime refresh', () => {
  const path = 'scripts/fixtures/sovereign-fixed-runtime-closure-fixture-v1.mjs';
  const plan = classifyPostSyncRefresh([path]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(plan.automaticExecutionAllowed, true);
  assert.deepEqual(plan.targetIds, []);
  assert.deepEqual(plan.internal.noRuntimePaths, [path]);
});

test('launcher and fixture allowances stay exact and refuse unregistered neighbors before any refresh', async () => {
  for (const path of [
    'scripts/launcher-readiness-live-facts-unregistered.mjs',
    'scripts/launcher-readiness-planner-unregistered.mjs',
    'scripts/launcher-readiness-unregistered.mjs',
    'scripts/fixtures/sovereign-fixed-runtime-closure-fixture-unregistered.mjs',
  ]) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: [path, 'main.js'],
      adapters: { refreshUi: async () => { calls.push('ui'); return pass(); } },
    });
    assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH, path);
    assert.equal(result.plan.automaticExecutionAllowed, false, path);
    assert.deepEqual(result.plan.internal.unknownPaths, [path], path);
    assert.deepEqual(calls, [], path);
  }
});

test('shared runtime refreshes UI and backend', () => {
  const plan = classifyPostSyncRefresh(['shared/runtime/runtimeStatusModel.mjs']);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173, POST_SYNC_REFRESH_TARGETS.BACKEND_8787]);
});

test('OpenClaw changes remain approval-gated while safe targets stay classified', () => {
  const plan = classifyPostSyncRefresh(['integrations/openclaw/stephanos-ignite-command/index.mjs', 'stephanos-ui/src/main.jsx']);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.APPROVAL_REQUIRED_OPENCLAW);
  assert.equal(plan.openClawApprovalRequired, true);
  assert.ok(plan.targetIds.includes(POST_SYNC_REFRESH_TARGETS.UI_4173));
});

test('Sovereign Commander runtime estate is explicitly refreshable and boot installer stays non-runtime', () => {
  const changedPaths = [
    'docs/architecture/sovereign-commander-v1.md',
    'plugins/sovereign-commander/skills/use-sovereign-commander/SKILL.md',
    'scripts/sovereign-commander-http.mjs',
    'scripts/sovereign-commander-ignition-autoheal.mjs',
    'scripts/sovereign-commander-ignition-autoheal.test.mjs',
    'scripts/sovereign-commander-mcp.mjs',
    'scripts/windows/install-sovereign-boot-daemon-tasks-elevated.ps1',
    'scripts/windows/run-sovereign-commander-hidden.ps1',
    'shared/agents/sovereignCommanderCapabilityParityV1.mjs',
    'shared/agents/sovereignCommanderCapabilityParityV1.test.mjs',
    'shared/agents/sovereignCommanderMcp.test.mjs',
    'shared/agents/sovereignCommanderRemoteMailboxV1.mjs',
    'shared/agents/sovereignCommanderRemoteMailboxV1.test.mjs',
    'shared/agents/sovereignCommanderV1.mjs',
    'shared/agents/sovereignCommanderV1.test.mjs',
    'shared/agents/sovereignCommanderWindows.test.mjs',
  ];
  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
    POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,
  ]);
  assert.equal(plan.changedPathCount, changedPaths.length);
  assert.equal(plan.noRuntimePathCount, 9);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('merged controller-lane status estate is fully classified and refreshable', () => {
  const changedPaths = [
    'plugins/sovereign-commander/skills/use-sovereign-commander/SKILL.md',
    'scripts/battle-bridge-github-command-mailbox.mjs',
    'scripts/battle-bridge-github-command-mailbox.test.mjs',
    'scripts/sovereign-commander-http.mjs',
    'scripts/sovereign-commander-ignition-autoheal.mjs',
    'scripts/sovereign-commander-ignition-autoheal.test.mjs',
    'scripts/sovereign-commander-mcp.mjs',
    'scripts/sovereign-controller-lane-status.mjs',
    'scripts/sovereign-controller-lane-status.test.mjs',
    'shared/agents/sovereignCommanderBattleBridgeV1.mjs',
    'shared/agents/sovereignCommanderBattleBridgeV1.test.mjs',
    'shared/agents/sovereignCommanderRemoteMailboxV1.mjs',
    'shared/agents/sovereignCommanderRemoteMailboxV1.test.mjs',
    'shared/agents/sovereignCommanderRepairVerbs.test.mjs',
    'shared/agents/sovereignCommanderV1.mjs',
    'shared/agents/sovereignCommanderV1.test.mjs',
    'shared/agents/stephanosCoreDaemonSovereign.test.mjs',
  ];
  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.unsafePathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
  assert.ok(plan.targetIds.includes(POST_SYNC_REFRESH_TARGETS.GITHUB_MAILBOX));
  assert.ok(plan.targetIds.includes(POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER));
});

test('failed Relay witness survives projection without satisfying required Relay proof', () => {
  const beforeHead = 'a'.repeat(40), afterHead = 'b'.repeat(40);
  const observation = {
    schemaVersion: 'stephanos.post-sync-sovereign-relay-observation.v1',
    watchdogSucceeded: true,
    healthy: false,
    sourceHead: afterHead,
    sourceHeadMatchesLive: true,
    processCount: 0,
    heartbeatAgeSeconds: 3,
    blocker: 'SOVEREIGN_RELAY_STATUS_MISSING',
  };
  const projection = buildPostSyncRefreshProjection({
    ok: false,
    classification: POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED,
    blocker: 'SOVEREIGN_RELAY_REFRESH_PROOF_UNPROVEN',
    exactHeadProofOk: false,
    plan: {
      classification: POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY,
      targetIds: [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER],
      changedPathCount: 1,
      noRuntimePathCount: 0,
      openClawPathCount: 0,
      pluginHostActivationRequired: false,
      sovereignRelayRefreshRequired: true,
      unknownPathCount: 0,
      unsafePathCount: 0,
    },
    results: [{
      targetId: POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,
      ok: false,
      exactHeadProofOk: false,
      sourceHead: afterHead,
      blocker: 'SOVEREIGN_RELAY_REFRESH_PROOF_UNPROVEN',
      sovereignRelayObservation: observation,
    }],
  }, { beforeHead, afterHead });
  const row = projection.resultTargets[0];
  assert.equal(row.ok, false);
  assert.equal(row.exactHeadProofOk, false);
  assert.deepEqual(row.sovereignRelayObservation, observation);
  assert.equal(Object.hasOwn(row, 'sovereignRelayProof'), false);
});

test('Sovereign Ignition diagnosis and persistent repair are exact Commander runtime paths', () => {
  const runtimePaths = [
    'scripts/sovereign-commander-ignition-diagnosis.mjs',
    'scripts/sovereign-commander-persistent-runtime-repair.mjs',
  ];
  const plan = classifyPostSyncRefresh(runtimePaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.noRuntimePathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);

  for (const unknown of [
    'scripts/sovereign-commander-ignition-diagnosis-v2.mjs',
    'scripts/sovereign-commander-persistent-runtime-repair-v2.mjs',
  ]) {
    const blocked = classifyPostSyncRefresh([unknown]);
    assert.equal(blocked.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(blocked.internal.unknownPaths, [unknown]);
    assert.equal(blocked.automaticExecutionAllowed, false);
  }
});

test('qualified Goal Builder maintenance child is exact Commander runtime and the merged repair range is fully classified', () => {
  const runtime = 'scripts/sovereign-commander-goal-builder-repair.mjs';
  const single = classifyPostSyncRefresh([runtime]);
  assert.equal(single.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(single.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  assert.equal(single.unknownPathCount, 0);
  assert.equal(single.automaticExecutionAllowed, true);

  const mergedRange = classifyPostSyncRefresh([
    runtime,
    'scripts/sovereign-commander-goal-builder-repair.test.mjs',
    'scripts/sovereign-commander-http.mjs',
    'shared/agents/sovereignCommanderHttp.test.mjs',
  ]);
  assert.equal(mergedRange.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(mergedRange.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  assert.equal(mergedRange.noRuntimePathCount, 2);
  assert.equal(mergedRange.unknownPathCount, 0);
  assert.equal(mergedRange.automaticExecutionAllowed, true);

  const unknown = classifyPostSyncRefresh(['scripts/sovereign-commander-goal-builder-repair-v2.mjs']);
  assert.equal(unknown.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.deepEqual(unknown.internal.unknownPaths, ['scripts/sovereign-commander-goal-builder-repair-v2.mjs']);
});

test('Sovereign Commander runtime changes execute only the dedicated fixed refresh target', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A,
    afterHead: B,
    changedPaths: ['scripts/sovereign-commander-http.mjs'],
    adapters: {
      refreshSovereignCommander: async () => {
        calls.push('sovereign');
        return pass();
      },
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['sovereign']);
  assert.deepEqual(result.results.map((entry) => entry.targetId), [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
});


test('zero-gap Sovereign closure estate stays automatically classifiable', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/battle-bridge-observation.mjs',
    'scripts/battle-bridge-ui-4173-repair.mjs',
    'scripts/browser-proof-runner.mjs',
    'scripts/sovereign-commander-http.mjs',
    'scripts/sovereign-commander-ignition-autoheal.mjs',
    'scripts/sovereign-commander-mcp.mjs',
    'scripts/sovereign-commander-fleet-goal-supervisor.mjs',
    'scripts/sovereign-commander-ui-4173-repair.mjs',
    'scripts/sovereign-commander-ui-runtime-proof.mjs',
    'scripts/windows/configure-sovereign-commander-tailscale.ps1',
    'scripts/windows/repair-openclaw-full-stack.ps1',
    'shared/agents/sovereignCommanderV1.mjs',
    'shared/agents/sovereignCommanderRemoteMailboxV1.mjs',
    'shared/agents/sovereignCommanderCapabilityParityV1.mjs',
    'shared/agents/postSyncRuntimeRefreshCoordinator.mjs',
    'scripts/battle-bridge-post-sync-refresh.mjs',
  ]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.openClawPathCount, 0);
  assert.equal(plan.openClawApprovalRequired, false);
  assert.equal(plan.automaticExecutionAllowed, true);
  assert.ok(plan.targetIds.includes(POST_SYNC_REFRESH_TARGETS.UI_4173));
  assert.ok(plan.targetIds.includes(POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER));
});

test('VR Atlas changes refresh UI then require exact-head browser proof', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A,
    afterHead: B,
    changedPaths: ['apps/vr-capability-atlas/main.js'],
    adapters: {
      refreshUi: async () => { calls.push('ui'); return pass(); },
      proveVrAtlas: async () => { calls.push('vr-proof'); return pass(); },
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['ui', 'vr-proof']);
  assert.deepEqual(result.results.map((entry) => entry.targetId), [
    POST_SYNC_REFRESH_TARGETS.UI_4173,
    POST_SYNC_REFRESH_TARGETS.VR_ATLAS_BROWSER_PROOF,
  ]);
});


test('mixed rollout verifies Backend before the dependent Atlas browser proof', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B,
    changedPaths: ['apps/vr-capability-atlas/main.js', 'stephanos-server/index.js'],
    adapters: {
      refreshUi: async () => { calls.push('ui'); return pass(); },
      restartBackend: async () => { calls.push('backend'); return pass(); },
      proveVrAtlas: async () => {
        calls.push('atlas');
        return calls.includes('backend') ? pass() : { ok: false, blocker: 'BACKEND_NOT_READY' };
      },
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['ui', 'backend', 'atlas']);
});

test('a failed Backend never starts Atlas or marks a mixed rollout proven', async () => {
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B,
    changedPaths: ['apps/vr-capability-atlas/main.js', 'stephanos-server/index.js'],
    adapters: {
      refreshUi: async () => pass(),
      restartBackend: async () => ({ ok: false, blocker: 'BACKEND_NOT_READY' }),
      proveVrAtlas: async () => assert.fail('cannot prove Atlas against an unverified Backend'),
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'BACKEND_NOT_READY');
});

test('legacy Atlas checkpoint is re-proven without restarting a verified Backend', async () => {
  const T = POST_SYNC_REFRESH_TARGETS;
  let proofs = 0;
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B,
    changedPaths: ['apps/vr-capability-atlas/main.js', 'stephanos-server/index.js'],
    completedResults: [T.UI_4173, T.VR_ATLAS_BROWSER_PROOF, T.BACKEND_8787].map(targetId => ({ targetId, ...pass() })),
    adapters: { proveVrAtlas: async () => { proofs++; return pass(); } },
  });
  assert.equal(result.ok, true);
  assert.equal(proofs, 1);
  assert.equal(result.results[1].resumed, true);
  assert.notEqual(result.results[2].resumed, true);
});

test('retained maintenance owner observer changes restart only Sovereign Commander', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/sovereign-maintenance-owner-observation-v2.mjs',
    'scripts/sovereign-maintenance-owner-observation-v2.test.mjs',
  ]);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  assert.equal(plan.noRuntimePathCount, 1);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('Sovereign visibility snapshot changes restart the Sovereign runtime', () => {
  const plan = classifyPostSyncRefresh(['scripts/sovereign-commander-visibility-snapshot.mjs']);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('unknown and unsafe runtime paths fail closed', () => {
  assert.equal(classifyPostSyncRefresh(['shared/new-runtime-surface.mjs']).classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.equal(classifyPostSyncRefresh(['scripts/unregistered-long-running-service.mjs']).classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.equal(classifyPostSyncRefresh(['../outside.mjs']).classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
});

test('executes only selected targets and requires exact after-head proof', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A,
    afterHead: B,
    changedPaths: ['shared/runtime/runtimeStatusModel.mjs'],
    adapters: {
      refreshUi: async () => { calls.push('ui'); return pass(); },
      restartBackend: async () => { calls.push('backend'); return pass(); },
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['ui', 'backend']);
  assert.equal(result.exactHeadProofOk, true);

  const failed = await executePostSyncRefreshPlan({
    beforeHead: A,
    afterHead: B,
    changedPaths: ['stephanos-server/server.js'],
    adapters: { restartBackend: async () => pass(A) },
  });
  assert.equal(failed.ok, false);
  assert.match(failed.blocker, /REFRESH_PROOF_FAILED/);
});

test('completes safe refreshes but blocks final completion for OpenClaw approval', async () => {
  let uiCalls = 0;
  const result = await executePostSyncRefreshPlan({
    beforeHead: A,
    afterHead: B,
    changedPaths: ['integrations/openclaw/plugin.mjs', 'stephanos-ui/src/main.jsx'],
    adapters: { refreshUi: async () => { uiCalls += 1; return pass(); }, confirmNaturalReload: async () => pass() },
  });
  assert.equal(uiCalls, 1);
  assert.equal(result.safeRefreshesCompleted, true);
  assert.equal(result.blocker, 'OPENCLAW_REFRESH_APPROVAL_REQUIRED');
});

test('resumes already-proven targets without repeating mutation', async () => {
  const calls = [];
  const checkpoints = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A,
    afterHead: B,
    changedPaths: ['shared/runtime/runtimeStatusModel.mjs'],
    completedResults: [{ targetId: POST_SYNC_REFRESH_TARGETS.UI_4173, ...pass() }],
    adapters: {
      refreshUi: async () => { calls.push('ui'); return pass(); },
      restartBackend: async () => { calls.push('backend'); return pass(); },
    },
    onTargetComplete: async (results) => checkpoints.push(results.map((item) => item.targetId)),
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['backend']);
  assert.equal(result.results[0].resumed, true);
  assert.deepEqual(checkpoints, [[POST_SYNC_REFRESH_TARGETS.UI_4173, POST_SYNC_REFRESH_TARGETS.BACKEND_8787]]);
});

test('projection publishes counts and target proofs but no changed path values', () => {
  const result = {
    ok: true,
    classification: POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_COMPLETE,
    exactHeadProofOk: true,
    plan: classifyPostSyncRefresh(['stephanos-server/server.js']),
    results: [{ targetId: POST_SYNC_REFRESH_TARGETS.BACKEND_8787, ...pass() }],
  };
  const projection = buildPostSyncRefreshProjection(result, { beforeHead: A, afterHead: B });
  assert.equal(projection.pathValuesPublished, false);
  assert.equal(projection.changedPathCount, 1);
  assert.doesNotMatch(JSON.stringify(projection), /stephanos-server\/server\.js/);
});

test('new Sovereign Commander skill manifests and full nine-file skill pack classify to real refresh', () => {
  const paths = [
    'plugins/sovereign-commander/.codex-plugin/plugin.json',
    'plugins/sovereign-commander/plugin.json',
    'plugins/sovereign-commander/skills/commission-original-source-custody/SKILL.md',
    'plugins/sovereign-commander/skills/repair-build-conveyors/SKILL.md',
    'plugins/sovereign-commander/skills/repair-sovereign-fast-bridge/SKILL.md',
    'plugins/sovereign-commander/skills/use-sovereign-commander/SKILL.md',
    'shared/agents/sovereignCommanderDesktopPlugin.test.mjs',
    'shared/agents/sovereignGoalRecoveryTriageV1.mjs',
    'shared/agents/sovereignGoalRecoveryTriageV1.test.mjs',
  ];
  const observed = classifyPostSyncRefresh(paths);
  assert.equal(observed.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(observed.automaticExecutionAllowed, true);
  assert.deepEqual(observed.targetIds, [
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
    POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,
  ]);
  assert.equal(observed.unknownPathCount, 0);
  assert.equal(observed.changedPathCount, paths.length);
});

test('Sovereign Commander manifest allowance stays exact, rejects unrelated plugin entrypoint', () => {
 const result=classifyPostSyncRefresh(['plugins/untrusted-plugin/plugin.json']);
 assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
 assert.equal(result.automaticExecutionAllowed,false);
 assert.equal(result.unknownPathCount,1);
});

test('versioned Sovereign manifests never claim desktop skill activation from the HTTP daemon alone', async () => {
  const changedPaths = ['plugins/sovereign-commander/plugin.json'];
  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.pluginHostActivationRequired, true);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);

  const onlyDaemon = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths,
    adapters: { refreshSovereignCommander: async () => pass() },
  });
  assert.equal(onlyDaemon.ok, false);
  assert.equal(onlyDaemon.blocker, 'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN');
  assert.equal(onlyDaemon.safeRefreshesCompleted, true);
  assert.equal(buildPostSyncRefreshProjection(onlyDaemon, { beforeHead: A, afterHead: B }).pluginHostActivationRequired, true);

  const fakeHost = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths,
    adapters: {
      refreshSovereignCommander: async () => pass(),
      verifySovereignPluginHost: async () => ({ ...pass(), desktopPluginHostHandshakeVerified: false, loadedManifestVerified: true }),
    },
  });
  assert.equal(fakeHost.ok, false);
  assert.equal(fakeHost.blocker, 'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN');

  const wrongHead = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths,
    adapters: {
      refreshSovereignCommander: async () => pass(),
      verifySovereignPluginHost: async () => ({
        ...pass(A), desktopPluginHostHandshakeVerified: true, loadedManifestVerified: true,
      }),
    },
  });
  assert.equal(wrongHead.ok, false);

  const witnessed = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths,
    adapters: {
      refreshSovereignCommander: async () => pass(),
      verifySovereignPluginHost: async () => authenticatedHostProof(),
    },
  });
  assert.equal(witnessed.ok, true);
  assert.equal(witnessed.finalVerdict, 'POST_SYNC_RUNTIME_REFRESH_PASS');
});

function authenticatedHostProof(sourceHead = B) {
  const now = Date.now();
  return {
    ...pass(sourceHead), schemaVersion: 'stephanos.sovereign-plugin-host-activation.v1',
    desktopPluginHostHandshakeVerified: true, loadedManifestVerified: true,
    hostPrincipalVerified: true, hostProcessBirthVerified: true,
    hostProcessId: 456, sessionId: 'session_0123456789abcdef',
    sessionRevoked: false, sessionExpired: false,
    hostProcessStartedAtUtc: new Date(now - 60_000).toISOString(),
    observedAtUtc: new Date(now - 1_000).toISOString(),
    expiresAtUtc: new Date(now + 10_000).toISOString(),
    expectedManifestSha256: 'd'.repeat(64), loadedManifestSha256: 'd'.repeat(64),
    manifestDigestVerified: true,
  };
}

test('private plugin host proof refuses absent stale revoked and contradictory process-session identity', async () => {
  const changedPaths = ['plugins/sovereign-commander/plugin.json'];
  const run = proof => executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths,
    adapters: { refreshSovereignCommander: () => pass(), verifySovereignPluginHost: () => proof } });
  const valid = authenticatedHostProof();
  assert.equal((await run(valid)).ok, true, 'inert synthetic well-formed receipt only');
  const now = Date.now();
  const futureObservedAtUtc = new Date(now + 1_200).toISOString();
  assert.equal((await run({ ...valid, observedAtUtc: futureObservedAtUtc,
    expiresAtUtc: new Date(now + 10_000).toISOString() })).ok, true, 'valid future observation with later expiry');
  const bad = [
    { ...valid, sessionId: '' },
    { ...valid, hostProcessId: 0 },
    { ...valid, sessionRevoked: true },
    { ...valid, sessionExpired: true },
    { ...valid, hostPrincipalVerified: false },
    { ...valid, hostProcessBirthVerified: false },
    { ...valid, loadedManifestSha256: 'e'.repeat(64) },
    { ...valid, manifestDigestVerified: false },
    { ...valid, observedAtUtc: new Date(now - 60_000).toISOString() },
    { ...valid, expiresAtUtc: new Date(now - 100).toISOString() },
    // A future-dated observation must not accept an earlier expiry, even if
    // both timestamps individually sit within their wall-clock allowances.
    { ...valid, observedAtUtc: new Date(now + 1_500).toISOString(),
      expiresAtUtc: new Date(now + 1_000).toISOString() },
    { ...valid, observedAtUtc: futureObservedAtUtc,
      expiresAtUtc: futureObservedAtUtc },
    { ...valid, hostProcessStartedAtUtc: new Date(now + 60_000).toISOString() },
    { ...valid, schemaVersion: 'foreign.proof.v1' },
  ];
  for (const [index, receipt] of bad.entries()) {
    const result = await run(receipt);
    assert.equal(result.ok, false, 'negative case '+index);
    assert.equal(result.blocker, 'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN', 'negative case '+index);
  }
});

test('private Sovereign plugin host proof refuses accessor, inherited and Proxy success fields', async () => {
  const changedPaths = ['plugins/sovereign-commander/plugin.json'];
  const accepted = authenticatedHostProof();
  const run = (hostProof) => executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths,
    adapters: {
      refreshSovereignCommander: () => pass(),
      verifySovereignPluginHost: async () => hostProof,
    },
  });
  let getterCalls = 0;
  const accessor = { ...accepted };
  Object.defineProperty(accessor, 'desktopPluginHostHandshakeVerified', {
    enumerable: true, get() { getterCalls += 1; return true; },
  });
  const getterResult = await run(accessor);
  assert.equal(getterResult.ok, false);
  assert.equal(getterResult.blocker, 'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN');
  assert.equal(getterCalls, 0, 'host proof flag getter must not run');
  assert.equal((await run(Object.create(accepted))).ok, false, 'inherited flags cannot authenticate');
  let proxyFlagReads = 0;
  const proxy = new Proxy(accepted, {
    get(target, key, receiver) {
      if (key === 'ok') proxyFlagReads += 1;
      return Reflect.get(target, key, receiver);
    },
  });
  assert.equal((await run(proxy)).ok, false, 'host evidence cannot come from a Proxy');
  assert.equal(proxyFlagReads, 0, 'Proxy success field must not be read');
  const revoked = Proxy.revocable(accepted, {});
  revoked.revoke();
  assert.equal((await run(revoked.proxy)).ok, false, 'revoked Proxy must fail closed');
  assert.equal((await run(accepted)).ok, true, 'ordinary owned data remains valid');
});

test('unresponsive Sovereign plugin host inspection is bounded and fails closed without a repeat', { timeout: 8_000 }, async () => {
  let inspected = 0;
  let signal;
  let finish;
  const started = Date.now();
  const blocked = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B,
    changedPaths: ['plugins/sovereign-commander/plugin.json'],
    adapters: {
      refreshSovereignCommander: () => pass(),
      verifySovereignPluginHost: ({ signal: issuedSignal }) => {
        inspected += 1;
        signal = issuedSignal;
        return new Promise(resolve => { finish = resolve; });
      },
    },
  });
  assert.equal(inspected, 1);
  assert.equal(signal?.aborted, true);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.exactHeadProofOk, false);
  assert.equal(blocked.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED);
  assert.equal(blocked.blocker, 'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN');
  assert.equal(blocked.pluginHostActivationRequired, true);
  assert.ok(Date.now() - started >= 2_900);
  assert.ok(Date.now() - started < 7_000);
  finish(authenticatedHostProof());
  await Promise.resolve();
  assert.equal(blocked.ok, false, 'late settlement must not promote a persisted success');
});

test('ordinary Commander script refreshes remain independent of desktop-plugin reattachment', async () => {
  const changedPaths = ['scripts/sovereign-commander-http.mjs'];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths,
    adapters: { refreshSovereignCommander: async () => pass() },
  });
  assert.equal(result.ok, true);
  assert.equal(result.plan.pluginHostActivationRequired, false);
});

test('merged #3362 fixed-runtime repair range has no unclassified installer-only source', () => {
  const changedPaths = [
    'docs/architecture/sovereign-fixed-runtime-job-custody-v1.md',
    'scripts/battle-bridge-post-sync-refresh.mjs',
    'scripts/battle-bridge-post-sync-refresh.test.mjs',
    'scripts/sovereign-fixed-runtime-install-source-package-v1.mjs',
    'scripts/sovereign-fixed-runtime-install-source-package-v1.test.mjs',
    'scripts/sovereign-fixed-runtime-installer-candidate-v1.mjs',
    'scripts/sovereign-fixed-runtime-installer-v1.test.mjs',
    'scripts/windows/SovereignFixedRuntimeIdentityV1.cs',
    'scripts/windows/install-sovereign-fixed-runtime-v1.ps1',
    'shared/agents/sovereignFixedRuntimeSourceClosureV1.json',
  ];
  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(plan.changedPathCount, 10);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
  assert.ok(plan.internal.noRuntimePaths.includes('scripts/sovereign-fixed-runtime-installer-candidate-v1.mjs'));
  assert.ok(plan.internal.noRuntimePaths.includes('scripts/windows/SovereignFixedRuntimeIdentityV1.cs'));
  assert.ok(plan.internal.noRuntimePaths.includes('scripts/windows/install-sovereign-fixed-runtime-v1.ps1'));
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ]);
});

test('installer-only no-runtime allowance stays exact and rejects neighboring Windows/runtime source', () => {
  for (const path of [
    'scripts/sovereign-fixed-runtime-installer-candidate-v2.mjs',
    'scripts/windows/SovereignFixedRuntimeIdentityV2.cs',
    'scripts/windows/install-sovereign-fixed-runtime-v2.ps1',
  ]) {
    const plan = classifyPostSyncRefresh([path]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH, path);
    assert.deepEqual(plan.internal.unknownPaths, [path], path);
  }
});

test('Seed Forge invocation worker is exact no-runtime source and #3374 range is fully classified', () => {
  const exact = classifyPostSyncRefresh(['scripts/seed-canopy-parallel-builder.mjs']);
  assert.equal(exact.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(exact.internal.noRuntimePaths, ['scripts/seed-canopy-parallel-builder.mjs']);
  assert.equal(exact.unknownPathCount, 0);
  assert.deepEqual(exact.targetIds, []);

  const mergedRange = classifyPostSyncRefresh([
    'scripts/seed-canopy-parallel-builder.mjs',
    'stephanos-server/services/flywheelSeedGrowthConveyor.test.js',
  ]);
  assert.equal(mergedRange.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(mergedRange.changedPathCount, 2);
  assert.equal(mergedRange.noRuntimePathCount, 2);
  assert.equal(mergedRange.unknownPathCount, 0);
  assert.deepEqual(mergedRange.targetIds, []);

  const neighbor = classifyPostSyncRefresh(['scripts/seed-canopy-parallel-builder-v2.mjs']);
  assert.equal(neighbor.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
});

test('attended fixed-runtime commissioning helpers are startup-only and create no post-sync target', async () => {
  for (const path of [
    'scripts/sovereign-fixed-runtime-install-current-v1.mjs',
  ]) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: [path],
      adapters: Object.fromEntries([
        'refreshUi', 'restartBackend', 'restartMissionWorker',
        'restartGitHubMailbox', 'refreshSovereignCommander', 'confirmNaturalReload',
      ].map(name => [name, async () => { calls.push(name); return pass(); }])),
    });
    assert.equal(result.ok, true, path);
    assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED, path);
    assert.deepEqual(result.plan.internal.noRuntimePaths, [path], path);
    assert.deepEqual(result.plan.targetIds, [], path);
    assert.deepEqual(calls, [], path);
  }
});

test('invocation-loaded ignition sources do not introduce a post-sync service launch', async () => {
  for (const path of [
    'scripts/ignite-stephanos-local.mjs',
    'scripts/ignition-cockpit-model.mjs',
    'scripts/run-battle-bridge-ignition.mjs',
  ]) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: [path],
      adapters: Object.fromEntries([
        'refreshUi', 'restartBackend', 'restartMissionWorker',
        'restartGitHubMailbox', 'refreshSovereignCommander', 'confirmNaturalReload',
      ].map(name => [name, async () => { calls.push(name); return pass(); }])),
    });
    assert.equal(result.ok, true, path);
    assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED, path);
    assert.deepEqual(result.plan.internal.noRuntimePaths, [path], path);
    assert.deepEqual(result.plan.targetIds, [], path);
    assert.deepEqual(calls, [], path);
  }
});

test('the existing relay core uses natural reload and rejects stale source proof', async () => {
  const path = 'scripts/chatgpt-shared-workspace-github-relay-core.mjs';
  for (const observedHead of [A, B]) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: [path],
      adapters: {
        confirmNaturalReload: async () => { calls.push('natural'); return pass(observedHead); },
        refreshUi: async () => { calls.push('ui'); return pass(); },
        restartBackend: async () => { calls.push('backend'); return pass(); },
        restartMissionWorker: async () => { calls.push('worker'); return pass(); },
      },
    });
    assert.deepEqual(result.plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
    assert.deepEqual(calls, ['natural']);
    assert.equal(result.ok, observedHead === B);
    assert.equal(result.exactHeadProofOk, observedHead === B);
    assert.equal(result.blocker, observedHead === B ? '' : 'REFRESH_PROOF_FAILED:natural-reload');
  }
});

// Authenticated protected-main comparison 5e0cdfc..dcecfc6 (PRs 2344, 1832,
// 3263 and 2481). This is source-range proof, not the private host's debt list.
const POST_3328_PROTECTED_RANGE = [
  'docs/architecture/autonomous-failure-sentinel-m1-v1.md',
  'docs/operations/universal-project-chat-bootstrap-v1.md',
  'scripts/chatgpt-shared-workspace-github-relay-core.mjs',
  'scripts/chatgpt-universal-project-chat-bootstrap-wiring.test.mjs',
  'scripts/ignite-stephanos-local.mjs',
  'scripts/ignite-stephanos-local.test.mjs',
  'scripts/ignition-cockpit-model.mjs',
  'scripts/ignition-cockpit-model.test.mjs',
  'scripts/mission-orchestrator-worker-supervised.mjs',
  'scripts/mission-orchestrator-worker-supervised.test.mjs',
  'scripts/ollama-ignition-autostart.test.mjs',
  'scripts/run-battle-bridge-ignition.mjs',
  'scripts/run-battle-bridge-ignition.test.mjs',
  'shared/agents/autonomousFailureSentinelV1.mjs',
  'shared/agents/autonomousFailureSentinelV1.test.mjs',
  'shared/agents/universalProjectChatBootstrapV1.mjs',
];

test('the actual later protected range retains backend and worker proof requirements', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: POST_3328_PROTECTED_RANGE,
    adapters: {
      restartBackend: async () => { calls.push('backend'); return pass(); },
      restartMissionWorker: async () => { calls.push('worker'); return pass(); },
      confirmNaturalReload: async () => { calls.push('natural'); return pass(); },
    },
  });
  assert.equal(result.plan.changedPathCount, 16);
  assert.deepEqual(result.plan.internal.unknownPaths, []);
  assert.deepEqual(result.plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ]);
  assert.deepEqual(calls, ['backend', 'worker', 'natural']);
  assert.equal(result.ok, true);
  assert.equal(result.exactHeadProofOk, true);
});

test('invocation-loaded additions cannot satisfy retained launcher debt with stale UI proof', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B,
    changedPaths: [...POST_3328_PROTECTED_RANGE, 'scripts/battle-bridge-ignition-supervisor.mjs'],
    adapters: {
      refreshUi: async () => { calls.push('ui'); return pass(A); },
      restartBackend: async () => { calls.push('backend'); return pass(); },
      restartMissionWorker: async () => { calls.push('worker'); return pass(); },
      confirmNaturalReload: async () => { calls.push('natural'); return pass(); },
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.exactHeadProofOk, false);
  assert.equal(result.blocker, 'REFRESH_PROOF_FAILED:stephanos-ui-4173');
  assert.deepEqual(calls, ['ui']);
});

test('relay and ignition allowances refuse unknown neighboring scripts before any target executes', async () => {
  for (const path of [
    'scripts/chatgpt-shared-workspace-github-relay-core-unregistered.mjs',
    'scripts/chatgpt-shared-workspace-github-relay-new-core.mjs',
    'scripts/ignition-cockpit-model-unregistered.mjs',
    'scripts/run-battle-bridge-ignition-unregistered.mjs',
    'scripts/unregistered-ignition.mjs',
  ]) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: [...POST_3328_PROTECTED_RANGE, path],
      adapters: {
        restartBackend: async () => { calls.push('backend'); return pass(); },
        restartMissionWorker: async () => { calls.push('worker'); return pass(); },
        confirmNaturalReload: async () => { calls.push('natural'); return pass(); },
      },
    });
    assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH, path);
    assert.equal(result.plan.automaticExecutionAllowed, false, path);
    assert.ok(result.plan.internal.unknownPaths.includes(path), path);
    assert.deepEqual(calls, [], path);
  }
});

// The 37 unknown paths in the complete, untruncated authenticated comparison:
// d729d17c65298e4c27305bca243848585a5bc8aa -> 853343b699a3d0b8ee901c6717c145471719c85c
// trees d6e4cb02212a21a1dfb87ce4dda618a58d9ec490 -> 7cfe21101979b47b676e0ab627b01bea31e18ee9.
// These are the audited unknown subset of the 482-path range, not a claim that
// source classification proves activation of any installed native component.
const PENDING_853343_WORKER_PATH = 'scripts/completion-guardian.mjs';
const PENDING_853343_NATURAL_PATHS = [
  'scripts/sovereign-commander-browser-observe.mjs',
  'scripts/sovereign-commander-capability-parity-reconcile.mjs',
  'scripts/windows/SovereignDirectoryCreateV1.cs',
  'scripts/windows/sovereign-create-directory.ps1',
  'scripts/windows/StephanosCoreLockRecoveryV1.cs',
  'scripts/windows/recover-stephanos-core-lock.ps1',
  'scripts/windows/stephanos-core-lock-recovery-policy.ps1',
];
const PENDING_853343_OFFLINE_PATHS = [
  'scripts/fixtures/sovereign-directory-package-fixture-v1.mjs',
  'scripts/protected-ready-review-lifecycle-v1.mjs',
  'scripts/sovereign-reviewer-ollama-calibration-v1.mjs',
  'scripts/sovereign-reviewer-v1.mjs',
  'scripts/sovereign-reviewer-wsl-bridge-v1.mjs',
  'scripts/windows/stephanos-core-absent-bootstrap.test.ps1',
  'scripts/windows/test-starfield-vr-telemetry-invocation.ps1',
  'scripts/windows/SovereignBrowserWitnessHost.cs',
  'scripts/windows/install-sovereign-browser-witness.ps1',
  'scripts/windows/uninstall-sovereign-browser-witness.ps1',
  'scripts/windows/build-original-r7-native-qualification.ps1',
  'scripts/windows/inspect-r7-hosted-linux-lab-capacity.py',
  'src/windows/Stephanos.OriginalR7CustodyWitness/ProspectiveNativeScopeCapture.cs',
  'src/windows/Stephanos.OriginalR7CustodyWitness/ProspectiveProcessingClaimContext.cs',
  'src/windows/Stephanos.OriginalR7NativeQualification/.gitignore',
  'src/windows/Stephanos.OriginalR7NativeQualification/Client.c',
  'src/windows/Stephanos.OriginalR7NativeQualification/NativeQualification.c',
  'src/windows/Stephanos.OriginalR7NativeQualification/Protocol.h',
  'src/windows/Stephanos.ProspectiveProcessingClaimContext.Tests/.gitignore',
  'src/windows/Stephanos.ProspectiveProcessingClaimContext.Tests/Program.cs',
  'src/windows/Stephanos.ProspectiveProcessingClaimContext.Tests/Stephanos.ProspectiveProcessingClaimContext.Tests.csproj',
  'scripts/windows/build-spatial-window.ps1',
  'scripts/windows/install-spatial-window.ps1',
  'scripts/windows/install-stephanos-spatial-workspace-shortcut.ps1',
  'scripts/windows/launch-stephanos-spatial-workspace.ps1',
  'scripts/windows/start-spatial-window-host.ps1',
  'src/windows/Stephanos.SpatialWindow/SpatialWindow.cpp',
];
const PENDING_853343_KNOWN_PATHS = [
  PENDING_853343_WORKER_PATH, ...PENDING_853343_NATURAL_PATHS, ...PENDING_853343_OFFLINE_PATHS,
];
const PENDING_853343_UNRESOLVED_PATHS = [
  'scripts/spatial-window-host.mjs',
  'shared/vr/spatialDesktopSurfaceContractV1.mjs',
];
const PENDING_853343_UNKNOWN_ESTATE = [
  ...PENDING_853343_KNOWN_PATHS, ...PENDING_853343_UNRESOLVED_PATHS,
];
// Five actual members of the same range retain its six existing refresh
// targets and its separate desktop plugin-host and resident relay obligations.
const PENDING_853343_EXISTING_OWNER_PATHS = [
  'apps/spatial-bridge/holodeck-room-v1.mjs',
  'shared/agents/sovereignCommanderRemoteMailboxV1.mjs',
  'scripts/battle-bridge-github-command-mailbox.mjs',
  'plugins/sovereign-commander/plugin.json',
  'scripts/control-tower-build-consumer-v1.mjs',
];

function pending853343Adapters(calls, sourceHead = B) {
  return Object.fromEntries([
    'refreshUi', 'proveVrAtlas', 'restartBackend', 'restartMissionWorker',
    'restartGitHubMailbox', 'refreshSovereignCommander', 'confirmNaturalReload',
    'verifySovereignPluginHost',
  ].map(name => [name, async () => { calls.push(name); return pass(sourceHead); }]));
}

test('audited pending 853343 partition assigns 35 exact paths to their existing owners', async () => {
  assert.equal(new Set(PENDING_853343_UNKNOWN_ESTATE).size, 37);
  assert.equal(PENDING_853343_NATURAL_PATHS.length, 7);
  assert.equal(PENDING_853343_OFFLINE_PATHS.length, 27);
  for (const [paths, targets, classification] of [
    [[PENDING_853343_WORKER_PATH], [POST_SYNC_REFRESH_TARGETS.MISSION_WORKER],
      POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY],
    [PENDING_853343_NATURAL_PATHS, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD],
      POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY],
    [PENDING_853343_OFFLINE_PATHS, [],
      POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED],
  ]) {
    for (const path of paths) {
      const plan = classifyPostSyncRefresh([path]);
      assert.equal(plan.classification, classification, path);
      assert.deepEqual(plan.targetIds, targets, path);
      assert.equal(plan.unknownPathCount, 0, path);
      assert.equal(plan.noRuntimePathCount, targets.length ? 0 : 1, path);
      assert.equal(plan.automaticExecutionAllowed, true, path);
    }
  }
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: PENDING_853343_KNOWN_PATHS,
    adapters: pending853343Adapters(calls),
  });
  assert.equal(result.plan.changedPathCount, 35);
  assert.equal(result.plan.noRuntimePathCount, 27);
  assert.deepEqual(result.plan.internal.noRuntimePaths, PENDING_853343_OFFLINE_PATHS);
  assert.deepEqual(result.plan.internal.unknownPaths, []);
  assert.deepEqual(result.plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER, POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ]);
  assert.equal(result.plan.pluginHostActivationRequired, false);
  assert.equal(result.plan.sovereignRelayRefreshRequired, false);
  assert.deepEqual(calls, ['restartMissionWorker', 'confirmNaturalReload']);
  assert.equal(result.ok, true);
  assert.equal(result.exactHeadProofOk, true);
});

test('audited pending 853343 estate retains Spatial debt and independent plugin/relay obligations', async () => {
  const calls = [];
  const targets = [
    POST_SYNC_REFRESH_TARGETS.UI_4173,
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
    POST_SYNC_REFRESH_TARGETS.GITHUB_MAILBOX,
    POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B,
    changedPaths: [...PENDING_853343_UNKNOWN_ESTATE, ...PENDING_853343_EXISTING_OWNER_PATHS],
    adapters: pending853343Adapters(calls),
    // Even exact stored target receipts cannot waive unresolved ownership.
    completedResults: targets.map(targetId => ({
      targetId, ...pass(),
      ...(targetId === POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER
        ? { sovereignRelayProof: relayProof() } : {}),
    })),
  });
  assert.equal(result.ok, false);
  assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED);
  assert.equal(result.blocker, 'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN');
  assert.equal(result.plan.changedPathCount, 42);
  assert.equal(result.plan.noRuntimePathCount, 27);
  assert.equal(result.plan.unknownPathCount, 0);
  assert.equal(result.plan.spatialAdoptionPathCount, 2);
  assert.equal(result.plan.spatialAdoptionRequired, true);
  assert.deepEqual(result.plan.internal.unknownPaths, []);
  assert.deepEqual(result.plan.internal.spatialAdoptionPaths, PENDING_853343_UNRESOLVED_PATHS);
  assert.deepEqual(result.plan.targetIds, targets);
  assert.equal(result.plan.pluginHostActivationRequired, true);
  assert.equal(result.plan.sovereignRelayRefreshRequired, true);
  assert.equal(result.plan.automaticExecutionAllowed, true);
  assert.equal(result.exactHeadProofOk, false);
  assert.deepEqual(result.results.map(row => row.targetId), targets);
  assert.ok(result.results.every(row => row.resumed === true));
  assert.deepEqual(calls, ['verifySovereignPluginHost']);
});

test('audited pending 853343 offline sources do not invoke installers observers reviewers or refresh adapters', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: PENDING_853343_OFFLINE_PATHS,
    adapters: pending853343Adapters(calls),
  });
  assert.equal(result.ok, true);
  assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(result.plan.targetIds, []);
  assert.deepEqual(result.results, []);
  assert.deepEqual(calls, []);
});

test('audited pending 853343 worker and invocation owners reject stale proof without calling other owners', async () => {
  for (const [paths, target, adapter] of [
    [[PENDING_853343_WORKER_PATH], POST_SYNC_REFRESH_TARGETS.MISSION_WORKER, 'restartMissionWorker'],
    [PENDING_853343_NATURAL_PATHS, POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD, 'confirmNaturalReload'],
  ]) {
    for (const sourceHead of [A, B]) {
      const calls = [];
      const result = await executePostSyncRefreshPlan({
        beforeHead: A, afterHead: B, changedPaths: paths,
        adapters: pending853343Adapters(calls, sourceHead),
      });
      assert.deepEqual(result.plan.targetIds, [target]);
      assert.deepEqual(calls, [adapter]);
      assert.equal(result.ok, sourceHead === B);
      assert.equal(result.exactHeadProofOk, sourceHead === B);
      assert.equal(result.blocker, sourceHead === B ? '' : 'REFRESH_PROOF_FAILED:' + target);
    }
  }
});

test('audited pending 853343 allowances refuse sibling and version lookalikes before any adapter runs', async () => {
  const neighbors = [
    ...PENDING_853343_KNOWN_PATHS.map(path => path.replace(/(\.[^/.]+)$/, '-unregistered$1')),
    'scripts/sovereign-reviewer-v2.mjs',
    'scripts/fixtures/sovereign-directory-package-fixture-v2.mjs',
    'scripts/windows/SovereignDirectoryCreateV2.cs',
    'src/windows/Stephanos.OriginalR7NativeQualificationV2/Client.c',
    'src/windows/Stephanos.SpatialWindowV2/SpatialWindow.cpp',
  ];
  for (const path of neighbors) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: [...PENDING_853343_KNOWN_PATHS, path],
      adapters: pending853343Adapters(calls),
    });
    assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH, path);
    assert.equal(result.plan.automaticExecutionAllowed, false, path);
    assert.deepEqual(result.plan.internal.unknownPaths, [path], path);
    assert.deepEqual(calls, [], path);
  }
});

test('audited pending 853343 allowances preserve unrelated OpenClaw approval and unsafe-path gates', async () => {
  const calls = [];
  const openClawPath = 'integrations/openclaw/stephanos-ignite-command/index.mjs';
  const gated = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: [...PENDING_853343_KNOWN_PATHS, openClawPath],
    adapters: pending853343Adapters(calls),
  });
  assert.equal(gated.ok, false);
  assert.equal(gated.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.APPROVAL_REQUIRED_OPENCLAW);
  assert.equal(gated.blocker, 'OPENCLAW_REFRESH_APPROVAL_REQUIRED');
  assert.deepEqual(gated.plan.internal.openClawPaths, [openClawPath]);
  assert.equal(gated.plan.openClawApprovalRequired, true);
  assert.equal(gated.safeRefreshesCompleted, true);
  assert.deepEqual(calls, ['restartMissionWorker', 'confirmNaturalReload']);

  const unsafeCalls = [];
  const unsafe = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: [...PENDING_853343_KNOWN_PATHS, '../outside.ps1'],
    adapters: pending853343Adapters(unsafeCalls),
  });
  assert.equal(unsafe.ok, false);
  assert.equal(unsafe.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  assert.equal(unsafe.plan.automaticExecutionAllowed, false);
  assert.deepEqual(unsafe.plan.internal.unsafePaths, ['../outside.ps1']);
  assert.deepEqual(unsafe.results, []);
  assert.deepEqual(unsafeCalls, []);
});

test('hosted exact-head escalation stops blocking disjoint backend refresh but cannot discharge Spatial adoption',async()=>{
  const hosted='scripts/exact-head-qualified-escalation-v1.mjs';
  const backend='stephanos-server/services/submitGoalTool.js';
  const spatial=['scripts/spatial-window-host.mjs','shared/vr/spatialDesktopSurfaceContractV1.mjs'];
  const plan=classifyPostSyncRefresh([hosted,backend,...spatial]);
  assert.equal(plan.unknownPathCount,0);
  assert.equal(plan.noRuntimePathCount,1);
  assert.equal(plan.spatialAdoptionRequired,true);
  assert.equal(plan.classification,'BLOCKED_SPATIAL_ADOPTION_REQUIRED');
  assert.ok(plan.targetIds.includes('stephanos-backend-8787'));
  assert.deepEqual(plan.internal.spatialAdoptionPaths,spatial);
  const unrelated=classifyPostSyncRefresh(['scripts/exact-head-qualified-escalation-v2.mjs',backend]);
  assert.equal(unrelated.classification,'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
  assert.equal(unrelated.unknownPathCount,1);
  assert.equal(unrelated.automaticExecutionAllowed,false);
});

test('post-sync target proof denies contradictory nonempty blocker across normal target families', () => {
  const paths = ['stephanos-server/services/submitGoalTool.js'];
  const plan = classifyPostSyncRefresh(paths);
  const targetId = POST_SYNC_REFRESH_TARGETS.BACKEND_8787;
  for (const blocker of ['BACKEND_NOT_HEALTHY', 'REFRESH_TARGET_PROOF_FAILED', ' ']) {
    assert.equal(postSyncRefreshTargetResultPass({ ...pass(), blocker }, { targetId, plan, expectedHead: B }), false);
  }
  assert.equal(postSyncRefreshTargetResultPass({ ...pass(), blocker: '' }, { targetId, plan, expectedHead: B }), true);
  assert.equal(postSyncRefreshTargetResultPass(pass(), { targetId, plan, expectedHead: B }), true);
});

test('post-sync executor rejects fresh contradictory backend proof even when success flags match head', async () => {
  const seen = [];
  const path = 'stephanos-server/services/submitGoalTool.js';
  const denied = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: [path],
    adapters: { restartBackend: async () => ({ ...pass(), blocker: 'BACKEND_NOT_HEALTHY' }) },
    onTargetComplete: async (_results, observation) => { seen.push(observation); },
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED);
  assert.equal(denied.blocker, 'BACKEND_NOT_HEALTHY');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].failureKind, 'RESULT_UNPROVEN');
});

test('post-sync persisted contradictory success cannot resume; qualified new proof must execute', async () => {
  const path = 'stephanos-server/services/submitGoalTool.js';
  let invoked = 0;
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: [path],
    completedResults: [{ targetId: POST_SYNC_REFRESH_TARGETS.BACKEND_8787, ...pass(), blocker: 'BACKEND_NOT_HEALTHY' }],
    adapters: { restartBackend: async () => { invoked++; return { ...pass(), blocker: '' }; } },
  });
  assert.equal(invoked, 1);
  assert.equal(result.ok, true);
  assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_COMPLETE);
  assert.equal(result.results[0].resumed, undefined);
});

test('post-sync persisted contradictory proof plus absent handler remains blocked', async () => {
  const path = 'stephanos-server/services/submitGoalTool.js';
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: [path],
    completedResults: [{ targetId: POST_SYNC_REFRESH_TARGETS.BACKEND_8787, ...pass(), blocker: 'BACKEND_NOT_HEALTHY' }],
  });
  assert.equal(result.ok, false);
  assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED);
  assert.equal(result.blocker, `REFRESH_HANDLER_MISSING:${POST_SYNC_REFRESH_TARGETS.BACKEND_8787}`);
});

// Actual unknown members of d729d17c -> merged 56076f9. Each exact path was
// traced to its loading owner; these source classifications confer no native
// installation, fixed-runtime qualification, custody or Spatial acceptance.
const MERGED_56076_NATURAL_PATHS = [
  'scripts/sovereign-commander-spatial-workspace.mjs',
  'scripts/windows/SovereignFileCopyV1.cs',
  'scripts/windows/sovereign-copy-file-content.ps1',
  'scripts/windows/SovereignFileMoveV1.cs',
  'scripts/windows/sovereign-move-file.ps1',
  'scripts/windows/SovereignPdfWriteV1.cs',
  'scripts/windows/sovereign-write-pdf.ps1',
  'scripts/windows/SovereignSearchV1.cs',
  'scripts/windows/sovereign-search.ps1',
];
const MERGED_56076_OFFLINE_PATHS = [
  'scripts/exact-head-qualified-escalation-v1.mjs',
  'scripts/fixtures/sovereign-fixed-runtime-adoption-parent-fixture-v1.mjs',
  'scripts/fixtures/sovereign-fixed-runtime-parent-protocol-fixture-v1.mjs',
  'scripts/fixtures/sovereign-fixed-runtime-source-proof-fixture-v1.mjs',
  'scripts/windows/SovereignFixedRuntimeJobV1.cs',
  'scripts/windows/SovereignFixedRuntimeSourceV1.cs',
  'scripts/windows/prepare-spatial-workspace.ps1',
  'scripts/windows/spatial-window-install-lock.ps1',
];
const MERGED_56076_KNOWN_PATHS = [...MERGED_56076_NATURAL_PATHS, ...MERGED_56076_OFFLINE_PATHS];

function ownedRefreshRecord(result, phase = result.ok ? 'complete' : 'blocked') {
  return {
    ...buildPostSyncRefreshProjection(result, { beforeHead: A, afterHead: B }),
    schemaVersion: 'shared-agent-workspace-record.v1', kind: 'stephanos.shared_workspace.status',
    statusId: 'post-sync-runtime-refresh-current', phase,
  };
}

test('merged 56076 unknown partition admits only the 17 audited loading owners', () => {
  assert.equal(new Set(MERGED_56076_KNOWN_PATHS).size, 17);
  assert.equal(MERGED_56076_NATURAL_PATHS.length, 9);
  assert.equal(MERGED_56076_OFFLINE_PATHS.length, 8);
  for (const [paths, targets, classification] of [
    [MERGED_56076_NATURAL_PATHS, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD], POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY],
    [MERGED_56076_OFFLINE_PATHS, [], POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED],
  ]) {
    for (const path of paths) {
      const plan = classifyPostSyncRefresh([path]);
      assert.equal(plan.classification, classification, path);
      assert.deepEqual(plan.targetIds, targets, path);
      assert.equal(plan.unknownPathCount, 0, path);
      assert.equal(plan.noRuntimePathCount, targets.length ? 0 : 1, path);
      assert.equal(plan.spatialAdoptionRequired, false, path);
    }
  }
});

test('merged 56076 offline inputs invoke nothing and explicit command sources require current checkout proof', async () => {
  const offlineCalls = [];
  const offline = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: MERGED_56076_OFFLINE_PATHS,
    adapters: pending853343Adapters(offlineCalls),
  });
  assert.equal(offline.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(offline.results, []);
  assert.deepEqual(offlineCalls, []);
  for (const sourceHead of [A, B]) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: MERGED_56076_KNOWN_PATHS,
      adapters: pending853343Adapters(calls, sourceHead),
    });
    assert.deepEqual(calls, ['confirmNaturalReload']);
    assert.deepEqual(result.plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
    assert.equal(result.plan.noRuntimePathCount, 8);
    assert.equal(result.ok, sourceHead === B);
    assert.equal(result.exactHeadProofOk, sourceHead === B);
  }
});

test('merged 56076 source adoption cannot qualify the actual fixed native preparation boundary', async () => {
  const { executeFixedMaintenanceRuntimeV1, consumeFixedRuntimeTerminalProvenanceV1 } =
    await import('../../scripts/sovereign-fixed-runtime-parent-v1.mjs');
  const adopted = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: MERGED_56076_KNOWN_PATHS,
    adapters: { confirmNaturalReload: async () => pass() },
  });
  assert.equal(adopted.ok, true);
  const binding = {
    requestId: 'fixture-source-adoption-only', sourceHead: B, custodyRecordSha256: 'c'.repeat(64),
    nativeRecordId: 26, actionId: 'prepare-spatial-workspace',
  };
  let prepared = false;
  const denied = await executeFixedMaintenanceRuntimeV1(adopted, binding, {
    onPrepared: () => { prepared = true; return true; },
  });
  assert.equal(denied.reason, 'FIXED_RUNTIME_FRESH_QUALIFICATION_REQUIRED');
  assert.equal(denied.taskRootCreated, false);
  assert.equal(prepared, false);
  assert.equal(consumeFixedRuntimeTerminalProvenanceV1(adopted, binding), false);
});

test('merged 56076 classifications retain both resident Spatial paths and durable adoption debt', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B,
    changedPaths: [...MERGED_56076_KNOWN_PATHS, ...PENDING_853343_UNRESOLVED_PATHS],
    adapters: pending853343Adapters(calls),
  });
  assert.deepEqual(calls, ['confirmNaturalReload']);
  assert.equal(result.ok, false);
  assert.equal(result.exactHeadProofOk, false);
  assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
  assert.equal(result.blocker, 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN');
  assert.equal(result.safeRefreshesCompleted, true);
  assert.equal(result.plan.unknownPathCount, 0);
  assert.equal(result.plan.spatialAdoptionPathCount, 2);
  assert.deepEqual(result.plan.internal.spatialAdoptionPaths, PENDING_853343_UNRESOLVED_PATHS);
  const debt = collectPostSyncRefreshDebt({ refreshRecord: JSON.parse(JSON.stringify(ownedRefreshRecord(result))) });
  assert.equal(debt.ok, true);
  assert.equal(debt.completion, null);
  assert.equal(debt.spatialAdoptionRequired, true);
  assert.deepEqual(debt.spans, [{ beforeHead: A, afterHead: B }]);
});

test('merged 56076 source classifications cannot waive independent relay or plugin-host proof', async () => {
  const changedPaths = [
    ...MERGED_56076_KNOWN_PATHS, ...PENDING_853343_UNRESOLVED_PATHS, ...PENDING_853343_EXISTING_OWNER_PATHS,
  ];
  for (const qualifiedRelay of [false, true]) {
    const calls = [];
    const adapters = pending853343Adapters(calls);
    if (qualifiedRelay) adapters.refreshSovereignCommander = async () => {
      calls.push('refreshSovereignCommander');
      return { ...pass(), sovereignRelayProof: relayProof() };
    };
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths, adapters });
    assert.equal(result.ok, false);
    assert.equal(result.exactHeadProofOk, false);
    assert.equal(result.plan.sovereignRelayRefreshRequired, true);
    assert.equal(result.plan.pluginHostActivationRequired, true);
    assert.equal(result.plan.spatialAdoptionRequired, true);
    assert.equal(result.plan.unknownPathCount, 0);
    assert.equal(result.blocker, qualifiedRelay
      ? 'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN' : 'SOVEREIGN_RELAY_REFRESH_PROOF_UNPROVEN');
    assert.equal(calls.includes('confirmNaturalReload'), qualifiedRelay);
    assert.equal(calls.includes('verifySovereignPluginHost'), qualifiedRelay);
  }
});

test('merged 56076 exact allowances refuse neighboring files and unsafe paths before adapters', async () => {
  const unknown = [
    ...MERGED_56076_KNOWN_PATHS.map(path => path.replace(/(\.[^/.]+)$/, '-unregistered$1')),
    'scripts/windows/SovereignFixedRuntimeJobV2.cs', 'scripts/windows/SovereignSearchV2.cs',
    'scripts/fixtures/sovereign-fixed-runtime-source-proof-fixture-v2.mjs',
    'scripts/windows/PREPARE-SPATIAL-WORKSPACE.ps1',
  ];
  for (const path of [...unknown, '../outside.ps1']) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: [...MERGED_56076_KNOWN_PATHS, path],
      adapters: pending853343Adapters(calls),
    });
    const unsafe = path === '../outside.ps1';
    assert.equal(result.classification, unsafe ? POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH
      : POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH, path);
    assert.equal(result.plan.automaticExecutionAllowed, false, path);
    assert.deepEqual(unsafe ? result.plan.internal.unsafePaths : result.plan.internal.unknownPaths, [path], path);
    assert.deepEqual(result.results, [], path);
    assert.deepEqual(calls, [], path);
  }
});

test('conflicting fresh target identity stays failed through canonical checkpoints projection and resume', async () => {
  const targetId = POST_SYNC_REFRESH_TARGETS.BACKEND_8787;
  const changedPaths = ['stephanos-server/services/submitGoalTool.js'];
  const plan = classifyPostSyncRefresh(changedPaths);
  for (const suppliedId of [POST_SYNC_REFRESH_TARGETS.UI_4173, 'unknown-target', '', false, null, '__proto__',
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD, undefined, targetId]) {
    const valid = suppliedId === undefined || suppliedId === targetId;
    const response = { ...pass(), targetId: suppliedId, freshProcessLoaded: true };
    assert.equal(postSyncRefreshTargetResultPass(response, { targetId, plan, expectedHead: B }), valid);
    const checkpoints = [];
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths,
      adapters: { restartBackend: async () => response },
      onTargetComplete: async (rows, observation) => {
        assert.equal(rows[0], observation.result);
        assert.equal(Object.isFrozen(observation.result), true);
        checkpoints.push({ rows, observation });
      },
    });
    assert.equal(result.ok, valid);
    assert.equal(result.results[0].targetId, targetId);
    assert.equal(result.results[0].ok, valid);
    assert.equal(result.results[0].exactHeadProofOk, valid);
    assert.equal(checkpoints.length, 1);
    assert.equal(checkpoints[0].observation.targetId, targetId);
    assert.equal(checkpoints[0].observation.failureKind, valid ? '' : 'RESULT_UNPROVEN');
    const record = ownedRefreshRecord(result);
    assert.equal(record.resultTargets[0].targetId, targetId);
    assert.equal(record.resultTargets[0].ok, valid);
    const debt = collectPostSyncRefreshDebt({ refreshRecord: JSON.parse(JSON.stringify(record)) });
    assert.equal(debt.ok, true);
    assert.equal(debt.completion !== null, valid);
    if (!valid) {
      assert.equal(result.blocker, 'REFRESH_TARGET_IDENTITY_UNPROVEN');
      assert.equal(result.results[0].freshProcessLoaded, false);
      let invoked = 0;
      const retried = await executePostSyncRefreshPlan({
        beforeHead: A, afterHead: B, changedPaths, completedResults: result.results,
        adapters: { restartBackend: async () => { invoked++; return pass(); } },
      });
      assert.equal(invoked, 1);
      assert.equal(retried.ok, true);
      assert.equal(retried.results[0].resumed, undefined);
    }
  }
});

test('a backend response cannot duplicate a completed UI identity and preserves its original refusal', async () => {
  const checkpoints = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B,
    changedPaths: ['stephanos-ui/src/main.jsx', 'stephanos-server/services/submitGoalTool.js'],
    adapters: {
      refreshUi: async () => pass(),
      restartBackend: async () => ({ ...pass(), targetId: POST_SYNC_REFRESH_TARGETS.UI_4173, blocker: 'BACKEND_NOT_HEALTHY' }),
    },
    onTargetComplete: async (rows, observation) => { checkpoints.push({ rows, observation }); },
  });
  const expected = [POST_SYNC_REFRESH_TARGETS.UI_4173, POST_SYNC_REFRESH_TARGETS.BACKEND_8787];
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'BACKEND_NOT_HEALTHY');
  assert.deepEqual(result.plan.targetIds, expected);
  assert.deepEqual(result.results.map(row => row.targetId), expected);
  assert.deepEqual(checkpoints.at(-1).rows.map(row => row.targetId), expected);
  assert.equal(checkpoints.at(-1).observation.result, result.results[1]);
  const projection = ownedRefreshRecord(result);
  assert.deepEqual(projection.resultTargets.map(row => row.targetId), expected);
  assert.deepEqual(projection.resultTargets.map(row => row.ok), [true, false]);
  assert.equal(collectPostSyncRefreshDebt({ refreshRecord: projection }).ok, true);
});

test('raw duplicate planned checkpoints refuse all status and head orderings before any side effect', async () => {
  const targetId = POST_SYNC_REFRESH_TARGETS.BACKEND_8787;
  const good = { targetId, ...pass() };
  const bad = { ...good, ok: false, exactHeadProofOk: false, blocker: 'BACKEND_NOT_HEALTHY' };
  const stale = { targetId, ...pass(A) };
  const contradictory = { ...good, blocker: 'BACKEND_NOT_HEALTHY' };
  for (const completedResults of [[good, good], [good, bad], [bad, good], [bad, bad],
    [stale, good], [good, stale], [contradictory, good], [good, contradictory]]) {
    let effects = 0;
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: ['stephanos-server/services/submitGoalTool.js'], completedResults,
      adapters: { restartBackend: async () => { effects++; return pass(); } },
      onTargetComplete: async () => { effects++; },
    });
    assert.equal(result.ok, false);
    assert.equal(result.exactHeadProofOk, false);
    assert.equal(result.blocker, 'REFRESH_COMPLETED_RESULT_AMBIGUOUS:' + targetId);
    assert.deepEqual(result.results, []);
    assert.equal(effects, 0);
  }
  let invoked = 0;
  const unique = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: ['stephanos-server/services/submitGoalTool.js'],
    completedResults: [good, { targetId: 'unplanned' }, { targetId: 'unplanned', ok: false }, null],
    adapters: { restartBackend: async () => { invoked++; return pass(); } },
  });
  assert.equal(unique.ok, true);
  assert.equal(unique.results[0].resumed, true);
  assert.equal(invoked, 0);
});

test('actual durable debt reader rejects duplicate raw rows before downstream resume filtering', async () => {
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: ['stephanos-server/services/submitGoalTool.js'],
    adapters: { restartBackend: async () => pass() },
  });
  const complete = ownedRefreshRecord(result);
  assert.equal(collectPostSyncRefreshDebt({ refreshRecord: complete }).completion.ok, true);
  const good = complete.resultTargets[0];
  const bad = { ...good, ok: false, exactHeadProofOk: false, blocker: 'BACKEND_NOT_HEALTHY' };
  for (const phase of ['complete', 'checkpoint-1']) {
    const record = phase === 'complete' ? complete : {
      ...complete, phase, classification: POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED,
      finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_BLOCKED', exactHeadProofOk: false, blocker: 'REFRESH_PENDING',
    };
    assert.equal(collectPostSyncRefreshDebt({ refreshRecord: record }).ok, true);
    for (const rows of [[good, good], [good, bad], [bad, good]]) {
      const denied = collectPostSyncRefreshDebt({
        refreshRecord: JSON.parse(JSON.stringify({ ...record, resultTargets: rows })),
      });
      assert.equal(denied.ok, false);
    }
  }
});

test('projection rechecks every planned target and does not display contradictory proofs as successful', async () => {
  for (const blocker of ['BACKEND_NOT_HEALTHY', ' ', false, null, 0]) {
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: ['stephanos-server/services/submitGoalTool.js'],
      adapters: { restartBackend: async () => ({ ...pass(), blocker }) },
    });
    assert.equal(result.ok, false);
    const record = ownedRefreshRecord(result);
    assert.equal(record.resultTargets[0].ok, false);
    assert.equal(record.resultTargets[0].exactHeadProofOk, false);
    assert.equal(collectPostSyncRefreshDebt({ refreshRecord: record }).completion, null);
  }
  const plan = classifyPostSyncRefresh(['stephanos-server/services/submitGoalTool.js']);
  const unexpected = buildPostSyncRefreshProjection({
    ok: false, plan, results: [{ targetId: POST_SYNC_REFRESH_TARGETS.UI_4173, ...pass() }],
  }, { beforeHead: A, afterHead: B });
  assert.equal(unexpected.resultTargets[0].ok, false);
  assert.equal(unexpected.resultTargets[0].exactHeadProofOk, false);
  assert.equal(unexpected.resultTargets[0].blocker, 'REFRESH_TARGET_PROOF_FAILED');
});

// Exact 23 unknown members of the authenticated d729d17c -> ac5ee351 range.
// The resident import chain is Commander HTTP -> Caravan HTTP -> page/native
// bridge. The bridge captures its fixed probe contract, then rereads and checks
// the PowerShell bytes on each bounded call. Offline enrollment and native
// compilation retain the separate #1814 authority and installation boundary.
const CARAVAN_RESIDENT_PATHS = [
  'scripts/battle-bridge-caravan-http-v1.mjs',
  'scripts/battle-bridge-caravan-page-v1.mjs',
  'scripts/windows/battle-bridge-mobile-install-native-v1.mjs',
];
const CARAVAN_PROBE_PATH = 'scripts/windows/observe-battle-bridge-mobile-install-v1.ps1';
const CARAVAN_OFFLINE_PATHS = [
  'scripts/battle-bridge-mobile-install-enrollment-bootstrap-v1.mjs',
  'scripts/battle-bridge-mobile-install-enrollment-review-v1.mjs',
  'scripts/battle-bridge-mobile-partial-preservation-review-v1.mjs',
  'scripts/fixtures/mobile-device-pairing-v1.mjs',
  'scripts/fixtures/sovereign-mobile-installer-native-source-v1.mjs',
  'scripts/windows/SovereignMobileInstallAnchorV1.cs',
  'scripts/windows/SovereignMobileInstallAssertionV1.cs',
  'scripts/windows/SovereignMobileInstallEnrollmentV1.cs',
  'scripts/windows/SovereignMobileInstallEntryV1.cs',
  'scripts/windows/SovereignMobileInstallExecutorV1.cs',
  'scripts/windows/SovereignMobileInstallJournalV1.cs',
  'scripts/windows/SovereignMobileInstallProvisioningV1.cs',
  'scripts/windows/SovereignMobileInstallReceiptV1.cs',
  'scripts/windows/SovereignMobileInstallReconciliationV1.cs',
  'scripts/windows/SovereignMobileInstallReleaseV1.cs',
  'scripts/windows/SovereignMobileInstallRequestsV1.cs',
  'scripts/windows/install-battle-bridge-mobile-installer-v1.ps1',
  'scripts/windows/preserve-battle-bridge-mobile-partial-v1.ps1',
  'scripts/windows/test-sovereign-fixed-runtime-job-v1.ps1',
];
const CARAVAN_AUDITED_PATHS = [...CARAVAN_RESIDENT_PATHS, CARAVAN_PROBE_PATH, ...CARAVAN_OFFLINE_PATHS];

test('Caravan unknown partition uses the existing resident, per-call and offline owners', () => {
  assert.equal(new Set(CARAVAN_AUDITED_PATHS).size, 23);
  for (const [paths, targets] of [
    [CARAVAN_RESIDENT_PATHS, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]],
    [[CARAVAN_PROBE_PATH], [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]],
    [CARAVAN_OFFLINE_PATHS, []],
  ]) {
    for (const path of paths) {
      const plan = classifyPostSyncRefresh([path]);
      assert.deepEqual(plan.targetIds, targets, path);
      assert.equal(plan.unknownPathCount, 0, path);
      assert.equal(plan.noRuntimePathCount, targets.length ? 0 : 1, path);
      assert.equal(plan.automaticExecutionAllowed, true, path);
    }
  }
  const plan = classifyPostSyncRefresh(CARAVAN_AUDITED_PATHS);
  assert.equal(plan.noRuntimePathCount, 19);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER, POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
});

test('Caravan offline adoption invokes nothing and probe adoption checks only the current checkout', async () => {
  const calls = [];
  const offline = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
    changedPaths: CARAVAN_OFFLINE_PATHS, adapters: pending853343Adapters(calls) });
  assert.equal(offline.ok, true);
  assert.equal(offline.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(offline.results, []);
  assert.deepEqual(calls, []);
  for (const sourceHead of [A, B]) {
    const probeCalls = [];
    const probe = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths: [CARAVAN_PROBE_PATH, ...CARAVAN_OFFLINE_PATHS],
      adapters: pending853343Adapters(probeCalls, sourceHead) });
    assert.deepEqual(probeCalls, ['confirmNaturalReload']);
    assert.equal(probe.ok, sourceHead === B);
    assert.equal(probe.exactHeadProofOk, sourceHead === B);
  }
});

test('Caravan resident admission preserves native refusals and stops before later targets', async () => {
  for (const refusal of [
    { ...pass(), ok: false, blocker: 'SOVEREIGN_COMMANDER_NORMAL_OPERATOR_REQUIRED' },
    { ...pass(), ok: false, blocker: 'SOVEREIGN_MAINTENANCE_OWNER_BUSY' },
    { ...pass(), ok: false, blocker: 'FIXED_RUNTIME_RESOURCE_GOVERNOR_HOLD' },
    pass(A), { ...pass(), exactHeadProofOk: false },
  ]) {
    const calls = [];
    const checkpoints = [];
    const adapters = pending853343Adapters(calls);
    adapters.refreshSovereignCommander = async () => { calls.push('refreshSovereignCommander'); return refusal; };
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths: CARAVAN_AUDITED_PATHS, adapters,
      onTargetComplete: rows => checkpoints.push(rows) });
    assert.equal(result.ok, false);
    assert.equal(result.exactHeadProofOk, false);
    assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_REFRESH_FAILED);
    assert.equal(result.blocker, refusal.blocker || 'REFRESH_PROOF_FAILED:sovereign-commander');
    assert.deepEqual(calls, ['refreshSovereignCommander']);
    assert.equal(checkpoints.length, 1);
    assert.equal(ownedRefreshRecord(result).resultTargets[0].ok, false);
  }
});

test('Caravan mixed refresh retains relay, plugin-host and durable Spatial obligations', async () => {
  const targetCalls = ['refreshUi', 'restartBackend', 'restartMissionWorker', 'restartGitHubMailbox', 'refreshSovereignCommander'];
  for (const [qualifiedRelay, pluginChanged, blocker] of [
    [false, true, 'SOVEREIGN_RELAY_REFRESH_PROOF_UNPROVEN'],
    [true, true, 'SOVEREIGN_DESKTOP_PLUGIN_HOST_ACTIVATION_UNPROVEN'],
    [true, false, 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN'],
  ]) {
    const calls = [];
    const adapters = pending853343Adapters(calls);
    adapters.refreshSovereignCommander = async () => {
      calls.push('refreshSovereignCommander');
      return { ...pass(), ...(qualifiedRelay ? { sovereignRelayProof: relayProof() } : {}) };
    };
    const changedPaths = [...CARAVAN_AUDITED_PATHS, ...PENDING_853343_UNRESOLVED_PATHS,
      ...PENDING_853343_EXISTING_OWNER_PATHS.filter(path => pluginChanged || !path.endsWith('/plugin.json'))];
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B, changedPaths, adapters });
    assert.equal(result.plan.unknownPathCount, 0);
    assert.equal(result.plan.automaticExecutionAllowed, true);
    assert.equal(result.plan.targetIds.length, 6);
    assert.equal(result.plan.sovereignRelayRefreshRequired, true);
    assert.equal(result.plan.pluginHostActivationRequired, pluginChanged);
    assert.deepEqual(result.plan.internal.spatialAdoptionPaths, PENDING_853343_UNRESOLVED_PATHS);
    assert.equal(result.ok, false);
    assert.equal(result.exactHeadProofOk, false);
    assert.equal(result.blocker, blocker);
    assert.deepEqual(calls, [...targetCalls, ...(qualifiedRelay ? ['confirmNaturalReload'] : []),
      ...(qualifiedRelay && pluginChanged ? ['verifySovereignPluginHost'] : [])]);
    const debt = collectPostSyncRefreshDebt({ refreshRecord: JSON.parse(JSON.stringify(ownedRefreshRecord(result))) });
    assert.equal(debt.ok, true);
    assert.equal(debt.completion, null);
    assert.equal(debt.spatialAdoptionRequired, true);
    assert.deepEqual(debt.spans, [{ beforeHead: A, afterHead: B }]);
  }
});

test('Caravan exact allowances refuse every unregistered neighbor and unsafe path before invocation', async () => {
  const unknown = [
    ...CARAVAN_AUDITED_PATHS.map(path => path.replace(/(\.[^/.]+)$/, '-unregistered$1')),
    'scripts/battle-bridge-caravan-http-v2.mjs',
    'scripts/windows/SovereignMobileInstallEntryV2.cs',
    'scripts/windows/OBSERVE-BATTLE-BRIDGE-MOBILE-INSTALL-V1.ps1',
    'scripts/fixtures/mobile-device-pairing-v2.mjs',
    'scripts/windows/test-sovereign-fixed-runtime-job-v2.ps1',
  ];
  for (const path of [...unknown, '../outside.ps1']) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths: [...CARAVAN_AUDITED_PATHS, path], adapters: pending853343Adapters(calls) });
    const unsafe = path === '../outside.ps1';
    assert.equal(result.classification, unsafe ? POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH
      : POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH, path);
    assert.equal(result.plan.automaticExecutionAllowed, false, path);
    assert.deepEqual(unsafe ? result.plan.internal.unsafePaths : result.plan.internal.unknownPaths, [path], path);
    assert.deepEqual(result.results, [], path);
    assert.deepEqual(calls, [], path);
  }
});

test('Caravan source classifications retain the separate OpenClaw approval gate', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
    changedPaths: [...CARAVAN_AUDITED_PATHS, 'integrations/openclaw/stephanos-ignite-command/index.mjs'],
    adapters: pending853343Adapters(calls) });
  assert.deepEqual(calls, ['refreshSovereignCommander', 'confirmNaturalReload']);
  assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.APPROVAL_REQUIRED_OPENCLAW);
  assert.equal(result.blocker, 'OPENCLAW_REFRESH_APPROVAL_REQUIRED');
  assert.equal(result.ok, false);
  assert.equal(result.exactHeadProofOk, false);
  assert.equal(result.plan.openClawPathCount, 1);
});

test('exact offline Starfield recovery support and tests do not activate a native host', () => {
 const exact = [
  "scripts/windows/starfield-native-monitor/recovery_support/.gitattributes",
  "scripts/windows/starfield-native-monitor/recovery_support/DELEGATION-ISSUER-CONTRACT.txt",
  "scripts/windows/starfield-native-monitor/recovery_support/PASSIVE-RECOVERY-V2-CONTRACT.txt",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_delegation_policy.py",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_process_arguments.py",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_recovery_v2.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_passive_reconciliation_composition.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_prelaunch_delegation_policy.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_prelaunch_recovery_v2.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_command_observation_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_controller_handles_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_prelaunch_debugger_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_process_census_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_command_observation.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_controller_handles.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_os_image_pins.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_prelaunch_debugger.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_process_census.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_retained_inputs.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_retained_processes.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_cleanup_invocation.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_ownership.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_reconciliation.py",
  "scripts/windows/starfield-native-monitor/test_windows_cleanup_ack.py"
];
 const plan = classifyPostSyncRefresh(exact);
 assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
 assert.equal(plan.noRuntimePathCount, exact.length);
 assert.deepEqual(plan.internal.noRuntimePaths, exact);
 assert.deepEqual(plan.targetIds, []);
 assert.equal(plan.unknownPathCount, 0);
 for (const unknown of [
   'scripts/windows/starfield-native-monitor/recovery_support/native_recovery_host.py',
   'scripts/windows/starfield-native-monitor/recovery_support/test_unregistered.py',
   'scripts/windows/starfield-native-monitor/recovery_support/prelaunch_recovery_v3.py'
 ]) {
   const mixed = classifyPostSyncRefresh([...exact, unknown]);
   assert.equal(mixed.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
   assert.deepEqual(mixed.internal.unknownPaths, [unknown]);
   assert.equal(mixed.automaticExecutionAllowed, false);
 }
 const held = classifyPostSyncRefresh([...exact, 'scripts/spatial-window-host.mjs']);
 assert.equal(held.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
 assert.equal(held.spatialAdoptionRequired,true);
});

test('hosted patch escrow helper is not a resident runtime input; adjacent paths and adoption retain their gates', async () => {
  const publisher = 'scripts/codex-patch-escrow-publisher.mjs';
  const adjacent = 'scripts/codex-patch-escrow-publisher-next.mjs';
  const spatial = ['scripts/spatial-window-host.mjs', 'shared/vr/spatialDesktopSurfaceContractV1.mjs'];
  const openClaw = [
    'integrations/openclaw/stephanos-builder-provider/index.js',
    'integrations/openclaw/stephanos-builder-provider/lib/oc2-deterministic-test-build.mjs',
    'integrations/openclaw/stephanos-builder-provider/lib/oc2-gateway-provider.mjs',
    'integrations/openclaw/stephanos-builder-provider/openclaw.plugin.json',
    'scripts/battle-bridge-github-sync-policy.mjs',
  ];
  const exact = classifyPostSyncRefresh([publisher]);
  assert.equal(exact.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(exact.internal.noRuntimePaths, [publisher]);
  assert.deepEqual(exact.targetIds, []);

  const mixed = classifyPostSyncRefresh([publisher, ...spatial, ...openClaw]);
  assert.equal(mixed.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.APPROVAL_REQUIRED_OPENCLAW);
  assert.deepEqual(mixed.internal.openClawPaths, openClaw);
  assert.deepEqual(mixed.internal.spatialAdoptionPaths, spatial);
  assert.equal(mixed.spatialAdoptionRequired, true);
  assert.equal(classifyPostSyncRefresh([publisher, ...spatial]).classification,
    POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);

  const paths = [publisher, ...spatial, ...openClaw, adjacent];
  const guarded = classifyPostSyncRefresh(paths);
  assert.equal(guarded.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  assert.deepEqual(guarded.internal.unknownPaths, [adjacent]);
  assert.equal(guarded.automaticExecutionAllowed, false);
  const stopped = await executePostSyncRefreshPlan({beforeHead: A, afterHead: B, changedPaths: paths,
    adapters: {restartBackend: () => assert.fail('unknown adjacent path must not run the backend')}});
  assert.deepEqual(stopped.results, []);
  assert.equal(stopped.ok, false);
});

test('reviewer preflight loads on demand and preserves resident Commander refresh', () => {
  const path = 'scripts/sovereign-reviewer-preflight.mjs';
  assert.equal(classifyPostSyncRefresh([path]).classification,
    POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  const resident = ['scripts/sovereign-commander-http.mjs'];
  const plan = classifyPostSyncRefresh([...resident, path]);
  assert.deepEqual(plan.targetIds, classifyPostSyncRefresh(resident).targetIds);
  assert.ok(plan.targetIds.includes('sovereign-commander'));
});

test('first release tools have no resident target and cannot clear unrelated refresh debt', () => {
  const offline = [
    'scripts/sovereign-commander-reviewer-install.mjs',
    'scripts/windows/confirm-sovereign-reviewer-first-install.ps1',
    'scripts/windows/install-sovereign-signer-deposit-v1.ps1',
    'scripts/reviewer-release-service.mjs',
    'scripts/sovereign-reviewer-first-commissioning.mjs',
    'scripts/windows/ReviewerReleaseServiceV1.cs',
    'scripts/tests/reviewer-deployment-approval.test.py',
    'scripts/windows/reviewer-operator-receipt.ps1',
    'scripts/prepare-reviewer-policy-pin.mjs',
    'scripts/reviewer-native-plan-evidence-v1.mjs',
  ];
  for (const path of offline) {
    const plan = classifyPostSyncRefresh([path]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED, path);
    assert.deepEqual(plan.targetIds, []);
    const adjacent = classifyPostSyncRefresh([path, path.replace(/\.[^.]+$/, '-other$&')]);
    assert.equal(adjacent.unknownPathCount, 1, path);
    assert.equal(adjacent.automaticExecutionAllowed, false);
  }
  const resident = ['scripts/sovereign-commander-http.mjs'];
  const mixed = classifyPostSyncRefresh([...offline, ...resident]);
  assert.deepEqual(mixed.targetIds, classifyPostSyncRefresh(resident).targetIds);
  assert.ok(mixed.targetIds.includes('sovereign-commander'));
  const debt = classifyPostSyncRefresh(offline, { spatialAdoptionRequired: true });
  assert.equal(debt.spatialAdoptionRequired, true);
  assert.deepEqual(debt.targetIds, classifyPostSyncRefresh([], { spatialAdoptionRequired: true }).targetIds);
});

test('launcher diagnostics and Knowledge Graph use UI proof without claiming Spatial or unregistered neighbors', () => {
  const launcher = [
    'modules/knowledge-graph/knowledge-graph.js',
    'system/agents/agent_runtime.js',
    'system/agents/self_repair_agent/self_repair_agent.js',
    'system/core/event_bus.js',
    'system/module_diagnostic_batch.js',
  ];
  for (const path of launcher) {
    const plan = classifyPostSyncRefresh([path]);
    assert.deepEqual(plan.targetIds, ['stephanos-ui-4173'], path);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
    const neighbor = classifyPostSyncRefresh([path, path.replace(/\.js$/, '-unknown.js')]);
    assert.equal(neighbor.unknownPathCount, 1);
    assert.equal(neighbor.automaticExecutionAllowed, false);
  }
  const mixed = classifyPostSyncRefresh([...launcher, 'system/module_loader.js',
    'scripts/spatial-window-host.mjs', 'shared/vr/spatialDesktopSurfaceContractV1.mjs']);
  assert.deepEqual(mixed.targetIds, ['stephanos-ui-4173']);
  assert.equal(mixed.spatialAdoptionRequired, true);
  assert.equal(mixed.spatialAdoptionPathCount, 2);
  assert.equal(mixed.unknownPathCount, 0);
});


test('machine reviewer commissioning fixtures are exact offline-only paths, never runtime owners', () => {
  const fixtures = [
    'scripts/tests/ReviewerMachineClaimFixtureV1.cs',
    'scripts/tests/ReviewerMachineEvidenceFixtureV1.mjs',
  ];
  const commissioningTest = 'scripts/sovereign-reviewer-first-commissioning.test.mjs';
  for (const paths of [...fixtures.map(path => [path]), [commissioningTest, ...fixtures], [...fixtures].reverse()]) {
    const plan = classifyPostSyncRefresh(paths);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
    assert.deepEqual(plan.targetIds, []);
    assert.deepEqual(plan.internal.noRuntimePaths, paths);
    assert.equal(plan.unknownPathCount, 0);
    assert.equal(plan.unsafePathCount, 0);
    assert.equal(plan.sovereignRelayRefreshRequired, false);
    assert.equal(plan.governorRefreshRequired, false);
    assert.equal(plan.spatialAdoptionRequired, false);
  }
  for (const sibling of ['scripts/tests/ReviewerMachineClaimFixtureV2.cs',
    'scripts/tests/ReviewerMachineEvidenceFixtureV2.mjs', 'scripts/tests/ReviewerMachineEvidenceFixtureV1.extra.mjs',
    'scripts/tests/ReviewerMachineRuntimeV1.cs']) {
    const plan = classifyPostSyncRefresh([...fixtures, sibling]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(plan.internal.unknownPaths, [sibling]);
    assert.equal(plan.automaticExecutionAllowed, false);
  }
  const unsafe = classifyPostSyncRefresh([...fixtures, '../scripts/tests/ReviewerMachineClaimFixtureV1.cs']);
  assert.equal(unsafe.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  assert.equal(unsafe.automaticExecutionAllowed, false);
  const spatial = classifyPostSyncRefresh([...fixtures, 'shared/vr/spatialDesktopSurfaceContractV1.mjs']);
  assert.equal(spatial.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
  const openclaw = classifyPostSyncRefresh([...fixtures, 'integrations/openclaw/unknown-gateway.mjs']);
  assert.equal(openclaw.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.APPROVAL_REQUIRED_OPENCLAW);
  const relay = classifyPostSyncRefresh(fixtures,{sovereignRelayRefreshRequired:true,governorRefreshRequired:true});
  assert.equal(relay.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(relay.targetIds,[POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  assert.equal(relay.sovereignRelayRefreshRequired,true);
  assert.equal(relay.governorRefreshRequired,true);
});

test('governor refusal retains only bounded same-head historical evidence, without fresh replay or target/debt authority', () => {
  const targetId=POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER;
  const nowMs=Date.now(), observedAtUtc=new Date(nowMs-1000).toISOString();
  const refusal={schemaVersion:'stephanos.post-sync-governor-refusal-observation.v1',sourceHead:B,
    sourceAttribution:'FIXED_WATCHDOG_SOURCE_OBSERVED_BEFORE_AFTER',watchdogSourceBlob:'d'.repeat(40),
    invocationStartedAtUtc:new Date(nowMs-2000).toISOString(),observedAtUtc,stage:'RECOVERY_EPOCH',
    blocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN',watchdogExitStatus:2,
    diagnosticOnly:true,executionAuthority:false};
  const result={ok:false,exactHeadProofOk:false,sourceHead:B,targetId,watchdogExitStatus:2,
    blocker:'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN',governorRefusalObservation:refusal};
  const plan={targetIds:[targetId],governorRefreshRequired:true};
  const opts={expectedSourceHead:B,observedAtUtc:new Date(nowMs).toISOString(),nowMs,targetId,result,failureKind:'RESULT_UNPROVEN'};
  const projection=entry=>buildPostSyncRefreshProjection({ok:false,plan,results:[entry]},{beforeHead:A,afterHead:B});
  const row=projection(result).resultTargets[0];
  assert.deepEqual(row.governorRefusalObservation,refusal);
  assert.equal(row.ok,false);assert.equal(row.exactHeadProofOk,false);assert.equal(row.blocker,result.blocker);
  assert.equal(row.governorProof,undefined);assert.equal(postSyncRefreshTargetResultPass(result,{targetId,plan,expectedHead:B}),false);
  assert.equal(projection({...result,resumed:true}).resultTargets[0].governorRefusalObservation,undefined);
  assert.equal(projection({...result,watchdogExitStatus:0}).resultTargets[0].governorRefusalObservation,undefined);
  assert.equal(projection({...result,watchdogExitStatus:undefined}).resultTargets[0].governorRefusalObservation,undefined);
  const history=reduceTargetFailureHistory(null,opts);
  assert.deepEqual(history.failures[0].governorRefusalObservation,refusal);
  assert.deepEqual(projectPostSyncTargetFailureHistory(history,{expectedSourceHead:B,nowMs}),history);
  assert.equal(projectPostSyncTargetFailureHistory(history,{expectedSourceHead:A,nowMs}),null);
  assert.deepEqual(projectPostSyncTargetFailureHistory(history,{expectedSourceHead:B,nowMs:nowMs+86400000}),history);
  assert.deepEqual(reduceTargetFailureHistory(history,{...opts,observedAtUtc:new Date(nowMs-120000).toISOString(),result:{...result,governorRefusalObservation:null}}),history);
  assert.deepEqual(reduceTargetFailureHistory(history,{...opts,result:{...result,resumed:true}}),history);
  assert.equal(reduceTargetFailureHistory(history,{...opts,failureKind:'',result:{...pass(B),blocker:''}}).failures.length,0);
  for(const stage of ['LIFECYCLE_FAILURE'])for(const suffix of ['START_FAILED','STALE_RECYCLE_FAILED']){
    const valid={...refusal,stage,blocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_'+suffix};
    assert.deepEqual(projection({...result,governorRefusalObservation:valid}).resultTargets[0].governorRefusalObservation,valid);
  }
  const ancient={...refusal,invocationStartedAtUtc:'2000-01-01T00:00:00.000Z',observedAtUtc:'2000-01-01T00:00:01.000Z'};
  const impossible={...refusal,blocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_SCRIPT_MISSING'};
  for(const bad of [{...refusal,stage:'PRIVATE_RAW'}, {...refusal,sourceHead:A}, {...refusal,executionAuthority:true},
    {...refusal,observedAtUtc:new Date(nowMs+120000).toISOString()},{...refusal,raw:'PRIVATE_RAW'},
    {...refusal,watchdogSourceBlob:'PRIVATE_RAW'},{...refusal,sourceAttribution:'LOADED_RUNTIME_PROVED'},
    {...refusal,invocationStartedAtUtc:new Date(nowMs-126000-1000).toISOString()},ancient,impossible]){
    const forged={...result,governorRefusalObservation:bad};
    assert.equal(projection(forged).resultTargets[0].governorRefusalObservation,undefined);
    assert.equal(reduceTargetFailureHistory(null,{...opts,result:forged}).failures[0].governorRefusalObservation,undefined);
  }
  const forgedHistory={...history,failures:[{...history.failures[0],governorRefusalObservation:impossible}]};
  assert.equal(projectPostSyncTargetFailureHistory(forgedHistory,{expectedSourceHead:B,nowMs}).failures[0].governorRefusalObservation,undefined);
  let accessed=0;const accessor={...refusal};Object.defineProperty(accessor,'stage',{get(){accessed++;return 'PRIVATE_RAW'}});
  for(const forged of [accessor,new Proxy(refusal,{ownKeys(){accessed++;throw Error('PRIVATE_RAW')}})]){
    assert.equal(projection({...result,governorRefusalObservation:forged}).resultTargets[0].governorRefusalObservation,undefined);
    assert.equal(reduceTargetFailureHistory(null,{...opts,result:{...result,governorRefusalObservation:forged}}).failures[0].governorRefusalObservation,undefined);
  }
  assert.equal(accessed,0);
});

test('native governor refusal projection never invokes accessor or proxy and enforces stage/blocker pairing',()=>{
  const nowMs=Date.now(), source={watchdogSourceBlob:'d'.repeat(40),invocationStartedAtUtc:new Date(nowMs-1000).toISOString(),
    observedAtUtc:new Date(nowMs).toISOString()};
  const raw={schemaVersion:'stephanos.sovereign-commander-watchdog.v1',taskName:'Stephanos Sovereign Commander',
    healthy:false,daemonHealthy:false,vrResourceGovernorHealthy:false,arbitraryShellAllowed:false,pcRestartAllowed:false,
    vendorMeterRequired:false,externalSaasRelayRequired:false,visiblePowerShellRequired:false,
    finalVerdict:'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED',vrResourceGovernorRefusalStage:'RECOVERY_EPOCH',
    vrResourceGovernorBlocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN'};
  const result={status:2,exitedNormally:true};
  const accept=payload=>projectPostSyncGovernorWatchdogRefusal(payload,result,B,B,source);
  assert.equal(accept(raw)?.stage,'RECOVERY_EPOCH');
  assert.equal(accept({...raw,vrResourceGovernorBlocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_SCRIPT_MISSING'}),null);
  let calls=0;const accessor={...raw};Object.defineProperty(accessor,'vrResourceGovernorRefusalStage',{get(){calls++;return 'RECOVERY_EPOCH'}});
  assert.equal(accept(accessor),null);
  assert.equal(accept(new Proxy(raw,{get(){calls++;throw Error('unexpected get')},getPrototypeOf(){calls++;throw Error('unexpected prototype')}})),null);
  assert.equal(calls,0);
});

// Exact four unclassified #3505 paths. These source files prepare a manual
// retirement or a disposable attended Windows fixture; source sync must
// never invoke either operation or confer administrator qualification.
const CARAVAN_3505_OFFLINE_PATHS = Object.freeze([
  'scripts/battle-bridge-mobile-key-retirement-review-v1.mjs',
  'scripts/windows/retire-battle-bridge-mobile-key-v1.ps1',
  'scripts/fixtures/prepare-mobile-enrollment-windows-phase-v2.mjs',
  'scripts/windows/test-mobile-enrollment-windows-phase-v2.ps1',
]);

test('Caravan #3505 exact retirement and attended fixture sources schedule no runtime action', async () => {
  for (const path of CARAVAN_3505_OFFLINE_PATHS) {
    const plan = classifyPostSyncRefresh([path]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED, path);
    assert.equal(plan.noRuntimePathCount, 1, path);
    assert.equal(plan.unknownPathCount, 0, path);
    assert.deepEqual(plan.targetIds, [], path);
  }
  const calls = [];
  const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
    changedPaths: CARAVAN_3505_OFFLINE_PATHS, adapters: pending853343Adapters(calls) });
  assert.equal(result.ok, true);
  assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(result.plan.noRuntimePathCount, 4);
  assert.deepEqual(result.plan.targetIds, []);
  assert.deepEqual(result.results, []);
  assert.deepEqual(calls, []);
  const mixed = classifyPostSyncRefresh([...CARAVAN_RESIDENT_PATHS, ...CARAVAN_3505_OFFLINE_PATHS]);
  assert.deepEqual(mixed.targetIds, [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
  assert.equal(mixed.noRuntimePathCount, 4);
});

test('Caravan #3505 source classification is exact and unregistered neighbor or unsafe path invokes nothing', async () => {
  const neighbors = CARAVAN_3505_OFFLINE_PATHS.map(path => path.replace(/(\.[^/.]+)$/, '-unregistered$1'));
  for (const path of [...neighbors, '../retire-battle-bridge-mobile-key-v1.ps1']) {
    const calls = [];
    const result = await executePostSyncRefreshPlan({ beforeHead: A, afterHead: B,
      changedPaths: [...CARAVAN_3505_OFFLINE_PATHS, path], adapters: pending853343Adapters(calls) });
    const unsafe = path.startsWith('../');
    assert.equal(result.ok, false, path);
    assert.equal(result.classification, unsafe ? POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH
      : POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH, path);
    assert.equal(result.plan.automaticExecutionAllowed, false, path);
    assert.deepEqual(unsafe ? result.plan.internal.unsafePaths : result.plan.internal.unknownPaths, [path], path);
    assert.deepEqual(result.results, [], path);
    assert.deepEqual(calls, [], path);
  }
});

test('Button Two classifies only its exact three inert Windows qualification fixtures as no-runtime', () => {
  const paths = [
  "scripts/windows/test-starfield-vr-button-two-splash-chain.ps1",
  "scripts/windows/test-starfield-vr-meta-window-evidence.ps1",
  "scripts/windows/test-starfield-vr-visual-identity-evidence.ps1"
];
  const plan = classifyPostSyncRefresh(paths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(plan.noRuntimePathCount, paths.length);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.unsafePathCount, 0);
  assert.deepEqual(plan.targetIds, []);
  assert.deepEqual(plan.internal.noRuntimePaths, [...paths].sort());
  for (const path of paths) {
    const sibling=path.replace(/\.ps1$/, '-v2.ps1');
    const unknown=classifyPostSyncRefresh([path,sibling]);
    assert.equal(unknown.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(unknown.internal.unknownPaths,[sibling]);
    assert.equal(unknown.automaticExecutionAllowed,false);
    const unsafe=classifyPostSyncRefresh([path,'../'+path]);
    assert.equal(unsafe.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
    assert.equal(unsafe.automaticExecutionAllowed,false);
  }
});

test('adopting only Button Two inert fixtures executes no runtime target',async () => {
  const calls=[];
  const paths=["scripts/windows/test-starfield-vr-button-two-splash-chain.ps1","scripts/windows/test-starfield-vr-meta-window-evidence.ps1","scripts/windows/test-starfield-vr-visual-identity-evidence.ps1"];
  const result=await executePostSyncRefreshPlan({
    beforeHead:'a'.repeat(40),afterHead:'b'.repeat(40),changedPaths:paths,
    adapters:Object.fromEntries(['refreshUi','proveVrAtlas','restartBackend','restartMissionWorker',
      'restartGitHubMailbox','refreshSovereignCommander','confirmNaturalReload','verifySovereignPluginHost']
      .map(name=>[name,async()=>{calls.push(name);throw new Error('unexpected runtime target')}]))
  });
  assert.equal(result.ok,true);
  assert.equal(result.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(result.results,[]);
  assert.deepEqual(calls,[]);
});

test('transition mutex refusal is exact source/time/exit-bound, never owner or execution authority',async()=>{
  const targetId=POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER, nowMs=Date.now();
  const source={watchdogSourceBlob:'d'.repeat(40),invocationStartedAtUtc:new Date(nowMs-1000).toISOString(),
    observedAtUtc:new Date(nowMs).toISOString()};
  const raw={schemaVersion:'stephanos.sovereign-commander-watchdog.v1',taskName:'Stephanos Sovereign Commander',
    healthy:false,daemonHealthy:false,handoffCompleted:false,handoffDisposition:'NO_HANDOFF_PROOF',
    blocker:'SOVEREIGN_COMMANDER_TRANSITION_BUSY',runtimeActivationGranted:false,sourceMutationAllowed:false,
    arbitraryShellAllowed:false,pcRestartAllowed:false,finalVerdict:'SOVEREIGN_COMMANDER_WATCHDOG_BLOCKED',
    transitionObservation:'CONTENDED',privateValue:'DO_NOT_PROJECT'};
  const exit={status:2,exitedNormally:true};
  const accept=(payload=raw,result=exit,after=B,evidence=source)=>projectPostSyncTransitionWatchdogRefusal(payload,result,B,after,evidence);
  for(const stage of ['CONTENDED','ABANDONED','ACQUISITION_ERROR']){
    const observation=accept({...raw,transitionObservation:stage});
    assert.equal(observation?.stage,stage);assert.equal(observation.executionAuthority,false);
    assert.equal(observation.diagnosticOnly,true);assert.equal(JSON.stringify(observation).includes('DO_NOT_PROJECT'),false);
  }
  for(const extra of [{transitionObservation:'ACQUIRED'},{transitionObservation:'contended'},{transitionObservation:null},
    {transitionObservation:['CONTENDED']},{handoffCompleted:true},{runtimeActivationGranted:true},
    {sourceMutationAllowed:true},{arbitraryShellAllowed:true},{pcRestartAllowed:true},{blocker:'OTHER'},{healthy:true}]){
    assert.equal(accept({...raw,...extra}),null);
  }
  assert.equal(accept(raw,{...exit,status:4}),null);
  assert.equal(accept(raw,{...exit,exitedNormally:false}),null);
  assert.equal(accept(raw,exit,A),null);
  assert.equal(accept(raw,exit,B,{...source,watchdogSourceBlob:'bad'}),null);
  let getterCalls=0;const accessor={...raw};Object.defineProperty(accessor,'transitionObservation',{get(){getterCalls++;return 'CONTENDED'}});
  assert.equal(accept(accessor),null);
  assert.equal(accept(new Proxy(raw,{get(){getterCalls++;throw Error('unexpected')} })),null);assert.equal(getterCalls,0);
  const refusal=accept(), result={ok:false,exactHeadProofOk:false,sourceHead:B,targetId,watchdogExitStatus:2,
    blocker:raw.blocker,handoffCompleted:false,freshProcessLoaded:false,handoffDisposition:'NO_HANDOFF_PROOF',
    transitionRefusalObservation:refusal};
  const plan={targetIds:[targetId],governorRefreshRequired:true};
  const opts={expectedSourceHead:B,observedAtUtc:new Date(nowMs+100).toISOString(),nowMs:nowMs+100,targetId,result,failureKind:'RESULT_UNPROVEN'};
  const projection=entry=>buildPostSyncRefreshProjection({ok:false,plan,results:[entry]},{beforeHead:A,afterHead:B});
  assert.deepEqual(projection(result).resultTargets[0].transitionRefusalObservation,refusal);
  assert.equal(postSyncRefreshTargetResultPass(result,{targetId,plan,expectedHead:B}),false);
  const history=reduceTargetFailureHistory(null,opts);
  assert.deepEqual(history.failures[0].transitionRefusalObservation,refusal);
  assert.deepEqual(projectPostSyncTargetFailureHistory(history,{expectedSourceHead:B,nowMs:nowMs+86400000}),history);
  assert.equal(projectPostSyncTargetFailureHistory(history,{expectedSourceHead:A,nowMs:nowMs+100}),null);
  assert.deepEqual(reduceTargetFailureHistory(history,{...opts,result:{...result,resumed:true}}),history);
  assert.equal(reduceTargetFailureHistory(history,{...opts,failureKind:'',result:{...pass(B),blocker:''}}).failures.length,0);
  for(const bad of [{resumed:true},{ok:true},{exactHeadProofOk:true},{watchdogExitStatus:4},{sourceHead:A},
    {blocker:'SOVEREIGN_COMMANDER_MAINTENANCE_QUIESCENCE_UNPROVEN'},{handoffCompleted:true},{freshProcessLoaded:true},
    {handoffDisposition:'VERIFIED_THIS_INVOCATION'},{handoffCompleted:undefined},{governorProof:{}},{sovereignRelayProof:{}},
    {governorRefusalObservation:{}}]){
    assert.equal(projection({...result,...bad}).resultTargets[0].transitionRefusalObservation,undefined);
  }
  const foreign={...result,targetId:POST_SYNC_REFRESH_TARGETS.UI_4173};
  assert.equal(reduceTargetFailureHistory(null,{...opts,result:foreign}).failures[0].transitionRefusalObservation,undefined);
  let checkpoint;
  const normalized=await executePostSyncRefreshPlan({beforeHead:A,afterHead:B,
    changedPaths:['scripts/windows/status-stephanos-core-daemon.ps1'],
    adapters:{refreshSovereignCommander:async()=>foreign},
    onTargetComplete:async (rows, observation)=>{checkpoint=observation;}});
  assert.equal(normalized.ok,false);assert.equal(normalized.blocker,raw.blocker);
  assert.equal(normalized.results[0].targetId,targetId);assert.equal(normalized.results[0].transitionRefusalObservation,null);
  assert.equal(projection(normalized.results[0]).resultTargets[0].transitionRefusalObservation,undefined);
  assert.equal(reduceTargetFailureHistory(null,{...opts,result:checkpoint.result}).failures[0].transitionRefusalObservation,undefined);
  for(const bad of [{...refusal,stage:'PRIVATE_RAW'},{...refusal,raw:'PRIVATE_RAW'},{...refusal,executionAuthority:true},
    {...refusal,watchdogSourceBlob:'bad'},{...refusal,sourceAttribution:'LOADED_RUNTIME_PROVED'},
    {...refusal,invocationStartedAtUtc:new Date(nowMs-126000).toISOString()},
    {...refusal,observedAtUtc:new Date(nowMs+120000).toISOString()},
    {...refusal,invocationStartedAtUtc:'2000-01-01T00:00:00.000Z',observedAtUtc:'2000-01-01T00:00:01.000Z'}]){
    assert.equal(projectPostSyncTransitionRefusalObservation(bad,B,{nowMs:nowMs+100}),null);
    assert.equal(projection({...result,transitionRefusalObservation:bad}).resultTargets[0].transitionRefusalObservation,undefined);
  }
});

test('exact Seed Canopy registration routes actual consumers and held derivation input separately', () => {
  const source = 'shared/project/seedGardenProjectionV1.mjs';
  const inventory = 'shared/project/seedCanopyCanonicalInventoryV1.json';
  const fixtures = [
    'shared/project/fixtures/seedCanopyCanonicalInventoryV1.vectors.json',
    'src/windows/Stephanos.SeedParallelCustody.Tests/CanonicalInventoryDerivationTests.cs',
  ];
  const residentTargets = [
    POST_SYNC_REFRESH_TARGETS.UI_4173, POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER, POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,
  ];
  assert.deepEqual(classifyPostSyncRefresh([source]).targetIds, residentTargets);
  assert.deepEqual(classifyPostSyncRefresh([inventory]).targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(classifyPostSyncRefresh([inventory]).noRuntimePathCount, 0);
  for (const fixture of fixtures) {
    const plan = classifyPostSyncRefresh([fixture]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
    assert.deepEqual(plan.targetIds, []);
  }
  const complete = classifyPostSyncRefresh([source, inventory, ...fixtures,
    'shared/agents/starfieldVrOutcomeOwnershipSeedV1.test.mjs',
    'shared/project/seedGardenProjectionV1.test.mjs',
    'shared/runtime/upliftWorkspaceProjectionV1.mjs',
    'shared/runtime/upliftWorkspaceProjectionV1.test.mjs',
  ]);
  assert.equal(complete.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.equal(complete.unknownPathCount, 0);
  assert.equal(complete.unsafePathCount, 0);
  assert.deepEqual(complete.targetIds, [...residentTargets, POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(complete.noRuntimePathCount, 5);
  assert.equal(complete.governorRefreshRequired, false);
  assert.equal(complete.sovereignRelayRefreshRequired, false);
  assert.equal(complete.pluginHostActivationRequired, false);
  for (const path of [
    'shared/project/seedGardenProjectionV2.mjs',
    'shared/project/seedCanopyCanonicalInventoryV2.json',
    'shared/project/fixtures/seedCanopyCanonicalInventoryV2.vectors.json',
    'src/windows/Stephanos.SeedParallelCustody.Tests/CanonicalInventoryDerivationTestsV2.cs',
  ]) {
    const plan = classifyPostSyncRefresh([source, path]);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(plan.internal.unknownPaths, [path]);
    assert.equal(plan.automaticExecutionAllowed, false);
  }
  const unsafe = classifyPostSyncRefresh([source, '../' + inventory]);
  assert.equal(unsafe.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  assert.equal(unsafe.automaticExecutionAllowed, false);
});

test('Seed Canopy golden fixture-only adoption executes no runtime target', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: A, afterHead: B, changedPaths: [
      'shared/project/fixtures/seedCanopyCanonicalInventoryV1.vectors.json',
      'src/windows/Stephanos.SeedParallelCustody.Tests/CanonicalInventoryDerivationTests.cs',
    ],
    adapters: Object.fromEntries(['refreshUi','proveVrAtlas','restartBackend','restartMissionWorker',
      'restartGitHubMailbox','refreshSovereignCommander','confirmNaturalReload','verifySovereignPluginHost']
      .map(name => [name, async () => { calls.push(name); throw new Error('unexpected routine'); }])),
  });
  assert.equal(result.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(result.ok, true);
  assert.deepEqual(result.results, []);
  assert.deepEqual(calls, []);
});

test('ignition cannot discard uncommissioned reader evidence from a generic settled proof', () => {
  const refresh = { schemaVersion: 'shared-agent-workspace-record.v1', kind: 'stephanos.shared_workspace.status',
    statusId: 'post-sync-runtime-refresh-current', beforeHead: A, afterHead: B, phase: 'complete',
    classification: 'NO_RUNTIME_REFRESH_REQUIRED', finalVerdict: 'POST_SYNC_RUNTIME_REFRESH_PASS',
    exactHeadProofOk: true, blocker: '', targetIds: [], resultTargets: [],
    changedPathCount: 1, noRuntimePathCount: 1, unknownPathCount: 0, unsafePathCount: 0,
    openClawPathCount: 0, spatialAdoptionPathCount: 0, spatialAdoptionRequired: false,
    pluginHostActivationRequired: false, sovereignRelayRefreshRequired: false, governorRefreshRequired: false };
  const sync = { schemaVersion: 'shared-agent-workspace-record.v1', kind: 'stephanos.shared_workspace.status',
    statusId: 'battle-bridge-github-sync-current', classification: 'SYNC_NO_CHANGE',
    localHeadBefore: B, remoteHeadObserved: B, pendingRefresh: null };
  const witness = { schemaVersion: 'stephanos.ignition-settled-refresh.v1', sourceHead: B,
    syncStatusRecord: sync, refreshCompletionRecord: refresh,
    ancestry: [{ beforeHead: B, afterHead: A, ancestor: false }, { beforeHead: A, afterHead: B, ancestor: true }] };
  assert.deepEqual(projectPostSyncRemainingIgnitionObligationsV1(refresh, B).remaining, []);
  assert.ok(projectIgnitionSettledRefreshEvidenceV1(witness, B));
  for (const key of ['readerDebt', 'readerDebtRequired', 'readerSourceInstall']) {
    const marked = { ...refresh, [key]: { state: 'SOURCE_ONLY', liveVerified: false } };
    assert.equal(projectPostSyncRemainingIgnitionObligationsV1(marked, B), null);
    assert.equal(projectIgnitionSettledRefreshEvidenceV1({ ...witness, refreshCompletionRecord: marked }, B), null);
    assert.equal(projectIgnitionSettledRefreshEvidenceV1({ ...witness, syncStatusRecord: { ...sync, [key]: true } }, B), null);
  }
});

import { inspectPendingPostSyncRefreshDebt, inspectPostSyncRefreshCompletion }
  from '../../scripts/battle-bridge-github-sync-policy.mjs';

test('the exact private reader release lock is recognized but never generic Gateway-adopted', async () => {
  const lock = 'scripts/windows/openclaw-reader-release-v1.lock';
  const wrapper = 'scripts/windows/install-openclaw-history-reader.ps1';
  const builder = 'integrations/openclaw/stephanos-builder-provider/index.js';
  for (const paths of [[lock], [lock, wrapper], [lock, builder], [builder, lock]]) {
    const plan = classifyPostSyncRefresh(paths);
    assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.APPROVAL_REQUIRED_OPENCLAW);
    assert.equal(plan.unknownPathCount, 0);
    assert.equal(plan.openClawApprovalRequired, true);
    assert.ok(plan.internal.openClawPaths.includes(lock));
    assert.equal(getPostSyncOpenClawAdoptionScope(plan.internal.openClawPaths), null);
    let adopted = 0;
    const result = await executePostSyncRefreshPlan({
      beforeHead: A, afterHead: B, changedPaths: paths,
      adapters: { adoptOpenClawSource: async () => { adopted++; return pass(); } },
    });
    assert.equal(adopted, 0);
    assert.equal(result.ok, false);
    assert.equal(result.exactHeadProofOk, false);
    assert.equal(result.blocker, 'OPENCLAW_REFRESH_APPROVAL_REQUIRED');
  }
  assert.ok(getPostSyncOpenClawAdoptionScope([builder]));
  for (const path of ['scripts/windows/openclaw-reader-release-v2.lock',
    'scripts/windows/OPENCLAW-READER-RELEASE-V1.LOCK',
    'scripts/windows/openclaw-reader-release-v1.lock.bak']) {
    assert.equal(classifyPostSyncRefresh([path]).classification,
      POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  }
  assert.equal(classifyPostSyncRefresh(['scripts/windows/../windows/openclaw-reader-release-v1.lock']).classification,
    POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
});

test('recognizing the release lock does not qualify retained reader obligation or source-install receipt', () => {
  for (const key of ['readerDebt', 'readerDebtRequired', 'readerSourceInstall']) {
    const value = { [key]: true };
    for (const inspect of [inspectPendingPostSyncRefreshDebt, inspectPostSyncRefreshCompletion]) {
      const result = inspect(value);
      assert.equal(result.ok, false);
      assert.equal(result.blocker, 'PENDING_POST_SYNC_READER_OBLIGATION_UNQUALIFIED');
      let invoked = false;
      const hostile = {};
      Object.defineProperty(hostile, key, { get() { invoked = true; return true; } });
      const refusal = inspect(hostile);
      assert.equal(refusal.ok, false);
      assert.equal(refusal.blocker, 'PENDING_POST_SYNC_READER_OBLIGATION_UNQUALIFIED');
      assert.equal(invoked, false);
    }
  }
});
