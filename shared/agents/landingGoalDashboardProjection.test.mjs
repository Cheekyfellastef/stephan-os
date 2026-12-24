import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLandingGoalDashboardProjection, LANDING_GOAL_DASHBOARD_SCHEMA_VERSION } from './landingGoalDashboardProjection.mjs';
import { createCodexQueueRecord } from './codexDispatchQueue.mjs';
import { createSharedWorkspaceProofRecord, createSharedWorkspaceStatusRecord } from './sharedAgentWorkspaceStore.mjs';

test('landing dashboard projection is read-only and shows unknowns without fake proof', () => {
  const projection = buildLandingGoalDashboardProjection({ nowMs: Date.parse('2026-07-07T00:00:00.000Z') });
  assert.equal(projection.schemaVersion, LANDING_GOAL_DASHBOARD_SCHEMA_VERSION);
  assert.equal(projection.readOnly, true);
  assert.equal(projection.uiShellAllowed, false);
  assert.equal(projection.uiRepoMutationAllowed, false);
  assert.equal(projection.fakeLiveProofAllowed, false);
  assert.equal(projection.goals.length, 17);
  assert.deepEqual(projection.goals.map((goal) => goal.issue).slice(0, 7), ['#1290', '#1287', '#1291', '#1292', '#1293', '#1284', '#1286']);
  assert.deepEqual(projection.captainsBridge.milestone.implementedGoals, ['G10', 'G11', 'G12', 'G13', 'G14', 'G15', 'G16', 'G17', 'G18', 'G19']);
  assert.equal(projection.captainsBridge.milestone.status, 'complete_guarded');
  assert.equal(projection.sourceTruth, 'UNKNOWN');
  assert.equal(projection.finalVerdict, 'LANDING_GOAL_DASHBOARD_ATTENTION_REQUIRED');
  assert.equal(projection.operatorAttention.approvals.length, 0);
  assert.ok(projection.operatorAttention.maintenanceActions.length > 0);
  assert.match(projection.operatorAttention.exactNextAction, /Codex and Housekeeper/);
});

test('landing dashboard projects queue dispatcher, supervisor, and OpenClaw ladder', () => {
  const now = '2026-07-07T00:00:00.000Z';
  const projection = buildLandingGoalDashboardProjection({
    nowMs: Date.parse(now),
    staleAfterMs: 60_000,
    timestampUtc: now,
    queueRecords: [createCodexQueueRecord({ issueNumber: 1292, branch: 'codex/dashboard', prompt: 'Wire dashboard', requestedProofCommands: ['node --test shared/agents/*.test.mjs'], createdAt: now })],
    supervisorHealthRecords: [{ serviceId: 'backend', state: 'READY', checkedAtUtc: now, health: { reachable: true, usable: true, browserCompatible: true } }],
  });
  assert.equal(projection.queueDispatcher.queueDepth, 1);
  assert.equal(projection.queueDispatcher.dispatcherState, 'IDLE');
  assert.equal(projection.battleBridgeSupervisor.services.find((service) => service.serviceId === 'backend').state, 'READY');
  assert.deepEqual(projection.openClawCapabilityLadder.needsApproval, ['approval_gated_writer']);
  assert.equal(projection.openClawCapabilityLadder.guardrails.sourceRepositoryWritesAllowed, false);
});

test('landing dashboard never projects unrelated latest workspace evidence onto every goal', () => {
  const now = '2026-07-07T00:00:00.000Z';
  const projection = buildLandingGoalDashboardProjection({
    nowMs: Date.parse(now),
    staleAfterMs: 60_000,
    sharedWorkspace: {
      latest: {
        status: { statusId: 'programme-controller-heartbeat', timestampUtc: now, status: 'HOLD', summary: 'Programme controller is HOLD.' },
        proof: { proofId: 'worker-watchdog-proof', timestampUtc: now, status: 'PASS', summary: 'Worker watchdog is healthy.' },
      },
    },
    statusRecords: [{ statusId: 'programme-controller-heartbeat', timestampUtc: now, status: 'HOLD', summary: 'Programme controller is HOLD.' }],
    proofRecords: [{ proofId: 'worker-watchdog-proof', timestampUtc: now, status: 'PASS', summary: 'Worker watchdog is healthy.' }],
  });

  assert.equal(projection.sourceTruth, 'CURRENT');
  assert.equal(projection.sourceFreshness.truth, 'CURRENT');
  assert.equal(projection.sourceFreshness.ageMs, 0);
  assert.equal(projection.sourceFreshness.observedAtUtc, now);
  assert.equal(projection.sourceFreshness.staleAfterMs, 60_000);
  assert.equal(projection.finalVerdict, 'LANDING_GOAL_DASHBOARD_ATTENTION_REQUIRED');
  assert.equal(projection.goals.every((goal) => goal.statusTruth === 'UNKNOWN'), true);
  assert.equal(projection.goals.every((goal) => goal.proofTruth === 'UNKNOWN'), true);
  assert.equal(projection.goals.some((goal) => goal.summary === 'Programme controller is HOLD.'), false);
});

