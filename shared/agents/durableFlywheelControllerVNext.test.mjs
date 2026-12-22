import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  AUTHORITATIVE_PROGRAMME_PROJECTION_SCHEMA,
} from './programmeAuthorityV1.mjs';
import {
  DURABLE_FLYWHEEL_ACTION_JOURNAL_SCHEMA,
  evaluateControllerLivenessDecision,
  reconcileDurableFlywheelController,
  renderDurableFlywheelReceipt,
  runDurableFlywheelStartupCycle,
} from './durableFlywheelControllerVNext.mjs';
import { BUILD_LANE_CAPACITY_RECEIPT_SCHEMA } from './missionControllerCapacityRouterV1.mjs';
import { buildEngineeringIncidentMethodRecordV1 } from './engineeringIncidentMethodMemoryV1.mjs';
import { createSharedWorkspaceLessonRecord } from './sharedAgentWorkspaceStore.mjs';
import {
  createStephanosNativeCapacityReceipt,
  createStephanosNativeSourceAuthority,
} from './stephanosNativeCapacityReceiptV1.mjs';
import {
  STEPHANOS_NATIVE_CAPACITY_KEY_ID,
  readVerifiedStephanosNativeRoutingCandidate,
} from './stephanosNativeCapacityRoutingAdmissionV1.mjs';

const NOW = '2026-07-30T13:00:00.000Z';
const SOURCE_REVISION = 'a'.repeat(40);
const LANE_HEAD = 'b'.repeat(40);
const REPOSITORY = 'Cheekyfellastef/stephan-os';
const LANE_ID = 'goal-1497-pr-1617';
const BRANCH = 'feat/durable-flywheel-controller-vnext';

function projection(status = 'IDLE', overrides = {}) {
  return {
    schemaVersion: AUTHORITATIVE_PROGRAMME_PROJECTION_SCHEMA,
    status,
    finalVerdict: status === 'HOLD' ? 'AUTHORITATIVE_PROGRAMME_PROJECTION_HOLD' : 'AUTHORITATIVE_PROGRAMME_PROJECTION_READY',
    observedAtUtc: NOW,
    blockers: [],
    chatMemoryAuthoritative: false,
    sourceConstructionMode: 'production-contracts',
    lane: null,
    mutationLease: null,
    projectionReceipt: { schemaVersion: AUTHORITATIVE_PROGRAMME_PROJECTION_SCHEMA, receiptId: 'programme-projection-20260730130000', status, chatMemoryAuthoritative: false, sourceConstructionMode: 'production-contracts', mergeAuthority: false, workerAuthorityOwnedByController: false, schedulerAuthorityOwnedByController: false, boundedMutationStepsPerCycle: 1 },
    ...overrides,
  };
}
function activeProjection(overrides = {}) { return projection('ACTIVE', { lane: { valid: true, active: true, terminal: false, laneId: LANE_ID, repository: REPOSITORY, issueNumber: 1497, prNumber: 1617, branch: BRANCH, headSha: LANE_HEAD }, mutationLease: { leaseId: 'lease-goal-1497-pr-1617', ownerId: 'mission-worker' }, criticalBacklog: { activeMission: { missionId: 'critical-1497-controller-test', revision: 4, currentPhase: 'CHECK_PULL_REQUEST', repository: REPOSITORY, git: { branch: BRANCH }, pullRequest: { number: 1617, headSha: LANE_HEAD } } }, ...overrides }); }
function machineryFor(authoritativeProjection, overrides = {}) { const heartbeats=[]; const receipts=[]; return { heartbeats, receipts, machinery: { publishControllerHeartbeat: async input => { heartbeats.push(input); return {ok:true}; }, loadAuthoritativeProjection: async()=>authoritativeProjection, publishReceipt: async receipt=>{receipts.push(receipt);return{ok:true};}, ensureBacklogMission: async()=>({ok:true,createdMission:false,projection:{activeMission:{missionId:'critical-1497-controller-test',revision:0,currentPhase:'LIVE_RUNTIME_INVESTIGATION',repository:REPOSITORY}}}), finalizeTerminalLane:async()=>({ok:true}), ...overrides } }; }

