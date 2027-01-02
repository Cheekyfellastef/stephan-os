import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { validateSharedWorkspaceRecord } from './sharedAgentWorkspaceStore.mjs';
import {
  CHATGPT_BRIDGE_FORBIDDEN_OPERATIONS,
  CHATGPT_BRIDGE_MAX_PAYLOAD_BYTES,
  CHATGPT_BRIDGE_OPERATION_RECORD_KIND_MAP,
  CHATGPT_BRIDGE_READ_OPERATIONS,
  CHATGPT_BRIDGE_RECORD_KINDS,
  CHATGPT_BRIDGE_REDACTED_TEXT,
  CHATGPT_BRIDGE_RESPONSE_STATUSES,
  CHATGPT_BRIDGE_STARFIELD_VR_TELEMETRY_OPERATION,
  CHATGPT_BRIDGE_STEPHANOS_QA_OPERATION,
  CHATGPT_BRIDGE_STEPHANOS_QA_RECORD_KIND,
  CHATGPT_BRIDGE_SHARED_CONVERSATION_TURN_OPERATION,
  CHATGPT_BRIDGE_SHARED_CONVERSATION_TURN_RECORD_KIND,
  CHATGPT_BRIDGE_TRANSPORT_STATUS,
  CHATGPT_BRIDGE_WRITE_OPERATIONS,
  CHATGPT_PARTICIPANT_BRIDGE_SCHEMA_VERSION,
  CHATGPT_BRIDGE_PARTICIPANT_ID,
  buildChatGptBridgeRecord,
  createChatGptBridgeRequest,
  createInMemoryReplayStore,
  createInertChatGptBridgeTransportAdapter,
  createSanitizedSharedWorkspaceProjection,
  readSanitizedStarfieldVrTelemetry,
  verifyChatGptBridgeRequest,
  verifyOperatorApprovalSeparation,
} from './chatGptParticipantBridgeV1.mjs';
import { createStephanosSharedConversationTurnRecord } from './stephanosSharedConversationThreadV1.mjs';
import { projectChatHandoffContinuity } from './chatHandoffContinuityV1.mjs';

// Original #1290 proof-index suites are included in this EXISTING CI-tested bridge
// entrypoint, not by editing protected .github/workflows/build-stephanos-ui.yml.
// These pure tests retain the same source ownership and fail-closed policies.
import './sharedWorkspaceProofIndexV1.test.mjs';
import './sharedWorkspaceProofIndexBridgeV1.test.mjs';
import './sharedWorkspaceProofIndexIntegrationV1.test.mjs';
import './sharedWorkspaceProofIndexScopedV1.test.mjs';
import './shared-workspace-dashboard-feed.test.mjs';

const NOW = Date.parse('2026-07-13T00:00:00.000Z');
const EXPIRY = '2026-07-13T00:10:00.000Z';

function validRequest(overrides = {}) {
  return createChatGptBridgeRequest({
    requestId: 'request-1506',
    timestampUtc: '2026-07-13T00:00:00.000Z',
    participantId: CHATGPT_BRIDGE_PARTICIPANT_ID,
    operation: 'WRITE_NEXT_ACTION_PACKET',
    recordKind: CHATGPT_BRIDGE_RECORD_KINDS.NEXT_ACTION_PACKET,
    relatedGoal: '1506',
    relatedPr: '1510',
    correlationId: 'issue-1506',
    boundedPayload: { summary: 'Propose next bounded action.', nextAction: 'Review bridge proof.' },
    expiryUtc: EXPIRY,
    ...overrides,
  });
}

function verify(request, options = {}) {
  return verifyChatGptBridgeRequest(request, { transportConfigured: true, authenticated: true, nowMs: NOW, timestampUtc: '2026-07-13T00:00:00.000Z', ...options });
}

