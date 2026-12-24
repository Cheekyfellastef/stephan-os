import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHATGPT_SHARED_WORKSPACE_OWNER,
  CHATGPT_SHARED_WORKSPACE_REQUEST_MARKER,
  runChatGptSharedWorkspaceGitHubRelay,
  validateChatGptSharedWorkspaceResponseBody,
  renderChatGptSharedWorkspaceResponse,
} from './chatgpt-shared-workspace-github-relay.mjs';
import { buildUniversalProjectChatBootstrapV1 } from '../shared/agents/universalProjectChatBootstrapV1.mjs';
import { STEPHANOS_LAW_IDS, getStephanosLawById, getStephanosZeroFaffPolicy } from '../shared/runtime/stephanosLaws.mjs';

function envelope(request) {
  return `${CHATGPT_SHARED_WORKSPACE_REQUEST_MARKER}\n## Request\n\`\`\`json\n${JSON.stringify({
    schemaVersion: 'chatgpt-participant-bridge.v1',
    state: 'REQUEST_READY',
    request,
  })}\n\`\`\``;
}

function request() {
  return {
    schemaVersion: 'chatgpt-participant-bridge.v1',
    requestId: 'bootstrap-wiring-proof',
    timestampUtc: '2026-09-20T11:00:00.000Z',
    participantId: 'chatgpt-bridge',
    operation: 'READ_CURRENT_STATUS',
    recordKind: 'current-status-projection',
    relatedGoal: '#1418',
    relatedPr: '',
    correlationId: 'goal-1418-bootstrap-proof',
    boundedPayload: {},
    approvalRef: '',
    expiryUtc: '2026-09-20T12:00:00.000Z',
    redactionPolicy: 'sanitize-secrets-and-runtime-paths',
  };
}

function syncRecord(head) {
  return {
    schemaVersion: 'shared-agent-workspace-record.v1',
    kind: 'stephanos.shared_workspace.status',
    statusId: 'battle-bridge-github-sync-current',
    participantId: 'codex',
    timestampUtc: '2026-09-20T10:59:00.000Z',
    classification: 'SYNC_NO_CHANGE',
    status: 'SYNC_NO_CHANGE',
    localHeadBefore: head,
    remoteHeadObserved: head,
    repositoryIdentity: 'Cheekyfellastef/stephan-os',
    branch: 'main',
    remote: 'origin',
    taskName: 'Stephanos Battle Bridge GitHub Sync',
    syncRecordKind: 'battle-bridge-github-sync-receipt',
    proofRefs: ['receipts/battle-bridge-github-sync/current.json'],
    authority: {
      canonicalRepositoryOnly: true,
      fastForwardOnly: true,
      arbitraryShellAllowed: false,
      pushAllowed: false,
      mergeToGitHubAllowed: false,
    },
  };
}

function memoryWorkspace() {
  const records = new Map();
  return {
    receiptExistsFn: async ({ receiptId }) => records.has(`receipts/${receiptId}.json`),
    recordExistsFn: async ({ segments }) => records.has(segments.join('/')),
    writeAtomicJsonFn: async (_root, segments, record) => {
      records.set(segments.join('/'), record);
      return { ok: true, reason: 'ATOMIC_JSON_WRITTEN', bytes: 100 };
    },
  };
}

