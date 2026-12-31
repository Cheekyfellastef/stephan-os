import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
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

import { buildSovereignCommanderCommandV1, executeSovereignCommanderCommandV1 } from './sovereignCommanderV1.mjs';
import { STEPHANOS_EXECUTION_COMMAND_FABRIC_SCHEMA, STEPHANOS_EXECUTION_SURFACE } from './stephanosExecutionCommandFabricV1.mjs';

import { chatRecoveryPlanMatchesV1, classifySovereignMaintenanceExecutionRouteV1, reviewerProbePlanMatchesV1, isConclusiveChatRecoveryReceiptV1, projectMaintenanceOwnerCustodyHoldV1 } from '../../scripts/sovereign-commander-http.mjs';

import { SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER } from './sovereignMaintenanceAdmissionV1.mjs';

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
    structuredContent: { ok,status,signal:'',errorCode:'',stdout:'OPENCLAW_CHAT_TUNNEL_V1=' + reason,stderr:'' },
  });
  const cases = [
    [envelope(0, 'LOCAL_ALREADY_READY', true), false],
    [envelope(0, 'LOCAL_RECOVERED', true), false],
    [envelope(22, 'OWNER_OR_ALIAS_UNPROVEN'), false],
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
        { stderr: 'unexpected' }, { ok: true }, { extra: 1 },
      ]) {
        const inconsistent = { ...receipt, structuredContent: { ...receipt.structuredContent, ...contradiction } };
        assert.equal(isConclusiveChatRecoveryReceiptV1(inconsistent), false, JSON.stringify(inconsistent));
      }
    }
  }
});

