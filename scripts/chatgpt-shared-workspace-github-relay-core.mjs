#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { resolveOpenClawGatewayWindowsExecutable } from '../shared/agents/openClawGatewayStartup.mjs';
import { fileURLToPath } from 'node:url';
import {
  deliverSharedConversationWithFailover,
  describeSharedConversationRouteInventory,
  SHARED_CONVERSATION_ROUTE_IDS,
} from '../shared/agents/chatGptSharedConversationRouteMeshV1.mjs';

import {
  CHATGPT_BRIDGE_PARTICIPANT_ID,
  CHATGPT_PARTICIPANT_BRIDGE_SCHEMA_VERSION,
  CHATGPT_BRIDGE_READ_OPERATIONS,
  CHATGPT_BRIDGE_STARFIELD_VR_TELEMETRY_OPERATION,
  CHATGPT_BRIDGE_STEPHANOS_QA_OPERATION,
  CHATGPT_BRIDGE_SHARED_CONVERSATION_TURN_OPERATION,
  buildChatGptBridgeRecord,
  createInMemoryReplayStore,
  createSanitizedSharedWorkspaceProjection,
  readSanitizedStarfieldVrTelemetry,
  verifyChatGptBridgeRequest,
} from '../shared/agents/chatGptParticipantBridgeV1.mjs';
import {
  buildScopedDeliveryStatusProjection,
  loadScopedDeliveryStatusEvidence,
} from '../shared/agents/sharedWorkspaceScopedDeliveryStatusV1.mjs';
import {
  buildSharedWorkspaceHeadTruthProjection,
  loadSharedWorkspaceHeadTruthEvidence,
} from '../shared/agents/sharedWorkspaceHeadTruthV1.mjs';
import { buildUniversalProjectChatBootstrapV1 } from '../shared/agents/universalProjectChatBootstrapV1.mjs';
import {
  DEFAULT_STALE_AFTER_MS,
  SHARED_WORKSPACE_RECORD_KINDS,
  createSharedWorkspaceEventRecord,
  createSharedWorkspaceReceiptRecord,
  listLatestSharedWorkspaceParticipantStatuses,
  resolveSharedWorkspacePath,
  validateSharedWorkspaceRecord,
  validateSharedWorkspaceWriteAncestors,
  writeAtomicJson,
} from '../shared/agents/sharedAgentWorkspaceStore.mjs';
import {
  decodeStephanosWorkspaceAnswerRecordByLineage,
  decodeStephanosWorkspaceQuestionRecordByLineage,
} from '../shared/agents/stephanosSharedWorkspaceConversationAdapterV1.mjs';
import {
  answerStephanosWorkspaceQuestionRecord,
  isStephanosSharedParticipantSecretShapedText,
} from '../shared/agents/stephanosSharedParticipantLiveQaV1.mjs';
import { publishBrokeredGithubMutation, readBrokeredGithubJson } from '../shared/agents/githubObservationBrokerV1.mjs';
import {
  buildRecurringCapabilityCalibrationReadinessV1,
} from '../shared/agents/recurringMultiAgentCapabilityCalibrationV1.mjs';
import {
  decodeStephanosSharedConversationTurnRecord,
  createStephanosSharedConversationTurnRecord,
  STEPHANOS_SHARED_CONVERSATION_OPENCLAW_PARTICIPANTS,
} from '../shared/agents/stephanosSharedConversationThreadV1.mjs';
import {
  persistStephanosConversationCanvasFromPersistedQaV1,
} from '../shared/agents/stephanosSharedParticipantRelayCanvasPersistenceV1.mjs';

export const CHATGPT_SHARED_WORKSPACE_GITHUB_RELAY_SCHEMA = 'stephanos.chatgpt-shared-workspace-github-relay.v1';
export const CHATGPT_SHARED_WORKSPACE_REPOSITORY = 'Cheekyfellastef/stephan-os';
export const CHATGPT_SHARED_WORKSPACE_ISSUE = 1506;
export const CHATGPT_SHARED_WORKSPACE_OWNER = 'Cheekyfellastef';
export const CHATGPT_SHARED_WORKSPACE_REQUEST_COMMENT_ID = 4995844144;
export const CHATGPT_SHARED_WORKSPACE_RESPONSE_COMMENT_ID = 4995847261;
export const CHATGPT_SHARED_WORKSPACE_REQUEST_MARKER = '<!-- stephanos-chatgpt-shared-workspace-request-v1 -->';
export const CHATGPT_SHARED_WORKSPACE_RESPONSE_MARKER = '<!-- stephanos-chatgpt-shared-workspace-response-v1 -->';

const MAX_COMMENT_BYTES = 12 * 1024;
const SAFE_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,80}$/i;
const UNSAFE_REMOTE_TEXT = /(?:BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY|xox[baprs]-|gh[pousr]_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{20,}|[a-z]:\\|\\\\|\/(?:users|home|workspace|tmp)\/)/i;
const TERMINAL_QA_REJECTIONS = new Set([
  'WORKSPACE_QA_QUESTION_REJECTED',
  'WORKSPACE_QA_LINEAGE_REJECTED',
  'WORKSPACE_QA_EXISTING_QUESTION_CONFLICT',
  'WORKSPACE_QA_EXISTING_ANSWER_REJECTED',
  'WORKSPACE_QA_ANSWER_REJECTED',
  'WORKSPACE_SHARED_TURN_REJECTED',
  'WORKSPACE_SHARED_TURN_LINEAGE_REJECTED',
  'WORKSPACE_SHARED_TURN_EXISTING_CONFLICT',
]);

function text(value, fallback = '') {
  const normalized = String(value ?? '').trim();
  return normalized || fallback;
}

function safeId(value, fallback = '') {
  const normalized = text(value);
  return SAFE_ID_PATTERN.test(normalized) ? normalized : fallback;
}

function bounded(value, limit = 500) {
  const normalized = text(value);
  return normalized.length > limit ? `${normalized.slice(0, limit)}...` : normalized;
}

function digest(value) {
  return createHash('sha256').update(String(value ?? '')).digest('hex');
}

function deepSanitize(value, depth = 0) {
  if (depth > 6) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.slice(0, 20).map((entry) => deepSanitize(entry, depth + 1));
  if (!value || typeof value !== 'object') {
    if (typeof value !== 'string') return value;
    return UNSAFE_REMOTE_TEXT.test(value) ? '[REDACTED]' : bounded(value, 1000);
  }
  const out = {};
  for (const [key, child] of Object.entries(value).slice(0, 40)) out[key] = deepSanitize(child, depth + 1);
  return out;
}