async function verifiedNativeControllerCandidate() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const workerId = 'stephanos-native-battle-bridge';
  const payload = {
    schemaVersion: 'stephanos.native-capacity-payload.v1',
    receiptId: 'native-capacity-controller-20260730125900',
    repository: REPOSITORY,
    sourceHead: SOURCE_REVISION,
    workerId,
    provider: 'ollama-local',
    transport: 'http-loopback-fixed',
    endpoint: 'http://127.0.0.1:11434',
    model: 'qwen:14b',
    modelInventorySha256: '1'.repeat(64),
    qualificationId: 'native-source-qualification-v1',
    supportedTaskClasses: ['FOCUSED_REPAIR'],
    supportedOperations: ['SOURCE_CONSTRUCTION', 'FOCUSED_TESTS'],
    observedAtUtc: '2026-07-30T12:59:00.000Z',
    expiresAtUtc: '2026-07-30T13:04:00.000Z',
    queueDepth: 0,
    p95StartLatencySeconds: 2,
    loadState: 'READY',
    requestSha256: '2'.repeat(64),
    responseSha256: '3'.repeat(64),
    proofRefs: ['proof/native-controller-capacity.json'],
  };
  const capacityReceipt = createStephanosNativeCapacityReceipt(payload, {
    privateKeyPem,
    keyId: STEPHANOS_NATIVE_CAPACITY_KEY_ID,
  });
  const sourceAuthority = createStephanosNativeSourceAuthority(capacityReceipt, {
    publicKeyPem,
    expected: {
      repository: REPOSITORY,
      sourceHead: SOURCE_REVISION,
      workerId,
      nowUtc: NOW,
      keyId: STEPHANOS_NATIVE_CAPACITY_KEY_ID,
    },
  });
  const status = {
    schemaVersion: 'shared-agent-workspace-record.v1',
    statusId: 'stephanos-native-capacity-current',
    participantId: workerId,
    timestampUtc: payload.observedAtUtc,
    status: 'READY',
    capacityReceipt,
    sourceAuthority,
    publisherAttestation: {
      keyId: STEPHANOS_NATIVE_CAPACITY_KEY_ID,
      receiptSha256: createHash('sha256').update(JSON.stringify(capacityReceipt)).digest('hex'),
      sourceHead: SOURCE_REVISION,
      proofRef: payload.proofRefs[0],
    },
    sourceMutationAllowed: true,
    supportedOperations: ['SOURCE_CONSTRUCTION', 'FOCUSED_TESTS'],
    arbitraryCommandAllowed: false,
    mergeAuthority: false,
    leaseSeizureAllowed: false,
    duplicateDispatchAllowed: false,
  };
  const parent = await mkdtemp(join(tmpdir(), 'durable-native-capacity-'));
  const root = join(parent, 'workspace');
  const repoRoot = join(parent, 'repo');
  const missionRunnerRoot = join(parent, 'mission-runner');
  const keyDir = join(missionRunnerRoot, 'keys');
  await mkdir(join(root, 'status'), { recursive: true });
  await mkdir(repoRoot, { recursive: true });
  await mkdir(keyDir, { recursive: true });
  await writeFile(
    join(root, 'status', 'stephanos-native-capacity-current.json'),
    `${JSON.stringify(status, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    join(keyDir, 'stephanos-native-capacity-public.pem'),
    publicKeyPem,
    'utf8',
  );
  const admission = await readVerifiedStephanosNativeRoutingCandidate({
    root,
    repoRoot,
    env: { STEPHANOS_MISSION_RUNNER_ROOT: missionRunnerRoot },
    repository: REPOSITORY,
    sourceHead: SOURCE_REVISION,
    taskClass: 'FOCUSED_REPAIR',
    nowUtc: NOW,
  });
  assert.equal(admission.ok, true, admission.reason);
  return admission.candidate;
}

test('production durable flywheel consumes the elastic provider-neutral capacity reader', async () => {
  const source = await readFile(new URL('./durableFlywheelControllerVNext.mjs', import.meta.url), 'utf8');
  assert.match(source, /readElasticMissionControllerCapacityRoutingInput/);
  assert.match(source, /evaluateRecurringCalibrationReadinessV1/);
  assert.doesNotMatch(source, /runRecurringCalibrationReadinessV1/);
  assert.match(
    source,
    /loadCapacityRoutingInput:\s*overrides\.loadCapacityRoutingInput\s*\?\?\s*readElasticMissionControllerCapacityRoutingInput/,
  );
  assert.doesNotMatch(
    source,
    /loadCapacityRoutingInput:\s*overrides\.loadCapacityRoutingInput\s*\?\?\s*readMissionControllerCapacityRoutingInput/,
  );
});

test('production canonical ACTIVE projection authorizes one existing worker tick', async()=>{const f=machineryFor(activeProjection());const r=await runDurableFlywheelStartupCycle(f.machinery,{nowUtc:NOW,sourceRevision:SOURCE_REVISION,env:{}});assert.equal(r.status,'ACTIVE');assert.equal(r.action,'ADVANCE_EXISTING_ACTIVE_LANE');assert.equal(r.allowWorkerTick,true);assert.equal(r.boundedMutationSteps,1);assert.equal(r.mergeAuthority,false);assert.equal(r.leaseSeizureAllowed,false);assert.deepEqual(f.heartbeats.map(({cycleState})=>cycleState),['RECONCILING','ACTIVE_LANE','ACTIVE_LANE']);assert.equal(r.workerActionGrant.missionId,'critical-1497-controller-test');assert.equal(r.workerActionGrant.actionId.includes('critical-1497-controller-test'),true);assert.equal(r.workerActionGrant.boundedActionCount,1);assert.equal(f.receipts.length,1);assert.equal(f.receipts[0].repository,REPOSITORY);assert.equal(f.receipts[0].prNumber,1617);assert.equal(f.receipts[0].headSha,LANE_HEAD);});

test('Flywheel tells Shared Workspace exactly what it did in each completed controller cycle', async () => {
  const f = machineryFor(projection('IDLE'), {
    publishOutcomeOwnershipSeed: async () => ({
      ok: true,
      reason: 'SEED_PUBLISHED',
      missionId: 'stephanos-whole-system-capability-closure',
    }),
    runRecurringCalibrationReadiness: async () => ({
      ok: true,
      reason: 'CALIBRATION_READY',
    }),
    promoteIncidentLessons: async () => ({
      ok: true,
      reason: 'LESSONS_PROMOTED',
      promotedLessonIds: ['lesson-ratchet-1'],
    }),
    reconcileLearningGoals: async () => ({
      ok: true,
      reason: 'FLYWHEEL_LEARNING_GOAL_RECONCILIATION_COMPLETE',
      observedActionableEventCount: 1,
      attachedExistingOwnerCount: 0,
      createdCanonicalGoalCount: 1,
      dedupedCanonicalGoalCount: 0,
      createdGoalCandidateCount: 0,
      brainDiagnosisAttemptCount: 1,
      brainDiagnosisSuccessCount: 1,
      createdCanonicalGoalIssueNumbers: [2999],
      dedupedCanonicalGoalIssueNumbers: [],
      canonicalGoalAdmissionBlockers: [],
      createdGoalCandidateIds: [],
      dedupedGoalCandidateIds: [],
      brainDiagnoses: [{
        eventId: 'gap-stephanos-ai-1',
        capabilityId: 'stephanos-ai-self-uplift',
        attempted: true,
        ok: true,
        reason: 'FLYWHEEL_BRAIN_DIAGNOSIS_READY',
        provider: 'ollama',
        model: 'qwen3.5:27b',
        fallbackUsed: false,
      }],
      attachments: [{
        eventId: 'gap-stephanos-ai-1',
        capabilityId: 'stephanos-ai-self-uplift',
        disposition: 'CANONICAL_GOAL_CREATED_AND_ADMITTED',
        ownerGoals: ['#2999'],
        schedulerGoalId: 'goal-2999',
      }],
    }),
  });

  const result = await runDurableFlywheelStartupCycle(f.machinery, {
    nowUtc: NOW,
    sourceRevision: SOURCE_REVISION,
    env: {},
  });

  assert.equal(f.receipts.length, 1);
  const receipt = f.receipts[0];
  const journal = receipt.flywheelActionJournal;
  assert.equal(journal.schemaVersion, DURABLE_FLYWHEEL_ACTION_JOURNAL_SCHEMA);
  assert.equal(journal.provenance.source, 'durable-flywheel-controller');
  assert.equal(journal.provenance.sharedWorkspacePublished, true);
  assert.deepEqual(journal.learning.promotedLessonIds, ['lesson-ratchet-1']);
  assert.deepEqual(journal.learning.createdCanonicalGoalIssueNumbers, [2999]);
  assert.equal(journal.learning.diagnoses[0].model, 'qwen3.5:27b');
  assert.equal(journal.learning.attachments[0].disposition, 'CANONICAL_GOAL_CREATED_AND_ADMITTED');
  assert.deepEqual(journal.learning.attachments[0].ownerGoals, ['#2999']);
  assert.equal(journal.authority.mergeAuthorityAdded, false);
  assert.equal(result.flywheelActionJournal, journal);
});


test('ACTIVE lane keeps moving while one canonical CLOSE_READY goal is retired',async()=>{
  const openProjection=activeProjection({
    goalClosurePlan:{
      state:'READY',
      request:{schemaVersion:'stephanos.goal-closure-request.v1',issueNumber:4242},
    },
  });
  const refreshedProjection=activeProjection({
    goalClosurePlan:{state:'BLOCKED',reason:'CANONICAL_CLOSE_READY_PORTFOLIO_GOAL_REQUIRED'},
  });
  let closed=false;
  const closureCalls=[];
  const f=machineryFor(openProjection,{
    loadAuthoritativeProjection:async()=>closed?refreshedProjection:openProjection,
    closeReadyGoal:async(projectionValue)=>{
      closureCalls.push(projectionValue.goalClosurePlan.request.issueNumber);
      closed=true;
      return {
        state:'CLOSED_COMPLETED',
        stateReason:'completed',
        repository:REPOSITORY,
        issueNumber:4242,
        resultProofRefs:['proof/result-4242.json'],
        reusableCapabilityId:'CAPABILITY_GOAL_RETIREMENT_V1',
        sharedLessonId:'LESSON_CLOSE_ONLY_AFTER_CANONICAL_PROOF',
      };
    },
    loadCapacityRoutingInput:async()=>null,
  });
  const r=await runDurableFlywheelStartupCycle(f.machinery,{nowUtc:NOW,sourceRevision:SOURCE_REVISION,env:{}});
  assert.deepEqual(closureCalls,[4242]);
  assert.equal(r.status,'ACTIVE');
  assert.equal(r.action,'ADVANCE_ACTIVE_LANE_AND_CLOSE_COMPLETED_GOAL');
  assert.equal(r.goalClosureResult.state,'CLOSED_COMPLETED');
  assert.equal(r.goalClosureResult.issueNumber,4242);
  assert.equal(r.allowWorkerTick,true);
  assert.equal(r.workerActionGrant.missionId,'critical-1497-controller-test');
  assert.equal(r.cycleReceipt.goalClosureState,'CLOSED_COMPLETED');
  assert.equal(r.cycleReceipt.goalClosureIssueNumber,4242);
  assert.equal(r.cycleReceipt.goalClosureRepository,REPOSITORY);
  assert.equal(r.cycleReceipt.goalClosureStateReason,'completed');
  assert.deepEqual(r.cycleReceipt.goalClosureResultProofRefs,['proof/result-4242.json']);
  assert.equal(r.cycleReceipt.goalClosureReusableCapabilityId,'CAPABILITY_GOAL_RETIREMENT_V1');
  assert.equal(r.cycleReceipt.goalClosureSharedLessonId,'LESSON_CLOSE_ONLY_AFTER_CANONICAL_PROOF');
  assert.equal(r.mergeAuthority,false);
});

test('ACTIVE one-file repair materializes verified elastic Native capacity into an exact worker grant', async () => {
  const nativeCandidate = await verifiedNativeControllerCandidate();
  const sourceMission = {
    missionId: 'critical-1497-controller-test',
    revision: 4,
    currentPhase: 'AGENT_IMPLEMENTATION',
    title: 'Repair controller routing',
    repository: REPOSITORY,
    operatorIntent: 'Repair one bounded controller file.',
    intendedOutcome: 'The Native route completes a focused repair.',
    allowedFiles: ['shared/agents/controller.mjs'],
    requiredTests: ['node --test shared/agents/controller.test.mjs'],
    requiredEvidence: ['focused tests'],
    dispatch: { adapter: 'codex', status: 'pending' },
    git: { branch: BRANCH, worktreePath: '/bounded/worktree' },
  };
  const f = machineryFor(
    activeProjection({ criticalBacklog: { activeMission: sourceMission } }),
    {
      loadCapacityRoutingInput: async () => ({
        nowUtc: NOW,
        codexStatus: {
          schemaVersion: 'shared-agent-workspace-record.v1',
          statusId: 'codex-capacity-current',
          truthState: 'CURRENT',
          meterTruthUsable: true,
          observedAtUtc: NOW,
          remainingPercent: 0,
          availability: 'METER_STALLED',
          confidence: 'high',
        },
        nativeRoutingCandidatesByTaskClass: {
          FOCUSED_REPAIR: nativeCandidate,
        },
      }),
    },
  );

  const result = await runDurableFlywheelStartupCycle(
    f.machinery,
    { nowUtc: NOW, sourceRevision: SOURCE_REVISION, env: {} },
  );

  assert.equal(result.status, 'ACTIVE');
  assert.equal(result.workerActionGrant.adapter, 'stephanos-native');
  assert.equal(result.workerActionGrant.capacityRoute, 'STEPHANOS_NATIVE');
  assert.equal(
    result.workerActionGrant.capacityReceiptId,
    'native-capacity-controller-20260730125900',
  );
  assert.equal(result.workerActionGrant.workerId, 'stephanos-native-battle-bridge');
  assert.deepEqual(
    result.workerActionGrant.capacityProofRefs,
    ['proof/native-controller-capacity.json'],
  );
  assert.equal(result.workerActionGrant.mergeAuthority, false);
  assert.equal(result.workerActionGrant.leaseSeizureAllowed, false);
});

function controllerLesson() {
  const engineeringRecord = buildEngineeringIncidentMethodRecordV1({
    recordKey: 'controller-render-loop-method',
    recordClass: 'REUSABLE_METHOD',
    problemClass: 'render-loop-feedback',
    componentAndOwnerRefs: ['shared/agents'],
    observedAtUtc: NOW,
    repairOrMethod: 'Reject semantic no-op state transitions before scheduling work and forbid peer heartbeat rebroadcast.',
    prerequisites: ['Measure the live persisted runtime surface.'],
    forbiddenShortcuts: ['Do not treat a fresh browser state as proof for a persisted browser-state fault.'],
    failureModes: ['Broadcast feedback'],
    counterexamples: [],
    testAndProofRefs: ['pr:#2459'],
    runtimeEvidenceRefs: ['proof:persisted-profile-zero-render-delta'],
    confidenceBasis: 'Merged exact-head repair plus runtime proof.',
    freshness: 'CURRENT',
    applicableDomains: ['controller-runtime'],
    privacyAndSensitivity: 'INTERNAL_BOUNDED',
    status: 'CURRENT',
  });
  return createSharedWorkspaceLessonRecord({
    lessonId: 'controller-render-loop-method',
    participantId: 'stephanos',
    timestampUtc: NOW,
    summary: 'Prevent controller feedback loops.',
    reflection: 'Peer observations may update local truth but must not echo themselves back.',
    sourceEventIds: ['render-loop-incident'],
    engineeringRecord,
  });
}

test('ACTIVE worker grant retrieves relevant Shared Lesson engineering memory', async () => {
  const nativeCandidate = await verifiedNativeControllerCandidate();
  const lesson = controllerLesson();
  const sourceMission = {
    missionId: 'critical-1497-controller-test',
    revision: 4,
    currentPhase: 'AGENT_IMPLEMENTATION',
    title: 'Repair controller routing',
    repository: REPOSITORY,
    operatorIntent: 'Repair one bounded controller file.',
    intendedOutcome: 'The Native route completes a focused repair.',
    allowedFiles: ['shared/agents/controller.mjs'],
    requiredTests: ['node --test shared/agents/controller.test.mjs'],
    requiredEvidence: ['focused tests'],
    dispatch: { adapter: 'codex', status: 'pending' },
    git: { branch: BRANCH, worktreePath: '/bounded/worktree' },
  };
  const f = machineryFor(
    activeProjection({
      engineeringLessonRecords: [lesson],
      criticalBacklog: { activeMission: sourceMission },
    }),
    {
      loadCapacityRoutingInput: async () => ({
        nowUtc: NOW,
        codexStatus: {
          schemaVersion: 'shared-agent-workspace-record.v1',
          statusId: 'codex-capacity-current',
          truthState: 'CURRENT',
          meterTruthUsable: true,
          observedAtUtc: NOW,
          remainingPercent: 0,
          availability: 'METER_STALLED',
          confidence: 'high',
        },
        nativeRoutingCandidatesByTaskClass: {
          FOCUSED_REPAIR: nativeCandidate,
        },
      }),
    },
  );

  const result = await runDurableFlywheelStartupCycle(
    f.machinery,
    { nowUtc: NOW, sourceRevision: SOURCE_REVISION, env: {} },
  );
  assert.equal(result.status, 'ACTIVE');
  assert.equal(result.workerActionGrant.engineeringMemoryPack?.records?.[0]?.recordId, lesson.engineeringRecord.recordId);
  assert.equal(result.workerActionGrant.engineeringMemoryPack?.authority?.mergeAllowed, false);
  assert.equal(result.workerActionGrant.engineeringMemoryPackId, result.workerActionGrant.engineeringMemoryPack.packId);
});

test('ACTIVE multi-file work does not widen the focused Native candidate into an exact grant', async () => {
  const nativeCandidate = await verifiedNativeControllerCandidate();
  const sourceMission = {
    missionId: 'critical-1497-controller-test',
    revision: 4,
    currentPhase: 'AGENT_IMPLEMENTATION',
    title: 'Multi-file controller work',
    repository: REPOSITORY,
    operatorIntent: 'Change two files.',
    intendedOutcome: 'The focused Native lane must not be widened.',
    allowedFiles: ['shared/agents/controller.mjs', 'shared/agents/other.mjs'],
    requiredTests: ['node --test shared/agents/controller.test.mjs'],
    requiredEvidence: ['focused tests'],
    dispatch: { adapter: 'codex', status: 'pending' },
    git: { branch: BRANCH, worktreePath: '/bounded/worktree' },
  };
  const f = machineryFor(
    activeProjection({ criticalBacklog: { activeMission: sourceMission } }),
    {
      loadCapacityRoutingInput: async () => ({
        nowUtc: NOW,
        codexStatus: {
          schemaVersion: 'shared-agent-workspace-record.v1',
          statusId: 'codex-capacity-current',
          truthState: 'CURRENT',
          meterTruthUsable: true,
          observedAtUtc: NOW,
          remainingPercent: 0,
          availability: 'METER_STALLED',
          confidence: 'high',
        },
        nativeRoutingCandidatesByTaskClass: {
          FOCUSED_REPAIR: nativeCandidate,
        },
      }),
    },
  );

  const result = await runDurableFlywheelStartupCycle(
    f.machinery,
    { nowUtc: NOW, sourceRevision: SOURCE_REVISION, env: {} },
  );

  assert.equal(result.status, 'HOLD');
  assert.equal(result.allowWorkerTick, false);
  assert.ok(result.blockers.includes('mission-worker:exact-action-grant-unavailable'));
});

test('ACTIVE source work receives one exact proven fallback grant when Codex capacity is low',async()=>{const sourceMission={missionId:'critical-1497-controller-test',revision:4,currentPhase:'AGENT_IMPLEMENTATION',title:'Repair controller routing',repository:REPOSITORY,operatorIntent:'Repair the bounded controller route.',intendedOutcome:'The route is proven by focused tests.',allowedFiles:['shared/agents/controller.mjs'],requiredTests:['node --test shared/agents/controller.test.mjs'],requiredEvidence:['focused tests'],dispatch:{adapter:'codex',status:'pending'},git:{branch:BRANCH,worktreePath:'/bounded/worktree'}};const f=machineryFor(activeProjection({criticalBacklog:{activeMission:sourceMission}}),{loadCapacityRoutingInput:async()=>({nowUtc:NOW,codexStatus:{schemaVersion:'shared-agent-workspace-record.v1',statusId:'codex-capacity-current',truthState:'CURRENT',meterTruthUsable:true,observedAtUtc:NOW,remainingPercent:3,availability:'AVAILABLE',confidence:'high'},githubLaneReceipt:{schemaVersion:BUILD_LANE_CAPACITY_RECEIPT_SCHEMA,receiptId:'github-builder-capacity-controller-test',route:'CHATGPT_GITHUB',repository:REPOSITORY,workerId:'shared-fabric-chatgpt-github-builder-01',state:'READY',supportedOperations:['SOURCE_CONSTRUCTION','FOCUSED_TESTS'],supportedTaskClasses:['FOCUSED_REPAIR'],observedAtUtc:NOW,expiresAtUtc:'2026-07-30T13:15:00.000Z',queueDepth:0,p95StartLatencySeconds:15,authorityReceiptIds:[],proofRefs:['receipts/github-builder/capacity.json']}})});const r=await runDurableFlywheelStartupCycle(f.machinery,{nowUtc:NOW,sourceRevision:SOURCE_REVISION,env:{}});assert.equal(r.status,'ACTIVE');assert.equal(r.workerActionGrant.adapter,'chatgpt-github');assert.equal(r.workerActionGrant.capacityRoute,'CHATGPT_GITHUB');assert.equal(r.workerActionGrant.capacityReceiptId,'github-builder-capacity-controller-test');assert.deepEqual(r.workerActionGrant.capacityProofRefs,['receipts/github-builder/capacity.json']);assert.equal(r.workerActionGrant.mergeAuthority,false);assert.equal(r.workerActionGrant.leaseSeizureAllowed,false);});

test('canonical HOLD projection preserves authority blockers and forbids work',async()=>{const f=machineryFor(projection('HOLD',{blockers:['lane:github-merge-evidence-incomplete','execution:sourceHead mismatch','critical-backlog-active-lane-pr-mismatch']}));const r=await runDurableFlywheelStartupCycle(f.machinery,{nowUtc:NOW,sourceRevision:SOURCE_REVISION,env:{}});assert.equal(r.status,'HOLD');assert.equal(r.allowWorkerTick,false);assert.deepEqual(r.blockers,['authoritative-programme-reconciliation-blocked','authority:lane:github-merge-evidence-incomplete','authority:execution:sourceHead mismatch','authority:critical-backlog-active-lane-pr-mismatch']);assert.deepEqual(f.heartbeats.map(({cycleState})=>cycleState),['RECONCILING','HOLD']);});

test('non-production, memory-authoritative, malformed, and unknown projections fail closed',()=>{for(const [candidate,blocker] of [[projection('IDLE',{schemaVersion:'legacy.parallel-authority.v1'}),'authoritative-programme-projection-schema-mismatch'],[projection('IDLE',{sourceConstructionMode:'deterministic-testing-seam'}),'authoritative-programme-projection-not-production-constructed'],[projection('IDLE',{chatMemoryAuthoritative:true}),'chat-memory-authority-not-explicitly-disabled'],[projection('UNRECOGNIZED'),'authoritative-programme-status-invalid'],[null,'authoritative-programme-projection-invalid']]){const r=reconcileDurableFlywheelController(candidate,{nowUtc:NOW,sourceRevision:SOURCE_REVISION});assert.equal(r.status,'HOLD');assert.equal(r.allowWorkerTick,false);assert.ok(r.blockers.includes(blocker));}});
test('explicit observation time and exact source revision are mandatory',()=>{const a=reconcileDurableFlywheelController(projection('IDLE',{observedAtUtc:undefined}),{sourceRevision:SOURCE_REVISION});assert.ok(a.blockers.includes('controller-observation-time-invalid'));const b=reconcileDurableFlywheelController(projection(),{nowUtc:NOW});assert.ok(b.blockers.includes('controller-source-revision-invalid'));assert.equal(b.allowWorkerTick,false);});
test('invalid startup source revision publishes a durable HOLD without touching authority services',async()=>{let calls=0;const receipts=[];const r=await runDurableFlywheelStartupCycle({publishControllerHeartbeat:async()=>{calls++;return{ok:true}},loadAuthoritativeProjection:async()=>{calls++;return projection()},publishReceipt:async x=>{receipts.push(x);return{ok:true}}},{nowUtc:NOW,sourceRevision:'not-a-sha',env:{}});assert.equal(r.status,'HOLD');assert.equal(r.allowWorkerTick,false);assert.equal(calls,0);assert.equal(receipts.length,1);assert.equal(receipts[0].action,'HOLD');});
test('IDLE waits without mutation and renders its authority posture',async()=>{const f=machineryFor(projection('IDLE'));const r=await runDurableFlywheelStartupCycle(f.machinery,{nowUtc:NOW,sourceRevision:SOURCE_REVISION,env:{}});const rendered=renderDurableFlywheelReceipt(r);assert.equal(r.status,'IDLE');assert.equal(r.allowWorkerTick,false);assert.equal(r.boundedMutationSteps,0);assert.match(rendered,/Status: IDLE/);assert.match(rendered,/Worker-Tick-Allowed: false/);assert.match(rendered,/Merge-Authority: false/);assert.match(rendered,/Lease-Seizure-Allowed: false/);assert.match(rendered,/Blockers: none/);});

test('controller recovers stale CREATE_WORKTREE deadlock before reconciliation and emits the exact worktree grant',async()=>{const staleMission={missionId:'critical-1292-1293-dispatch-conveyor',revision:7,currentPhase:'CREATE_WORKTREE',repository:REPOSITORY,repositoryRoot:'/repo',baseBranch:'main',git:{branch:'openclaw/critical-1292-1293-dispatch-conveyor',worktreePath:'/bounded/critical-1292-1293-dispatch-conveyor'}};const stale=projection('HOLD',{blockers:['critical-backlog-idle-selection-identity-mismatch'],scheduler:{selectedGoal:2314,decisionReceipt:{selectedIssue:2314}},criticalBacklog:{decision:'WAIT_ACTIVE_MISSION',activeMission:staleMission,selectedItem:{issueNumbers:[1292],mission:staleMission}}});const ready=projection('READY',{scheduler:{selectedGoal:2314,decisionReceipt:{selectedIssue:2314}},criticalBacklog:{decision:'CREATE_NEXT_MISSION',selectedItem:{issueNumbers:[2314]}}});const next={missionId:'critical-2314-elastic-goal',revision:0,currentPhase:'CREATE_WORKTREE',repository:REPOSITORY,repositoryRoot:'/repo',baseBranch:'main',git:{branch:'openclaw/critical-2314-elastic-goal',worktreePath:'/bounded/critical-2314-elastic-goal'}};let recovered=false;const recoveryCalls=[];const ensureCalls=[];const f=machineryFor(stale,{loadAuthoritativeProjection:async()=>recovered?ready:stale,recoverOrphanedBacklogMission:async o=>{recoveryCalls.push(o);recovered=true;return{ok:true,recovered:true,classification:'ORPHANED_ACTIVE_MISSION_BLOCKED_FOR_PARKING',missionId:staleMission.missionId}},ensureBacklogMission:async(o={})=>{ensureCalls.push(o);if(o.allowLegacyMissionCreation===false)return{ok:true,createdMission:false,classification:'CREATE_NEXT_MISSION_DEFERRED_TO_DURABLE_CONTROLLER',projection:{decision:'CREATE_NEXT_MISSION',selectedItem:{issueNumbers:[2314]}}};return{ok:true,createdMission:true,classification:'WAIT_ACTIVE_MISSION',projection:{decision:'WAIT_ACTIVE_MISSION',selectedItem:{issueNumbers:[2314]},activeMission:next}}},loadCapacityRoutingInput:async()=>null});const r=await runDurableFlywheelStartupCycle(f.machinery,{nowUtc:NOW,sourceRevision:SOURCE_REVISION,env:{},controllerLivenessEvidence:{surfaceFailures:[{surfaceId:'openclaw-local',failureClass:'SURFACE_UNAVAILABLE'},{surfaceId:'openclaw-local',failureClass:'SURFACE_UNAVAILABLE'}],qualifiedSurfaces:['openclaw-local','chatgpt-github'],safeEligibleWorkRemaining:true}});assert.equal(recoveryCalls.length,1);assert.equal(ensureCalls.length,2);assert.equal(ensureCalls[0].allowLegacyMissionCreation,false);assert.equal(ensureCalls[0].admissionOwner,'durable-flywheel-controller-orphan-recovery');assert.deepEqual(ensureCalls[0].blockedAdapters,['openclaw-local']);assert.equal(ensureCalls[1].allowLegacyMissionCreation,undefined);assert.deepEqual(ensureCalls[1].blockedAdapters,['openclaw-local']);assert.equal(r.orphanRecovery.recovered,true);assert.equal(r.orphanRecoveryRefresh.ok,true);assert.equal(r.status,'READY');assert.equal(r.allowWorkerTick,true);assert.equal(r.workerActionGrant.missionId,next.missionId);assert.equal(r.workerActionGrant.currentPhase,'CREATE_WORKTREE');assert.equal(r.workerActionGrant.operation,'create-worktree');assert.equal(r.workerActionGrant.adapter,'openclaw-signed');assert.equal(r.workerActionGrant.issueNumber,2314);assert.equal(r.workerActionGrant.boundedActionCount,1);assert.equal(r.workerActionGrant.mergeAuthority,false);assert.equal(r.workerActionGrant.leaseSeizureAllowed,false);});
test('controller never invokes orphan recovery for unrelated HOLD states',async()=>{let calls=0;const f=machineryFor(projection('HOLD',{blockers:['lane:github-merge-evidence-incomplete'],scheduler:{selectedGoal:2314},criticalBacklog:{decision:'WAIT_ACTIVE_MISSION',activeMission:{missionId:'critical-1292-1293-dispatch-conveyor',currentPhase:'CREATE_WORKTREE'}}}),{recoverOrphanedBacklogMission:async()=>{calls++;return{ok:true,recovered:true}}});const r=await runDurableFlywheelStartupCycle(f.machinery,{nowUtc:NOW,sourceRevision:SOURCE_REVISION,env:{}});assert.equal(calls,0);assert.equal(r.status,'HOLD');assert.equal(r.allowWorkerTick,false);});


test('surface-local failures never disable the controller and select an alternate qualified route', () => {
  const result = evaluateControllerLivenessDecision({
    surfaceFailures: [
      { surfaceId: 'github-raw-writer', failureClass: 'SAFETY_WRAPPER_REJECTED' },
      { surfaceId: 'github-raw-writer', failureClass: 'SAFETY_WRAPPER_REJECTED' },
    ],
    qualifiedSurfaces: ['github-raw-writer', 'github-owner-dispatch', 'battle-bridge-mailbox'],
    safeEligibleWorkRemaining: true,
  });
  assert.equal(result.decision, 'REMAIN_ENABLED');
  assert.equal(result.disableAllowed, false);
  assert.equal(result.controllerShouldRemainEnabled, true);
  assert.deepEqual(result.blockedSurfaceIds, ['github-raw-writer']);
  assert.equal(result.selectedAlternateSurface, 'github-owner-dispatch');
  assert.equal(result.retryNextScheduledRun, false);
  assert.equal(result.reason, 'SURFACE_BLOCKED_CONTROLLER_LIVE');
});

test('two different failure classes still quarantine the same unstable surface', () => {
  const result = evaluateControllerLivenessDecision({
    surfaceFailures: [
      { surfaceId: 'openclaw-local', failureClass: 'WRITE_BLOCKED' },
      { surfaceId: 'openclaw-local', failureClass: 'SURFACE_UNAVAILABLE' },
    ],
    qualifiedSurfaces: ['openclaw-local', 'chatgpt-github'],
    safeEligibleWorkRemaining: true,
  });
  assert.deepEqual(result.blockedSurfaceIds, ['openclaw-local']);
  assert.equal(result.selectedAlternateSurface, 'chatgpt-github');
  assert.equal(result.controllerShouldRemainEnabled, true);
});

test('one failure does not prematurely quarantine a surface', () => {
  const result = evaluateControllerLivenessDecision({
    surfaceFailures: [
      { surfaceId: 'github-raw-writer', failureClass: 'SAFETY_WRAPPER_REJECTED' },
    ],
    qualifiedSurfaces: ['github-raw-writer'],
    safeEligibleWorkRemaining: true,
  });
  assert.deepEqual(result.blockedSurfaceIds, []);
  assert.equal(result.selectedAlternateSurface, 'github-raw-writer');
  assert.equal(result.controllerShouldRemainEnabled, true);
});

test('fully blocked non-unsafe cycle remains enabled for the next scheduled run', () => {
  const result = evaluateControllerLivenessDecision({
    surfaceFailures: [
      { surfaceId: 'github-raw-writer', failureClass: 'SAFETY_WRAPPER_REJECTED' },
      { surfaceId: 'github-raw-writer', failureClass: 'SAFETY_WRAPPER_REJECTED' },
      { surfaceId: 'github-owner-dispatch', failureClass: 'SURFACE_UNAVAILABLE' },
      { surfaceId: 'github-owner-dispatch', failureClass: 'SURFACE_UNAVAILABLE' },
    ],
    qualifiedSurfaces: ['github-raw-writer', 'github-owner-dispatch'],
    safeEligibleWorkRemaining: false,
  });
  assert.equal(result.decision, 'REMAIN_ENABLED');
  assert.equal(result.retryNextScheduledRun, true);
  assert.equal(result.controllerShouldRemainEnabled, true);
  assert.equal(result.controllerLevelUnsafeProven, false);
});

test('individual goal completion never self-disables a recurring controller; only operator intent or proven controller-wide unsafety does', () => {
  const operator = evaluateControllerLivenessDecision({ operatorDisableRequested: true });
  assert.equal(operator.disableAllowed, true);
  assert.equal(operator.reason, 'EXPLICIT_OPERATOR_DISABLE');

  const terminal = evaluateControllerLivenessDecision({
    terminalCompletion: true,
    safeEligibleWorkRemaining: false,
  });
  assert.equal(terminal.disableAllowed, false);
  assert.equal(terminal.controllerShouldRemainEnabled, true);
  assert.equal(terminal.retryNextScheduledRun, true);
  assert.equal(terminal.reason, 'TERMINAL_GOAL_COMPLETE_CONTROLLER_LIVE');

  // A held native source worker cannot turn terminal goal status into a fleet-wide stop.
  for (const work of [false, true]) {
    const state = evaluateControllerLivenessDecision({
      terminalCompletion: true,
      safeEligibleWorkRemaining: work,
      surfaceFailures: [
        { surfaceId: 'native-source', failureClass: 'FIXED_RUNTIME_CURRENT_INSTALLATION_MISSING' },
        { surfaceId: 'native-source', failureClass: 'FIXED_RUNTIME_CURRENT_INSTALLATION_MISSING' },
      ],
    });
    assert.equal(state.disableAllowed, false);
    assert.equal(state.controllerShouldRemainEnabled, true);
    assert.deepEqual(state.blockedSurfaceIds, ['native-source']);
  }

  const incompleteUnsafe = evaluateControllerLivenessDecision({
    controllerLevelUnsafe: true,
    scopedActions: ['research', 'spatial', 'starfield'],
    unsafeScopedActions: ['starfield'],
  });
  assert.equal(incompleteUnsafe.disableAllowed, false);
  assert.equal(incompleteUnsafe.controllerLevelUnsafeProven, false);

  const provenUnsafe = evaluateControllerLivenessDecision({
    controllerLevelUnsafe: true,
    scopedActions: ['research', 'spatial', 'starfield'],
    unsafeScopedActions: ['research', 'spatial', 'starfield'],
  });
  assert.equal(provenUnsafe.disableAllowed, false);
  assert.equal(provenUnsafe.reason, 'SCOPED_UNSAFE_CONTROLLER_LIVE');
  assert.equal(provenUnsafe.controllerShouldRemainEnabled, true);
  assert.equal(provenUnsafe.retryNextScheduledRun, true);
  assert.equal(provenUnsafe.controllerLevelUnsafeProven, false);
  assert.equal(provenUnsafe.scopedUnsafeActionsReported, true);

  // Native runtime unsafety cannot disable a disjoint qualified GitHub builder.
  const splitSurface = evaluateControllerLivenessDecision({
    controllerLevelUnsafe: true,
    scopedActions: ['native-source'],
    unsafeScopedActions: ['native-source'],
    qualifiedSurfaces: ['github-raw-writer'],
    safeEligibleWorkRemaining: true,
    surfaceFailures: [
      { surfaceId: 'native-source', failureClass: 'FIXED_RUNTIME_CURRENT_INSTALLATION_MISSING' },
      { surfaceId: 'native-source', failureClass: 'FIXED_RUNTIME_CURRENT_INSTALLATION_MISSING' },
    ],
  });
  assert.equal(splitSurface.decision, 'REMAIN_ENABLED');
  assert.equal(splitSurface.disableAllowed, false);
  assert.equal(splitSurface.controllerShouldRemainEnabled, true);
  assert.equal(splitSurface.selectedAlternateSurface, 'github-raw-writer');
  assert.deepEqual(splitSurface.blockedSurfaceIds, ['native-source']);
  assert.equal(splitSurface.controllerLevelUnsafeProven, false);
  assert.equal(splitSurface.scopedUnsafeActionsReported, true);
});


test('live flywheel quarantines a twice-failed adapter and grants the existing alternate surface', async () => {
  const sourceMission = {
    missionId: 'critical-1497-controller-test',
    revision: 4,
    currentPhase: 'AGENT_IMPLEMENTATION',
    title: 'Repair controller liveness routing',
    repository: REPOSITORY,
    operatorIntent: 'Keep the controller live and route around a blocked writer.',
    intendedOutcome: 'The existing alternate builder receives the bounded source grant.',
    allowedFiles: ['shared/agents/controller.mjs'],
    requiredTests: ['node --test shared/agents/controller.test.mjs'],
    requiredEvidence: ['focused tests'],
    dispatch: { adapter: 'codex', status: 'pending' },
    git: { branch: BRANCH, worktreePath: '/bounded/worktree' },
  };
  const f = machineryFor(activeProjection({ criticalBacklog: { activeMission: sourceMission } }), {
    loadCapacityRoutingInput: async () => ({
      nowUtc: NOW,
      codexStatus: {
        schemaVersion: 'shared-agent-workspace-record.v1',
        statusId: 'codex-capacity-current',
        truthState: 'CURRENT',
        meterTruthUsable: true,
        observedAtUtc: NOW,
        remainingPercent: 80,
        availability: 'AVAILABLE',
        confidence: 'high',
      },
      githubLaneReceipt: {
        schemaVersion: BUILD_LANE_CAPACITY_RECEIPT_SCHEMA,
        receiptId: 'github-builder-capacity-liveness-test',
        route: 'CHATGPT_GITHUB',
        repository: REPOSITORY,
        workerId: 'shared-fabric-chatgpt-github-builder-01',
        state: 'READY',
        supportedOperations: ['SOURCE_CONSTRUCTION', 'FOCUSED_TESTS'],
        supportedTaskClasses: ['FOCUSED_REPAIR'],
        observedAtUtc: NOW,
        expiresAtUtc: '2026-07-30T13:15:00.000Z',
        queueDepth: 0,
        p95StartLatencySeconds: 15,
        authorityReceiptIds: [],
        proofRefs: ['receipts/github-builder/capacity.json'],
      },
    }),
  });
  const result = await runDurableFlywheelStartupCycle(f.machinery, {
    nowUtc: NOW,
    sourceRevision: SOURCE_REVISION,
    env: {},
    controllerLivenessEvidence: {
      surfaceFailures: [
        { surfaceId: 'codex', failureClass: 'EXECUTION_SURFACE_FAILURE' },
        { surfaceId: 'codex', failureClass: 'EXECUTION_SURFACE_FAILURE' },
      ],
      qualifiedSurfaces: ['codex', 'chatgpt-github'],
      safeEligibleWorkRemaining: true,
    },
  });

  assert.equal(result.status, 'ACTIVE');
  assert.equal(result.controllerLivenessDecision.decision, 'REMAIN_ENABLED');
  assert.deepEqual(result.controllerLivenessDecision.blockedSurfaceIds, ['codex']);
  assert.equal(result.controllerLivenessDecision.selectedAlternateSurface, 'chatgpt-github');
  assert.equal(result.workerActionGrant.adapter, 'chatgpt-github');
  assert.equal(result.workerActionGrant.capacityRoute, 'CHATGPT_GITHUB');
  assert.equal(result.cycleReceipt.controllerShouldRemainEnabled, true);
  assert.equal(result.cycleReceipt.controllerDisableAllowed, false);
  assert.deepEqual(result.cycleReceipt.blockedSurfaceIds, ['codex']);
  assert.equal(result.cycleReceipt.selectedAlternateSurface, 'chatgpt-github');
});


test('stale capacity evidence is never recorded as a selected liveness alternate', async () => {
  const sourceMission = {
    missionId: 'critical-1497-controller-test',
    revision: 4,
    currentPhase: 'AGENT_IMPLEMENTATION',
    title: 'Reject stale alternate capacity',
    repository: REPOSITORY,
    operatorIntent: 'Keep the controller live without inventing an alternate route.',
    intendedOutcome: 'Stale capacity is rejected and no alternate is claimed.',
    allowedFiles: ['shared/agents/controller.mjs'],
    requiredTests: ['node --test shared/agents/controller.test.mjs'],
    requiredEvidence: ['focused tests'],
    dispatch: { adapter: 'codex', status: 'pending' },
    git: { branch: BRANCH, worktreePath: '/bounded/worktree' },
  };
  const f = machineryFor(activeProjection({ criticalBacklog: { activeMission: sourceMission } }), {
    loadCapacityRoutingInput: async () => ({
      nowUtc: NOW,
      codexStatus: {
        schemaVersion: 'shared-agent-workspace-record.v1',
        statusId: 'codex-capacity-current',
        truthState: 'CURRENT',
        meterTruthUsable: true,
        observedAtUtc: NOW,
        remainingPercent: 80,
        availability: 'AVAILABLE',
        confidence: 'high',
      },
      githubLaneReceipt: {
        schemaVersion: BUILD_LANE_CAPACITY_RECEIPT_SCHEMA,
        receiptId: 'github-builder-stale-liveness-test',
        route: 'CHATGPT_GITHUB',
        repository: REPOSITORY,
        workerId: 'shared-fabric-chatgpt-github-builder-01',
        state: 'READY',
        supportedOperations: ['SOURCE_CONSTRUCTION', 'FOCUSED_TESTS'],
        supportedTaskClasses: ['FOCUSED_REPAIR'],
        observedAtUtc: '2026-07-29T10:00:00.000Z',
        expiresAtUtc: '2026-07-29T10:15:00.000Z',
        queueDepth: 0,
        p95StartLatencySeconds: 15,
        authorityReceiptIds: [],
        proofRefs: ['receipts/github-builder/stale-capacity.json'],
      },
    }),
  });
  const result = await runDurableFlywheelStartupCycle(f.machinery, {
    nowUtc: NOW,
    sourceRevision: SOURCE_REVISION,
    env: {},
    controllerLivenessEvidence: {
      surfaceFailures: [
        { surfaceId: 'codex', failureClass: 'EXECUTION_SURFACE_FAILURE' },
        { surfaceId: 'codex', failureClass: 'EXECUTION_SURFACE_FAILURE' },
      ],
      qualifiedSurfaces: ['chatgpt-github'],
      safeEligibleWorkRemaining: true,
    },
  });

  assert.equal(result.status, 'HOLD');
  assert.equal(result.workerActionGrant, undefined);
  assert.equal(result.controllerLivenessDecision.decision, 'REMAIN_ENABLED');
  assert.deepEqual(result.controllerLivenessDecision.blockedSurfaceIds, ['codex']);
  assert.deepEqual(result.controllerLivenessDecision.qualifiedSurfaces, []);
  assert.equal(result.controllerLivenessDecision.selectedAlternateSurface, null);
  assert.equal(result.controllerLivenessDecision.retryNextScheduledRun, true);
  assert.equal(result.cycleReceipt.selectedAlternateSurface, null);
  assert.equal(result.cycleReceipt.controllerShouldRemainEnabled, true);
  assert.equal(result.cycleReceipt.controllerDisableAllowed, false);
});

test('Durable Flywheel publishes workspace-integrity seed pressure before learning-goal reconciliation', async () => {
  const order = [];
  const f = machineryFor(projection('IDLE'), {
    publishWorkspaceIntegritySeedPressure: async () => {
      order.push('pressure');
      return {
        ok: true,
        published: true,
        deduped: false,
        reason: 'WORKSPACE_INTEGRITY_SEED_PRESSURE_EVENT_PUBLISHED',
        capabilityId: 'workspace-integrity-inventory-visible-components',
        targetRung: 'INVENTORY_VISIBLE_COMPONENTS',
        eventId: 'workspace-integrity-pressure-workspace-integrity-inventory-visible-components',
      };
    },
    reconcileLearningGoals: async () => {
      order.push('reconcile');
      return {
        ok: true,
        reason: 'FLYWHEEL_LEARNING_GOAL_RECONCILIATION_COMPLETE',
        observedActionableEventCount: 1,
        createdCanonicalGoalCount: 1,
        createdCanonicalGoalIssueNumbers: [3901],
        attachments: [{
          eventId: 'workspace-integrity-pressure-workspace-integrity-inventory-visible-components',
          capabilityId: 'workspace-integrity-inventory-visible-components',
          disposition: 'CANONICAL_GOAL_CREATED_AND_ADMITTED',
          ownerGoals: ['#3901'],
          schedulerGoalId: 'goal-3901',
        }],
      };
    },
  });

  const result = await runDurableFlywheelStartupCycle(f.machinery, {
    nowUtc: NOW,
    sourceRevision: SOURCE_REVISION,
    env: {},
  });

  assert.deepEqual(order, ['pressure', 'reconcile']);
  assert.equal(result.workspaceIntegritySeedPressurePublication.published, true);
  assert.equal(result.learningGoalReconciliation.createdCanonicalGoalCount, 1);
  const pressureAction = result.flywheelActionJournal.actions.find(
    (action) => action.actionKind === 'WORKSPACE_INTEGRITY_SEED_PRESSURE',
  );
  assert.equal(pressureAction.ok, true);
  assert.equal(pressureAction.targetRung, 'INVENTORY_VISIBLE_COMPONENTS');
  assert.equal(pressureAction.capabilityId, 'workspace-integrity-inventory-visible-components');
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.leaseSeizureAllowed, false);
});

test('idle grant wait remains non-authorising reconciliation instead of starving goal admission', async () => {
  const f = machineryFor(projection('READY'), {
    loadCapacityRoutingInput: async () => ({}),
  });
  const result = await runDurableFlywheelStartupCycle(
    f.machinery,
    { nowUtc: NOW, sourceRevision: SOURCE_REVISION, env: {} },
  );
  assert.equal(result.status, 'HOLD');
  assert.equal(result.allowWorkerTick, false);
  assert.equal(result.boundedMutationSteps, 0);
  assert.ok(result.blockers.includes('mission-worker:exact-action-grant-unavailable'));
  assert.deepEqual(f.heartbeats.map(({ cycleState }) => cycleState),
    ['RECONCILING', 'RECONCILING']);
  assert.equal(f.heartbeats.at(-1).boundedMutationSteps, 0);
  assert.equal(f.heartbeats.at(-1).lastPublishedReceiptId, '');
  assert.equal(f.heartbeats.at(-1).lastSuccessfulReconciliationUtc, '');
});

test('READY controller grants exact Forge elastic draft publication despite parked legacy backlog', async () => {
  const elastic = {
    missionId: 'critical-1646-elastic-goal', revision: 10,
    currentPhase: 'GITHUB_COMMIT', repository: REPOSITORY,
    dispatch: { adapter: 'foundry-forge', status: 'complete' },
    continuity: { parkingStatus: 'ACTIVE' },
    git: { branch: 'openclaw/elastic-goal-1646' },
    sourcePublication: {
      artifactSha256: '7'.repeat(64),
      exactParentHead: SOURCE_REVISION, exactResultTree: '8'.repeat(40),
      canonicalBranch: 'openclaw/elastic-goal-1646',
      outboxId: 'offline-publication-' + '9'.repeat(24),
    },
  };
  const ready = projection('READY', { criticalBacklog: {
    decision: 'PARKED_BLOCKERS_ONLY', activeMission: null,
  }});
  const f = machineryFor(ready, {
    loadCapacityRoutingInput: async () => null,
    ensureBacklogMission: async () => ({
      ok: true, projection: { decision: 'PARKED_BLOCKERS_ONLY', activeMission: null },
      elasticAdmission: { selectedMission: elastic },
    }),
  });
  const result = await runDurableFlywheelStartupCycle(f.machinery, {
    nowUtc: NOW, sourceRevision: SOURCE_REVISION, env: {},
  });
  assert.equal(result.workerActionGrant?.missionId, elastic.missionId);
  assert.equal(result.workerActionGrant?.adapter, 'forge-publication');
  assert.equal(result.workerActionGrant?.operation, 'publish-forge-escrow');
  assert.equal(result.workerActionGrant?.issueNumber, 1646);
  assert.equal(result.workerActionGrant?.mergeAuthority, false);
  assert.equal(result.workerActionGrant?.leaseSeizureAllowed, false);
});

test('READY controller refuses stale-parent Forge publication when legacy backlog is parked', async () => {
  const stale = {
    missionId: 'critical-1646-elastic-goal', revision: 10,
    currentPhase: 'GITHUB_COMMIT', repository: REPOSITORY,
    dispatch: { adapter: 'foundry-forge', status: 'complete' },
    continuity: { parkingStatus: 'ACTIVE' },
    git: { branch: 'openclaw/elastic-goal-1646' },
    sourcePublication: { artifactSha256: '7'.repeat(64),
      exactParentHead: 'f'.repeat(40), exactResultTree: '8'.repeat(40),
      canonicalBranch: 'openclaw/elastic-goal-1646',
      outboxId: 'offline-publication-' + '9'.repeat(24) },
  };
  const f = machineryFor(projection('READY', {
    criticalBacklog: { decision: 'PARKED_BLOCKERS_ONLY', activeMission: null },
  }), {
    loadCapacityRoutingInput: async () => null,
    ensureBacklogMission: async () => ({
      ok: true, projection: { decision: 'PARKED_BLOCKERS_ONLY', activeMission: null },
      elasticAdmission: { selectedMission: stale },
    }),
  });
  const result = await runDurableFlywheelStartupCycle(f.machinery, {
    nowUtc: NOW, sourceRevision: SOURCE_REVISION, env: {},
  });
  assert.equal(result.workerActionGrant, undefined);
});

test('READY elastic PR inspection receives an exact read-only grant', async () => {
  const elastic = {
    missionId: 'critical-1717-elastic-goal', revision: 8,
    currentPhase: 'CHECK_PULL_REQUEST', repository: REPOSITORY,
    continuity: { parkingStatus: 'ACTIVE' },
    git: { branch: 'openclaw/elastic-goal-1717' },
    pullRequest: { number: 2900, headSha: LANE_HEAD },
  };
  const f = machineryFor(projection('READY', { criticalBacklog: {
    decision: 'PARKED_BLOCKERS_ONLY', activeMission: null,
  }}), {
    loadCapacityRoutingInput: async () => null,
    ensureBacklogMission: async () => ({
      ok: true, projection: { activeMission: null },
      elasticAdmission: { selectedMission: elastic },
    }),
  });
  const result = await runDurableFlywheelStartupCycle(f.machinery, {
    nowUtc: NOW, sourceRevision: SOURCE_REVISION, env: {},
  });
  assert.equal(result.workerActionGrant?.missionId, elastic.missionId);
  assert.equal(result.workerActionGrant?.adapter, 'openclaw-github-readonly');
  assert.equal(result.workerActionGrant?.mergeAuthority, false);
});

test('READY elastic grant refuses parked PR inspection', async () => {
  const elastic = {
    missionId: 'critical-1717-elastic-goal', revision: 8,
    currentPhase: 'CHECK_PULL_REQUEST', repository: REPOSITORY,
    continuity: { parkingStatus: 'PARKED_BLOCKED' },
    git: { branch: 'openclaw/elastic-goal-1717' },
    pullRequest: { number: 2900, headSha: LANE_HEAD },
  };
  const f = machineryFor(projection('READY'), {
    loadCapacityRoutingInput: async () => null,
    ensureBacklogMission: async () => ({
      ok: true, projection: { activeMission: null },
      elasticAdmission: { selectedMission: elastic },
    }),
  });
  const result = await runDurableFlywheelStartupCycle(f.machinery, {
    nowUtc: NOW, sourceRevision: SOURCE_REVISION, env: {},
  });
  assert.equal(result.workerActionGrant, undefined);
});

function publishedElasticReviewFixture() {
  const mission = {
    missionId: 'critical-3029-elastic-goal', revision: 6,
    currentPhase: 'CHECK_PULL_REQUEST', repository: REPOSITORY,
    continuity: { parkingStatus: 'ACTIVE' }, dispatch: { status: 'complete' },
    git: { branch: 'openclaw/elastic-goal-3029' },
    pullRequest: { number: 3218, headSha: LANE_HEAD }, cancelled: false,
  };
  const lease = { leaseId: 'critical-3029-elastic-goal-r6-lease', ownerId: 'mission-worker',
    repository: REPOSITORY, issueNumber: 3029, prNumber: 3218,
    branch: mission.git.branch, headSha: LANE_HEAD };
  const lane = { valid: true, active: false, terminal: false, reviewPending: true,
    status: 'REVIEW_PENDING', laneId: mission.missionId, repository: REPOSITORY,
    issueNumber: 3029, prNumber: 3218, branch: mission.git.branch, headSha: LANE_HEAD,
    mutationLeaseIdentity: { active: true, stale: false, leaseId: lease.leaseId },
    elasticMissionPhaseBinding: { valid: true, reviewOnly: true, materialImplementation: false,
      phase: 'CHECK_PULL_REQUEST', missionId: mission.missionId, revision: 6, issueNumber: 3029 } };
  return { mission, p: projection('IDLE', { lane, mutationLease: lease,
    criticalBacklog: { activeMission: null } }) };
}
async function runPublishedElasticReview(fixture) {
  let reads = 0;
  const f = machineryFor(fixture.p, {
    readMissionRecord: async id => { reads++; assert.equal(id, fixture.mission.missionId); return { state: fixture.mission }; },
    loadCapacityRoutingInput: async () => null,
    ensureBacklogMission: async () => { throw new Error('review must not create another mission'); },
  });
  const result = await runDurableFlywheelStartupCycle(f.machinery, {
    nowUtc: NOW, sourceRevision: SOURCE_REVISION, env: {},
  });
  return { result, reads };
}
test('published elastic review advances through its existing lease without a legacy backlog mission', async () => {
  const { result, reads } = await runPublishedElasticReview(publishedElasticReviewFixture());
  assert.equal(reads, 1);
  assert.equal(result.allowWorkerTick, true);
  assert.equal(result.workerActionGrant?.missionId, 'critical-3029-elastic-goal');
  assert.equal(result.workerActionGrant?.missionRevision, 6);
  assert.equal(result.workerActionGrant?.adapter, 'openclaw-github-readonly');
  assert.equal(result.workerActionGrant?.operation, 'check-pr');
  assert.equal(result.workerActionGrant?.boundedActionCount, 1);
  assert.equal(result.workerActionGrant?.mergeAuthority, false);
  assert.equal(result.workerActionGrant?.leaseSeizureAllowed, false);
});
test('published review grant refuses stale, foreign, parked and source-writing mission states', async () => {
  for (const mutate of [
    f => { f.mission.revision++; },
    f => { f.mission.currentPhase = 'AGENT_IMPLEMENTATION'; },
    f => { f.mission.pullRequest.headSha = 'f'.repeat(40); },
    f => { f.mission.pullRequest.number++; },
    f => { f.mission.git.branch = 'other/branch'; },
    f => { f.mission.continuity.parkingStatus = 'PARKED_BLOCKED'; },
    f => { f.mission.cancelled = true; },
    f => { f.mission.dispatch.status = 'running'; },
    f => { f.mission.storeMetadata = { originalSourceAttemptFence: { active: true } }; },
    f => { f.p.mutationLease.leaseId = 'other-lease'; },
    f => { f.p.lane.headSha = 'f'.repeat(40); },
    f => { f.p.lane.mutationLeaseIdentity.stale = true; },
    f => { f.p.lane.elasticMissionPhaseBinding.valid = false; },
    f => { f.p.lane.active = true; },
    f => { f.p.criticalBacklog.activeMission = { missionId: 'different-owner' }; },
    f => { f.p.status = 'HOLD'; f.p.blockers = ['existing-authority-hold']; },
  ]) {
    const fixture = publishedElasticReviewFixture();
    mutate(fixture);
    const { result } = await runPublishedElasticReview(fixture);
    assert.equal(result.workerActionGrant, undefined, JSON.stringify(fixture));
    assert.equal(result.allowWorkerTick, false);
  }
});


test('live controller preparation does not freeze later authority observation clocks', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) });
  const seen = [];
  const f = machineryFor(projection('IDLE'), {
    reconcileLearningGoals: async () => { t.mock.timers.tick(90000); return { ok: true }; },
    loadAuthoritativeProjection: async options => { seen.push(options.nowUtc); return projection('IDLE'); },
  });
  const result = await runDurableFlywheelStartupCycle(f.machinery, { sourceRevision: SOURCE_REVISION, env: {} });
  assert.ok(seen.length > 0);
  assert.ok(seen.every(value => value === undefined), 'live observation inherited the cycle-start snapshot');
  assert.equal(result.status, 'IDLE');
  assert.ok(Date.parse(f.heartbeats.at(-1).timestampUtc) >= Date.parse(NOW) + 90000);
});

test('live authority refresh failure holds before any projection or worker grant', async () => {
  let publications = 0, reads = 0;
  const f = machineryFor(projection('IDLE'), {
    publishControllerHeartbeat: async () => ({ ok: ++publications === 1 }),
    loadAuthoritativeProjection: async () => { reads++; return projection('IDLE'); },
  });
  const result = await runDurableFlywheelStartupCycle(f.machinery, { sourceRevision: SOURCE_REVISION, env: {} });
  assert.equal(result.status, 'HOLD');
  assert.equal(result.allowWorkerTick, false);
  assert.equal(reads, 0);
  assert.ok(result.blockers.includes('controller-heartbeat:observation-refresh-failed'));
});

async function runSourceRefill({ change = () => {}, reverse = false, after = {}, hold = false, queue = null, engineeringLessonRecords = [], echo = true } = {}) {
  const { ensureCriticalBacklogMission, dispatchElasticGoalBuilds } = await import('../../stephanos-server/services/criticalBacklogConveyorServiceCore.js');
  const { ensureElasticGoalMissions } = await import('../../stephanos-server/services/elasticGoalMissionAdmissionService.js');
  const { resolveElasticExternalCapacityCandidates } = await import('../../stephanos-server/services/elasticOpenClawProviderPoolService.js');
  const mission = (issue, count) => ({
    missionId: 'critical-' + issue + '-elastic-goal', revision: 1, currentPhase: 'AGENT_IMPLEMENTATION',
    title: 'Repair goal ' + issue, repository: REPOSITORY, operatorIntent: 'Repair the scoped files.',
    intendedOutcome: 'Pass focused tests.', requiredEvidence: ['focused tests'], requiredTests: ['node --test'],
    allowedFiles: Array.from({ length: count }, (_, i) => 'shared/agents/example-' + issue + '-' + i + '.mjs'),
    dispatch: { status: 'pending', adapter: 'codex' }, continuity: { parkingStatus: 'ACTIVE' },
    git: { branch: 'openclaw/elastic-goal-' + issue, worktreePath: '/bounded/' + issue, worktreeReady: true },
  });
  const missions = [mission(8001, 6), mission(8002, 1)];
  if (queue) {
    const { createMissionRecord, appendMissionEvent } = await import('../../stephanos-server/services/missionOrchestratorStore.js');
    for (const [index, item] of missions.entries()) {
      const { missionId, operatorIntent, intendedOutcome, repository, requiredEvidence, requiredTests, allowedFiles } = item;
      await createMissionRecord({ missionId, operatorIntent, intendedOutcome, repository, requiredEvidence, requiredTests,
        allowedFiles, missionKind: 'implementation', repositoryRoot: queue.repoRoot, branch: item.git.branch,
        worktreePath: join(queue.parent, missionId) }, queue);
      const ready = await appendMissionEvent(missionId, {
        eventId: 'worktree-' + missionId, eventType: 'WORKTREE_READY', worktreePath: join(queue.parent, missionId),
        clean: true, receipt: { receiptId: 'test-' + missionId, requirement: 'isolated worktree', source: 'test',
          evidenceType: 'command-output', verified: true, exitCode: 0 },
      }, queue);
      missions[index] = ready.state;
    }
  }
  if (reverse) missions.reverse();
  const receipt = {
    schemaVersion: BUILD_LANE_CAPACITY_RECEIPT_SCHEMA, receiptId: 'forge-lifeboat-fixture',
    route: 'FOUNDRY_FORGE', repository: REPOSITORY, workerId: 'stephanos-forge-lifeboat-local',
    state: 'READY', supportedOperations: ['SOURCE_CONSTRUCTION','FOCUSED_TESTS'],
    supportedTaskClasses: ['FOCUSED_REPAIR'], observedAtUtc: NOW, expiresAtUtc: '2026-07-30T13:04:00.000Z',
    queueDepth: 0, p95StartLatencySeconds: 5, authorityReceiptIds: ['forge-lifeboat-local-source-' + SOURCE_REVISION],
    proofRefs: ['proof/forge-lifeboat-local-capacity-' + SOURCE_REVISION + '.json'],
  };
  const capacity = { nowUtc: NOW, openAiBlackout: true, forgeLaneReceipt: receipt, forgeLaneReceipts: [receipt] };
  const scheduler = { schemaVersion: 'stephanos.mission-scheduler.v1', readOnly: true, failClosed: false,
    elasticCapacity: { status: 'RUNNING', remainingAdmissionSlots: 0, desiredWidth: 1 }, parallelCandidateDetails: [] };
  const ready = projection(hold ? 'HOLD' : 'READY', {
    engineeringLessonRecords,
    scheduler, machineryInventory: { sourceHead: SOURCE_REVISION },
    criticalBacklog: { decision: 'PARKED_BLOCKERS_ONLY', activeMission: null },
  });
  const publications = [];
  const f = machineryFor(ready, {
    loadCapacityRoutingInput: async () => ({ ...capacity, ...after }),
    ensureBacklogMission: async () => {
      const result = await ensureCriticalBacklogMission({
        env: {}, now: new Date(NOW), paths: {}, readProgrammeProjection: async () => ready,
        listMissions: async () => missions, createMission: async () => assert.fail('unexpected creation'),
        ensureElasticMissions: input => ensureElasticGoalMissions(input, { testOnly: true, dependencies: {
          listMissionRecords: async () => missions, createMissionRecord: async () => assert.fail('unexpected admission'),
        }}),
        readCapacityRouting: async () => capacity,
        dispatchElasticBuilds: (admission, options) => dispatchElasticGoalBuilds(admission, {
          ...options, resolveCapacityCandidates: resolveElasticExternalCapacityCandidates,
          publishWorkerAction: async ({ actionGrant }) => {
            publications.push(actionGrant);
            if (queue) {
              const { publishNextMissionWorkerAction } = await import('../../stephanos-server/services/missionOrchestratorWorkerService.js');
              const result = await publishNextMissionWorkerAction({ ...queue, actionGrant, sourceRevision: SOURCE_REVISION });
              queue.observed = { reason: result.reason, blockers: result.blockers, published: result.published };
              return result;
            }
            return { published: true, actionGrantAccepted: true, publishedActionGrant: echo ? actionGrant : null };
          },
        }),
      });
      const copy = structuredClone(result);
      change(copy);
      return copy;
    },
  });
  const result = await runDurableFlywheelStartupCycle(f.machinery, { nowUtc: NOW, sourceRevision: SOURCE_REVISION, env: {} });
  return { result, publications };
}

test('READY follows an admitted published repair when the newest source mission has no compatible provider', async () => {
  for (const reverse of [false, true]) {
    const { result, publications } = await runSourceRefill({ reverse });
    assert.equal(publications.length, 1, JSON.stringify(result.actionResult?.elasticIgnition ?? result.blockers));
    assert.equal(publications[0].missionId, 'critical-8002-elastic-goal');
    assert.equal(result.allowWorkerTick, true, JSON.stringify(result.blockers));
    assert.deepEqual(result.workerActionGrant, publications[0]);
    assert.equal(result.workerActionGrant.boundedActionCount, 1);
    assert.equal(result.workerActionGrant.mergeAuthority, false);
    assert.equal(result.workerActionGrant.leaseSeizureAllowed, false);
    assert.equal(result.actionResult.elasticIgnition.dispatched[0].pickupProven, false);
  }
});

test('a programme hold cannot become a worker grant through refill', async () => {
  const { result, publications } = await runSourceRefill({ hold: true });
  assert.equal(publications.length, 0);
  assert.equal(result.allowWorkerTick, false);
});


for (const reverse of [false, true]) test('worker claims exactly the queued envelope once with lessons, reverse=' + reverse, async () => {
  const { claimNextMissionWorkerItem } = await import('../../stephanos-server/services/missionOrchestratorWorkerConsumer.js');
  const { readMissionRecord } = await import('../../stephanos-server/services/missionOrchestratorStore.js');
  const parent = await mkdtemp(join(tmpdir(), 'refill-publication-'));
  const queue = { parent, env: {}, root: join(parent, 'state'), snapshotRoot: join(parent, 'proof'),
    queueRoot: join(parent, 'queue'), sharedWorkspaceRoot: join(parent, 'workspace'), repoRoot: join(parent, 'repo'),
    now: new Date(NOW), nowUtc: NOW };
  const { result, publications } = await runSourceRefill({ queue, reverse, engineeringLessonRecords: [controllerLesson()] });
  assert.equal(publications.length, 1);
  assert.equal(queue.observed?.published, true, JSON.stringify(queue.observed));
  assert.deepEqual(result.workerActionGrant, publications[0], JSON.stringify(result.blockers));
  const options = { ...queue, actionGrant: result.workerActionGrant };
  const claim = await claimNextMissionWorkerItem('foundry-forge', options);
  assert.equal(claim?.pickupProof?.state, 'PROCESSING_CLAIM_PROVEN');
  assert.equal(claim.item.actionId, result.workerActionGrant.actionId);
  assert.equal((await readMissionRecord('critical-8001-elastic-goal', queue)).state.dispatch.status, 'pending');
  assert.equal((await readMissionRecord('critical-8002-elastic-goal', queue)).state.dispatch.status, 'running');
  assert.equal(await claimNextMissionWorkerItem('foundry-forge', options), null);
});

test('refill refuses contradictory, stale, parked or ambiguous evidence without another publication', async () => {
  const changes = [
    r => { r.elasticIgnition.indeterminatePublicationCount = 1; },
    r => { r.elasticIgnition.prHeadLease = { activeLease: { leaseId: 'held' } }; },
    r => { r.elasticAdmission.runnableMissions[1].dispatch.startedAt = NOW; },
    r => { r.elasticAdmission.runnableMissions[1].pullRequest = { number: 7 }; },
    r => { r.elasticAdmission.runnableMissions[1].cancelled = true; },
    r => { r.elasticIgnition.resourceDisjointOneWriterProven = false; },
    r => { r.elasticIgnition.held[0].reason = 'RESOURCE_SCOPE_CONFLICT'; },
    r => { r.elasticIgnition.dispatched.push(r.elasticIgnition.dispatched[0]); r.elasticIgnition.dispatchCount++; },
    r => { r.elasticAdmission.runnableMissions[1].continuity.parkingStatus = 'PARKED_BLOCKED'; },
    r => { r.elasticAdmission.runnableMissions[1].dispatch.status = 'running'; },
    r => { r.elasticAdmission.runnableMissions[1].storeMetadata = { originalSourceAttemptFence: {} }; },
    ...['actionId','workerId','grantId','capacityReceiptId','route','adapter','sourceRevision','missionRevision'].map(
      key => r => { r.elasticIgnition.dispatched[0][key] = 'foreign'; }),
  ];
  for (const change of changes) {
    const { result, publications } = await runSourceRefill({ change });
    assert.equal(publications.length, 1);
    assert.equal(result.allowWorkerTick, false, String(change));
    assert.equal(result.workerActionGrant, undefined);
  }
});

test('refill needs both the exact publisher acknowledgement and still available capacity', async () => {
  for (const options of [{ echo: false }, { after: { forgeLaneReceipt: null, forgeLaneReceipts: [] } }]) {
    const { result, publications } = await runSourceRefill(options);
    assert.equal(publications.length, 1);
    assert.equal(result.allowWorkerTick, false);
    assert.equal(result.workerActionGrant, undefined);
  }
});

test('both selection orders refuse a missing or altered accepted envelope', async () => {
  for (const reverse of [false, true]) {
    for (const alter of [
      entry => { delete entry.publishedActionGrant; },
      entry => { entry.publishedActionGrant.engineeringMemoryPackId = 'late'; },
      entry => { entry.publishedActionGrant.capacityProofRefs = ['foreign']; },
      entry => { entry.publishedActionGrant.mergeAuthority = true; },
    ]) {
      const { result, publications } = await runSourceRefill({
        reverse, change: r => alter(r.elasticIgnition.dispatched[0]),
      });
      assert.equal(publications.length, 1);
      assert.equal(result.allowWorkerTick, false);
      assert.equal(result.workerActionGrant, undefined);
    }
  }
});
