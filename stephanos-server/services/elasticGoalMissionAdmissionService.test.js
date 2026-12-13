import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendMissionEvent, createMissionRecord, readMissionRecord } from './missionOrchestratorStore.js';
import { publishMissionWorkerAction } from './missionOrchestratorWorkerService.js';
import { claimNextMissionWorkerItem } from './missionOrchestratorWorkerConsumer.js';
import {
  ensureElasticGoalMissions,
  planElasticGoalMissionAdmissions,
} from './elasticGoalMissionAdmissionService.js';

const REPOSITORY = 'Cheekyfellastef/stephan-os';

function acceptanceGoalRecord(requiredTests, overrides = {}) {
  return { schemaVersion: 'shared-agent-workspace-record.v1', kind: 'stephanos.shared_workspace.goal',
    goalId: 'goal-2314', issueNumber: 2314, repository: REPOSITORY, source: 'github-goal-estate-mirror',
    mirrorSchema: 'stephanos.github-goal-mirror.v1', mirrorIssueNumber: 2314,
    mirrorRepository: REPOSITORY, mirrorBuildPickupAllowed: true, githubAdmissionState: 'ADMISSION_PROVEN',
    requiredTests, resourceIds: ['repo:cheekyfellastef/stephan-os:path:shared/agents/source.mjs'], ...overrides };
}

test('admitted owner tests stay independent of mutation scope and survive worktree phase and actual queue claim', async () => {
  const command = 'node --test scripts/sovereign-goal-builder-worker-evidence.test.mjs';
  const record = acceptanceGoalRecord(['npm run stephanos:verify', command]);
  const plan = planElasticGoalMissionAdmissions(scheduler([goal(2314, record.resourceIds)]), [], { goalRecords: [record] });
  assert.equal(plan.admitted.length, 1);
  const input = plan.admitted[0].missionInput;
  assert.deepEqual(input.requiredTests, ['npm run stephanos:verify', command]);
  assert.equal(input.allowedFiles.some(path => path.startsWith('scripts/')), false);
  const temporary = await mkdtemp(join(tmpdir(), 'goal-acceptance-claim-'));
  const options = { root: join(temporary, 'missions'), queueRoot: join(temporary, 'queue'), env: {},
    capacityRouting: { nowUtc: new Date().toISOString(), codexStatus: {
      schemaVersion: 'shared-agent-workspace-record.v1', statusId: 'codex-capacity-current', truthState: 'CURRENT',
      meterTruthUsable: true, observedAtUtc: new Date(Date.now() - 1000).toISOString(), remainingPercent: 90,
      availability: 'AVAILABLE', confidence: 'high', naturalResetAtUtc: '',
    } } };
  try {
    await createMissionRecord(input, options);
    const ready = await appendMissionEvent(input.missionId, { eventId: 'acceptance-worktree', eventType: 'WORKTREE_READY',
      worktreePath: join(temporary, 'worktree'), clean: true,
      receipt: { receiptId: 'acceptance-worktree-proof', requirement: 'isolated worktree', source: 'fixture',
        evidenceType: 'command-output', verified: true, exitCode: 0 } }, options);
    const published = await publishMissionWorkerAction(ready.state, options);
    assert.equal(published.published, true, JSON.stringify({ reason: published.reason, blockers: published.blockers }));
    const queued = JSON.parse(await readFile(published.path, 'utf8'));
    assert.deepEqual(queued.payload.requiredTests, input.requiredTests);
    const claim = await claimNextMissionWorkerItem(published.adapter, options);
    assert.ok(claim);
    assert.deepEqual(claim.item.payload.requiredTests, input.requiredTests);
    const after = (await readMissionRecord(input.missionId, options)).state;
    assert.deepEqual(after.requiredTests, input.requiredTests);
    assert.equal(after.dispatch.status, 'running');
  } finally { await rm(temporary, { recursive: true, force: true }); }
});

test('explicit invalid or foreign test plans hold only the affected new goal', () => {
  for (const record of [acceptanceGoalRecord([]), acceptanceGoalRecord(['npm run arbitrary']),
    acceptanceGoalRecord(['node --test scripts/a.test.mjs'], { mirrorIssueNumber: 9 }),
    acceptanceGoalRecord(['node --test scripts/a.test.mjs'], { source: 'caller' }),
    acceptanceGoalRecord(['node --test scripts/a.test.mjs'], { kind: 'status' }),
    acceptanceGoalRecord(['node --test scripts/a.test.mjs'], { issue: 2314, issueNumber: 9 }),
    acceptanceGoalRecord(['node --test scripts/a.test.mjs'], { mirrorBuildPickupAllowed: false })]) {
    const good = goal(2315, ['repo:cheekyfellastef/stephan-os:path:shared/agents/other.mjs']);
    const plan = planElasticGoalMissionAdmissions(scheduler([goal(2314, record.resourceIds), good]), [], { goalRecords: [record] });
    assert.deepEqual(plan.admitted.map(a => a.issueNumber), [2315]);
    assert.ok(plan.held.some(h => h.issueNumber === 2314 && h.reason === 'GOAL_REQUIRED_TEST_PLAN_UNPROVEN'));
  }
});