test('V1 exposes exact read/write allowlists and no generic file or execute capability', () => {
  assert.deepEqual(CHATGPT_BRIDGE_READ_OPERATIONS, ['READ_CURRENT_STATUS', 'READ_LATEST_PROOF', 'READ_PROOF_INDEX', 'READ_OPERATOR_ATTENTION', 'READ_DELIVERY_STATUS', CHATGPT_BRIDGE_STARFIELD_VR_TELEMETRY_OPERATION]);
  assert.deepEqual(CHATGPT_BRIDGE_WRITE_OPERATIONS, [
    'WRITE_GOAL_INTENT_PROPOSAL',
    'WRITE_NEXT_ACTION_PACKET',
    'WRITE_BLOCKER_CLASSIFICATION',
    'WRITE_OPERATOR_ATTENTION_REQUEST',
    'WRITE_APPROVAL_REQUEST',
    CHATGPT_BRIDGE_STEPHANOS_QA_OPERATION,
    CHATGPT_BRIDGE_SHARED_CONVERSATION_TURN_OPERATION,
  ]);
  assert.deepEqual(CHATGPT_BRIDGE_FORBIDDEN_OPERATIONS, ['READ_FILE', 'WRITE_FILE', 'EXECUTE']);
  for (const forbidden of CHATGPT_BRIDGE_FORBIDDEN_OPERATIONS) {
    assert.equal(CHATGPT_BRIDGE_READ_OPERATIONS.includes(forbidden), false);
    assert.equal(CHATGPT_BRIDGE_WRITE_OPERATIONS.includes(forbidden), false);
  }
});

test('operation-to-record-kind authorization mapping is fixed and fail closed', () => {
  assert.equal(CHATGPT_BRIDGE_OPERATION_RECORD_KIND_MAP.WRITE_NEXT_ACTION_PACKET, CHATGPT_BRIDGE_RECORD_KINDS.NEXT_ACTION_PACKET);
  assert.equal(CHATGPT_BRIDGE_OPERATION_RECORD_KIND_MAP[CHATGPT_BRIDGE_STEPHANOS_QA_OPERATION], CHATGPT_BRIDGE_STEPHANOS_QA_RECORD_KIND);
  assert.equal(CHATGPT_BRIDGE_OPERATION_RECORD_KIND_MAP[CHATGPT_BRIDGE_SHARED_CONVERSATION_TURN_OPERATION], CHATGPT_BRIDGE_SHARED_CONVERSATION_TURN_RECORD_KIND);
  assert.equal(CHATGPT_BRIDGE_OPERATION_RECORD_KIND_MAP[CHATGPT_BRIDGE_STARFIELD_VR_TELEMETRY_OPERATION], CHATGPT_BRIDGE_RECORD_KINDS.STARFIELD_VR_TELEMETRY);
  assert.equal(verify(validRequest({ recordKind: CHATGPT_BRIDGE_RECORD_KINDS.GOAL_INTENT_PROPOSAL })).responseStatus, 'BLOCKED_RECORD_KIND_NOT_ALLOWLISTED');
  assert.equal(verify(validRequest({ operation: 'READ_FILE', recordKind: 'file' })).responseStatus, 'BLOCKED_OPERATION_NOT_ALLOWLISTED');
});

test('Stephanos Q&A operation accepts only one exact conversation-question payload and cannot fall through the generic writer', () => {
  const questionRecord = {
    schemaVersion: 'shared-agent-workspace-record.v1',
    kind: 'stephanos.shared_workspace.record.message',
    messageId: 'qa-q-test',
    participantId: CHATGPT_BRIDGE_PARTICIPANT_ID,
    recipientParticipantId: 'stephanos',
    timestampUtc: '2026-07-13T00:00:00.000Z',
    correlationId: 'stephanos-round-001',
    relatedIssue: '#1308',
    relatedPr: '#1896',
    proofRefs: ['receipts/question-test'],
    channel: 'shared-participant-qa',
    recordSubtype: CHATGPT_BRIDGE_STEPHANOS_QA_RECORD_KIND,
    subjectId: 'stephanos-round-001-q01',
    summary: 'Question for Stephanos',
    body: '{}',
    sourceMutationAllowed: false,
    commandExecutionAllowed: false,
    approvalAllowed: false,
    mergeAllowed: false,
    deploymentAllowed: false,
  };
  const qaRequest = validRequest({
    requestId: 'request-qa-1',
    operation: CHATGPT_BRIDGE_STEPHANOS_QA_OPERATION,
    recordKind: CHATGPT_BRIDGE_STEPHANOS_QA_RECORD_KIND,
    relatedGoal: '#1308',
    relatedPr: '#1896',
    correlationId: 'stephanos-round-001',
    boundedPayload: { questionRecord },
  });

  assert.equal(verify(qaRequest).responseStatus, 'BRIDGE_VERIFIED_PASS');
  assert.equal(buildChatGptBridgeRecord(qaRequest).reason, 'BLOCKED_SPECIALIZED_OPERATION_REQUIRED');
  assert.equal(verify({ ...qaRequest, boundedPayload: { questionRecord, extra: true } }).responseStatus, 'BLOCKED_PAYLOAD_UNSAFE');
  assert.equal(verify({ ...qaRequest, boundedPayload: { questionRecord: { ...questionRecord, recipientParticipantId: 'openclaw' } } }).responseStatus, 'BLOCKED_PAYLOAD_UNSAFE');
});

