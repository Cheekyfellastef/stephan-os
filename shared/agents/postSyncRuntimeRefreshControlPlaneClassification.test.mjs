import test from 'node:test';
import assert from 'node:assert/strict';

import {
  POST_SYNC_REFRESH_CLASSIFICATIONS,
  POST_SYNC_REFRESH_TARGETS,
  classifyPostSyncRefresh,
  executePostSyncRefreshPlan,
} from './postSyncRuntimeRefreshCoordinator.mjs';

const invocationOnlyRecoveryPaths = [
  'scripts/qwen35-canary.mjs',
  'scripts/windows/read-sovereign-maintenance-owner-v2.ps1',
  // #3826 compiles this source only during an explicit, attended observer request.
  'scripts/windows/GovernorSessionZeroWitnessV1.cs',
  'scripts/windows/stephanos-core-process-observation.ps1',
  'scripts/sovereign-fixed-runtime-empty-version-quarantine-v1.mjs',
  'scripts/windows/quarantine-sovereign-fixed-runtime-empty-version-v1.ps1',
];

test('exact invocation-only recovery source uses only the established natural-adoption adapter', async () => {
  const calls = [];
  const forbidden = () => assert.fail('source adoption invoked a runtime or attended operation');
  const afterHead = 'b'.repeat(40);
  const result = await executePostSyncRefreshPlan({ beforeHead: 'a'.repeat(40), afterHead,
    changedPaths: invocationOnlyRecoveryPaths,
    adapters: {
      confirmNaturalReload: async input => { calls.push(input.targetId); return { ok: true, exactHeadProofOk: true, sourceHead: afterHead }; },
      refreshUi: forbidden, restartBackend: forbidden, restartMissionWorker: forbidden,
      restartGitHubMailbox: forbidden, refreshSovereignCommander: forbidden,
      quarantineEmptyVersion: forbidden, runCanary: forbidden,
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(result.plan.unknownPathCount, 0);
  assert.equal(result.plan.pluginHostActivationRequired, false);
  for (const path of invocationOnlyRecoveryPaths) {
    const plan = classifyPostSyncRefresh([path]);
    assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD], path);
    const unknown = classifyPostSyncRefresh([path.replace(/\.(?:mjs|ps1|cs)$/, '-unreviewed$&')]);
    assert.equal(unknown.unknownPathCount, 1, 'no family-wide allow rule: ' + path);
  }
});

test('natural helper adoption cannot discharge resident Governor, Spatial or desktop-plugin debt', async () => {
  const governor = classifyPostSyncRefresh([...invocationOnlyRecoveryPaths, 'scripts/windows/run-vr-resource-governor.ps1']);
  assert.equal(governor.governorRefreshRequired, true);
  assert.deepEqual(governor.targetIds, ['sovereign-commander', 'natural-reload']);
  const denied = await executePostSyncRefreshPlan({ beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40),
    changedPaths: [...invocationOnlyRecoveryPaths, 'scripts/windows/run-vr-resource-governor.ps1'],
    adapters: { refreshSovereignCommander: async () => ({ ok: true, exactHeadProofOk: true, sourceHead: 'b'.repeat(40) }) },
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.blocker, 'SOVEREIGN_GOVERNOR_REFRESH_PROOF_UNPROVEN');
  const spatial = classifyPostSyncRefresh([...invocationOnlyRecoveryPaths, 'scripts/spatial-window-host.mjs']);
  assert.equal(spatial.spatialAdoptionRequired, true);
  assert.equal(spatial.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
  const plugin = classifyPostSyncRefresh([...invocationOnlyRecoveryPaths, 'plugins/sovereign-commander/plugin.json']);
  assert.equal(plugin.pluginHostActivationRequired, true);
  assert.ok(plugin.targetIds.includes(POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER));
});

test('Recovery Mesh fixed probe naturally reloads instead of blocking post-sync refresh', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/battle-bridge-recovery-mesh-runtime-dist.test.mjs',
    'scripts/windows/probe-battle-bridge-recovery-mesh.ps1',
  ]);

  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(plan.noRuntimePathCount, 1);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('merge-signal publisher contracts are no-runtime while sync installer naturally reloads', () => {
  const plan = classifyPostSyncRefresh([
    '.github/workflows/battle-bridge-main-advance-express-sync-v1.yml',
    'scripts/battle-bridge-github-sync-installer.test.mjs',
    'scripts/publish-battle-bridge-main-advance-signal.mjs',
    'scripts/windows/install-battle-bridge-github-sync.ps1',
    'shared/agents/battleBridgeMainAdvanceSignalV1.mjs',
    'shared/agents/battleBridgeMainAdvanceSignalV1.test.mjs',
  ]);

  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(plan.noRuntimePathCount, 5);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('outbound health beacon control-plane estate coalesces as natural reload without OpenClaw approval', () => {
  const plan = classifyPostSyncRefresh([
    '.github/workflows/battle-bridge-resilience-proof.yml',
    'scripts/battle-bridge-control-plane-self-repair.test.mjs',
    'scripts/battle-bridge-outbound-health-beacon.mjs',
    'scripts/battle-bridge-outbound-health-beacon.test.mjs',
    'scripts/windows/install-battle-bridge-outbound-health-beacon.ps1',
    'scripts/windows/run-battle-bridge-outbound-health-beacon-hidden.ps1',
    'scripts/windows/run-stephanos-scheduled-task-windowless.vbs',
    'shared/agents/battleBridgeControlPlaneSelfRepairV1.mjs',
  ]);

  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(plan.changedPathCount, 8);
  assert.equal(plan.noRuntimePathCount, 3);
  assert.equal(plan.openClawPathCount, 0);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.unsafePathCount, 0);
  assert.equal(plan.openClawApprovalRequired, false);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('Desktop Commander watchdog self-heal naturally reloads through the Battle Bridge control plane', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/desktop-commander-watchdog.test.mjs',
    'scripts/windows/install-desktop-commander-watchdog.ps1',
    'scripts/windows/run-desktop-commander-watchdog-hidden.ps1',
    'scripts/windows/run-stephanos-scheduled-task-windowless.vbs',
    'shared/agents/battleBridgeControlPlaneSelfRepairV1.mjs',
    'shared/agents/postSyncRuntimeRefreshCoordinator.mjs',
  ]);

  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.GITHUB_MAILBOX,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ]);
  assert.equal(plan.changedPathCount, 6);
  assert.equal(plan.noRuntimePathCount, 1);
  assert.equal(plan.openClawPathCount, 0);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.unsafePathCount, 0);
  assert.equal(plan.openClawApprovalRequired, false);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('worker watchdog and Recovery Mesh liveness repair coalesces as natural reload only', () => {
  const plan = classifyPostSyncRefresh([
    '.github/workflows/battle-bridge-resilience-proof.yml',
    'scripts/battle-bridge-control-plane-self-repair.test.mjs',
    'scripts/battle-bridge-outbound-health-beacon.mjs',
    'scripts/battle-bridge-outbound-health-beacon.test.mjs',
    'scripts/battle-bridge-recovery-mesh-launch-liveness.test.mjs',
    'scripts/windows/run-battle-bridge-recovery-mesh-hidden.ps1',
    'shared/agents/battleBridgeControlPlaneSelfRepairV1.mjs',
    'shared/agents/postSyncRuntimeRefreshControlPlaneClassification.test.mjs',
    'shared/agents/postSyncRuntimeRefreshCoordinator.mjs',
  ]);

  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.GITHUB_MAILBOX,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ]);
  assert.equal(plan.changedPathCount, 9);
  assert.equal(plan.noRuntimePathCount, 5);
  assert.equal(plan.openClawPathCount, 0);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.unsafePathCount, 0);
  assert.equal(plan.openClawApprovalRequired, false);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('windowless Lifeboat delivery and its fixed control-plane reconciler naturally reload without stranding sync', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/battle-bridge-recovery-lifeboat-hidden-window.test.mjs',
    'scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1',
    'scripts/windows/run-battle-bridge-recovery-lifeboat-windowless-v2.vbs',
    'shared/agents/battleBridgeControlPlaneSelfRepairV1.mjs',
  ]);

  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(plan.noRuntimePathCount, 1);
  assert.equal(plan.openClawPathCount, 0);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.unsafePathCount, 0);
  assert.equal(plan.openClawApprovalRequired, false);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('Lifeboat bounded-tail recovery consumer refreshes through the existing control plane instead of blocking sync', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/windows/invoke-battle-bridge-recovery-lifeboat-github-claim-v1.ps1',
    'shared/agents/battleBridgeRecoveryLifeboatGitHubClaimV1.mjs',
    'shared/agents/battleBridgeRecoveryLifeboatGitHubClaimV1.test.mjs',
    'shared/agents/battleBridgeRecoveryLifeboatGitHubConsumerV1.test.mjs',
    'shared/agents/battleBridgeRecoveryLifeboatVerificationJournalV1.test.mjs',
    'shared/agents/windowsAuthorityMobileRecoveryVerificationJournalReviewV1.mjs',
    'shared/agents/windowsAuthorityMobileRecoveryVerificationJournalReviewV1.test.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1Base.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1LegacyRouter.mjs',
  ]);

  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ]);
  assert.equal(plan.changedPathCount, 10);
  assert.equal(plan.openClawPathCount, 0);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.unsafePathCount, 0);
  assert.equal(plan.openClawApprovalRequired, false);
  assert.equal(plan.automaticExecutionAllowed, true);
});