test('changed goal acceptance never rewrites an existing consumed mission or its required tests', () => {
  const record = acceptanceGoalRecord(['node --test scripts/a.test.mjs']);
  const old = { missionId: 'critical-2314-elastic-goal', currentPhase: 'VERIFYING', requiredTests: ['npm run stephanos:verify'], dispatch: { status: 'complete' } };
  const plan = planElasticGoalMissionAdmissions(scheduler([goal(2314, record.resourceIds)]), [old], { goalRecords: [record] });
  assert.equal(plan.admitted[0].mission, old);
  assert.deepEqual(old.requiredTests, ['npm run stephanos:verify']);
});

function goal(issue, resourceIds, overrides = {}) {
  return {
    issue,
    title: `Goal ${issue}`,
    lifecycle: 'READY',
    route: 'CHATGPT_GITHUB',
    resourceIds,
    ...overrides,
  };
}

function scheduler(goals, overrides = {}) {
  return {
    schemaVersion: 'stephanos.mission-scheduler.v1',
    readOnly: true,
    failClosed: false,
    activeGoals: [],
    elasticCapacity: {
      status: 'RUNNING',
      desiredWidth: 5,
      remainingAdmissionSlots: 5,
    },
    parallelCandidateDetails: goals.map((item) => ({
      candidateId: `#${item.issue}`,
      issue: item.issue,
      route: item.route,
      resourceIds: item.resourceIds,
    })),
    portfolio: goals,
    ...overrides,
  };
}

test('plans five scheduler-selected resource-disjoint goal missions without widening authority', () => {
  const goals = Array.from({ length: 5 }, (_, index) => goal(index + 1, [
    `repo:cheekyfellastef/stephan-os:path:shared/agents/goal-${index + 1}.mjs`,
  ]));
  const result = planElasticGoalMissionAdmissions(scheduler(goals), [], {
    env: { USERPROFILE: 'C:\\Users\\Operator' },
    repoRoot: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os',
  });
  assert.equal(result.ok, true);
  assert.equal(result.admitted.length, 5);
  assert.equal(result.held.length, 0);
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.runtimeMutationAuthority, false);
  assert.deepEqual(
    result.admitted.map(({ missionId }) => missionId),
    ['critical-1-elastic-goal', 'critical-2-elastic-goal', 'critical-3-elastic-goal', 'critical-4-elastic-goal', 'critical-5-elastic-goal'],
  );
  assert.deepEqual(result.admitted[0].missionInput.allowedFiles, [
    'shared/agents/goal-1.mjs',
    'shared/agents/goal-1.mjs/**',
  ]);
  assert.equal(result.admitted[0].missionInput.branch, 'openclaw/elastic-goal-1');
  assert.match(result.admitted[0].missionInput.worktreePath.replace(/\\/g, '/'), /stephan-os-worktrees\/critical-1-elastic-goal$/);
});

test('holds unscoped scheduler work rather than inventing a broad mutation scope', () => {
  const result = planElasticGoalMissionAdmissions(scheduler([goal(7, [])]), []);
  assert.equal(result.ok, true);
  assert.equal(result.admitted.length, 0);
  assert.deepEqual(result.held.map(({ reason }) => reason), ['RESOURCE_SCOPE_REQUIRED']);
});

test('admits scheduler-proven repository-wide scope as one conservative mission scope', () => {
  const goals = [goal(8, ['repo:cheekyfellastef/stephan-os'], { repository: REPOSITORY })];
  const result = planElasticGoalMissionAdmissions(scheduler(goals), [], {
    env: { USERPROFILE: 'C:\\Users\\Operator' },
    repoRoot: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os',
  });
  assert.equal(result.ok, true);
  assert.equal(result.admitted.length, 1);
  assert.equal(result.admitted[0].missionInput.repository, REPOSITORY);
  assert.deepEqual(result.admitted[0].missionInput.allowedFiles, ['**']);
  assert.deepEqual(result.admitted[0].resourceIds, ['repo:cheekyfellastef/stephan-os']);
});

test('reuses an existing goal mission instead of creating a duplicate', () => {
  const goals = [goal(11, ['repo:cheekyfellastef/stephan-os:path:shared/agents/eleven.mjs'])];
  const existing = {
    missionId: 'critical-11-elastic-goal',
    currentPhase: 'CREATE_WORKTREE',
    dispatch: { status: 'pending' },
  };
  const result = planElasticGoalMissionAdmissions(scheduler(goals), [existing]);
  assert.equal(result.admitted.length, 1);
  assert.equal(result.admitted[0].existing, true);
  assert.equal(result.admitted[0].mission, existing);
});