test('landing dashboard matches canonical issue-bound status and proof records', () => {
  const now = '2026-07-07T00:00:00.000Z';
  const status = createSharedWorkspaceStatusRecord({
    statusId: 'verification-current',
    timestampUtc: now,
    relatedIssue: '#1287',
    status: 'CURRENT',
    summary: 'Verification Harness is current.',
    proofRefs: ['proof/verification-status'],
  });
  const proof = createSharedWorkspaceProofRecord({
    proofId: 'verification-proof',
    timestampUtc: now,
    correlationId: 'verification-run',
    relatedIssue: '#1287',
    status: 'PASS',
    summary: 'Verification Harness proof passed.',
    proofRefs: ['proof/verification-run'],
  });

  const projection = buildLandingGoalDashboardProjection({
    nowMs: Date.parse(now),
    staleAfterMs: 60_000,
    statusRecords: [status],
    proofRecords: [proof],
  });
  const verification = projection.goals.find((goal) => goal.issue === '#1287');
  assert.equal(status.relatedIssue, '#1287');
  assert.equal(verification.statusTruth, 'CURRENT');
  assert.equal(verification.proofTruth, 'CURRENT');
  assert.deepEqual(verification.proofRefs, ['proof/verification-run']);
});

test('landing dashboard issue matching does not accept partial numeric identifiers', () => {
  const now = '2026-07-07T00:00:00.000Z';
  const projection = buildLandingGoalDashboardProjection({
    nowMs: Date.parse(now),
    staleAfterMs: 60_000,
    statusRecords: [createSharedWorkspaceStatusRecord({ statusId: 'status-12900', timestampUtc: now, status: 'CURRENT' })],
    proofRecords: [createSharedWorkspaceProofRecord({ proofId: 'proof-12900', timestampUtc: now, correlationId: 'issue-12900', relatedIssue: '#12900', status: 'PASS', proofRefs: ['proof/12900'] })],
  });

  const sharedWorkspace = projection.goals.find((goal) => goal.issue === '#1290');
  assert.equal(sharedWorkspace.statusTruth, 'UNKNOWN');
  assert.equal(sharedWorkspace.proofTruth, 'UNKNOWN');
});


test('landing dashboard consumes build lane manager for Captain Bridge fields', () => {
  const projection = buildLandingGoalDashboardProjection({
    nowMs: Date.parse('2026-07-08T00:00:00.000Z'),
    buildLaneManager: {
      activeLane: { branch: 'feature/captains-bridge', prNumber: 1510, headSha: 'abcdef1234567890', latestProof: { status: 'passed' }, blocker: '', nextAction: 'Review exact head.' },
      latestProofState: 'passed',
      queueState: 'active',
      mergeReadiness: 'READY_FOR_EXACT_HEAD_OPERATOR_REVIEW',
      exactNextAction: 'Review exact head.',
    },
  });
  assert.equal(projection.captainsBridge.currentPr, 1510);
  assert.equal(projection.captainsBridge.branch, 'feature/captains-bridge');
  assert.equal(projection.captainsBridge.exactHead, 'abcdef1234567890');
  assert.equal(projection.captainsBridge.latestProof, 'passed');
  assert.equal(projection.captainsBridge.mergeReadiness, 'READY_FOR_EXACT_HEAD_OPERATOR_REVIEW');
});


