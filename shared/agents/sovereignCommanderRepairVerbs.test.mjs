import assert from 'node:assert/strict';
import test from 'node:test';
import { CANONICAL_MAILBOX_ISSUE } from './canonicalMailboxAuthorityV1.mjs';

import {
  SOVEREIGN_COMMANDER_REMOTE_ACTIONS,
  validateSovereignCommanderRemoteCommandShape,
  executeSovereignCommanderRemoteOnBattleBridge,
} from './sovereignCommanderRemoteMailboxV1.mjs';
import {
  createSovereignCommanderMcpHandler,
} from '../../scripts/sovereign-commander-mcp.mjs';
import { buildSovereignControllerLaneStatus } from '../../scripts/sovereign-controller-lane-status.mjs';

import { buildSovereignCommanderCommandV1 } from './sovereignCommanderV1.mjs';
import { STEPHANOS_EXECUTION_COMMAND_FABRIC_SCHEMA, STEPHANOS_EXECUTION_SURFACE } from './stephanosExecutionCommandFabricV1.mjs';

import { chatRecoveryPlanMatchesV1, classifySovereignMaintenanceExecutionRouteV1, reviewerProbePlanMatchesV1, isConclusiveChatRecoveryReceiptV1 } from '../../scripts/sovereign-commander-http.mjs';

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

test('Chat recovery retains custody for ambiguous, contradictory and unrecognized receipts', () => {
  const envelope = (status, reason, ok = false) => ({
    ok,
    structuredContent: { status, stdout: 'OPENCLAW_CHAT_TUNNEL_V1=' + reason },
  });
  const cases = [
    [envelope(0, 'LOCAL_ALREADY_READY', true), true],
    [envelope(0, 'LOCAL_RECOVERED', true), true],
    [envelope(22, 'OWNER_OR_ALIAS_UNPROVEN'), true],
    [envelope(28, 'PROFILE_UNVERIFIED'), true],
    [envelope(29, 'PATH_UNVERIFIED'), true],
    [envelope(30, 'HOST_VERSION_UNVERIFIED'), true],
    [envelope(32, 'SOURCE_CHANGED'), true],
    [envelope(23, 'PROCESS_VISIBILITY_UNPROVEN'), false],
    [envelope(24, 'EXISTING_PROCESS_HELD'), false],
    [envelope(25, 'CUSTODY_BUSY'), false],
    [envelope(26, 'OUTCOME_UNKNOWN_NO_REPLAY'), false],
    [envelope(27, 'RECOVERY_UNVERIFIED'), false],
    [envelope(31, 'HOST_CHECK_FAILED'), false],
    [envelope(99, 'OWNER_OR_ALIAS_UNPROVEN'), false],
    [envelope(99, 'PROCESS_VISIBILITY_UNPROVEN'), false],
    [envelope(22, 'SOURCE_CHANGED'), false],
    [envelope(22, 'OWNER_OR_ALIAS_UNPROVEN', true), false],
    [envelope(0, 'LOCAL_RECOVERED', false), false],
    [envelope('0', 'LOCAL_RECOVERED', true), false],
    [envelope(0, 'LOCAL_RECOVERED\nextra', true), false],
    [{ ok: true, structuredContent: { status: 0, stdout: 42 } }, false],
    [null, false],
  ];
  for (const [receipt, expected] of cases) {
    assert.equal(isConclusiveChatRecoveryReceiptV1(receipt), expected, JSON.stringify(receipt));
    if (receipt?.structuredContent) {
      for (const contradiction of [
        { errorCode: 'EIO' }, { errorCode: 'EACCES' }, { errorCode: 'ETIMEDOUT' }, { signal: 'SIGTERM' },
      ]) {
        const inconsistent = { ...receipt, structuredContent: { ...receipt.structuredContent, ...contradiction } };
        assert.equal(isConclusiveChatRecoveryReceiptV1(inconsistent), false, JSON.stringify(inconsistent));
      }
    }
  }
});

