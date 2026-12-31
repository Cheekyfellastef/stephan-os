import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyPostSyncRefresh, executePostSyncRefreshPlan, parseGitChangedPathStatus, LOCAL_LAUNCHER_FRESH_ENTRY_PATHS } from './postSyncRuntimeRefreshCoordinator.mjs';

const onDemand = [
  'scripts/report-starfield-vr-telemetry.mjs',
  'scripts/windows/launch-starfield-vr-with-splash.ps1',
  'scripts/windows/launch-starfield-vr.ps1',
  'scripts/windows/new-vr-telemetry-session.ps1',
  'scripts/windows/read-starfield-vr-performance-diagnosis.ps1',
  'scripts/windows/run-starfield-aer-stabilizer-observe.ps1',
  'scripts/windows/starfield-vr-flight-recorder.ps1',
  'scripts/windows/starfield-vr-performance-mode.ps1',
  'scripts/windows/starfield-vr-runtime-metrics-producer.ps1',
  'scripts/windows/vr-visual-fault-marker.ps1',
  'shared/vr/vrTelemetrySensorContractV1.mjs',
];
const offline = [
  'scripts/windows/install-vr-openxr-telemetry-layer.ps1',
  'src/vr/Stephanos.OpenXrTelemetryLayer/layer.json',
  'src/vr/Stephanos.OpenXrTelemetryLayer/stephanos-openxr-telemetry-layer.cpp',
  'src/vr/Stephanos.OpenXrTelemetryLayer/stephanos-openxr-telemetry-layer.test.cpp',
  'src/windows/Stephanos.OriginalR7CustodyWitness.Tests/LegacySigningInterop.mjs',
  'src/windows/Stephanos.OriginalR7CustodyWitness.Tests/OriginalR7SigningProviderTests.cs',
  'src/windows/Stephanos.OriginalR7CustodyWitness/OriginalR7SigningPrimitives.cs',
];

test('OC9 capability ledger follows its existing offline consumer chain without Gateway adoption', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  const ledger = read('./openClawUpdateCapabilityLedgerV1.mjs');
  assert.doesNotMatch(ledger, /\bimport\s|\bimport\(|\brequire\(/);
  for (const path of ['./openClawUpdateCapabilityOutcomeV1.mjs', './openClawUpdateCapabilityCandidateGateV1.mjs']) {
    assert.match(read(path), /from '\.\/openClawUpdateCapabilityLedgerV1\.mjs'/);
  }
  const acceptance = read('./openClawUpdateFinalAcceptanceV1.mjs');
  assert.match(acceptance, /from '\.\/openClawUpdateCapabilityOutcomeV1\.mjs'/);
  assert.match(acceptance, /from '\.\/openClawUpdateCapabilityCandidateGateV1\.mjs'/);
  const plan = classifyPostSyncRefresh(['shared/agents/openClawUpdateCapabilityLedgerV1.mjs']);
  assert.equal(plan.classification, 'NO_RUNTIME_REFRESH_REQUIRED');
  assert.equal(plan.openClawPathCount, 0);
  assert.deepEqual(plan.targetIds, []);
  assert.equal(classifyPostSyncRefresh(['shared/agents/openClawUpdateCapabilityLedgerV2.mjs']).openClawPathCount, 1);
});

test('protected OpenClaw merge adapter keeps its actual mailbox activation owner', () => {
  const mailbox = readFileSync(new URL('./battleBridgeGitHubCommandMailboxBaseV1.mjs', import.meta.url), 'utf8');
  const lifecycle = readFileSync(new URL('./protectedReadyReviewLifecycleV1.mjs', import.meta.url), 'utf8');
  for (const source of [mailbox, lifecycle]) assert.match(source, /from '\.\/protectedOpenClawMergeMailboxAdapter\.mjs'/);
  const plan = classifyPostSyncRefresh(['shared/agents/protectedOpenClawMergeMailboxAdapter.mjs']);
  assert.equal(plan.classification, 'REFRESH_READY');
  assert.equal(plan.openClawPathCount, 0);
  assert.ok(plan.targetIds.includes('github-command-mailbox'));
  assert.ok(plan.targetIds.includes('stephanos-backend-8787'));
  assert.ok(plan.targetIds.includes('mission-orchestrator-worker'));
  assert.equal(classifyPostSyncRefresh(['shared/agents/protectedOpenClawMergeMailboxAdapterV2.mjs']).openClawPathCount, 1);
  assert.equal(classifyPostSyncRefresh(['integrations/openclaw/stephanos-builder-provider/index.js']).openClawPathCount, 1);
});

test('measured 18-path source adoption routes through explicit activation owners', () => {
  const plan = classifyPostSyncRefresh([...onDemand, ...offline]);
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.classification, 'REFRESH_READY');
  assert.deepEqual(plan.targetIds, ['natural-reload']);
  for (const path of onDemand) assert.deepEqual(classifyPostSyncRefresh([path]).targetIds, ['natural-reload'], path);
  for (const path of offline) assert.equal(classifyPostSyncRefresh([path]).classification, 'NO_RUNTIME_REFRESH_REQUIRED', path);
});

test('source adoption never dispatches native installation, VR launch, signing or unrelated service repair', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({beforeHead:'a'.repeat(40), afterHead:'b'.repeat(40), changedPaths:[...onDemand,...offline], adapters:{
    confirmNaturalReload:async()=>{calls.push('natural-reload');return {ok:true,exactHeadProofOk:true,sourceHead:'b'.repeat(40)};},
  }});
  assert.equal(result.ok, true);
  assert.deepEqual(calls,['natural-reload']);
});

