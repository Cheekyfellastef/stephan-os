import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { refreshForgeLifeboatCapacity } from '../stephanos-server/services/forgeLifeboatCapacityService.js';

import { runBattleBridgeCapacityObservationHeartbeat, runBattleBridgeGoalDiscoveryHeartbeat as runActualHeartbeat } from './battle-bridge-goal-discovery-heartbeat.mjs';
const runBattleBridgeGoalDiscoveryHeartbeat = options => runActualHeartbeat({ readWorkerHeartbeatAgeMs: () => 0, ...options });

const CAPACITY_HEAD = 'a'.repeat(40);
const capacityEvidence = () => ({ capacityObservationAllowed: true, observationOnly: true,
  workAuthorized: false, sourceHead: CAPACITY_HEAD, pid: 123,
  launchIdentityId: 'b'.repeat(64), workerStartedAtUtc: '2026-11-17T17:00:00Z' });

test('closed capacity phase invokes only the existing Forge producer and retains a governor hold', async () => {
  const calls = [];
  const forbidden = () => assert.fail('capacity phase reached an execution capability');
  const result = await runBattleBridgeCapacityObservationHeartbeat({ expectedSourceHead: CAPACITY_HEAD,
    readWorkerObservation: async options => { assert.equal(options.expectedSourceHead, CAPACITY_HEAD); calls.push('observe'); return capacityEvidence(); },
    refreshLifeboatCapacity: async options => {
      calls.push('forge'); assert.ok(options.probeTimeoutMs > 0 && options.probeTimeoutMs <= 28000);
      return { ok: false, available: false, reason: 'FORGE_LIFEBOAT_RESOURCE_GOVERNOR_HOLD' };
    },
    refreshGithubLifeboat: forbidden, refreshGithubLifeboatClaimAck: forbidden,
    refreshCommanderCapacity: forbidden, refreshSovereignCapacity: forbidden,
    refreshOpenClawCapacity: forbidden, conveyor: forbidden, buildClaimedGoal: forbidden,
  });
  assert.deepEqual(calls, ['observe', 'forge', 'observe']);
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'FORGE_LIFEBOAT_RESOURCE_GOVERNOR_HOLD');
  assert.equal(result.admissionAttempted, false);
  assert.equal(result.sourceBuildAttempted, false);
  assert.equal(result.idleProven, false);
  assert.equal(result.physicalExclusionGranted, false);
  assert.equal(result.workAuthorized, false);
});