test('landing dashboard projects proof-backed controller fleet telemetry from Shared Workspace status and proof records', async () => {
  const {
    createControllerActivityProofRecord,
    createControllerActivityStatusRecord,
    CANONICAL_CONTROLLER_FLEET,
  } = await import('./controllerFleetTelemetryV1.mjs');
  const now = '2026-09-26T00:30:00.000Z';
  const statusRecords = [];
  const proofRecords = [];
  for (const controller of CANONICAL_CONTROLLER_FLEET) {
    const runId = 'run-' + controller.controllerId.slice(0, 6);
    const proofId = 'controller-' + controller.controllerId.slice(0, 6);
    const proofRef = 'proof/' + proofId;
    statusRecords.push(createControllerActivityStatusRecord({
      controllerId: controller.controllerId,
      title: controller.title,
      timestampUtc: now,
      runId,
      observedEnabled: true,
      executionState: 'RUNNING',
      materialActionsSucceeded: 1,
      activeLanes: ['lane-1'],
      proofRefs: [proofRef],
    }));
    proofRecords.push(createControllerActivityProofRecord({
      controllerId: controller.controllerId,
      runId,
      proofId,
      proofRef,
      timestampUtc: now,
      materialActionsSucceeded: 1,
      status: 'PASS',
    }));
  }
  const projection = buildLandingGoalDashboardProjection({
    nowMs: Date.parse(now),
    staleAfterMs: 60_000,
    statusRecords,
    proofRecords,
  });
  assert.equal(projection.controllerFleet.controllers.length, 5);
  assert.equal(projection.controllerFleet.counts.building, 5);
  assert.equal(projection.controllerFleet.finalVerdict, 'CONTROLLER_FLEET_BUILDING_PROVEN');
  assert.equal(projection.captainsBridge.consumesSharedProjections.includes('Controller Fleet Telemetry'), true);
});



test('landing dashboard projects current logical goal controllers into truthful material lane counts', () => {
  const projection = buildLandingGoalDashboardProjection({
    logicalGoalControllerFabricStatus: {
      truth: 'CURRENT',
      blocker: '',
      record: {
        schemaVersion: 'stephanos.logical-goal-controller-fabric.v1',
        valid: true,
        controllers: [
          {
            logicalControllerId: 'logical-goal-2314',
            goalIssueNumber: 2314,
            goalTitle: 'Canary Goal',
            lifecycle: 'ACTIVE',
            continuityState: 'ACTIVE',
            route: 'OPENCLAW_LOCAL',
            hostControllerId: '6a9067ac08bc8191b2d78fae5d2bfd01',
            hostControllerTitle: 'Stephanos Autonomous Goal Builder',
            selectedForAdmission: true,
            resourceIds: ['repo:path:doc'],
            retired: false,
          },
          {
            logicalControllerId: 'logical-goal-2519',
            goalIssueNumber: 2519,
            goalTitle: 'Sovereign Commander',
            lifecycle: 'BLOCKED',
            continuityState: 'PARKED',
            route: 'STEPHANOS_NATIVE',
            hostControllerId: '6ac3999164b88191a1c866c70ab51bd7',
            hostControllerTitle: 'Stephanos Continuous Foreman',
            selectedForAdmission: false,
            resourceIds: [],
            retired: false,
          },
        ],
      },
    },
  });
  assert.equal(projection.logicalGoalControllers.truth, 'CURRENT');
  assert.equal(projection.logicalGoalControllers.logicalControllerCount, 2);
  assert.equal(projection.logicalGoalControllers.activeMaterialLaneCount, 1);
  assert.equal(projection.logicalGoalControllers.parkedLaneCount, 1);
  assert.deepEqual(projection.logicalGoalControllers.selectedIssueNumbers, [2314]);
  assert.equal(projection.logicalGoalControllers.controllers[0].hostControllerTitle, 'Stephanos Autonomous Goal Builder');
  assert.equal(projection.captainsBridge.consumesSharedProjections.includes('Logical Goal Controller Fabric'), true);
});

test('landing dashboard publishes mission records from the canonical logical-controller fabric', () => {
  const projection = buildLandingGoalDashboardProjection({
    logicalGoalControllerFabricStatus: {
      truth: 'CURRENT',
      blocker: '',
      record: {
        schemaVersion: 'stephanos.logical-goal-controller-fabric.v1',
        valid: true,
        controllers: [{
          logicalControllerId: 'logical-goal-2670',
          goalIssueNumber: 2670,
          goalTitle: 'Mission: Stephanos Whole-System Capability Closure',
          lifecycle: 'ACTIVE',
          continuityState: 'TRACKING',
          route: 'STEPHANOS_NATIVE',
          hostControllerId: '6a9067ac08bc8191b2d78fae5d2bfd01',
          hostControllerTitle: 'Stephanos Autonomous Goal Builder',
          selectedForAdmission: false,
          resourceIds: [],
          retired: false,
        }],
      },
    },
  });

  assert.equal(projection.missions.length, 1);
  assert.equal(projection.missions[0].issue, '#2670');
  assert.equal(projection.missions[0].mission, true);
  assert.match(projection.missions[0].title, /^Mission:/);
});