test('uninspected neighbours and unsafe paths remain fenced', () => {
  for (const path of ['scripts/windows/launch-another-vr.ps1','shared/vr/newSensor.mjs','src/vr/Stephanos.OpenXrTelemetryLayer/uninspected.cpp','src/windows/Stephanos.OriginalR7CustodyWitness/Uninspected.cs','src/windows/Stephanos.OriginalR7CustodyWitnessV2/OriginalR7SigningPrimitives.cs']) {
    assert.equal(classifyPostSyncRefresh([path]).classification,'BLOCKED_UNCLASSIFIED_RUNTIME_PATH',path);
  }
  assert.equal(classifyPostSyncRefresh(['../escape.ps1']).classification,'BLOCKED_UNSAFE_CHANGED_PATH');
  const mixed=classifyPostSyncRefresh([...onDemand,...offline,'scripts/uninspected.mjs']);
  assert.equal(mixed.classification,'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
});

test('two protected advisory entries adopt source without invoking or trusting their installed parent',async()=>{
 const paths=['scripts/sovereign-high-risk-advisory-launcher-v1.mjs','scripts/sovereign-high-risk-advisory-v1.mjs'];
 const plan=classifyPostSyncRefresh(paths);
 assert.equal(plan.classification,'NO_RUNTIME_REFRESH_REQUIRED');
 assert.deepEqual(plan.targetIds,[]);
 const result=await executePostSyncRefreshPlan({beforeHead:'a'.repeat(40),afterHead:'b'.repeat(40),changedPaths:paths,adapters:new Proxy({}, {get(){return async()=>{throw Error('no activation permitted');};}})});
 assert.equal(result.ok,true);
 for(const path of ['scripts/sovereign-high-risk-advisory-v2.mjs','scripts/sovereign-high-risk-advisory-launcher-v2.mjs'])
  assert.equal(classifyPostSyncRefresh([path]).classification,'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
 assert.equal(classifyPostSyncRefresh([...paths,'scripts/uninspected-review.mjs']).classification,'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
});

// Captured from the actual nine-file PR3400 rollout, not a selected activation subset.
const ignitionRollout = [
  "docs/architecture/ignition-source-activation-routing.md",
  "scripts/battle-bridge-sync-housekeeper-runner.mjs",
  "scripts/ignite-stephanos-local.mjs",
  "scripts/serve-stephanos-dist.mjs",
  "scripts/serve-stephanos-dist.test.mjs",
  "scripts/served-build-rollback.test.mjs",
  "shared/agents/postSyncRuntimeRefreshActivationOwners.test.mjs",
  "shared/agents/postSyncRuntimeRefreshCoordinator.mjs",
  "shared/runtime/buildParity.mjs"
];
test('complete merged Ignition rollout has an existing activation owner for every path',()=>{
 assert.equal(ignitionRollout.length,9);
 const plan=classifyPostSyncRefresh(ignitionRollout);
 assert.equal(plan.unknownPathCount,0);
 assert.deepEqual(plan.targetIds,['stephanos-ui-4173','stephanos-backend-8787','github-command-mailbox','natural-reload']);
 assert.equal(plan.classification,'REFRESH_READY');
 assert.deepEqual(classifyPostSyncRefresh(['scripts/battle-bridge-sync-housekeeper-runner.mjs']).targetIds,['natural-reload']);
 assert.equal(classifyPostSyncRefresh(['scripts/battle-bridge-sync-housekeeper-runner.mjs']).noRuntimePathCount,0);
});
test('scheduled sync child adoption confirms source without running housekeeping or starting a service',async()=>{
 const calls=[];
 const result=await executePostSyncRefreshPlan({beforeHead:'a'.repeat(40),afterHead:'b'.repeat(40),changedPaths:['scripts/battle-bridge-sync-housekeeper-runner.mjs'],adapters:{confirmNaturalReload:async()=>{calls.push('natural-reload');return {ok:true,exactHeadProofOk:true,sourceHead:'b'.repeat(40)};}}});
 assert.equal(result.ok,true);assert.deepEqual(calls,['natural-reload']);
 for(const path of ['scripts/battle-bridge-sync-housekeeper-runner-v2.mjs','scripts/battle-bridge-sync-housekeeper-other.mjs'])assert.equal(classifyPostSyncRefresh([path]).classification,'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
 const denied=[];const held=await executePostSyncRefreshPlan({beforeHead:'a'.repeat(40),afterHead:'b'.repeat(40),changedPaths:[...ignitionRollout,'scripts/uninspected-refresh-owner.mjs'],adapters:new Proxy({}, {get(){return async()=>{denied.push('called');throw Error('held plan must not invoke adapters');};}})});
 assert.equal(held.ok,false);assert.deepEqual(denied,[]);
});
test('the shared owner cannot turn stale natural-reload evidence into current adoption',async()=>{
 const result=await executePostSyncRefreshPlan({beforeHead:'a'.repeat(40),afterHead:'b'.repeat(40),changedPaths:['scripts/battle-bridge-sync-housekeeper-runner.mjs'],adapters:{confirmNaturalReload:async()=>({ok:true,exactHeadProofOk:true,sourceHead:'c'.repeat(40)})}});
 assert.equal(result.ok,false);
});

test('Control Tower Actions producer is exact source-only while its existing resident consumer requires relay adoption', async () => {
  const producer = 'scripts/control-tower-build-request-v1.mjs';
  const isolated = classifyPostSyncRefresh([producer]);
  assert.equal(isolated.classification, 'NO_RUNTIME_REFRESH_REQUIRED');
  assert.deepEqual(isolated.targetIds, []);
  const result = await executePostSyncRefreshPlan({ beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40), changedPaths: [producer],
    adapters: new Proxy({}, { get() { return async () => { throw Error('Actions producer must not invoke a local activation adapter'); }; } }) });
  assert.equal(result.ok, true);
  const consumer = classifyPostSyncRefresh([producer, 'scripts/control-tower-build-consumer-v1.mjs']);
  assert.equal(consumer.classification, 'REFRESH_READY');
  assert.equal(consumer.sovereignRelayRefreshRequired, true);
  assert(consumer.targetIds.includes('sovereign-commander'));
  for (const neighbour of ['scripts/control-tower-build-request-v2.mjs', 'scripts/control-tower-free-form-request.mjs'])
    assert.equal(classifyPostSyncRefresh([neighbour]).classification, 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
});

// Complete source increment against main 440f940f101666de3cf8f0230aeaa2915c201266.
const controlTowerOwnerCommentRollout = [
  '.github/workflows/stephanos-control-tower-build.yml',
  'apps/stephanos-ai/controlSurface.mjs',
  'docs/architecture/control-tower-build-start-v1.md',
  'docs/architecture/ignition-source-activation-routing.md',
  'docs/architecture/sovereign-conversational-control-v1.md',
  'scripts/canonical-mailbox-execution-ledger-v1.mjs',
  'scripts/control-tower-build-consumer-v1.mjs',
  'scripts/control-tower-build-consumer-v1.test.mjs',
  'scripts/control-tower-build-request-v1.mjs',
  'scripts/sovereign-commander-native-inspect.mjs',
  'scripts/sovereign-commander-native-inspect.test.mjs',
  'shared/agents/controlTowerBuildBeaconFactsV1.mjs',
  'shared/agents/controlTowerBuildReaderV1.mjs',
  'shared/agents/controlTowerBuildReaderV1.test.mjs',
  'shared/agents/controlTowerBuildRequestV1.mjs',
  'shared/agents/controlTowerBuildRequestV1.test.mjs',
  'shared/agents/controlTowerRequestObservationV1.mjs',
  'shared/agents/fixtures/controlTowerBuildV1.mjs',
  'shared/agents/mailboxFreeGitHubEvidenceReaderV1.mjs',
  'shared/agents/postSyncRuntimeRefreshActivationOwners.test.mjs',
  'shared/agents/postSyncRuntimeRefreshCoordinator.mjs',
  'shared/agents/sovereignControlConversationV1.mjs',
  'shared/agents/sovereignControlConversationV1.test.mjs',
  'tests/stephanos-ai-control-surface.test.mjs',
  'tests/stephanos-ai-sovereign-control.browser.test.mjs',
];
test('complete owner-comment rollout retains existing relay adoption and refuses mixed unknown debt', () => {
  assert.equal(controlTowerOwnerCommentRollout.length, 25);
  const plan = classifyPostSyncRefresh(controlTowerOwnerCommentRollout);
  assert.equal(plan.classification, 'REFRESH_READY'); assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.sovereignRelayRefreshRequired, true);
  assert(plan.targetIds.includes('sovereign-commander'));
  assert.equal(classifyPostSyncRefresh([...controlTowerOwnerCommentRollout, 'scripts/unclassified-current-debt.mjs']).classification,
    'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
});

const unattendedIgnitionRollout = [
  'windows/Launch-Stephanos-Local.ps1',
  'windows/Launch-Stephanos-Local.cmd',
  'windows/Invoke-Stephanos-Ignite-With-Approval.ps1',
  'shared/agents/stephanosChatUpdate.mjs',
  'shared/agents/stephanosChatUpdate.test.mjs',
  'scripts/run-battle-bridge-ignition.mjs',
  'scripts/run-battle-bridge-ignition.test.mjs',
  'scripts/windows-ignition-browser-surfaces.test.mjs',
  'scripts/windows-ignition-preflight-recovery.test.mjs',
  'scripts/windows-launcher-defaults.test.mjs',
  'docs/architecture/ignition-source-activation-routing.md',
  'scripts/battle-bridge-github-sync-and-refresh.mjs',
  'scripts/battle-bridge-ignition-sync-preflight.mjs',
  'shared/agents/postSyncRuntimeRefreshCoordinator.mjs',
  'shared/agents/postSyncRuntimeRefreshActivationOwners.test.mjs',
];

test('one exact fresh launcher owner covers the real guarded invocation chain', () => {
  assert.deepEqual(LOCAL_LAUNCHER_FRESH_ENTRY_PATHS, [
    'windows/Launch-Stephanos-Local.cmd',
    'windows/Launch-Stephanos-Local.ps1',
    'windows/Invoke-Stephanos-Ignite-With-Approval.ps1',
  ]);
  const cmd = readFileSync(new URL('../../windows/Launch-Stephanos-Local.cmd', import.meta.url), 'utf8');
  const launcher = readFileSync(new URL('../../windows/Launch-Stephanos-Local.ps1', import.meta.url), 'utf8');
  const helper = readFileSync(new URL('../../windows/Invoke-Stephanos-Ignite-With-Approval.ps1', import.meta.url), 'utf8');
  assert(cmd.includes('POWERSHELL_TARGET=%SCRIPT_DIR%Launch-Stephanos-Local.ps1'));
  assert(launcher.includes('windows/Invoke-Stephanos-Ignite-With-Approval.ps1'));
  assert(helper.includes('npm run stephanos:ignite'));
  for (const member of LOCAL_LAUNCHER_FRESH_ENTRY_PATHS) {
    const plan = classifyPostSyncRefresh([member]);
    assert.equal(plan.classification, 'REFRESH_READY', member);
    assert.deepEqual(plan.targetIds, ['natural-reload'], member);
  }
});

test('the complete unattended ignition source increment has canonical activation owners', () => {
  assert.equal(unattendedIgnitionRollout.length, 15);
  const plan = classifyPostSyncRefresh(unattendedIgnitionRollout);
  assert.equal(plan.classification, 'REFRESH_READY');
  assert.equal(plan.unknownPathCount, 0);
  assert(plan.targetIds.includes('natural-reload'));
  for (const neighbor of [
    'windows/Launch-Stephanos-Local-copy.cmd',
    'windows/Invoke-Stephanos-Ignite-With-Approval-override.ps1',
    'windows/Unattended-Launcher.ps1',
  ]) {
    assert.equal(classifyPostSyncRefresh([...unattendedIgnitionRollout, neighbor]).classification,
      'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
  }
});

test('every essential launcher-chain member remains protected against removal or rename', () => {
  for (const member of LOCAL_LAUNCHER_FRESH_ENTRY_PATHS) {
    for (const line of ['D\t' + member, 'R100\t' + member + '\twindows/unqualified-launcher.ps1']) {
      const parsed = parseGitChangedPathStatus(line);
      assert.equal(parsed.ok, false, line);
      assert.equal(parsed.blocker, 'POST_SYNC_REQUIRED_LOCAL_LAUNCHER_REMOVED', line);
    }
  }
  const copied = parseGitChangedPathStatus(
    'C100\twindows/Launch-Stephanos-Local.cmd\twindows/unqualified-copy.cmd');
  assert.equal(copied.ok, true);
  assert.equal(classifyPostSyncRefresh(copied.paths).classification, 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
});

// Regression test for PR3577 post-sync refresh classification repair.
const pr3577UnknownPaths = [
  'scripts/fixtures/sovereign-specialist-authority-closure-v1.mjs',
  'scripts/independent-merge-security-review-v2.mjs',
  'scripts/recovery-mesh-guardian-github-observation.mjs',
  'scripts/starfield-vr-aer-native-build-readiness.mjs',
  'scripts/stephanos-github-operator-briefing.mjs',
  'scripts/stephanos-native-capacity-publisher.mjs',
  'shared/skill-forge/skillGrowthProjectionV1.mjs',
  // Additional skill-forge modules also imported by UI components.
  'shared/skill-forge/seedSkillCandidates.mjs',
  'shared/skill-forge/skillForgeSchema.mjs',
];
test('PR3577 nine unknown paths are now classified with correct activation owners', () => {
  const plan = classifyPostSyncRefresh(pr3577UnknownPaths);
  assert.equal(plan.unknownPathCount, 0, 'all 9 paths must be known');
  assert.equal(plan.unsafePathCount, 0, 'no unsafe paths');
  assert.equal(plan.classification, 'REFRESH_READY', 'overall classification');

  // CI scripts: no runtime refresh required
  const ciScript = classifyPostSyncRefresh(['scripts/fixtures/sovereign-specialist-authority-closure-v1.mjs']);
  assert.equal(ciScript.classification, 'NO_RUNTIME_REFRESH_REQUIRED');
  assert.deepEqual(ciScript.targetIds, []);

  const mergeSecurityReview = classifyPostSyncRefresh(['scripts/independent-merge-security-review-v2.mjs']);
  assert.equal(mergeSecurityReview.classification, 'NO_RUNTIME_REFRESH_REQUIRED');
  assert.deepEqual(mergeSecurityReview.targetIds, []);

  // Recovery Guardian is a sovereign-commander runtime executable.
  const recoveryGuardian = classifyPostSyncRefresh(['scripts/recovery-mesh-guardian-github-observation.mjs']);
  assert.equal(recoveryGuardian.classification, 'REFRESH_READY');
  assert(recoveryGuardian.targetIds.includes('sovereign-commander'));
  // Note: sovereignRelayRefreshRequired is false because this path is in
  // SOVEREIGN_COMMANDER_RUNTIME_EXACT but not in SOVEREIGN_RELAY_RUNTIME_EXACT.
  assert.equal(recoveryGuardian.sovereignRelayRefreshRequired, false);

  // Starfield VR AER native build readiness is a bounded qualification script.
  const starfieldBuildReadiness = classifyPostSyncRefresh(['scripts/starfield-vr-aer-native-build-readiness.mjs']);
  assert.equal(starfieldBuildReadiness.classification, 'REFRESH_READY');
  assert.deepEqual(starfieldBuildReadiness.targetIds, ['natural-reload']);

  // Operational runtime executables: natural-reload
  const githubBriefing = classifyPostSyncRefresh(['scripts/stephanos-github-operator-briefing.mjs']);
  assert.equal(githubBriefing.classification, 'REFRESH_READY');
  assert.deepEqual(githubBriefing.targetIds, ['natural-reload']);

  const capacityPublisher = classifyPostSyncRefresh(['scripts/stephanos-native-capacity-publisher.mjs']);
  assert.equal(capacityPublisher.classification, 'REFRESH_READY');
  assert.deepEqual(capacityPublisher.targetIds, ['natural-reload']);

  // Skill Forge modules are browser-consumed via stephanos-ui imports:
  // - SkillForgeTile.jsx imports skillGrowthProjectionV1.mjs, seedSkillCandidates.mjs,
  //   and skillForgeSchema.mjs
  // - They must trigger UI refresh target to update served projections.
  const skillGrowth = classifyPostSyncRefresh(['shared/skill-forge/skillGrowthProjectionV1.mjs']);
  assert.equal(skillGrowth.classification, 'REFRESH_READY');
  assert.deepEqual(skillGrowth.targetIds, ['stephanos-ui-4173']);

  const seedCandidates = classifyPostSyncRefresh(['shared/skill-forge/seedSkillCandidates.mjs']);
  assert.equal(seedCandidates.classification, 'REFRESH_READY');
  assert.deepEqual(seedCandidates.targetIds, ['stephanos-ui-4173']);

  const skillSchema = classifyPostSyncRefresh(['shared/skill-forge/skillForgeSchema.mjs']);
  assert.equal(skillSchema.classification, 'REFRESH_READY');
  assert.deepEqual(skillSchema.targetIds, ['stephanos-ui-4173']);
});

// Complete authenticated restoration delta, 3cc3219e8be6a4320236e3c105d4a1f85366b567
// -> 009e083ec1a468fca18d537d9f014e80276f5d0e (PR3586), not only the six
// paths that the first real post-sync attempt reported as unclassified.
const preservedFeaturesRestorationRollout = [
  'apps/agents/app.json',
  'apps/index.json',
  'apps/music-tile/data/trackLibrary.js',
  'apps/music-tile/index.html',
  'apps/music-tile/main.js',
  'apps/project-dashboard/app.json',
  'apps/project-dashboard/index.html',
  'apps/spatial-bridge/holodeck-room-v1.mjs',
  'apps/spatial-bridge/holodeck-screen-v1.mjs',
  'apps/stephanos-ai/inline-workspace.md',
  'docs/architecture/autonomous-improvement-elevation-v1.md',
  'docs/chatgpt-bridge-commissioning-checklist.md',
  'docs/chatgpt-github-relay-commissioning-proof.md',
  'docs/operations/goal-1506-commissioning-status.json',
  'docs/p01-authority-duplication-error.md',
  'docs/p01-p05-commissioning-status.md',
  'docs/p01-source-mutation-lease-commissioning.md',
  'docs/p01-summary.md',
  'docs/p02-backend-recovery.md',
  'docs/p04-p05-completion.md',
  'docs/runtime-adjudicator.md',
  'docs/source-mutation-lease-validation-fix.md',
  'goals/1506.md',
  'index.html',
  'media/generate_preview.py',
  'media/oneill-description.md',
  'media/preview-oneill-cylinder.html',
  'modules/command-deck/command-deck.js',
  'modules/command-deck/enhancedTiles.css',
  'modules/command-deck/enhancedTiles.mjs',
  'shared/agents/autonomousImprovementControllerV1.mjs',
  'shared/agents/flywheelAutonomousControllerV1.mjs',
  'shared/agents/postSyncRuntimeRefreshActivationOwners.test.mjs',
  'shared/agents/postSyncRuntimeRefreshCoordinator.mjs',
  'shared/agents/stephanosAIAutonomousAgentV1.mjs',
  'start-spatial-helper.bat',
  'stephanos-server/services/permanentBackendRecoveryV1.mjs',
  'stephanos-server/services/permanentBackendRecoveryV1.test.mjs',
  'stephanos-ui/src/App.jsx',
  'stephanos-ui/src/components/AutonomousAgentsTile.jsx',
  'stephanos-ui/src/components/CockpitPanel.jsx',
  'stephanos-ui/src/state/aiStore.js',
  'stephanos-ui/src/state/supportSnapshot.js',
  'system_map.md',
  'tests/agents-launcher-entry.test.mjs',
  'tests/command-deck-protected-canon.test.mjs',
  'tests/fixtures/spatialCanvasDrawing.mjs',
  'tests/spatial-workspace-consented-window-share-v1.test.mjs',
  'tests/spatial-workspace-console-ux-v1.test.mjs',
  'tests/spatial-workspace-panels-v1.test.mjs',
  'tests/spatial-workspace-window-picker-v1.test.mjs',
];
const restoredBrowserDependencies = [
  'index.html',
  'modules/command-deck/enhancedTiles.css',
  'modules/command-deck/enhancedTiles.mjs',
];
const restoredOfflineEntries = [
  'media/generate_preview.py',
  'media/preview-oneill-cylinder.html',
  'start-spatial-helper.bat',
];

test('the complete 51-file preserved feature restoration has existing activation owners', async () => {
  assert.equal(preservedFeaturesRestorationRollout.length, 51);
  assert.equal(new Set(preservedFeaturesRestorationRollout).size, 51);
  const plan = classifyPostSyncRefresh(preservedFeaturesRestorationRollout);
  assert.equal(plan.classification, 'REFRESH_READY');
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.unsafePathCount, 0);
  assert.deepEqual(plan.targetIds, [
    'stephanos-ui-4173', 'stephanos-backend-8787', 'mission-orchestrator-worker',
    'github-command-mailbox', 'natural-reload',
  ]);
  const calls = [];
  const complete = target => async () => {
    calls.push(target);
    return { ok: true, exactHeadProofOk: true, sourceHead: 'b'.repeat(40) };
  };
  const result = await executePostSyncRefreshPlan({ beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40),
    changedPaths: preservedFeaturesRestorationRollout, adapters: {
      refreshUi: complete('stephanos-ui-4173'), restartBackend: complete('stephanos-backend-8787'),
      restartMissionWorker: complete('mission-orchestrator-worker'), restartGitHubMailbox: complete('github-command-mailbox'),
      confirmNaturalReload: complete('natural-reload'),
    } });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, plan.targetIds);
});

test('retained launcher assets keep the browser owner without restoring inline previews', async () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const commandDeck = readFileSync(new URL('../../modules/command-deck/command-deck.js', import.meta.url), 'utf8');
  assert.match(html, /href="modules\/command-deck\/enhancedTiles\.css"/);
  assert.doesNotMatch(commandDeck, /enhancedTiles\.mjs|supportsInlineWorkspace|renderEnhancedTileBadge|toggleInlineWorkspace|Inline preview/);
  assert.match(commandDeck, /layout\.decorateTile\(tile, safeProject, blockLaunch \? null : \(\) => launchProject\(safeProject, context, \{ type: 'user-click', origin: 'app-tile' \}\)\);/);
  for (const member of restoredBrowserDependencies) {
    const plan = classifyPostSyncRefresh([member]);
    assert.deepEqual(plan.targetIds, ['stephanos-ui-4173'], member);
    assert.equal(plan.noRuntimePathCount, 0, member);
  }
  const calls = [];
  const result = await executePostSyncRefreshPlan({ beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40),
    changedPaths: restoredBrowserDependencies, adapters: {
      refreshUi: async () => { calls.push('ui'); return { ok: true, exactHeadProofOk: true, sourceHead: 'b'.repeat(40) }; },
    } });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['ui']);
});

