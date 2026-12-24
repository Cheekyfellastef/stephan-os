import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SOVEREIGN_COMMANDER_REMOTE_ACTIONS,
  validateSovereignCommanderRemoteCommandShape,
} from './sovereignCommanderRemoteMailboxV1.mjs';
import {
  createSovereignCommanderMcpHandler,
} from '../../scripts/sovereign-commander-mcp.mjs';
import { buildSovereignControllerLaneStatus } from '../../scripts/sovereign-controller-lane-status.mjs';

import { buildSovereignCommanderCommandV1 } from './sovereignCommanderV1.mjs';
import { STEPHANOS_EXECUTION_COMMAND_FABRIC_SCHEMA, STEPHANOS_EXECUTION_SURFACE } from './stephanosExecutionCommandFabricV1.mjs';

import { chatRecoveryPlanMatchesV1, classifySovereignMaintenanceExecutionRouteV1, reviewerProbePlanMatchesV1 } from '../../scripts/sovereign-commander-http.mjs';

const HEAD = 'a'.repeat(40);

test('guarded remote Commander exposes semantic recovery and proof verbs', () => {
  for (const remoteAction of [
    'repair-openclaw-standalone',
    'repair-openclaw-local',
    'repair-openclaw-chat-tunnel',
    'repair-goal-builder-flow',
    'repair-openclaw-stack',
    'prove-vr-atlas-runtime',
    'prove-flywheel-runtime',
    'controller-lane-status',
    'sync-vr-reference-sources',
  ]) {
    assert.ok(SOVEREIGN_COMMANDER_REMOTE_ACTIONS.includes(remoteAction));
    const checked = validateSovereignCommanderRemoteCommandShape({
      schemaVersion: 'stephanos.battle-bridge-github-command.v1',
      requestId: 'repair-verbs-test',
      operation: 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION',
      repository: 'Cheekyfellastef/stephan-os',
      issueNumber: 2519,
      branch: 'main',
      operatorApproval: 'operator-approved',
      expectedHead: HEAD,
      expiresAt: '2026-10-01T13:00:00.000Z',
      remoteAction,
    });
    assert.equal(checked.ok, true, remoteAction);
  }
});

test('local Commander MCP advertises the same recovery and proof verbs', async () => {
  const handler = createSovereignCommanderMcpHandler({ repoRoot: 'C:\\repo' });
  await handler(
    'initialize',
    { protocolVersion: '2025-11-25', clientInfo: { name: 'repair-verbs-test' } },
    { isRequest: true, isNotification: false },
  );
  await handler(
    'notifications/initialized',
    {},
    { isRequest: false, isNotification: true },
  );
  const listed = await handler('tools/list', {}, { isRequest: true, isNotification: false });
  const maintenance = listed.tools.find((tool) => tool.name === 'maintenance_action');
  assert.ok(maintenance);
  for (const actionId of [
    'repair-openclaw-standalone',
    'repair-openclaw-local',
    'repair-openclaw-chat-tunnel',
    'repair-goal-builder-flow',
    'repair-openclaw-stack',
    'prove-vr-atlas-runtime',
    'prove-flywheel-runtime',
    'controller-lane-status',
    'sync-vr-reference-sources',
  ]) {
    assert.ok(maintenance.inputSchema.properties.actionId.enum.includes(actionId), actionId);
  }
});


test('guarded remote Commander admits exact-head preservation convergence only with bounded target identity', () => {
  const checked = validateSovereignCommanderRemoteCommandShape({
    schemaVersion: 'stephanos.battle-bridge-github-command.v1',
    requestId: 'preservation-convergence-test',
    operation: 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION',
    repository: 'Cheekyfellastef/stephan-os',
    issueNumber: 2519,
    branch: 'main',
    operatorApproval: 'operator-approved',
    expectedHead: 'b'.repeat(40),
    expiresAt: '2026-10-02T13:00:00.000Z',
    remoteAction: 'preservation-converge-pr-branch',
    targetPrNumber: 2561,
    targetBranch: 'feature/virtual-airlink-acceptance-failures',
    targetHead: 'a'.repeat(40),
  });
  assert.equal(checked.ok, true);
  assert.equal(checked.command.targetPrNumber, 2561);
  assert.equal(checked.command.targetBranch, 'feature/virtual-airlink-acceptance-failures');
  assert.equal(checked.command.targetHead, 'a'.repeat(40));

  for (const candidate of [
    { targetBranch: 'main' },
    { targetHead: 'b'.repeat(40) },
    { targetPrNumber: 0 },
  ]) {
    const blocked = validateSovereignCommanderRemoteCommandShape({
      schemaVersion: 'stephanos.battle-bridge-github-command.v1',
      requestId: 'preservation-convergence-blocked-test',
      operation: 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION',
      repository: 'Cheekyfellastef/stephan-os',
      issueNumber: 2519,
      branch: 'main',
      operatorApproval: 'operator-approved',
      expectedHead: 'b'.repeat(40),
      expiresAt: '2026-10-02T13:00:00.000Z',
      remoteAction: 'preservation-converge-pr-branch',
      targetPrNumber: 2561,
      targetBranch: 'feature/virtual-airlink-acceptance-failures',
      targetHead: 'a'.repeat(40),
      ...candidate,
    });
    assert.equal(blocked.ok, false);
  }
});