test('shared conversation turn delivery accepts only bounded operator or ChatGPT turns and never becomes a generic write', () => {
  const built = createStephanosSharedConversationTurnRecord({
    threadId: 'shared-thread-1506',
    turnId: 'operator-turn-001',
    senderParticipantId: 'operator',
    replyToTurnId: '',
    text: 'Keep the shared chat aligned with my current intent.',
    timestampUtc: '2026-07-13T00:00:00.000Z',
  }, {
    relatedIssue: '1506',
    relatedPr: '1510',
    proofRefs: ['receipts/operator-source-message'],
    workspaceValidationOptions: { nowMs: NOW },
  });
  assert.equal(built.valid, true, built.errors.join(', '));

  const request = validRequest({
    requestId: 'request-shared-turn-1',
    operation: CHATGPT_BRIDGE_SHARED_CONVERSATION_TURN_OPERATION,
    recordKind: CHATGPT_BRIDGE_SHARED_CONVERSATION_TURN_RECORD_KIND,
    relatedGoal: '1506',
    relatedPr: '1510',
    correlationId: 'shared-thread-1506',
    boundedPayload: {
      turnRecord: built.record,
      transportAttestation: {
        sourceSurface: 'chatgpt-web',
        sourceMessageId: 'user-message-001',
        operatorAuthored: true,
      },
    },
  });

  assert.equal(verify(request).responseStatus, 'BRIDGE_VERIFIED_PASS');
  assert.equal(buildChatGptBridgeRecord(request).reason, 'BLOCKED_SPECIALIZED_OPERATION_REQUIRED');

  assert.equal(
    verify({ ...request, boundedPayload: { ...request.boundedPayload, extra: true } }).responseStatus,
    'BLOCKED_PAYLOAD_UNSAFE',
  );
  assert.equal(
    verify({
      ...request,
      boundedPayload: {
        ...request.boundedPayload,
        transportAttestation: { ...request.boundedPayload.transportAttestation, operatorAuthored: false },
      },
    }).responseStatus,
    'BLOCKED_PAYLOAD_UNSAFE',
  );
  assert.equal(
    verify({
      ...request,
      boundedPayload: {
        ...request.boundedPayload,
        turnRecord: { ...built.record, participantId: 'stephanos' },
      },
    }).responseStatus,
    'BLOCKED_PAYLOAD_UNSAFE',
  );
});

test('schema/authentication/correlation/expiry/replay guards produce required statuses and audit receipts', () => {
  assert.equal(verify(validRequest()).responseStatus, 'BRIDGE_VERIFIED_PASS');
  assert.equal(verify(validRequest({ participantId: 'codex' })).responseStatus, 'BLOCKED_AUTHENTICATION_FAILED');
  assert.equal(verify({ ...validRequest(), schemaVersion: 'wrong' }).responseStatus, 'BLOCKED_AUTHORIZATION_FAILED');
  assert.equal(verify(validRequest({ correlationId: '' })).responseStatus, 'BLOCKED_AUTHORIZATION_FAILED');
  assert.equal(verify(validRequest({ expiryUtc: '2026-07-12T23:59:00.000Z' })).responseStatus, 'BLOCKED_EXPIRED_REQUEST');
  assert.equal(verify({ ...validRequest(), expiryUtc: 'not-a-date' }).responseStatus, 'BLOCKED_EXPIRED_REQUEST');
  assert.equal(verify({ ...validRequest(), requestId: '' }).responseStatus, 'BLOCKED_AUTHORIZATION_FAILED');
  assert.equal(verify({ ...validRequest(), requestId: 'bad request id' }).responseStatus, 'BLOCKED_AUTHORIZATION_FAILED');
  assert.equal(verify({ ...validRequest(), requestId: 'request:1506' }).responseStatus, 'BLOCKED_AUTHORIZATION_FAILED');
  assert.equal(verify({ ...validRequest(), correlationId: 'issue:1506' }).responseStatus, 'BLOCKED_AUTHORIZATION_FAILED');

  const replayStore = createInMemoryReplayStore();
  assert.equal(verify(validRequest({ requestId: 'request-replay' }), { replayStore }).responseStatus, 'BRIDGE_VERIFIED_PASS');
  const replay = verify(validRequest({ requestId: 'request-replay' }), { replayStore });
  assert.equal(replay.responseStatus, 'BLOCKED_REPLAY_DETECTED');
  assert.equal(replay.auditReceipt.accepted, false);
  assert.match(replay.auditReceiptId, /^audit-/);
});