test('manual preview inputs and the explicit Spatial wrapper execute nothing during source adoption', async () => {
  const wrapper = readFileSync(new URL('../../start-spatial-helper.bat', import.meta.url), 'utf8');
  assert.match(wrapper, /-File "%~dp0scripts\\windows\\start-spatial-window-host\.ps1"/);
  const plan = classifyPostSyncRefresh([...restoredOfflineEntries, 'scripts/windows/start-spatial-window-host.ps1']);
  assert.equal(plan.classification, 'NO_RUNTIME_REFRESH_REQUIRED');
  assert.deepEqual(plan.targetIds, []);
  const result = await executePostSyncRefreshPlan({ beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40),
    changedPaths: restoredOfflineEntries, adapters: new Proxy({}, {
      get() { return async () => { throw Error('Offline artwork and explicit launch sources must not invoke an adapter'); }; },
    }) });
  assert.equal(result.ok, true);
  assert.equal(result.classification, 'NO_RUNTIME_REFRESH_REQUIRED');
});

test('restoration ownership cannot discharge retained Spatial, relay, governor or OpenClaw obligations', () => {
  const plan = classifyPostSyncRefresh([...preservedFeaturesRestorationRollout,
    'scripts/spatial-window-host.mjs', 'shared/vr/spatialDesktopSurfaceContractV1.mjs',
    'integrations/openclaw/stephanos-builder-provider/index.js'], {
    sovereignRelayRefreshRequired: true, governorRefreshRequired: true, spatialAdoptionRequired: true,
  });
  assert.equal(plan.classification, 'APPROVAL_REQUIRED_OPENCLAW');
  assert.equal(plan.openClawApprovalRequired, true);
  assert.equal(plan.spatialAdoptionRequired, true);
  assert.equal(plan.spatialAdoptionPathCount, 2);
  assert.equal(plan.sovereignRelayRefreshRequired, true);
  assert.equal(plan.governorRefreshRequired, true);
  assert(plan.targetIds.includes('sovereign-commander'));
  // A wrapper-only change likewise cannot erase a prior resident-host debt.
  const retained = classifyPostSyncRefresh(restoredOfflineEntries, { spatialAdoptionRequired: true });
  assert.equal(retained.classification, 'BLOCKED_SPATIAL_ADOPTION_REQUIRED');
  assert.equal(retained.spatialAdoptionRequired, true);
});