test('READ_CURRENT_STATUS carries the universal project-chat bootstrap pack from production relay wiring', async () => {
  const main = '8'.repeat(40);
  const workspace = memoryWorkspace();
  let responseBody = '';
  let bootstrapCalls = 0;

  const result = await runChatGptSharedWorkspaceGitHubRelay({
    now: new Date('2026-09-20T11:00:00.000Z'),
    paths: { repoRoot: '/repo', workspaceRoot: '/shared' },
    adapter: {
      readRequest: () => ({
        ok: true,
        body: envelope(request()),
        authorLogin: CHATGPT_SHARED_WORKSPACE_OWNER,
      }),
      writeResponse: (body) => {
        responseBody = body;
        const validation = validateChatGptSharedWorkspaceResponseBody(body);
        return { ok: validation.valid, reason: validation.valid ? 'RESPONSE_COMMENT_UPDATED' : 'RESPONSE_BODY_REJECTED' };
      },
    },
    receiptExistsFn: workspace.receiptExistsFn,
    recordExistsFn: workspace.recordExistsFn,
    writeAtomicJsonFn: workspace.writeAtomicJsonFn,
    projectionBuilder: async () => ({
      aggregationOk: true,
      aggregationReason: 'LATEST_STATUS_AGGREGATED',
      currentGoal: { kind: 'goal', title: 'Operator Attention & Completion Loop V1' },
      currentStatus: { kind: 'status', status: 'RUNNING', summary: 'Bootstrap repair active' },
      latestProof: { kind: 'proof', status: 'PASS', summary: 'Shared truth available' },
      controllerFleet: {
        schemaVersion: 'stephanos.controller-fleet-telemetry.v1',
        expectedControllerCount: 5,
        counts: { building: 2, amber: 2, red: 0, unknown: 1 },
        allCurrent: false,
        allObservedEnabled: true,
        finalVerdict: 'CONTROLLER_FLEET_ENABLED_BUT_NOT_ALL_BUILDING',
        controllers: Array.from({ length: 5 }, (_, index) => ({
          controllerId: `6a9067ac08bc8191b2d78fae5d2bfd0${index + 1}`,
          title: index === 0 ? 'Stephanos Autonomous Goal Builder' : `Stephanos Autonomous Goal Builder ${index + 1}`,
          freshness: 'CURRENT',
          activityState: index < 2 ? 'BUILDING' : index < 4 ? 'WAITING' : 'UNKNOWN',
          trafficLight: index < 2 ? 'GREEN' : index < 4 ? 'AMBER' : 'UNKNOWN',
          observedEnabled: true,
          materialActionsSucceeded: index < 2 ? 2 : 0,
          activeLaneCount: index < 2 ? 2 : 0,
          parkedLaneCount: 0,
          safeEligibleWorkRemaining: 1,
          blocker: '',
          lastMaterialActionAtUtc: '2026-09-20T10:59:30.000Z',
          exactNextAction: 'Continue.',
          proofRefs: ['proof/controller-action'],
        })),
      },
      freshnessUtc: '2026-09-20T11:00:00.000Z',
    }),
    headTruthEvidenceLoader: async () => ({ records: { sync: syncRecord(main) } }),
    projectChatBootstrapBuilder: ({ headTruth, workspaceProjection, timestampUtc }) => {
      bootstrapCalls += 1;
      assert.equal(headTruth.githubMainHead, main);
      assert.equal(headTruth.windowsCheckoutHead, main);
      assert.equal(workspaceProjection.aggregationOk, true);
      assert.equal(timestampUtc, '2026-09-20T11:00:00.000Z');
      return buildUniversalProjectChatBootstrapV1({ headTruth, workspaceProjection, timestampUtc });
    },
  });

  assert.equal(result.ok, true, `Validated response delivery failed at ${Buffer.byteLength(responseBody, 'utf8')} bytes.`);
  assert.equal(result.deliveryStatus, 'WORKSPACE_READ_PASS');
  assert.equal(bootstrapCalls, 1);
  assert.match(responseBody, /"projectChatBootstrap"/);
  assert.match(responseBody, /"UNIVERSAL_PROJECT_CHAT_BOOTSTRAP_READY"/);
  assert.match(responseBody, /"controllerFleet"/);
  assert.match(responseBody, /"CONTROLLER_FLEET_ENABLED_BUT_NOT_ALL_BUILDING"/);
  assert.match(responseBody, /"Stephanos Autonomous Goal Builder"/);
  assert.match(responseBody, new RegExp(`"sourceHead":\\s*"${main}"`));
  const blocks = [...responseBody.matchAll(/```json\s*([\s\S]*?)\s*```/gi)];
  assert.equal(blocks.length, 1);
  const response = JSON.parse(blocks[0][1]);
  const bootstrap = response.projection.projectChatBootstrap;
  assert.equal(bootstrap.currentStateRef, '#/projection');
  assert.equal(Object.hasOwn(bootstrap, 'currentState'), false);
  assert.equal(response.projection.currentGoal.title, 'Operator Attention & Completion Loop V1');
  assert.equal(response.projection.currentStatus.summary, 'Bootstrap repair active');
  assert.equal(response.projection.latestProof.summary, 'Shared truth available');
  assert.equal(response.projection.controllerFleet.controllers.length, 5);
  assert.equal(new Set(response.projection.controllerFleet.controllers.map((entry) => entry.controllerId)).size, 5);
  const policy = getStephanosZeroFaffPolicy();
  assert.deepEqual(bootstrap.zeroFaffPolicy, {
    lawId: policy.lawId,
    lawsVersion: policy.lawsVersion,
    fullDescription: policy.fullDescription,
    operatorImplication: policy.operatorImplication,
  });
  assert.match(bootstrap.zeroFaffPolicy.fullDescription, /Action first, reporting after: take the next authorized step, verify it, then report\./);
  assert.match(bootstrap.zeroFaffPolicy.fullDescription, /If blocked, retain the owner and resume condition\./);
  assert.ok(bootstrap.runbookOrder.some((entry) => entry.path === 'shared/runtime/stephanosLaws.mjs'));
  assert.ok(bootstrap.requiredBefore.includes('REQUEST_MANUAL_SETUP'));
  assert.ok(bootstrap.requiredBefore.includes('REQUEST_REPEAT_AUTHORIZATION'));
  assert.equal(bootstrap.operatingRules.standingApprovalMustBeReadNotInferred, true);
  assert.equal(bootstrap.operatingRules.operatorApprovalMayBeInferred, false);
  assert.deepEqual(response.authority, {
    arbitraryFilesystemAccess: false,
    commandExecutionAccess: false,
    sourceMutationAccess: false,
    mergeAuthority: false,
    selfApprovalAllowed: false,
  });
  assert.deepEqual(validateChatGptSharedWorkspaceResponseBody(responseBody), { valid: true, errors: [] },
    `Serialized bootstrap response is ${Buffer.byteLength(responseBody, 'utf8')} bytes.`);
});