test('payload bounds and secret-shaped data are rejected before workspace records are built', () => {
  assert.equal(verify(validRequest({ boundedPayload: { summary: 'x'.repeat(CHATGPT_BRIDGE_MAX_PAYLOAD_BYTES + 1) } })).responseStatus, 'BLOCKED_PAYLOAD_UNSAFE');
  assert.equal(verify(validRequest({ boundedPayload: { apiToken: 'ghp_1234567890abcdef' } })).responseStatus, 'BLOCKED_SECRET_SHAPED_DATA');
  assert.equal(verify(validRequest({ boundedPayload: { summary: 'contains .env path' } })).responseStatus, 'BLOCKED_SECRET_SHAPED_DATA');
  assert.equal(buildChatGptBridgeRecord(validRequest({ boundedPayload: { apiToken: 'ghp_1234567890abcdef' } })).reason, 'BLOCKED_SECRET_SHAPED_DATA');
  assert.equal(buildChatGptBridgeRecord(validRequest({ boundedPayload: { summary: 'x'.repeat(CHATGPT_BRIDGE_MAX_PAYLOAD_BYTES + 1) } })).reason, 'BLOCKED_PAYLOAD_UNSAFE');
});

test('serialized toJSON output is inspected for secret-shaped data', () => {
  const boundedPayload = {
    summary: 'Safe before serialization.',
    toJSON() {
      return { apiToken: 'ghp_1234567890abcdef' };
    },
  };
  const request = validRequest({ boundedPayload });
  assert.equal(verify(request).responseStatus, 'BLOCKED_SECRET_SHAPED_DATA');
  assert.equal(buildChatGptBridgeRecord(request).reason, 'BLOCKED_SECRET_SHAPED_DATA');
});

test('unserializable payloads fail closed without throwing', () => {
  const cyclicPayload = {};
  cyclicPayload.self = cyclicPayload;
  for (const boundedPayload of [cyclicPayload, { count: 1n }]) {
    const verified = verify(validRequest({ boundedPayload }));
    assert.equal(verified.responseStatus, 'BLOCKED_PAYLOAD_UNSAFE');
    assert.equal(verified.accepted, false);
    assert.match(verified.auditReceiptId, /^audit-/);
    assert.equal(buildChatGptBridgeRecord(validRequest({ boundedPayload })).reason, 'BLOCKED_PAYLOAD_UNSAFE');
  }
});

test('approvalRef writes require independent canonical operator proof', () => {
  const request = validRequest({ approvalRef: 'approval-1' });
  const validOperatorApproval = { participantId: 'operator-stephan', approvalRef: 'approval-1', correlationId: 'issue-1506' };

  assert.equal(verify(request).responseStatus, 'BLOCKED_APPROVAL_REQUIRED');
  assert.equal(verify(request, { operatorApproval: { approvalRef: 'approval-1', correlationId: 'issue-1506' } }).responseStatus, 'BLOCKED_APPROVAL_REQUIRED');
  assert.equal(verify(request, { operatorApproval: { ...validOperatorApproval, participantId: CHATGPT_BRIDGE_PARTICIPANT_ID } }).responseStatus, 'BLOCKED_APPROVAL_MISMATCH');
  assert.equal(verify(request, { operatorApproval: { ...validOperatorApproval, approvalRef: 'approval-2' } }).responseStatus, 'BLOCKED_APPROVAL_MISMATCH');
  assert.equal(verify(request, { operatorApproval: validOperatorApproval }).responseStatus, 'BRIDGE_VERIFIED_PASS');

  assert.equal(buildChatGptBridgeRecord(request).reason, 'BLOCKED_APPROVAL_REQUIRED');
  assert.equal(buildChatGptBridgeRecord(request, { operatorApproval: validOperatorApproval }).ok, true);
});

test('ChatGPT cannot create approval-result truth or self-approve operator decisions', () => {
  assert.equal(buildChatGptBridgeRecord(validRequest({ recordKind: 'approval-result' })).reason, 'BLOCKED_APPROVAL_REQUIRED');
  assert.deepEqual(verifyOperatorApprovalSeparation(validRequest({ approvalRef: 'approval-1' }), {}), { ok: false, responseStatus: 'BLOCKED_APPROVAL_REQUIRED' });
  assert.deepEqual(verifyOperatorApprovalSeparation(validRequest({ approvalRef: 'approval-1' }), { participantId: CHATGPT_BRIDGE_PARTICIPANT_ID, approvalRef: 'approval-1', correlationId: 'issue-1506' }), { ok: false, responseStatus: 'BLOCKED_APPROVAL_MISMATCH' });
  assert.deepEqual(verifyOperatorApprovalSeparation(validRequest({ approvalRef: 'approval-1' }), { participantId: 'operator-stephan', approvalRef: 'approval-1', correlationId: 'issue-1506' }), { ok: true, responseStatus: 'BRIDGE_VERIFIED_PASS' });
});