test('unreviewed restoration neighbors block the whole rollout before any activation', async () => {
  const neighbors = [
    'index-copy.html', 'modules/command-deck/enhancedTiles-v2.mjs',
    'modules/command-deck/enhancedTiles-theme.css', 'media/generate_preview_v2.py',
    'media/preview-oneill-other.html', 'start-spatial-helper-override.bat',
  ];
  for (const neighbor of neighbors) {
    const plan = classifyPostSyncRefresh([...preservedFeaturesRestorationRollout, neighbor]);
    assert.equal(plan.classification, 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH', neighbor);
  }
  const result = await executePostSyncRefreshPlan({ beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40),
    changedPaths: [...preservedFeaturesRestorationRollout, neighbors[0]], adapters: new Proxy({}, {
      get() { throw Error('An unknown restoration source must block before any adapter'); },
    }) });
  assert.equal(result.ok, false);
  assert.equal(result.classification, 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');

});

// Exact outstanding paths in the previously blocked 993-path rollout.
test('historical commissioning debt routes exact source paths to existing owners',()=>{
  const natural=['scripts/starfield-vr-aer-native-build-readiness.mjs','scripts/stephanos-github-operator-briefing.mjs','scripts/stephanos-native-capacity-publisher.mjs'];
  const hosted=['scripts/independent-merge-security-review-v2.mjs','scripts/fixtures/sovereign-specialist-authority-closure-v1.mjs'];
  const skill='shared/skill-forge/skillGrowthProjectionV1.mjs';
  for(const path of natural) assert.deepEqual(classifyPostSyncRefresh([path]).targetIds,['natural-reload'],path);
  for(const path of hosted) assert.equal(classifyPostSyncRefresh([path]).classification,'NO_RUNTIME_REFRESH_REQUIRED',path);
  assert.deepEqual(classifyPostSyncRefresh([skill]).targetIds,['stephanos-ui-4173']);
  const paths=[...natural,...hosted,skill];
  assert.equal(classifyPostSyncRefresh(paths).unknownPathCount,0);
  const held=classifyPostSyncRefresh([...paths,'integrations/openclaw/stephanos-builder-provider/index.js','scripts/spatial-window-host.mjs']);
  assert.equal(held.classification,'APPROVAL_REQUIRED_OPENCLAW');
  assert.equal(held.spatialAdoptionRequired,true);
  for(const path of ['scripts/independent-merge-security-review-v3.mjs','scripts/fixtures/sovereign-specialist-authority-closure-v2.mjs','shared/skill-forge/unreviewed-projection.mjs','scripts/starfield-vr-aer-native-build-readiness-v2.mjs','scripts/stephanos-github-operator-briefing-v2.mjs'])
    assert.equal(classifyPostSyncRefresh([...paths,path]).classification,'BLOCKED_UNCLASSIFIED_RUNTIME_PATH',path);
});


test('six existing Skill Forge source modules retain UI adoption; unknown source does not inherit it', () => {
  for (const name of ['externalSkillIntakeV1.mjs','gateRepairSkillIntakeV1.mjs','pinnedGithubSkillIntakeV2.mjs','seedSkillCandidates.mjs','skillForgeSchema.mjs','skillGrowthProjectionV1.mjs']) {
    assert.deepEqual(classifyPostSyncRefresh(['shared/skill-forge/'+name]).targetIds,['stephanos-ui-4173'],name);
  }
  assert.equal(classifyPostSyncRefresh(['shared/skill-forge/unreviewed-projection.mjs']).classification,'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
});

test('standalone landing validators have exact no-runtime adoption and unknown neighbors stay blocked', () => {
  const paths=['scripts/check-landing-page-simple.ps1','scripts/test-landing-page-browser.ps1','scripts/validate-landing-page.mjs'];
  const plan=classifyPostSyncRefresh(paths);
  assert.equal(plan.classification,'NO_RUNTIME_REFRESH_REQUIRED');
  assert.deepEqual(plan.targetIds,[]);
  for(const path of paths.map(p=>p.replace(/\.(ps1|mjs)$/,'-other.$1'))) {
    assert.equal(classifyPostSyncRefresh([...paths,path]).classification,'BLOCKED_UNCLASSIFIED_RUNTIME_PATH',path);
  }
});



const starfieldFreshEntries = [
  'scripts/starfield-vr-provider-slot.mjs',
  'scripts/starfield-vr-updates.mjs',
  'scripts/windows/install-starfield-vr-desktop-shortcut.ps1',
];

test('Starfield provider, updater and shortcut sources retain their exact fresh-process activation owner', () => {
  for (const paths of [...starfieldFreshEntries.map(path => [path]), starfieldFreshEntries]) {
    const plan = classifyPostSyncRefresh(paths);
    assert.equal(plan.classification, 'REFRESH_READY');
    assert.equal(plan.unknownPathCount, 0);
    assert.equal(plan.noRuntimePathCount, 0);
    assert.deepEqual(plan.targetIds, ['natural-reload']);
  }
});

test('Starfield source adoption confirms current HEAD without invoking its installer, provider or updater', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40), changedPaths: starfieldFreshEntries,
    adapters: new Proxy({}, {
      get(_target, name) {
        return async () => {
          calls.push(name);
          assert.equal(name, 'confirmNaturalReload');
          return { ok: true, exactHeadProofOk: true, sourceHead: 'b'.repeat(40) };
        };
      },
    }),
  });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ['confirmNaturalReload']);
  assert.deepEqual(result.results.map(row => row.targetId), ['natural-reload']);
});