test('refills from the ready portfolio when the scheduler-selected mission is terminal', () => {
  const repoScope = ['repo:cheekyfellastef/stephan-os'];
  const selected = goal(1290, repoScope, { repository: REPOSITORY });
  const next = goal(1291, repoScope, { repository: REPOSITORY });
  const input = scheduler([selected, next], {
    elasticCapacity: {
      status: 'RUNNING',
      desiredWidth: 2,
      remainingAdmissionSlots: 2,
    },
    parallelCandidateDetails: [{
      candidateId: '#1290',
      issue: 1290,
      route: selected.route,
      resourceIds: selected.resourceIds,
    }],
  });
  const terminal = {
    missionId: 'critical-1290-elastic-goal',
    currentPhase: 'CANCELLED',
    dispatch: { status: 'running' },
  };
  const result = planElasticGoalMissionAdmissions(input, [terminal]);

  assert.equal(result.ok, true);
  assert.equal(result.compatibilityEnrichmentUsed, true);
  assert.deepEqual(result.admitted.map(({ issueNumber }) => issueNumber), [1291]);
  assert.equal(result.held.some(({ issueNumber, reason }) => (
    issueNumber === 1290
    && reason === 'EXISTING_GOAL_MISSION_TERMINAL_AWAITING_GOAL_RECONCILIATION'
  )), true);
});

test('refills every admission slot left by terminal projected candidates', () => {
  const first = goal(1290, ['repo:cheekyfellastef/stephan-os:path:shared/agents/one.mjs'], { repository: REPOSITORY });
  const second = goal(1291, ['repo:cheekyfellastef/stephan-os:path:shared/agents/two.mjs'], { repository: REPOSITORY });
  const third = goal(1371, ['repo:cheekyfellastef/stephan-os:path:apps/three/index.html'], { repository: REPOSITORY });
  const input = scheduler([first, second, third], {
    elasticCapacity: {
      status: 'RUNNING',
      desiredWidth: 2,
      remainingAdmissionSlots: 2,
    },
    parallelCandidateDetails: [
      {
        candidateId: '#1290',
        issue: 1290,
        route: first.route,
        resourceIds: first.resourceIds,
      },
      {
        candidateId: '#1291',
        issue: 1291,
        route: second.route,
        resourceIds: second.resourceIds,
      },
    ],
  });
  const terminal = {
    missionId: 'critical-1290-elastic-goal',
    currentPhase: 'CANCELLED',
    dispatch: { status: 'running' },
  };
  const result = planElasticGoalMissionAdmissions(input, [terminal]);

  assert.equal(result.ok, true);
  assert.equal(result.compatibilityEnrichmentUsed, true);
  assert.deepEqual(result.admitted.map(({ issueNumber }) => issueNumber), [1291, 1371]);
});

test('refills scheduler capacity when a projected elastic mission is blocked and sidelined', () => {
  const blockedGoal = goal(1290, ['repo:cheekyfellastef/stephan-os:path:shared/agents/blocked.mjs'], { repository: REPOSITORY });
  const nextGoal = goal(1291, ['repo:cheekyfellastef/stephan-os:path:shared/agents/next.mjs'], { repository: REPOSITORY });
  const input = scheduler([blockedGoal, nextGoal], {
    elasticCapacity: {
      status: 'RUNNING',
      desiredWidth: 1,
      remainingAdmissionSlots: 1,
    },
    parallelCandidateDetails: [{
      candidateId: '#1290',
      issue: 1290,
      route: blockedGoal.route,
      resourceIds: blockedGoal.resourceIds,
    }],
  });
  const blocked = {
    missionId: 'critical-1290-elastic-goal',
    currentPhase: 'BLOCKED',
    dispatch: { status: 'failed' },
  };
  const result = planElasticGoalMissionAdmissions(input, [blocked]);

  assert.equal(result.ok, true);
  assert.equal(result.compatibilityEnrichmentUsed, true);
  assert.deepEqual(result.admitted.map(({ issueNumber }) => issueNumber), [1291]);
  assert.equal(result.held.some(({ issueNumber, reason }) => (
    issueNumber === 1290
    && reason === 'EXISTING_GOAL_MISSION_BLOCKED_SIDELINED'
  )), true);
});

test('blocked elastic missions remain visible but do not occupy active or selected build capacity', async () => {
  const blockedGoal = goal(61, ['repo:cheekyfellastef/stephan-os:path:shared/agents/blocked-61.mjs']);
  const nextGoal = goal(62, ['repo:cheekyfellastef/stephan-os:path:shared/agents/next-62.mjs']);
  const records = [{
    missionId: 'critical-61-elastic-goal',
    currentPhase: 'BLOCKED',
    dispatch: { status: 'failed' },
  }];
  const result = await ensureElasticGoalMissions({
    scheduler: scheduler([blockedGoal, nextGoal], {
      elasticCapacity: {
        status: 'RUNNING',
        desiredWidth: 1,
        remainingAdmissionSlots: 1,
      },
      parallelCandidateDetails: [{
        candidateId: '#61',
        issue: 61,
        route: blockedGoal.route,
        resourceIds: blockedGoal.resourceIds,
      }],
    }),
  }, {
    testOnly: true,
    env: { USERPROFILE: 'C:\\Users\\Operator' },
    repoRoot: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os',
    orchestratorRoot: 'C:\\orchestrator',
    snapshotRoot: 'C:\\snapshots',
    dependencies: {
      listMissionRecords: async () => [...records],
      createMissionRecord: async (input) => {
        const state = {
          ...input,
          revision: 0,
          currentPhase: 'CREATE_WORKTREE',
          dispatch: { status: 'pending' },
          git: { branch: input.branch, worktreePath: input.worktreePath },
        };
        records.push(state);
        return { state };
      },
    },
  });

  assert.equal(result.createdMissionCount, 1);
  assert.deepEqual(result.activeMissions.map(({ missionId }) => missionId), ['critical-62-elastic-goal']);
  assert.equal(result.selectedMission.missionId, 'critical-62-elastic-goal');
  assert.equal(result.elasticMissions.some(({ missionId }) => missionId === 'critical-61-elastic-goal'), true);
  assert.equal(result.held.some(({ issueNumber, reason }) => (
    issueNumber === 61
    && reason === 'EXISTING_GOAL_MISSION_BLOCKED_SIDELINED'
  )), true);
});