test('S4U recovery identity repair estate reaches bounded control-plane reconciliation automatically', () => {
  const changedPaths = [
    'scripts/battle-bridge-recovery-mesh-installer.test.mjs',
    'scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1',
    'scripts/windows/request-battle-bridge-recovery-openclaw.ps1',
    'scripts/windows/request-battle-bridge-recovery.ps1',
    'scripts/windows/run-battle-bridge-recovery-mesh-guardian-hidden.ps1',
    'shared/agents/openClawBattleBridgeRecoveryExecutorV1.test.mjs',
    'shared/agents/windowsAuthorityMailboxRecoveryGuardianReviewV1.mjs',
    'shared/agents/windowsAuthorityMailboxRecoveryGuardianReviewV1.test.mjs',
    'shared/agents/windowsAuthorityMobileRecoveryExecutorReviewV1.mjs',
    'shared/agents/windowsAuthorityMobileRecoveryExecutorReviewV1.test.mjs',
    'shared/agents/windowsAuthorityOpenClawRecoveryReviewV1.mjs',
    'shared/agents/windowsAuthorityOpenClawRecoveryReviewV1.test.mjs',
    'shared/agents/windowsAuthorityRecoveryMeshGuardianReviewV1.mjs',
    'shared/agents/windowsAuthorityRecoveryMeshGuardianReviewV1.test.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewLegacyV1.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1.test.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1Base.mjs',
    'shared/agents/windowsAuthoritySpecialistReviewV1LegacyRouter.mjs',
  ];

  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(plan.changedPathCount, changedPaths.length);
  assert.equal(plan.noRuntimePathCount, 7);
  assert.equal(plan.openClawPathCount, 0);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.unsafePathCount, 0);
  assert.equal(plan.openClawApprovalRequired, false);
  assert.equal(plan.automaticExecutionAllowed, true);
});