test('bounded record builders preserve Shared Workspace boundaries and validate canonically', () => {
  for (const [operation, recordKind] of Object.entries(CHATGPT_BRIDGE_OPERATION_RECORD_KIND_MAP)) {
    if (!operation.startsWith('WRITE_')) continue;
    const built = buildChatGptBridgeRecord(validRequest({ operation, recordKind, requestId: `request-${recordKind}` }));
    assert.equal(built.ok, true);
    assert.equal(built.record.channel, 'chatgpt-participant-bridge');
    assert.equal(built.record.participantId, CHATGPT_BRIDGE_PARTICIPANT_ID);
    assert.equal(built.record.body.includes('EXECUTE'), false);
    assert.equal(validateSharedWorkspaceRecord(built.record).valid, true);
  }
});

test('sanitized status/proof projection redacts secret-shaped strings and omits execution capability', async () => {
  const projection = await createSanitizedSharedWorkspaceProjection({
    timestampUtc: '2026-07-13T00:00:00.000Z',
    latest: {
      goal: { kind: 'goal', timestampUtc: '2026-07-13T00:00:00.000Z', title: 'ghp_1234567890abcdef', status: 'open' },
      status: { kind: 'status', timestampUtc: '2026-07-13T00:00:00.000Z', status: 'sk-12345678901234567890', summary: 'Current.' },
      proof: { kind: 'proof', timestampUtc: '2026-07-13T00:00:00.000Z', status: 'PASS', summary: 'ghp_1234567890abcdef', proofRefs: ['proof/ok', '.env'] },
    },
  });
  assert.equal(projection.schemaVersion, CHATGPT_PARTICIPANT_BRIDGE_SCHEMA_VERSION);
  assert.equal(projection.arbitraryFilesystemAccess, false);
  assert.equal(projection.commandExecutionAccess, false);
  assert.equal(projection.sourceMutationAccess, false);
  assert.equal(projection.currentGoal.title, CHATGPT_BRIDGE_REDACTED_TEXT);
  assert.equal(projection.currentStatus.status, CHATGPT_BRIDGE_REDACTED_TEXT);
  assert.equal(projection.latestProof.summary, CHATGPT_BRIDGE_REDACTED_TEXT);
  assert.deepEqual(projection.latestProof.proofRefs, ['proof/ok']);
});

test('blocked workspace aggregation returns a bounded fail-closed projection', async () => {
  const projection = await createSanitizedSharedWorkspaceProjection({
    workspaceRoot: process.cwd(),
    repoRoot: process.cwd(),
    timestampUtc: '2026-07-13T00:00:00.000Z',
  });
  assert.equal(projection.aggregationOk, false);
  assert.equal(projection.aggregationReason, 'WORKSPACE_PATH_INSIDE_REPOSITORY');
  assert.equal(projection.aggregationVerdict, 'SHARED_WORKSPACE_AGGREGATION_BLOCKED');
  assert.equal(projection.currentGoal, null);
  assert.equal(projection.currentStatus, null);
  assert.equal(projection.latestProof, null);
});