test('large bootstrap response serialization preserves sanitized content and never relaxes the byte limit', () => {
  const rows = Array.from({ length: 20 }, () => Object.fromEntries(
    Array.from({ length: 20 }, (_, index) => [`field${index}`, 'x'.repeat(15)]),
  ));
  const body = renderChatGptSharedWorkspaceResponse({ rows });
  const json = body.match(/```json\s*([\s\S]*?)\s*```/i)[1];
  const parsed = JSON.parse(json);
  assert.deepEqual(parsed.rows, rows);
  assert.equal(json.includes('\n'), false, 'Oversized pretty JSON should use compact serialization.');
  assert.deepEqual(validateChatGptSharedWorkspaceResponseBody(body), { valid: true, errors: [] });

  const oversized = renderChatGptSharedWorkspaceResponse({
    rows: rows.map((row) => Object.fromEntries(Object.keys(row).map((key) => [key, 'x'.repeat(100)]))),
  });
  assert.equal(validateChatGptSharedWorkspaceResponseBody(oversized).valid, false);
  assert.ok(validateChatGptSharedWorkspaceResponseBody(oversized).errors.includes('response-body-too-large'));
});

test('bootstrap is ready only when canonical main, Windows checkout and Shared Workspace truth agree', () => {
  const main = 'a'.repeat(40);
  const bootstrap = buildUniversalProjectChatBootstrapV1({
    headTruth: {
      githubMainHead: main,
      windowsCheckoutHead: main,
      sourceHeadsAgree: true,
      freshness: 'CURRENT',
    },
    workspaceProjection: {
      aggregationOk: true,
      aggregationReason: 'LATEST_STATUS_AGGREGATED',
      currentGoal: { kind: 'goal', title: 'Goal #1418' },
      currentStatus: { kind: 'status', status: 'RUNNING' },
      latestProof: { kind: 'proof', status: 'PASS' },
      controllerFleet: {
        schemaVersion: 'stephanos.controller-fleet-telemetry.v1',
        expectedControllerCount: 5,
        counts: { building: 1, amber: 4, red: 0, unknown: 0 },
        allCurrent: true,
        allObservedEnabled: true,
        finalVerdict: 'CONTROLLER_FLEET_ENABLED_BUT_NOT_ALL_BUILDING',
        controllers: [{
          controllerId: 'controller-1',
          title: 'Controller One',
          freshness: 'CURRENT',
          activityState: 'BUILDING',
          trafficLight: 'GREEN',
          observedEnabled: true,
          materialActionsSucceeded: 1,
          activeLaneCount: 1,
          parkedLaneCount: 0,
          safeEligibleWorkRemaining: 0,
          blocker: '',
          lastMaterialActionAtUtc: '2026-09-20T10:59:00.000Z',
          exactNextAction: 'Continue.',
          proofRefs: ['proof/controller-1'],
        }],
      },
    },
    timestampUtc: '2026-09-20T11:00:00.000Z',
  });

  assert.equal(bootstrap.ready, true);
  assert.equal(bootstrap.finalVerdict, 'UNIVERSAL_PROJECT_CHAT_BOOTSTRAP_READY');
  assert.equal(bootstrap.sourceHead, main);
  assert.equal(bootstrap.capabilityRegistry.finalVerdict, 'STEPHANOS_CAPABILITY_REGISTRY_PASS');
  assert.equal(bootstrap.currentState.controllerFleet.expectedControllerCount, 5);
  assert.equal(bootstrap.currentState.controllerFleet.controllers[0].activityState, 'BUILDING');
  assert.equal(bootstrap.operatingRules.chatLocalMemoryIsSystemOfRecord, false);
  assert.equal(bootstrap.operatingRules.createDuplicateLaneBeforeDiscoveryAllowed, false);
  assert.equal(bootstrap.operatingRules.alternateQualifiedRouteMustBeTriedBeforeGlobalBlocker, true);
  assert.equal(bootstrap.operatingRules.workConservingControllerCycleRequired, true);
  assert.equal(bootstrap.operatingRules.safeCapacityRefillAfterMaterialActionRequired, true);
  assert.equal(bootstrap.operatingRules.waitingLaneMayTerminateControllerCycle, false);
  assert.equal(bootstrap.operatingRules.sharedWorkConservingPolicyOwnerIssue, 1947);
  assert.equal(bootstrap.operatingRules.elasticWidthPolicyOwnerIssue, 1637);
  assert.equal(bootstrap.requiredBefore.includes('CAPABILITY_DENIAL'), true);
  assert.equal(bootstrap.requiredBefore.includes('CREATE_PULL_REQUEST'), true);
  assert.equal(bootstrap.runbookOrder[1].path, 'shared/runtime/stephanosLaws.mjs');
  assert.equal(bootstrap.runbookOrder[2].path, 'docs/stephanos-laws.md');
  assert.equal(bootstrap.runbookOrder[3].path, 'shared/agents/universalProjectChatBootstrapV1.RUNBOOK.md');
  assert.deepEqual(bootstrap.zeroFaffPolicy, getStephanosZeroFaffPolicy());
});