test('preserves declared repository casing when resource scope names the same repository case-insensitively', () => {
  const goals = [goal(19, ['repo:cheekyfellastef/stephan-os:path:shared/agents/nineteen.mjs'], {
    repository: REPOSITORY,
  })];
  const result = planElasticGoalMissionAdmissions(scheduler(goals), [], {
    env: { USERPROFILE: 'C:\\Users\\Operator' },
    repoRoot: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os',
  });
  assert.equal(result.ok, true);
  assert.equal(result.admitted.length, 1);
  assert.equal(result.admitted[0].missionInput.repository, REPOSITORY);
});

test('preserves case-sensitive mutation paths from the canonical goal record while conflict identity stays normalized', () => {
  const issue = 20;
  const schedulerScope = ['repo:cheekyfellastef/stephan-os:path:shared/agents/platformstatusproofflow.mjs'];
  const result = planElasticGoalMissionAdmissions(scheduler([
    goal(issue, schedulerScope, { repository: REPOSITORY }),
  ]), [], {
    env: { USERPROFILE: 'C:\\Users\\Operator' },
    repoRoot: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os',
    goalRecords: [{
      goalId: `goal-${issue}`,
      issueNumber: issue,
      repository: REPOSITORY,
      resourceIds: ['repo:cheekyfellastef/stephan-os:path:shared/agents/platformStatusProofFlow.mjs'],
    }],
  });
  assert.equal(result.ok, true);
  assert.equal(result.admitted.length, 1);
  assert.deepEqual(result.admitted[0].resourceIds, schedulerScope);
  assert.deepEqual(result.admitted[0].missionInput.allowedFiles, [
    'shared/agents/platformStatusProofFlow.mjs',
    'shared/agents/platformStatusProofFlow.mjs/**',
  ]);
});

test('rehydrates scheduler resource scope from the same durable goal record when the compatibility projection omitted it', () => {
  const issue = 17;
  const projected = goal(issue, []);
  const compatibilityScheduler = scheduler([projected], {
    parallelCandidateDetails: [],
  });
  const result = planElasticGoalMissionAdmissions(compatibilityScheduler, [], {
    goalRecords: [{
      schemaVersion: 'shared-agent-workspace-record.v1',
      kind: 'stephanos.shared_workspace.goal',
      goalId: `goal-${issue}`,
      issueNumber: issue,
      repository: REPOSITORY,
      resourceIds: ['repo:cheekyfellastef/stephan-os:path:shared/agents/seventeen.mjs'],
    }],
  });
  assert.equal(result.ok, true);
  assert.equal(result.compatibilityEnrichmentUsed, true);
  assert.equal(result.admitted.length, 1);
  assert.deepEqual(result.admitted[0].resourceIds, [
    'repo:cheekyfellastef/stephan-os:path:shared/agents/seventeen.mjs',
  ]);
});