test('Chat recovery projects only exact nested authenticated maintenance outcomes, not cloud acceptance', async () => {
  const sessionId = 'fixture-1'; // outer transport identity, never the handler session UUID
  const actionId = 'repair-openclaw-chat-tunnel';
  const failureNames = ['OWNER_OR_ALIAS_UNPROVEN', 'PROCESS_VISIBILITY_UNPROVEN',
    'EXISTING_PROCESS_HELD', 'CUSTODY_BUSY', 'OUTCOME_UNKNOWN_NO_REPLAY', 'RECOVERY_UNVERIFIED',
    'PROFILE_UNVERIFIED', 'PATH_UNVERIFIED', 'HOST_VERSION_UNVERIFIED', 'HOST_CHECK_FAILED', 'SOURCE_CHANGED'];
  const conclusive = new Set([28, 29, 30, 32]);
  let processFixture = null, launches = 0;
  const authenticated = { isRequest: true, isNotification: false,
    transportKind: 'authenticated-http-jsonrpc', transportAuthenticated: true };
  // Exercise the real MCP handler's independently generated internal UUID,
  // actual GET_CONFIG proof, fixed-process executor and guardian's existing
  // hold projection. Only the inert child primitive is substituted.
  const handler = createSovereignCommanderMcpHandler({
    repoRoot: process.cwd(),
    withMaintenanceOwner: async (command, run) => {
      const actual = await run();
      return projectMaintenanceOwnerCustodyHoldV1(command, actual, true) || actual;
    },
    executor: (envelope, options) => executeSovereignCommanderCommandV1(envelope, {
      ...options,
      spawnSyncFn: (_executable, args) => {
        launches += 1;
        assert.ok(processFixture, 'only inert fixture may launch');
        assert.deepEqual(args.slice(0,-1), ['-NoProfile','-NonInteractive','-EncodedCommand']);
        const encoded=Buffer.from(args.at(-1),'base64').toString('utf16le');
        assert.ok(encoded.includes("& $file -ExpectedMain '"+HEAD+"'"));
        assert.ok(encoded.includes('repair-openclaw-chat-tunnel.ps1'));
        assert.ok(encoded.includes('SingleRegular($stream.SafeFileHandle)'));
        return processFixture;
      },
    }),
  });
  try {
    await handler('initialize', { protocolVersion: '2025-11-25', clientInfo: { name: 'inert-fixture' } },
      authenticated);
    await handler('notifications/initialized', {}, { ...authenticated, isRequest: false, isNotification: true });
    const advertised = await handler('tools/list', {}, authenticated);
    assert.ok(advertised.tools.some(tool => tool.name === 'get_config'));
    assert.ok(advertised.tools.some(tool => tool.name === 'maintenance_action'));
    const config = (await handler('tools/call', { name: 'get_config', arguments: {} }, authenticated)).structuredContent;
    assert.equal(config.ok, true);
    const missionId = config.command.missionId;
    assert.match(missionId, /^mcp-session-[0-9a-f-]{36}$/);
    const internalSession = missionId.slice('mcp-session-'.length);
    assert.notEqual(internalSession, sessionId);
    const execute = async (status, marker, override = {}) => {
      const before = launches;
      processFixture = { status, stdout: 'OPENCLAW_CHAT_TUNNEL_V1=' + marker, stderr: '', ...override };
      try {
        const producer = (await handler('tools/call', {
          name: 'maintenance_action', arguments: { actionId, expectedMain: HEAD },
        }, authenticated)).structuredContent;
        assert.equal(launches, before + 1);
        assert.equal(producer.command.missionId, missionId);
        assert.notEqual(producer.command.commandId, config.command.commandId);
        if (status !== 0) assert.equal(Object.hasOwn(producer, 'proofHash'), false);
        return producer;
      } finally { processFixture = null; }
    };
  // A prior release could emit these exact positives. Current guardian
  // must hold them; reconstruct historical envelopes only in the inert
  // test to prove even valid old exchange identities cannot imply success.
  const heldReady = await execute(0, 'LOCAL_ALREADY_READY');
  const heldRecovered = await execute(0, 'LOCAL_RECOVERED');
  for (const row of [heldReady,heldRecovered]) {
    assert.equal(row.ok,false);
    assert.equal(row.finalVerdict,'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED');
    assert.equal(row.blocker,SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER);
    assert.equal(Object.hasOwn(row,'proofHash'),false);
  }
  const asHistoricalPositive = row => {
    const {blocker,...historical}=row;
    return {...historical,ok:true,finalVerdict:'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'};
  };
  const successReady=asHistoricalPositive(heldReady);
  const successRecovered=asHistoricalPositive(heldRecovered);
  const failures = [];
  for (const [index, marker] of failureNames.entries()) failures.push(await execute(22 + index, marker));
  const owner = failures[0], uncertain = failures[4], sourceChanged = failures[10];
  const commandId = owner.command.commandId;
  for (const [index, row] of failures.entries()) {
    const code = 22 + index;
    assert.equal(row.structuredContent.ok, false);
    assert.equal(row.finalVerdict, conclusive.has(code)
      ? 'SOVEREIGN_COMMANDER_EXECUTION_FAILED' : 'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED');
    assert.equal(row.blocker, conclusive.has(code)
      ? 'fixed-process-exit-' + code : SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER);
  }
  const updateCommand = (row, overrides) => ({ ...row, command: { ...row.command, ...overrides } });
  const updatePlan = (row, overrides) => updateCommand(row, { plan: { ...row.command.plan, ...overrides } });
  const updateExecution = (row, overrides) => ({ ...row,
    structuredContent: { ...row.structuredContent, ...overrides } });
  const rehash = row => ({ ...row, proofHash: createHash('sha256').update(JSON.stringify({
    commandId: row.command.commandId, missionId: row.command.missionId,
    operation: row.command.operation, plan: row.command.plan,
    contentText: row.contentText, structuredContent: row.structuredContent,
  })).digest('hex') });
  const unavailable = 'CHAT_TUNNEL_PROOF_UNAVAILABLE';
  const cases = [
    [rehash(successReady), false, unavailable],
    [rehash(successRecovered), false, unavailable],
    [heldReady,false,unavailable],
    [heldRecovered,false,unavailable],
    [successReady, false, unavailable, false, { id: 9 }],
    [successReady, false, unavailable, false, { session: 'foreign' }],
    [successReady, false, unavailable, false, { isError: true }],
    [successReady, false, unavailable, false, { jsonrpc: '1.0' }],
    [successReady, false, unavailable, false, { configSession: 'foreign' }],
    [successReady, false, unavailable, false, { configId: 99 }],
    [successReady, false, unavailable, false, { configProof: 'a'.repeat(64) }],
    [{ ...successReady, proofHash: 'a'.repeat(64) }, false, unavailable],
    [{ ...successReady, structuredContent: null }, false, unavailable],
    [{ ...successReady, schemaVersion: 'foreign' }, false, unavailable],
    [updateCommand(successReady, { commandId: config.command.commandId }), false, unavailable],
    [updateCommand(successReady, { missionId: 'mcp-session-foreign' }), false, unavailable],
    [updateCommand(successReady, { operation: 'START_PROCESS' }), false, unavailable],
    [updateCommand(successReady, { dispatchAllowed: false }), false, unavailable],
    [updatePlan(successReady, { expectedMain: 'b'.repeat(40) }), false, unavailable],
    [updatePlan(successReady, { processId: 'foreign' }), false, unavailable],
    [updatePlan(successReady, { kind: 'other' }), false, unavailable],
    [updateExecution(successReady, { ok: false }), false, unavailable],
    [updateExecution(successReady, { status: null }), false, unavailable],
    [updateExecution(successReady, { stdout: 'OPENCLAW_CHAT_TUNNEL_V1=LOCAL_RECOVERED' }), false, unavailable],
    [{ ...successReady, contentText: 'contradictory' }, false, unavailable],
    [{ ...successReady, blocker: SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER }, false, unavailable],
    [{ ...successReady, vendorMeterRequired: true }, false, unavailable],
    [{ ...successReady, receiptRequired: false }, false, unavailable],
    [{ ...successReady, externalSaasRelayRequired: true }, false, unavailable],
    [rehash({ ...successReady, contentText: 'contradictory' }), false, unavailable],
    [rehash(updateExecution(successReady, { signal: null })), false, unavailable],
    [rehash(updateExecution(successReady, { errorCode: false })), false, unavailable],
    [rehash(updateExecution(successReady, { stderr: null })), false, unavailable],
    [rehash(updateExecution(successReady, { forged: true })), false, unavailable],
    [rehash(updateCommand(successReady, { missionId: 'mcp-session-foreign' })), false, unavailable],
    [rehash(updatePlan(successReady, { expectedMain: 'b'.repeat(40) })), false, unavailable],
    [{ ...owner, contentText: 'contradictory' }, false, unavailable],
    [updateExecution(owner, { signal: null }), false, unavailable],
    [updateExecution(owner, { errorCode: false }), false, unavailable],
    [updateExecution(owner, { stderr: null }), false, unavailable],
    [updateExecution(owner, { stderr: 'unexpected' }), false, unavailable],
    [updateExecution(owner, { forged: true }), false, unavailable],
    ...failures.map((row, index) => [row, false, 'CHAT_TUNNEL_' + failureNames[index], !conclusive.has(22 + index)]),
    [updatePlan(owner, { expectedMain: 'b'.repeat(40) }), false, unavailable],
    [updatePlan(owner, { processId: 'foreign' }), false, unavailable],
    [updatePlan(owner, { kind: 'other' }), false, unavailable],
    [updateCommand(owner, { commandId: commandId.replace(internalSession, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') }), false, unavailable],
    [updateCommand(owner, { missionId: 'mcp-session-foreign' }), false, unavailable],
    [updateCommand(owner, { operation: 'START_PROCESS' }), false, unavailable],
    [updateCommand(owner, { dispatchAllowed: false }), false, unavailable],
    [updateExecution(owner, { stdout: 'OPENCLAW_CHAT_TUNNEL_V1=SOURCE_CHANGED' }), false, unavailable],
    [updateExecution(owner, { status: 0 }), false, unavailable],
    [updateExecution(owner, { ok: true }), false, unavailable],
    [{ ...owner, ok: true }, false, unavailable],
    [{ ...owner, finalVerdict: 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED' }, false, unavailable],
    [{ ...owner, proofHash: 'a'.repeat(64) }, false, unavailable],
    [{ ...owner, finalVerdict: 'SOVEREIGN_COMMANDER_EXECUTION_FAILED', blocker: 'fixed-process-exit-22' }, false, unavailable],
    [{ ...uncertain, finalVerdict: 'SOVEREIGN_COMMANDER_EXECUTION_FAILED', blocker: 'fixed-process-exit-26' }, false, unavailable],
    [{ ...uncertain, blocker: 'other' }, false, unavailable],
    [{ ...sourceChanged, finalVerdict: 'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED', blocker: SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER }, false, unavailable],
    [await execute(22, failureNames[0], { error: { code: 'EACCES' } }), false, unavailable],
    [await execute(0, 'LOCAL_RECOVERED', { signal: 'SIGTERM' }), false, unavailable],
    [await execute(null, failureNames[4], { error: { code: 'ETIMEDOUT' } }), false, unavailable],
    [await execute(22, 'malformed'), false, unavailable],
    [owner, false, unavailable, false, { id: 9 }],
    [owner, false, unavailable, false, { session: 'foreign' }],
    [owner, false, unavailable, false, { isError: false }],
    [updateCommand(owner, { commandId: config.command.commandId }), false, unavailable],
    [updateCommand(owner, { commandId: commandId.replace(internalSession, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
      missionId: 'mcp-session-cccccccc-cccc-4ccc-8ccc-cccccccccccc' }), false, unavailable],
    [owner, false, unavailable, false, { configSession: 'foreign' }],
    [owner, false, unavailable, false, { configId: 99 }],
    [owner, false, unavailable, false, { configProof: 'a'.repeat(64) }],
    [owner, false, unavailable, false, { transportStatus: 503 }],
    [owner, false, unavailable, false, { transportThrow: true }],
    [owner, false, unavailable, false, { rpcError: true }],
    [{ malformed: true }, false, unavailable],
    [null, false, unavailable],
  ];
  for (const [maintenance, ok, finalVerdict, custodyHeld = false, rpc = {}] of cases) {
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
        jsonrpc: '2.0', id: rpc.configId ?? 3, result: { isError: false, structuredContent: {
          ...config, ...(rpc.configProof ? { proofHash: rpc.configProof } : {}),
        } },
      }, 200, rpc.configSession ?? sessionId);
      if (msg.method === 'tools/call' && msg.params?.name === 'maintenance_action') {
        outbound.push(msg.params.arguments);
        if (rpc.transportThrow) throw Error('synthetic transport outcome unknown');
        if (rpc.transportStatus) return respond(null, rpc.transportStatus);
        if (rpc.rpcError) return respond({ jsonrpc: '2.0', id: 4, error: { code: -32603, message: 'synthetic unknown' } });
        return respond({ jsonrpc: rpc.jsonrpc ?? '2.0', id: rpc.id ?? 4, result: {
          isError: rpc.isError ?? (maintenance?.ok === false),
          structuredContent: { structuredContent: maintenance },
        } }, 200, rpc.session ?? sessionId);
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
    assert.deepEqual(outbound, (rpc.configId || rpc.configProof || rpc.configSession) ? [] : [{ actionId, expectedMain: HEAD }]);
    assert.equal(result.ok, ok, JSON.stringify(result));
    assert.equal(result.finalVerdict, finalVerdict);
    assert.equal(result.publicReceiptSafe, true);
    assert.equal(result.secretMaterialReturned, false);
    assert.doesNotMatch(JSON.stringify(result), new RegExp(token));
    assert.equal(ok,false,'inactive source never yields current success');
    {
      assert.equal(result.retryAllowed, false);
      assert.equal(result.maintenanceCustodyHeld === true, custodyHeld);
      assert.equal(Object.hasOwn(result, 'proofHash'), false);
    }
  }
  } finally { await handler.close(); }
});


test('Chat recovery source holds the fixed wrapper and admits no unqualified private host', async () => {
  const {chatRecoveryLaunchArgsV1, CHAT_RECOVERY_PIN}=await import('./sovereignCommanderV1.mjs');
  const {readFile}=await import('node:fs/promises');
  const wrapper=await readFile(new URL('../../scripts/windows/repair-openclaw-chat-tunnel.ps1',import.meta.url),'utf8');
  assert.equal(createHash('sha256').update(wrapper.replace(/\r\n/g,'\n')).digest('hex'),CHAT_RECOVERY_PIN);
  const pinned=wrapper.slice(wrapper.indexOf('function Invoke-PinnedChatRecovery {'),wrapper.indexOf("\nif ($MyInvocation"));
  assert.match(pinned,/return 'HOST_VERSION_UNVERIFIED'/);
  assert.doesNotMatch(pinned,/Invoke-Connect|\. \$helper|Read-HostContext|Invoke-ChatRecovery/);
  assert.throws(()=>chatRecoveryLaunchArgsV1('x'));
  const args=chatRecoveryLaunchArgsV1(HEAD);
  assert.deepEqual(args.slice(0,-1),['-NoProfile','-NonInteractive','-EncodedCommand']);
  const command=Buffer.from(args.at(-1),'base64').toString('utf16le');
  assert.ok(command.includes(CHAT_RECOVERY_PIN));
  assert.ok(command.includes('info.Links != 1'));
  assert.ok(command.includes('GetFileInformationByHandle'));
  assert.ok(command.includes('$held.Add([ChatRecoveryDirectory]::Pin($ancestor,$true))'));
  assert.ok(command.indexOf('$held.Add($stream)')<command.indexOf('& $file -ExpectedMain'));
  assert.ok(command.indexOf('& $file -ExpectedMain')<command.indexOf('foreach ($handle in $held)'));
  const stderrReceipt={ok:true,structuredContent:{status:0,stdout:'OPENCLAW_CHAT_TUNNEL_V1=LOCAL_RECOVERED',stderr:'uncertain'}};
  assert.equal(isConclusiveChatRecoveryReceiptV1(stderrReceipt),false);
});