function sameJson(left, right) {
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function compactProjectChatBootstrap(bootstrap = null) {
  if (!bootstrap || typeof bootstrap !== 'object' || Array.isArray(bootstrap)) return null;
  const registry = bootstrap.capabilityRegistry && typeof bootstrap.capabilityRegistry === 'object'
    ? bootstrap.capabilityRegistry
    : {};
  return Object.freeze({
    schemaVersion: text(bootstrap.schemaVersion),
    ownerIssue: Number.isInteger(bootstrap.ownerIssue) ? bootstrap.ownerIssue : null,
    generatedAtUtc: text(bootstrap.generatedAtUtc),
    sourceHead: text(bootstrap.sourceHead),
    windowsCheckoutHead: text(bootstrap.windowsCheckoutHead),
    sourceHeadsAgree: bootstrap.sourceHeadsAgree === true,
    ready: bootstrap.ready === true,
    finalVerdict: text(bootstrap.finalVerdict),
    blockers: Object.freeze(Array.isArray(bootstrap.blockers) ? bootstrap.blockers.map(String).slice(0, 12) : []),
    zeroFaffPolicy: bootstrap.zeroFaffPolicy && typeof bootstrap.zeroFaffPolicy === 'object'
      ? Object.freeze({
        lawId: text(bootstrap.zeroFaffPolicy.lawId),
        lawsVersion: text(bootstrap.zeroFaffPolicy.lawsVersion),
        fullDescription: text(bootstrap.zeroFaffPolicy.fullDescription),
        operatorImplication: text(bootstrap.zeroFaffPolicy.operatorImplication),
      })
      : null,
    runbookOrder: Object.freeze(Array.isArray(bootstrap.runbookOrder)
      ? bootstrap.runbookOrder.slice(0, 8).map((entry) => Object.freeze({
        order: Number.isInteger(entry?.order) ? entry.order : null,
        path: text(entry?.path),
      }))
      : []),
    requiredBefore: Object.freeze(Array.isArray(bootstrap.requiredBefore) ? bootstrap.requiredBefore.map(String).slice(0, 16) : []),
    discovery: bootstrap.discovery && typeof bootstrap.discovery === 'object' ? Object.freeze({ ...bootstrap.discovery }) : null,
    // READ_CURRENT_STATUS already carries this state in the enclosing projection.
    // Keep one copy so ordinary fleet evidence cannot crowd out startup policy.
    currentStateRef: '#/projection',
    capabilityRegistry: Object.freeze({
      schemaVersion: text(registry.schemaVersion),
      registryVersion: text(registry.registryVersion),
      sourceHead: text(registry.sourceHead),
      capabilityCount: Number.isInteger(registry.capabilityCount) ? registry.capabilityCount : 0,
      finalVerdict: text(registry.finalVerdict),
      capabilities: Object.freeze(Array.isArray(registry.capabilities)
        ? registry.capabilities.slice(0, 32).map((capability) => Object.freeze({
          capabilityId: text(capability?.capabilityId),
          discoveryRoute: text(capability?.discoveryRoute),
        }))
        : []),
    }),
    operatingRules: bootstrap.operatingRules && typeof bootstrap.operatingRules === 'object'
      ? Object.freeze({ ...bootstrap.operatingRules })
      : null,
  });
}

function compactCapabilityCalibration(readiness = null) {
  if (!readiness || typeof readiness !== 'object' || Array.isArray(readiness)) return null;
  const participants = Array.isArray(readiness.participants) ? readiness.participants : [];
  const dueParticipantIds = Array.isArray(readiness.dueParticipantIds)
    ? readiness.dueParticipantIds.slice(0, 32).map((value) => safeId(value)).filter(Boolean)
    : [];
  const dueSet = new Set(dueParticipantIds);
  return Object.freeze({
    verdict: text(readiness.verdict),
    dueParticipantIds: Object.freeze(dueParticipantIds),
    currentParticipantIds: Object.freeze(participants
      .map((participant) => safeId(participant?.participantId))
      .filter((participantId) => participantId && !dueSet.has(participantId))
      .slice(0, 32)),
    authorityWidening: false,
  });
}

function qaReplayIdentity(record = {}) {
  try {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
    if (text(record.recordSubtype) !== 'conversation-question') return null;
    const body = JSON.parse(String(record.body ?? ''));
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    if (body.subtype !== 'conversation-question' || !body.payload || typeof body.payload !== 'object' || Array.isArray(body.payload)) return null;
    const { createdAtUtc: _createdAtUtc, ...payload } = body.payload;
    return Object.freeze({
      schemaVersion: record.schemaVersion,
      kind: record.kind,
      messageId: record.messageId,
      participantId: record.participantId,
      recipientParticipantId: record.recipientParticipantId,
      correlationId: record.correlationId,
      relatedIssue: record.relatedIssue,
      relatedPr: record.relatedPr,
      channel: record.channel,
      recordSubtype: record.recordSubtype,
      subjectId: record.subjectId,
      summary: record.summary,
      body: Object.freeze({
        schemaVersion: body.schemaVersion,
        subtype: body.subtype,
        payload: Object.freeze(payload),
      }),
      sourceMutationAllowed: record.sourceMutationAllowed,
      commandExecutionAllowed: record.commandExecutionAllowed,
      approvalAllowed: record.approvalAllowed,
      mergeAllowed: record.mergeAllowed,
      deploymentAllowed: record.deploymentAllowed,
    });
  } catch {
    return null;
  }
}

function sameQaReplayIdentity(left, right) {
  const leftIdentity = qaReplayIdentity(left);
  const rightIdentity = qaReplayIdentity(right);
  return Boolean(leftIdentity && rightIdentity && sameJson(leftIdentity, rightIdentity));
}

function staleQaQuestion(record = {}, nowMs = Date.now()) {
  const recordMs = Date.parse(text(record.timestampUtc));
  return Number.isFinite(recordMs) && Number.isFinite(nowMs) && nowMs - recordMs > DEFAULT_STALE_AFTER_MS;
}

function staleQaReplayEligible(record = {}, nowMs = Date.now()) {
  if (!staleQaQuestion(record, nowMs)) return false;
  const decoded = decodeStephanosWorkspaceQuestionRecordByLineage(record, {
    workspaceValidationOptions: { nowMs },
  });
  return decoded.valid === false
    && Array.isArray(decoded.errors)
    && decoded.errors.length === 1
    && decoded.errors[0] === 'workspace:stale-record';
}


const OPENCLAW_CONVERSATION_RPC_METHOD = 'stephanos-builder-provider.sharedConversation';
const OPENCLAW_CONVERSATION_RPC_SCHEMA = 'stephanos.openclaw-shared-conversation-gateway.v1';

// Fixed Gateway method only. No arbitrary process, file, shell or source-write request.
export function callOpenClawSharedConversationGateway(params, {
  spawnSyncFn = spawnSync, env = process.env, platform = process.platform,
  existsSyncFn,
} = {}) {
  const gatewayArgs = [
    'gateway', 'call', OPENCLAW_CONVERSATION_RPC_METHOD,
    '--params', JSON.stringify(params), '--timeout', '15000', '--json',
  ];
  let command = env.STEPHANOS_OPENCLAW_EXECUTABLE || 'openclaw';
  let args = gatewayArgs;
  if (platform === 'win32') {
    // Windows .cmd/.bat shims cannot be launched with shell:false.
    // Reuse the installed Gateway's existing resolver, but allow only a
    // direct Node entrypoint or native executable for JSON-bearing RPC args.
    // Never interpolate an untrusted conversation turn into cmd.exe.
    const runner = resolveOpenClawGatewayWindowsExecutable({
      env, ...(existsSyncFn ? { existsSync: existsSyncFn } : {}),
    });
    if (!runner.ok || !['node-entrypoint', 'native-executable'].includes(runner.strategy)) {
      return { success: false, blocker: 'OPENCLAW_CONVERSATION_SAFE_WINDOWS_RUNNER_UNAVAILABLE' };
    }
    command = runner.command;
    args = runner.strategy === 'node-entrypoint'
      ? [runner.resolvedOpenClawPath, ...gatewayArgs]
      : gatewayArgs;
  }
  const executed = spawnSyncFn(command, args, {
    encoding: 'utf8', shell: false, windowsHide: true,
    timeout: 18_000, maxBuffer: 32 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (executed?.error || executed?.status !== 0) {
    return { success: false, blocker: 'OPENCLAW_CONVERSATION_GATEWAY_CALL_FAILED' };
  }
  try {
    const value = JSON.parse(String(executed.stdout || ''));
    return value?.schemaVersion === OPENCLAW_CONVERSATION_RPC_SCHEMA ? value : value?.result;
  } catch {
    return { success: false, blocker: 'OPENCLAW_CONVERSATION_GATEWAY_JSON_INVALID' };
  }
}

function validOpenClawGatewayReply(reply, params) {
  return reply?.schemaVersion === OPENCLAW_CONVERSATION_RPC_SCHEMA
    && reply.success === true
    && reply.executionSurface === 'openclaw-gateway-plugin'
    && /^openclaw-gateway:[1-9][0-9]*$/.test(text(reply.providerInstance))
    && reply.requestId === params.requestId
    && reply.messageId === params.messageId
    && reply.threadId === params.threadId
    && reply.turnId === params.turnId
    && reply.relatedIssue === params.relatedIssue
    && typeof reply.replyText === 'string'
    && reply.replyText.length > 0 && reply.replyText.length <= 300
    && reply.sourceHeadProven === false && reply.modelResponseProven === false
    && reply.arbitraryShellAllowed === false && reply.sourceMutationAllowed === false
    && reply.mergeAuthority === false;
}

function sharedConversationTurnSegments(turnRecord = {}) {
  return ['inbox', `shared-turn-${digest(text(turnRecord.messageId)).slice(0, 24)}.json`];
}

function sharedConversationTurnLineageMatches(request = {}, turnRecord = {}) {
  return ['operator', CHATGPT_BRIDGE_PARTICIPANT_ID].includes(text(turnRecord.participantId))
    && text(turnRecord.correlationId) === text(request.correlationId)
    && text(turnRecord.relatedIssue) === text(request.relatedGoal)
    && text(turnRecord.relatedPr) === text(request.relatedPr)
    && text(turnRecord.channel) === 'shared-stephanos-chat'
    && text(turnRecord.recordSubtype) === 'conversation-turn';
}

function qaQuestionSegments(questionRecord = {}) {
  return ['inbox', `qa-question-${digest(text(questionRecord.messageId)).slice(0, 24)}.json`];
}

function qaAnswerSegments(questionRecord = {}) {
  return ['outbox', `qa-answer-${digest(text(questionRecord.messageId)).slice(0, 24)}.json`];
}

function qaRequestLineageMatches(request = {}, questionRecord = {}) {
  return text(questionRecord.participantId) === CHATGPT_BRIDGE_PARTICIPANT_ID
    && text(questionRecord.recipientParticipantId).toLowerCase() === 'stephanos'
    && text(questionRecord.correlationId) === text(request.correlationId)
    && text(questionRecord.relatedIssue) === text(request.relatedGoal)
    && text(questionRecord.relatedPr) === text(request.relatedPr)
    && text(questionRecord.channel) === 'shared-participant-qa'
    && text(questionRecord.recordSubtype) === 'conversation-question';
}

function qaAnswerLineageMatches(questionRecord = {}, answerRecord = {}) {
  return text(answerRecord.participantId).toLowerCase() === 'stephanos'
    && text(answerRecord.recipientParticipantId) === CHATGPT_BRIDGE_PARTICIPANT_ID
    && text(answerRecord.correlationId) === text(questionRecord.correlationId)
    && text(answerRecord.relatedIssue) === text(questionRecord.relatedIssue)
    && text(answerRecord.relatedPr) === text(questionRecord.relatedPr)
    && text(answerRecord.subjectId) === text(questionRecord.subjectId)
    && text(answerRecord.channel) === 'shared-participant-qa'
    && text(answerRecord.recordSubtype) === 'conversation-answer';
}

function compactConversationRecord(record = null) {
  return record ? Object.freeze({
    kind: record.kind,
    recordId: record.messageId || '',
    participantId: record.participantId,
    recipientParticipantId: record.recipientParticipantId,
    correlationId: record.correlationId,
    relatedIssue: record.relatedIssue,
    relatedPr: record.relatedPr,
    proofRefs: record.proofRefs,
    channel: record.channel,
    recordSubtype: record.recordSubtype,
    subjectId: record.subjectId,
    summary: record.summary,
  }) : null;
}

function sanitizedConversationAnswerProjection(answerRecord = null, questionRecord = null, nowMs = Date.now()) {
  if (!answerRecord) return null;
  const decoded = decodeStephanosWorkspaceAnswerRecordByLineage(answerRecord, questionRecord, {
    expectedRecipientParticipantId: CHATGPT_BRIDGE_PARTICIPANT_ID,
    workspaceValidationOptions: { nowMs },
  });
  if (!decoded.valid || !decoded.answer) return null;

  const answer = decoded.answer;
  const rawAnswerText = text(answer.answerText);
  const redacted = !rawAnswerText
    || isStephanosSharedParticipantSecretShapedText(rawAnswerText)
    || UNSAFE_REMOTE_TEXT.test(rawAnswerText);
  const sourcesConsulted = Array.isArray(answer.sourcesConsulted)
    ? answer.sourcesConsulted
      .map((source) => bounded(source, 120))
      .filter((source) => source
        && !isStephanosSharedParticipantSecretShapedText(source)
        && !UNSAFE_REMOTE_TEXT.test(source))
      .slice(0, 8)
    : [];

  return Object.freeze({
    answerId: safeId(answer.answerId),
    questionId: safeId(answer.questionId),
    ...(decoded.lineage.formalRound
      ? { roundId: safeId(answer.roundId) }
      : { conversationMode: decoded.lineage.kind, correlationId: safeId(decoded.lineage.correlationId) }),
    responderParticipantId: safeId(answer.responderParticipantId),
    answerText: redacted ? '[REDACTED]' : bounded(rawAnswerText, 1000),
    epistemicState: safeId(answer.epistemicState),
    freshness: safeId(answer.freshness),
    answerVerdict: safeId(answer.answerVerdict),
    sourcesConsulted: Object.freeze(sourcesConsulted),
    evidenceRefCount: Array.isArray(answer.evidenceRefs) ? answer.evidenceRefs.length : 0,
    redacted,
    rawAnswerIncluded: false,
    authorityWidening: false,
  });
}

export function resolveChatGptSharedWorkspaceRelayPaths({ env = process.env, home = os.homedir() } = {}) {
  const userHome = path.resolve(env.USERPROFILE || env.HOME || home);
  return Object.freeze({
    repoRoot: path.resolve(userHome, 'Documents', 'GitHub', 'stephan-os'),
    workspaceRoot: path.resolve(userHome, 'Documents', 'Stephanos-openclaw-workspace'),
  });
}

export function parseChatGptSharedWorkspaceRequestComment(body = '') {
  const content = String(body ?? '');
  if (!content.startsWith(CHATGPT_SHARED_WORKSPACE_REQUEST_MARKER)) {
    return Object.freeze({ ok: false, reason: 'REQUEST_MARKER_MISSING', state: 'BLOCKED', request: null });
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_COMMENT_BYTES) {
    return Object.freeze({ ok: false, reason: 'REQUEST_BODY_TOO_LARGE', state: 'BLOCKED', request: null });
  }
  const blocks = [...content.matchAll(/```json\s*([\s\S]*?)\s*```/gi)];
  if (blocks.length !== 1) {
    return Object.freeze({ ok: false, reason: 'REQUEST_JSON_BLOCK_INVALID', state: 'BLOCKED', request: null });
  }
  let envelope;
  try {
    envelope = JSON.parse(blocks[0][1]);
  } catch {
    return Object.freeze({ ok: false, reason: 'REQUEST_JSON_INVALID', state: 'BLOCKED', request: null });
  }
  if (envelope?.schemaVersion !== CHATGPT_PARTICIPANT_BRIDGE_SCHEMA_VERSION) {
    return Object.freeze({ ok: false, reason: 'REQUEST_SCHEMA_INVALID', state: 'BLOCKED', request: null });
  }
  if (envelope.state === 'IDLE' && (envelope.request === null || envelope.request === undefined)) {
    return Object.freeze({ ok: true, reason: 'REQUEST_INBOX_IDLE', state: 'IDLE', request: null });
  }
  if (envelope.state !== 'REQUEST_READY' || !envelope.request || typeof envelope.request !== 'object' || Array.isArray(envelope.request)) {
    return Object.freeze({ ok: false, reason: 'REQUEST_ENVELOPE_INVALID', state: 'BLOCKED', request: null });
  }
  return Object.freeze({ ok: true, reason: 'REQUEST_READY', state: 'REQUEST_READY', request: envelope.request });
}

export function validateChatGptSharedWorkspaceResponseBody(body = '') {
  const content = String(body ?? '');
  const errors = [];
  if (!content.startsWith(CHATGPT_SHARED_WORKSPACE_RESPONSE_MARKER)) errors.push('missing-response-marker');
  if (Buffer.byteLength(content, 'utf8') > MAX_COMMENT_BYTES) errors.push('response-body-too-large');
  // JSON escaping is transport syntax, not a filesystem path. Inspect decoded
  // keys and values as well as the prose outside the one JSON block.
  const blocks = [...content.matchAll(/```json\s*([\s\S]*?)\s*```/gi)];
  if (blocks.length !== 1) errors.push('response-json-block-invalid');
  else {
    try {
      const payload = JSON.parse(blocks[0][1]);
      const unsafeValue = (value) => {
        if (typeof value === 'string') return UNSAFE_REMOTE_TEXT.test(value);
        if (!value || typeof value !== 'object') return false;
        return Object.entries(value).some(([key, child]) => UNSAFE_REMOTE_TEXT.test(key) || unsafeValue(child));
      };
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) errors.push('response-json-invalid');
      if (unsafeValue(payload) || UNSAFE_REMOTE_TEXT.test(content.replace(blocks[0][0], ''))) errors.push('unsafe-response-text');
    } catch {
      errors.push('response-json-invalid');
    }
  }
  return Object.freeze({ valid: errors.length === 0, errors });
}

function chatGptResponsePublicationMaterial(body = '') {
  return String(body)
    .replace(/("timestampUtc"\s*:\s*)"[^"]*"/g, '$1"<volatile>"')
    .replace(/("generatedAtUtc"\s*:\s*)"[^"]*"/g, '$1"<volatile>"');
}

export function renderChatGptSharedWorkspaceResponse(payload = {}) {
  const safePayload = deepSanitize({
    schemaVersion: CHATGPT_PARTICIPANT_BRIDGE_SCHEMA_VERSION,
    relaySchemaVersion: CHATGPT_SHARED_WORKSPACE_GITHUB_RELAY_SCHEMA,
    ...payload,
    authority: {
      arbitraryFilesystemAccess: false,
      commandExecutionAccess: false,
      sourceMutationAccess: false,
      mergeAuthority: false,
      selfApprovalAllowed: false,
    },
  });
  const render = (json) => `${CHATGPT_SHARED_WORKSPACE_RESPONSE_MARKER}
## ChatGPT Shared Workspace Response Outbox

\`\`\`json
${json}
\`\`\`

The Shared Agent Workspace remains authoritative. This is a bounded sanitized projection and audit handoff only.`;
  const readable = render(JSON.stringify(safePayload, null, 1));
  // Preserve every sanitized field before the existing size validator runs.
  // Removing JSON whitespace grants no authority and does not relax the limit.
  return Buffer.byteLength(readable, 'utf8') <= MAX_COMMENT_BYTES
    ? readable
    : render(JSON.stringify(safePayload));
}

function capture(spawnSyncFn, command, args) {
  const result = spawnSyncFn(command, args, {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return Object.freeze({
    ok: !result?.error && result?.status === 0,
    status: result?.status ?? null,
    stdout: String(result?.stdout ?? ''),
    stderr: bounded(result?.stderr || result?.stdout || result?.error?.message || ''),
    errorCode: result?.error?.code || '',
  });
}

export function createFixedChatGptSharedWorkspaceGitHubAdapter({
  spawnSyncFn = spawnSync,
  ghCommand = process.env.STEPHANOS_GH_COMMAND || 'gh',
  workspaceRoot = '',
} = {}) {
  const brokerEnabled = spawnSyncFn === spawnSync || Boolean(workspaceRoot);
  const requestEndpoint = `repos/${CHATGPT_SHARED_WORKSPACE_REPOSITORY}/issues/comments/${CHATGPT_SHARED_WORKSPACE_REQUEST_COMMENT_ID}`;
  const responseEndpoint = `repos/${CHATGPT_SHARED_WORKSPACE_REPOSITORY}/issues/comments/${CHATGPT_SHARED_WORKSPACE_RESPONSE_COMMENT_ID}`;
  return Object.freeze({
    readRequest() {
      let comment = null;
      let observationSource = 'DIRECT';
      if (!brokerEnabled) {
        const result = capture(spawnSyncFn, ghCommand, ['api', requestEndpoint]);
        if (!result.ok) {
          return Object.freeze({
            ok: false,
            reason: result.errorCode === 'ENOENT' ? 'GH_CLI_NOT_INSTALLED' : 'REQUEST_COMMENT_READ_FAILED',
            status: result.status,
            error: result.stderr,
          });
        }
        try { comment = JSON.parse(result.stdout); } catch {
          return Object.freeze({ ok: false, reason: 'REQUEST_COMMENT_JSON_INVALID' });
        }
      } else {
        const observed = readBrokeredGithubJson({
          key: `chatgpt-request-comment:${CHATGPT_SHARED_WORKSPACE_REQUEST_COMMENT_ID}`,
          endpoint: requestEndpoint,
          ttlMs: 90_000,
          maxStaleMs: 5 * 60_000,
          ghCommand,
          spawnSyncFn,
          workspaceRoot,
        });
        if (!observed.ok) {
          return Object.freeze({
            ok: false,
            reason: observed.reason || 'REQUEST_COMMENT_READ_FAILED',
            status: observed.upstreamStatus ?? null,
            error: observed.error || '',
          });
        }
        comment = observed.payload;
        observationSource = observed.source;
      }
      if (Number(comment?.id) !== CHATGPT_SHARED_WORKSPACE_REQUEST_COMMENT_ID) {
        return Object.freeze({ ok: false, reason: 'REQUEST_COMMENT_ID_MISMATCH' });
      }
      return Object.freeze({
        ok: true,
        reason: observationSource === 'UPSTREAM_REFRESH' || observationSource === 'DIRECT' ? 'REQUEST_COMMENT_READ' : 'REQUEST_COMMENT_SHARED_SNAPSHOT',
        body: String(comment?.body ?? ''),
        authorLogin: text(comment?.user?.login),
        updatedAt: text(comment?.updated_at),
        observationSource,
      });
    },
    readRequestFresh() {
      const result = capture(spawnSyncFn, ghCommand, ['api', requestEndpoint]);
      if (!result.ok) {
        return Object.freeze({
          ok: false,
          reason: result.errorCode === 'ENOENT' ? 'GH_CLI_NOT_INSTALLED' : 'REQUEST_COMMENT_READ_FAILED',
          status: result.status,
          error: result.stderr,
        });
      }
      let comment;
      try { comment = JSON.parse(result.stdout); } catch {
        return Object.freeze({ ok: false, reason: 'REQUEST_COMMENT_JSON_INVALID' });
      }
      if (Number(comment?.id) !== CHATGPT_SHARED_WORKSPACE_REQUEST_COMMENT_ID) {
        return Object.freeze({ ok: false, reason: 'REQUEST_COMMENT_ID_MISMATCH' });
      }
      return Object.freeze({
        ok: true,
        reason: 'REQUEST_COMMENT_FRESH_READ',
        body: String(comment?.body ?? ''),
        authorLogin: text(comment?.user?.login),
        updatedAt: text(comment?.updated_at),
        observationSource: 'FRESH_UPSTREAM',
      });
    },
    writeResponse(body) {
      const validation = validateChatGptSharedWorkspaceResponseBody(body);
      if (!validation.valid) return Object.freeze({ ok: false, reason: validation.errors[0], validation });
      const publishDirect = (nextBody) => {
        const result = capture(spawnSyncFn, ghCommand, ['api', '--method', 'PATCH', responseEndpoint, '-f', `body=${nextBody}`]);
        if (!result.ok) {
          return Object.freeze({
            ok: false,
            reason: result.errorCode === 'ENOENT' ? 'GH_CLI_NOT_INSTALLED' : 'RESPONSE_COMMENT_WRITE_FAILED',
            status: result.status,
            error: result.stderr,
          });
        }
        return Object.freeze({ ok: true, reason: 'RESPONSE_COMMENT_UPDATED' });
      };
      if (!brokerEnabled) {
        return Object.freeze({
          ...publishDirect(body),
          repository: CHATGPT_SHARED_WORKSPACE_REPOSITORY,
          issueNumber: CHATGPT_SHARED_WORKSPACE_ISSUE,
          commentId: CHATGPT_SHARED_WORKSPACE_RESPONSE_COMMENT_ID,
        });
      }
      const publication = publishBrokeredGithubMutation({
        key: `chatgpt-response-comment:${CHATGPT_SHARED_WORKSPACE_RESPONSE_COMMENT_ID}`,
        body,
        material: chatGptResponsePublicationMaterial(body),
        workspaceRoot,
        heartbeatMs: 5 * 60_000,
        publish: publishDirect,
      });
      return Object.freeze({
        ...publication,
        ok: publication.ok === true,
        reason: publication.published === false ? publication.reason : 'RESPONSE_COMMENT_UPDATED',
        repository: CHATGPT_SHARED_WORKSPACE_REPOSITORY,
        issueNumber: CHATGPT_SHARED_WORKSPACE_ISSUE,
        commentId: CHATGPT_SHARED_WORKSPACE_RESPONSE_COMMENT_ID,
      });
    },
  });
}

async function defaultWorkspaceRecordExists({ workspaceRoot, repoRoot, segments, readFileFn = readFile }) {
  const resolved = resolveSharedWorkspacePath({ root: workspaceRoot, repoRoot, segments });
  if (!resolved.ok) return false;
  try {
    await readFileFn(resolved.path, 'utf8');
    return true;
  } catch {
    return false;
  }
}

async function defaultWorkspaceRecordRead({ workspaceRoot, repoRoot, segments, readFileFn = readFile }) {
  const resolved = resolveSharedWorkspacePath({ root: workspaceRoot, repoRoot, segments });
  if (!resolved.ok) return Object.freeze({ ok: false, reason: resolved.reason, record: null });
  try {
    const record = JSON.parse(await readFileFn(resolved.path, 'utf8'));
    return Object.freeze({ ok: true, reason: 'WORKSPACE_RECORD_READ', record });
  } catch (error) {
    return Object.freeze({
      ok: false,
      reason: error?.code === 'ENOENT' ? 'WORKSPACE_RECORD_NOT_FOUND' : 'WORKSPACE_RECORD_READ_FAILED',
      record: null,
    });
  }
}

async function defaultReceiptExists({ workspaceRoot, repoRoot, receiptId, readFileFn = readFile }) {
  return defaultWorkspaceRecordExists({
    workspaceRoot,
    repoRoot,
    segments: ['receipts', `${receiptId}.json`],
    readFileFn,
  });
}

function receiptIdFor(request, rawBody = '') {
  const canonical = safeId(request?.requestId);
  const readable = canonical ? safeId(`chatgpt-bridge-${canonical}`) : '';
  return readable || `chatgpt-bridge-${digest(canonical || rawBody).slice(0, 24)}`;
}

function completionReceiptIdFor(receiptId) {
  return `chatgpt-complete-${digest(receiptId).slice(0, 24)}`;
}

function eventIdFor(receiptId) {
  return `chatgpt-event-${digest(receiptId).slice(0, 24)}`;
}

function readProjectionForOperation(operation, projection) {
  if (operation === 'READ_PROOF_INDEX') {
    const index = projection.proofIndex || null;
    return Object.freeze({
      projectionKind: 'proof-index-projection',
      proofIndex: index,
      freshnessUtc: projection.freshnessUtc,
      aggregationOk: projection.aggregationOk !== false && index?.sourceAvailable === true,
      aggregationReason: index?.sourceAvailable === true ? projection.aggregationReason : 'PROOF_INDEX_SOURCE_UNAVAILABLE',
    });
  }
  if (operation === 'READ_LATEST_PROOF') {
    return Object.freeze({
      projectionKind: 'latest-proof-projection',
      latestProof: projection.latestProof || null,
      freshnessUtc: projection.freshnessUtc,
      aggregationOk: projection.aggregationOk,
      aggregationReason: projection.aggregationReason,
    });
  }
  if (operation === 'READ_OPERATOR_ATTENTION') {
    return Object.freeze({
      projectionKind: 'operator-attention-projection',
      operatorAttention: projection.currentStatus
        ? {
            status: projection.currentStatus.status || 'UNKNOWN',
            summary: projection.currentStatus.summary || '',
            proofRefs: projection.currentStatus.proofRefs || [],
          }
        : null,
      freshnessUtc: projection.freshnessUtc,
      aggregationOk: projection.aggregationOk,
      aggregationReason: projection.aggregationReason,
    });
  }
  return projection;
}

function compactWriteResult(result = {}) {
  return Object.freeze({
    ok: result.ok === true,
    reason: text(result.reason, result.ok === true ? 'WORKSPACE_WRITE_PASS' : 'WORKSPACE_WRITE_FAILED'),
    bytes: Number.isFinite(result.bytes) ? result.bytes : 0,
  });
}

// Only new OpenClaw turns and send intents require create-only publication.
async function createDispatchRecord(root, segments, record, options) {
  const validation = validateSharedWorkspaceRecord(record, options);
  if (!validation.valid) return { ok: false, reason: validation.refusalReason };
  const target = resolveSharedWorkspacePath({ root, segments, repoRoot: options.repoRoot });
  if (!target.ok) return { ok: false, reason: target.reason };
  await mkdir(path.dirname(target.path), { recursive: true });
  const initial = await validateSharedWorkspaceWriteAncestors(target);
  if (!initial.ok) return initial;
  const temp = target.path + '.' + randomUUID() + '.tmp';
  const data = JSON.stringify(record) + '\n';
  await writeFile(temp, data, { flag: 'wx', mode: 0o600, flush: true });
  try {
    const checked = await validateSharedWorkspaceWriteAncestors(target);
    if (!checked.ok) return checked;
    // A competing claim or unsupported hard links must never trigger a send.
    await link(temp, target.path);
    return { ok: true, reason: 'DISPATCH_RECORD_CREATED', bytes: Buffer.byteLength(data) };
  } finally {
    await unlink(temp);
  }
}

async function persistOnce({
  workspaceRoot,
  repoRoot,
  segments,
  record,
  nowMs,
  recordExistsFn,
  writeAtomicJsonFn,
}) {
  const exists = await recordExistsFn({ workspaceRoot, repoRoot, segments });
  if (exists) return Object.freeze({ ok: true, reason: 'WORKSPACE_RECORD_ALREADY_PERSISTED', bytes: 0, resumed: true });
  return writeAtomicJsonFn(workspaceRoot, segments, record, { repoRoot, nowMs });
}

// Publication may fail after an authenticated Q&A has already completed in the
// authoritative workspace. Expiry forbids new cognition, not delivery of that
// exact durable result. Recovery requires the original accepted receipt, exact
// question, correlated answer and already-persisted private Canvas handoff.
async function acceptedQaReceipt(request, readRecord) {
  if (request.operation !== CHATGPT_BRIDGE_STEPHANOS_QA_OPERATION) return null;
  const receiptId = receiptIdFor(request);
  const loaded = await readRecord(['receipts', `${receiptId}.json`]);
  const record = loaded?.record;
  if (!loaded?.ok || record?.disposition !== 'BRIDGE_VERIFIED_PASS:WORKSPACE_QA_PASS') return null;
  const atMs = Date.parse(text(record.timestampUtc));
  if (!Number.isFinite(atMs)
    || !validateSharedWorkspaceRecord(record, { nowMs: atMs }).valid
    || record.kind !== SHARED_WORKSPACE_RECORD_KINDS.RECEIPT
    || record.receiptId !== receiptId
    || record.participantId !== CHATGPT_BRIDGE_PARTICIPANT_ID
    || record.receivedRecordId !== request.requestId
    || record.correlationId !== request.correlationId
    || text(record.relatedIssue) !== text(request.relatedGoal)
    || text(record.relatedPr) !== text(request.relatedPr)) return null;
  return record;
}

async function recoverPersistedQaPublication({ request, observed, nowMs, readRecord, verifyRequestFn, persistConversationCanvasFn, paths, readFileFn }) {
  const receipt = await acceptedQaReceipt(request, readRecord);
  if (!receipt) return null;
  const blocked = (reason) => ({ ok: false, reason });
  const atMs = Date.parse(receipt.timestampUtc);
  if (atMs > nowMs || atMs < Date.parse(request.timestampUtc)) return blocked('WORKSPACE_QA_RECOVERY_TIME_REJECTED');
  const verification = verifyRequestFn(request, {
    authenticated: observed.authorLogin === CHATGPT_SHARED_WORKSPACE_OWNER,
    transportConfigured: true,
    replayStore: createInMemoryReplayStore(),
    nowMs: atMs,
    timestampUtc: receipt.timestampUtc,
  });
  if (!verification.accepted) return blocked('WORKSPACE_QA_RECOVERY_AUTHORIZATION_REJECTED');
  const suppliedQuestion = request.boundedPayload?.questionRecord;
  const question = await readRecord(qaQuestionSegments(suppliedQuestion));
  if (!question?.ok || !sameJson(question.record, suppliedQuestion)
    || !qaRequestLineageMatches(request, question.record)
    || !decodeStephanosWorkspaceQuestionRecordByLineage(question.record, { workspaceValidationOptions: { nowMs: atMs } }).valid) {
    return blocked('WORKSPACE_QA_RECOVERY_QUESTION_REJECTED');
  }
  const answer = await readRecord(qaAnswerSegments(question.record));
  if (!answer?.ok || text(answer.record?.timestampUtc) !== receipt.timestampUtc
    || !qaAnswerLineageMatches(question.record, answer.record)
    || !decodeStephanosWorkspaceAnswerRecordByLineage(answer.record, question.record, {
      expectedRecipientParticipantId: CHATGPT_BRIDGE_PARTICIPANT_ID,
      workspaceValidationOptions: { nowMs: atMs },
    }).valid) return blocked('WORKSPACE_QA_RECOVERY_ANSWER_REJECTED');
  const canvas = await persistConversationCanvasFn({
    questionRecord: question.record,
    answerRecord: answer.record,
    workspaceRoot: paths.workspaceRoot,
    repoRoot: paths.repoRoot,
    nowMs: atMs,
    readWorkspaceRecordFn: ({ segments }) => readRecord(segments),
    readFileFn,
    writeAtomicJsonFn: async () => ({ ok: false, reason: 'RECOVERY_REQUIRES_EXISTING_CANVAS_HANDOFF', bytes: 0 }),
  });
  if (!canvas?.ok || canvas.resumed !== true) return blocked('WORKSPACE_QA_RECOVERY_CANVAS_REJECTED');
  return { ok: true, verification, questionRecord: question.record, answerRecord: answer.record, canvas, atMs };
}

export async function runChatGptSharedWorkspaceGitHubRelay({
  now = new Date(),
  env = process.env,
  paths = resolveChatGptSharedWorkspaceRelayPaths({ env }),
  adapter = createFixedChatGptSharedWorkspaceGitHubAdapter(),
  receiptExistsFn = defaultReceiptExists,
  createDispatchRecordFn = createDispatchRecord,
  recordExistsFn = defaultWorkspaceRecordExists,
  readWorkspaceRecordFn = defaultWorkspaceRecordRead,
  readFileFn = readFile,
  verifyRequestFn = verifyChatGptBridgeRequest,
  projectionBuilder = createSanitizedSharedWorkspaceProjection,
  starfieldVrTelemetryReader = readSanitizedStarfieldVrTelemetry,
  headTruthEvidenceLoader = loadSharedWorkspaceHeadTruthEvidence,
  headTruthProjectionBuilder = buildSharedWorkspaceHeadTruthProjection,
  projectChatBootstrapBuilder = buildUniversalProjectChatBootstrapV1,
  deliveryEvidenceLoader = loadScopedDeliveryStatusEvidence,
  deliveryProjectionBuilder = buildScopedDeliveryStatusProjection,
  participantStatusLoader = listLatestSharedWorkspaceParticipantStatuses,
  calibrationReadinessBuilder = buildRecurringCapabilityCalibrationReadinessV1,
  recordBuilder = buildChatGptBridgeRecord,
  reconcileInboxFn = async () => ({ ok: true }),
  answerQuestionFn = answerStephanosWorkspaceQuestionRecord,
  persistConversationCanvasFn = persistStephanosConversationCanvasFromPersistedQaV1,
  openClawGatewayCallFn = callOpenClawSharedConversationGateway,
  openClawConversationFallbackRoutes = [],
  writeAtomicJsonFn = writeAtomicJson,
} = {}) {
  const readRecord = (segments) => readWorkspaceRecordFn({
    workspaceRoot: paths.workspaceRoot, repoRoot: paths.repoRoot, segments, readFileFn,
  });
  const rejectedCompletionNeedsRecovery = async (request, completionId) => {
    if (request.operation !== CHATGPT_BRIDGE_STEPHANOS_QA_OPERATION) return false;
    const completion = await readRecord(['receipts', `${completionId}.json`]);
    return completion?.ok
      && completion.record?.disposition === 'RELAY_COMPLETE:BLOCKED_EXPIRED_REQUEST:REQUEST_REJECTED'
      && Boolean(await acceptedQaReceipt(request, readRecord));
  };
  let observed = adapter.readRequest();
  if (!observed?.ok) {
    return Object.freeze({
      ok: false,
      schemaVersion: CHATGPT_SHARED_WORKSPACE_GITHUB_RELAY_SCHEMA,
      classification: 'CHATGPT_SHARED_WORKSPACE_REQUEST_READ_FAILED',
      reason: observed?.reason || 'REQUEST_COMMENT_READ_FAILED',
    });
  }

  let parsed = parseChatGptSharedWorkspaceRequestComment(observed.body);
  if (!(parsed.ok && parsed.state === 'IDLE')) {
    const cachedRequest = parsed.request || {};
    const cachedReceiptId = receiptIdFor(cachedRequest, observed.body);
    const cachedCompletionReceiptId = completionReceiptIdFor(cachedReceiptId);
    if (await receiptExistsFn({
      workspaceRoot: paths.workspaceRoot,
      repoRoot: paths.repoRoot,
      receiptId: cachedCompletionReceiptId,
      readFileFn,
    }) && !await rejectedCompletionNeedsRecovery(cachedRequest, cachedCompletionReceiptId)) {
      return Object.freeze({
        ok: true,
        schemaVersion: CHATGPT_SHARED_WORKSPACE_GITHUB_RELAY_SCHEMA,
        classification: 'CHATGPT_SHARED_WORKSPACE_REQUEST_ALREADY_PROCESSED',
        requestObserved: true,
        requestId: text(cachedRequest.requestId),
        completionReceiptId: cachedCompletionReceiptId,
        responsePublished: false,
      });
    }
  }
  if (
    !(parsed.ok && parsed.state === 'IDLE')
    && !['UPSTREAM_REFRESH', 'DIRECT', 'FRESH_UPSTREAM'].includes(text(observed.observationSource))
    && typeof adapter.readRequestFresh === 'function'
  ) {
    const freshObserved = adapter.readRequestFresh();
    if (!freshObserved?.ok) {
      return Object.freeze({
        ok: false,
        schemaVersion: CHATGPT_SHARED_WORKSPACE_GITHUB_RELAY_SCHEMA,
        classification: 'CHATGPT_SHARED_WORKSPACE_REQUEST_FRESH_READ_FAILED',
        reason: freshObserved?.reason || 'REQUEST_COMMENT_FRESH_READ_FAILED',
      });
    }
    observed = freshObserved;
    parsed = parseChatGptSharedWorkspaceRequestComment(observed.body);
  }
  if (parsed.ok && parsed.state === 'IDLE') {
    return Object.freeze({
      ok: true,
      schemaVersion: CHATGPT_SHARED_WORKSPACE_GITHUB_RELAY_SCHEMA,
      classification: 'CHATGPT_SHARED_WORKSPACE_RELAY_IDLE',
      requestObserved: false,
      responsePublished: false,
    });
  }

  const request = parsed.request || {};
  const timestampUtc = now.toISOString();
  const nowMs = now.getTime();
  const receiptId = receiptIdFor(request, observed.body);
  const completionReceiptId = completionReceiptIdFor(receiptId);
  if (await receiptExistsFn({
    workspaceRoot: paths.workspaceRoot,
    repoRoot: paths.repoRoot,
    receiptId: completionReceiptId,
    readFileFn,
  }) && !await rejectedCompletionNeedsRecovery(request, completionReceiptId)) {
    return Object.freeze({
      ok: true,
      schemaVersion: CHATGPT_SHARED_WORKSPACE_GITHUB_RELAY_SCHEMA,
      classification: 'CHATGPT_SHARED_WORKSPACE_REQUEST_ALREADY_PROCESSED',
      requestObserved: true,
      requestId: text(request.requestId),
      completionReceiptId,
      responsePublished: false,
    });
  }

  const replayStore = createInMemoryReplayStore();
  let verification = parsed.ok
    ? verifyRequestFn(request, {
        authenticated: observed.authorLogin === CHATGPT_SHARED_WORKSPACE_OWNER,
        transportConfigured: true,
        replayStore,
        nowMs,
        timestampUtc,
      })
    : Object.freeze({
        requestId: '',
        participantId: '',
        operation: '',
        recordKind: '',
        responseStatus: 'BLOCKED_AUTHORIZATION_FAILED',
        accepted: false,
        auditReceiptId: `audit-${digest(observed.body).slice(0, 24)}`,
        proofRefs: [`receipts/${receiptId}`],
      });

  let deliveryStatus = parsed.ok ? 'REQUEST_REJECTED' : parsed.reason;
  let projection = null;
  let workspaceRecord = null;
  let answerRecord = null;
  let openClawRoundTrip = null;
  let primaryWrite = { ok: true, reason: 'NO_PRIMARY_WRITE_REQUIRED', bytes: 0 };
  let answerWrite = { ok: true, reason: 'NO_ANSWER_WRITE_REQUIRED', bytes: 0 };
  let canvasPersistence = { ok: true, classification: 'NO_CANVAS_PERSISTENCE_REQUIRED', persisted: false, resumed: false };
  const publicationRecovery = parsed.ok && verification.responseStatus === 'BLOCKED_EXPIRED_REQUEST'
    ? await recoverPersistedQaPublication({ request, observed, nowMs, readRecord, verifyRequestFn, persistConversationCanvasFn, paths, readFileFn })
    : null;

  if (publicationRecovery && !publicationRecovery.ok) {
    // Preserve the accepted audit and any old rejection; invalid recovery must
    // never replace authoritative success with a new terminal expiry result.
    return Object.freeze({ ok: false, schemaVersion: CHATGPT_SHARED_WORKSPACE_GITHUB_RELAY_SCHEMA,
      classification: 'CHATGPT_SHARED_WORKSPACE_QA_PUBLICATION_RECOVERY_BLOCKED',
      requestId: text(request.requestId), reason: publicationRecovery.reason, responsePublished: false });
  }
  if (publicationRecovery?.ok) {
    verification = publicationRecovery.verification;
    workspaceRecord = publicationRecovery.questionRecord;
    answerRecord = publicationRecovery.answerRecord;
    primaryWrite = { ok: true, reason: 'WORKSPACE_RECORD_ALREADY_PERSISTED', bytes: 0, resumed: true };
    answerWrite = { ...primaryWrite };
    canvasPersistence = publicationRecovery.canvas;
    deliveryStatus = 'WORKSPACE_QA_PASS';
  } else if (verification.accepted && CHATGPT_BRIDGE_READ_OPERATIONS.includes(request.operation)) {
    if (request.operation === 'READ_CURRENT_STATUS') {
      const [loadStatus, workspaceProjection, participantStatusLoad] = await Promise.all([
        headTruthEvidenceLoader({
          workspaceRoot: paths.workspaceRoot,
          repoRoot: paths.repoRoot,
        }),
        projectionBuilder({
          workspaceRoot: paths.workspaceRoot,
          repoRoot: paths.repoRoot,
          timestampUtc,
          nowMs,
        }),
        participantStatusLoader(paths.workspaceRoot, { repoRoot: paths.repoRoot, nowMs }),
      ]);
      const headTruth = headTruthProjectionBuilder({
        records: loadStatus.records,
        timestampUtc,
        nowMs,
      });
      const projectChatBootstrap = projectChatBootstrapBuilder({
        headTruth,
        workspaceProjection,
        timestampUtc,
      });
      const capabilityCalibration = participantStatusLoad?.ok
        ? calibrationReadinessBuilder({
          nowUtc: timestampUtc,
          trigger: 'SCHEDULED',
          participantStatusRecords: participantStatusLoad.records,
        })
        : Object.freeze({
          valid: false,
          verdict: 'SAFE_HOLD',
          errors: Object.freeze(['participant-status-load-failed']),
          participants: Object.freeze([]),
          dueParticipantIds: Object.freeze([]),
        });
      projection = Object.freeze({
        ...headTruth,
        currentGoal: workspaceProjection?.currentGoal || null,
        currentStatus: workspaceProjection?.currentStatus || null,
        latestProof: workspaceProjection?.latestProof || null,
        controllerFleet: workspaceProjection?.controllerFleet || null,
        workspaceAggregationOk: workspaceProjection?.aggregationOk !== false,
        workspaceAggregationReason: text(workspaceProjection?.aggregationReason),
        projectChatBootstrap: compactProjectChatBootstrap(projectChatBootstrap),
        capabilityCalibration: compactCapabilityCalibration(capabilityCalibration),
      });
    } else if (request.operation === CHATGPT_BRIDGE_STARFIELD_VR_TELEMETRY_OPERATION) {
      projection = await starfieldVrTelemetryReader({
        workspaceRoot: paths.workspaceRoot,
        repoRoot: paths.repoRoot,
        readFileFn,
      });
    } else if (request.operation === 'READ_DELIVERY_STATUS') {
      const loadStatus = await deliveryEvidenceLoader({
        workspaceRoot: paths.workspaceRoot,
        repoRoot: paths.repoRoot,
        subject: request.boundedPayload?.statusSubject,
        nowMs,
      });
      projection = deliveryProjectionBuilder({
        subject: request.boundedPayload?.statusSubject,
        records: loadStatus.records,
        loadStatus,
        timestampUtc,
        nowMs,
      });
    } else {
      projection = await projectionBuilder({
        workspaceRoot: paths.workspaceRoot,
        repoRoot: paths.repoRoot,
        timestampUtc,
        nowMs,
      });
      projection = readProjectionForOperation(request.operation, projection);
    }
    deliveryStatus = projection?.aggregationOk === false ? 'WORKSPACE_READ_BLOCKED' : 'WORKSPACE_READ_PASS';
  } else if (verification.accepted && request.operation === CHATGPT_BRIDGE_SHARED_CONVERSATION_TURN_OPERATION) {
    const turnRecord = request.boundedPayload?.turnRecord;
    const decodedTurn = decodeStephanosSharedConversationTurnRecord(turnRecord, {
      workspaceValidationOptions: { nowMs },
    });
    if (!decodedTurn.valid) {
      deliveryStatus = 'WORKSPACE_SHARED_TURN_REJECTED';
      primaryWrite = { ok: false, reason: deliveryStatus, bytes: 0 };
    } else if (!sharedConversationTurnLineageMatches(request, turnRecord)) {
      deliveryStatus = 'WORKSPACE_SHARED_TURN_LINEAGE_REJECTED';
      primaryWrite = { ok: false, reason: deliveryStatus, bytes: 0 };
    } else {
      workspaceRecord = turnRecord;
      const turnSegments = sharedConversationTurnSegments(turnRecord);
      const existingTurn = await readWorkspaceRecordFn({
        workspaceRoot: paths.workspaceRoot,
        repoRoot: paths.repoRoot,
        segments: turnSegments,
        readFileFn,
      });
      if (existingTurn.ok) {
        if (!sameJson(existingTurn.record, turnRecord)) {
          deliveryStatus = 'WORKSPACE_SHARED_TURN_EXISTING_CONFLICT';
          primaryWrite = { ok: false, reason: deliveryStatus, bytes: 0 };
        } else {
          primaryWrite = { ok: true, reason: 'WORKSPACE_RECORD_ALREADY_PERSISTED', bytes: 0, resumed: true };
          deliveryStatus = 'WORKSPACE_SHARED_TURN_PASS';
        }
      } else if (existingTurn.reason === 'WORKSPACE_RECORD_NOT_FOUND') {
        if (request.boundedPayload?.requestedEntityId === 'openclaw') {
          try {
            primaryWrite = await createDispatchRecordFn(paths.workspaceRoot, turnSegments, turnRecord, {
              repoRoot: paths.repoRoot, nowMs,
            });
          } catch {
            primaryWrite = { ok: false, reason: 'OPENCLAW_TURN_CREATION_UNPROVEN', bytes: 0 };
          }
        } else primaryWrite = await persistOnce({
          workspaceRoot: paths.workspaceRoot,
          repoRoot: paths.repoRoot,
          segments: turnSegments,
          record: turnRecord,
          nowMs,
          recordExistsFn,
          writeAtomicJsonFn,
        });
        deliveryStatus = primaryWrite.ok ? 'WORKSPACE_SHARED_TURN_PASS' : 'WORKSPACE_SHARED_TURN_WRITE_FAILED';
      } else {
        primaryWrite = { ok: false, reason: existingTurn.reason, bytes: 0 };
        deliveryStatus = 'WORKSPACE_SHARED_TURN_READ_FAILED';
      }
      // The addressed OpenClaw request must have an authentic Gateway round trip.
      // A persisted inbound turn alone MUST NOT be classified as connected.
      if (deliveryStatus === 'WORKSPACE_SHARED_TURN_PASS'
          && request.boundedPayload?.requestedEntityId === 'openclaw') {
        const params = {
          schemaVersion: OPENCLAW_CONVERSATION_RPC_SCHEMA,
          requestId: request.requestId,
          messageId: turnRecord.messageId,
          threadId: decodedTurn.turn.threadId,
          turnId: decodedTurn.turn.turnId,
          relatedIssue: turnRecord.relatedIssue,
          text: decodedTurn.turn.text,
          issuedAtUtc: request.timestampUtc,
          expiresAtUtc: request.expiryUtc,
        };
        const replyTurnId = 'openclaw-reply-' + digest(request.requestId).slice(0, 24);
        const replySegments = ['inbox', 'shared-turn-' + digest(replyTurnId).slice(0, 24) + '.json'];
        const routeEnvelope = {
          requestId: params.requestId, messageId: params.messageId,
          threadId: params.threadId, turnId: params.turnId,
          relatedIssue: params.relatedIssue, text: params.text,
        };
        const workspaceReplyRoute = {
          routeId: SHARED_CONVERSATION_ROUTE_IDS.SHARED_WORKSPACE_INBOX,
          failureDomain: 'shared-workspace', priority: 20, costClass: 'zero-cost',
          sendFn: async (envelope) => {
            const loaded = await readWorkspaceRecordFn({
              workspaceRoot: paths.workspaceRoot, repoRoot: paths.repoRoot,
              segments: replySegments, readFileFn,
            });
            if (!loaded.ok) return { disposition: 'uncertain', reason: loaded.reason || 'OPENCLAW_REPLY_NOT_YET_PERSISTED' };
            const decoded = decodeStephanosSharedConversationTurnRecord(loaded.record, {
              workspaceValidationOptions: { nowMs, staleAfterMs: 30 * 60 * 1000 },
            });
            if (!decoded.valid || decoded.turn.senderParticipantId !== 'openclaw'
                || decoded.turn.threadId !== envelope.threadId
                || decoded.turn.replyToTurnId !== envelope.turnId
                || loaded.record.relatedIssue !== envelope.relatedIssue) {
              return { disposition: 'application-denied', reason: 'SHARED_WORKSPACE_OPENCLAW_REPLY_LINEAGE_REJECTED' };
            }
            return {
              disposition: 'accepted',
              receipt: {
                routeId: SHARED_CONVERSATION_ROUTE_IDS.SHARED_WORKSPACE_INBOX,
                requestId: envelope.requestId, messageId: envelope.messageId,
                threadId: envelope.threadId, turnId: envelope.turnId,
                relatedIssue: envelope.relatedIssue, idempotencyKey: envelope.idempotencyKey,
                receiptId: loaded.record.messageId, replyText: decoded.turn.text,
                transportIdentity: 'openclaw-shared-workspace-record',
                executionSurface: 'shared-workspace',
                sourceMutationAllowed: false, commandExecutionAllowed: false,
                approvalAllowed: false, mergeAllowed: false, modelResponseProven: false,
              },
            };
          },
          verifyReceiptFn: async (receipt, envelope) => {
            const loaded = await readWorkspaceRecordFn({
              workspaceRoot: paths.workspaceRoot, repoRoot: paths.repoRoot,
              segments: replySegments, readFileFn,
            });
            if (!loaded.ok || loaded.record.messageId !== receipt.receiptId) return false;
            const decoded = decodeStephanosSharedConversationTurnRecord(loaded.record, {
              workspaceValidationOptions: { nowMs, staleAfterMs: 30 * 60 * 1000 },
            });
            return decoded.valid && decoded.turn.senderParticipantId === 'openclaw'
              && decoded.turn.threadId === envelope.threadId
              && decoded.turn.replyToTurnId === envelope.turnId
              && decoded.turn.text === receipt.replyText
              && loaded.record.relatedIssue === envelope.relatedIssue;
          },
        };
        const gatewayRoute = {
          routeId: SHARED_CONVERSATION_ROUTE_IDS.OPENCLAW_GATEWAY_RPC,
          failureDomain: 'openclaw-gateway', priority: 10, costClass: 'zero-cost',
          sendFn: async (envelope) => {
            const hold = { disposition: 'uncertain', reason: 'OPENCLAW_SEND_REQUIRES_RECONCILIATION' };
            // A previous process may have sent before crashing. Only the existing
            // read-only reply resolver may settle a previously persisted turn.
            if (existingTurn.ok || primaryWrite.resumed) return hold;
            const eventId = 'chatgpt-send-' + digest(request.requestId).slice(0, 32);
            const segments = ['events', eventId + '.json'];
            const intent = createSharedWorkspaceEventRecord({
              eventId, participantId: CHATGPT_BRIDGE_PARTICIPANT_ID, timestampUtc,
              eventKind: 'status', summary: 'OpenClaw dispatch intent ' + digest(JSON.stringify(params)),
            });
            try {
              const claim = await createDispatchRecordFn(paths.workspaceRoot, segments, intent, {
                repoRoot: paths.repoRoot, nowMs,
              });
              if (!claim.ok || claim.resumed) return hold;
              const check = await readWorkspaceRecordFn({
                workspaceRoot: paths.workspaceRoot, repoRoot: paths.repoRoot, segments, readFileFn,
              });
              if (!check.ok || !sameJson(check.record, intent)) return hold;
            } catch { return hold; }
            let raw;
            try { raw = await openClawGatewayCallFn(params); }
            catch { return { disposition: 'uncertain', reason: 'OPENCLAW_GATEWAY_CALL_EXCEPTION' }; }
            if (validOpenClawGatewayReply(raw, params)) {
              return {
                disposition: 'accepted',
                receipt: {
                  routeId: SHARED_CONVERSATION_ROUTE_IDS.OPENCLAW_GATEWAY_RPC,
                  requestId: params.requestId, messageId: params.messageId,
                  threadId: params.threadId, turnId: params.turnId,
                  relatedIssue: params.relatedIssue, idempotencyKey: envelope.idempotencyKey,
                  receiptId: 'gateway-' + digest(request.requestId).slice(0, 24),
                  replyText: raw.replyText, transportIdentity: raw.providerInstance,
                  executionSurface: raw.executionSurface,
                  sourceMutationAllowed: false, commandExecutionAllowed: false,
                  approvalAllowed: false, mergeAllowed: false, modelResponseProven: false,
                },
              };
            }
            if (raw?.success === false && raw.blocker === 'OPENCLAW_CONVERSATION_SAFE_WINDOWS_RUNNER_UNAVAILABLE') {
              return { disposition: 'transport-failure', safeToRetry: true, reason: raw.blocker };
            }
            if (raw?.success === false && [
              'OPENCLAW_CONVERSATION_ENVELOPE_INVALID',
              'OPENCLAW_CONVERSATION_SCOPE_INVALID',
              'OPENCLAW_CONVERSATION_EXPIRED',
              'OPENCLAW_CONVERSATION_NATIVE_CONTEXT_REQUIRED',
            ].includes(raw.blocker)) {
              return { disposition: 'application-denied', reason: raw.blocker };
            }
            return { disposition: 'uncertain', reason: raw?.blocker || 'OPENCLAW_GATEWAY_OUTCOME_UNCLASSIFIED' };
          },
          verifyReceiptFn: (receipt, envelope) => {
            const raw = {
              schemaVersion: OPENCLAW_CONVERSATION_RPC_SCHEMA, success: true,
              executionSurface: receipt.executionSurface, providerInstance: receipt.transportIdentity,
              requestId: receipt.requestId, messageId: receipt.messageId, threadId: receipt.threadId,
              turnId: receipt.turnId, relatedIssue: receipt.relatedIssue, replyText: receipt.replyText,
              sourceHeadProven: false, modelResponseProven: false,
              arbitraryShellAllowed: false, sourceMutationAllowed: false, mergeAuthority: false,
            };
            return receipt.routeId === SHARED_CONVERSATION_ROUTE_IDS.OPENCLAW_GATEWAY_RPC
              && receipt.idempotencyKey === envelope.idempotencyKey
              && validOpenClawGatewayReply(raw, params);
          },
          reconcileFn: async ({ envelope }) => {
            const outcome = await workspaceReplyRoute.sendFn(envelope);
            return outcome.disposition === 'accepted'
              ? outcome
              : { disposition: 'unknown', reason: outcome.reason || 'OPENCLAW_REPLY_NOT_YET_PERSISTED' };
          },
        };
        const routes = [gatewayRoute, workspaceReplyRoute, ...openClawConversationFallbackRoutes];
        const routeInventory = describeSharedConversationRouteInventory(routes);
        const routeMesh = await deliverSharedConversationWithFailover({
          envelope: routeEnvelope, routes,
          recordAttemptFn: async (attempt) => {
            const eventId = 'chatgpt-route-event-' + digest(request.requestId + ':' + attempt.index + ':' + attempt.routeId).slice(0, 24);
            const event = createSharedWorkspaceEventRecord({
              eventId, participantId: CHATGPT_BRIDGE_PARTICIPANT_ID,
              timestampUtc: attempt.timestampUtc,
              eventKind: attempt.disposition === 'accepted' ? 'response' : 'warning',
              summary: ('OpenClaw route ' + attempt.routeId + ' ' + attempt.disposition + ': ' + (/^[A-Z0-9_:-]{1,120}$/i.test(attempt.reason) ? attempt.reason : 'ROUTE_REASON_REDACTED')).slice(0, 180),
            });
            const saved = await persistOnce({
              workspaceRoot: paths.workspaceRoot, repoRoot: paths.repoRoot,
              segments: ['events', eventId + '.json'], record: event,
              nowMs, recordExistsFn, writeAtomicJsonFn,
            });
            return { ok: saved.ok };
          },
        });
        if (!routeMesh.ok) {
          deliveryStatus = 'WORKSPACE_OPENCLAW_GATEWAY_UNPROVEN';
          openClawRoundTrip = Object.freeze({
            state: 'ROUTE_MESH_BLOCKED', reason: routeMesh.reason,
            idempotencyKey: routeMesh.idempotencyKey || '',
            routeAttempts: routeMesh.attempts || [], routeInventory,
            independentFailureDomainCount: routeMesh.independentFailureDomainCount || 0,
            sourceHeadProven: false, modelResponseProven: false,
          });
        } else {
          const gatewayReply = {
            replyText: routeMesh.receipt.replyText,
            providerInstance: routeMesh.receipt.transportIdentity,
            modelResponseProven: routeMesh.receipt.modelResponseProven,
          };
          const existingReply = await readWorkspaceRecordFn({
            workspaceRoot: paths.workspaceRoot, repoRoot: paths.repoRoot,
            segments: replySegments, readFileFn,
          });
          if (existingReply.ok) {
            const decoded = decodeStephanosSharedConversationTurnRecord(existingReply.record, {
              workspaceValidationOptions: { nowMs, staleAfterMs: 30 * 60 * 1000 },
            });
            if (!decoded.valid || decoded.turn.senderParticipantId !== 'openclaw'
                || decoded.turn.threadId !== params.threadId
                || decoded.turn.replyToTurnId !== params.turnId
                || decoded.turn.text !== gatewayReply.replyText
                || existingReply.record.relatedIssue !== params.relatedIssue) {
              deliveryStatus = 'WORKSPACE_OPENCLAW_REPLY_EXISTING_CONFLICT';
            } else {
              answerRecord = existingReply.record;
              deliveryStatus = 'WORKSPACE_OPENCLAW_ROUNDTRIP_PASS';
            }
          } else if (existingReply.reason !== 'WORKSPACE_RECORD_NOT_FOUND') {
            deliveryStatus = 'WORKSPACE_OPENCLAW_REPLY_READ_FAILED';
          } else {
            const builtReply = createStephanosSharedConversationTurnRecord({
              threadId: params.threadId, turnId: replyTurnId, senderParticipantId: 'openclaw',
              replyToTurnId: params.turnId, text: gatewayReply.replyText,
              visibleToParticipantIds: STEPHANOS_SHARED_CONVERSATION_OPENCLAW_PARTICIPANTS,
              timestampUtc,
            }, {
              relatedIssue: params.relatedIssue, relatedPr: turnRecord.relatedPr,
              proofRefs: ['receipts/' + request.requestId],
              workspaceValidationOptions: { nowMs },
            });
            if (!builtReply.valid) {
              deliveryStatus = 'WORKSPACE_OPENCLAW_REPLY_SCHEMA_REJECTED';
            } else {
              answerWrite = await persistOnce({
                workspaceRoot: paths.workspaceRoot, repoRoot: paths.repoRoot,
                segments: replySegments, record: builtReply.record,
                nowMs, recordExistsFn, writeAtomicJsonFn,
              });
              if (answerWrite.ok) {
                answerRecord = builtReply.record;
                deliveryStatus = 'WORKSPACE_OPENCLAW_ROUNDTRIP_PASS';
              } else {
                deliveryStatus = 'WORKSPACE_OPENCLAW_REPLY_WRITE_FAILED';
              }
            }
          }
          if (deliveryStatus === 'WORKSPACE_OPENCLAW_ROUNDTRIP_PASS') {
            openClawRoundTrip = Object.freeze({
              state: routeMesh.routeId === SHARED_CONVERSATION_ROUTE_IDS.OPENCLAW_GATEWAY_RPC
                ? 'NATIVE_GATEWAY_ACK_PERSISTED' : 'NATIVE_OPENCLAW_REPLY_RECONCILED',
              routeId: routeMesh.routeId, failureDomain: routeMesh.failureDomain,
              providerInstance: gatewayReply.providerInstance,
              sourceHeadProven: false,
              modelResponseProven: gatewayReply.modelResponseProven === true,
              routeAttempts: routeMesh.attempts, routeInventory,
              independentFailureDomainCount: routeMesh.independentFailureDomainCount,
            });
          }
        }
      }
    }
  } else if (verification.accepted && request.operation === CHATGPT_BRIDGE_STEPHANOS_QA_OPERATION) {
    const questionRecord = request.boundedPayload?.questionRecord;
    const decodedQuestion = decodeStephanosWorkspaceQuestionRecordByLineage(questionRecord, {
      workspaceValidationOptions: { nowMs },
    });
    if (!decodedQuestion.valid) {
      deliveryStatus = 'WORKSPACE_QA_QUESTION_REJECTED';
      primaryWrite = { ok: false, reason: deliveryStatus, bytes: 0 };
    } else if (!qaRequestLineageMatches(request, questionRecord)) {
      deliveryStatus = 'WORKSPACE_QA_LINEAGE_REJECTED';
      primaryWrite = { ok: false, reason: deliveryStatus, bytes: 0 };
    } else {
      workspaceRecord = questionRecord;
      const questionSegments = qaQuestionSegments(questionRecord);
      const existingQuestion = await readWorkspaceRecordFn({
        workspaceRoot: paths.workspaceRoot,
        repoRoot: paths.repoRoot,
        segments: questionSegments,
        readFileFn,
      });
      if (existingQuestion.ok) {
        if (!sameJson(existingQuestion.record, questionRecord)) {
          if (staleQaReplayEligible(existingQuestion.record, nowMs) && sameQaReplayIdentity(existingQuestion.record, questionRecord)) {
            primaryWrite = { ok: true, reason: 'WORKSPACE_QA_STALE_QUESTION_SEMANTIC_RESUME', bytes: 0, resumed: true };
          } else {
            deliveryStatus = 'WORKSPACE_QA_EXISTING_QUESTION_CONFLICT';
            primaryWrite = { ok: false, reason: deliveryStatus, bytes: 0 };
          }
        } else {
          primaryWrite = { ok: true, reason: 'WORKSPACE_RECORD_ALREADY_PERSISTED', bytes: 0, resumed: true };
        }
      } else if (existingQuestion.reason === 'WORKSPACE_RECORD_NOT_FOUND') {
        primaryWrite = await persistOnce({
          workspaceRoot: paths.workspaceRoot,
          repoRoot: paths.repoRoot,
          segments: questionSegments,
          record: questionRecord,
          nowMs,
          recordExistsFn,
          writeAtomicJsonFn,
        });
      } else {
        primaryWrite = { ok: false, reason: existingQuestion.reason, bytes: 0 };
      }

      if (primaryWrite.ok) {
        const answerSegments = qaAnswerSegments(questionRecord);
        const existingAnswer = await readWorkspaceRecordFn({
          workspaceRoot: paths.workspaceRoot,
          repoRoot: paths.repoRoot,
          segments: answerSegments,
          readFileFn,
        });
        if (existingAnswer.ok) {
          const decodedAnswer = decodeStephanosWorkspaceAnswerRecordByLineage(existingAnswer.record, questionRecord, {
            expectedRecipientParticipantId: CHATGPT_BRIDGE_PARTICIPANT_ID,
            workspaceValidationOptions: { nowMs },
          });
          if (!decodedAnswer.valid || !qaAnswerLineageMatches(questionRecord, existingAnswer.record)) {
            deliveryStatus = 'WORKSPACE_QA_EXISTING_ANSWER_REJECTED';
            answerWrite = { ok: false, reason: deliveryStatus, bytes: 0 };
          } else {
            answerRecord = existingAnswer.record;
            answerWrite = { ok: true, reason: 'WORKSPACE_RECORD_ALREADY_PERSISTED', bytes: 0, resumed: true };
            deliveryStatus = 'WORKSPACE_QA_PASS';
          }
        } else if (existingAnswer.reason !== 'WORKSPACE_RECORD_NOT_FOUND') {
          answerWrite = { ok: false, reason: existingAnswer.reason, bytes: 0 };
          deliveryStatus = 'WORKSPACE_QA_ANSWER_READ_FAILED';
        } else {
          const answered = await answerQuestionFn(questionRecord, { now });
          if (!answered?.ok || !answered.answerRecord || !qaAnswerLineageMatches(questionRecord, answered.answerRecord)) {
            deliveryStatus = 'WORKSPACE_QA_ANSWER_REJECTED';
            answerWrite = { ok: false, reason: deliveryStatus, bytes: 0 };
          } else {
            answerRecord = answered.answerRecord;
            answerWrite = await persistOnce({
              workspaceRoot: paths.workspaceRoot,
              repoRoot: paths.repoRoot,
              segments: answerSegments,
              record: answerRecord,
              nowMs,
              recordExistsFn,
              writeAtomicJsonFn,
            });
            deliveryStatus = answerWrite.ok ? 'WORKSPACE_QA_PASS' : 'WORKSPACE_QA_ANSWER_WRITE_FAILED';
          }
        }

        if (deliveryStatus === 'WORKSPACE_QA_PASS' && answerRecord) {
          canvasPersistence = await persistConversationCanvasFn({
            questionRecord,
            answerRecord,
            workspaceRoot: paths.workspaceRoot,
            repoRoot: paths.repoRoot,
            nowMs,
            readWorkspaceRecordFn,
            writeAtomicJsonFn,
            readFileFn,
          });
          if (!canvasPersistence?.ok) deliveryStatus = 'WORKSPACE_QA_CANVAS_PERSISTENCE_FAILED';
        }
      } else if (!deliveryStatus.startsWith('WORKSPACE_QA_')) {
        deliveryStatus = 'WORKSPACE_QA_QUESTION_WRITE_FAILED';
      }
    }
  } else if (verification.accepted) {
    const built = recordBuilder(request, {
      timestampUtc,
      workspaceValidationOptions: { nowMs },
    });
    if (!built?.ok) {
      deliveryStatus = built?.reason || 'WORKSPACE_RECORD_BUILD_FAILED';
      primaryWrite = { ok: false, reason: deliveryStatus, bytes: 0 };
    } else {
      workspaceRecord = built.record;
      const messageName = `${safeId(request.requestId, digest(observed.body).slice(0, 24))}.json`;
      primaryWrite = await persistOnce({
        workspaceRoot: paths.workspaceRoot,
        repoRoot: paths.repoRoot,
        segments: ['inbox', messageName],
        record: workspaceRecord,
        nowMs,
        recordExistsFn,
        writeAtomicJsonFn,
      });
      if (primaryWrite.ok) {
        try {
          const reconciled = await reconcileInboxFn({
            root: paths.workspaceRoot,
            segments: ['inbox', messageName],
            record: workspaceRecord,
            resumed: primaryWrite.resumed === true,
            writeOptions: { repoRoot: paths.repoRoot, nowMs },
          });
          if (reconciled?.ok !== true) primaryWrite = { ok: false, reason: reconciled?.reason || 'INBOX_RECONCILIATION_FAILED', bytes: 0 };
        } catch {
          primaryWrite = { ok: false, reason: 'INBOX_RECONCILIATION_FAILED', bytes: 0 };
        }
      }
      deliveryStatus = primaryWrite.ok ? 'WORKSPACE_WRITE_PASS' : 'WORKSPACE_WRITE_FAILED';
    }
  }

  const acceptedDelivery = verification.accepted === true
    && ['WORKSPACE_READ_PASS', 'WORKSPACE_WRITE_PASS', 'WORKSPACE_QA_PASS', 'WORKSPACE_SHARED_TURN_PASS', 'WORKSPACE_OPENCLAW_ROUNDTRIP_PASS'].includes(deliveryStatus)
    && primaryWrite.ok === true
    && answerWrite.ok === true
    && canvasPersistence.ok === true;
  const deterministicDeliveryRejection = verification.accepted === true && TERMINAL_QA_REJECTIONS.has(deliveryStatus);
  const terminalOutcome = acceptedDelivery || verification.accepted !== true || deterministicDeliveryRejection;
  const relatedIssue = text(request.relatedGoal, `#${CHATGPT_SHARED_WORKSPACE_ISSUE}`);
  const relatedPr = text(request.relatedPr);
  const correlationId = safeId(request.correlationId, receiptId);

  const auditReceipt = createSharedWorkspaceReceiptRecord({
    receiptId,
    participantId: CHATGPT_BRIDGE_PARTICIPANT_ID,
    timestampUtc,
    correlationId,
    relatedIssue,
    relatedPr,
    proofRefs: [`receipts/${receiptId}`],
    receivedRecordId: safeId(request.requestId, receiptId),
    disposition: `${verification.responseStatus}:${deliveryStatus}`,
    summary: `ChatGPT bridge ${text(request.operation, 'request')} ${deliveryStatus}`,
  });
  const auditReceiptWrite = terminalOutcome
    ? await persistOnce({
        workspaceRoot: paths.workspaceRoot,
        repoRoot: paths.repoRoot,
        segments: ['receipts', `${receiptId}.json`],
        record: auditReceipt,
        nowMs,
        recordExistsFn,
        writeAtomicJsonFn,
      })
    : { ok: false, reason: 'DELIVERY_NOT_TERMINAL', bytes: 0 };

  const eventId = eventIdFor(receiptId);
  const event = createSharedWorkspaceEventRecord({
    eventId,
    participantId: CHATGPT_BRIDGE_PARTICIPANT_ID,
    timestampUtc,
    eventKind: acceptedDelivery ? 'response' : 'warning',
    summary: `ChatGPT bridge ${text(request.operation, 'request')} ${verification.responseStatus}:${deliveryStatus}`,
  });
  const eventWrite = auditReceiptWrite.ok
    ? await persistOnce({
        workspaceRoot: paths.workspaceRoot,
        repoRoot: paths.repoRoot,
        segments: ['events', `${eventId}.json`],
        record: event,
        nowMs,
        recordExistsFn,
        writeAtomicJsonFn,
      })
    : { ok: false, reason: 'AUDIT_RECEIPT_NOT_PERSISTED', bytes: 0 };

  const responseBody = renderChatGptSharedWorkspaceResponse({
    state: terminalOutcome && auditReceiptWrite.ok && eventWrite.ok ? 'RESPONSE_READY' : 'BLOCKED',
    requestId: text(request.requestId),
    operation: text(request.operation),
    recordKind: text(request.recordKind),
    timestampUtc,
    verificationStatus: verification.responseStatus,
    deliveryStatus,
    completed: acceptedDelivery,
    projection,
    workspaceRecord: compactConversationRecord(workspaceRecord) || (workspaceRecord ? {
      kind: workspaceRecord.kind,
      recordId: workspaceRecord.messageId || '',
      participantId: workspaceRecord.participantId,
      correlationId: workspaceRecord.correlationId,
      relatedIssue: workspaceRecord.relatedIssue,
      relatedPr: workspaceRecord.relatedPr,
      proofRefs: workspaceRecord.proofRefs,
      summary: workspaceRecord.summary,
    } : null),
    correlatedAnswerRecord: compactConversationRecord(answerRecord),
    openClawRoundTrip: openClawRoundTrip ? {
      ...openClawRoundTrip,
      replyToTurnId: request.boundedPayload?.turnRecord?.subjectId,
      replyTurnId: answerRecord?.subjectId,
      replyText: answerRecord ? JSON.parse(answerRecord.body).text : '',
    } : null,
    sanitizedAnswer: publicationRecovery?.ok ? {
      ...sanitizedConversationAnswerProjection(answerRecord, workspaceRecord, publicationRecovery.atMs),
      answeredAtUtc: answerRecord.timestampUtc,
      freshness: staleQaQuestion(answerRecord, nowMs) ? 'STALE' : 'RECENT',
    } : sanitizedConversationAnswerProjection(answerRecord, workspaceRecord, nowMs),
    ...(publicationRecovery?.ok ? { publicationRecovery: {
      classification: 'EXACT_PERSISTED_QA_PUBLICATION_RECOVERED',
      acceptedAtUtc: new Date(publicationRecovery.atMs).toISOString(),
      cognitionRepeated: false,
      authorityWidening: false,
    } } : {}),
    conversationCanvasHandoff: canvasPersistence?.ok && request.operation === CHATGPT_BRIDGE_STEPHANOS_QA_OPERATION
      ? {
          classification: text(canvasPersistence.classification),
          persisted: canvasPersistence.persisted === true,
          resumed: canvasPersistence.resumed === true,
          handoffId: text(canvasPersistence.handoffId),
          publicProjection: canvasPersistence.publicProjection || null,
        }
      : null,
    audit: {
      auditReceiptId: verification.auditReceiptId,
      receiptId,
      completionReceiptId,
      proofRefs: verification.proofRefs || [],
      receiptPersisted: auditReceiptWrite.ok === true,
      eventPersisted: eventWrite.ok === true,
      completionReceiptWrittenLast: true,
    },
    source: {
      repository: CHATGPT_SHARED_WORKSPACE_REPOSITORY,
      issueNumber: CHATGPT_SHARED_WORKSPACE_ISSUE,
      requestCommentId: CHATGPT_SHARED_WORKSPACE_REQUEST_COMMENT_ID,
      responseCommentId: CHATGPT_SHARED_WORKSPACE_RESPONSE_COMMENT_ID,
      sharedWorkspaceAuthoritative: true,
    },
  });
  const responseWrite = adapter.writeResponse(responseBody);

  const completionReceipt = createSharedWorkspaceReceiptRecord({
    receiptId: completionReceiptId,
    participantId: CHATGPT_BRIDGE_PARTICIPANT_ID,
    timestampUtc,
    correlationId,
    relatedIssue,
    relatedPr,
    proofRefs: [`receipts/${receiptId}`],
    receivedRecordId: receiptId,
    disposition: `RELAY_COMPLETE:${verification.responseStatus}:${deliveryStatus}`,
    summary: `ChatGPT bridge relay completed after audit event and response publication`,
  });
  const completionWrite = terminalOutcome && auditReceiptWrite.ok && eventWrite.ok && responseWrite.ok
    ? await writeAtomicJsonFn(paths.workspaceRoot, ['receipts', `${completionReceiptId}.json`], completionReceipt, {
        repoRoot: paths.repoRoot,
        nowMs,
      })
    : { ok: false, reason: 'RELAY_SIDE_EFFECTS_INCOMPLETE', bytes: 0 };

  const handledRejection = (verification.accepted !== true || deterministicDeliveryRejection) && completionWrite.ok === true;
  const completed = acceptedDelivery && completionWrite.ok === true;
  const ok = completed || handledRejection;

  return Object.freeze({
    ok,
    schemaVersion: CHATGPT_SHARED_WORKSPACE_GITHUB_RELAY_SCHEMA,
    classification: completed
      ? 'CHATGPT_SHARED_WORKSPACE_REQUEST_COMPLETED'
      : (handledRejection ? 'CHATGPT_SHARED_WORKSPACE_REQUEST_REJECTED_SAFELY' : 'CHATGPT_SHARED_WORKSPACE_RELAY_FAILED'),
    requestObserved: true,
    requestId: text(request.requestId),
    operation: text(request.operation),
    verificationStatus: verification.responseStatus,
    deliveryStatus,
    receiptId,
    completionReceiptId,
    primaryWrite: compactWriteResult(primaryWrite),
    answerWrite: compactWriteResult(answerWrite),
    canvasPersistence: Object.freeze({
      ok: canvasPersistence?.ok === true,
      classification: text(canvasPersistence?.classification),
      persisted: canvasPersistence?.persisted === true,
      resumed: canvasPersistence?.resumed === true,
      handoffId: text(canvasPersistence?.handoffId),
    }),
    auditReceiptWrite: compactWriteResult(auditReceiptWrite),
    eventWrite: compactWriteResult(eventWrite),
    responseWrite: compactWriteResult(responseWrite),
    completionWrite: compactWriteResult(completionWrite),
    responsePublished: responseWrite.ok === true,
    publicationRecovered: publicationRecovery?.ok === true,
  });
}

export function isDirectCliEntrypoint({ metaUrl = import.meta.url, argv1 = process.argv[1] } = {}) {
  if (!argv1) return false;
  return path.resolve(fileURLToPath(metaUrl)) === path.resolve(argv1);
}

if (isDirectCliEntrypoint()) {
  const result = await runChatGptSharedWorkspaceGitHubRelay();
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exitCode = result.ok ? 0 : 2;
}