async function simulatedColdCapacityProbe(t, {
  preflightMs = 1000, sourceMs = 500, coldProbeMs = 15000, afterProbeState = '',
} = {}) {
  const root = await mkdtemp(join(tmpdir(), 'capacity-cold-probe-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const paths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
  const governorPath = join(paths.workspaceRoot, 'vr', 'vr-resource-governor-current.json');
  await mkdir(join(paths.workspaceRoot, 'vr'), { recursive: true });
  const governor = { schemaVersion: 'stephanos.vr-resource-governor.v1', governorVersion: 3,
    updatedAtUtc: new Date().toISOString(), phase: 'NORMAL', active: false,
    flatGameActive: false, airLinkActive: false, realAirLinkActive: false,
    virtualAirLinkTestActive: false, prepareLeaseActive: false,
    nativeProbeCustodyHeld: false, dependencyObservationKnown: true,
    localModelAllowed: true, heavyModelAllowed: true, evictionHealthy: true };
  await writeFile(governorPath, JSON.stringify(governor));

  let clock = 0, observations = 0, activeTimer = null;
  const timeouts = [], observationBudgets = [], proofs = [], publications = [];
  // Exercise the actual producer and AbortController boundary without sleeping
  // or contacting Ollama. Only the probe's elapsed time and HTTP response are fixtures.
  t.mock.method(globalThis, 'setTimeout', (callback, timeoutMs) => {
    assert.equal(activeTimer, null);
    timeouts.push(timeoutMs);
    activeTimer = { callback, deadline: clock + timeoutMs };
    return activeTimer;
  });
  t.mock.method(globalThis, 'clearTimeout', timer => {
    assert.equal(timer, activeTimer);
    activeTimer = null;
  });
  const result = await runBattleBridgeCapacityObservationHeartbeat({ paths,
    expectedSourceHead: CAPACITY_HEAD, budgetMs: 60000, nowMs: () => clock,
    readWorkerObservation: async options => {
      observationBudgets.push(options.remainingMs());
      observations++;
      clock += observations === 1 ? preflightMs : 500;
      return { ...capacityEvidence(), ...(observations > 1 && afterProbeState === 'identity' ? { pid: 124 } : {}) };
    },
    refreshLifeboatCapacity: options => refreshForgeLifeboatCapacity({ ...options,
      readSourceHead: async () => { await Promise.resolve(); clock += sourceMs; return CAPACITY_HEAD; },
      fetchImpl: async (_url, request) => {
        assert.equal(request.signal.aborted, false);
        assert.ok(activeTimer);
        if (clock + coldProbeMs >= activeTimer.deadline) {
          clock = activeTimer.deadline;
          activeTimer.callback();
          assert.equal(request.signal.aborted, true);
          const error = new Error('simulated cold probe exceeded its allocated deadline');
          error.name = 'AbortError';
          throw error;
        }
        await Promise.resolve();
        clock += coldProbeMs;
        if (afterProbeState === 'custody') {
          await writeFile(governorPath, JSON.stringify({ ...governor, nativeProbeCustodyHeld: true }));
        }
        return { ok: true, text: async () => JSON.stringify({ done: true, response: 'LANE6_READY' }) };
      },
      readQueue: async () => [],
      writeProof: async proof => { proofs.push(proof); return { ok: true }; },
      publishCapacity: async observation => {
        publications.push(observation);
        return { finalVerdict: 'GITHUB_CONTINUITY_CAPACITY_PUBLISHED' };
      },
    }),
  });
  assert.equal(activeTimer, null, 'the actual probe clears its timeout after completion or abort');
  for (const flag of ['admissionAttempted', 'sourceBuildAttempted', 'idleProven',
    'physicalExclusionGranted', 'workAuthorized', 'mergeAuthority', 'runtimeMutationAuthority']) {
    assert.equal(result[flag], false, flag);
  }
  return { result, clock, observations, timeouts, observationBudgets, proofs, publications };
}

test('simulated cold capacity POST can outlast ten seconds inside the unchanged thirty-second stage', async t => {
  const observed = await simulatedColdCapacityProbe(t);
  assert.equal(observed.result.ok, true);
  assert.equal(observed.result.finalVerdict, 'CAPACITY_OBSERVATION_COMPLETE');
  assert.equal(observed.result.sourceHead, CAPACITY_HEAD);
  assert.equal(observed.result.workerObservationProven, true);
  assert.deepEqual(observed.timeouts, [26500], 'source/preflight time and both reserves reduce the actual POST deadline');
  assert.deepEqual(observed.observationBudgets, [29000, 12500]);
  assert.equal(observed.clock, 17000);
  assert.equal(observed.proofs.length, 1);
  assert.equal(observed.publications.length, 1);
  assert.ok(30000 - observed.clock >= 1000, 'the caller cannot expand the stage or spend the wrapper cleanup reserve');
});

test('longer capacity observation preserves shrinking deadlines, native custody and final launch identity', async t => {
  await t.test('slow preflight reduces the POST allocation below ten seconds', async t => {
    const observed = await simulatedColdCapacityProbe(t, { preflightMs: 19000, sourceMs: 1500, coldProbeMs: 4000 });
    assert.equal(observed.result.ok, true);
    assert.deepEqual(observed.timeouts, [7500]);
    assert.equal(observed.clock, 25000);
  });
  await t.test('expiry aborts the real probe and prevents proof or capacity publication', async t => {
    const observed = await simulatedColdCapacityProbe(t, { coldProbeMs: 30000 });
    assert.equal(observed.result.ok, false);
    assert.equal(observed.result.blocker, 'FORGE_LIFEBOAT_CAPACITY_BUDGET_EXHAUSTED');
    assert.equal(observed.result.capacityObservationProven, false);
    assert.equal(observed.proofs.length, 0);
    assert.equal(observed.publications.length, 0);
    assert.ok(30000 - observed.clock >= 1000);
  });
  await t.test('a native custody hold appearing during the probe prevents READY publication', async t => {
    const observed = await simulatedColdCapacityProbe(t, { afterProbeState: 'custody' });
    assert.equal(observed.result.ok, false);
    assert.equal(observed.result.blocker, 'FORGE_LIFEBOAT_RESOURCE_GOVERNOR_HOLD');
    assert.equal(observed.result.capacityObservationProven, false);
    assert.equal(observed.publications.length, 0);
  });
  await t.test('changed worker identity retains the independent producer result but cannot complete the stage', async t => {
    const observed = await simulatedColdCapacityProbe(t, { afterProbeState: 'identity' });
    assert.equal(observed.result.ok, false);
    assert.equal(observed.result.blocker, 'CAPACITY_OBSERVATION_WORKER_CHANGED');
    assert.equal(observed.result.capacityObservationProven, false);
    assert.equal(observed.result.workerObservationProven, false);
    assert.equal(observed.result.lifeboatCapacity.available, true);
    assert.equal(observed.publications.length, 1);
  });
});

test('capacity stage checks its whole remaining budget before probe and after awaited production', async () => {
  for (const expireAt of ['identity', 'producer']) {
    let clock = 0, probes = 0;
    const result = await runBattleBridgeCapacityObservationHeartbeat({ expectedSourceHead: CAPACITY_HEAD,
      budgetMs: 5000, nowMs: () => clock,
      readWorkerObservation: async () => { if (expireAt === 'identity') clock = 5000; return capacityEvidence(); },
      refreshLifeboatCapacity: async () => { probes++; clock = 5000; return { ok: true, available: true }; },
    });
    assert.equal(result.blocker, 'CAPACITY_OBSERVATION_BUDGET_EXHAUSTED');
    assert.equal(probes, expireAt === 'identity' ? 0 : 1);
    assert.equal(result.admissionAttempted, false);
    assert.equal(result.capacityObservationProven, false);
    if (expireAt === 'producer') assert.equal(result.lifeboatCapacity.available, true,
      'an expired caller cannot erase the producer result');
  }
});

test('real Forge producer receives a reducing deadline after source await and retains time for final observation and cleanup', async t => {
  const root = await mkdtemp(join(tmpdir(), 'capacity-observation-deadline-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const paths = { repoRoot: join(root, 'repo'), workspaceRoot: join(root, 'workspace') };
  await mkdir(join(paths.workspaceRoot, 'vr'), { recursive: true });
  await writeFile(join(paths.workspaceRoot, 'vr', 'vr-resource-governor-current.json'), JSON.stringify({
    schemaVersion: 'stephanos.vr-resource-governor.v1', governorVersion: 3,
    updatedAtUtc: new Date().toISOString(), phase: 'NORMAL', active: false,
    flatGameActive: false, airLinkActive: false, realAirLinkActive: false,
    virtualAirLinkTestActive: false, prepareLeaseActive: false,
    nativeProbeCustodyHeld: false, dependencyObservationKnown: true,
    localModelAllowed: true, heavyModelAllowed: true, evictionHealthy: true,
  }));
  let clock = 0, producerCalls = 0;
  const observationBudgets = [];
  const forbidden = () => assert.fail('exhausted source observation reached a model probe or publication');
  const result = await runBattleBridgeCapacityObservationHeartbeat({ paths,
    expectedSourceHead: CAPACITY_HEAD, budgetMs: 5000, nowMs: () => clock,
    readWorkerObservation: async options => { observationBudgets.push(options.remainingMs()); return capacityEvidence(); },
    refreshLifeboatCapacity: async options => {
      producerCalls++;
      assert.equal(options.remainingMs(), 3000);
      return refreshForgeLifeboatCapacity({ ...options,
        readSourceHead: async () => { await Promise.resolve(); clock = 3990; return CAPACITY_HEAD; },
        fetchImpl: forbidden, probeLocalBuilder: undefined,
        writeProof: forbidden, publishCapacity: forbidden,
      });
    },
  });
  assert.equal(producerCalls, 1);
  assert.deepEqual(observationBudgets, [4000, 10]);
  assert.equal(result.ok, false);
  assert.equal(result.lifeboatCapacity.reason, 'FORGE_LIFEBOAT_CAPACITY_BUDGET_EXHAUSTED');
  assert.equal(result.capacityObservationProven, false);
  assert.equal(result.admissionAttempted, false);
  assert.ok(5000 - clock >= 1000, 'the stage retains wrapper/debt/cleanup time');
});

test('invalid or backward stage clocks cannot start a capacity producer', async () => {
  for (const invalid of [NaN, Infinity, -1]) {
    let clock = 0;
    const result = await runBattleBridgeCapacityObservationHeartbeat({
      expectedSourceHead: CAPACITY_HEAD, budgetMs: 5000, nowMs: () => clock,
      readWorkerObservation: async () => { clock = invalid; return capacityEvidence(); },
      refreshLifeboatCapacity: () => assert.fail('invalid clock reached generation'),
    });
    assert.equal(result.blocker, 'CAPACITY_OBSERVATION_BUDGET_EXHAUSTED');
  }
});

const lifeboatReady = async () => ({
  ok: true,
  available: true,
  workerId: 'stephanos-forge-lifeboat-local',
  finalVerdict: 'FORGE_LIFEBOAT_LANE_6_CAPACITY_PUBLISHED',
  mergeAuthority: false,
  runtimeMutationAuthority: false,
});

const githubLifeboatReady = async () => ({
  ok: true,
  available: true,
  workerId: 'stephanos-github-lifeboat-external',
  finalVerdict: 'GITHUB_LIFEBOAT_LANE7_READY',
  mergeAuthority: false,
  deploymentAuthority: false,
  runtimeMutationAuthority: false,
});

const commanderReady = async () => ({
  ok: true,
  available: true,
  workerId: 'desktop-commander-battle-bridge-01',
  finalVerdict: 'DESKTOP_COMMANDER_CAPACITY_PUBLISHED',
  mergeAuthority: false,
  runtimeMutationAuthority: false,
});

const openClawReady = async () => ({
  ok: true,
  available: true,
  workerId: 'openclaw-provider-pool-01',
  taskClass: 'OC1_REPOSITORY_SCOUT',
  finalVerdict: 'OPENCLAW_PROVIDER_POOL_CAPACITY_PUBLISHED',
  mergeAuthority: false,
  runtimeMutationAuthority: false,
});

function heartbeat(options = {}) {
  return runBattleBridgeGoalDiscoveryHeartbeat({
    refreshLifeboatCapacity: lifeboatReady,
    refreshCommanderCapacity: commanderReady,
    refreshOpenClawCapacity: openClawReady,
    refreshGithubLifeboat: githubLifeboatReady,
    readProcessingPickupMissionIdsFn: async () => [],
    ...options,
  });
}

test('goal discovery heartbeat refreshes Lane 7, Lane 6, Commander and OpenClaw before delegating to the existing critical backlog conveyor', async () => {
  const order = [];
  const result = await runBattleBridgeGoalDiscoveryHeartbeat({
    refreshGithubLifeboat: async () => {
      order.push('github-lifeboat');
      return githubLifeboatReady();
    },
    refreshLifeboatCapacity: async () => {
      order.push('lifeboat');
      return lifeboatReady();
    },
    refreshCommanderCapacity: async () => {
      order.push('commander');
      return commanderReady();
    },
    refreshOpenClawCapacity: async () => {
      order.push('openclaw');
      return openClawReady();
    },
    conveyor: async () => {
      order.push('conveyor');
      return { ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' };
    },
    buildClaimedGoal: async () => ({ processed:false, success:false, reason:'queue-empty' }),
  });
  assert.deepEqual(order, ['github-lifeboat', 'lifeboat', 'commander', 'openclaw', 'conveyor']);
  assert.equal(result.githubLifeboat.available, true);
  assert.equal(result.lifeboatCapacity.available, true);
  assert.equal(result.openClawCapacity.available, true);
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.runtimeMutationAuthority, false);
});

test('blocked conveyor publishes a bounded top-level blocker for Sovereign receipts', async () => {
  const result = await heartbeat({
    conveyor: async () => ({
      ok: false,
      blocker: 'MISSION_WORKER_PICKUP_UNPROVEN',
      classification: 'CRITICAL_BACKLOG_CONVEYOR_SERVICE_BLOCKED',
    }),
    buildClaimedGoal: async () => ({ processed: false, success: false, reason: 'queue-empty' }),
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'MISSION_WORKER_PICKUP_UNPROVEN');
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_BLOCKED');
  assert.equal(result.conveyorResult.blocker, 'MISSION_WORKER_PICKUP_UNPROVEN');
});

test('blocked active mission surfaces its actionable nested ignition blocker', async () => {
  const result = await heartbeat({
    conveyor: async () => ({
      ok: false,
      classification: 'WAIT_ACTIVE_MISSION',
      activeMissionIgnition: {
        ok: false,
        classification: 'CRITICAL_ACTIVE_MISSION_CAPACITY_ROUTING_UNAVAILABLE',
      },
    }),
    buildClaimedGoal: async () => ({ processed: false, success: false, reason: 'queue-empty' }),
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'CRITICAL_ACTIVE_MISSION_CAPACITY_ROUTING_UNAVAILABLE');
  assert.equal(result.conveyorResult.classification, 'WAIT_ACTIVE_MISSION');
});

test('blocked conveyor falls back to a safe public blocker when its detail is not receipt-safe', async () => {
  const result = await heartbeat({
    conveyor: async () => ({
      ok: false,
      blocker: 'unsafe blocker with spaces and operator text',
      classification: 'CRITICAL_BACKLOG_CONVEYOR_SERVICE_BLOCKED',
    }),
    buildClaimedGoal: async () => ({ processed: false, success: false, reason: 'queue-empty' }),
  });

  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'CRITICAL_BACKLOG_CONVEYOR_SERVICE_BLOCKED');
});

test('Lane 7 receives canonical git command by default and preserves an explicit caller override', async () => {
  const observedGitCommands = [];
  const run = (githubLifeboatOptions = {}) => runBattleBridgeGoalDiscoveryHeartbeat({
    githubLifeboatOptions,
    refreshGithubLifeboat: async (options) => {
      observedGitCommands.push(options.gitCommand);
      return githubLifeboatReady();
    },
    refreshLifeboatCapacity: lifeboatReady,
    refreshCommanderCapacity: commanderReady,
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => ({ ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' }),
    buildClaimedGoal: async () => ({ processed:false, success:false, reason:'queue-empty' }),
  });

  await run();
  await run({ gitCommand: 'test-git-override' });

  assert.deepEqual(observedGitCommands, ['git', 'test-git-override']);
});

test('unavailable Lane 7 does not strand Lane 6 or other admitted work', async () => {
  const result = await runBattleBridgeGoalDiscoveryHeartbeat({
    refreshGithubLifeboat: async () => { throw new Error('github-writer-offline'); },
    refreshLifeboatCapacity: lifeboatReady,
    refreshCommanderCapacity: commanderReady,
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => ({ ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' }),
    buildClaimedGoal: async () => ({ processed:false, success:false, reason:'queue-empty' }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.githubLifeboat.available, false);
  assert.match(result.githubLifeboat.reason, /github-writer-offline/);
  assert.equal(result.lifeboatCapacity.available, true);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE');
});

test('GitHub outage pauses publication but local source building continues in the same heartbeat', async () => {
  let buildCalls = 0;
  const result = await runBattleBridgeGoalDiscoveryHeartbeat({
    refreshGithubLifeboat: async () => { throw new Error('internet-github-unavailable'); },
    refreshLifeboatCapacity: lifeboatReady,
    maxWorkConservingAttempts: 2,
    conveyor: async () => (
      buildCalls === 0
        ? { ok: true, classification: 'ELASTIC_GOAL_MISSION_SELECTED' }
        : { ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' }
    ),
    buildClaimedGoal: async () => {
      buildCalls += 1;
      return buildCalls === 1
        ? {
          processed: true,
          success: true,
          missionId: 'critical-offline-local-build',
          offlinePublicationOutboxId: 'offline-publication-local-build',
          finalVerdict: 'PROVIDER_NEUTRAL_SOURCE_CHANGED_AND_TESTED',
        }
        : { processed: false, success: false, reason: 'queue-empty' };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.githubLifeboat.available, false);
  assert.equal(result.lifeboatCapacity.available, true);
  assert.equal(result.materialActionsSucceeded, 1);
  assert.equal(result.materialProgress, true);
  assert.deepEqual(result.successfulMissionIds, ['critical-offline-local-build']);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_SOURCE_CHANGED_AND_TESTED');
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.runtimeMutationAuthority, false);
});

test('unavailable Lane 6 does not strand other admitted work', async () => {
  const result = await runBattleBridgeGoalDiscoveryHeartbeat({
    refreshGithubLifeboat: githubLifeboatReady,
    refreshLifeboatCapacity: async () => { throw new Error('ollama-offline'); },
    refreshCommanderCapacity: commanderReady,
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => ({ ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' }),
    buildClaimedGoal: async () => ({ processed:false, success:false, reason:'queue-empty' }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.lifeboatCapacity.available, false);
  assert.match(result.lifeboatCapacity.reason, /ollama-offline/);
  assert.equal(result.githubLifeboat.available, true);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE');
});

test('unavailable Commander does not strand Forge or other admitted work', async () => {
  const result = await runBattleBridgeGoalDiscoveryHeartbeat({
    refreshGithubLifeboat: githubLifeboatReady,
    refreshLifeboatCapacity: lifeboatReady,
    refreshCommanderCapacity: async () => { throw new Error('commander-offline'); },
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => ({ ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' }),
    buildClaimedGoal: async () => ({ processed:false, success:false, reason:'queue-empty' }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.commanderCapacity.available, false);
  assert.match(result.commanderCapacity.reason, /commander-offline/);
  assert.equal(result.lifeboatCapacity.available, true);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE');
});

test('unavailable OpenClaw pool does not strand Forge, Commander or other admitted work', async () => {
  const result = await runBattleBridgeGoalDiscoveryHeartbeat({
    refreshGithubLifeboat: githubLifeboatReady,
    refreshLifeboatCapacity: lifeboatReady,
    refreshCommanderCapacity: commanderReady,
    refreshOpenClawCapacity: async () => { throw new Error('openclaw-offline'); },
    conveyor: async () => ({ ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' }),
    buildClaimedGoal: async () => ({ processed:false, success:false, reason:'queue-empty' }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.openClawCapacity.available, false);
  assert.match(result.openClawCapacity.reason, /openclaw-offline/);
  assert.equal(result.lifeboatCapacity.available, true);
  assert.equal(result.commanderCapacity.available, true);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE');
});

test('goal discovery heartbeat delegates to the existing critical backlog conveyor without authority widening', async () => {
  let calls = 0;
  const result = await heartbeat({
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => {
      calls += 1;
      return { ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' };
    },
    buildClaimedGoal: async () => ({ processed:false, success:false, reason:'queue-empty' }),
  });
  assert.equal(calls, 1);
  assert.equal(result.ok, true);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE');
  assert.equal(result.noRunnableSourceWorkProven, true);
  assert.equal(result.materialProgress, false);
  assert.equal(result.mergeAuthority, false);
  assert.equal(result.runtimeMutationAuthority, false);
  assert.equal(result.arbitraryShellAllowed, false);
  assert.equal(result.destructiveGitAllowed, false);
});

test('goal discovery heartbeat fails closed when the conveyor blocks', async () => {
  const result = await heartbeat({
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => ({ ok: false, blocker: 'NO_QUALIFIED_CAPACITY' }),
  });
  assert.equal(result.ok, false);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_BLOCKED');
});

test('runnable source work cannot collapse into false healthy idle when the source builder claims nothing', async () => {
  const missionId = 'critical-runnable-not-claimed';
  let conveyorCalls = 0;
  let buildCalls = 0;
  const result = await heartbeat({
    maxWorkConservingAttempts: 2,
    conveyor: async () => {
      conveyorCalls += 1;
      return {
        ok: true,
        classification: 'ELASTIC_GOAL_MISSION_SELECTED',
        elasticAdmission: {
          activeMissions: [],
          runnableMissions: [{ missionId }],
        },
        elasticIgnition: {
          availableSlots: 1,
          dispatchCount: 0,
          dispatched: [],
          held: [],
        },
      };
    },
    buildClaimedGoal: async () => {
      buildCalls += 1;
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });

  assert.equal(conveyorCalls, 2);
  assert.equal(buildCalls, 2);
  assert.equal(result.ok, true);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_WORK_CONSERVING_SWEEP_EXHAUSTED');
  assert.equal(result.noRunnableSourceWorkProven, false);
  assert.equal(result.controllerContinuity, 'CONTINUE_NEXT_SWEEP');
  assert.equal(result.materialActionsSucceeded, 0);
  assert.equal(result.cycleDecision.safeEligibleWorkRemaining, 1);
  assert.equal(result.cycleDecision.provenSafeFreeLanes, 1);
  assert.equal(result.cycleDecision.returnAllowed, false);
});

test('published external dispatch is not mistaken for no runnable work before worker pickup', async () => {
  let conveyorCalls = 0;
  let buildCalls = 0;
  const missionId = 'critical-2760-elastic-goal';

  const result = await heartbeat({
    maxWorkConservingAttempts: 2,
    conveyor: async () => {
      conveyorCalls += 1;
      if (conveyorCalls === 1) {
        return {
          ok: true,
          classification: 'ELASTIC_GOAL_MISSION_SELECTED',
          elasticAdmission: {
            activeMissions: [],
            runnableMissions: [{ missionId }],
          },
          elasticIgnition: {
            availableSlots: 15,
            dispatchCount: 1,
            dispatched: [{ missionId }],
            held: [],
          },
        };
      }
      return {
        ok: true,
        classification: 'ELASTIC_GOAL_MISSION_SELECTED',
        elasticAdmission: {
          activeMissions: [{ missionId, dispatch: { status: 'published' } }],
          runnableMissions: [],
        },
        elasticIgnition: {
          availableSlots: 14,
          dispatchCount: 0,
          dispatched: [],
          held: [],
        },
      };
    },
    buildClaimedGoal: async () => {
      buildCalls += 1;
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });

  assert.equal(conveyorCalls, 2);
  assert.equal(buildCalls, 2);
  assert.equal(result.ok, true);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_WORK_CONSERVING_SWEEP_EXHAUSTED');
  assert.equal(result.noRunnableSourceWorkProven, false);
  assert.equal(result.controllerContinuity, 'CONTINUE_NEXT_SWEEP');
  assert.deepEqual(result.pendingExternalPickupMissionIds, [missionId]);
});

test('pickup-pending state survives a fresh heartbeat by reconstructing canonical published dispatch', async () => {
  const missionId = 'critical-2760-elastic-goal';

  const first = await heartbeat({
    maxWorkConservingAttempts: 1,
    conveyor: async () => ({
      ok: true,
      classification: 'ELASTIC_GOAL_MISSION_SELECTED',
      elasticAdmission: {
        activeMissions: [],
        runnableMissions: [{ missionId }],
      },
      elasticIgnition: {
        availableSlots: 15,
        dispatchCount: 1,
        dispatched: [{ missionId }],
        held: [],
      },
    }),
    buildClaimedGoal: async () => ({ processed: false, success: false, reason: 'queue-empty' }),
  });

  assert.equal(first.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_WORK_CONSERVING_SWEEP_EXHAUSTED');
  assert.deepEqual(first.pendingExternalPickupMissionIds, [missionId]);

  const second = await heartbeat({
    maxWorkConservingAttempts: 1,
    conveyor: async () => ({
      ok: true,
      classification: 'WAIT_EXTERNAL_ACTIVE_MISSION',
      elasticAdmission: {
        activeMissions: [{ missionId, dispatch: { status: 'published' } }],
        runnableMissions: [],
      },
      elasticIgnition: {
        availableSlots: 14,
        dispatchCount: 0,
        dispatched: [],
        held: [],
      },
    }),
    buildClaimedGoal: async () => ({ processed: false, success: false, reason: 'queue-empty' }),
  });

  assert.equal(second.ok, true);
  assert.equal(second.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_WORK_CONSERVING_SWEEP_EXHAUSTED');
  assert.equal(second.noRunnableSourceWorkProven, false);
  assert.equal(second.controllerContinuity, 'CONTINUE_NEXT_SWEEP');
  assert.deepEqual(second.pendingExternalPickupMissionIds, [missionId]);
});

test('AGENT_DISPATCHED running state alone does not clear pickup pending before a real queue claim', async () => {
  let conveyorCalls = 0;
  const missionId = 'critical-2760-elastic-goal';

  const result = await heartbeat({
    maxWorkConservingAttempts: 2,
    conveyor: async () => {
      conveyorCalls += 1;
      if (conveyorCalls === 1) {
        return {
          ok: true,
          classification: 'ELASTIC_GOAL_MISSION_SELECTED',
          elasticAdmission: {
            activeMissions: [],
            runnableMissions: [{ missionId }],
          },
          elasticIgnition: {
            availableSlots: 15,
            dispatchCount: 1,
            dispatched: [{ missionId }],
            held: [],
          },
        };
      }
      return {
        ok: true,
        classification: 'WAIT_EXTERNAL_ACTIVE_MISSION',
        elasticAdmission: {
          activeMissions: [{ missionId, dispatch: { status: 'running' } }],
          runnableMissions: [],
        },
        elasticIgnition: {
          availableSlots: 14,
          dispatchCount: 0,
          dispatched: [],
          held: [],
        },
      };
    },
    buildClaimedGoal: async () => ({ processed: false, success: false, reason: 'queue-empty' }),
  });

  assert.equal(conveyorCalls, 2);
  assert.equal(result.ok, true);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_WORK_CONSERVING_SWEEP_EXHAUSTED');
  assert.equal(result.noRunnableSourceWorkProven, false);
  assert.deepEqual(result.pendingExternalPickupMissionIds, [missionId]);
});

test('fresh heartbeat reconstructs real processing claim instead of trusting AGENT_DISPATCHED alone', async () => {
  const missionId = 'critical-2760-elastic-goal';
  const result = await heartbeat({
    maxWorkConservingAttempts: 1,
    conveyor: async () => ({
      ok: true,
      classification: 'WAIT_EXTERNAL_ACTIVE_MISSION',
      elasticAdmission: {
        activeMissions: [{ missionId, dispatch: { status: 'running' } }],
        runnableMissions: [],
      },
      elasticIgnition: { availableSlots: 14, dispatchCount: 0, dispatched: [], held: [] },
    }),
    readProcessingPickupMissionIdsFn: async () => [missionId],
    buildClaimedGoal: async () => ({ processed: false, success: false, reason: 'queue-empty' }),
  });
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE');
  assert.deepEqual(result.pendingExternalPickupMissionIds, []);
  assert.equal(result.noRunnableSourceWorkProven, true);
});

test('real processed queue claim clears pickup pending for the exact mission', async () => {
  const missionId = 'critical-2760-elastic-goal';
  let buildCalls = 0;
  const result = await heartbeat({
    maxWorkConservingAttempts: 2,
    conveyor: async () => ({
      ok: true,
      classification: 'WAIT_EXTERNAL_ACTIVE_MISSION',
      elasticAdmission: {
        activeMissions: [{ missionId, dispatch: { status: 'running' } }],
        runnableMissions: [],
      },
      elasticIgnition: {
        availableSlots: 14,
        dispatchCount: 0,
        dispatched: [],
        held: [],
      },
    }),
    buildClaimedGoal: async () => {
      buildCalls += 1;
      return buildCalls === 1
        ? { processed: true, success: true, missionId, finalVerdict: 'PROVIDER_NEUTRAL_SOURCE_CHANGED_AND_TESTED' }
        : { processed: false, success: false, reason: 'queue-empty' };
    },
  });

  assert.equal(result.materialActionsSucceeded, 1);
  assert.deepEqual(result.pendingExternalPickupMissionIds, []);
});

test('terminal canonical mission truth removes stale pickup-pending ids', async () => {
  let conveyorCalls = 0;
  const missionId = 'critical-2760-elastic-goal';
  const result = await heartbeat({
    maxWorkConservingAttempts: 2,
    conveyor: async () => {
      conveyorCalls += 1;
      if (conveyorCalls === 1) {
        return {
          ok: true,
          classification: 'ELASTIC_GOAL_MISSION_SELECTED',
          elasticAdmission: { activeMissions: [], runnableMissions: [{ missionId }], elasticMissions: [] },
          elasticIgnition: { availableSlots: 15, dispatchCount: 1, dispatched: [{ missionId }], held: [] },
        };
      }
      return {
        ok: true,
        classification: 'WAIT_NO_ELIGIBLE_ITEM',
        elasticAdmission: {
          elasticMissions: [{ missionId, currentPhase: 'COMPLETE', dispatch: { status: 'completed' } }],
          activeMissions: [],
          runnableMissions: [],
        },
        elasticIgnition: { availableSlots: 15, dispatchCount: 0, dispatched: [], held: [] },
      };
    },
    buildClaimedGoal: async () => ({ processed: false, success: false, reason: 'queue-empty' }),
  });

  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_COMPLETE');
  assert.deepEqual(result.pendingExternalPickupMissionIds, []);
});

test('held elastic mission does not strand admitted work or stop controller continuity', async () => {
  let buildCalls = 0;
  let conveyorCalls = 0;
  const built = await heartbeat({
    maxWorkConservingAttempts: 2,
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => {
      conveyorCalls += 1;
      if (conveyorCalls === 2) return { ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' };
      return {
        ok: true,
        classification: 'ELASTIC_GOAL_MISSION_SELECTED',
        elasticIgnition: {
          classification: 'ELASTIC_EXTERNAL_BUILD_DISPATCH_HELD',
          dispatchCount: 0,
          held: [{ missionId: 'critical-2009-elastic-goal', reason: 'DISTINCT_PROVEN_EXTERNAL_CAPACITY_UNAVAILABLE' }],
        },
      };
    },
    buildClaimedGoal: async () => {
      buildCalls += 1;
      return buildCalls === 1
        ? { processed: true, success: true, missionId: 'goal-built', reason: 'PROVIDER_NEUTRAL_SOURCE_CHANGED_AND_TESTED' }
        : { processed: false, success: false, reason: 'queue-empty' };
    },
  });
  assert.equal(buildCalls, 2);
  assert.equal(built.ok, true);
  assert.equal(built.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_SOURCE_CHANGED_AND_TESTED');
  assert.equal(built.materialActionsSucceeded, 1);
  assert.equal(built.materialProgress, true);
  assert.equal(built.controllerContinuity, 'RETURN_WORK_CONSERVING');

  let queueEmptyCalls = 0;
  const heldConveyor = async () => ({
    ok: true,
    classification: 'ELASTIC_GOAL_MISSION_SELECTED',
    elasticIgnition: {
      classification: 'ELASTIC_EXTERNAL_BUILD_DISPATCH_HELD',
      dispatchCount: 0,
      held: [{ missionId: 'critical-2009-elastic-goal', reason: 'DISTINCT_PROVEN_EXTERNAL_CAPACITY_UNAVAILABLE' }],
    },
  });
  const swept = await heartbeat({
    refreshOpenClawCapacity: openClawReady,
    conveyor: heldConveyor,
    maxWorkConservingAttempts: 3,
    buildClaimedGoal: async () => {
      queueEmptyCalls += 1;
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });
  assert.equal(queueEmptyCalls, 3);
  assert.equal(swept.ok, true);
  assert.equal(swept.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_WORK_CONSERVING_SWEEP_EXHAUSTED');
  assert.equal(swept.workConservingSweepExhausted, true);
  assert.equal(swept.noRunnableSourceWorkProven, false);
  assert.equal(swept.heldLaneParked, true);
  assert.equal(swept.controllerContinuity, 'CONTINUE_NEXT_SWEEP');
  assert.deepEqual(swept.parkedLaneBlockers, [
    'critical-2009-elastic-goal:DISTINCT_PROVEN_EXTERNAL_CAPACITY_UNAVAILABLE',
  ]);
  assert.equal(swept.mergeAuthority, false);
  assert.equal(swept.runtimeMutationAuthority, false);
});

test('blocked claimed source lane is parked and the same run continues to another build', async () => {
  let buildCalls = 0;
  let conveyorCalls = 0;
  const result = await heartbeat({
    maxWorkConservingAttempts: 4,
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => {
      conveyorCalls += 1;
      return conveyorCalls === 3
        ? { ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' }
        : { ok: true, classification: 'ELASTIC_GOAL_MISSION_SELECTED' };
    },
    buildClaimedGoal: async () => {
      buildCalls += 1;
      if (buildCalls === 1) {
        return {
          processed: true,
          success: false,
          missionId: 'goal-a',
          error: 'EXACT_HEAD_REVIEW_WAIT',
          finalVerdict: 'PROVIDER_NEUTRAL_SOURCE_BUILD_BLOCKED',
        };
      }
      if (buildCalls === 2) {
        return {
          processed: true,
          success: true,
          missionId: 'goal-b',
          finalVerdict: 'PROVIDER_NEUTRAL_SOURCE_CHANGED_AND_TESTED',
        };
      }
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });
  assert.equal(conveyorCalls, 3);
  assert.equal(buildCalls, 3);
  assert.equal(result.ok, true);
  assert.equal(result.materialProgress, true);
  assert.equal(result.materialActionsSucceeded, 1);
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_SOURCE_CHANGED_AND_TESTED');
  assert.equal(result.sourceBuild.missionId, 'goal-b');
  assert.deepEqual(result.parkedLaneBlockers, ['goal-a:EXACT_HEAD_REVIEW_WAIT']);
  assert.equal(result.sweepAttemptCount, 3);
});

test('thrown source-builder exception parks only that lane and the same sweep continues', async () => {
  let buildCalls = 0;
  let conveyorCalls = 0;
  const result = await heartbeat({
    maxWorkConservingAttempts: 4,
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => {
      conveyorCalls += 1;
      if (conveyorCalls === 3) return { ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' };
      return {
        ok: true,
        classification: 'ELASTIC_GOAL_MISSION_SELECTED',
        elasticAdmission: {
          selectedMission: { missionId: conveyorCalls === 1 ? 'goal-explodes' : 'goal-healthy' },
        },
      };
    },
    buildClaimedGoal: async () => {
      buildCalls += 1;
      if (buildCalls === 1) throw new Error('provider-process-disconnected');
      if (buildCalls === 2) {
        return {
          processed: true,
          success: true,
          missionId: 'goal-healthy',
          finalVerdict: 'PROVIDER_NEUTRAL_SOURCE_CHANGED_AND_TESTED',
        };
      }
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });

  assert.equal(buildCalls, 3);
  assert.equal(result.ok, true);
  assert.equal(result.materialActionsSucceeded, 1);
  assert.equal(result.sourceBuild.missionId, 'goal-healthy');
  assert.equal(result.finalVerdict, 'GOAL_DISCOVERY_HEARTBEAT_SOURCE_CHANGED_AND_TESTED');
  assert.deepEqual(result.parkedLaneBlockers, [
    'claimed-source-lane:provider-process-disconnected',
  ]);
});

test('thrown source-builder exception binds mission identity only when the error proves it', async () => {
  let buildCalls = 0;
  const result = await heartbeat({
    maxWorkConservingAttempts: 2,
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => ({
      ok: true,
      classification: 'ELASTIC_GOAL_MISSION_SELECTED',
      elasticAdmission: { selectedMission: { missionId: 'newer-selected-mission' } },
      elasticIgnition: {
        dispatchCount: 0,
        held: [{ missionId: 'newer-selected-mission', reason: 'OTHER_LANE_WAIT' }],
      },
    }),
    buildClaimedGoal: async () => {
      buildCalls += 1;
      if (buildCalls === 1) {
        const error = new Error('exact claimed worker failed');
        error.missionId = 'older-claimed-mission';
        error.actionId = 'older-claimed-action';
        throw error;
      }
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });

  assert.equal(result.ok, true);
  assert.ok(result.parkedLaneBlockers.includes('older-claimed-mission:exact claimed worker failed'));
  assert.ok(!result.parkedLaneBlockers.some((blocker) => blocker.startsWith('newer-selected-mission:exact claimed worker failed')));
});

test('orphan recovery hold is parked instead of being misreported as clean queue-empty', async () => {
  let buildCalls = 0;
  let conveyorCalls = 0;
  const result = await heartbeat({
    maxWorkConservingAttempts: 4,
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => {
      conveyorCalls += 1;
      return conveyorCalls === 3
        ? { ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' }
        : { ok: true, classification: 'ELASTIC_GOAL_MISSION_SELECTED' };
    },
    buildClaimedGoal: async () => {
      buildCalls += 1;
      if (buildCalls === 1) {
        return {
          processed: false,
          success: false,
          missionId: 'goal-recovery-hold',
          reason: 'exact recovery truth requires reconciliation',
          finalVerdict: 'PROVIDER_NEUTRAL_ORPHAN_RECOVERY_HOLD',
        };
      }
      if (buildCalls === 2) {
        return {
          processed: true,
          success: true,
          missionId: 'goal-independent',
          finalVerdict: 'PROVIDER_NEUTRAL_SOURCE_CHANGED_AND_TESTED',
        };
      }
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });

  assert.equal(buildCalls, 3);
  assert.equal(result.ok, true);
  assert.equal(result.materialActionsSucceeded, 1);
  assert.equal(result.sourceBuild.missionId, 'goal-independent');
  assert.deepEqual(result.parkedLaneBlockers, [
    'goal-recovery-hold:exact recovery truth requires reconciliation',
  ]);
});

test('held queue-empty lane is retried within the same bounded sweep and can discover later material work', async () => {
  let buildCalls = 0;
  let conveyorCalls = 0;
  const result = await heartbeat({
    maxWorkConservingAttempts: 4,
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => {
      conveyorCalls += 1;
      if (conveyorCalls === 4) return { ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' };
      return {
        ok: true,
        classification: 'ELASTIC_GOAL_MISSION_SELECTED',
        elasticIgnition: {
          classification: 'ELASTIC_EXTERNAL_BUILD_DISPATCH_HELD',
          dispatchCount: 0,
          held: [{ missionId: 'goal-held', reason: 'PROVIDER_TEMPORARILY_UNAVAILABLE' }],
        },
      };
    },
    buildClaimedGoal: async () => {
      buildCalls += 1;
      if (buildCalls < 3) return { processed: false, success: false, reason: 'queue-empty' };
      if (buildCalls === 3) {
        return {
          processed: true,
          success: true,
          missionId: 'goal-product',
          finalVerdict: 'PROVIDER_NEUTRAL_SOURCE_CHANGED_AND_TESTED',
        };
      }
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });
  assert.equal(buildCalls, 4);
  assert.equal(result.materialProgress, true);
  assert.equal(result.materialActionsSucceeded, 1);
  assert.equal(result.sourceBuild.missionId, 'goal-product');
  assert.equal(result.sweepAttemptCount, 4);
  assert.deepEqual(result.parkedLaneBlockers, ['goal-held:PROVIDER_TEMPORARILY_UNAVAILABLE']);
});

test('explicit sweep budgets above five are honored instead of silently clamped', async () => {
  let buildCalls = 0;
  const result = await heartbeat({
    maxWorkConservingAttempts: 7,
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => ({
      ok: true,
      classification: 'ELASTIC_GOAL_MISSION_SELECTED',
      elasticIgnition: {
        classification: 'ELASTIC_EXTERNAL_BUILD_DISPATCH_HELD',
        dispatchCount: 0,
        held: [{ missionId: 'goal-held', reason: 'PROVIDER_TEMPORARILY_UNAVAILABLE' }],
      },
    }),
    buildClaimedGoal: async () => {
      buildCalls += 1;
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });
  assert.equal(buildCalls, 7);
  assert.equal(result.sweepAttemptCount, 7);
  assert.equal(result.workConservingSweepExhausted, true);
});

test('default octopus sweep widens beyond eight when more resource-disjoint runnable missions are already admitted', async () => {
  let buildCalls = 0;
  const runnableMissions = Array.from({ length: 10 }, (_, index) => ({ missionId: `goal-wide-${index + 1}` }));
  const result = await heartbeat({
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => ({
      ok: true,
      classification: 'ELASTIC_GOAL_MISSION_SELECTED',
      elasticAdmission: { runnableMissions },
      elasticIgnition: {
        classification: 'ELASTIC_EXTERNAL_BUILD_DISPATCH_HELD',
        dispatchCount: 0,
        held: [{ missionId: 'goal-wide-held', reason: 'PROVIDER_TEMPORARILY_UNAVAILABLE' }],
      },
    }),
    buildClaimedGoal: async () => {
      buildCalls += 1;
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });
  assert.equal(buildCalls, 10);
  assert.equal(result.sweepAttemptCount, 10);
  assert.equal(result.workConservingSweepExhausted, true);
});

test('historical terminal elastic mission records do not inflate the current octopus sweep budget', async () => {
  let buildCalls = 0;
  const terminalHistory = Array.from({ length: 40 }, (_, index) => ({
    missionId: `critical-${3000 + index}-elastic-goal`,
    currentPhase: 'COMPLETE',
  }));
  const result = await heartbeat({
    refreshOpenClawCapacity: openClawReady,
    conveyor: async () => ({
      ok: true,
      classification: 'ELASTIC_GOAL_MISSION_SELECTED',
      elasticAdmission: {
        elasticMissions: terminalHistory,
        activeMissions: [],
        runnableMissions: [],
        admittedIssueNumbers: [],
      },
      elasticIgnition: {
        classification: 'ELASTIC_EXTERNAL_BUILD_DISPATCH_HELD',
        dispatchCount: 0,
        dispatched: [],
        held: [{ missionId: 'goal-current-held', reason: 'PROVIDER_TEMPORARILY_UNAVAILABLE' }],
      },
    }),
    buildClaimedGoal: async () => {
      buildCalls += 1;
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });
  assert.equal(buildCalls, 8);
  assert.equal(result.sweepAttemptCount, 8);
  assert.equal(result.workConservingSweepExhausted, true);
});

test('Battle Bridge sync coordinator owns goal discovery after successful convergence', async () => {
  const coordinatorSource = await readFile(new URL('./battle-bridge-github-sync-and-refresh.mjs', import.meta.url), 'utf8');
  const launcherSource = await readFile(new URL('./windows/run-battle-bridge-github-sync-hidden.ps1', import.meta.url), 'utf8');
  assert.match(coordinatorSource, /battle-bridge-goal-discovery-heartbeat\.mjs/);
  assert.match(coordinatorSource, /runFreshGoalDiscoveryHeartbeat\(sourceHead\)/);
  assert.match(coordinatorSource, /heartbeatUrl\.searchParams\.set\('sourceHead', sourceHead\)/);
  assert.match(coordinatorSource, /typeof goalDiscoveryHeartbeat === 'function'/);
  assert.doesNotMatch(coordinatorSource, /import \{ runBattleBridgeGoalDiscoveryHeartbeat \}/);
  assert.match(coordinatorSource, /SYNC_AND_REFRESH_GOAL_DISCOVERY_BLOCKED/);
  assert.doesNotMatch(launcherSource, /battle-bridge-goal-discovery-heartbeat\.mjs|goalDiscoveryPath/);
  assert.doesNotMatch(launcherSource, /Invoke-Expression|cmd\.exe|reset --hard|git clean|git push/i);
});


test('configured Shared Workspace is preserved for provider-neutral execution receipts', async () => {
  const configuredWorkspace = '/configured/shared-agent-workspace';
  let observedBuilderOptions = null;
  await heartbeat({
    maxWorkConservingAttempts: 1,
    builderOptions: {
      env: { STEPHANOS_SHARED_AGENT_WORKSPACE: configuredWorkspace },
    },
    conveyor: async () => ({ ok: true, classification: 'WAIT_NO_ELIGIBLE_ITEM' }),
    buildClaimedGoal: async (options) => {
      observedBuilderOptions = options;
      return { processed: false, success: false, reason: 'queue-empty' };
    },
  });
  assert.equal(observedBuilderOptions.sharedWorkspaceRoot, configuredWorkspace);
  assert.equal(observedBuilderOptions.env.STEPHANOS_SHARED_AGENT_WORKSPACE, configuredWorkspace);
});

test('custody expiring inside lifeboat await prevents claim acknowledgement and remaining pre-sweep work', async () => {
  let fresh = true; const calls = [];
  const result = await heartbeat({ readWorkerHeartbeatAgeMs: () => fresh ? 119999 : 120001,
    refreshGithubLifeboat: async options => {
      assert.equal(options.readWorkerHeartbeatAgeMs(), 119999);
      await Promise.resolve(); fresh = false; return githubLifeboatReady();
    },
    refreshGithubLifeboatClaimAck: async () => { calls.push('ack'); },
    refreshLifeboatCapacity: async () => { calls.push('capacity'); },
    conveyor: async () => { calls.push('claim'); },
  });
  assert.equal(result.blocker, 'MISSION_WORKER_CUSTODY_UNPROVEN');
  assert.deepEqual(calls, []);
});


test('production heartbeat retains pending pickup without claiming or executing a source build inline', async()=>{
 const missionId='critical-1557-elastic-goal';
 const result=await heartbeat({
  maxWorkConservingAttempts:1,
  conveyor:async()=>({ok:true,classification:'ELASTIC_MISSION_ADMITTED',elasticAdmission:{runnableMissions:[{missionId}],selectedMission:{missionId}}}),
  builderOptions:{claimNext:()=>assert.fail('short heartbeat cannot claim source'),
    runCommand:()=>assert.fail('short heartbeat cannot execute source'),
    localModelFetchImpl:()=>assert.fail('short heartbeat cannot invoke model')},
  publishTrack:async()=>({ok:true}),
 });
 assert.equal(result.sourceBuild.processed,false);
 assert.equal(result.sourceBuild.pickupProven,false);
 assert.equal(result.sourceBuild.finalVerdict,'CANONICAL_MISSION_WORKER_SOURCE_PICKUP_PENDING');
 assert.equal(result.materialActionsSucceeded,0);
 assert.equal(result.noRunnableSourceWorkProven,false);
});

test('Lane 7 processing file alone cannot clear pending pickup accountability', async () => {
 const {readProcessingPickupMissionIds}=await import('./battle-bridge-goal-discovery-heartbeat.mjs');
 const result=await readProcessingPickupMissionIds({queueRoot:'/fixture-only',
   readdirFn:async path=>path.includes('chatgpt-github')?[{name:'unproved.json',isFile:()=>true}]:[],
   readFileFn:async()=>JSON.stringify({schemaVersion:'stephanos.mission-worker-queue-item.v1',adapter:'chatgpt-github',missionId:'pending-mission',payload:{missionId:'pending-mission'}})});
 assert.deepEqual(result,[]);
});

test('Lane 7 heartbeat clears only the current exact acknowledged pickup', async () => {
 const root=await mkdtemp(join(tmpdir(),'lane7-current-accountability-'));
 const missionId='critical-9843-elastic-goal',eventId='pickup-current-action';
 const current={missionId,revision:7,dispatch:{status:'running',adapter:'chatgpt-github'},
   storeMetadata:{lastEventId:eventId}};
 try {
   for(const [state,expected] of [
     [current,[]],
     [{...current,revision:8,storeMetadata:{lastEventId:'pickup-next-action'}},[missionId]],
     [{...current,storeMetadata:{lastEventId:eventId,pendingWorkerPickupAuditV1:{}}},[missionId]],
   ]) {
     await writeFile(join(root,missionId+'.state.json'),JSON.stringify(state));
     const result=await heartbeat({maxWorkConservingAttempts:1,
       paths:{repoRoot:root,workspaceRoot:root,orchestratorRoot:root},
       refreshGithubLifeboatClaimAck:async()=>({published:true,pickupProven:true,state:'CLAIM_ACCEPTED',
         missionId,runningRevision:7,pickupEventId:eventId}),
       conveyor:async()=>({ok:true,classification:'WAIT_EXTERNAL_ACTIVE_MISSION',
         elasticAdmission:{activeMissions:[{missionId,dispatch:{status:'running'}}],runnableMissions:[]},
         elasticIgnition:{availableSlots:14,dispatchCount:0,dispatched:[],held:[]}}),
       buildClaimedGoal:async()=>({processed:false,success:false,reason:'queue-empty'})});
     assert.deepEqual(result.pendingExternalPickupMissionIds,expected);
   }
 } finally {await rm(root,{recursive:true,force:true});}
});