test('workspace aggregation exceptions return a bounded fail-closed projection', async () => {
  const root = await mkdtemp(join(tmpdir(), 'chatgpt-bridge-v1-'));
  const fileRoot = join(root, 'not-a-directory');
  await writeFile(fileRoot, 'occupied', 'utf8');
  try {
    const projection = await createSanitizedSharedWorkspaceProjection({
      workspaceRoot: fileRoot,
      repoRoot: process.cwd(),
      timestampUtc: '2026-07-13T00:00:00.000Z',
    });
    assert.equal(projection.aggregationOk, false);
    assert.equal(projection.aggregationReason, 'SHARED_WORKSPACE_AGGREGATION_FAILED');
    assert.equal(projection.aggregationVerdict, 'SHARED_WORKSPACE_AGGREGATION_BLOCKED');
    assert.equal(projection.currentGoal, null);
    assert.equal(projection.currentStatus, null);
    assert.equal(projection.latestProof, null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Starfield VR telemetry read exposes current and recent Shared Workspace evidence without host paths', async () => {
  const root = await mkdtemp(join(tmpdir(), 'chatgpt-starfield-vr-'));
  const performanceRoot = join(root, 'vr', 'performance');
  await mkdir(performanceRoot, { recursive: true });
  try {
    await writeFile(join(performanceRoot, 'current.json'), JSON.stringify({
      schemaVersion: 'stephanos.starfield-vr-telemetry-report.v1',
      generatedAtUtc: '2026-10-02T00:30:00.000Z',
      sessionId: 'starfield-vr-performance-20261002-003000',
      verdict: 'STARFIELD_VR_TELEMETRY_REPORT_READY',
      headline: {
        provider: 'mutar-openxr',
        providerIdentityStatus: 'VERIFIED_PROVIDER',
        sessionOutcome: 'CRASHED',
        partialTelemetry: true,
        focus: 'CRASH_FORENSICS',
        signals: ['starfield-vr-crash-observed', 'vram-pressure-high'],
        sampleCount: 73,
        avgGpuUtilPct: 79.4,
        maxGpuUtilPct: 100,
        maxGpuMemoryPct: 98.3,
        avgSystemCpuPct: 44.2,
        maxLlamaServerCount: 1,
        airLinkRuntimeSamplePct: 100,
        minGameDriveFreeGiB: 190.6,
        minGameDriveFreePct: 10.2,
        maxGameDriveLatencyMs: 1.2,
        maxGameDriveQueueLength: 4,
        maxPagesPerSec: 1100,
        crashEvidenceCount: 1,
        projectLoopState: 'MEASURE_GAPS_THEN_EXPERIMENT',
        projectTelemetryGapCount: 5,
        projectNextExperiment: 'Capture frame timing',
        topRecommendation: 'Park local AI',
      },
      summary: {
        crashEvidence: [{
          eventId: 1000,
          providerName: 'Application Error',
          timeCreatedUtc: '2026-10-02T00:29:58.000Z',
          message: 'Faulting module name: RuntimeIPCServiceClient_64.dll, Exception code: 0xc0000409, Fault offset: 0x0000000000248541, path C:\\Program Files\\Oculus\\Support\\oculus-runtime',
        }],
      },
    }));
    await writeFile(join(performanceRoot, 'history-index.json'), JSON.stringify({
      schemaVersion: 'stephanos.starfield-vr-telemetry-history-index.v1',
      sessionCount: 2,
      newestSessionId: 'starfield-vr-performance-20261002-003000',
      rawTelemetryAlreadyCanonicalInSharedWorkspace: true,
      sessions: [{
        sessionId: 'starfield-vr-performance-20261002-003000',
        generatedAtUtc: '2026-10-02T00:30:00.000Z',
        provider: 'mutar-openxr',
        providerIdentityStatus: 'VERIFIED_PROVIDER',
        sessionOutcome: 'CRASHED',
        partialTelemetry: true,
        sampleCount: 73,
        maxGpuMemoryPct: 98.3,
        crashEvidenceCount: 1,
      }],
    }));

    const projection = await readSanitizedStarfieldVrTelemetry({
      workspaceRoot: root,
      repoRoot: process.cwd(),
    });
    assert.equal(projection.aggregationOk, true);
    assert.equal(projection.current.provider, 'mutar-openxr');
    assert.equal(projection.current.sessionOutcome, 'CRASHED');
    assert.equal(projection.current.crashEvidence[0].moduleName, 'RuntimeIPCServiceClient_64.dll');
    assert.equal(projection.current.crashEvidence[0].exceptionCode, '0xc0000409');
    assert.equal(projection.current.crashEvidence[0].faultOffset, '0x0000000000248541');
    assert.equal(projection.history.sessionCount, 2);
    assert.equal(projection.history.rawTelemetryAlreadyCanonicalInSharedWorkspace, true);
    assert.equal(projection.recentSessions.length, 1);
    assert.doesNotMatch(JSON.stringify(projection), /C:\\\\Program Files|oculus-runtime/i);
    assert.equal(projection.authority.commandExecutionAccess, false);
    assert.equal(projection.authority.sourceMutationAccess, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('inert transport adapter never opens a socket and reports transport not configured', async () => {
  const transport = createInertChatGptBridgeTransportAdapter();
  assert.equal(transport.inert, true);
  assert.equal(transport.opensSocket, false);
  assert.equal(transport.bindsNetworkInterface, false);
  const response = await transport.send(validRequest());
  assert.equal(response.responseStatus, CHATGPT_BRIDGE_TRANSPORT_STATUS);
  assert.equal(CHATGPT_BRIDGE_RESPONSE_STATUSES.includes(CHATGPT_BRIDGE_TRANSPORT_STATUS), true);
});


test('scoped delivery reads require exact bounded subject identity', () => {
  const statusSubject = {
    repository: 'Cheekyfellastef/stephan-os',
    prNumber: 1668,
    mergeCommit: 'b83f7df46d9d52233f0b4f5dc2e034f50c0bae93',
    deploymentHead: 'c094260434fbe7cf35b9472f69ed07099216da0c',
    deploymentRequestId: 'req-1507-deploy-1668-20260806T1459Z',
    featureId: 'music-tile-auto-url-artwork',
  };
  const accepted = verify(validRequest({
    operation: 'READ_DELIVERY_STATUS',
    recordKind: CHATGPT_BRIDGE_RECORD_KINDS.DELIVERY_STATUS,
    boundedPayload: { statusSubject },
  }));
  assert.equal(accepted.responseStatus, 'BRIDGE_VERIFIED_PASS');
  assert.equal(CHATGPT_BRIDGE_OPERATION_RECORD_KIND_MAP.READ_DELIVERY_STATUS, CHATGPT_BRIDGE_RECORD_KINDS.DELIVERY_STATUS);

  const missingDeploymentHead = verify(validRequest({
    operation: 'READ_DELIVERY_STATUS',
    recordKind: CHATGPT_BRIDGE_RECORD_KINDS.DELIVERY_STATUS,
    boundedPayload: { statusSubject: { ...statusSubject, deploymentHead: undefined } },
  }));
  assert.equal(missingDeploymentHead.responseStatus, 'BLOCKED_PAYLOAD_UNSAFE');

  const rejected = verify(validRequest({
    operation: 'READ_DELIVERY_STATUS',
    recordKind: CHATGPT_BRIDGE_RECORD_KINDS.DELIVERY_STATUS,
    boundedPayload: { statusSubject: { ...statusSubject, command: 'dir' } },
  }));
  assert.equal(rejected.responseStatus, 'BLOCKED_PAYLOAD_UNSAFE');
});


test('controller fleet projection is sanitized and exposed to ChatGPT from Shared Workspace dashboard truth', async () => {
  const projection = await createSanitizedSharedWorkspaceProjection({
    timestampUtc: '2026-09-26T00:30:00.000Z',
    latest: {
      goal: { kind: 'goal', timestampUtc: '2026-09-26T00:30:00.000Z', title: 'Controller fleet telemetry', status: 'open' },
      status: { kind: 'status', timestampUtc: '2026-09-26T00:30:00.000Z', status: 'CURRENT', summary: 'Fleet telemetry current.' },
      proof: { kind: 'proof', timestampUtc: '2026-09-26T00:30:00.000Z', status: 'PASS', summary: 'Fleet telemetry proof.', proofRefs: ['proof/fleet'] },
    },
    dashboardFeed: {
      projection: {
        controllerFleet: {
          schemaVersion: 'stephanos.controller-fleet-telemetry.v1',
          expectedControllerCount: 5,
          counts: { building: 1, amber: 3, red: 0, unknown: 1 },
          allCurrent: false,
          allObservedEnabled: true,
          finalVerdict: 'CONTROLLER_FLEET_ENABLED_BUT_NOT_ALL_BUILDING',
          controllers: [{
            controllerId: '6a9067ac08bc8191b2d78fae5d2bfd01',
            title: 'Stephanos Autonomous Goal Builder',
            freshness: 'CURRENT',
            activityState: 'BUILDING',
            trafficLight: 'GREEN',
            observedEnabled: true,
            executionState: 'RUNNING',
            materialActionsSucceeded: 2,
            goalsAdvanced: 1,
            sourceChanges: 1,
            reviewsAdvanced: 1,
            mergesCompleted: 0,
            activeLanes: ['lane-1', 'lane-2'],
            parkedLanes: [],
            safeEligibleWorkRemaining: 3,
            blocker: '',
            lastMaterialActionAtUtc: '2026-09-26T00:29:00.000Z',
            proofRefs: ['proof/controller-action', '.env'],
            exactNextAction: 'Refill safe capacity.',
          }],
        },
      },
    },
  });
  assert.equal(projection.controllerFleet.expectedControllerCount, 5);
  assert.equal(projection.controllerFleet.counts.building, 1);
  assert.equal(projection.controllerFleet.controllers[0].activityState, 'BUILDING');
  assert.equal(projection.controllerFleet.controllers[0].activeLaneCount, 2);
  assert.deepEqual(projection.controllerFleet.controllers[0].proofRefs, ['proof/controller-action']);
  assert.equal('activeLanes' in projection.controllerFleet.controllers[0], false);
});


test('native ChatGPT handoff rejection selects the proven Sovereign Relay fast carrier without widening authority', () => {
  const continuity = projectChatHandoffContinuity({
    directHandoffStatus: 'REJECTED',
    sovereignRelay: {
      daemonHealthy: true,
      carrierHealthy: true,
      heartbeatAtUtc: '2026-10-03T17:29:55.000Z',
      deliveryState: 'FAST_ACTIVE',
      scheduledMailboxFallbackExpected: true,
    },
  }, { nowMs: Date.parse('2026-10-03T17:30:00.000Z') });
  assert.equal(continuity.directHandoffFailedBeforeReceipt, true);
  assert.equal(continuity.selectedRoute, 'SOVEREIGN_RELAY_FAST_CARRIER');
  assert.equal(continuity.sameTaskIdentityRequired, true);
  assert.equal(continuity.duplicateDispatchAllowed, false);
  assert.equal(continuity.authorityWideningAllowed, false);
  assert.equal(continuity.operatorActionRequired, false);
});

test('ChatGPT bridge projection turns a rejected native handoff into guarded mailbox continuity when the fast carrier is not proven', async () => {
  const projection = await createSanitizedSharedWorkspaceProjection({
    timestampUtc: '2026-10-03T17:30:00.000Z',
    directHandoffStatus: 'REJECTED',
    scheduledMailboxAvailable: true,
    latest: {
      goal: { kind: 'goal', timestampUtc: '2026-10-03T17:30:00.000Z', title: 'Handoff continuity', status: 'open' },
      status: { kind: 'status', timestampUtc: '2026-10-03T17:30:00.000Z', status: 'CURRENT', summary: 'Mailbox continuity available.' },
      proof: { kind: 'proof', timestampUtc: '2026-10-03T17:30:00.000Z', status: 'PASS', summary: 'Guarded route proof.', proofRefs: ['proof/handoff-continuity'] },
    },
  });
  assert.equal(projection.handoffContinuity.directHandoffFailedBeforeReceipt, true);
  assert.equal(projection.handoffContinuity.selectedRoute, 'SCHEDULED_GITHUB_MAILBOX');
  assert.equal(projection.handoffContinuity.operatorActionRequired, false);
  assert.equal(projection.handoffContinuity.mergeAuthorityAdded, false);
});


test('bridge preserves omitted legacy status but fails closed on explicitly malformed status', async () => {
  const base = { timestampUtc: '2026-10-03T17:30:00.000Z', scheduledMailboxAvailable: true };
  const omitted = await createSanitizedSharedWorkspaceProjection(base);
  assert.equal(omitted.handoffContinuity.selectedRoute, 'SCHEDULED_GITHUB_MAILBOX');
  for (const status of [undefined, null, '', ['UNAVAILABLE'], ['ACCEPTED']]) {
    const projected = await createSanitizedSharedWorkspaceProjection({ ...base, directHandoffStatus: status });
    assert.equal(projected.handoffContinuity.directHandoffStatus, 'UNKNOWN');
    assert.equal(projected.handoffContinuity.selectedRoute, 'HOLD_ORIGINAL_HANDOFF_RECONCILIATION');
    assert.equal(projected.handoffContinuity.duplicateDispatchAllowed, false);
  }
});


test('participant bridge requires explicit literal configured transport before request acceptance',()=>{
 const request=validRequest();
 const replayStore=createInMemoryReplayStore();
 const base={authenticated:true,nowMs:NOW,replayStore};
 for(const options of [base,...[undefined,null,false,0,1,'true',{}].map(transportConfigured=>({...base,transportConfigured}))]){
  const result=verifyChatGptBridgeRequest(request,options);
  assert.equal(result.responseStatus,CHATGPT_BRIDGE_TRANSPORT_STATUS);
  assert.equal(result.accepted,false);
  assert.deepEqual(replayStore.snapshot(),[]);
 }
 const accepted=verifyChatGptBridgeRequest(request,{...base,transportConfigured:true});
 assert.equal(accepted.responseStatus,'BRIDGE_VERIFIED_PASS');assert.equal(accepted.accepted,true);
 assert.deepEqual(replayStore.snapshot(),[request.requestId]);
 assert.equal(verifyChatGptBridgeRequest(request,{...base,transportConfigured:true}).responseStatus,'BLOCKED_REPLAY_DETECTED');
});