test('local Commander MCP exposes and forwards bounded preservation convergence identity', async () => {
  let capturedEnvelope = null;
  const handler = createSovereignCommanderMcpHandler({
    repoRoot: 'C:\\repo',
    executor: async (envelope) => {
      capturedEnvelope = envelope;
      return { ok: true, finalVerdict: 'TEST_CAPTURED' };
    },
  });
  await handler(
    'initialize',
    { protocolVersion: '2025-11-25', clientInfo: { name: 'preservation-test' } },
    { isRequest: true, isNotification: false },
  );
  await handler(
    'notifications/initialized',
    {},
    { isRequest: false, isNotification: true },
  );
  const listed = await handler('tools/list', {}, { isRequest: true, isNotification: false });
  const maintenance = listed.tools.find((tool) => tool.name === 'maintenance_action');
  assert.ok(maintenance.inputSchema.properties.actionId.enum.includes('preservation-converge-pr-branch'));

  await handler('tools/call', {
    name: 'maintenance_action',
    arguments: {
      actionId: 'preservation-converge-pr-branch',
      targetPrNumber: 2561,
      targetBranch: 'feature/virtual-airlink-acceptance-failures',
      targetHead: 'a'.repeat(40),
      expectedMain: 'b'.repeat(40),
    },
  }, { isRequest: true, isNotification: false });

  assert.equal(capturedEnvelope.payload.actionId, 'preservation-converge-pr-branch');
  assert.equal(capturedEnvelope.payload.targetPrNumber, 2561);
  assert.equal(capturedEnvelope.payload.targetBranch, 'feature/virtual-airlink-acceptance-failures');
  assert.equal(capturedEnvelope.payload.targetHead, 'a'.repeat(40));
  assert.equal(capturedEnvelope.payload.expectedMain, 'b'.repeat(40));
});


test('controller lane status composes proof-backed lane truth without inventing capacity', () => {
  const result = buildSovereignControllerLaneStatus({
    controllerFleet: {
      schemaVersion: 'stephanos.controller-fleet-telemetry.v1',
      expectedControllerCount: 5,
      controllers: [
        { controllerId: 'a', title: 'A', freshness: 'CURRENT', activityState: 'BUILDING', trafficLight: 'GREEN', materialLanes: [{ laneId: 'lane-1' }], activeLanes: ['lane-1'], parkedLanes: [], safeEligibleWorkRemaining: 4 },
        { controllerId: 'b', title: 'B', freshness: 'CURRENT', activityState: 'BUILDING', trafficLight: 'GREEN', materialLanes: [{ laneId: 'lane-2' }], activeLanes: ['lane-2'], parkedLanes: [], safeEligibleWorkRemaining: 0 },
        { controllerId: 'c', title: 'C', freshness: 'CURRENT', activityState: 'BUILDING', trafficLight: 'GREEN', materialLanes: [], activeLanes: [], parkedLanes: [], safeEligibleWorkRemaining: 0 },
        { controllerId: 'd', title: 'D', freshness: 'CURRENT', activityState: 'BUILDING', trafficLight: 'GREEN', materialLanes: [], activeLanes: [], parkedLanes: [], safeEligibleWorkRemaining: 0 },
        { controllerId: 'e', title: 'E', freshness: 'CURRENT', activityState: 'BUILDING', trafficLight: 'GREEN', materialLanes: [], activeLanes: [], parkedLanes: [], safeEligibleWorkRemaining: 0 },
      ],
      counts: { building: 5, amber: 0, red: 0, unknown: 0 },
      metrics: { TARGET_MATERIAL_LANES: 15 },
      allCurrent: true,
      allObservedEnabled: true,
      finalVerdict: 'CONTROLLER_FLEET_BUILDING_PROVEN',
    },
    logicalFabric: {
      schemaVersion: 'stephanos.logical-goal-controller-fabric.v1',
      valid: true,
      observedAtUtc: '2026-10-02T15:00:00.000Z',
      physicalControllerCount: 5,
      logicalControllerCount: 9,
      activeLogicalControllerCount: 2,
      trackingLogicalControllerCount: 5,
      parkedLogicalControllerCount: 2,
      retiredLogicalControllerCount: 0,
      controllers: [{ selectedForAdmission: true, retired: false }],
      hostLoads: [],
      finalVerdict: 'LOGICAL_GOAL_CONTROLLER_FABRIC_READY',
    },
    now: new Date('2026-10-02T15:01:00.000Z'),
  });
  assert.equal(result.lanes.targetMaterialLanes, 15);
  assert.equal(result.lanes.activeMaterialLaneCount, 2);
  assert.equal(result.lanes.freeTargetLaneSlots, 13);
  assert.equal(result.lanes.runnableBacklogCount, 4);
  assert.equal(result.lanes.refillHealth, 'AMBER');
  assert.equal(result.logical.active, 2);
  assert.equal(result.unknownMeansGreen, false);
});