test('Starfield fresh-entry ownership does not admit neighboring or unsafe paths', async () => {
  const neighbors = [
    'scripts/starfield-vr-provider-slot-v2.mjs',
    'scripts/starfield-vr-updates-other.mjs',
    'scripts/windows/install-starfield-vr-desktop-shortcut-other.ps1',
    'scripts/starfield-vr-provider-slot.mjs/uninspected.mjs',
    'scripts/starfield-vr-updates.mjs.backup',
  ];
  for (const neighbor of neighbors) {
    const changedPaths = [...starfieldFreshEntries, neighbor];
    const plan = classifyPostSyncRefresh(changedPaths);
    assert.equal(plan.classification, 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH', neighbor);
    assert.deepEqual(plan.internal.unknownPaths, [neighbor]);
    assert.equal(plan.automaticExecutionAllowed, false);
    const result = await executePostSyncRefreshPlan({
      beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40), changedPaths,
      adapters: new Proxy({}, { get() { throw Error('Unknown source must block before adapter access'); } }),
    });
    assert.equal(result.ok, false);
    assert.equal(result.classification, 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
  }
  assert.equal(classifyPostSyncRefresh([...starfieldFreshEntries, '../scripts/starfield-vr-updates.mjs']).classification,
    'BLOCKED_UNSAFE_CHANGED_PATH');
});

test('Starfield fresh-entry adoption still requires an exact current-head confirmation', async () => {
  for (const proof of [
    { ok: true, exactHeadProofOk: true, sourceHead: 'c'.repeat(40) },
    { ok: true, exactHeadProofOk: false, sourceHead: 'b'.repeat(40) },
  ]) {
    const result = await executePostSyncRefreshPlan({
      beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40), changedPaths: starfieldFreshEntries,
      adapters: { confirmNaturalReload: async () => proof },
    });
    assert.equal(result.ok, false);
    assert.equal(result.exactHeadProofOk, false);
    assert.equal(result.plan.unknownPathCount, 0);
  }
});