test('bootstrap fails closed when canonical head truth is stale even if observed heads still agree', () => {
  const main = 'd'.repeat(40);
  const bootstrap = buildUniversalProjectChatBootstrapV1({
    headTruth: { githubMainHead: main, windowsCheckoutHead: main, sourceHeadsAgree: true, freshness: 'STALE' },
    workspaceProjection: { aggregationOk: true },
    timestampUtc: '2026-09-20T11:00:00.000Z',
  });
  assert.equal(bootstrap.ready, false);
  assert.equal(bootstrap.blockers.includes('CANONICAL_SOURCE_HEAD_TRUTH_NOT_CURRENT'), true);
});

test('bootstrap cannot claim readiness when the canonical no-faff law is inactive', () => {
  const law = getStephanosLawById(STEPHANOS_LAW_IDS.ZERO_FAFF_AUTOMATION);
  const originalStatus = law.status;
  try {
    law.status = 'inactive';
    const main = 'e'.repeat(40);
    const bootstrap = buildUniversalProjectChatBootstrapV1({
      headTruth: { githubMainHead: main, windowsCheckoutHead: main, sourceHeadsAgree: true, freshness: 'CURRENT' },
      workspaceProjection: { aggregationOk: true },
      timestampUtc: '2026-09-20T11:00:00.000Z',
    });
    assert.equal(bootstrap.ready, false);
    assert.equal(bootstrap.zeroFaffPolicy, null);
    assert.ok(bootstrap.blockers.includes('ZERO_FAFF_AUTOMATION_LAW_UNAVAILABLE'));
    assert.equal(bootstrap.operatingRules.operatorApprovalMayBeInferred, false);
  } finally {
    law.status = originalStatus;
  }
});

test('bootstrap fails closed instead of letting a new chat operate from stale or broken shared truth', () => {
  const bootstrap = buildUniversalProjectChatBootstrapV1({
    headTruth: {
      githubMainHead: 'b'.repeat(40),
      windowsCheckoutHead: 'c'.repeat(40),
      sourceHeadsAgree: false,
    },
    workspaceProjection: {
      aggregationOk: false,
      aggregationReason: 'SHARED_WORKSPACE_AGGREGATION_FAILED',
    },
    timestampUtc: '2026-09-20T11:00:00.000Z',
  });

  assert.equal(bootstrap.ready, false);
  assert.equal(bootstrap.finalVerdict, 'UNIVERSAL_PROJECT_CHAT_BOOTSTRAP_BLOCKED');
  assert.deepEqual(bootstrap.blockers, [
    'CANONICAL_SOURCE_HEAD_TRUTH_NOT_CURRENT',
    'CANONICAL_SOURCE_HEADS_NOT_CONVERGED',
    'SHARED_WORKSPACE_AGGREGATION_BLOCKED',
  ]);
  assert.equal(bootstrap.operatingRules.denyCapabilityBeforeDiscoveryAllowed, false);
  assert.equal(bootstrap.operatingRules.operatorApprovalMayBeInferred, false);
});