test('Chat recovery projects only exact nested authenticated maintenance outcomes, not cloud acceptance', async () => {
  const actionId = 'repair-openclaw-chat-tunnel';
  const clean = (status, marker, overrides = {}, execution = {}) => ({
    ok: status === 0,
    finalVerdict: status === 0 ? 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED' : 'SOVEREIGN_COMMANDER_EXECUTION_FAILED',
    proofHash: 'a'.repeat(64),
    command: { plan: { processId: actionId, expectedMain: HEAD } },
    structuredContent: { status, stdout: 'OPENCLAW_CHAT_TUNNEL_V1=' + marker, ...execution },
    ...overrides,
  });
  const failureNames = ['OWNER_OR_ALIAS_UNPROVEN', 'PROCESS_VISIBILITY_UNPROVEN',
    'EXISTING_PROCESS_HELD', 'CUSTODY_BUSY', 'OUTCOME_UNKNOWN_NO_REPLAY', 'RECOVERY_UNVERIFIED',
    'PROFILE_UNVERIFIED', 'PATH_UNVERIFIED', 'HOST_VERSION_UNVERIFIED', 'HOST_CHECK_FAILED', 'SOURCE_CHANGED'];
  const cases = [
    [clean(0, 'LOCAL_ALREADY_READY'), true, 'CHAT_TUNNEL_LOCAL_READY_CLOUD_UNVERIFIED'],
    [clean(0, 'LOCAL_RECOVERED'), true, 'CHAT_TUNNEL_LOCAL_READY_CLOUD_UNVERIFIED'],
    ...failureNames.map((marker, index) => [clean(22 + index, marker), false, 'CHAT_TUNNEL_' + marker]),
    [clean(22, failureNames[0], { command: { plan: { processId: actionId, expectedMain: 'b'.repeat(40) } } }), false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [clean(22, failureNames[0], { command: { plan: { processId: 'foreign', expectedMain: HEAD } } }), false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [clean(22, failureNames[1]), false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [clean(0, failureNames[0]), false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [clean(22, failureNames[0], { ok: true }), false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [clean(22, failureNames[0], { finalVerdict: 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED' }), false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [clean(22, failureNames[0], { proofHash: 'bad' }), false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [clean(22, failureNames[0], {}, { errorCode: 'EACCES' }), false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [clean(0, 'LOCAL_RECOVERED', {}, { signal: 'SIGTERM' }), false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [clean(22, failureNames[0], {}, { stdout: 'malformed' }), false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [{ malformed: true }, false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
    [null, false, 'CHAT_TUNNEL_PROOF_UNAVAILABLE'],
  ];
  for (const [maintenance, ok, finalVerdict] of cases) {
    const outbound = [];
    const token = 'x'.repeat(44);
    const respond = (body, status = 200, session = 'fixture-1') => ({
      ok: status >= 200 && status < 300, status,
      headers: { get: name => name.toLowerCase() === 'mcp-session-id' ? session : '' },
      text: async () => body == null ? '' : JSON.stringify(body),
      json: async () => body,
    });
    const fetchFn = async (url, options = {}) => {
      assert.equal(new URL(url).hostname, '127.0.0.1');
      if (url.endsWith('/health')) return respond({
        ok: true, service: 'stephanos-sovereign-commander', vendorMeterRequired: false, externalSaasRelayRequired: false,
      });
      const msg = JSON.parse(options.body || '{}');
      assert.equal(options.headers.authorization, 'Bearer ' + token);
      if (msg.method === 'initialize') return respond({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-11-25' } });
      assert.equal(options.headers['mcp-session-id'], 'fixture-1');
      if (msg.method === 'notifications/initialized') return respond(null, 202);
      if (msg.method === 'tools/list') return respond({
        jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'get_config' }, { name: 'maintenance_action' }] },
      });
      if (msg.method === 'tools/call' && msg.params?.name === 'get_config') return respond({
        jsonrpc: '2.0', id: 3, result: { structuredContent: {
          ok: true, finalVerdict: 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED', proofHash: 'c'.repeat(64),
          structuredContent: { implementation: 'stephanos-local-node', vendorMeterRequired: false,
            externalSaasRelayRequired: false, sourceControlledMaintenanceOnly: true, arbitraryUnboundedCommandAllowed: false,
            mergeAuthority: false, pcRestartAuthority: false, canRunFocusedNodeTests: false },
        } },
      });
      if (msg.method === 'tools/call' && msg.params?.name === 'maintenance_action') {
        outbound.push(msg.params.arguments);
        return respond({ jsonrpc: '2.0', id: 4, result: {
          isError: maintenance?.ok === false,
          structuredContent: { structuredContent: maintenance },
        } });
      }
      throw Error('unexpected fixture request');
    };
    const result = await executeSovereignCommanderRemoteOnBattleBridge({
      schemaVersion: 'stephanos.battle-bridge-github-command.v1', requestId: 'chat-recovery-fixture',
      operation: 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION',
      repository: 'Cheekyfellastef/stephan-os', issueNumber: CANONICAL_MAILBOX_ISSUE,
      branch: 'main', operatorApproval: 'operator-approved', expectedHead: HEAD,
      expiresAt: '2026-10-01T12:00:00.000Z', remoteAction: actionId,
    }, {
      env: { USERPROFILE: 'C:\\Users\\Operator' },
      spawnSyncFn: (_exe, args) => {
        if (args.includes('branch')) return { status: 0, stdout: 'main\n', stderr: '' };
        if (args.includes('rev-parse')) return { status: 0, stdout: HEAD + '\n', stderr: '' };
        throw Error('unexpected fixture process');
      },
      readFileFn: async () => token, fetchFn,
      ensureRuntimeFn: async () => { throw Error('unexpected runtime mutation assertion'); },
    });
    assert.deepEqual(outbound, [{ actionId, expectedMain: HEAD }]);
    assert.equal(result.ok, ok, JSON.stringify(result));
    assert.equal(result.finalVerdict, finalVerdict);
    assert.equal(result.publicReceiptSafe, true);
    assert.equal(result.secretMaterialReturned, false);
    assert.doesNotMatch(JSON.stringify(result), new RegExp(token));
    if (ok) assert.equal(result.result.finalVerdict, 'CHAT_TUNNEL_LOCAL_READY_CLOUD_UNVERIFIED');
  }
});