test('Starfield fresh-entry ownership preserves retained OpenClaw, Spatial, plugin, relay and governor obligations', () => {
  const plan = classifyPostSyncRefresh([...starfieldFreshEntries,
    'integrations/openclaw/stephanos-builder-provider/index.js',
    'scripts/spatial-window-host.mjs',
    'plugins/sovereign-commander/plugin.json',
  ], { sovereignRelayRefreshRequired: true, governorRefreshRequired: true, spatialAdoptionRequired: true });
  assert.equal(plan.unknownPathCount, 0);
  assert.equal(plan.classification, 'APPROVAL_REQUIRED_OPENCLAW');
  assert.equal(plan.openClawApprovalRequired, true);
  assert.equal(plan.spatialAdoptionRequired, true);
  assert.equal(plan.pluginHostActivationRequired, true);
  assert.equal(plan.sovereignRelayRefreshRequired, true);
  assert.equal(plan.governorRefreshRequired, true);
  assert(plan.targetIds.includes('sovereign-commander'));
  const retained = classifyPostSyncRefresh(starfieldFreshEntries, { spatialAdoptionRequired: true });
  assert.equal(retained.classification, 'BLOCKED_SPATIAL_ADOPTION_REQUIRED');
  assert.equal(retained.spatialAdoptionRequired, true);
});