test('Chat recovery only admits a single fixed maintenance action on a bound checkout', () => {
  const actionId = 'repair-openclaw-chat-tunnel';
  const command = { operation: 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION', expectedHead: HEAD };
  assert.equal(validateSovereignCommanderRemoteCommandShape({ ...command, remotePlan: [actionId] }).ok, false);
  for (const extra of [{ pid: 12 }, { path: 'override' }, { searchQuery: 'args' }, { targetHead: HEAD }]) {
    assert.equal(validateSovereignCommanderRemoteCommandShape({ ...command, remoteAction: actionId, ...extra }).ok, false);
  }
  const build = (payload, operation = 'MAINTENANCE_ACTION') => buildSovereignCommanderCommandV1({
    schemaVersion: STEPHANOS_EXECUTION_COMMAND_FABRIC_SCHEMA, operation, payload,
    surface: STEPHANOS_EXECUTION_SURFACE.SOVEREIGN_COMMANDER, dispatchAllowed: true,
    mergeAuthority: false, leaseSeizureAllowed: false, pcRestartAuthority: false,
    arbitraryUnboundedCommandAllowed: false,
  }, { repoRoot: process.cwd() });
  const payload = { actionId, expectedMain: HEAD };
  const result = build(payload);
  assert.equal(result.dispatchAllowed, true, result.blockers.join(','));
  assert.equal(result.plan.expectedMain, HEAD);
  const route = id => classifySovereignMaintenanceExecutionRouteV1(id, { nativeWindows: true });
  assert.equal(route(actionId), 'OWNED_CHAT_RECOVERY');
  assert.equal(reviewerProbePlanMatchesV1(result.plan, process.cwd(), HEAD), false);
  assert.equal(route(actionId + '-other'), 'BLOCKED_UNQUALIFIED');
  assert.equal(chatRecoveryPlanMatchesV1(result.plan, process.cwd(), HEAD), true);
  assert.equal(chatRecoveryPlanMatchesV1(result.plan, process.cwd(), 'b'.repeat(40)), false);
  for (const change of [{ executable: 'other' }, { timeoutMs: 1 }, { args: [...result.plan.args, 'extra'] }]) {
    assert.equal(chatRecoveryPlanMatchesV1({ ...result.plan, ...change }, process.cwd(), HEAD), false);
  }
  assert.deepEqual(result.plan.args.slice(-2), ['-ExpectedMain', HEAD]);
  assert.match(result.plan.args.at(-3), /[\\/]repair-openclaw-chat-tunnel\.ps1$/);
  assert.equal(build(payload, 'START_PROCESS').dispatchAllowed, false);
  for (const bad of [{ actionId }, { ...payload, pid: 24 }, { ...payload, expectedMain: 'stale' }]) {
    assert.equal(build(bad).dispatchAllowed, false);
  }
});