test('landing dashboard refuses stale logical lane identities', () => {
  const projection = buildLandingGoalDashboardProjection({
    logicalGoalControllerFabricStatus: {
      truth: 'STALE',
      blocker: 'LOGICAL_GOAL_CONTROLLER_FABRIC_STALE',
      record: {
        schemaVersion: 'stephanos.logical-goal-controller-fabric.v1',
        valid: true,
        controllers: [{ goalIssueNumber: 2314, continuityState: 'ACTIVE' }],
      },
    },
  });
  assert.equal(projection.logicalGoalControllers.truth, 'STALE');
  assert.equal(projection.logicalGoalControllers.activeMaterialLaneCount, 0);
  assert.deepEqual(projection.logicalGoalControllers.controllers, []);
});

test('workspace source freshness uses the newest status proof or capability record', () => {
  const now = '2026-07-07T00:00:00.000Z';
  const projection = buildLandingGoalDashboardProjection({
    nowMs: Date.parse(now),
    staleAfterMs: 60_000,
    sharedWorkspace: {
      latest: {
        status: { statusId: 'stale-status', timestampUtc: '2026-07-06T23:00:00.000Z', status: 'CURRENT' },
        proof: { proofId: 'fresh-proof', timestampUtc: now, status: 'PASS' },
      },
    },
  });
  assert.equal(projection.sourceTruth, 'CURRENT');
});

test('future-dated workspace source record beyond authority skew fails closed', () => {
  const now = '2026-07-07T00:00:00.000Z';
  const projection = buildLandingGoalDashboardProjection({
    nowMs: Date.parse(now),
    staleAfterMs: 60_000,
    sharedWorkspace: {
      latest: {
        status: { statusId: 'future-status', timestampUtc: '2026-07-07T00:01:01.000Z', status: 'CURRENT' },
        proof: { proofId: 'stale-proof', timestampUtc: '2026-07-06T23:00:00.000Z', status: 'PASS' },
      },
    },
  });
  assert.equal(projection.sourceTruth, 'STALE');
});


test('landing dashboard exposes fresh Sovereign Stephanos build truth without inventing it from generic status', () => {
  const now = '2026-10-06T00:05:00.000Z';
  const buildTruthRecord = {
    ...createSharedWorkspaceStatusRecord({
      statusId: 'stephanos-build-truth-current',
      participantId: 'sovereign-commander',
      timestampUtc: now,
      relatedIssue: '#2002',
      status: 'BUILDING',
      summary: 'Stephanos foreman BUILDING.',
    }),
    stephanosBuildTruth: {
      schemaVersion: 'stephanos.sovereign-build-truth.v1',
      observedAtUtc: now,
      state: 'BUILDING',
      trafficLight: 'GREEN',
      autonomous: true,
      activeGoalCount: 2,
      buildingGoalCount: 1,
      activeMaterialLaneCount: 3,
      targetMaterialLaneCount: 15,
      lastMaterialProgressAtUtc: now,
      blockers: [],
      nextAction: 'Continue autonomous building.',
      goals: [{
        issue: '#2002',
        title: 'Stephanos Goal Building Agent',
        state: 'BUILDING',
        controllerId: 'controller-1',
        controllerTitle: 'Stephanos Autonomous Goal Builder',
        logicalLaneId: 'logical-goal-2002',
        builder: 'mission-worker-1',
        currentPhase: 'SOURCE_CHANGED',
        lastMaterialProgressAtUtc: now,
        prNumber: 2800,
        proofRefs: ['proof/build-2002'],
        blocker: '',
        nextAction: 'Run tests.',
        autonomous: true,
      }],
    },
  };
  const projection = buildLandingGoalDashboardProjection({
    nowMs: Date.parse(now),
    staleAfterMs: 60_000,
    statusRecords: [buildTruthRecord],
  });
  assert.equal(projection.stephanosBuildTruth.truth, 'CURRENT');
  assert.equal(projection.stephanosBuildTruth.state, 'BUILDING');
  assert.equal(projection.stephanosBuildTruth.buildingGoalCount, 1);
  assert.equal(projection.stephanosBuildTruth.goals[0].issue, '#2002');
  assert.equal(projection.stephanosBuildTruth.autonomous, true);
});