const starfieldHostedBuildInputs = [
  'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/LICENSE.upstream',
  'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/build_ci.py',
  'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/candidate-manifest.json',
  'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/dependency-lock.json',
  'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/physical-gamepad-mode.patch.b64',
  'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/test_build_inputs.py',
];

test('hosted physical-gamepad package has exact build-only ownership for every merged input', () => {
  const rollout = [...starfieldHostedBuildInputs,
    'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/README.md',
    '.github/workflows/starfield-native-build-proof.yml',
  ];
  for (const paths of [...starfieldHostedBuildInputs.map(path => [path]), rollout]) {
    const plan = classifyPostSyncRefresh(paths);
    assert.equal(plan.classification, 'NO_RUNTIME_REFRESH_REQUIRED');
    assert.equal(plan.unknownPathCount, 0);
    assert.equal(plan.noRuntimePathCount, paths.length);
    assert.deepEqual(plan.targetIds, []);
  }
});

test('hosted physical-gamepad source adoption invokes no build, install, provider or runtime adapter', async () => {
  const calls = [];
  const result = await executePostSyncRefreshPlan({
    beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40), changedPaths: starfieldHostedBuildInputs,
    adapters: new Proxy({}, {
      get(_target, name) {
        return async () => { calls.push(name); throw Error('Offline CI inputs must not invoke an adapter'); };
      },
    }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.classification, 'NO_RUNTIME_REFRESH_REQUIRED');
  assert.deepEqual(result.results, []);
  assert.deepEqual(calls, []);
});

test('hosted physical-gamepad ownership refuses unreviewed siblings, versions and unsafe paths', async () => {
  const neighbors = [
    'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/build_ci_other.py',
    'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/candidate-manifest-other.json',
    'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/new-loader.dll',
    'VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/test_extra.py',
    'VR-Research-Lab/native/starfield2vr-physical-gamepad-v2/build_ci.py',
  ];
  for (const neighbor of neighbors) {
    const changedPaths = [...starfieldHostedBuildInputs, neighbor];
    const plan = classifyPostSyncRefresh(changedPaths);
    assert.equal(plan.classification, 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH', neighbor);
    assert.deepEqual(plan.internal.unknownPaths, [neighbor]);
    const result = await executePostSyncRefreshPlan({
      beforeHead: 'a'.repeat(40), afterHead: 'b'.repeat(40), changedPaths,
      adapters: new Proxy({}, { get() { throw Error('Unknown native input must block before adapter access'); } }),
    });
    assert.equal(result.ok, false);
    assert.equal(result.classification, 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
  }
  assert.equal(classifyPostSyncRefresh([...starfieldHostedBuildInputs,
    '../VR-Research-Lab/native/starfield2vr-physical-gamepad-v1/build_ci.py']).classification,
  'BLOCKED_UNSAFE_CHANGED_PATH');
});

test('hosted physical-gamepad inputs preserve invocation owners and all retained runtime obligations', () => {
  const mixed = classifyPostSyncRefresh([...starfieldHostedBuildInputs, ...starfieldFreshEntries,
    'scripts/windows/starfield-native-build/native_build.py']);
  assert.equal(mixed.classification, 'REFRESH_READY');
  assert.equal(mixed.noRuntimePathCount, starfieldHostedBuildInputs.length);
  assert.deepEqual(mixed.targetIds, ['natural-reload']);
  const held = classifyPostSyncRefresh([...starfieldHostedBuildInputs, ...starfieldFreshEntries,
    'integrations/openclaw/stephanos-builder-provider/index.js',
    'scripts/spatial-window-host.mjs', 'plugins/sovereign-commander/plugin.json',
  ], { sovereignRelayRefreshRequired: true, governorRefreshRequired: true, spatialAdoptionRequired: true });
  assert.equal(held.unknownPathCount, 0);
  assert.equal(held.classification, 'APPROVAL_REQUIRED_OPENCLAW');
  for (const key of ['openClawApprovalRequired', 'spatialAdoptionRequired', 'pluginHostActivationRequired',
    'sovereignRelayRefreshRequired', 'governorRefreshRequired']) assert.equal(held[key], true, key);
  const spatial = classifyPostSyncRefresh(starfieldHostedBuildInputs, { spatialAdoptionRequired: true });
  assert.equal(spatial.classification, 'BLOCKED_SPATIAL_ADOPTION_REQUIRED');
  assert.equal(spatial.spatialAdoptionRequired, true);
});

test('exact Xbox fixture and passive workspace entry check require no resident refresh', () => {
  const paths = ['scripts/windows/test-starfield-vr-xbox-steam-profile.ps1', 'scripts/workspace-entry-smoke.mjs'];
  const plan = classifyPostSyncRefresh(paths);
  assert.equal(plan.classification, 'NO_RUNTIME_REFRESH_REQUIRED');
  assert.deepEqual(plan.targetIds, []);
  assert.equal(plan.noRuntimePathCount, 2);
  assert.equal(plan.unknownPathCount, 0);
  for (const neighbor of ['scripts/windows/test-starfield-vr-xbox-steam-profile-v2.ps1', 'scripts/workspace-entry-smoke-v2.mjs']) {
    const mixed = classifyPostSyncRefresh([...paths, neighbor]);
    assert.equal(mixed.classification, 'BLOCKED_UNCLASSIFIED_RUNTIME_PATH');
    assert.equal(mixed.automaticExecutionAllowed, false);
    assert.deepEqual(mixed.internal.unknownPaths, [neighbor]);
  }
  assert.equal(classifyPostSyncRefresh([...paths, '../unsafe']).classification, 'BLOCKED_UNSAFE_CHANGED_PATH');
  const launcher = 'scripts/windows/launch-starfield-vr.ps1';
  assert.deepEqual(classifyPostSyncRefresh([...paths, launcher]).targetIds, classifyPostSyncRefresh([launcher]).targetIds);
  const scope = classifyPostSyncRefresh([...paths, 'scripts/battle-bridge-github-sync-policy.mjs', 'shared/runtime/unifiedIntelligenceDashboard.mjs']);
  assert.equal(scope.classification, 'APPROVAL_REQUIRED_OPENCLAW');
  assert.equal(scope.openClawPathCount, 1);
  assert.ok(scope.targetIds.includes('stephanos-ui-4173'));
});