test('creates all five admitted missions in one controller admission pass', async () => {
  const goals = Array.from({ length: 5 }, (_, index) => goal(index + 21, [
    `repo:cheekyfellastef/stephan-os:path:shared/agents/elastic-${index + 21}.mjs`,
  ]));
  const records = [];
  const result = await ensureElasticGoalMissions({ scheduler: scheduler(goals) }, {
    testOnly: true,
    env: { USERPROFILE: 'C:\\Users\\Operator' },
    repoRoot: 'C:\\Users\\Operator\\Documents\\GitHub\\stephan-os',
    orchestratorRoot: 'C:\\orchestrator',
    snapshotRoot: 'C:\\snapshots',
    dependencies: {
      listMissionRecords: async () => [...records],
      createMissionRecord: async (input) => {
        const state = {
          ...input,
          revision: 0,
          currentPhase: 'CREATE_WORKTREE',
          dispatch: { status: 'pending' },
          git: { branch: input.branch, worktreePath: input.worktreePath },
        };
        records.push(state);
        return { state };
      },
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.createdMissionCount, 5);
  assert.equal(result.runnableMissions.length, 5);
  assert.equal(result.activeMissions.length, 5);
  assert.equal(records.length, 5);
  assert.ok(records.every(({ branch }) => branch.startsWith('openclaw/elastic-goal-')));
  assert.ok(records.every(({ worktreePath }) => /stephan-os-worktrees/i.test(worktreePath)));
});

test('already-running elastic handoffs occupy capacity without creating a duplicate legacy slot', async () => {
  const goals = [goal(31, ['repo:cheekyfellastef/stephan-os:path:shared/agents/thirty-one.mjs'])];
  const records = [{
    missionId: 'critical-31-elastic-goal',
    currentPhase: 'AGENT_IMPLEMENTATION',
    dispatch: { status: 'running' },
  }];
  const result = await ensureElasticGoalMissions({ scheduler: scheduler(goals) }, {
    testOnly: true,
    dependencies: {
      listMissionRecords: async () => [...records],
      createMissionRecord: async () => { throw new Error('duplicate create'); },
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.createdMissionCount, 0);
  assert.equal(result.runnableMissions.length, 0);
  assert.equal(result.activeMissions.length, 1);
  assert.equal(result.selectedMission.missionId, 'critical-31-elastic-goal');
  assert.equal(result.classification, 'ELASTIC_GOAL_MISSIONS_OCCUPIED');
});


test('operator-contained goal is held before mission creation while unrelated candidates remain admissible', () => {
  const goals = [
    goal(41, ['repo:cheekyfellastef/stephan-os:path:docs/contained.md']),
    goal(42, ['repo:cheekyfellastef/stephan-os:path:docs/unrelated.md']),
  ];
  const result = planElasticGoalMissionAdmissions(scheduler(goals), [], {
    goalRecords: [
      {
        goalId: 'goal-41',
        issueNumber: 41,
        resourceIds: goals[0].resourceIds,
        operatorLaneContainment: { active: true, action: 'STOP' },
      },
      {
        goalId: 'goal-42',
        issueNumber: 42,
        resourceIds: goals[1].resourceIds,
      },
    ],
  });

  assert.deepEqual(result.admitted.map(({ issueNumber }) => issueNumber), [42]);
  assert.deepEqual(result.held.map(({ issueNumber, reason }) => ({ issueNumber, reason })), [
    { issueNumber: 41, reason: 'OPERATOR_LANE_CONTAINED' },
  ]);
});

test('operator containment removes an already-created mission from runnable and selected capacity', async () => {
  const goals = [goal(51, ['repo:cheekyfellastef/stephan-os:path:docs/fifty-one.md'])];
  const records = [{
    missionId: 'critical-51-elastic-goal',
    currentPhase: 'AGENT_IMPLEMENTATION',
    dispatch: { status: 'pending' },
  }];
  const result = await ensureElasticGoalMissions({
    scheduler: scheduler(goals),
    goalRecords: [{
      goalId: 'goal-51',
      issueNumber: 51,
      resourceIds: goals[0].resourceIds,
      operatorLaneContainment: { active: true, action: 'STOP' },
    }],
  }, {
    testOnly: true,
    dependencies: {
      listMissionRecords: async () => [...records],
      createMissionRecord: async () => { throw new Error('contained mission must not create'); },
    },
  });

  assert.equal(result.createdMissionCount, 0);
  assert.equal(result.runnableMissions.length, 0);
  assert.equal(result.activeMissions.length, 0);
  assert.equal(result.selectedMission, null);
  assert.ok(result.held.some(({ issueNumber, reason }) => issueNumber === 51 && reason === 'OPERATOR_LANE_CONTAINED'));
});

test('unintegrated source scopes reserve paths without occupying unrelated builder slots', () => {
  const path = 'shared/runtime/goalConveyorFleetCareSeedV1.mjs';
  const overlap = goal(3034, ['repo:cheekyfellastef/stephan-os:path:' + path]);
  const disjoint = goal(4001, ['repo:cheekyfellastef/stephan-os:path:shared/agents/functionalRepair.mjs']);
  const retained = { missionId: 'critical-3031-elastic-goal', currentPhase: 'AWAITING_OPERATOR_APPROVAL',
    repository: REPOSITORY, git: { branch: 'openclaw/elastic-goal-3031' },
    allowedFiles: [path, path + '/**'], pullRequest: { number: 3224, headSha: 'a'.repeat(40) },
    sourcePublication: { artifactSha256: 'b'.repeat(64) }, dispatch: { status: 'complete' } };
  const before = JSON.stringify(retained);
  const result = planElasticGoalMissionAdmissions(scheduler([overlap, disjoint]), [retained]);
  assert.deepEqual(result.admitted.map(x => x.issueNumber), [4001]);
  assert.ok(result.held.some(x => x.issueNumber === 3034 && x.reason === 'RETAINED_SOURCE_SCOPE_RESERVED'));
  assert.equal(JSON.stringify(retained), before);
});

test('a parked source artifact keeps its exact scope reserved while unrelated scope remains admissible', () => {
  const heldPath = 'shared/runtime/fullSovereigntySeedV1.mjs';
  const goals = [goal(4002, ['repo:cheekyfellastef/stephan-os:path:' + heldPath]),
    goal(4003, ['repo:cheekyfellastef/stephan-os:path:shared/agents/otherRepair.mjs'])];
  const retained = { missionId: 'critical-3030-elastic-goal', currentPhase: 'BLOCKED',
    repository: REPOSITORY, git: { branch: 'openclaw/elastic-goal-3030' },
    allowedFiles: [heldPath, heldPath + '/**'], sourcePublication: { artifactSha256: 'c'.repeat(64) },
    dispatch: { status: 'complete' } };
  const result = planElasticGoalMissionAdmissions(scheduler(goals), [retained]);
  assert.deepEqual(result.admitted.map(x => x.issueNumber), [4003]);
});

test('projected candidates retain source exclusion even when the portfolio omits their row', () => {
  const path = 'shared/agents/retained.mjs';
  const input = scheduler([goal(4010, ['repo:cheekyfellastef/stephan-os:path:' + path])]);
  input.portfolio = [];
  const owner = { missionId: 'critical-3031-elastic-goal', repository: REPOSITORY,
    currentPhase: 'AWAITING_OPERATOR_APPROVAL', allowedFiles: [path],
    pullRequest: { number: 3224, headSha: 'a'.repeat(40) } };
  assert.equal(planElasticGoalMissionAdmissions(input, [owner]).admitted.length, 0);
});

test('malformed retained scope holds its own repository while the original owner remains eligible', () => {
  const owner = { missionId: 'critical-3031-elastic-goal', repository: REPOSITORY,
    currentPhase: 'REPAIR_REQUIRED', allowedFiles: ['../outside'],
    pullRequest: { number: 3224, headSha: 'a'.repeat(40) }, dispatch: { status: 'pending' } };
  const input = scheduler([goal(4011, ['repo:cheekyfellastef/stephan-os:path:shared/agents/x.mjs']),
    goal(4012, ['repo:other/project:path:shared/agents/x.mjs'])]);
  const result = planElasticGoalMissionAdmissions(input, [owner]);
  assert.deepEqual(result.admitted.map(x => x.issueNumber), [4012]);
  assert.equal(result.runnableMissions.some(x => x.missionId === owner.missionId), true);
});

test('retained scope exclusion transfers across parent paths, casing, repository width and foreign repositories', async t => {
  for (const [name,ownerPath,targetResource,expected] of [
    ['child path','shared/runtime','repo:cheekyfellastef/stephan-os:path:shared/runtime/x.mjs',false],
    ['parent path','shared/runtime/x.mjs','repo:cheekyfellastef/stephan-os:path:shared',false],
    ['case identity','shared/runtime/X.mjs','repo:cheekyfellastef/stephan-os:path:SHARED/runtime/x.mjs',false],
    ['repository scope','shared/runtime/x.mjs','repo:cheekyfellastef/stephan-os',false],
    ['different repository','shared/runtime/x.mjs','repo:other/project:path:shared/runtime/x.mjs',true],
  ]) await t.test(name, () => {
    const owner={missionId:'critical-3031-elastic-goal',repository:REPOSITORY,currentPhase:'AWAITING_OPERATOR_APPROVAL',
      allowedFiles:[ownerPath,ownerPath+'/**'],pullRequest:{number:3224,headSha:'a'.repeat(40)}};
    const result=planElasticGoalMissionAdmissions(scheduler([goal(4004,[targetResource])]),[owner]);
    assert.equal(result.admitted.length,expected?1:0);
    assert.equal(result.mergeAuthority,false);
  });
});

test('completed or cancelled source missions do not invent permanent scope reservations', () => {
  for (const currentPhase of ['COMPLETE','CANCELLED']) {
    const owner={missionId:'critical-3031-elastic-goal',repository:REPOSITORY,currentPhase,
      allowedFiles:['shared/agents/x.mjs'],pullRequest:{number:3224,headSha:'a'.repeat(40)}};
    const result=planElasticGoalMissionAdmissions(scheduler([goal(4005,['repo:cheekyfellastef/stephan-os:path:shared/agents/x.mjs'])]),[owner]);
    assert.equal(result.admitted.length,1);
  }
});

test('existing pending source and raced reservations are checked again before selection without changing claims', async () => {
  const target='shared/runtime/goalConveyorFleetCareSeedV1.mjs';
  const owner={missionId:'critical-3031-elastic-goal',repository:REPOSITORY,currentPhase:'AWAITING_OPERATOR_APPROVAL',
    allowedFiles:[target],pullRequest:{number:3224,headSha:'a'.repeat(40)},dispatch:{status:'complete'}};
  for (const race of [false,true]) {
    const pending={missionId:'critical-4006-elastic-goal',repository:REPOSITORY,currentPhase:'AGENT_IMPLEMENTATION',
      allowedFiles:[target,target+'/**'],git:{branch:'openclaw/elastic-goal-4006'},dispatch:{status:'pending'}};
    const before=JSON.stringify([owner,pending]);
    let reads=0,creates=0;
    const result=await ensureElasticGoalMissions({scheduler:scheduler([goal(4006,['repo:cheekyfellastef/stephan-os:path:'+target])])},{
      testOnly:true,env:{},dependencies:{
        listMissionRecords:async()=>++reads===1&&race?[pending]:[owner,pending],
        createMissionRecord:async()=>{creates++;throw Error('must not create a replacement');},
      }});
    assert.equal(result.selectedMission,null);
    assert.equal(result.runnableMissions.some(s=>s.missionId===pending.missionId),false);
    assert.equal(creates,0);
    assert.equal(JSON.stringify([owner,pending]),before);
    assert.ok(result.held.some(h=>h.issueNumber===4006&&h.reason==='RETAINED_SOURCE_SCOPE_RESERVED'));
  }
});

test('retained overlap does not stop an existing read-only verification or already running claim', async () => {
  const target='shared/agents/x.mjs';
  for (const [phase,status] of [['VERIFYING','complete'],['AGENT_IMPLEMENTATION','running']]) {
    const owner={missionId:'critical-3031-elastic-goal',repository:REPOSITORY,currentPhase:'AWAITING_OPERATOR_APPROVAL',
      allowedFiles:[target],pullRequest:{number:3224,headSha:'a'.repeat(40)}};
    const existing={missionId:'critical-4007-elastic-goal',repository:REPOSITORY,currentPhase:phase,
      allowedFiles:[target],git:{branch:'openclaw/elastic-goal-4007'},dispatch:{status}};
    const result=await ensureElasticGoalMissions({scheduler:scheduler([goal(4007,['repo:cheekyfellastef/stephan-os:path:'+target])])},
      {testOnly:true,env:{},dependencies:{listMissionRecords:async()=>[owner,existing]}});
    assert.equal(result.activeMissions.some(s=>s.missionId===existing.missionId),true);
    assert.equal(result.selectedMission?.missionId,existing.missionId);
    assert.equal(existing.dispatch.status,status);
  }
});

test('occupied source dispatch neither consumes a new candidate nor cedes its reserved scope', () => {
  const scope = 'repo:cheekyfellastef/stephan-os:path:docs/owned.md';
  const occupied = { missionId: 'critical-1574-elastic-goal', revision: 6, repository: REPOSITORY,
    currentPhase: 'AGENT_IMPLEMENTATION', dispatch: { adapter: 'foundry-forge', status: 'running' },
    allowedFiles: ['docs/owned.md'], continuity: { parkingStatus: 'ACTIVE' } };
  const incumbent = goal(1574, [scope]);
  const overlap = goal(2315, [scope]);
  const disjoint = goal(2314, ['repo:cheekyfellastef/stephan-os:path:docs/disjoint.md']);
  const before = JSON.stringify(occupied);
  const result = planElasticGoalMissionAdmissions(scheduler([incumbent, overlap, disjoint], {
    activeGoals: [1574],
    elasticCapacity: { status: 'RUNNING', desiredWidth: 2, remainingAdmissionSlots: 1 },
    parallelCandidateDetails: [{ issue: 1574, resourceIds: [scope] }],
  }), [occupied]);
  assert.deepEqual(result.admitted.map(a => a.issueNumber), [2314]);
  assert.ok(result.held.some(h => h.issueNumber === 1574 && h.reason === 'EXISTING_GOAL_MISSION_SOURCE_DISPATCH_OCCUPIED'));
  assert.ok(result.held.some(h => h.issueNumber === 2315 && h.reason === 'RETAINED_SOURCE_SCOPE_RESERVED'));
  assert.equal(result.runnableMissions.length, 0);
  assert.equal(JSON.stringify(occupied), before);
});

test('an occupied source dispatch missing from scheduler accounting still consumes capacity', () => {
  const scope = 'repo:cheekyfellastef/stephan-os:path:docs/owned.md';
  const occupied = { missionId: 'critical-1574-elastic-goal', revision: 6, repository: REPOSITORY,
    currentPhase: 'REPAIR_REQUIRED', dispatch: { adapter: 'foundry-forge', status: 'running' },
    allowedFiles: ['docs/owned.md'], continuity: { parkingStatus: 'ACTIVE' } };
  const disjoint = goal(2314, ['repo:cheekyfellastef/stephan-os:path:docs/disjoint.md']);
  const blocked = planElasticGoalMissionAdmissions(scheduler([disjoint], {
    elasticCapacity: { status: 'RUNNING', desiredWidth: 1, remainingAdmissionSlots: 1 },
  }), [occupied]);
  assert.deepEqual(blocked.admitted, []);
  assert.equal(blocked.remainingAdmissionSlots, 0);
  assert.ok(blocked.held.some(h => h.issueNumber === 2314 && h.reason === 'SOURCE_DISPATCH_CAPACITY_OCCUPIED'));
  const allowed = planElasticGoalMissionAdmissions(scheduler([disjoint], {
    elasticCapacity: { status: 'RUNNING', desiredWidth: 2, remainingAdmissionSlots: 2 },
  }), [occupied]);
  assert.deepEqual(allowed.admitted.map(a => a.issueNumber), [2314]);
  assert.equal(allowed.remainingAdmissionSlots, 1);
});

test('unverifiable running source scope holds new and pending source work but not existing verification', () => {
  const occupied = { missionId: 'critical-1574-elastic-goal', revision: 6, currentPhase: 'AGENT_IMPLEMENTATION',
    dispatch: { adapter: 'foundry-forge', status: 'running' }, continuity: { parkingStatus: 'ACTIVE' } };
  const pending = { missionId: 'critical-2315-elastic-goal', currentPhase: 'AGENT_IMPLEMENTATION',
    dispatch: { status: 'pending' }, repository: REPOSITORY, allowedFiles: ['docs/pending.md'] };
  const verify = { missionId: 'critical-2316-elastic-goal', currentPhase: 'VERIFYING',
    dispatch: { status: 'complete' }, repository: REPOSITORY, allowedFiles: ['docs/verified.md'] };
  const goals = [goal(2314, ['repo:cheekyfellastef/stephan-os:path:docs/new.md']),
    goal(2315, ['repo:cheekyfellastef/stephan-os:path:docs/pending.md']),
    goal(2316, ['repo:cheekyfellastef/stephan-os:path:docs/verified.md'])];
  const result = planElasticGoalMissionAdmissions(scheduler(goals), [occupied, pending, verify]);
  assert.deepEqual(result.admitted.map(a => a.issueNumber), [2316]);
  assert.deepEqual(result.runnableMissions.map(a => a.missionId), [verify.missionId]);
  for (const issue of [2314, 2315]) {
    assert.ok(result.held.some(h => h.issueNumber === issue && h.reason === 'RUNNING_SOURCE_SCOPE_UNPROVEN'));
  }
  assert.equal(occupied.dispatch.status, 'running');
});

test('projected candidates without portfolio rows cannot borrow an occupied source scope', () => {
  const scope = 'repo:cheekyfellastef/stephan-os:path:docs/owned.md';
  const occupied = { missionId: 'critical-1574-elastic-goal', revision: 6, repository: REPOSITORY,
    currentPhase: 'AGENT_IMPLEMENTATION', dispatch: { adapter: 'foundry-forge', status: 'running' },
    allowedFiles: ['docs/owned.md'], continuity: { parkingStatus: 'ACTIVE' } };
  const pending = { missionId: 'critical-2315-elastic-goal', repository: REPOSITORY,
    currentPhase: 'AGENT_IMPLEMENTATION', dispatch: { status: 'pending' }, allowedFiles: ['docs/owned.md'] };
  const disjoint = goal(2314, ['repo:cheekyfellastef/stephan-os:path:docs/disjoint.md']);
  const result = planElasticGoalMissionAdmissions(scheduler([disjoint], {
    activeGoals: [1574],
    parallelCandidateDetails: [{ issue: 2315, resourceIds: [scope] }, { issue: 2317, resourceIds: [scope] }],
    elasticCapacity: { status: 'RUNNING', desiredWidth: 2, remainingAdmissionSlots: 1 },
  }), [occupied, pending]);
  assert.deepEqual(result.admitted.map(a => a.issueNumber), [2314]);
  assert.equal(result.runnableMissions.length, 0);
  for (const issue of [2315, 2317]) {
    assert.ok(result.held.some(h => h.issueNumber === issue && h.reason === 'RETAINED_SOURCE_SCOPE_RESERVED'));
  }
});

test('missing running allowed files reserve known repository rather than mutable goal scope', () => {
  const mutable = 'repo:cheekyfellastef/stephan-os:path:docs/mutable-mirror.md';
  const occupied = { missionId: 'critical-1574-elastic-goal', revision: 6, repository: REPOSITORY,
    currentPhase: 'AGENT_IMPLEMENTATION', dispatch: { adapter: 'foundry-forge', status: 'running' } };
  const targets = [goal(2314, ['repo:cheekyfellastef/stephan-os:path:docs/nonoverlap-under-fake-mirror.md']),
    goal(2315, ['repo:other/project:path:docs/disjoint.md'])];
  const result = planElasticGoalMissionAdmissions(scheduler(targets), [occupied], {
    goalRecords: [{ issueNumber: 1574, repository: REPOSITORY, resourceIds: [mutable] }],
  });
  assert.deepEqual(result.admitted.map(a => a.issueNumber), [2315]);
  assert.ok(result.held.some(h => h.issueNumber === 2314 && h.reason === 'RETAINED_SOURCE_SCOPE_RESERVED'));
});

test('final candidate scope is checked even when preflight lacks mirrored resources', () => {
  const scope = 'repo:cheekyfellastef/stephan-os:path:docs/owned.md';
  const occupied = { missionId: 'critical-1574-elastic-goal', revision: 6, repository: REPOSITORY,
    currentPhase: 'AGENT_IMPLEMENTATION', dispatch: { adapter: 'foundry-forge', status: 'running' },
    allowedFiles: ['docs/owned.md'] };
  const overlap = goal(2314, [scope]);
  const result = planElasticGoalMissionAdmissions(scheduler([overlap]), [occupied], {
    goalRecords: [{ issueNumber: 2314, repository: REPOSITORY, resourceIds: [] }],
  });
  assert.deepEqual(result.admitted, []);
  assert.ok(result.held.some(h => h.issueNumber === 2314 && h.reason === 'RETAINED_SOURCE_SCOPE_RESERVED'));
});