test('Recovery Mesh installer change is a bounded natural reload target', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/windows/install-battle-bridge-recovery-mesh.ps1',
    'scripts/battle-bridge-recovery-mesh-installer.test.mjs',
  ]);

  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(plan.changedPathCount, 2);
  assert.equal(plan.noRuntimePathCount, 1);
  assert.equal(plan.openClawPathCount, 0);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});


test('outbound beacon core telemetry change reaches the bounded natural reload path', () => {
  const plan = classifyPostSyncRefresh([
    'scripts/battle-bridge-outbound-health-beacon-core.mjs',
    'scripts/battle-bridge-outbound-health-beacon.test.mjs',
  ]);

  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(plan.changedPathCount, 2);
  assert.equal(plan.noRuntimePathCount, 1);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('Virtual Air Link acceptance delivery is fully classified for bounded post-sync refresh', () => {
  const changedPaths = [
    'scripts/sovereign-commander-http.mjs',
    'scripts/sovereign-commander-ignition-autoheal.mjs',
    'scripts/sovereign-commander-ignition-autoheal.test.mjs',
    'scripts/windows/run-vr-virtual-airlink-acceptance.ps1',
    'shared/agents/sovereignCommanderBattleBridgeV1.mjs',
    'shared/agents/sovereignCommanderBattleBridgeV1.test.mjs',
    'shared/agents/sovereignCommanderRemoteMailboxV1.mjs',
    'shared/agents/sovereignCommanderRemoteMailboxV1.test.mjs',
    'shared/agents/sovereignCommanderVrResourceGovernor.test.mjs',
    'shared/agents/stephanosCoreDaemonSovereign.test.mjs',
  ];

  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [
    POST_SYNC_REFRESH_TARGETS.BACKEND_8787,
    POST_SYNC_REFRESH_TARGETS.MISSION_WORKER,
    POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,
    POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD,
  ]);
  assert.equal(plan.changedPathCount, changedPaths.length);
  assert.equal(plan.noRuntimePathCount, 5);
  assert.equal(plan.openClawPathCount, 0);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.unsafePathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
});

test('#1574 attended approval is inert on sync and leaves unrelated refresh work intact', () => {
  const tool = 'scripts/sovereign-commander-reviewer-approval.mjs';
  const files = [tool, 'scripts/tests/commander-reviewer-approval.test.mjs'];
  const plan = classifyPostSyncRefresh(files);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.equal(plan.noRuntimePathCount, 2);
  assert.deepEqual(plan.targetIds, []);
  const coordinator = 'shared/agents/postSyncRuntimeRefreshCoordinator.mjs';
  const mixed = classifyPostSyncRefresh([...files, coordinator]);
  assert.equal(mixed.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(mixed.targetIds, classifyPostSyncRefresh([coordinator]).targetIds);
  const unknown = classifyPostSyncRefresh([...files, tool.replace('.mjs', '-copy.mjs')]);
  assert.equal(unknown.unknownPathCount, 1);
  assert.equal(unknown.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
});

test('#3699 pre-login preparation and test stay on the attended installer path', () => {
  const installer = 'scripts/windows/install-sovereign-boot-daemon-tasks-elevated.ps1';
  const input = 'scripts/windows/prepare-sovereign-prelogin-v1.ps1';
  const fixture = 'scripts/windows/prepare-sovereign-prelogin-v1.test.ps1';
  const reboot = 'shared/agents/sovereignCommanderRebootV1.mjs';
  const files = [installer, input, fixture];

  const offline = classifyPostSyncRefresh(files);
  assert.equal(offline.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(offline.internal.noRuntimePaths, files);
  assert.deepEqual(offline.targetIds, []);

  const mixed = classifyPostSyncRefresh([...files, reboot]);
  const resident = classifyPostSyncRefresh([reboot]);
  assert.equal(mixed.classification, resident.classification);
  assert.deepEqual(mixed.targetIds, resident.targetIds);
  assert.equal(mixed.unknownPathCount, 0);

  for (const path of [input, fixture]) {
    const lookalike = path.replace('.ps1', '-copy.ps1');
    const held = classifyPostSyncRefresh([...files, lookalike]);
    assert.deepEqual(held.internal.unknownPaths, [lookalike]);
    assert.equal(held.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.equal(held.automaticExecutionAllowed, false);
  }
});

// #1814/#3709: immutable A/B payload source adoption never establishes active bank promotion.
test('Lifeboat bank runner exact source is classified without starting or installing a bank', async () => {
  const bank = 'scripts/windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1';
  const paths = [
    'scripts/tests/lifeboat-backend-automatic-wake-coalescing.test.mjs',
    'scripts/windows-launcher-defaults.test.mjs',
    'scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1',
    bank,
  ];
  const plan = classifyPostSyncRefresh(paths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.equal(plan.noRuntimePathCount, 2);
  assert.equal(plan.unknownPathCount, 0);
  for (const lookalike of [bank.replace('v1', 'v2'), bank.replace('bank-v1', 'bank-v1-copy'), 'scripts/windows/run-battle-bridge-recovery-lifeboat-active-v1.ps1']) {
    assert.equal(classifyPostSyncRefresh([lookalike]).classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
  }
  assert.equal(classifyPostSyncRefresh(['../' + bank]).classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  let confirmations = 0;
  const result = await executePostSyncRefreshPlan({
    beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40), changedPaths: paths,
    adapters: { confirmNaturalReload: async ({ afterHead }) => {
      confirmations++;
      return { ok: true, exactHeadProofOk: true, sourceHead: afterHead, blocker: '', freshProcessLoaded: true };
    } },
  });
  assert.equal(result.ok, true);
  assert.equal(confirmations, 1);
  assert.deepEqual(result.plan.targetIds, [POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
});

test('exact shared telemetry summary requires only the established UI refresh and exact-head proof', async () => {
  const path = 'shared/telemetry/telemetrySummary.mjs';
  const changedPaths = [path, 'shared/telemetry/telemetrySummary.test.mjs',
    'shared/runtime/runtimeGuardrails.test.mjs'];
  const plan = classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds, [POST_SYNC_REFRESH_TARGETS.UI_4173]);
  assert.equal(plan.noRuntimePathCount, 2);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.automaticExecutionAllowed, true);
  assert.equal(plan.openClawApprovalRequired, false);
  assert.equal(plan.sovereignRelayRefreshRequired, false);
  assert.equal(plan.governorRefreshRequired, false);
  assert.equal(plan.spatialAdoptionRequired, false);
  for (const lookalike of [
    'shared/telemetry/telemetrySummary-copy.mjs',
    'shared/telemetry/unreviewed.mjs',
    'shared/telemetry/telemetrySummaryV2.mjs',
  ]) {
    const held = classifyPostSyncRefresh([...changedPaths, lookalike]);
    assert.equal(held.classification, POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(held.internal.unknownPaths, [lookalike]);
    assert.equal(held.automaticExecutionAllowed, false);
  }
  assert.equal(classifyPostSyncRefresh(['../' + path]).classification,
    POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  const beforeHead='a'.repeat(40),afterHead='b'.repeat(40);
  const calls=[];
  const noOther=()=>assert.fail('unrelated refresh called');
  const adapters={
    refreshUi:async ({targetId,afterHead})=>{
      calls.push(targetId);
      return {ok:true,exactHeadProofOk:true,sourceHead:afterHead};
    },
    restartBackend:noOther,restartMissionWorker:noOther,restartGitHubMailbox:noOther,
    refreshSovereignCommander:noOther,confirmNaturalReload:noOther,proveVrAtlas:noOther,
  };
  const result=await executePostSyncRefreshPlan({beforeHead,afterHead,changedPaths,adapters});
  assert.equal(result.ok,true);
  assert.equal(result.exactHeadProofOk,true);
  assert.deepEqual(calls,[POST_SYNC_REFRESH_TARGETS.UI_4173]);
  const stale=await executePostSyncRefreshPlan({beforeHead,afterHead,changedPaths,
    adapters:{...adapters,refreshUi:async()=>({ok:true,exactHeadProofOk:true,sourceHead:beforeHead})}});
  assert.equal(stale.ok,false);
  assert.equal(stale.exactHeadProofOk,false);
});

test('exact Event Monitor launcher module requires only existing UI refresh; sibling paths remain held', async () => {
  const path='modules/event-monitor/event-monitor.js';
  const changedPaths=[path,'system/module_diagnostic_batch.test.mjs'];
  const plan=classifyPostSyncRefresh(changedPaths);
  assert.equal(plan.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
  assert.deepEqual(plan.targetIds,[POST_SYNC_REFRESH_TARGETS.UI_4173]);
  assert.equal(plan.noRuntimePathCount,1);
  assert.equal(plan.unknownPathCount,0);
  assert.equal(plan.automaticExecutionAllowed,true);
  assert.equal(plan.openClawApprovalRequired,false);
  assert.equal(plan.sovereignRelayRefreshRequired,false);
  assert.equal(plan.governorRefreshRequired,false);
  assert.equal(plan.spatialAdoptionRequired,false);
  const combined=classifyPostSyncRefresh([...changedPaths,'shared/telemetry/telemetrySummary.mjs']);
  assert.deepEqual(combined.targetIds,[POST_SYNC_REFRESH_TARGETS.UI_4173]);
  assert.equal(combined.unknownPathCount,0);
  for(const lookalike of [
    'modules/event-monitor/event-monitor-copy.js',
    'modules/event-monitor/event-monitor-v2.js',
    'modules/event-monitor/unreviewed.js',
  ]){
    const held=classifyPostSyncRefresh([...changedPaths,lookalike]);
    assert.equal(held.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(held.internal.unknownPaths,[lookalike]);
    assert.equal(held.automaticExecutionAllowed,false);
  }
  assert.equal(classifyPostSyncRefresh(['../'+path]).classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  const beforeHead='a'.repeat(40),afterHead='b'.repeat(40);
  const calls=[];
  const noOther=()=>assert.fail('unrelated refresh called');
  const adapters={
    refreshUi:async({afterHead,targetId})=>{
      calls.push(targetId);
      return {ok:true,exactHeadProofOk:true,sourceHead:afterHead};
    },
    restartBackend:noOther,restartMissionWorker:noOther,restartGitHubMailbox:noOther,
    refreshSovereignCommander:noOther,confirmNaturalReload:noOther,proveVrAtlas:noOther,
  };
  const result=await executePostSyncRefreshPlan({beforeHead,afterHead,changedPaths,adapters});
  assert.equal(result.ok,true);
  assert.equal(result.exactHeadProofOk,true);
  assert.deepEqual(calls,[POST_SYNC_REFRESH_TARGETS.UI_4173]);
  const stale=await executePostSyncRefreshPlan({beforeHead,afterHead,changedPaths,
    adapters:{...adapters,refreshUi:async()=>({ok:true,exactHeadProofOk:true,sourceHead:beforeHead})}});
  assert.equal(stale.ok,false);
  assert.equal(stale.exactHeadProofOk,false);
});

const boundedOwnerObservationSourceStageV7 = [
  "scripts/windows/SovereignOwnerObservationNativeV1.cs",
  "scripts/windows/SovereignOwnerObservationIdentityV1.cs",
  "scripts/windows/SovereignOwnerObservationPipeV1.cs",
  "scripts/windows/fixtures/OwnerObservationNativeFixturesV1.cs",
  "scripts/windows/test-sovereign-owner-observation-v1.ps1"
];

test('#2961 exact managed-only observer stage does not activate or qualify a native owner', async () => {
  const paths = boundedOwnerObservationSourceStageV7;
  const plan = classifyPostSyncRefresh(paths);
  assert.equal(plan.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(plan.internal.noRuntimePaths,paths);
  assert.deepEqual(plan.targetIds,[]);
  assert.equal(plan.unknownPathCount,0);
  assert.equal(plan.openClawApprovalRequired,false);
  assert.equal(plan.pluginHostActivationRequired,false);
  const forbidden = () => assert.fail('source-only stage attempted runtime activation');
  const result = await executePostSyncRefreshPlan({beforeHead:'a'.repeat(40),afterHead:'b'.repeat(40),
    changedPaths:paths,adapters:{confirmNaturalReload:forbidden,refreshUi:forbidden,
      restartBackend:forbidden,restartMissionWorker:forbidden,restartGitHubMailbox:forbidden,
      refreshSovereignCommander:forbidden}});
  assert.equal(result.ok,true);
  assert.deepEqual(result.plan.targetIds,[]);
});

test('#2961 stage classification has no new family, traversal or runtime exemption', () => {
  for(const path of boundedOwnerObservationSourceStageV7){
    const sibling=path.replace(/\.(?:cs|ps1)$/, '-unreviewed$&');
    const plan=classifyPostSyncRefresh([...boundedOwnerObservationSourceStageV7,sibling]);
    assert.equal(plan.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH,sibling);
    assert.deepEqual(plan.internal.unknownPaths,[sibling]);
    assert.equal(plan.automaticExecutionAllowed,false);
  }
  const traversal=classifyPostSyncRefresh([...boundedOwnerObservationSourceStageV7,'scripts/windows/../SovereignOwnerObservationNativeV1.cs']);
  assert.equal(traversal.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  assert.equal(traversal.unsafePathCount,1);
  assert.equal(traversal.automaticExecutionAllowed,false);
  const classifier=classifyPostSyncRefresh([...boundedOwnerObservationSourceStageV7,
    'shared/agents/postSyncRuntimeRefreshCoordinator.mjs']);
  assert.deepEqual(classifier.targetIds,[POST_SYNC_REFRESH_TARGETS.GITHUB_MAILBOX,POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
});

test('#2961 source-only stage preserves existing natural and resident refresh debt', () => {
  const paths=[...boundedOwnerObservationSourceStageV7,'scripts/windows/new-vr-telemetry-session.ps1'];
  assert.deepEqual(classifyPostSyncRefresh(paths).targetIds,[POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  const governor=classifyPostSyncRefresh(paths,{governorRefreshRequired:true});
  assert.equal(governor.governorRefreshRequired,true);
  assert.deepEqual(governor.targetIds,[POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  const relay=classifyPostSyncRefresh(paths,{sovereignRelayRefreshRequired:true});
  assert.equal(relay.sovereignRelayRefreshRequired,true);
  assert.deepEqual(relay.targetIds,[POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  const spatial=classifyPostSyncRefresh([...paths,'scripts/spatial-window-host.mjs']);
  assert.equal(spatial.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
  const plugin=classifyPostSyncRefresh([...paths,'plugins/sovereign-commander/plugin.json']);
  assert.equal(plugin.pluginHostActivationRequired,true);
  assert.ok(plugin.targetIds.includes(POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER));
});

test('#1593 exact VR playtest browser feed client belongs only to the existing UI refresh', () => {
  const client='shared/vr/vrPlaytestLiveFeedClient.mjs';
  const paths=[client,'apps/vr-research-lab/vr-playtest-flywheel-feed.js',
    'apps/starfield-vr-reference-lab/vr-playtest-flywheel-feed.js',
    'tests/vr-playtest-lab-feed-browser.test.mjs'];
  for(const changedPaths of [[client],paths]){
    const plan=classifyPostSyncRefresh(changedPaths);
    assert.equal(plan.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_READY);
    assert.deepEqual(plan.targetIds,[POST_SYNC_REFRESH_TARGETS.UI_4173]);
    assert.equal(plan.unknownPathCount,0);
    assert.equal(plan.spatialAdoptionRequired,false);
    assert.equal(plan.openClawApprovalRequired,false);
    assert.equal(plan.pluginHostActivationRequired,false);
  }
  for(const unknown of ['shared/vr/vrPlaytestLiveFeedClient-unreviewed.mjs','shared/vr/vrPlaytestLiveFeedOther.mjs']){
    const held=classifyPostSyncRefresh([...paths,unknown]);
    assert.equal(held.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH);
    assert.deepEqual(held.internal.unknownPaths,[unknown]);
    assert.equal(held.automaticExecutionAllowed,false);
  }
  const held=classifyPostSyncRefresh([...paths,'shared/vr/../vrPlaytestLiveFeedClient.mjs']);
  assert.equal(held.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  const spatial=classifyPostSyncRefresh([...paths,'scripts/spatial-window-host.mjs']);
  assert.equal(spatial.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
  assert.deepEqual(spatial.targetIds,[POST_SYNC_REFRESH_TARGETS.UI_4173]);
  const governor=classifyPostSyncRefresh(paths,{governorRefreshRequired:true});
  assert.deepEqual(governor.targetIds,[POST_SYNC_REFRESH_TARGETS.UI_4173,POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER]);
});

const originalAclFixtureSourceStageV1 = [
  'scripts/windows/SovereignOwnerObservationNativeSupportV1.h',
  'scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV1.cpp',
  'scripts/fixtures/sovereign-owner-observation-acl-v1.json',
  'scripts/sovereign-owner-observation-native-acl-v1.test.mjs',
];

test('#2961 exact original ACL fixture source stage never invokes a native owner', async () => {
  const plan = classifyPostSyncRefresh(originalAclFixtureSourceStageV1);
  assert.equal(plan.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  assert.deepEqual(plan.internal.noRuntimePaths,originalAclFixtureSourceStageV1);
  assert.deepEqual(plan.targetIds,[]);
  assert.equal(plan.unknownPathCount,0);
  assert.equal(plan.openClawApprovalRequired,false);
  assert.equal(plan.pluginHostActivationRequired,false);
  const forbidden=()=>assert.fail('ACL source-only stage attempted runtime activation');
  const result=await executePostSyncRefreshPlan({beforeHead:'a'.repeat(40),afterHead:'b'.repeat(40),
    changedPaths:originalAclFixtureSourceStageV1,adapters:{confirmNaturalReload:forbidden,refreshUi:forbidden,
      restartBackend:forbidden,restartMissionWorker:forbidden,restartGitHubMailbox:forbidden,
      refreshSovereignCommander:forbidden}});
  assert.equal(result.ok,true);
  assert.deepEqual(result.plan.targetIds,[]);
});

test('#2961 ACL fixture classification excludes actual native launcher installer build and nearby source paths', () => {
  for(const path of [
    'scripts/windows/SovereignOwnerObservationNativeSupportV2.h',
    'scripts/windows/fixtures/OwnerObservationNativeLauncherFixturesV2.cpp',
    'scripts/fixtures/sovereign-owner-observation-acl-v2.json',
    'scripts/windows/SovereignOwnerObservationLauncherV1.cpp',
    'scripts/windows/SovereignOwnerObservationInstallerV1.cpp',
    'scripts/windows/build-sovereign-owner-observer-native-v1.ps1',
    'scripts/build-sovereign-owner-observer-artifacts-v1.mjs',
  ]){
    const plan=classifyPostSyncRefresh([...originalAclFixtureSourceStageV1,path]);
    assert.equal(plan.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNCLASSIFIED_RUNTIME_PATH,path);
    assert.deepEqual(plan.internal.unknownPaths,[path]);
    assert.equal(plan.automaticExecutionAllowed,false);
  }
  const unsafe=classifyPostSyncRefresh([...originalAclFixtureSourceStageV1,'scripts/windows/../SovereignOwnerObservationNativeSupportV1.h']);
  assert.equal(unsafe.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_UNSAFE_CHANGED_PATH);
  assert.equal(unsafe.automaticExecutionAllowed,false);
});

test('#2961 ACL fixture source stage retains existing managed scope and resident debt', () => {
  const paths=[...originalAclFixtureSourceStageV1,...boundedOwnerObservationSourceStageV7];
  assert.equal(classifyPostSyncRefresh(paths).classification,POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED);
  const withNatural=[...paths,'scripts/windows/new-vr-telemetry-session.ps1'];
  assert.deepEqual(classifyPostSyncRefresh(withNatural).targetIds,[POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.deepEqual(classifyPostSyncRefresh(withNatural,{governorRefreshRequired:true}).targetIds,
    [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  assert.deepEqual(classifyPostSyncRefresh(withNatural,{sovereignRelayRefreshRequired:true}).targetIds,
    [POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER,POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  const classifier=classifyPostSyncRefresh([...paths,'shared/agents/postSyncRuntimeRefreshCoordinator.mjs']);
  assert.deepEqual(classifier.targetIds,[POST_SYNC_REFRESH_TARGETS.GITHUB_MAILBOX,POST_SYNC_REFRESH_TARGETS.NATURAL_RELOAD]);
  const spatial=classifyPostSyncRefresh([...paths,'scripts/spatial-window-host.mjs']);
  assert.equal(spatial.classification,POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED);
  const plugin=classifyPostSyncRefresh([...paths,'plugins/sovereign-commander/plugin.json']);
  assert.equal(plugin.pluginHostActivationRequired,true);
  assert.ok(plugin.targetIds.includes(POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER));
});