test('landing dashboard turns stale Sovereign build truth grey instead of green', () => {
  const now = '2026-10-06T00:05:00.000Z';
  const record = {
    ...createSharedWorkspaceStatusRecord({
      statusId: 'stephanos-build-truth-current',
      participantId: 'sovereign-commander',
      timestampUtc: '2026-10-05T22:00:00.000Z',
      relatedIssue: '#2002',
      status: 'BUILDING',
      summary: 'Old build truth.',
    }),
    stephanosBuildTruth: {
      schemaVersion: 'stephanos.sovereign-build-truth.v1',
      observedAtUtc: '2026-10-05T22:00:00.000Z',
      state: 'BUILDING',
      trafficLight: 'GREEN',
      autonomous: true,
      goals: [],
      blockers: [],
    },
  };
  const projection = buildLandingGoalDashboardProjection({
    nowMs: Date.parse(now),
    staleAfterMs: 60_000,
    statusRecords: [record],
  });
  assert.equal(projection.stephanosBuildTruth.truth, 'STALE');
  assert.equal(projection.stephanosBuildTruth.state, 'STALE');
  assert.equal(projection.stephanosBuildTruth.trafficLight, 'GREY');
  assert.equal(projection.stephanosBuildTruth.blockers.includes('STEPHANOS_BUILD_TRUTH_STALE'), true);
});

test('landing fixed goal cards visit each proof alias once rather than once per card',()=>{
  const nowMs=Date.parse('2026-07-07T00:00:00Z'),timestampUtc=new Date(nowMs).toISOString();let visits=0;
  const proofRecords=Array.from({length:5000},(_,i)=>({
    proofId:`syntheticproof${i}`,get currentClaim(){visits++;return i%2?'goal/#1287':'claim:G11';},timestampUtc,status:'PASS',refs:[`fixture-${i}`],
  }));
  const projection=buildLandingGoalDashboardProjection({nowMs,proofRecords});
  assert.equal(projection.goals.length,17);assert.equal(visits,5000);
  assert.deepEqual(projection.goals.find(g=>g.issue==='#1287').proofRefs,['fixture-1']);
  assert.deepEqual(projection.goals.find(g=>g.issue==='G11').proofRefs,['fixture-0']);
  assert.equal(projection.goals.find(g=>g.issue==='#1290').proofTruth,'UNKNOWN');
  assert.equal(projection.fakeLiveProofAllowed,false);
});

test('landing issue token index preserves all aliases, old time key and stable ties, including malformed fallback',()=>{
  const nowMs=Date.parse('2026-07-07T00:00:00Z'),timestampUtc=new Date(nowMs).toISOString();
  const proofRecords=[
    {relatedIssue:'#1290',relatedGoal:'goal/1287',issue:'1291',issueNumber:1292,goalId:'goal-1293',currentClaim:'CLAIM G10',correlationId:'corr-G11',statusId:'status-G12',proofId:'proof-G13',checkedAtUtc:timestampUtc,refs:['all-aliases']},
    {relatedIssue:'#1290',createdAt:timestampUtc,refs:['same-time-loses']},
    {relatedIssue:'prefix1290',timestampUtc,refs:['substring-does-not-match']},
    {relatedIssue:'G14',timestampUtc:'1969-12-31T23:59:59Z',refs:['negative-time']},
    {relatedIssue:'G14',timestampUtc:'invalid',checkedAtUtc:timestampUtc,refs:['invalid-zero-sort']},
    {relatedIssue:'G15',publishedAtUtc:timestampUtc,refs:['old-sort-no-published-fallback']},
    {relatedIssue:'G15',createdAt:'2026-07-06T23:59:59Z',refs:['created-sort-wins']},
  ];
  const projection=buildLandingGoalDashboardProjection({nowMs,proofRecords});
  const cards=new Map(projection.goals.map(x=>[x.issue,x]));
  for(const issue of ['#1290','#1287','#1291','#1292','#1293','G10','G11','G12','G13'])assert.deepEqual(cards.get(issue).proofRefs,['all-aliases']);
  assert.equal(cards.get('G14').proofTruth,'UNKNOWN');assert.deepEqual(cards.get('G14').proofRefs,['invalid-zero-sort']);
  assert.deepEqual(cards.get('G15').proofRefs,['created-sort-wins']);
  assert.equal(cards.get('G16').proofTruth,'UNKNOWN');
  // This record matches every fixed issue before the non-coercible later alias.
  // Legacy short-circuits on the first alias per issue; eager indexing must not throw.
  const all='1290 1287 1291 1292 1293 1284 1286 G10 G11 G12 G13 G14 G15 G16 G17 G18 G19';
  const malformed={relatedIssue:all,currentClaim:{toString:1},timestampUtc,refs:['legacy-short-circuit']};
  const fallback=buildLandingGoalDashboardProjection({nowMs,proofRecords:[malformed]});
  assert.ok(fallback.goals.every(card=>card.proofRefs[0]==='legacy-short-circuit'));
  assert.throws(()=>buildLandingGoalDashboardProjection({nowMs,proofRecords:[{...malformed,relatedIssue:'#1290'}]}),TypeError);
});