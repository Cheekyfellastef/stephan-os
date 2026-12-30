#!/usr/bin/env node
import { projectSovereignCapabilityCatalogTruth } from '../shared/agents/sovereignCommanderCapabilityParityV1.mjs';
import { MAINTENANCE_RECOVERY_OPERATIONS, projectMaintenanceRecoveryReceiptV1 } from '../shared/agents/sovereignMaintenanceRecoveryMailboxV1.mjs';
import { FRONTEND_VISIBILITY_OPERATIONS, FRONTEND_VISIBILITY_START_OPERATION,
  projectFrontendVisibilityReceiptV1 } from '../shared/agents/sovereignFrontendVisibilityMailboxV1.mjs';
import { validateWindowsCalibrationRemoteProjectionV1 } from '../shared/agents/sovereignWindowsCalibrationRemoteV1.mjs';
import { FLEET_SUPERVISOR_ACTION, projectFleetSupervisorReceiptV1,
  compactFleetSupervisorReceiptV1 } from '../shared/agents/sovereignCommanderFleetGoalSupervisorReceiptV1.mjs';
import { SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER } from '../shared/agents/sovereignMaintenanceAdmissionV1.mjs';
import { SPATIAL_PREPARE_ACTION, projectSpatialPreparationReceiptV1 } from '../shared/agents/sovereignSpatialWorkspaceV1.mjs';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { updateStephanosFromChat } from '../shared/agents/stephanosChatUpdate.mjs';
import { runBattleBridgeDiagnostics } from '../shared/agents/codexDispatchHostOps.mjs';
import { createSanitizedSharedWorkspaceProjection } from '../shared/agents/chatGptParticipantBridgeV1.mjs';
import {
  DEFAULT_STALE_AFTER_MS,
  validateSharedWorkspaceRecord,
} from '../shared/agents/sharedAgentWorkspaceStore.mjs';
import {
  buildStephanosCapabilityRegistrySummary,
  validateStephanosCapabilityRegistry,
} from '../shared/agents/stephanosCapabilityRegistry.mjs';
import { cancelBoundedMission } from '../stephanos-server/services/missionOrchestratorControlService.js';
import { quarantineOriginalSourceAttempt } from '../stephanos-server/services/originalSourceAttemptFenceService.js';
import { quarantineUnknownProcessingClaim } from '../stephanos-server/services/prospectiveUnknownProcessingClaimService.js';
import { authenticateOriginalWriterExclusionEvidence } from '../stephanos-server/services/originalSourceWriterCustodyService.js';
import { authenticateLegacyOrphanQuarantine, authenticateProspectiveOrphanQuarantine } from '../stephanos-server/services/legacyOriginalSourceOrphanQuarantineV1.js';
import { resolveCriticalBacklogRuntimePaths } from '../stephanos-server/services/criticalBacklogConveyorServiceCore.js';
import { readAuthoritativeProgrammeProjection } from '../stephanos-server/services/programmeAuthorityService.js';
import { readVerifiedStephanosNativeRoutingCandidate } from '../shared/agents/stephanosNativeCapacityRoutingAdmissionV1.mjs';
import { runBattleBridgeWorkerWatchdogAcceptance } from './battle-bridge-worker-watchdog-acceptance.mjs';
import { projectSovereignCaretakerExecutionEvidence, reconcileBattleBridgeControlPlane } from '../shared/agents/battleBridgeControlPlaneSelfRepairV1.mjs';
import { runBattleBridgeMonitorMultiplexerCanary } from './battle-bridge-monitor-multiplexer-canary.mjs';
import {
  BATTLE_BRIDGE_MAILBOX_MAX_BATCH,
  BATTLE_BRIDGE_GITHUB_COMMAND_ISSUE,
  BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY,
  MISSION_ORCHESTRATOR_CANCEL_OPERATION,
  buildBattleBridgeGitHubCommandReceipt,
  executeBattleBridgeGitHubCommand,
  executeBattleBridgeGitHubCommandBatch,
  hasUnsafeMailboxTelemetryText,
  isTerminalizableOwnerCommandBlocker,
  projectMailboxReceiptRequestId,
  selectBattleBridgeGitHubCommandBatch,
  validateBattleBridgeGitHubCommand,
} from '../shared/agents/battleBridgeGitHubCommandMailbox.mjs';
import { dispatchExactHeadWindowsBrowserProof } from '../shared/agents/exactHeadWindowsBrowserProofDispatch.mjs';
import { appendMusicSpotifyLinkCandidate } from '../shared/agents/musicSpotifyLinkBridge.mjs';
import {
  createWindowsSafeMailboxReceiptFilename,
  getReadableMailboxReceiptFilenames,
} from '../shared/agents/windowsSafeMailboxReceiptFilename.mjs';
import { BATTLE_BRIDGE_WINDOWS_HOST } from '../shared/agents/battleBridgeWindowsHosts.mjs';
import { FORGE_SHADOW_BATTLE_BRIDGE_OPERATION } from '../shared/agents/forgeShadowBattleBridgeAdapterV1.mjs';
import { publishCodexCapacityToSharedWorkspace } from '../shared/agents/codexCapacitySharedWorkspace.mjs';
import {
  GUARDED_CODEX_TASK_DISPATCH_OPERATION,
  executeGuardedCodexTaskOnBattleBridge,
} from '../shared/agents/battleBridgeCodexTaskDispatchV1.mjs';
import { GUARDED_CODEX_TASK_READBACK_OPERATION } from '../shared/agents/battleBridgeCodexTaskReadbackV1.mjs';
import { classifyAllowlistedRecoveryAdapterBlocker } from '../shared/agents/recoveryAdapterBlockerClassifier.mjs';
import { CRITICAL_BACKLOG_DECISION } from '../shared/agents/criticalBacklogConveyor.mjs';
import { verifyMailboxOutboxGuardLease, readJsonObject, atomicWriteJson } from './battle-bridge-github-command-mailbox-outbox-guard-v1.mjs';
import { CANONICAL_MAILBOX_ISSUE, RETIRED_CANONICAL_MAILBOX_ISSUES } from '../shared/agents/canonicalMailboxAuthorityV1.mjs';
import { MAILBOX_ROTATION_OPERATION, MAILBOX_ROTATION_REQUEST_ID, MAILBOX_ROTATION_SHA, auditMailboxRotationComments,
  parseMailboxRotationComment, mailboxRotationCommandAllowed, projectMailboxRotation,
  validateMailboxRotationRecord, projectMailboxRotationReceipt,
  mailboxRotationVerifyAdmissionReady } from '../shared/agents/canonicalMailboxRotationV1.mjs';
import { createMailboxExecutionLedger } from './canonical-mailbox-execution-ledger-v1.mjs';
import { inspectHistoricalMailboxTerminal, projectHistoricalTerminalAttestation,
  HISTORICAL_TERMINAL_ATTESTATION_VERDICT } from '../shared/agents/mailboxHistoricalTerminalAttestationV1.mjs';
import { executeMailboxRotationOnHost, readMailboxAuthorityLiteral, verifyMailboxRotationActivationPull,
  refreshMailboxRotationActionsEvidence } from './canonical-mailbox-rotation-host-v1.mjs';
import { buildMailboxRotationFence, findMailboxRotationFence } from '../shared/agents/canonicalMailboxRotationFenceV1.mjs';
import { inventoryMailboxRotationExecution, collectMailboxActionProofsNative } from './canonical-mailbox-action-evidence-v2.mjs';
import { readBrokeredGithubJson } from '../shared/agents/githubObservationBrokerV1.mjs';
import { SOVEREIGN_COMMANDER_INSTALL_OPERATION } from '../shared/agents/sovereignCommanderBattleBridgeV1.mjs';
import {
  SOVEREIGN_COMMANDER_REMOTE_OPERATION,
  safeCpuPressureSnapshotProjection,
  projectUiHealthSnapshotV1,
  projectSovereignCoreDaemonStatusV1,
} from '../shared/agents/sovereignCommanderRemoteMailboxV1.mjs';
import { projectBattleBridgeGitConfigurationDiagnosticV1 }
  from '../shared/agents/battleBridgeGitConfigurationDiagnosticV1.mjs';

import { STARFIELD_VR_NATIVE_BUILD_OPERATION, projectStarfieldVrNativeBuildReceipt } from '../shared/agents/starfieldVrNativeBuildV1.mjs';

export { createWindowsSafeMailboxReceiptFilename } from '../shared/agents/windowsSafeMailboxReceiptFilename.mjs';

export const BATTLE_BRIDGE_MAILBOX_MAX_RECEIPT_PUBLICATION_ATTEMPTS_PER_CYCLE = 1;

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const expectedRepoRoot = resolve(process.env.USERPROFILE || homedir(), 'Documents', 'GitHub', 'stephan-os');
const mailboxWorkspaceRoot = resolve(process.env.STEPHANOS_SHARED_WORKSPACE_ROOT || join(homedir(), 'Documents', 'Stephanos', 'shared-agent-workspace'));
const sharedWorkspaceRoot = resolve(process.env.STEPHANOS_SHARED_AGENT_WORKSPACE || join(homedir(), 'Documents', 'Stephanos-openclaw-workspace'));
const mailboxStateRoot = join(mailboxWorkspaceRoot, 'github-command-mailbox');
const canonicalReceiptRoot = join(sharedWorkspaceRoot, 'receipts', 'github-command-mailbox');
const criticalBacklogStatusPath = join(sharedWorkspaceRoot, 'status', 'critical-backlog-conveyor-current.json');
const statePath = join(mailboxStateRoot, 'state.json');
const executionLedger = createMailboxExecutionLedger(mailboxStateRoot);
const MAX_GITHUB_JSON_BYTES = 2 * 1024 * 1024;
const MAX_GITHUB_RECEIPT_JSON_BYTES = 9 * 1024;
const MAX_LOCAL_RECEIPT_BYTES = 256 * 1024;
const MAX_CRITICAL_BACKLOG_STATUS_BYTES = 64 * 1024;
const SAFE_REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,120}$/;
const SAFE_PROOF_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,239}$/;
const SAFE_CONVEYOR_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/i;
const EXACT_GIT_HEAD_PATTERN = /^[0-9a-f]{40}$/i;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/i;
const OCI_DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/i;
const FORGE_BACKUP_VOLUME_PATTERN = /^stephanos-forge-shadow-backup-[0-9a-f]{16}$/i;
const MAIN_TARGETING_CONTROL_OPERATIONS = new Set([
  STARFIELD_VR_NATIVE_BUILD_OPERATION,
  MAILBOX_ROTATION_OPERATION,
  'UPDATE_STEPHANOS_FROM_CHAT',
  'INSTALL_UNATTENDED_GITHUB_SYNC',
  MISSION_ORCHESTRATOR_CANCEL_OPERATION,
  'RUN_WORKER_WATCHDOG_ACCEPTANCE',
  'START_REMOTE_COMMANDER',
  'REPAIR_BATTLE_BRIDGE_CONTROL_PLANE',
  'INSTALL_BATTLE_BRIDGE_RECOVERY_MESH',
  'WAKE_BATTLE_BRIDGE_RECOVERY_MESH',
  'RUN_MONITOR_MULTIPLEXER_ACCEPTANCE',
  'INSTALL_FORGE_SHADOW_M2',
  'APPLY_VERIFIED_SPOTIFY_LINK',
  'REDEEM_BANKED_CODEX_RATE_LIMIT_RESET',
  GUARDED_CODEX_TASK_DISPATCH_OPERATION,
  GUARDED_CODEX_TASK_READBACK_OPERATION,
  SOVEREIGN_COMMANDER_INSTALL_OPERATION,
  SOVEREIGN_COMMANDER_REMOTE_OPERATION,
  FRONTEND_VISIBILITY_START_OPERATION,
]);
const SAFE_CONVEYOR_DECISIONS = new Set(Object.values(CRITICAL_BACKLOG_DECISION));
const RECOVERY_MESH_SAFE_WAKE_ADAPTER_BLOCKERS = Object.freeze(new Set([
  'RECOVERY_PATH_REPARSE_ANCESTOR_REJECTED',
  'RECOVERY_PATH_ANCESTOR_IDENTITY_CHANGED',
  'RECOVERY_ROUTE_EVIDENCE_ISSUER_INVALID',
  'RECOVERY_ROUTE_EVIDENCE_REQUIRED',
  'RECOVERY_GITHUB_RECEIPT_REF_INVALID',
  'RECOVERY_CANONICAL_GIT_EXECUTABLE_MISSING',
  'RECOVERY_GITHUB_RECEIPT_AUTHORITY_INVALID',
  'RECOVERY_MESH_TASK_NOT_INSTALLED',
  'RECOVERY_MESH_TASK_ACTION_INVALID',
  'RECOVERY_MESH_TASK_PRINCIPAL_INVALID',
  'RECOVERY_MESH_TASK_SETTINGS_INVALID',
  'RECOVERY_MESH_TASK_START_FAILED',
]));

function bounded(value, limit = 12000) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  return text.length > limit ? `${text.slice(0, limit)}\n...[truncated]` : text;
}

function run(executable, args, options = {}) {
  const result = spawnSync(executable, args, {
    cwd: options.cwd || repoRoot,
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    timeout: options.timeout || 900000,
    maxBuffer: options.maxBuffer || MAX_GITHUB_JSON_BYTES,
  });
  const stdout = String(result.stdout || '');
  const stderr = String(result.stderr || '');
  return {
    ok: !result.error && result.status === 0,
    status: result.status ?? null,
    stdout: options.preserveStdout ? stdout : bounded(stdout),
    stderr: bounded(stderr),
    error: result.error?.message || '',
  };
}

function readMailboxCheckoutHead() {
  const source = run(BATTLE_BRIDGE_WINDOWS_HOST.git, ['rev-parse', 'HEAD'], { timeout: 120000 });
  const sourceHead = String(source?.stdout || '').trim().toLowerCase();
  return source?.ok === true && EXACT_GIT_HEAD_PATTERN.test(sourceHead) ? sourceHead : '';
}

export function decideMailboxProcessGeneration(processSourceHead = '', currentSourceHead = '') {
  const processHead = String(processSourceHead || '').trim().toLowerCase();
  const currentHead = String(currentSourceHead || '').trim().toLowerCase();
  if (!EXACT_GIT_HEAD_PATTERN.test(processHead)) {
    return Object.freeze({
      yield: true,
      reason: 'MAILBOX_PROCESS_SOURCE_HEAD_UNPROVEN',
      processSourceHead: '',
      sourceHead: EXACT_GIT_HEAD_PATTERN.test(currentHead) ? currentHead : '',
    });
  }
  if (!EXACT_GIT_HEAD_PATTERN.test(currentHead)) {
    return Object.freeze({
      yield: true,
      reason: 'MAILBOX_CHECKOUT_HEAD_UNPROVEN',
      processSourceHead: processHead,
      sourceHead: '',
    });
  }
  if (processHead !== currentHead) {
    return Object.freeze({
      yield: true,
      reason: 'CHECKOUT_HEAD_CHANGED_SINCE_PROCESS_START',
      processSourceHead: processHead,
      sourceHead: currentHead,
    });
  }
  return false;
}

export const MAILBOX_PROCESS_SOURCE_HEAD = process.platform === 'win32' ? readMailboxCheckoutHead() : '';

export function parseBoundedGitHubJson(stdout, maxBytes = MAX_GITHUB_JSON_BYTES) {
  const text = String(stdout || '');
  const byteLength = Buffer.byteLength(text, 'utf8');
  if (byteLength > maxBytes) {
    throw new Error(`GITHUB_RESPONSE_TOO_LARGE:${byteLength}:${maxBytes}`);
  }
  try {
    return JSON.parse(text || 'null');
  } catch (error) {
    throw new Error(`GITHUB_RESPONSE_JSON_INVALID:${error?.message || String(error)}`);
  }
}

function safeProofRefs(value) {
  return Array.isArray(value)
    ? value.map(String).filter((ref) => SAFE_PROOF_REF_PATTERN.test(ref) && !ref.includes('..')).slice(0, 20)
    : [];
}

function safeConveyorId(value) {
  const normalized = String(value || '').trim();
  return SAFE_CONVEYOR_ID_PATTERN.test(normalized) ? normalized : '';
}

function safeConveyorIds(value) {
  return Array.isArray(value) ? [...new Set(value.map(safeConveyorId).filter(Boolean))].slice(0, 20) : [];
}

function safeConveyorDecision(value) {
  const normalized = String(value || '').trim().toUpperCase();
  return SAFE_CONVEYOR_DECISIONS.has(normalized) ? normalized : '';
}

function safeConveyorAction(value) {
  const normalized = String(value || '').trim();
  if (!normalized || normalized.length > 500 || /[\\/]|[A-Za-z]:|\.\./.test(normalized)) return '';
  return normalized;
}

function safeTimestamp(value) {
  const ms = Date.parse(String(value || ''));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}

function safeNonNegativeNumber(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : 0;
}

function safeOptionalNonNegativeInteger(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  return Number.isSafeInteger(numeric) && numeric >= 0 ? numeric : null;
}

function safeTelemetryText(value, limit = 500) {
  const normalized = String(value ?? '').trim();
  if (hasUnsafeMailboxTelemetryText(normalized)) return '';
  return normalized.length > limit ? normalized.slice(0, limit) : normalized;
}

function safeTelemetryId(value) {
  const normalized = safeTelemetryText(value, 160);
  return /^[A-Za-z0-9][A-Za-z0-9._:#-]{1,159}$/.test(normalized) ? normalized : '';
}

function providerExecutionTruthProjection(value = {}) {
  const fields = ['dispatchJobId', 'providerTaskId', 'providerExecutionStarted', 'resultReadbackOperation'];
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || !fields.some((field) => Object.prototype.hasOwnProperty.call(value, field))) {
    return Object.freeze({});
  }
  return Object.freeze({
    dispatchJobId: safeTelemetryId(value.dispatchJobId),
    providerTaskId: safeTelemetryId(value.providerTaskId),
    providerExecutionStarted: value.providerExecutionStarted === true,
    resultReadbackOperation: safeTelemetryText(value.resultReadbackOperation, 120),
  });
}

function dispatchRoutingTelemetryProjection(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return Object.freeze({});
  return Object.freeze({
    dispatcherState: safeTelemetryText(value.dispatcherState, 120).toUpperCase(),
    decision: safeTelemetryText(value.decision, 160).toUpperCase(),
    dispatcherFinalVerdict: safeTelemetryText(value.dispatcherFinalVerdict, 160).toUpperCase(),
    exactNextAction: safeTelemetryText(value.exactNextAction, 600),
    capacityDecision: safeTelemetryText(value.capacityDecision, 160).toUpperCase(),
    capacityAvailability: safeTelemetryText(value.capacityAvailability, 120).toUpperCase(),
    externalCandidateCount: safeNonNegativeNumber(value.externalCandidateCount),
  });
}

function safeTelemetrySha(value) {
  const normalized = safeTelemetryText(value, 40).toLowerCase();
  return EXACT_GIT_HEAD_PATTERN.test(normalized) ? normalized : '';
}

function safeTelemetryFingerprint(value) {
  const normalized = safeTelemetryText(value, 64).toLowerCase();
  return /^[0-9a-f]{64}$/.test(normalized) ? normalized : '';
}

function safeTelemetryBranch(value) {
  const normalized = safeTelemetryText(value, 240);
  return /^[A-Za-z0-9][A-Za-z0-9._/-]{0,239}$/.test(normalized) && !normalized.includes('..')
    ? normalized
    : '';
}

export function classifyRecoveryMeshWakeAdapterFailure(invocation = {}) {
  return classifyAllowlistedRecoveryAdapterBlocker({
    stdout: invocation?.stdout,
    stderr: invocation?.stderr,
    allowlist: RECOVERY_MESH_SAFE_WAKE_ADAPTER_BLOCKERS,
    fallback: 'RECOVERY_MESH_WAKE_ADAPTER_FAILED',
  });
}

function telemetryPosture(value = {}) {
  return Object.freeze({
    state: safeTelemetryText(value?.state || value?.status || 'UNKNOWN', 80).toUpperCase(),
    allGreen: value?.allGreen === true,
    mergeable: typeof value?.mergeable === 'boolean' ? value.mergeable : null,
    summary: safeTelemetryText(value?.summary, 300),
    proofRefs: safeProofRefs(value?.proofRefs),
  });
}

function telemetryReceipt(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return Object.freeze({
    repository: safeTelemetryText(value.repository, 160),
    issueNumber: safeNonNegativeNumber(value.issueNumber),
    prNumber: safeNonNegativeNumber(value.prNumber),
    branch: safeTelemetryBranch(value.branch),
    sourceHead: safeTelemetrySha(value.sourceHead),
    workerId: safeTelemetryId(value.workerId),
    workerType: safeTelemetryId(value.workerType),
    executionId: safeTelemetryId(value.executionId),
    leaseKey: safeTelemetryId(value.leaseKey),
    state: safeTelemetryText(value.state, 80).toUpperCase(),
    phase: safeTelemetryText(value.phase, 120).toUpperCase(),
    sequence: safeNonNegativeNumber(value.sequence),
    timestampUtc: safeTimestamp(value.timestampUtc),
    heartbeatExpiresAtUtc: safeTimestamp(value.heartbeatExpiresAtUtc),
    blocker: safeTelemetryText(value.blocker, 200),
    operatorActionRequired: value.operatorActionRequired === true,
    expectedNextAction: safeTelemetryText(value.expectedNextAction, 500),
    proofRefs: safeProofRefs(value.proofRefs),
  });
}

function projectWorkerTelemetry(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const worker = value.worker || {};
  const task = value.task || {};
  const heartbeat = value.heartbeat || {};
  const lease = value.lease || {};
  const posture = value.testsChecksReview || {};
  return Object.freeze({
    schemaVersion: safeTelemetryText(value.schemaVersion, 120),
    ok: value.ok === true,
    workerActive: value.workerActive === true,
    workerAlive: typeof value.workerAlive === 'boolean' ? value.workerAlive : null,
    workerStatus: safeTelemetryText(value.workerStatus, 80).toUpperCase(),
    worker: Object.freeze({
      pid: safeNonNegativeNumber(worker.pid),
      observedPid: safeNonNegativeNumber(worker.observedPid),
      commandIdentity: safeTelemetryText(worker.commandIdentity, 240),
      commandLineVerified: worker.commandLineVerified === true,
      taskName: safeTelemetryText(worker.taskName, 160),
      scheduledTaskState: safeTelemetryText(worker.scheduledTaskState, 80).toUpperCase(),
    }),
    task: Object.freeze({
      taskId: safeTelemetryId(task.taskId),
      goalId: safeTelemetryText(task.goalId, 160),
      issueNumber: safeNonNegativeNumber(task.issueNumber),
      prNumber: safeNonNegativeNumber(task.prNumber),
      branch: safeTelemetryBranch(task.branch),
      headSha: safeTelemetrySha(task.headSha),
      phase: safeTelemetryText(task.phase, 120).toUpperCase(),
      boundedAction: safeTelemetryText(task.boundedAction, 500),
    }),
    heartbeat: Object.freeze({
      timestampUtc: safeTimestamp(heartbeat.timestampUtc),
      ageMs: heartbeat.ageMs === null ? null : safeNonNegativeNumber(heartbeat.ageMs),
      fresh: heartbeat.fresh === true,
      headSha: safeTelemetrySha(heartbeat.headSha),
      branch: safeTelemetryBranch(heartbeat.branch),
      tickVerdict: safeTelemetryText(heartbeat.tickVerdict, 120),
      errors: Array.isArray(heartbeat.errors)
        ? heartbeat.errors.map((item) => safeTelemetryText(item, 160)).filter(Boolean).slice(0, 20)
        : [],
    }),
    lease: Object.freeze({
      observed: lease.observed === true,
      valid: lease.valid === true,
      active: lease.active === true,
      leaseId: safeTelemetryId(lease.leaseId),
      laneId: safeTelemetryId(lease.laneId),
      ownerId: safeTelemetryId(lease.ownerId),
      repository: safeTelemetryText(lease.repository, 160),
      issueNumber: safeNonNegativeNumber(lease.issueNumber),
      prNumber: safeNonNegativeNumber(lease.prNumber),
      branch: safeTelemetryBranch(lease.branch),
      headSha: safeTelemetrySha(lease.headSha),
      acquiredAtUtc: safeTimestamp(lease.acquiredAtUtc),
      renewedAtUtc: safeTimestamp(lease.renewedAtUtc),
      expiresAtUtc: safeTimestamp(lease.expiresAtUtc),
      errors: Array.isArray(lease.errors)
        ? lease.errors.map((item) => safeTelemetryText(item, 160)).filter(Boolean).slice(0, 20)
        : [],
    }),
    latestExecutionReceipt: telemetryReceipt(value.latestExecutionReceipt),
    testsChecksReview: Object.freeze({
      tests: telemetryPosture(posture.tests),
      checks: telemetryPosture(posture.checks),
      review: telemetryPosture(posture.review),
    }),
    blockers: Array.isArray(value.blockers)
      ? value.blockers.map((item) => safeTelemetryText(item, 200)).filter(Boolean).slice(0, 30)
      : [],
    operatorActionRequired: value.operatorActionRequired === true,
    nextAction: safeTelemetryText(value.nextAction, 600),
    evidenceRefs: Object.freeze([
      'status/mission-orchestrator-worker-heartbeat.json',
      'status/source-mutation-lease-current.json',
      'status/battle-bridge-mailbox-receipt-index.json',
    ]),
    finalVerdict: safeTelemetryText(value.finalVerdict, 120).toUpperCase(),
  });
}

function isExactWindowsProofOperation(receipt = {}, operationResult = {}) {
  return receipt?.operation === 'RUN_EXACT_HEAD_WINDOWS_BROWSER_PROOF'
    || operationResult?.operation === 'RUN_EXACT_HEAD_WINDOWS_BROWSER_PROOF';
}

function projectedPullRequestHeads(receipt = {}, operationResult = {}) {
  const requested = String(
    receipt?.pullRequestHead
      || operationResult?.requestedPullRequestHead
      || operationResult?.pullRequestHead
      || '',
  ).trim().toLowerCase();
  const observed = String(
    operationResult?.observedPullRequestHead
      || operationResult?.pullRequestHead
      || '',
  ).trim().toLowerCase();
  return Object.freeze({ requested, observed });
}

function projectedExpectedHeadMatch(receipt = {}, operationResult = {}) {
  const expectedHead = String(receipt?.expectedHead || operationResult?.expectedHead || '').trim().toLowerCase();
  if (isExactWindowsProofOperation(receipt, operationResult)) {
    const { requested: requestedPullRequestHead, observed: observedPullRequestHead } = projectedPullRequestHeads(receipt, operationResult);
    const localHead = String(operationResult?.localHead || '').trim().toLowerCase();
    const proofTarget = String(receipt?.proofTarget || operationResult?.proofTarget || 'PULL_REQUEST_HEAD');
    const mergeCommitHead = String(operationResult?.mergeCommitHead || '').trim().toLowerCase();
    const githubMainHead = String(operationResult?.githubMainHead || '').trim().toLowerCase();
    if (proofTarget === 'MERGED_MAIN') {
      return EXACT_GIT_HEAD_PATTERN.test(expectedHead)
        && EXACT_GIT_HEAD_PATTERN.test(requestedPullRequestHead)
        && EXACT_GIT_HEAD_PATTERN.test(observedPullRequestHead)
        && EXACT_GIT_HEAD_PATTERN.test(mergeCommitHead)
        && EXACT_GIT_HEAD_PATTERN.test(githubMainHead)
        && EXACT_GIT_HEAD_PATTERN.test(localHead)
        && operationResult?.mergeCommitIncluded === true
        && requestedPullRequestHead === observedPullRequestHead
        && expectedHead === githubMainHead
        && expectedHead === localHead;
    }
    return EXACT_GIT_HEAD_PATTERN.test(expectedHead)
      && EXACT_GIT_HEAD_PATTERN.test(requestedPullRequestHead)
      && EXACT_GIT_HEAD_PATTERN.test(observedPullRequestHead)
      && EXACT_GIT_HEAD_PATTERN.test(localHead)
      && requestedPullRequestHead === observedPullRequestHead
      && expectedHead === requestedPullRequestHead
      && expectedHead === localHead;
  }
  if (typeof operationResult?.expectedHeadMatch === 'boolean') {
    return operationResult.expectedHeadMatch;
  }
  const sourceHead = String(operationResult?.sourceHead || '').trim().toLowerCase();
  return EXACT_GIT_HEAD_PATTERN.test(expectedHead)
    && EXACT_GIT_HEAD_PATTERN.test(sourceHead)
    && expectedHead === sourceHead;
}

function safeBoolean(value) {
  return typeof value === 'boolean' ? value : null;
}

function starfieldVrReadinessBlockerProjector(receipt, execution) {
  const boundReadiness = receipt?.schemaVersion === 'stephanos.battle-bridge-github-command-receipt.v1'
    && receipt.operation === 'READ_STARFIELD_VR_LAUNCH_READINESS'
    && Boolean(projectMailboxReceiptRequestId(receipt.requestId))
    && execution?.operation === receipt.operation && execution?.requestId === receipt.requestId;
  // This fixed policy code contains "session" but no session identifier. Keep
  // the exception inside the original readiness blocker context; all other
  // values and telemetry fields retain the global privacy filter.
  return (value) => boundReadiness && value === 'meta-air-link-session-not-active'
    ? value : safeTelemetryText(value, 200);
}

function safeStarfieldVrProviderReadinessProjection(value, projectBlocker) {
  if (!Array.isArray(value)) return Object.freeze([]);
  const providers = ['vorpx', 'mutar-openxr', 'starfield2vr'];
  const codes = (items, project = (item) => safeTelemetryText(item, 200)) => Object.freeze(Array.isArray(items)
    ? items.filter((item) => typeof item === 'string' && project(item) === item && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/.test(item)).slice(0, 30)
    : []);
  return Object.freeze(providers.flatMap((provider) => {
    const records = value.filter((item) => item && typeof item === 'object' && item.provider === provider);
    if (records.length !== 1) return [];
    const item = records[0];
    return [Object.freeze({
      provider,
      launchReady: item.launchReady === true && item.selectedProvider === provider && item.verdict === 'STARFIELD_VR_LAUNCH_READY',
      launchAllowed: false,
      blockers: codes(item.blockers, projectBlocker),
      warnings: codes(item.warnings),
      receiptWritten: item.receiptWritten === true,
    })];
  }));
}

function safeSha256(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return SHA256_HEX_PATTERN.test(normalized) ? normalized : '';
}

function safeBattleBridgeObservationReceiptProjection(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || value.schemaVersion !== 'stephanos.battle-bridge-observation.v1'
    || value.ok !== true
    || value.hostRole !== 'battle-bridge'
    || value.readOnly !== true
    || value.arbitraryShellAllowed !== false
    || value.secretMaterialIncluded !== false
    || value.finalVerdict !== 'BATTLE_BRIDGE_OBSERVATION_READY') return null;

  const safeInteger = (input, max = Number.MAX_SAFE_INTEGER) => {
    const number = Number(input);
    return Number.isSafeInteger(number) && number >= 0 && number <= max ? number : null;
  };
  const safeModelName = (input) => {
    const candidate = String(input ?? '').trim();
    return /^[A-Za-z0-9][A-Za-z0-9._:/+\-]{0,119}$/.test(candidate) ? candidate : '';
  };
  const safeModels = (items, loaded = false) => Object.freeze(
    (Array.isArray(items) ? items : []).slice(0, 32).flatMap((model) => {
      const name = safeModelName(model?.name);
      if (!name) return [];
      return [Object.freeze(loaded ? {
        name,
        sizeBytes: safeInteger(model?.sizeBytes),
        sizeVramBytes: safeInteger(model?.sizeVramBytes),
        contextLength: safeInteger(model?.contextLength, 10_000_000),
      } : {
        name,
        sizeBytes: safeInteger(model?.sizeBytes),
        parameterSize: safeTelemetryText(model?.parameterSize, 40),
        quantizationLevel: safeTelemetryText(model?.quantizationLevel, 40),
        family: safeTelemetryText(model?.family, 80),
      })];
    }),
  );
  const safeService = (service = {}) => Object.freeze({
    reachable: service?.reachable === true,
    ready: service?.ready === true,
    httpStatus: safeInteger(service?.httpStatus, 599) ?? 0,
  });
  const installedModels = safeModels(value?.ollama?.installedModels, false);
  const loadedModels = safeModels(value?.ollama?.loadedModels, true);

  return Object.freeze({
    schemaVersion: 'stephanos.battle-bridge-observation.v1',
    ok: true,
    capturedAtUtc: safeTimestamp(value?.capturedAtUtc),
    hostRole: 'battle-bridge',
    uptimeSeconds: safeInteger(value?.uptimeSeconds),
    memory: Object.freeze({
      totalBytes: safeInteger(value?.memory?.totalBytes),
      freeBytes: safeInteger(value?.memory?.freeBytes),
      usedBytes: safeInteger(value?.memory?.usedBytes),
    }),
    gpu: Object.freeze({
      available: value?.gpu?.available === true,
      name: safeTelemetryText(value?.gpu?.name, 120),
      memoryTotalMiB: safeInteger(value?.gpu?.memoryTotalMiB, 1_000_000),
      memoryUsedMiB: safeInteger(value?.gpu?.memoryUsedMiB, 1_000_000),
      memoryFreeMiB: safeInteger(value?.gpu?.memoryFreeMiB, 1_000_000),
      utilizationGpuPercent: safeInteger(value?.gpu?.utilizationGpuPercent, 100),
    }),
    ollama: Object.freeze({
      reachable: value?.ollama?.reachable === true,
      installedModelCount: installedModels.length,
      loadedModelCount: loadedModels.length,
      installedModels,
      loadedModels,
    }),
    services: Object.freeze(Object.fromEntries(
      ['ui', 'backend', 'openclaw', 'sovereign-commander', 'ollama']
        .map((id) => [id, safeService(value?.services?.[id])]),
    )),
    readOnly: true,
    arbitraryShellAllowed: false,
    secretMaterialIncluded: false,
    finalVerdict: 'BATTLE_BRIDGE_OBSERVATION_READY',
  });
}

function safeProjectSearchReceiptProjection(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value?.projectSearch && typeof value.projectSearch === 'object' && !Array.isArray(value.projectSearch)
    ? value.projectSearch
    : value;
  const queryHash = safeSha256(source?.queryHash);
  const resultCount = Number(source?.resultCount);
  const rawResults = Array.isArray(source?.results) ? source.results : [];
  const results = rawResults.slice(0, 30).flatMap((entry) => {
    const relativePath = safeTelemetryText(entry?.relativePath, 240).replaceAll('\\', '/');
    const line = Number(entry?.line);
    const column = Number(entry?.column);
    if (!relativePath
      || relativePath.startsWith('/')
      || relativePath.includes('..')
      || /^[A-Za-z]:/.test(relativePath)
      || !Number.isSafeInteger(line) || line < 1
      || !Number.isSafeInteger(column) || column < 1) return [];
    return [Object.freeze({ relativePath, line, column })];
  });
  if (!queryHash
    || !Number.isSafeInteger(resultCount)
    || resultCount < 0
    || resultCount > 30
    || resultCount !== rawResults.length
    || results.length !== rawResults.length) return null;
  return Object.freeze({
    queryHash,
    resultCount: results.length,
    truncated: source?.truncated === true,
    results: Object.freeze(results),
  });
}

function safeMeterStatusReceiptProjection(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || value.schemaVersion !== 'stephanos.sovereign-meter-status.v1'
    || value.ok !== true
    || value.readOnly !== true
    || value.arbitraryShellAllowed !== false
    || value.secretMaterialIncluded !== false
    || value.unknownMeansGreen !== false) return null;

  const safePercent = (input) => {
    if (input === null || input === undefined) return null;
    const number = Number(input);
    return Number.isFinite(number) && number >= 0 && number <= 100
      ? Math.round(number * 100) / 100
      : null;
  };
  const safeInteger = (input) => {
    if (input === null || input === undefined) return null;
    const number = Number(input);
    return Number.isSafeInteger(number) && number >= 0 ? number : null;
  };
  const safeId = (input) => {
    const candidate = safeTelemetryText(input, 120).toLowerCase();
    return /^[a-z0-9][a-z0-9._:-]{0,119}$/.test(candidate) ? candidate : '';
  };
  const meters = Object.freeze((Array.isArray(value.meters) ? value.meters : [])
    .slice(0, 64)
    .flatMap((meter) => {
      const meterId = safeId(meter?.meterId);
      const provider = safeId(meter?.provider);
      const source = safeId(meter?.source);
      const observationState = safeTelemetryText(meter?.observationState, 20).toUpperCase();
      const trafficLight = safeTelemetryText(meter?.trafficLight, 10).toUpperCase();
      if (!meterId || !provider || !source
        || !['CURRENT', 'STALE', 'UNKNOWN'].includes(observationState)
        || !['GREEN', 'AMBER', 'RED', 'GREY'].includes(trafficLight)) return [];
      const availability = safeTelemetryText(meter?.availability, 80).toUpperCase();
      const truthState = safeTelemetryText(meter?.truthState, 80).toUpperCase();
      const blocker = safeTelemetryText(meter?.blocker, 120).toUpperCase();
      return [Object.freeze({
        meterId,
        provider,
        source,
        observationState,
        trafficLight,
        remainingPercent: safePercent(meter?.remainingPercent),
        availability: /^[A-Z0-9._:-]{0,80}$/.test(availability) ? availability : '',
        truthState: /^[A-Z0-9._:-]{0,80}$/.test(truthState) ? truthState : '',
        observedAtUtc: safeTimestamp(meter?.observedAtUtc),
        ageSeconds: safeInteger(meter?.ageSeconds),
        naturalResetAtUtc: safeTimestamp(meter?.naturalResetAtUtc),
        meterTruthUsable: meter?.meterTruthUsable === true,
        observableBySovereign: meter?.observableBySovereign === true,
        limit: safeInteger(meter?.limit),
        remaining: safeInteger(meter?.remaining),
        blocker: /^[A-Z0-9._:-]{0,120}$/.test(blocker) ? blocker : '',
      })];
    }));

  const finalVerdict = safeTelemetryText(value.finalVerdict, 100).toUpperCase();
  if (!['SOVEREIGN_METER_STATUS_READY', 'SOVEREIGN_METER_STATUS_AMBER_PRESENT', 'SOVEREIGN_METER_STATUS_RED_PRESENT'].includes(finalVerdict)) return null;
  const capturedAtUtc = safeTimestamp(value.capturedAtUtc);
  if (!capturedAtUtc) return null;

  return Object.freeze({
    schemaVersion: 'stephanos.sovereign-meter-status.v1',
    ok: true,
    capturedAtUtc,
    counts: Object.freeze({
      total: meters.length,
      green: meters.filter((item) => item.trafficLight === 'GREEN').length,
      amber: meters.filter((item) => item.trafficLight === 'AMBER').length,
      red: meters.filter((item) => item.trafficLight === 'RED').length,
      grey: meters.filter((item) => item.trafficLight === 'GREY').length,
    }),
    meters,
    readOnly: true,
    arbitraryShellAllowed: false,
    secretMaterialIncluded: false,
    unknownMeansGreen: false,
    finalVerdict,
  });
}

function safeControllerLaneStatusReceiptProjection(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || value.schemaVersion !== 'stephanos.sovereign-controller-lane-status.v1'
    || value.ok !== true
    || value.readOnly !== true
    || value.arbitraryShellAllowed !== false
    || value.sourceMutationAllowed !== false
    || value.mergeAuthority !== false
    || value.secretMaterialIncluded !== false
    || value.unknownMeansGreen !== false) return null;

  const bounded = (input, max = 1_000_000) => {
    if (input === null || input === undefined || input === '') return null;
    const number = Number(input);
    return Number.isSafeInteger(number) && number >= 0 && number <= max ? number : null;
  };
  const safeState = (input, max = 120) => {
    const candidate = safeTelemetryText(input, max).toUpperCase();
    return /^[A-Z0-9._:-]{0,120}$/.test(candidate) ? candidate : '';
  };
  const safeControllerId = (input) => {
    const candidate = safeTelemetryText(input, 80);
    return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(candidate) ? candidate : '';
  };
  const safeTitle = (input) => safeTelemetryText(input, 120).replace(/[^A-Za-z0-9 ._()#+/&:-]/g, '');
  const capturedAtUtc = safeTimestamp(value.capturedAtUtc);
  const refillHealth = safeState(value?.lanes?.refillHealth, 20);
  const finalVerdict = safeState(value.finalVerdict, 120);
  if (!capturedAtUtc || !['GREEN', 'AMBER', 'RED', 'GREY'].includes(refillHealth)) return null;
  if (![
    'SOVEREIGN_CONTROLLER_LANE_STATUS_READY',
    'SOVEREIGN_CONTROLLER_LANE_STATUS_REFILL_OR_EVIDENCE_REQUIRED',
    'SOVEREIGN_CONTROLLER_LANE_STATUS_ATTENTION_REQUIRED',
    'SOVEREIGN_CONTROLLER_LANE_STATUS_UNKNOWN',
  ].includes(finalVerdict)) return null;

  const controllers = Object.freeze((Array.isArray(value?.physical?.controllers) ? value.physical.controllers : [])
    .slice(0, 5)
    .flatMap((controller) => {
      const controllerId = safeControllerId(controller?.controllerId);
      const trafficLight = safeState(controller?.trafficLight, 20);
      if (!controllerId || !['GREEN', 'AMBER', 'RED', 'UNKNOWN'].includes(trafficLight)) return [];
      return [Object.freeze({
        controllerId,
        title: safeTitle(controller?.title),
        freshness: safeState(controller?.freshness, 40) || 'UNKNOWN',
        activityState: safeState(controller?.activityState, 80) || 'UNKNOWN',
        trafficLight,
        materialLaneCount: bounded(controller?.materialLaneCount, 100_000),
        activeLaneCount: bounded(controller?.activeLaneCount, 100_000),
        parkedLaneCount: bounded(controller?.parkedLaneCount, 100_000),
        safeEligibleWorkRemaining: bounded(controller?.safeEligibleWorkRemaining),
        blocker: safeState(controller?.blocker, 120),
      })];
    }));

  const hostLoads = Object.freeze((Array.isArray(value?.logical?.hostLoads) ? value.logical.hostLoads : [])
    .slice(0, 5)
    .flatMap((host) => {
      const controllerId = safeControllerId(host?.controllerId);
      if (!controllerId) return [];
      return [Object.freeze({
        controllerId,
        title: safeTitle(host?.title),
        logicalControllerCount: bounded(host?.logicalControllerCount),
        activeCount: bounded(host?.activeCount),
        trackingCount: bounded(host?.trackingCount),
        parkedCount: bounded(host?.parkedCount),
      })];
    }));

  const occupancy = Number(value?.lanes?.occupancyPercent);
  return Object.freeze({
    schemaVersion: 'stephanos.sovereign-controller-lane-status.v1',
    ok: true,
    capturedAtUtc,
    physical: Object.freeze({
      expected: bounded(value?.physical?.expected, 100),
      building: bounded(value?.physical?.building, 100),
      amber: bounded(value?.physical?.amber, 100),
      red: bounded(value?.physical?.red, 100),
      unknown: bounded(value?.physical?.unknown, 100),
      allCurrent: value?.physical?.allCurrent === true,
      allObservedEnabled: value?.physical?.allObservedEnabled === true,
      finalVerdict: safeState(value?.physical?.finalVerdict, 120) || 'UNKNOWN',
      controllers,
    }),
    logical: Object.freeze({
      current: value?.logical?.current === true,
      valid: value?.logical?.valid === true,
      observedAtUtc: safeTimestamp(value?.logical?.observedAtUtc),
      physicalControllerCount: bounded(value?.logical?.physicalControllerCount, 100),
      total: bounded(value?.logical?.total),
      active: bounded(value?.logical?.active),
      tracking: bounded(value?.logical?.tracking),
      parked: bounded(value?.logical?.parked),
      retired: bounded(value?.logical?.retired),
      selectedForAdmission: bounded(value?.logical?.selectedForAdmission),
      finalVerdict: safeState(value?.logical?.finalVerdict, 120) || 'UNKNOWN',
      hostLoads,
    }),
    lanes: Object.freeze({
      targetMaterialLanes: bounded(value?.lanes?.targetMaterialLanes, 100_000),
      activeMaterialLaneCount: bounded(value?.lanes?.activeMaterialLaneCount, 100_000),
      activeLaneClaimCount: bounded(value?.lanes?.activeLaneClaimCount, 100_000),
      reportedMaterialLaneCountSum: bounded(value?.lanes?.reportedMaterialLaneCountSum, 100_000),
      occupancyPercent: Number.isFinite(occupancy) && occupancy >= 0 && occupancy <= 100 ? Math.round(occupancy * 100) / 100 : null,
      freeTargetLaneSlots: bounded(value?.lanes?.freeTargetLaneSlots, 100_000),
      runnableBacklogCount: bounded(value?.lanes?.runnableBacklogCount),
      parkedPhysicalLaneCount: bounded(value?.lanes?.parkedPhysicalLaneCount, 100_000),
      reportedSafeEligibleWorkMax: bounded(value?.lanes?.reportedSafeEligibleWorkMax),
      reportedSafeEligibleWorkSum: bounded(value?.lanes?.reportedSafeEligibleWorkSum),
      refillHealth,
      refillState: safeState(value?.lanes?.refillState, 120),
    }),
    readOnly: true,
    arbitraryShellAllowed: false,
    sourceMutationAllowed: false,
    mergeAuthority: false,
    secretMaterialIncluded: false,
    unknownMeansGreen: false,
    finalVerdict,
  });
}

function safeVisibilitySnapshotReceiptProjection(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || value.schemaVersion !== 'stephanos.sovereign-visibility-snapshot.v1'
    || value.ok !== true
    || value.readOnly !== true
    || value.sourceMutationAllowed !== false
    || value.arbitraryShellAllowed !== false
    || value.arbitraryProcessInspectionAllowed !== false
    || value.rawLogsReturned !== false
    || value.rawPathsReturned !== false
    || value.secretMaterialIncluded !== false
    || value.mergeAuthority !== false
    || value.pcRestartAuthority !== false
    || value.remoteCommanderRequired !== false
    || value.unknownMeansGreen !== false) return null;

  const safeLight = (input) => {
    const candidate = safeTelemetryText(input, 20).toUpperCase();
    return ['GREEN', 'AMBER', 'RED', 'GREY'].includes(candidate) ? candidate : 'GREY';
  };
  const repository = Object.freeze({
    available: safeBoolean(value?.repository?.available),
    head: safeTelemetrySha(value?.repository?.head),
    branch: safeTelemetryBranch(value?.repository?.branch),
    dirty: safeBoolean(value?.repository?.dirty),
    changedEntryCount: safeOptionalNonNegativeInteger(value?.repository?.changedEntryCount),
    trackedChangeCount: safeOptionalNonNegativeInteger(value?.repository?.trackedChangeCount),
    untrackedCount: safeOptionalNonNegativeInteger(value?.repository?.untrackedCount),
    remoteMainAvailable: safeBoolean(value?.repository?.remoteMainAvailable)
      && Boolean(safeTelemetrySha(value?.repository?.remoteMainHead)),
    remoteMainHead: safeTelemetrySha(value?.repository?.remoteMainHead),
    rawPathsReturned: false,
  });
  const rawHeadSync = value?.headSync && typeof value.headSync === 'object' && !Array.isArray(value.headSync)
    ? value.headSync
    : {};
  const canonicalMainHead = safeTelemetrySha(rawHeadSync.canonicalMainHead || repository.remoteMainHead);
  const headSyncRepositoryHead = safeTelemetrySha(rawHeadSync.repositoryHead || repository.head);
  const headSyncRuntimeHead = safeTelemetrySha(rawHeadSync.runtimeHead || value?.core?.sourceHead);
  const admittedHeadSyncStates = new Set([
    'CURRENT',
    'REMOTE_MAIN_UNKNOWN',
    'REPOSITORY_HEAD_UNKNOWN',
    'REPOSITORY_DRIFT',
    'RUNTIME_HEAD_UNKNOWN',
    'RUNTIME_DRIFT',
  ]);
  const admittedHeadSyncActions = new Set([
    'NONE',
    'REFRESH_REMOTE_MAIN_PROOF',
    'REPAIR_REPOSITORY_VISIBILITY',
    'SYNC_REPOSITORY_TO_MAIN',
    'REPAIR_RUNTIME_HEAD_VISIBILITY',
    'RELOAD_RUNTIME_AT_REPOSITORY_HEAD',
  ]);
  const rawHeadSyncState = safeTelemetryText(rawHeadSync.syncState, 40).toUpperCase();
  const syncState = admittedHeadSyncStates.has(rawHeadSyncState)
    ? rawHeadSyncState
    : 'REMOTE_MAIN_UNKNOWN';
  const rawHeadSyncLight = safeTelemetryText(rawHeadSync.trafficLight, 20).toUpperCase();
  const headSyncTrafficLight = ['GREEN', 'AMBER', 'RED'].includes(rawHeadSyncLight)
    ? rawHeadSyncLight
    : 'AMBER';
  const rawHeadSyncAction = safeTelemetryText(rawHeadSync.exactNextAction, 80).toUpperCase();
  const exactNextAction = admittedHeadSyncActions.has(rawHeadSyncAction)
    ? rawHeadSyncAction
    : 'REFRESH_REMOTE_MAIN_PROOF';
  const headSync = Object.freeze({
    schemaVersion: 'stephanos.sovereign-head-sync.v1',
    canonicalMainHead,
    repositoryHead: headSyncRepositoryHead,
    runtimeHead: headSyncRuntimeHead,
    remoteMainAvailable: safeBoolean(rawHeadSync.remoteMainAvailable) && Boolean(canonicalMainHead),
    exactHeadChainProven: safeBoolean(rawHeadSync.exactHeadChainProven)
      && syncState === 'CURRENT'
      && Boolean(canonicalMainHead)
      && headSyncRepositoryHead === canonicalMainHead
      && headSyncRuntimeHead === canonicalMainHead,
    syncState,
    trafficLight: headSyncTrafficLight,
    exactNextAction,
    readOnly: true,
    sourceMutationAllowed: false,
    unknownMeansGreen: false,
    finalVerdict: `SOVEREIGN_HEAD_SYNC_${syncState}`,
  });
  const observation = safeBattleBridgeObservationReceiptProjection(value?.observation);
  const controllers = safeControllerLaneStatusReceiptProjection(value?.controllers);
  let meters = null;
  if (value?.meters
    && value.meters.schemaVersion === 'stephanos.sovereign-meter-status.v1'
    && value.meters.ok === true
    && value.meters.readOnly === true
    && value.meters.arbitraryShellAllowed === false
    && value.meters.secretMaterialIncluded === false
    && value.meters.unknownMeansGreen === false) {
    const safeMeterId = (input) => {
      const candidate = safeTelemetryText(input, 120).toLowerCase();
      return /^[a-z0-9][a-z0-9._:-]{0,119}$/.test(candidate) ? candidate : '';
    };
    const attentionMeters = Object.freeze((Array.isArray(value.meters.attentionMeters)
      ? value.meters.attentionMeters
      : [])
      .slice(0, 12)
      .flatMap((meter) => {
        const meterId = safeMeterId(meter?.meterId);
        const provider = safeMeterId(meter?.provider);
        const source = safeMeterId(meter?.source);
        const observationState = safeTelemetryText(meter?.observationState, 40).toUpperCase();
        const trafficLight = safeTelemetryText(meter?.trafficLight, 20).toUpperCase();
        if (!meterId || !provider || !source
          || !['CURRENT', 'STALE', 'UNKNOWN'].includes(observationState)
          || !['GREEN', 'AMBER', 'RED', 'GREY'].includes(trafficLight)) return [];
        return [Object.freeze({
          meterId,
          provider,
          source,
          observationState,
          trafficLight,
          blocker: safeTelemetryText(meter?.blocker, 120).toUpperCase(),
        })];
      }));
    const counts = Object.freeze({
      total: safeOptionalNonNegativeInteger(value?.meters?.counts?.total),
      green: safeOptionalNonNegativeInteger(value?.meters?.counts?.green),
      amber: safeOptionalNonNegativeInteger(value?.meters?.counts?.amber),
      red: safeOptionalNonNegativeInteger(value?.meters?.counts?.red),
      grey: safeOptionalNonNegativeInteger(value?.meters?.counts?.grey),
    });
    const finalVerdict = safeTelemetryText(value?.meters?.finalVerdict, 120).toUpperCase();
    const capturedAtUtc = safeTimestamp(value?.meters?.capturedAtUtc);
    if (capturedAtUtc
      && Object.values(counts).every((entry) => entry !== null)
      && ['SOVEREIGN_METER_STATUS_READY', 'SOVEREIGN_METER_STATUS_AMBER_PRESENT', 'SOVEREIGN_METER_STATUS_RED_PRESENT'].includes(finalVerdict)) {
      meters = Object.freeze({
        schemaVersion: 'stephanos.sovereign-meter-status.v1',
        ok: true,
        capturedAtUtc,
        counts,
        attentionMeters,
        attentionMetersTruncated: safeBoolean(value?.meters?.attentionMetersTruncated),
        readOnly: true,
        arbitraryShellAllowed: false,
        secretMaterialIncluded: false,
        unknownMeansGreen: false,
        finalVerdict,
      });
    }
  }
  const core = safeCoreDaemonStatusProjection(value?.core);

  const proofHashes = Object.freeze((Array.isArray(value?.selfHeal?.dependencySelfHealProofHashes)
    ? value.selfHeal.dependencySelfHealProofHashes
    : [])
    .map((item) => safeSha256(item))
    .filter(Boolean)
    .slice(0, 8));
  const selfHeal = Object.freeze({
    available: safeBoolean(value?.selfHeal?.available),
    outerBridgeRunCount: safeOptionalNonNegativeInteger(value?.selfHeal?.outerBridgeRunCount),
    outerBridgeInFlight: safeBoolean(value?.selfHeal?.outerBridgeInFlight),
    outerBridgeLastPublicationOk: safeBoolean(value?.selfHeal?.outerBridgeLastPublicationOk),
    outerBridgeLastStage: safeTelemetryText(value?.selfHeal?.outerBridgeLastStage, 80).toUpperCase(),
    outerBridgeLastBlocker: safeTelemetryText(value?.selfHeal?.outerBridgeLastBlocker, 120).toUpperCase(),
    outerBridgeLastVerdict: safeTelemetryText(value?.selfHeal?.outerBridgeLastVerdict, 120).toUpperCase(),
    dependencySelfHealEnabled: safeBoolean(value?.selfHeal?.dependencySelfHealEnabled),
    dependencySelfHealLastAttemptAtUtc: safeTimestamp(value?.selfHeal?.dependencySelfHealLastAttemptAtUtc),
    dependencySelfHealAttemptCount: safeOptionalNonNegativeInteger(value?.selfHeal?.dependencySelfHealAttemptCount),
    dependencySelfHealLastVerdict: safeTelemetryText(value?.selfHeal?.dependencySelfHealLastVerdict, 160).toUpperCase(),
    dependencySelfHealLastBlocker: safeTelemetryText(value?.selfHeal?.dependencySelfHealLastBlocker, 160).toUpperCase(),
    dependencySelfHealProofHashes: proofHashes,
    octopusSelfHealEnabled: safeBoolean(value?.selfHeal?.octopusSelfHealEnabled),
    octopusSelfHealLastAttemptAtUtc: safeTimestamp(value?.selfHeal?.octopusSelfHealLastAttemptAtUtc),
    octopusSelfHealAttemptCount: safeOptionalNonNegativeInteger(value?.selfHeal?.octopusSelfHealAttemptCount),
    octopusSelfHealLastVerdict: safeTelemetryText(value?.selfHeal?.octopusSelfHealLastVerdict, 160).toUpperCase(),
    octopusSelfHealLastBlocker: safeTelemetryText(value?.selfHeal?.octopusSelfHealLastBlocker, 160).toUpperCase(),
    octopusSelfHealLastProofHash: safeSha256(value?.selfHeal?.octopusSelfHealLastProofHash),
    flywheelCycleRunning: safeBoolean(value?.selfHeal?.flywheelCycleRunning),
    flywheelLastCycleFinishedAtUtc: safeTimestamp(value?.selfHeal?.flywheelLastCycleFinishedAtUtc),
    flywheelLastStatus: safeTelemetryText(value?.selfHeal?.flywheelLastStatus, 120).toUpperCase(),
    flywheelLastAction: safeTelemetryText(value?.selfHeal?.flywheelLastAction, 120).toUpperCase(),
    flywheelLastBlockerCount: safeOptionalNonNegativeInteger(value?.selfHeal?.flywheelLastBlockerCount),
  });
  const relay = Object.freeze({
    available: safeBoolean(value?.relay?.available),
    daemonHealthy: safeBoolean(value?.relay?.daemonHealthy),
    carrierHealthy: safeBoolean(value?.relay?.carrierHealthy),
    deliveryState: safeTelemetryText(value?.relay?.deliveryState, 80).toUpperCase(),
    adaptivePollMode: safeTelemetryText(value?.relay?.adaptivePollMode, 40).toUpperCase(),
    nextPollMs: safeOptionalNonNegativeInteger(value?.relay?.nextPollMs),
    heartbeatAtUtc: safeTimestamp(value?.relay?.heartbeatAtUtc),
    heartbeatAgeSeconds: safeOptionalNonNegativeInteger(value?.relay?.heartbeatAgeSeconds),
    carrierConsecutiveFailures: safeOptionalNonNegativeInteger(value?.relay?.carrierConsecutiveFailures),
    scheduledMailboxFallbackExpected: safeBoolean(value?.relay?.scheduledMailboxFallbackExpected),
    fallbackCovered: safeBoolean(value?.relay?.fallbackCovered),
    retryIdentityPreserved: safeBoolean(value?.relay?.retryIdentityPreserved),
    blocker: safeTelemetryText(value?.relay?.blocker, 160).toUpperCase(),
    finalVerdict: safeTelemetryText(value?.relay?.finalVerdict, 120).toUpperCase(),
  });
  const rawOuterBridge = value?.outerBridge;
  const matchedOuterBridge = rawOuterBridge?.available === true
    && rawOuterBridge?.current === true
    && rawOuterBridge?.exactHeadMatch === true
    && rawOuterBridge?.readOnly === true
    && rawOuterBridge?.sourceMutationAllowed === false
    && rawOuterBridge?.mergeAuthority === false
    && safeTelemetrySha(rawOuterBridge?.sourceHead) === repository.head
    && repository.head === headSync.runtimeHead
    && headSync.exactHeadChainProven === true;
  const outerBridge = Object.freeze({
    available: rawOuterBridge?.available === true,
    current: matchedOuterBridge,
    exactHeadMatch: matchedOuterBridge,
    sourceHead: matchedOuterBridge ? repository.head : '',
    observedAtUtc: safeTimestamp(rawOuterBridge?.observedAtUtc),
    cycleAgeSeconds: safeOptionalNonNegativeInteger(rawOuterBridge?.cycleAgeSeconds),
    stage: matchedOuterBridge ? safeTelemetryText(rawOuterBridge?.stage, 80).toUpperCase() : 'UNVERIFIED',
    rescueBlocker: safeTelemetryText(rawOuterBridge?.rescueBlocker, 120).toUpperCase(),
    canonicalLeaseReleaseProven: matchedOuterBridge && rawOuterBridge?.canonicalLeaseReleaseProven === true,
    physicalPickupProven: false,
    twoUnattendedRefillsProven: false,
    canonicalHandbackEligible: false,
    readOnly: true, sourceMutationAllowed: false, mergeAuthority: false,
  });
  const health = Object.freeze({
    repository: safeLight(value?.health?.repository),
    core: safeLight(value?.health?.core),
    headSync: safeLight(value?.health?.headSync || headSync.trafficLight),
    services: safeLight(value?.health?.services),
    laneRefill: safeLight(value?.health?.laneRefill),
    transport: safeLight(value?.health?.transport),
  });
  const finalVerdict = safeTelemetryText(value?.finalVerdict, 120).toUpperCase();
  if (!observation
    || !controllers
    || !meters
    || ![
      'SOVEREIGN_VISIBILITY_SNAPSHOT_READY',
      'SOVEREIGN_VISIBILITY_SNAPSHOT_DEGRADED_OR_INCOMPLETE',
      'SOVEREIGN_VISIBILITY_SNAPSHOT_ATTENTION_REQUIRED',
    ].includes(finalVerdict)) return null;

  return Object.freeze({
    schemaVersion: 'stephanos.sovereign-visibility-snapshot.v1',
    ok: true,
    capturedAtUtc: safeTimestamp(value?.capturedAtUtc),
    repository,
    observation,
    core,
    headSync,
    selfHeal,
    controllers,
    meters,
    relay,
    outerBridge,
    health,
    readOnly: true,
    sourceMutationAllowed: false,
    arbitraryShellAllowed: false,
    arbitraryProcessInspectionAllowed: false,
    rawLogsReturned: false,
    rawPathsReturned: false,
    secretMaterialIncluded: false,
    mergeAuthority: false,
    pcRestartAuthority: false,
    remoteCommanderRequired: false,
    unknownMeansGreen: false,
    finalVerdict,
  });
}

function safeCapabilityParityReceiptProjection(value = {}) {
  return projectSovereignCapabilityCatalogTruth(value);
}

function safeCoreDaemonStatusProjection(value = {}) {
  // Existing summary surfaces remain bounded. Rich custody facts are included
  // only by coreDaemonStatusReceiptProjection after original identity binding.
  return projectSovereignCoreDaemonStatusV1(value, { includeCustodyEvidence: false });
}

function safeVrAcceptanceReceiptProjection(operationResult = {}) {
  if (safeTelemetryText(operationResult?.remoteAction, 120) !== 'vr-virtual-airlink-acceptance') return null;
  const acceptance = operationResult?.acceptance;
  if (!acceptance || typeof acceptance !== 'object' || Array.isArray(acceptance)) return null;

  const finalVerdict = safeTelemetryText(acceptance?.finalVerdict, 120);
  if (![
    'SOVEREIGN_COMMANDER_VIRTUAL_AIR_LINK_ACCEPTANCE_PASSED',
    'SOVEREIGN_COMMANDER_VIRTUAL_AIR_LINK_ACCEPTANCE_FAILED',
  ].includes(finalVerdict)) return null;

  const safeModels = (items) => Object.freeze(
    (Array.isArray(items) ? items : [])
      .map((item) => safeTelemetryText(item, 120))
      .filter((item) => /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/.test(item))
      .slice(0, 32),
  );
  const vramReleasedMiB = Number(operationResult?.acceptance?.vramReleasedMiB);
  const observationSeconds = Number(operationResult?.acceptance?.observationSeconds);

  return Object.freeze({
    acceptancePassed: safeBoolean(operationResult?.acceptancePassed),
    ok: safeBoolean(acceptance?.ok),
    finalVerdict,
    blocker: safeTelemetryText(acceptance?.blocker, 160),
    virtualAirLinkTestUsed: safeBoolean(acceptance?.virtualAirLinkTestUsed),
    virtualAirLinkRestoredOff: safeBoolean(acceptance?.virtualAirLinkRestoredOff),
    launchAllowed: safeBoolean(acceptance?.launchAllowed),
    realHeadsetProofClaimed: safeBoolean(acceptance?.realHeadsetProofClaimed),
    loadedModelsBefore: safeModels(acceptance?.loadedModelsBefore),
    heavyModelsBefore: safeModels(acceptance?.heavyModelsBefore),
    heavyModelSamplesDuringGuard: safeModels(acceptance?.heavyModelSamplesDuringGuard),
    loadedModelsAfterGuard: safeModels(acceptance?.loadedModelsAfterGuard),
    heavyModelsAfterGuard: safeModels(acceptance?.heavyModelsAfterGuard),
    vramReleasedMiB: Number.isInteger(vramReleasedMiB) && Math.abs(vramReleasedMiB) <= 65536
      ? vramReleasedMiB
      : null,
    observationSeconds: Number.isInteger(observationSeconds)
      && observationSeconds >= 0
      && observationSeconds <= 120
      ? observationSeconds
      : null,
  });
}

function safeStarfieldVrPreflightReceiptProjection(operationResult = {}) {
  if (safeTelemetryText(operationResult?.remoteAction, 120) !== 'starfield-vr-resource-preflight') return null;
  const preflight = operationResult?.preflight;
  if (!preflight || typeof preflight !== 'object' || Array.isArray(preflight)) return null;

  const finalVerdict = safeTelemetryText(preflight?.finalVerdict, 120);
  if (![
    'STARFIELD_VR_RESOURCE_PREFLIGHT_PASSED',
    'STARFIELD_VR_RESOURCE_PREFLIGHT_FAILED',
  ].includes(finalVerdict)) return null;

  const safeModels = (items) => Object.freeze(
    (Array.isArray(items) ? items : [])
      .map((item) => safeTelemetryText(item, 120))
      .filter((item) => /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/.test(item))
      .slice(0, 32),
  );
  const status = Number(preflight?.status);
  const reappearanceCount = Number(preflight?.reappearanceCount);
  const diagnostic = safeTelemetryText(preflight?.diagnostic, 480);
  const diagnosticSafe = /[A-Za-z]:\\Users\\|\bgh[pousr]_|\bgithub_pat_/i.test(diagnostic) ? '' : diagnostic;

  return Object.freeze({
    preflightPassed: safeBoolean(operationResult?.preflightPassed),
    ok: safeBoolean(preflight?.ok),
    finalVerdict,
    blocker: safeTelemetryText(preflight?.blocker, 160),
    status: Number.isInteger(status) ? status : null,
    phase: safeTelemetryText(preflight?.phase, 80),
    active: safeBoolean(preflight?.active),
    reason: safeTelemetryText(preflight?.reason, 160),
    profileName: safeTelemetryText(preflight?.profileName, 120),
    profileProcessName: safeTelemetryText(preflight?.profileProcessName, 120),
    parkAllModels: safeBoolean(preflight?.parkAllModels),
    localModelAllowed: typeof preflight?.localModelAllowed === 'boolean' ? preflight.localModelAllowed : null,
    zeroLocalModelInvariant: safeBoolean(preflight?.zeroLocalModelInvariant),
    evictionHealthy: safeBoolean(preflight?.evictionHealthy),
    loadedModelsBefore: safeModels(preflight?.loadedModelsBefore),
    loadedModelsAfter: safeModels(preflight?.loadedModelsAfter),
    reappearanceDetected: safeBoolean(preflight?.reappearanceDetected),
    reappearanceCount: Number.isSafeInteger(reappearanceCount) && reappearanceCount >= 0 && reappearanceCount <= 100000
      ? reappearanceCount
      : null,
    diagnostic: diagnosticSafe,
  });
}

function safeStarfieldVrTelemetryReceiptProjection(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (safeTelemetryText(value.schemaVersion, 120) !== 'stephanos.starfield-vr-telemetry-headline.v1') return null;
  if (value.primaryTelemetryPublished !== true
    || value.rawTelemetryReturned !== false
    || value.hostPathsReturned !== false
    || value.secretMaterialReturned !== false) return null;

  const headline = value.headline && typeof value.headline === 'object' && !Array.isArray(value.headline)
    ? value.headline
    : {};
  const publication = value.publication && typeof value.publication === 'object' && !Array.isArray(value.publication)
    ? value.publication
    : {};
  const metric = (input, min = 0, max = 1_000_000_000) => {
    if (input === null || input === undefined || input === '') return null;
    const number = Number(input);
    return Number.isFinite(number) && number >= min && number <= max
      ? Math.round(number * 100) / 100
      : null;
  };
  const count = (input, max = 10_000_000) => {
    if (input === null || input === undefined || input === '') return null;
    const number = Number(input);
    return Number.isSafeInteger(number) && number >= 0 && number <= max ? number : null;
  };
  const signals = Object.freeze((Array.isArray(headline.signals) ? headline.signals : [])
    .map((item) => safeTelemetryText(item, 120))
    .filter((item) => /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(item))
    .slice(0, 32));
  const sourceHead = safeTelemetrySha(headline.sourceHead);

  return Object.freeze({
    schemaVersion: 'stephanos.starfield-vr-telemetry-headline.v1',
    ok: value.ok === true,
    generatedAtUtc: safeTimestamp(value.generatedAtUtc),
    finalVerdict: safeTelemetryText(value.finalVerdict, 120).toUpperCase(),
    sessionId: safeTelemetryText(value.sessionId, 160),
    degraded: value.degraded === true,
    primaryTelemetryPublished: true,
    auxiliaryProjectionPublished: value.auxiliaryProjectionPublished === true,
    sharedWorkspacePublished: value.sharedWorkspacePublished === true,
    headline: Object.freeze({
      focus: safeTelemetryText(headline.focus, 120),
      provider: safeTelemetryText(headline.provider, 80),
      providerIdentityStatus: safeTelemetryText(headline.providerIdentityStatus, 80),
      launchSessionId: safeTelemetryText(headline.launchSessionId, 160),
      sourceHead,
      telemetrySessionId: safeTelemetryText(headline.telemetrySessionId, 160),
      signals,
      sessionOutcome: safeTelemetryText(headline.sessionOutcome, 80),
      partialTelemetry: headline.partialTelemetry === true,
      crashEvidenceCount: count(headline.crashEvidenceCount, 10_000),
      sampleCount: count(headline.sampleCount),
      avgGpuUtilPct: metric(headline.avgGpuUtilPct, 0, 100),
      maxGpuUtilPct: metric(headline.maxGpuUtilPct, 0, 100),
      maxGpuMemoryPct: metric(headline.maxGpuMemoryPct, 0, 100),
      avgStarfieldCpuPct: metric(headline.avgStarfieldCpuPct, 0, 100),
      avgSystemCpuPct: metric(headline.avgSystemCpuPct, 0, 100),
      maxLlamaServerCount: count(headline.maxLlamaServerCount, 1000),
      airLinkRuntimeSamplePct: metric(headline.airLinkRuntimeSamplePct, 0, 100),
      minGameDriveFreeGiB: metric(headline.minGameDriveFreeGiB, 0, 10_000_000),
      minGameDriveFreePct: metric(headline.minGameDriveFreePct, 0, 100),
      avgGameDriveActivePct: metric(headline.avgGameDriveActivePct, 0, 100),
      maxGameDriveLatencyMs: metric(headline.maxGameDriveLatencyMs, 0, 10_000_000),
      maxGameDriveQueueLength: metric(headline.maxGameDriveQueueLength, 0, 1_000_000),
      maxPagesPerSec: metric(headline.maxPagesPerSec, 0, 1_000_000_000),
      storageTelemetryAvailable: headline.storageTelemetryAvailable === true,
      frameTimeTelemetryAvailable: headline.frameTimeTelemetryAvailable === true,
      avgApplicationFrameTimeMs: metric(headline.avgApplicationFrameTimeMs, 0, 60_000),
      p95ApplicationFrameTimeMs: metric(headline.p95ApplicationFrameTimeMs, 0, 60_000),
      p99ApplicationFrameTimeMs: metric(headline.p99ApplicationFrameTimeMs, 0, 60_000),
      avgDeliveredCadenceHz: metric(headline.avgDeliveredCadenceHz, 0, 1000),
      headsetRefreshRateHz: metric(headline.headsetRefreshRateHz, 0, 1000),
      maxEyePresentationSkewMs: metric(headline.maxEyePresentationSkewMs, 0, 60_000),
      maxPoseAgeMs: metric(headline.maxPoseAgeMs, 0, 60_000),
      avgEncodeLatencyMs: metric(headline.avgEncodeLatencyMs, 0, 60_000),
      avgNetworkLatencyMs: metric(headline.avgNetworkLatencyMs, 0, 60_000),
      avgDecodeLatencyMs: metric(headline.avgDecodeLatencyMs, 0, 60_000),
      avgAirLinkBitrateMbps: metric(headline.avgAirLinkBitrateMbps, 0, 100_000),
      maxPacketLossPct: metric(headline.maxPacketLossPct, 0, 100),
      maxJitterMs: metric(headline.maxJitterMs, 0, 60_000),
      maxControllerProblemCount: count(headline.maxControllerProblemCount, 10_000),
      adaptiveCaptureSampleCount: count(headline.adaptiveCaptureSampleCount, 10_000_000),
      topRecommendation: safeTelemetryText(headline.topRecommendation, 240),
      topRecommendationSource: safeTelemetryText(headline.topRecommendationSource, 160),
      projectLoopState: safeTelemetryText(headline.projectLoopState, 120),
      projectTelemetryGapCount: count(headline.projectTelemetryGapCount, 10_000),
      projectNextExperiment: safeTelemetryText(headline.projectNextExperiment, 240),
    }),
    history: Object.freeze({
      sessionCount: count(value?.history?.sessionCount, 1_000_000),
      newestSessionId: safeTelemetryText(value?.history?.newestSessionId, 160),
    }),
    publication: Object.freeze({
      packet: publication.packet === true,
      history: publication.history === true,
      loop: publication.loop === true,
      event: publication.event === true,
    }),
    rawTelemetryReturned: false,
    hostPathsReturned: false,
    secretMaterialReturned: false,
  });
}

function findStarfieldVrTelemetryReceiptSource(value, maxDepth = 8) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const seen = new Set();
  const queue = [{ value, depth: 0 }];
  while (queue.length > 0) {
    const current = queue.shift();
    const candidate = current?.value;
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) || seen.has(candidate)) continue;
    seen.add(candidate);
    if (candidate.schemaVersion === 'stephanos.starfield-vr-telemetry-headline.v1') return candidate;
    if (current.depth >= maxDepth) continue;
    for (const key of ['telemetry', 'starfieldVrTelemetry', 'result', 'structuredContent']) {
      const nested = candidate[key];
      if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
        queue.push({ value: nested, depth: current.depth + 1 });
      }
    }
  }
  return null;
}

// Read-only Island result has its own authority-denying public receipt contract.
function safeRescueIslandBoundaryReceiptProjection(value = {}) {
  if (value?.remoteAction !== 'rescue-island-readonly-boundary'
      || value?.finalVerdict !== 'SOVEREIGN_COMMANDER_REMOTE_ISLAND_SCOPE_OBSERVED'
      || value?.sourceMutationAllowed !== false
      || value?.originalSourceLeaseReleaseAllowed !== false
      || value?.mergeAuthority !== false
      || value?.publicReceiptSafe !== true
      || value?.secretMaterialReturned !== false) return null;
  const scope = value?.rescueIslandBoundary;
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)
      || scope.schemaVersion !== 'stephanos.rescue-island-boundary-probe.v1'
      || scope.ok !== true || scope.readOnly !== true
      || scope.observedPathCount !== 3
      || scope.physicalScopeReadback !== 'LOCAL_OS_SCOPE_OBSERVED'
      || scope.finalVerdict !== 'RESCUE_ISLAND_OS_SCOPE_READONLY_OBSERVED'
      || scope.sourceMutationAllowed !== false || scope.workerStartAllowed !== false
      || scope.independentOwnershipAuthenticated !== false
      || scope.gamingBudgetAuthenticated !== false
      || scope.originalSourceLeaseReleaseAllowed !== false
      || scope.seedForgeQueueAccessAllowed !== false
      || scope.mergeAllowed !== false || scope.publicReceiptSafe !== true
      || scope.secretMaterialReturned !== false) return null;
  // Never serialize native file names, process IDs, raw stdout, secrets or aliases.
  return Object.freeze({
    schemaVersion: 'stephanos.rescue-island-boundary-probe.v1',
    ok: true, observedPathCount: 3,
    physicalScopeReadback: 'LOCAL_OS_SCOPE_OBSERVED',
    finalVerdict: 'RESCUE_ISLAND_OS_SCOPE_READONLY_OBSERVED',
    readOnly: true,
    sourceMutationAllowed: false,
    workerStartAllowed: false,
    independentOwnershipAuthenticated: false,
    gamingBudgetAuthenticated: false,
    originalSourceLeaseReleaseAllowed: false,
    seedForgeQueueAccessAllowed: false,
    mergeAllowed: false,
    publicReceiptSafe: true,
    secretMaterialReturned: false,
  });
}

// Secondary redaction barrier for the single read-only original-r7 census.
// The public GitHub mailbox must never publish raw process, SID, path or script data.
const ORIGINAL_CUSTODY_RECEIPT_BLOCKERS = new Set([
  'ORIGINAL_CHECKOUT_NOT_OBSERVED', 'ORIGINAL_CHECKOUT_ACL_UNOBSERVED',
  'ORIGINAL_PROCESS_ENUMERATION_UNAVAILABLE', 'ORIGINAL_PROCESS_CANDIDATES_PRESENT',
  'SCHEDULED_TASK_ENUMERATION_UNAVAILABLE', 'CHECKOUT_PROBE_UNAVAILABLE',
  'CIM_PROCESS_INVENTORY_UNAVAILABLE', 'CIM_PROCESS_COMMAND_LINE_UNOBSERVED',
  'TASK_INVENTORY_UNAVAILABLE',
  'CHECKOUT_UNAVAILABLE', 'CHECKOUT_ACL_UNAVAILABLE',
  'INDEPENDENT_OS_EXCLUSION_WITNESS_NOT_COMMISSIONED',
  'INDEPENDENT_OPERATOR_APPROVAL_NOT_PROVEN',
]);
function safeOriginalSourceCustodyReceiptProjection(operationResult = {}) {
  if (operationResult?.remoteAction !== 'original-source-custody-census') return null;
  const value = operationResult?.inspection;
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || operationResult.ok !== true
    || operationResult.finalVerdict !== 'SOVEREIGN_CUSTODY_CENSUS_OBSERVED_HOLD'
    || operationResult.originalLeaseReleased !== false
    || operationResult.privilegedWindowsWitnessCommissioned !== false
    || operationResult.sourceMutationAllowed !== false
    || operationResult.arbitraryShellAllowed !== false
    || operationResult.publicReceiptSafe !== true
    || operationResult.secretMaterialReturned !== false
    || value.originalLeaseId !== 'critical-2962-elastic-goal-r7-lease'
    || value.finalVerdict !== 'ORIGINAL_SOURCE_CUSTODY_HOLD'
    || value.historicalExecutionOutcome !== 'UNKNOWN'
    || value.independentWindowsExclusionProven !== false
    || value.independentOperatorApprovalProven !== false
    || value.leaseReleaseAuthorized !== false
    || value.sourceMutationAuthorized !== false
    || typeof value.checkoutPresent !== 'boolean'
    || typeof value.aclReadable !== 'boolean') return null;
  const count = item => item === null || (Number.isSafeInteger(item) && item >= 0 && item <= 1_000_000);
  if (!count(value.candidateProcessCount) || !count(value.stephanosScheduledTaskCount)) return null;
  const inspectedAtUtc = value.inspectedAtUtc;
  const observedMs = Date.parse(inspectedAtUtc);
  if (typeof inspectedAtUtc !== 'string'
    || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(inspectedAtUtc)
    || !Number.isFinite(observedMs)
    || new Date(observedMs).toISOString() !== inspectedAtUtc) return null;
  const blockers = value.blockers;
  if (!Array.isArray(blockers) || blockers.length < 2 || blockers.length > 14
    || blockers.some(code => !ORIGINAL_CUSTODY_RECEIPT_BLOCKERS.has(code))
    || !blockers.includes('INDEPENDENT_OS_EXCLUSION_WITNESS_NOT_COMMISSIONED')
    || !blockers.includes('INDEPENDENT_OPERATOR_APPROVAL_NOT_PROVEN')) return null;
  return Object.freeze({
    originalLeaseId: 'critical-2962-elastic-goal-r7-lease',
    inspectedAtUtc,
    checkoutPresent: value.checkoutPresent,
    aclReadable: value.aclReadable,
    candidateProcessCount: value.candidateProcessCount,
    stephanosScheduledTaskCount: value.stephanosScheduledTaskCount,
    blockers: Object.freeze([...new Set(blockers)]),
    historicalExecutionOutcome: 'UNKNOWN',
    independentWindowsExclusionProven: false,
    independentOperatorApprovalProven: false,
    leaseReleaseAuthorized: false,
    sourceMutationAuthorized: false,
    finalVerdict: 'ORIGINAL_SOURCE_CUSTODY_HOLD',
  });
}

// Projection for the read-only Starfield VR archive. Public GitHub receipts
// carry only four validated summary rows per page, never raw CSV, file paths,
// arbitrary metadata, screenshots or host telemetry fields.
function safeStarfieldVrTelemetryArchiveReceiptProjection(archive) {
  if (!archive || archive.schemaVersion !== 'stephanos.starfield-vr-telemetry-archive.v1'
    || archive.ok !== true || archive.readOnly !== true
    || archive.sourceMutationAllowed !== false
    || archive.rawTelemetryReturned !== false || archive.hostPathsReturned !== false
    || archive.secretMaterialReturned !== false || archive.arbitraryShellAllowed !== false
    || archive.unknownMeansGreen !== false || !Array.isArray(archive.sessions)
    || archive.sessions.length > 4) return null;
  const safeCount = (value, maximum = 1000000000) => (
    Number.isSafeInteger(value) && value >= 0 && value <= maximum ? value : null
  );
  const metric = (value, maximum = 1000000) => (
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= maximum
      ? Math.round(value * 100) / 100 : null
  );
  const time = (value) => {
    if (typeof value !== 'string' || value.length > 60) return '';
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '';
  };
  const limit = safeCount(archive.limit, 4);
  const offset = safeCount(archive.offset, 1000000);
  const totalSessions = safeCount(archive.totalSessions, 1000000);
  const nextOffset = archive.nextOffset === null ? null : safeCount(archive.nextOffset, 1000000);
  if (!limit || offset === null || totalSessions === null
    || (archive.hasMore === true && nextOffset === null)
    || archive.sessions.length > limit
    || !time(archive.generatedAtUtc)) return null;
  const sessions = archive.sessions.map((row) => ({
    sessionId: safeTelemetryId(row.sessionId),
    enteredAtUtc: time(row.enteredAtUtc),
    endedAtUtc: time(row.endedAtUtc),
    provider: ['mutar-openxr', 'vorpx'].includes(row.provider) ? row.provider : 'UNKNOWN',
    sourceHead: safeTelemetrySha(row.sourceHead),
    sessionOutcome: safeTelemetryText(row.sessionOutcome, 60),
    sampleCount: safeCount(row.sampleCount),
    partialTelemetry: row.partialTelemetry === true,
    csvPresent: row.csvPresent === true,
    summaryPresent: row.summaryPresent === true,
    sessionReceiptPresent: row.sessionReceiptPresent === true,
    avgApplicationFrameTimeMs: metric(row.avgApplicationFrameTimeMs),
    p95ApplicationFrameTimeMs: metric(row.p95ApplicationFrameTimeMs),
    p99ApplicationFrameTimeMs: metric(row.p99ApplicationFrameTimeMs),
    avgDeliveredCadenceHz: metric(row.avgDeliveredCadenceHz, 1000),
    headsetRefreshRateHz: metric(row.headsetRefreshRateHz, 1000),
    maxEyePresentationSkewMs: metric(row.maxEyePresentationSkewMs),
    maxPoseAgeMs: metric(row.maxPoseAgeMs),
    avgGpuUtilPct: metric(row.avgGpuUtilPct, 100),
    avgSystemCpuPct: metric(row.avgSystemCpuPct, 100),
    telemetryMissingCount: safeCount(row.telemetryMissingCount, 1000),
    crashEvidenceCount: safeCount(row.crashEvidenceCount, 1000),
  }));
  if (sessions.some((row) => !row.sessionId)) return null;
  return Object.freeze({
    schemaVersion: 'stephanos.starfield-vr-telemetry-archive.v1',
    ok: true, generatedAtUtc: time(archive.generatedAtUtc),
    directoryAvailable: archive.directoryAvailable === true,
    totalSessions, newestSessionId: safeTelemetryId(archive.newestSessionId),
    offset, limit, hasMore: archive.hasMore === true, nextOffset,
    sessions: Object.freeze(sessions),
    readOnly: true, sourceMutationAllowed: false,
    rawTelemetryReturned: false, hostPathsReturned: false,
    secretMaterialReturned: false,
  });
}

// Repeat the fixed UI observer's closed projection at both receipt sizes.
// HTTP reachability and source-defined body claims never imply runtime custody.
function safeUiHealthReceiptProjection(operationResult = {}) {
  if (operationResult?.remoteAction !== 'ui-health-snapshot'
    || operationResult?.ok !== true
    || operationResult?.finalVerdict !== 'SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_OBSERVED'
    || operationResult?.publicReceiptSafe !== true
    || operationResult?.secretMaterialReturned !== false
    || !/^[a-f0-9]{40}$/.test(operationResult?.sourceHead || '')
    || !/^[a-f0-9]{64}$/.test(operationResult?.proofHash || '')) return null;
  try {
    const captured = Object.getOwnPropertyDescriptor(operationResult, 'uiHealthSnapshot');
    return captured && Object.hasOwn(captured, 'value') ? projectUiHealthSnapshotV1(captured.value) : null;
  } catch { return null; }
}

// Repeat the CPU sampler's fail-closed validator at the public receipt boundary.
// The host already returns a bounded, allowlisted projection; never mirror raw
// process command lines, Windows paths, full process inventories or untrusted fields.
function safeCpuPressureReceiptProjection(operationResult = {}) {
  if (operationResult?.remoteAction !== 'cpu-pressure-snapshot'
    || operationResult?.ok !== true
    || operationResult?.finalVerdict !== 'SOVEREIGN_COMMANDER_REMOTE_CPU_SNAPSHOT_COMPLETE'
    || operationResult?.publicReceiptSafe !== true
    || operationResult?.secretMaterialReturned !== false
    || !operationResult?.cpuPressure
    || typeof operationResult.cpuPressure !== 'object'
    || Array.isArray(operationResult.cpuPressure)) return null;
  let sanitized = null;
  try {
    sanitized = safeCpuPressureSnapshotProjection({
      structuredContent: { stdout: JSON.stringify(operationResult.cpuPressure) },
    }, 'cpu-pressure-snapshot');
  } catch { return null; }
  if (!sanitized) return null;
  // The public command transport has a strict 9 KiB receipt budget. Keep the
  // hottest twelve allowlisted entries, never quietly claim the full census.
  return Object.freeze({
    ...sanitized,
    rows: Object.freeze(sanitized.rows.slice(0, 12)),
    rowsTruncated: sanitized.rows.length > 12,
    observedRowCount: sanitized.rows.length,
  });
}

// The authenticated local /health guardian is already projected by Commander,
// but the public GitHub mailbox formerly dropped it. Publish only this bounded
// allowlist; a healthy HTTP listener or a cycleCount > 0 is NOT material repair.
function safeSovereignGuardianReceiptProjection(operationResult = {}) {
  if (operationResult?.remoteAction !== 'status'
    || operationResult?.ok !== true
    || operationResult?.finalVerdict !== 'SOVEREIGN_COMMANDER_REMOTE_STATUS_COMPLETE'
    || operationResult?.publicReceiptSafe !== true
    || operationResult?.secretMaterialReturned !== false) return null;
  const value = operationResult?.continuousRepairGuardian;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const count = v => Number.isSafeInteger(v) && v >= 0 && v <= 1_000_000_000 ? v : null;
  const token = v => typeof v === 'string'
    && /^[A-Z0-9][A-Z0-9_.:-]{0,159}$/.test(v) ? v : '';
  const stamp = v => typeof v === 'string' && v.length > 0 && v.length <= 40
    && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : '';
  const state = ['UNKNOWN', 'DISABLED', 'AWAITING_FIRST_CYCLE',
    'NOT_SCHEDULED', 'CYCLES_OBSERVED'].includes(value.loopState)
    ? value.loopState : 'UNKNOWN';
  const available = value.available === true
    && typeof value.enabled === 'boolean'
    && typeof value.running === 'boolean'
    && typeof value.scheduled === 'boolean'
    && count(value.cycleCount) !== null
    && count(value.successCount) !== null
    && count(value.failureCount) !== null;
  return Object.freeze({
    available,
    enabled: available ? value.enabled : null,
    running: available ? value.running : null,
    scheduled: available ? value.scheduled : null,
    cycleCount: available ? count(value.cycleCount) : null,
    successCount: available ? count(value.successCount) : null,
    failureCount: available ? count(value.failureCount) : null,
    lastStartedAtUtc: available ? stamp(value.lastStartedAtUtc) : '',
    lastCompletedAtUtc: available ? stamp(value.lastCompletedAtUtc) : '',
    lastOk: available && typeof value.lastOk === 'boolean' ? value.lastOk : null,
    lastBlocker: available ? token(value.lastBlocker) : '',
    lastFinalVerdict: available ? token(value.lastFinalVerdict) : '',
    loopState: available ? state : 'UNKNOWN',
    autonomousMaterialRepairProven: false,
    readOnly: true,
    secretMaterialReturned: false,
  });
}

// Closed-world public summary for the fixed original-r7 Windows witness readiness
// observation. A source-only preflight is never permission to install, sign,
// release the lease, or infer exclusion from an empty process census.
const ORIGINAL_R7_READINESS_BLOCKERS = new Set([
  'PUBLISHER_TASK_CONTEXT_UNAVAILABLE',
  'OS_WITNESS_SERVICE_NOT_OBSERVED', 'OS_WITNESS_SERVICE_NOT_RUNNING',
  'ORIGINAL_WRITER_PROCESS_INVENTORY_UNAVAILABLE',
  'ORIGINAL_WRITER_PROCESS_CANDIDATES_PRESENT',
  'RELATED_SCHEDULED_TASK_INVENTORY_UNAVAILABLE',
  'SERVICE_ENUMERATION_UNAVAILABLE', 'PROCESS_ENUMERATION_UNAVAILABLE',
  'PROCESS_COMMANDLINE_VISIBILITY_INCOMPLETE',
  'SCHEDULED_TASK_ENUMERATION_UNAVAILABLE', 'CHECKOUT_INSPECTION_UNAVAILABLE',
  'INDEPENDENT_PROTECTED_SERVICE_SID_NOT_COMMISSIONED',
  'ORIGINAL_WRITER_OS_EXCLUSION_AND_NEGATIVE_TESTS_UNPROVEN',
  'PROTECTED_WITNESS_SIGNING_ROOT_UNCOMMISSIONED',
  'SEPARATE_OPERATOR_SIGNING_ROOT_UNCOMMISSIONED',
  'CANONICAL_R7_CAS_RELEASE_PROOF_MISSING',
]);
const ORIGINAL_R7_MANDATORY_HOLDS = [
  'INDEPENDENT_PROTECTED_SERVICE_SID_NOT_COMMISSIONED',
  'ORIGINAL_WRITER_OS_EXCLUSION_AND_NEGATIVE_TESTS_UNPROVEN',
  'PROTECTED_WITNESS_SIGNING_ROOT_UNCOMMISSIONED',
  'SEPARATE_OPERATOR_SIGNING_ROOT_UNCOMMISSIONED',
  'CANONICAL_R7_CAS_RELEASE_PROOF_MISSING',
];
function originalR7WitnessReadinessGuardProjection(result = {}) {
  if (result.remoteAction !== 'original-r7-witness-readiness') return {};
  // These guards qualify the summary again after local checkpointing and
  // public compaction. Preserve actual booleans; missing evidence stays null.
  return {
    originalLeaseReleased: safeBoolean(result.originalLeaseReleased),
    privilegedWindowsWitnessCommissioned: safeBoolean(result.privilegedWindowsWitnessCommissioned),
    sourceMutationAllowed: safeBoolean(result.sourceMutationAllowed),
    arbitraryShellAllowed: safeBoolean(result.arbitraryShellAllowed),
  };
}

function safeOriginalR7WitnessReadinessProjection(result = {}) {
  if (result.remoteAction !== 'original-r7-witness-readiness') return null;
  const value = result.witnessReadiness;
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || result.ok !== true || result.finalVerdict !== 'SOVEREIGN_R7_READINESS_OBSERVED_HOLD'
    || result.originalLeaseReleased !== false || result.privilegedWindowsWitnessCommissioned !== false
    || result.sourceMutationAllowed !== false || result.arbitraryShellAllowed !== false
    || result.publicReceiptSafe !== true || result.secretMaterialReturned !== false
    || value.finalVerdict !== 'ORIGINAL_R7_WINDOWS_WITNESS_NOT_COMMISSIONED'
    || value.historicalOutcome !== 'UNKNOWN' || value.authenticatedWitness !== false
    || value.physicalPickupProven !== false || value.leaseReleaseAuthority !== false
    || value.sourceMutationAuthority !== false
    || typeof value.servicePresent !== 'boolean'
    || !['RUNNING', 'STOPPED', 'NOT_INSTALLED', 'UNKNOWN'].includes(value.serviceStatus)
    || (!value.servicePresent && !['NOT_INSTALLED', 'UNKNOWN'].includes(value.serviceStatus))
    || typeof value.publisherTaskPresent !== 'boolean'
    || !['RUNNING', 'READY', 'DISABLED', 'QUEUED', 'NOT_FOUND', 'UNKNOWN'].includes(value.publisherTaskState)
    || !['ZERO', 'NONZERO', 'NEVER_RUN', 'UNKNOWN'].includes(value.publisherLastResultClass)
    || value.publisherOriginalWriterAuthenticated !== false
    || !Array.isArray(value.blockers) || value.blockers.length < 5 || value.blockers.length > 14
    || value.blockers.some(code => !ORIGINAL_R7_READINESS_BLOCKERS.has(code))
    || ORIGINAL_R7_MANDATORY_HOLDS.some(code => !value.blockers.includes(code))) return null;
  const stamp = value.observedAtUtc;
  const ms = typeof stamp === 'string' ? Date.parse(stamp) : NaN;
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== stamp
    || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(stamp)) return null;
  return Object.freeze({
    observedAtUtc: stamp,
    servicePresent: value.servicePresent,
    serviceStatus: value.serviceStatus,
    publisherTaskPresent: value.publisherTaskPresent,
    publisherTaskState: value.publisherTaskState,
    publisherLastResultClass: value.publisherLastResultClass,
    publisherOriginalWriterAuthenticated: false,
    blockers: Object.freeze([...new Set(value.blockers)]),
    historicalOutcome: 'UNKNOWN', authenticatedWitness: false,
    physicalPickupProven: false, leaseReleaseAuthority: false,
    sourceMutationAuthority: false,
    finalVerdict: 'ORIGINAL_R7_WINDOWS_WITNESS_NOT_COMMISSIONED',
  });
}

// The public census may HOLD its safe numeric summary for a schema reason.
// Surface only a fixed reason, never raw PIDs, identities, command lines,
// checkout paths, invalid blocker strings or apparent lease-release authority.
function safeOriginalSourceCustodyProjectionDiagnostic(operationResult = {}) {
  if (operationResult?.remoteAction !== 'original-source-custody-census') return null;
  const projected = safeOriginalSourceCustodyReceiptProjection(operationResult);
  let status = 'CENSUS_SUMMARY_UNQUALIFIED';
  if (projected) status = 'SAFE_CENSUS_SUMMARY_VISIBLE';
  else {
    const observation = operationResult.inspection;
    if (!observation || typeof observation !== 'object' || Array.isArray(observation)) {
      status = 'CENSUS_DETAIL_MISSING';
    } else if (!Array.isArray(observation.blockers)
      || observation.blockers.some(x => !ORIGINAL_CUSTODY_RECEIPT_BLOCKERS.has(x))) {
      status = 'CENSUS_BLOCKERS_UNQUALIFIED';
    } else if (!([null].includes(observation.candidateProcessCount)
      || Number.isSafeInteger(observation.candidateProcessCount))
      || !([null].includes(observation.stephanosScheduledTaskCount)
      || Number.isSafeInteger(observation.stephanosScheduledTaskCount))) {
      status = 'CENSUS_COUNTS_UNQUALIFIED';
    } else {
      const observedAt = observation.inspectedAtUtc;
      const ms = Date.parse(observedAt);
      if (typeof observedAt !== 'string'
        || !Number.isFinite(ms)
        || new Date(ms).toISOString() !== observedAt) {
        status = 'CENSUS_TIMESTAMP_UNQUALIFIED';
      }
    }
  }
  return Object.freeze({
    schemaVersion: 'stephanos.original-source-custody-public-diagnostic.v1',
    status,
    safeCountSummaryAvailable: Boolean(projected),
    readOnly: true,
    historicalExecutionOutcome: 'UNKNOWN',
    independentWindowsExclusionProven: false,
    leaseReleaseAuthorized: false,
    sourceMutationAllowed: false,
    mergeAuthority: false,
  });
}

const CANONICAL_GIT_WORKTREE_CONFIG_REMOTE_ACTIONS = new Set([
  'inspect-canonical-git-worktree-config',
  'repair-canonical-git-worktree-config',
]);
const CANONICAL_GIT_WORKTREE_CONFIG_RISKS = new Set([
  'CORE_WORKTREE',
  'CORE_SPARSE_CHECKOUT',
  'CORE_SPARSE_CHECKOUT_CONE',
  'INDEX_SPARSE',
  'CORE_HOOKS_PATH',
  'CORE_FSMONITOR',
  'CORE_TRUST_CTIME',
  'CORE_CHECK_STAT',
  'CORE_IGNORE_STAT',
  'CORE_UNTRACKED_CACHE',
  'CORE_SSH_COMMAND',
  'CORE_ALTERNATE_REFS_COMMAND',
  'CORE_ASKPASS',
  'CORE_GIT_PROXY',
  'CORE_PAGER',
  'DIFF_EXTERNAL',
  'INCLUDE_PATH',
  'EXTENSIONS_WORKTREE_CONFIG',
  'GC_RECENT_OBJECTS_HOOK',
  'INTERACTIVE_DIFF_FILTER',
  'SEQUENCE_EDITOR',
  'CORE_EDITOR',
  'COMMIT_GPG_SIGN',
  'TAG_GPG_SIGN',
  'ALIAS',
  'CREDENTIAL',
  'FILTER',
  'DIFF_COMMAND',
  'DIFF_TEXTCONV',
  'MERGE_DRIVER',
  'BRANCH_MERGE_OPTIONS',
  'REMOTE_VCS',
  'REMOTE_PROXY',
  'REMOTE_UPLOAD_PACK',
  'REMOTE_RECEIVE_PACK',
  'URL_REWRITE',
  'INCLUDE_IF',
  'PROTOCOL',
  'SUBMODULE_UPDATE',
  'GC_HOOK_OR_COMMAND',
  'PAGER',
  'GPG',
  'HTTP',
  'UNKNOWN',
]);
const CANONICAL_GIT_WORKTREE_CONFIG_EXTENSION_STATES = new Set([
  'ABSENT', 'TRUE', 'FALSE', 'OTHER', 'MULTIPLE',
]);
const CANONICAL_GIT_WORKTREE_CONFIG_ORIGIN_COUNTS = new Set([
  'ZERO', 'ONE', 'MULTIPLE', 'UNKNOWN',
]);
const CANONICAL_GIT_WORKTREE_CONFIG_ORIGIN_MATCHES = new Set([
  'CANONICAL', 'NONCANONICAL', 'UNKNOWN',
]);

function projectCanonicalGitWorktreeConfigEvidence(operationResult = {}) {
  const remoteAction = safeTelemetryText(operationResult?.remoteAction, 120);
  if (!CANONICAL_GIT_WORKTREE_CONFIG_REMOTE_ACTIONS.has(remoteAction)) {
    return Object.freeze({});
  }
  const riskCategories = values => {
    const projected = projectBattleBridgeGitConfigurationDiagnosticV1({
      riskCategories: Array.isArray(values) ? values : [],
    });
    return Object.freeze(
      projected.riskCategories
        .filter(value => value !== 'UNKNOWN')
        .slice(0, 48),
    );
  };
  const inspectionSource = operationResult?.canonicalGitWorktreeConfigInspection;
  const inspection = inspectionSource
    && typeof inspectionSource === 'object' && !Array.isArray(inspectionSource)
    && inspectionSource.schemaVersion === 'stephanos.canonical-git-worktree-config-inspection.v1'
    ? Object.freeze({
      schemaVersion: 'stephanos.canonical-git-worktree-config-inspection.v1',
      inspectionComplete: inspectionSource.inspectionComplete === true,
      sourceHead: safeTelemetrySha(inspectionSource.sourceHead),
      canonicalTopologyProven: safeBoolean(inspectionSource.canonicalTopologyProven),
      canonicalGitConfigurationValid: safeBoolean(inspectionSource.canonicalGitConfigurationValid),
      originCount: CANONICAL_GIT_WORKTREE_CONFIG_ORIGIN_COUNTS.has(inspectionSource.originCount)
        ? inspectionSource.originCount : 'UNKNOWN',
      originMatch: CANONICAL_GIT_WORKTREE_CONFIG_ORIGIN_MATCHES.has(inspectionSource.originMatch)
        ? inspectionSource.originMatch : 'UNKNOWN',
      riskCategories: riskCategories(inspectionSource.riskCategories),
      extensionValueCount: safeOptionalNonNegativeInteger(inspectionSource.extensionValueCount),
      extensionValueState: CANONICAL_GIT_WORKTREE_CONFIG_EXTENSION_STATES.has(inspectionSource.extensionValueState)
        ? inspectionSource.extensionValueState : 'OTHER',
      registeredWorktreeCount: safeOptionalNonNegativeInteger(inspectionSource.registeredWorktreeCount),
      linkedWorktreeCount: safeOptionalNonNegativeInteger(inspectionSource.linkedWorktreeCount),
      lockedWorktreeCount: safeOptionalNonNegativeInteger(inspectionSource.lockedWorktreeCount),
      prunableWorktreeCount: safeOptionalNonNegativeInteger(inspectionSource.prunableWorktreeCount),
      worktreeConfigFileCount: safeOptionalNonNegativeInteger(inspectionSource.worktreeConfigFileCount),
      nonEmptyWorktreeConfigFileCount: safeOptionalNonNegativeInteger(
        inspectionSource.nonEmptyWorktreeConfigFileCount,
      ),
      worktreeConfigEntryCount: safeOptionalNonNegativeInteger(inspectionSource.worktreeConfigEntryCount),
      allWorktreeConfigsObserved: safeBoolean(inspectionSource.allWorktreeConfigsObserved),
      safeForFixedUnset: safeBoolean(inspectionSource.safeForFixedUnset),
      finalVerdict: safeTelemetryText(inspectionSource.finalVerdict, 160).toUpperCase(),
    })
    : null;
  return Object.freeze({
    ...(inspection ? { canonicalGitWorktreeConfigInspection: inspection } : {}),
    gitConfigurationMutationPerformed: safeBoolean(operationResult?.gitConfigurationMutationPerformed),
    gitConfigurationMutationScope: operationResult?.gitConfigurationMutationScope === 'extensions.worktreeConfig-only'
      ? 'extensions.worktreeConfig-only' : '',
    riskCategoriesBefore: riskCategories(operationResult?.riskCategoriesBefore),
    canonicalGitConfigurationValid: safeBoolean(operationResult?.canonicalGitConfigurationValid),
  });
}

function sovereignCommanderRemoteProjection(operationResult = {}, telemetrySource = null) {
  const remoteAction = safeTelemetryText(operationResult?.remoteAction, 120);
  const starfieldVrTelemetrySource = telemetrySource
    ?? findStarfieldVrTelemetryReceiptSource(operationResult);
  const remotePlan = Array.isArray(operationResult?.remotePlan)
    ? operationResult.remotePlan
      .map((value) => safeTelemetryText(value, 120))
      .filter(Boolean)
      .slice(0, 6)
    : [];
  if (!remoteAction && remotePlan.length === 0) return Object.freeze({});

  // Fleet checkpoints already renamed status to maintenanceStatus. Preserve
  // that exact observed exit across repeated publication; never coerce null or
  // resolve contradictory raw/checkpoint exits into a valid fleet packet.
  const fleetExits = remoteAction === FLEET_SUPERVISOR_ACTION
    ? ['status', 'maintenanceStatus'].filter(key => Object.hasOwn(operationResult, key))
      .map(key => operationResult[key]) : [];
  const fleetExit = fleetExits.length > 0 && fleetExits.every(value => [0, 2].includes(value))
    && fleetExits.every(value => value === fleetExits[0]) ? fleetExits[0] : null;
  const status = remoteAction === FLEET_SUPERVISOR_ACTION ? fleetExit : Number(operationResult?.status);
  const fleetSupervisor = remoteAction === FLEET_SUPERVISOR_ACTION && fleetExit !== null
    ? projectFleetSupervisorReceiptV1(operationResult?.fleetSupervisor, fleetExit) : null;
  const completedSteps = Array.isArray(operationResult?.completedSteps)
    ? operationResult.completedSteps.slice(0, 6).map((step) => {
      const stepIndex = Number(step?.stepIndex);
      const stepStatus = step?.remoteAction === FLEET_SUPERVISOR_ACTION
        ? ([0, 2].includes(step?.status) ? step.status : null) : Number(step?.status);
      return Object.freeze({
        stepIndex: Number.isInteger(stepIndex) && stepIndex >= 0 && stepIndex < 6 ? stepIndex : null,
        remoteAction: safeTelemetryText(step?.remoteAction, 120),
        proofHash: safeSha256(step?.proofHash),
        processId: safeTelemetryId(step?.processId),
        status: Number.isInteger(stepStatus) ? stepStatus : null,
        errorCode: safeTelemetryText(step?.errorCode, 120),
        ...(step?.remoteAction === FLEET_SUPERVISOR_ACTION && [0, 2].includes(step?.status)
          && projectFleetSupervisorReceiptV1(step?.fleetSupervisor, step?.status)
          ? { fleetSupervisor: projectFleetSupervisorReceiptV1(step.fleetSupervisor, step.status) } : {}),
      });
    })
    : [];
  const stepCount = Number(operationResult?.stepCount);

  return Object.freeze({
    remoteAction,
    ...(remoteAction === SPATIAL_PREPARE_ACTION
      && projectSpatialPreparationReceiptV1(operationResult.spatialPreparation, operationResult.sourceHead)
      ? { spatialPreparation: projectSpatialPreparationReceiptV1(operationResult.spatialPreparation, operationResult.sourceHead) } : {}),
    ...(remoteAction === 'sovereign-windows-reviewer-calibration'
      && validateWindowsCalibrationRemoteProjectionV1(operationResult.calibration)
      ? { calibration: operationResult.calibration } : {}),
    remotePlan: Object.freeze(remotePlan),
    stepCount: Number.isInteger(stepCount) && stepCount >= 0 && stepCount <= 6 ? stepCount : null,
    completedSteps: Object.freeze(completedSteps),
    planProofHash: safeSha256(operationResult?.planProofHash),
    proofHash: safeSha256(operationResult?.proofHash),
    ...projectCanonicalGitWorktreeConfigEvidence(operationResult),
    processId: safeTelemetryId(operationResult?.processId),
    ...(fleetSupervisor ? { fleetSupervisor } : {}),
    maintenanceStatus: Number.isInteger(status) ? status : null,
    ...(remoteAction === 'status' ? {
      continuousRepairGuardian: safeSovereignGuardianReceiptProjection(operationResult),
    } : {}),
    errorCode: safeTelemetryText(operationResult?.errorCode, 120),
    executionBlocker: safeTelemetryText(operationResult?.executionBlocker, 160),
    // Archive diagnostics only: expose a typed, minimal failure shape so an
    // operator can distinguish a stale served MCP tool from a failed reader.
    // Do not mirror raw structuredContent, stdout, stderr or host paths.
    ...(remoteAction === 'starfield-vr-telemetry-archive' ? {
      archiveDedicatedToolAdvertised: safeBoolean(operationResult?.dedicatedToolAdvertised),
      archiveFixedFallbackSelected: safeBoolean(operationResult?.fixedMaintenanceFallbackSelected),
      archiveRuntimeRefreshRequired: safeBoolean(operationResult?.runtimeRefreshRequired),
      archiveMcpToolReturnedError: safeBoolean(operationResult?.mcpToolReturnedError),
      archiveCommanderBlocker: safeTelemetryId(operationResult?.commanderBlocker),
      archiveExecutionStatus: Number.isInteger(operationResult?.executionStatus)
        ? operationResult.executionStatus : null,
      archiveExecutionErrorCode: safeTelemetryId(operationResult?.executionErrorCode),
    } : {}),
    observation: safeBattleBridgeObservationReceiptProjection(operationResult?.observation),
    projectSearch: safeProjectSearchReceiptProjection(operationResult),
    originalSourceCustodyCensus: safeOriginalSourceCustodyReceiptProjection(operationResult),
    originalSourceCustodyProjectionDiagnostic: safeOriginalSourceCustodyProjectionDiagnostic(operationResult),
    witnessReadiness: safeOriginalR7WitnessReadinessProjection(operationResult),
    ...originalR7WitnessReadinessGuardProjection(operationResult),
    meterStatus: safeMeterStatusReceiptProjection(operationResult?.meterStatus),
    cpuPressure: safeCpuPressureReceiptProjection(operationResult),
    uiHealthSnapshot: safeUiHealthReceiptProjection(operationResult),
    controllerLaneStatus: safeControllerLaneStatusReceiptProjection(operationResult?.controllerLaneStatus),
    rescueIslandBoundary: safeRescueIslandBoundaryReceiptProjection(operationResult),
    visibilitySnapshot: safeVisibilitySnapshotReceiptProjection(operationResult?.visibilitySnapshot),
    capabilityParity: safeCapabilityParityReceiptProjection(operationResult?.capabilityParity),
    vrAcceptance: safeVrAcceptanceReceiptProjection(operationResult),
    starfieldVrPreflight: safeStarfieldVrPreflightReceiptProjection(operationResult),
    starfieldVrTelemetry: safeStarfieldVrTelemetryReceiptProjection(starfieldVrTelemetrySource),
    starfieldVrTelemetryArchive: safeStarfieldVrTelemetryArchiveReceiptProjection(operationResult?.telemetryArchive),
    publicReceiptSafe: safeBoolean(operationResult?.publicReceiptSafe),
    secretMaterialReturned: safeBoolean(operationResult?.secretMaterialReturned),
    ...(safeCoreDaemonStatusProjection(operationResult?.coreDaemonStatus)
      ? { coreDaemonStatus: safeCoreDaemonStatusProjection(operationResult.coreDaemonStatus) }
      : {}),
  });
}

function safeOciDigest(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return OCI_DIGEST_PATTERN.test(normalized) ? normalized : '';
}

function safeForgeBackupVolume(value) {
  const normalized = String(value || '').trim();
  return FORGE_BACKUP_VOLUME_PATTERN.test(normalized) ? normalized : '';
}

function isForgeM2Receipt(receipt = {}) {
  return receipt?.operation === FORGE_SHADOW_BATTLE_BRIDGE_OPERATION;
}

function forgeM2HeaderProjection(receipt = {}, operationResult = {}) {
  if (!isForgeM2Receipt(receipt, operationResult)) return Object.freeze({});
  return Object.freeze({
    forgejoVersion: safeTelemetryText(receipt?.forgejoVersion, 40),
    forgejoImageDigest: safeOciDigest(receipt?.forgejoImageDigest),
    runtimeBoundary: safeTelemetryText(receipt?.runtimeBoundary, 80),
    m2Only: safeBoolean(receipt?.m2Only),
    credentialsMayBeReadOrExported: safeBoolean(receipt?.credentialsMayBeReadOrExported),
  });
}

function projectedReceiptExpectedHead(receipt = {}, operationResult = {}) {
  return isForgeM2Receipt(receipt, operationResult)
    ? safeTelemetrySha(receipt?.expectedHead)
    : safeTelemetrySha(receipt?.expectedHead || operationResult?.expectedHead);
}

function forgeM2ResultProjection(receipt = {}, operationResult = {}) {
  if (!isForgeM2Receipt(receipt, operationResult)) return Object.freeze({});
  return Object.freeze({
    repository: safeTelemetryText(operationResult?.repository, 180),
    canonicalTree: safeTelemetrySha(operationResult?.canonicalTree),
    installerBlob: safeTelemetrySha(operationResult?.installerBlob),
    forgejoVersion: safeTelemetryText(operationResult?.forgejoVersion, 40),
    podmanVersion: safeTelemetryText(operationResult?.podmanVersion, 40),
    forgejoImageDigest: safeOciDigest(operationResult?.forgejoImageDigest),
    runtimeBoundary: safeTelemetryText(operationResult?.runtimeBoundary, 80),
    machine: safeTelemetryText(operationResult?.machine, 80),
    podmanConnection: safeTelemetryText(operationResult?.podmanConnection, 80),
    container: safeTelemetryText(operationResult?.container, 80),
    listener: safeTelemetryText(operationResult?.listener, 80),
    mirrorHead: safeTelemetrySha(operationResult?.mirrorHead),
    mirrorTree: safeTelemetrySha(operationResult?.mirrorTree),
    backupDigest: safeSha256(operationResult?.backupDigest),
    backupVolume: safeForgeBackupVolume(operationResult?.backupVolume),
    restoreDrillPassed: safeBoolean(operationResult?.restoreDrillPassed),
    rootFilesystemReadOnly: safeBoolean(operationResult?.rootFilesystemReadOnly),
    allCapabilitiesDropped: safeBoolean(operationResult?.allCapabilitiesDropped),
    noNewPrivileges: safeBoolean(operationResult?.noNewPrivileges),
    githubCredentialUsed: safeBoolean(operationResult?.githubCredentialUsed),
    credentialPersisted: safeBoolean(operationResult?.credentialPersisted),
    credentialLogged: safeBoolean(operationResult?.credentialLogged),
    runnerRegistration: safeBoolean(operationResult?.runnerRegistration),
    actionsExecution: safeBoolean(operationResult?.actionsExecution),
    mergeAuthority: safeBoolean(operationResult?.mergeAuthority),
    readyForM3: safeBoolean(operationResult?.readyForM3),
  });
}

function forgeDigestResolutionProjection(operationResult = {}) {
  const resolution = operationResult?.forgeShadowM2DigestResolution;
  if (!resolution || typeof resolution !== 'object' || Array.isArray(resolution)) return Object.freeze({});
  return Object.freeze({
    forgeShadowM2DigestResolution: Object.freeze({
      ok: safeBoolean(resolution.ok),
      status: safeTelemetryText(resolution.status, 120).toUpperCase(),
      blocker: safeTelemetryText(resolution.blocker, 160).toUpperCase(),
      imageTag: safeTelemetryText(resolution.imageTag, 180),
      imageDigest: safeOciDigest(resolution.imageDigest),
      forgejoVersion: safeTelemetryText(resolution.forgejoVersion, 40),
      podmanVersion: safeTelemetryText(resolution.podmanVersion, 40),
      podmanExecutableIdentity: safeTelemetryText(resolution.podmanExecutableIdentity, 80),
      runtimePlatform: safeTelemetryText(resolution.runtimePlatform, 40),
      tlsVerified: safeBoolean(resolution.tlsVerified),
      registryCredentialUsed: safeBoolean(resolution.registryCredentialUsed),
      mutationPerformed: safeBoolean(resolution.mutationPerformed),
      pullPerformed: safeBoolean(resolution.pullPerformed),
      containerMutationPerformed: safeBoolean(resolution.containerMutationPerformed),
      observedArchitecture: safeTelemetryText(resolution.observedArchitecture, 40),
      observedVersion: safeTelemetryText(resolution.observedVersion, 120),
      matchingDescriptorCount: safeOptionalNonNegativeInteger(resolution.matchingDescriptorCount),
    }),
  });
}

function safeGoalIssue(value) {
  const normalized = String(value ?? '').trim().replace(/^#/, '');
  if (!/^[1-9]\d*$/.test(normalized)) return 0;
  const numeric = Number(normalized);
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : 0;
}

function safeGoalIssues(values, limit = 100) {
  return Array.isArray(values)
    ? [...new Set(values.map(safeGoalIssue).filter(Boolean))].slice(0, limit)
    : [];
}

function schedulerIssuesForLifecycle(scheduler = {}, lifecycle = '') {
  return safeGoalIssues(
    (Array.isArray(scheduler?.portfolio) ? scheduler.portfolio : [])
      .filter((goal) => String(goal?.lifecycle || '').toUpperCase() === lifecycle)
      .map((goal) => goal?.issue),
  );
}


function safeLogicalGoalLanes(values, limit = 40) {
  return Object.freeze((Array.isArray(values) ? values : [])
    .map((lane) => {
      const issueNumber = safeGoalIssue(lane?.goalIssueNumber ?? lane?.issueNumber);
      if (!issueNumber) return null;
      const continuityState = safeTelemetryText(lane?.continuityState, 40).toUpperCase();
      if (!['ACTIVE', 'TRACKING', 'PARKED'].includes(continuityState)) return null;
      return Object.freeze({
        logicalControllerId: safeTelemetryText(lane?.logicalControllerId, 80),
        issueNumber,
        goalRef: '#' + issueNumber,
        title: safeTelemetryText(lane?.goalTitle ?? lane?.title, 220),
        lifecycle: safeTelemetryText(lane?.lifecycle, 60).toUpperCase(),
        continuityState,
        route: safeTelemetryText(lane?.route, 100).toUpperCase(),
        hostControllerId: safeTelemetryText(lane?.hostControllerId, 80),
        hostControllerTitle: safeTelemetryText(lane?.hostControllerTitle, 120),
        selectedForAdmission: lane?.selectedForAdmission === true,
        resourceCount: Array.isArray(lane?.resourceIds) ? lane.resourceIds.length : safeNonNegativeNumber(lane?.resourceCount),
      });
    })
    .filter(Boolean)
    .slice(0, limit));
}

function sanitizeProgrammeAuthorityPacket(packet = {}) {
  const logicalGoalLanes = safeLogicalGoalLanes(packet?.logicalGoalLanes);
  const held = (Array.isArray(packet?.schedulerParallelHeld) ? packet.schedulerParallelHeld : [])
    .map((item) => Object.freeze({
      issueNumber: safeGoalIssue(item?.issueNumber ?? item?.candidateId),
      candidateId: safeGoalIssue(item?.candidateId ?? item?.issueNumber)
        ? `#${safeGoalIssue(item?.candidateId ?? item?.issueNumber)}`
        : '',
      reasonCode: safeTelemetryText(item?.reasonCode, 120).toUpperCase(),
    }))
    .filter((item) => item.issueNumber > 0)
    .slice(0, 30);
  return Object.freeze({
    programmeStatus: safeTelemetryText(packet?.programmeStatus, 80).toUpperCase(),
    programmeFinalVerdict: safeTelemetryText(packet?.programmeFinalVerdict, 160).toUpperCase(),
    programmeBlockers: Array.isArray(packet?.programmeBlockers)
      ? packet.programmeBlockers.map((item) => safeTelemetryText(item, 200)).filter(Boolean).slice(0, 40)
      : [],
    // Existing authoritative lease-phase projection; diagnosis only.
    elasticLeaseId: safeTelemetryId(packet?.elasticLeaseId),
    elasticLeaseRevision: safeOptionalNonNegativeInteger(packet?.elasticLeaseRevision),
    elasticBindingValid: packet?.elasticBindingValid === true,
    elasticBindingBlocker: safeTelemetryText(packet?.elasticBindingBlocker, 120).toUpperCase(),
    elasticOriginalMissionUnique: packet?.elasticOriginalMissionUnique === true,
    elasticObservedMissionRevision: safeOptionalNonNegativeInteger(packet?.elasticObservedMissionRevision),
    elasticObservedMissionPhase: safeTelemetryText(packet?.elasticObservedMissionPhase, 80).toUpperCase(),
    elasticObservedDispatchStatus: safeTelemetryText(packet?.elasticObservedDispatchStatus, 60).toUpperCase(),
    sourceConstructionMode: safeTelemetryText(packet?.sourceConstructionMode, 80),
    schedulerFailClosed: packet?.schedulerFailClosed === true,
    schedulerProgrammeStatus: safeTelemetryText(packet?.schedulerProgrammeStatus, 100).toUpperCase(),
    schedulerDecisionStatus: safeTelemetryText(packet?.schedulerDecisionStatus, 100).toUpperCase(),
    schedulerSelectedGoal: safeGoalIssue(packet?.schedulerSelectedGoal),
    schedulerSelectedIssue: safeGoalIssue(packet?.schedulerSelectedIssue),
    schedulerSelectedLifecycle: safeTelemetryText(packet?.schedulerSelectedLifecycle, 80).toUpperCase(),
    schedulerSelectedRoute: safeTelemetryText(packet?.schedulerSelectedRoute, 100).toUpperCase(),
    schedulerParallelCandidateIssues: safeGoalIssues(packet?.schedulerParallelCandidateIssues, 40),
    schedulerParallelHeld: Object.freeze(held),
    schedulerReadyIssues: safeGoalIssues(packet?.schedulerReadyIssues),
    schedulerMergeReadyIssues: safeGoalIssues(packet?.schedulerMergeReadyIssues),
    schedulerCloseReadyIssues: safeGoalIssues(packet?.schedulerCloseReadyIssues),
    schedulerBlockedIssues: safeGoalIssues(packet?.schedulerBlockedIssues),
    schedulerWaitingIssues: safeGoalIssues(packet?.schedulerWaitingIssues),
    schedulerPortfolioCount: safeNonNegativeNumber(packet?.schedulerPortfolioCount),
    logicalGoalControllerTruth: safeTelemetryText(packet?.logicalGoalControllerTruth, 40).toUpperCase(),
    logicalGoalControllerCount: logicalGoalLanes.length,
    logicalActiveMaterialLaneCount: logicalGoalLanes.filter((lane) => lane.continuityState === 'ACTIVE').length,
    logicalTrackingLaneCount: logicalGoalLanes.filter((lane) => lane.continuityState === 'TRACKING').length,
    logicalParkedLaneCount: logicalGoalLanes.filter((lane) => lane.continuityState === 'PARKED').length,
    logicalSelectedIssueNumbers: safeGoalIssues(logicalGoalLanes.filter((lane) => lane.selectedForAdmission).map((lane) => lane.issueNumber), 40),
    logicalGoalLanes,
    schedulerContradictionCodes: Array.isArray(packet?.schedulerContradictionCodes)
      ? packet.schedulerContradictionCodes.map((item) => safeTelemetryText(item, 120).toUpperCase()).filter(Boolean).slice(0, 30)
      : [],
    elasticCapacityStatus: safeTelemetryText(packet?.elasticCapacityStatus, 80).toUpperCase(),
    // Signed local-native capacity is a distinct proof from the elastic scheduler's RUNNING flag.
    nativeCapacityVerified: packet?.nativeCapacityVerified === true,
    nativeCapacityReason: safeTelemetryText(packet?.nativeCapacityReason, 160).toUpperCase(),
    nativeCapacityModel: safeTelemetryText(packet?.nativeCapacityModel, 120),
    nativeCapacitySourceHead: safeTelemetrySha(packet?.nativeCapacitySourceHead),
    nativeCapacityReceiptId: safeTelemetryId(packet?.nativeCapacityReceiptId),
    nativePublisherDiagnosticOnly: packet?.nativePublisherDiagnosticOnly === true,
    nativePublisherObservedHead: safeTelemetrySha(packet?.nativePublisherObservedHead),
    nativePublisherHeadMatchesExpected: packet?.nativePublisherHeadMatchesExpected === true,
    nativePublisherDiagnosticReason: safeTelemetryText(packet?.nativePublisherDiagnosticReason, 120).toUpperCase(),
    nativePublisherDiagnosticBinding: safeTelemetryText(packet?.nativePublisherDiagnosticBinding, 45).toUpperCase(),
    elasticScaleAction: safeTelemetryText(packet?.elasticScaleAction, 80).toUpperCase(),
    elasticDesiredWidth: safeNonNegativeNumber(packet?.elasticDesiredWidth),
    elasticRemainingAdmissionSlots: safeNonNegativeNumber(packet?.elasticRemainingAdmissionSlots),
    controllerValid: packet?.controllerValid === true,
    controllerFresh: packet?.controllerFresh === true,
    controllerCycleState: safeTelemetryText(packet?.controllerCycleState, 80).toUpperCase(),
    controllerSourceRevision: safeTelemetrySha(packet?.controllerSourceRevision),
    workerValid: packet?.workerValid === true,
    workerFresh: packet?.workerFresh === true,
    workerSourceRevision: safeTelemetrySha(packet?.workerSourceRevision),
    criticalBacklogDecision: safeConveyorDecision(packet?.criticalBacklogDecision),
    criticalBacklogActiveMissionId: safeConveyorId(packet?.criticalBacklogActiveMissionId),
    criticalBacklogRemainingItemIds: safeConveyorIds(packet?.criticalBacklogRemainingItemIds),
    sourceReadRepositoryHead: safeTelemetryText(packet?.sourceReadRepositoryHead, 120).toUpperCase(),
    sourceReadControllerHeartbeat: safeTelemetryText(packet?.sourceReadControllerHeartbeat, 120).toUpperCase(),
    sourceReadWorkerHeartbeat: safeTelemetryText(packet?.sourceReadWorkerHeartbeat, 120).toUpperCase(),
    sourceReadGithubGoalEstate: safeTelemetryText(packet?.sourceReadGithubGoalEstate, 120).toUpperCase(),
  });
}

export function createSanitizedProgrammeAuthorityStatusProjection(projection = {}) {
  const scheduler = projection?.scheduler || {};
  const controller = projection?.controllerHeartbeat || {};
  const worker = projection?.workerHeartbeat || {};
  const backlog = projection?.criticalBacklog || {};
  const capacity = scheduler?.elasticCapacity || {};
  const decision = scheduler?.decisionReceipt || {};
  const sourceReads = projection?.sourceReads || {};
  const phaseBinding = projection?.lane?.elasticMissionPhaseBinding || null;
  const leaseId = String(projection?.mutationLease?.leaseId || '');
  const leaseRevisionMatch = /^critical-[1-9]\d*-elastic-goal-r([1-9]\d*)-lease$/.exec(leaseId);
  return sanitizeProgrammeAuthorityPacket({
    programmeStatus: projection?.status,
    programmeFinalVerdict: projection?.finalVerdict,
    programmeBlockers: projection?.blockers,
    elasticLeaseId: leaseId,
    elasticLeaseRevision: leaseRevisionMatch ? Number(leaseRevisionMatch[1]) : null,
    elasticBindingValid: phaseBinding?.valid === true,
    elasticBindingBlocker: phaseBinding?.blocker,
    elasticOriginalMissionUnique: phaseBinding?.observedUniqueOriginal === true,
    elasticObservedMissionRevision: phaseBinding?.observedRevision,
    elasticObservedMissionPhase: phaseBinding?.observedPhase,
    elasticObservedDispatchStatus: phaseBinding?.observedDispatchStatus,
    sourceConstructionMode: projection?.sourceConstructionMode,
    schedulerFailClosed: scheduler?.failClosed,
    schedulerProgrammeStatus: scheduler?.programmeStatus,
    schedulerDecisionStatus: decision?.status,
    schedulerSelectedGoal: scheduler?.selectedGoal,
    schedulerSelectedIssue: decision?.selectedIssue,
    schedulerSelectedLifecycle: scheduler?.selectedLifecycle ?? decision?.selectedLifecycle,
    schedulerSelectedRoute: scheduler?.selectedRoute ?? decision?.route,
    schedulerParallelCandidateIssues: (Array.isArray(scheduler?.parallelCandidateDetails) ? scheduler.parallelCandidateDetails : [])
      .map((item) => item?.issue ?? item?.candidateId),
    schedulerParallelHeld: scheduler?.parallelHeld,
    schedulerReadyIssues: schedulerIssuesForLifecycle(scheduler, 'READY'),
    schedulerMergeReadyIssues: schedulerIssuesForLifecycle(scheduler, 'MERGE_READY'),
    schedulerCloseReadyIssues: schedulerIssuesForLifecycle(scheduler, 'CLOSE_READY'),
    schedulerBlockedIssues: schedulerIssuesForLifecycle(scheduler, 'BLOCKED'),
    schedulerWaitingIssues: schedulerIssuesForLifecycle(scheduler, 'WAITING_FOR_EXTERNAL_CONDITION'),
    schedulerPortfolioCount: Array.isArray(scheduler?.portfolio) ? scheduler.portfolio.length : 0,
    logicalGoalControllerTruth: projection?.logicalGoalControllerFabric?.valid === true ? 'CURRENT' : 'UNKNOWN',
    logicalGoalLanes: projection?.logicalGoalControllerFabric?.valid === true ? projection.logicalGoalControllerFabric.controllers : [],
    schedulerContradictionCodes: decision?.contradictionCodes,
    elasticCapacityStatus: capacity?.status,
    elasticScaleAction: capacity?.scaleAction,
    elasticDesiredWidth: capacity?.desiredWidth,
    elasticRemainingAdmissionSlots: capacity?.remainingAdmissionSlots,
    controllerValid: controller?.valid,
    controllerFresh: controller?.fresh,
    controllerCycleState: controller?.cycleState,
    controllerSourceRevision: controller?.sourceRevision ?? controller?.headSha,
    workerValid: worker?.valid,
    workerFresh: worker?.fresh,
    workerSourceRevision: worker?.headSha ?? worker?.sourceRevision,
    criticalBacklogDecision: backlog?.decision,
    criticalBacklogActiveMissionId: backlog?.activeMission?.missionId,
    criticalBacklogRemainingItemIds: backlog?.remainingItemIds,
    sourceReadRepositoryHead: sourceReads?.repositoryHead,
    sourceReadControllerHeartbeat: sourceReads?.controllerHeartbeat,
    sourceReadWorkerHeartbeat: sourceReads?.workerHeartbeat,
    sourceReadGithubGoalEstate: sourceReads?.githubGoalEstate,
  });
}

function programmeAuthorityProjection(operationResult = {}) {
  if (operationResult?.programmeAuthorityTelemetry === true) {
    return sanitizeProgrammeAuthorityPacket(operationResult?.programmeAuthority);
  }
  // Local receipt checkpointing already sanitizes and flattens the packet.
  // Re-serializing that checkpoint for the bounded public GitHub comment must
  // retain the same verified source blockers rather than silently stripping
  // them on the second pass. Only accept the existing complete packet markers.
  if (
    safeTelemetryText(operationResult?.programmeStatus, 80)
    && safeTelemetryText(operationResult?.programmeFinalVerdict, 160)
    && safeTelemetryText(operationResult?.sourceReadRepositoryHead, 120)
    && safeTelemetryText(operationResult?.sourceReadGithubGoalEstate, 120)
  ) {
    return sanitizeProgrammeAuthorityPacket(operationResult);
  }
  return Object.freeze({});
}

function conveyorProjection(operationResult = {}) {
  return Object.freeze({
    decision: safeConveyorDecision(operationResult?.decision),
    selectedItemId: safeConveyorId(operationResult?.selectedItemId),
    activeMissionId: safeConveyorId(operationResult?.activeMissionId),
    activePhase: safeConveyorId(operationResult?.activePhase),
    completedItemIds: safeConveyorIds(operationResult?.completedItemIds),
    remainingItemIds: safeConveyorIds(operationResult?.remainingItemIds),
    exactNextAction: safeConveyorAction(operationResult?.exactNextAction),
    statusTimestampUtc: safeTimestamp(operationResult?.statusTimestampUtc),
    statusAgeMs: safeNonNegativeNumber(operationResult?.statusAgeMs),
    staleAfterMs: safeNonNegativeNumber(operationResult?.staleAfterMs),
    oneActiveMissionEnforced: operationResult?.oneActiveMissionEnforced === true,
    duplicateCodexDispatchAllowed: operationResult?.duplicateCodexDispatchAllowed === true,
    mergeAuthority: operationResult?.mergeAuthority === true,
    exactHeadApprovalRequired: operationResult?.exactHeadApprovalRequired === true,
  });
}

function postSyncVerificationProjection(receipt = {}, operationResult = {}) {
  if (receipt?.operation !== 'UPDATE_STEPHANOS_FROM_CHAT') return Object.freeze({});
  const tests = operationResult?.sync?.tests;
  if (!tests || typeof tests !== 'object' || Array.isArray(tests)) return Object.freeze({});
  const producedSummary = tests.tapSummary && typeof tests.tapSummary === 'object' && !Array.isArray(tests.tapSummary)
    ? tests.tapSummary
    : null;
  const countKeys = ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'];
  const counts = Object.fromEntries(countKeys.map((key) => [key, null]));
  const observedCounts = new Set();
  if (producedSummary) {
    for (const key of countKeys) {
      counts[key] = safeOptionalNonNegativeInteger(producedSummary[key]);
      if (counts[key] !== null) observedCounts.add(key);
    }
  } else {
    for (const match of String(tests.stdout || '').matchAll(/^\s*#\s+(tests|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$/gm)) {
      counts[match[1]] = safeOptionalNonNegativeInteger(match[2]);
      if (counts[match[1]] !== null) observedCounts.add(match[1]);
    }
  }
  const summaryComplete = producedSummary
    ? producedSummary.summaryComplete === true && countKeys.every((key) => observedCounts.has(key))
    : countKeys.every((key) => observedCounts.has(key));
  const producedFailingTests = Array.isArray(producedSummary?.failingTests)
    ? producedSummary.failingTests
    : [...String(tests.stdout || '').matchAll(/^\s*not ok\s+\d+\s+-\s+(.+?)\s*$/gm)].map((match) => match[1]);
  const failingTests = producedFailingTests
    .map((name) => safeTelemetryText(name, 180))
    .filter(Boolean)
    .slice(0, 3);
  return Object.freeze({
    sourceInstalled: operationResult?.sourceInstalled === true,
    postSyncVerification: Object.freeze({
      ok: tests.ok === true,
      status: Number.isInteger(tests.status) ? tests.status : null,
      signal: safeTelemetryText(tests.signal, 40),
      summaryComplete,
      ...counts,
      failingTests,
      outputTruncated: String(tests.stdout || '').includes('...[truncated]')
        || String(tests.stderr || '').includes('...[truncated]'),
    }),
  });
}

function projectRescueIslandBuild(operationResult = {}) {
  const value = operationResult?.rescueIslandBuild;
  const stages = ['SELECTED', 'CLAIMED', 'BRANCH_RESERVED', 'PHYSICAL_PICKUP',
    'EDITED', 'TESTED', 'ISOLATED_COMMIT'];
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || value.schemaVersion !== 'stephanos.rescue-island-supervised-document-build.v1'
      || value.workerId !== 'rescue-island-02'
      || !safeTelemetryId(value.taskId)
      || value.ownerIssueNumber !== 3103
      || !Number.isSafeInteger(value.ownerCommentId) || value.ownerCommentId < 1
      || !safeTelemetrySha(value.sourceHead)
      || !safeTelemetrySha(value.commitHead)
      || !safeTelemetryFingerprint(value.contentSha256)
      || !safeTelemetryFingerprint(value.taskFingerprint)
      || !safeTelemetryFingerprint(value.testResultHash)
      || JSON.stringify(value.stages) !== JSON.stringify(stages)
      || value.assuranceProfile !== 'SUPERVISED_COOPERATIVE_V1'
      || value.resourceScheduling !== 'CPU_ONLY_SERIAL_EXISTING_OWNER_LOCK'
      || value.hostileWriterContainmentProven !== false
      || value.independentlyCommissionedWorker !== false
      || value.unattendedRefillsProven !== false
      || value.reviewRequired !== true
      || value.published !== false || value.merged !== false || value.deployed !== false
      || value.publicReceiptSafe !== true || value.secretMaterialReturned !== false
      || value.finalVerdict !== 'RESCUE_ISLAND_02_SUPERVISED_DOCUMENT_BUILD_COMPLETE') return null;
  return Object.freeze({
    schemaVersion: value.schemaVersion,
    workerId: value.workerId,
    taskId: safeTelemetryId(value.taskId),
    ownerIssueNumber: 3103,
    ownerCommentId: value.ownerCommentId,
    sourceHead: safeTelemetrySha(value.sourceHead),
    commitHead: safeTelemetrySha(value.commitHead),
    targetPath: safeTelemetryText(value.targetPath, 240),
    contentSha256: safeTelemetryFingerprint(value.contentSha256),
    taskFingerprint: safeTelemetryFingerprint(value.taskFingerprint),
    testResultHash: safeTelemetryFingerprint(value.testResultHash),
    stages: Object.freeze(stages),
    assuranceProfile: value.assuranceProfile,
    resourceScheduling: value.resourceScheduling,
    hostileWriterContainmentProven: false,
    independentlyCommissionedWorker: false,
    unattendedRefillsProven: false,
    reviewRequired: true,
    published: false,
    merged: false,
    deployed: false,
    publicReceiptSafe: true,
    secretMaterialReturned: false,
    finalVerdict: value.finalVerdict,
  });
}

function projectNativeBrowserProof(operationResult = {}) {
  const proof = operationResult?.nativeProof;
  if (!proof || typeof proof !== 'object' || Array.isArray(proof)) return null;
  return Object.freeze({
    schemaVersion: safeTelemetryText(proof?.schemaVersion, 120),
    runtimeSourceHead: safeTelemetrySha(proof?.runtimeSourceHead),
    mergeReady: proof?.mergeReady === true,
    blocking: Array.isArray(proof?.blocking)
      ? proof.blocking.map((item) => safeTelemetryText(item, 200)).filter(Boolean).slice(0, 20)
      : [],
    proofScenario: safeTelemetryText(proof?.proofScenario, 160),
    proofTarget: safeTelemetryText(proof?.proofTarget, 80),
    scenarioEvidenceAccepted: proof?.scenarioEvidenceAccepted === true,
    expectedSourceFingerprint: safeTelemetryFingerprint(proof?.expectedSourceFingerprint),
    runtimeSourceFingerprint: safeTelemetryFingerprint(proof?.runtimeSourceFingerprint),
    expectedSourceFingerprintMatch: proof?.expectedSourceFingerprintMatch === true,
    expectedDistFingerprint: safeTelemetryFingerprint(proof?.expectedDistFingerprint),
    runtimeDistFingerprint: safeTelemetryFingerprint(proof?.runtimeDistFingerprint),
    expectedDistFingerprintMatch: proof?.expectedDistFingerprintMatch === true,
  });
}

function classifySovereignInstallerFailure(stderr = '') {
  const message = String(stderr || '');
  if (!message.trim()) return '';
  if (/access\s+is\s+denied|unauthorized|permission/i.test(message)) return 'ACCESS_DENIED';
  if (/Register-ScheduledTask|scheduled\s+task|TaskScheduler/i.test(message)) return 'TASK_REGISTRATION_FAILED';
  if (/Set-Acl|FileSecurity|AccessRule|ACL/i.test(message)) return 'TOKEN_ACL_FAILED';
  if (/Resolve-Path|cannot\s+find\s+path|does\s+not\s+exist|dependency\s+missing/i.test(message)) return 'DEPENDENCY_MISSING';
  if (/USERPROFILE/i.test(message)) return 'USERPROFILE_INVALID';
  return 'INSTALL_PROCESS_FAILED';
}

function sovereignCommanderWatchdogProjection(operationResult = {}, execution = {}) {
  const resultSource = operationResult && typeof operationResult === 'object' && !Array.isArray(operationResult) ? operationResult : {};
  const executionSource = execution && typeof execution === 'object' && !Array.isArray(execution) ? execution : {};
  const source = { ...executionSource, ...resultSource };
  const diagnosticFields = [
    'watchdogBlocker',
    'watchdogHealthy',
    'watchdogStartRequested',
    'watchdogAfterProcessCount',
    'watchdogStatus',
    'taskAlreadyInstalled',
    'installerRun',
    'status',
    'stderr',
  ];
  if (!diagnosticFields.some((field) => Object.prototype.hasOwnProperty.call(source, field))) return {};
  return {
    sovereignWatchdogBlocker: safeTelemetryText(source.watchdogBlocker, 160),
    sovereignWatchdogHealthy: source.watchdogHealthy === true,
    sovereignWatchdogStartRequested: source.watchdogStartRequested === true,
    sovereignWatchdogAfterProcessCount: Number(source.watchdogAfterProcessCount || 0),
    sovereignWatchdogStatus: safeOptionalNonNegativeInteger(source.watchdogStatus),
    sovereignTaskAlreadyInstalled: source.taskAlreadyInstalled === true,
    sovereignInstallerRun: source.installerRun === true,
    sovereignInstallStatus: safeOptionalNonNegativeInteger(source.status),
    sovereignInstallFailureClass: classifySovereignInstallerFailure(source.stderr),
  };
}

function mailboxReceiptResultParts(receipt = {}) {
  // READ_MAILBOX_RECEIPT returns this allowlisted shape. Reprojection must retain
  // the selected original's identity, not borrow the later READ command's head.
  const projectedOriginal = (receipt?.operation === 'REPAIR_BATTLE_BRIDGE_CONTROL_PLANE'
    || receipt?.operation === STARFIELD_VR_NATIVE_BUILD_OPERATION
    || (receipt?.operation === SOVEREIGN_COMMANDER_REMOTE_OPERATION
      && receipt?.operationResult?.remoteAction === 'status-stephanos-core-daemon'))
    && !Object.prototype.hasOwnProperty.call(receipt, 'result')
    && receipt?.execution?.operation === receipt.operation
    && receipt?.execution?.requestId === receipt.requestId;
  const execution = (projectedOriginal ? receipt.execution : receipt?.result) || {};
  const nestedOperationResult = projectedOriginal ? receipt.operationResult : execution?.result;
  const operationResult = nestedOperationResult && typeof nestedOperationResult === 'object' && !Array.isArray(nestedOperationResult)
    ? nestedOperationResult
    : (
      (receipt?.operation === 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION'
        || MAINTENANCE_RECOVERY_OPERATIONS.includes(receipt?.operation)
        || FRONTEND_VISIBILITY_OPERATIONS.includes(receipt?.operation))
      && execution && typeof execution === 'object' && !Array.isArray(execution)
        ? execution
        : {}
    );
  return { execution, operationResult };
}

function coreStatusReceiptObserverBound(receipt, operationResult) {
  const { execution } = mailboxReceiptResultParts(receipt);
  const canonicalTime = (value) => typeof value === 'string' && value.length === 24 && safeTimestamp(value) === value;
  return receipt?.schemaVersion === 'stephanos.battle-bridge-github-command-receipt.v1'
    && Boolean(projectMailboxReceiptRequestId(receipt.requestId))
    && execution?.operation === receipt.operation && execution?.requestId === receipt.requestId
    && ['DONE', 'BLOCKED'].includes(receipt.state)
    && typeof receipt.expectedHead === 'string' && /^[a-f0-9]{40}$/.test(receipt.expectedHead)
    && receipt.processSourceHead === receipt.expectedHead && receipt.branch === 'main'
    && operationResult.sourceHead === receipt.expectedHead
    && (!Object.hasOwn(operationResult, 'expectedHead') || operationResult.expectedHead === receipt.expectedHead)
    && (!Object.hasOwn(operationResult, 'branch') || operationResult.branch === '' || operationResult.branch === 'main')
    && operationResult.expectedHeadMatch === true
    && canonicalTime(receipt.acceptedAt) && canonicalTime(receipt.completedAt)
    && receipt.acceptedAt <= receipt.completedAt;
}

function coreDaemonStatusReceiptProjection(receipt = {}, operationResult = {}) {
  if (receipt?.operation !== SOVEREIGN_COMMANDER_REMOTE_OPERATION
    || operationResult.remoteAction !== 'status-stephanos-core-daemon'
    || !coreStatusReceiptObserverBound(receipt, operationResult)) return {};
  // The inner source belongs to the observed Core, which may be stale. Only
  // the outer observer source is required to match this original command.
  const status = projectSovereignCoreDaemonStatusV1(operationResult.coreDaemonStatus);
  return status ? { coreDaemonStatus: status } : {};
}

function coreDaemonStatusReadbackProjection(receipt = {}, operationResult = {}) {
  const selected = operationResult.receipt;
  if (selected?.operation !== SOVEREIGN_COMMANDER_REMOTE_OPERATION
    || ![selected?.operationResult?.remoteAction, selected?.result?.result?.remoteAction]
      .includes('status-stephanos-core-daemon')) return {};
  const selectedResult = mailboxReceiptResultParts(selected).operationResult;
  if (receipt.operation !== 'READ_MAILBOX_RECEIPT'
    || !coreStatusReceiptObserverBound(receipt, operationResult)
    || !projectMailboxReceiptRequestId(operationResult.targetRequestId)
    || operationResult.targetRequestId !== selected.requestId
    || !coreDaemonStatusReceiptProjection(selected, selectedResult).coreDaemonStatus) return { receipt: null };
  const original = createSanitizedMailboxReceiptProjection(selected);
  const inner = original.operationResult;
  return {
    targetRequestId: original.requestId,
    receipt: {
      schemaVersion: original.schemaVersion, requestId: original.requestId,
      operation: original.operation, branch: original.branch, state: original.state,
      acceptedAt: original.acceptedAt, heartbeatAt: original.heartbeatAt, completedAt: original.completedAt,
      expectedHead: original.expectedHead, processSourceHead: original.processSourceHead,
      blocker: original.blocker, execution: original.execution,
      operationResult: {
        ok: inner.ok, blocker: inner.blocker, finalVerdict: inner.finalVerdict,
        remoteAction: inner.remoteAction, expectedHead: inner.expectedHead,
        sourceHead: inner.sourceHead, expectedHeadMatch: inner.expectedHeadMatch,
        ...coreDaemonStatusReceiptProjection(original, inner),
      },
    },
  };
}

function controlPlaneCaretakerReceiptProjection(receipt = {}, operationResult = {}) {
  const { execution } = mailboxReceiptResultParts(receipt);
  const canonicalTime = (value) => typeof value === 'string' && value.length === 24
    && safeTimestamp(value) === value;
  if (receipt?.operation !== 'REPAIR_BATTLE_BRIDGE_CONTROL_PLANE'
    || receipt.schemaVersion !== 'stephanos.battle-bridge-github-command-receipt.v1'
    || !projectMailboxReceiptRequestId(receipt.requestId)
    || execution?.operation !== receipt.operation || execution?.requestId !== receipt.requestId
    || !['DONE', 'BLOCKED'].includes(receipt.state)
    || typeof receipt.expectedHead !== 'string' || !/^[a-f0-9]{40}$/.test(receipt.expectedHead)
    || receipt.processSourceHead !== receipt.expectedHead
    || (Object.prototype.hasOwnProperty.call(receipt, 'branch') && receipt.branch !== 'main')
    || operationResult.sourceHead !== receipt.expectedHead
    || (Object.prototype.hasOwnProperty.call(operationResult, 'expectedHead') && operationResult.expectedHead !== receipt.expectedHead)
    || (operationResult.repair && Object.prototype.hasOwnProperty.call(operationResult.repair, 'sourceHead')
      && operationResult.repair.sourceHead !== receipt.expectedHead)
    || operationResult.branch !== 'main' || operationResult.expectedHeadMatch !== true
    || !canonicalTime(receipt.acceptedAt) || !canonicalTime(receipt.completedAt)
    || receipt.acceptedAt > receipt.completedAt) return {};

  const candidates = [];
  if (operationResult.repair && Object.prototype.hasOwnProperty.call(operationResult.repair, 'sovereignCaretakerExecution')) {
    candidates.push(operationResult.repair.sovereignCaretakerExecution);
  }
  if (Object.prototype.hasOwnProperty.call(operationResult, 'sovereignCaretakerExecution')) {
    candidates.push(operationResult.sovereignCaretakerExecution);
  }
  if (!candidates.length) return {};
  const evidence = candidates.map(value => value && typeof value === 'object' && !Array.isArray(value)
    ? projectSovereignCaretakerExecutionEvidence(value, receipt.expectedHead) : null);
  if (evidence.some(value => !value
    || value.observedAtUtc < receipt.acceptedAt || value.observedAtUtc > receipt.completedAt)
    || evidence.some(value => JSON.stringify(value) !== JSON.stringify(evidence[0]))) return {};
  return { sovereignCaretakerExecution: evidence[0] };
}

function controlPlaneCaretakerReadbackProjection(receipt = {}, operationResult = {}) {
  const selected = operationResult.receipt;
  if (selected?.operation !== 'REPAIR_BATTLE_BRIDGE_CONTROL_PLANE') return {};
  if (receipt?.operation !== 'READ_MAILBOX_RECEIPT'
    || !projectMailboxReceiptRequestId(operationResult.targetRequestId)
    || operationResult.targetRequestId !== selected.requestId) return { receipt: null };
  const original = createSanitizedMailboxReceiptProjection(selected);
  const inner = original.operationResult;
  // One original receipt only; no recursive readback, raw repair/task payload,
  // authority grant, or inference from a later observation is retained.
  return {
    targetRequestId: original.requestId,
    receipt: {
      schemaVersion: original.schemaVersion,
      requestId: original.requestId,
      operation: original.operation,
      state: original.state,
      acceptedAt: original.acceptedAt,
      heartbeatAt: original.heartbeatAt,
      completedAt: original.completedAt,
      expectedHead: original.expectedHead,
      processSourceHead: original.processSourceHead,
      blocker: original.blocker,
      execution: original.execution,
      operationResult: {
        ok: inner.ok,
        blocker: inner.blocker,
        finalVerdict: inner.finalVerdict,
        expectedHead: inner.expectedHead,
        sourceHead: inner.sourceHead,
        branch: inner.branch,
        expectedHeadMatch: inner.expectedHeadMatch,
        ...controlPlaneCaretakerReceiptProjection(original, inner),
      },
    },
  };
}

export function createSanitizedMailboxReceiptProjection(receipt = {}) {
  const { execution, operationResult } = mailboxReceiptResultParts(receipt);
  const projectReadinessBlocker = starfieldVrReadinessBlockerProjector(receipt, execution);
  const workerTelemetry = projectWorkerTelemetry(operationResult?.workerTelemetry);
  const { requested: requestedPullRequestHead, observed: observedPullRequestHead } = projectedPullRequestHeads(receipt, operationResult);
  return Object.freeze({
    schemaVersion: safeTelemetryText(receipt?.schemaVersion, 120),
    requestId: projectMailboxReceiptRequestId(receipt?.requestId),
    operation: safeTelemetryText(receipt?.operation, 120),
    ...(receipt?.operation === SOVEREIGN_COMMANDER_REMOTE_OPERATION
      && operationResult.remoteAction === 'status-stephanos-core-daemon'
      ? { branch: safeTelemetryBranch(receipt?.branch) } : {}),
    state: safeTelemetryText(receipt?.state, 80).toUpperCase(),
    acceptedAt: safeTelemetryText(receipt?.acceptedAt, 80),
    heartbeatAt: safeTelemetryText(receipt?.heartbeatAt, 80),
    completedAt: safeTelemetryText(receipt?.completedAt, 80),
    expectedHead: projectedReceiptExpectedHead(receipt, operationResult),
    processSourceHead: safeTelemetrySha(receipt?.processSourceHead),
    missionId: safeConveyorId(receipt?.missionId || operationResult?.missionId),
    commandId: safeTelemetryId(receipt?.commandId || operationResult?.commandId),
    currentPhase: safeConveyorId(operationResult?.currentPhase),
    duplicate: operationResult?.duplicate === true,
    ...forgeM2HeaderProjection(receipt, operationResult),
    prNumber: safeNonNegativeNumber(receipt?.prNumber || operationResult?.prNumber),
    proofScenario: safeTelemetryText(receipt?.proofScenario || operationResult?.proofScenario, 160),
    proofTarget: safeTelemetryText(receipt?.proofTarget || operationResult?.proofTarget, 80),
    taskId: safeTelemetryId(receipt?.taskId || operationResult?.taskId),
    ...providerExecutionTruthProjection(operationResult),
    pullRequestHead: safeTelemetrySha(requestedPullRequestHead),
    requestedPullRequestHead: safeTelemetrySha(requestedPullRequestHead),
    observedPullRequestHead: safeTelemetrySha(observedPullRequestHead),
    mergeCommitHead: safeTelemetrySha(operationResult?.mergeCommitHead),
    githubMainHead: safeTelemetrySha(operationResult?.githubMainHead),
    mergeCommitIncluded: operationResult?.mergeCommitIncluded === true,
    localHead: safeTelemetrySha(operationResult?.localHead),
    executionProvider: safeTelemetryText(operationResult?.executionProvider, 80),
    ...dispatchRoutingTelemetryProjection(operationResult),
    proofCompleted: operationResult?.proofCompleted === true,
    nativeProof: projectNativeBrowserProof(operationResult),
    rescueIslandBuild: projectRescueIslandBuild(operationResult),
    nativeBuild: receipt?.operation === STARFIELD_VR_NATIVE_BUILD_OPERATION
      ? projectStarfieldVrNativeBuildReceipt(operationResult?.nativeBuild, receipt?.expectedHead, receipt?.requestId) : null,
    blocker: safeTelemetryText(receipt?.blocker || operationResult?.blocker, 240),
    proofRefs: safeProofRefs(receipt?.proofRefs),
    execution: Object.freeze({
      ok: execution?.ok !== false,
      verdict: safeTelemetryText(execution?.verdict, 120).toUpperCase(),
      operation: safeTelemetryText(execution?.operation || receipt?.operation, 120),
      requestId: projectMailboxReceiptRequestId(receipt?.requestId),
    }),
    workerTelemetry,
    operationResult: Object.freeze({
      ok: operationResult?.ok !== false,
      blocker: safeTelemetryText(operationResult?.blocker, 240),
      finalVerdict: safeTelemetryText(operationResult?.finalVerdict, 160).toUpperCase(),
      launchReady: safeBoolean(operationResult?.launchReady),
      launchAllowed: safeBoolean(operationResult?.launchAllowed),
      providerMutationAllowed: safeBoolean(operationResult?.providerMutationAllowed),
      selectedProvider: safeTelemetryText(operationResult?.selectedProvider, 120),
      providerReadiness: safeStarfieldVrProviderReadinessProjection(operationResult?.providerReadiness, projectReadinessBlocker),
      blockers: Array.isArray(operationResult?.blockers)
        ? operationResult.blockers.map(projectReadinessBlocker).filter(Boolean).slice(0, 30)
        : [],
      warnings: Array.isArray(operationResult?.warnings)
        ? operationResult.warnings.map((item) => safeTelemetryText(item, 200)).filter(Boolean).slice(0, 30)
        : [],
      receiptWritten: safeBoolean(operationResult?.receiptWritten),
      expectedHead: safeTelemetrySha(receipt?.expectedHead || operationResult?.expectedHead),
      missionId: safeConveyorId(receipt?.missionId || operationResult?.missionId),
      commandId: safeTelemetryId(receipt?.commandId || operationResult?.commandId),
      currentPhase: safeConveyorId(operationResult?.currentPhase),
      duplicate: operationResult?.duplicate === true,
      prNumber: safeNonNegativeNumber(receipt?.prNumber || operationResult?.prNumber),
      proofScenario: safeTelemetryText(receipt?.proofScenario || operationResult?.proofScenario, 160),
      proofTarget: safeTelemetryText(receipt?.proofTarget || operationResult?.proofTarget, 80),
      taskId: safeTelemetryId(receipt?.taskId || operationResult?.taskId),
      ...providerExecutionTruthProjection(operationResult),
      codexTaskStatus: safeTelemetryText(operationResult?.codexTaskStatus, 80).toUpperCase(),
      codexResultVerdict: safeTelemetryText(operationResult?.codexResultVerdict, 80).toUpperCase(),
      codexLastMessage: safeTelemetryText(operationResult?.codexLastMessage, 4000),
      codexNextOperatorAction: safeTelemetryText(operationResult?.codexNextOperatorAction, 1200),
      codexSourceHeadBefore: safeTelemetrySha(operationResult?.codexSourceHeadBefore),
      codexSourceHeadAfter: safeTelemetrySha(operationResult?.codexSourceHeadAfter),
      codexSourceHeadUnchanged: operationResult?.codexSourceHeadUnchanged === true,
      codexSourceMutationDetected: operationResult?.codexSourceMutationDetected === true,
      codexGeneratedRuntimeMutationDetected: operationResult?.codexGeneratedRuntimeMutationDetected === true,
      codexEventCount: Number(operationResult?.codexEventCount || 0),
      pullRequestHead: safeTelemetrySha(requestedPullRequestHead),
      requestedPullRequestHead: safeTelemetrySha(requestedPullRequestHead),
      observedPullRequestHead: safeTelemetrySha(observedPullRequestHead),
      mergeCommitHead: safeTelemetrySha(operationResult?.mergeCommitHead),
      githubMainHead: safeTelemetrySha(operationResult?.githubMainHead),
      mergeCommitIncluded: operationResult?.mergeCommitIncluded === true,
      localHead: safeTelemetrySha(operationResult?.localHead),
      executionProvider: safeTelemetryText(operationResult?.executionProvider, 80),
      ...dispatchRoutingTelemetryProjection(operationResult),
      proofCompleted: operationResult?.proofCompleted === true,
      nativeProof: projectNativeBrowserProof(operationResult),
    rescueIslandBuild: projectRescueIslandBuild(operationResult),
    nativeBuild: receipt?.operation === STARFIELD_VR_NATIVE_BUILD_OPERATION
      ? projectStarfieldVrNativeBuildReceipt(operationResult?.nativeBuild, receipt?.expectedHead, receipt?.requestId) : null,
      sourceHead: safeTelemetrySha(operationResult?.sourceHead),
      branch: safeTelemetryBranch(operationResult?.branch),
      expectedHeadMatch: projectedExpectedHeadMatch(receipt, operationResult),
      ...controlPlaneCaretakerReceiptProjection(receipt, operationResult),
      ...controlPlaneCaretakerReadbackProjection(receipt, operationResult),
      ...sovereignCommanderRemoteProjection(operationResult, findStarfieldVrTelemetryReceiptSource(receipt?.result)),
      ...coreDaemonStatusReceiptProjection(receipt, operationResult),
      ...coreDaemonStatusReadbackProjection(receipt, operationResult),
      ...projectMaintenanceRecoveryReceiptV1(operationResult, receipt?.operation),
      ...projectMailboxRotationReceipt(operationResult, receipt?.operation),
      ...projectHistoricalTerminalAttestation(operationResult, receipt),
      ...projectFrontendVisibilityReceiptV1(operationResult, receipt?.operation, { expectedHead: receipt?.expectedHead }),
      ...forgeM2ResultProjection(receipt, operationResult),
      ...forgeDigestResolutionProjection(operationResult),
      ...postSyncVerificationProjection(receipt, operationResult),
      monitorCount: Number(operationResult?.monitorCount || 0),
      executedCount: Number(operationResult?.executedCount || 0),
      unaffectedMonitorCount: Number(operationResult?.unaffectedMonitorCount || 0),
      expectedFailureCount: Number(operationResult?.expectedFailureCount || 0),
      notificationBatchCount: Number(operationResult?.notificationBatchCount || 0),
      notificationCount: Number(operationResult?.notificationCount || 0),
      notificationSurface: safeTelemetryText(operationResult?.notificationSurface, 120),
      externalTaskSlotsRequired: Number(operationResult?.externalTaskSlotsRequired || 0),
      maxConcurrencyObserved: Number(operationResult?.maxConcurrencyObserved || 0),
      receiptCount: Number(operationResult?.receiptCount || 0),
      watchdogStartedThroughScheduledTask: operationResult?.watchdogStartedThroughScheduledTask === true,
      watchdogRecoveryRoute: safeTelemetryText(operationResult?.watchdogRecoveryRoute, 160),
      ...sovereignCommanderWatchdogProjection(operationResult, execution),
      initialHead: safeTelemetrySha(operationResult?.initialHead),
      recoveredHead: safeTelemetrySha(operationResult?.recoveredHead),
      initialPid: Number(operationResult?.initialPid || 0),
      recoveredPid: Number(operationResult?.recoveredPid || 0),
      workerKilled: operationResult?.workerKilled === true,
      workerKilledObserved: operationResult?.workerKilledObserved === true,
      supervisorDetectedWorkerDown: operationResult?.supervisorDetectedWorkerDown === true,
      supervisorRestartedWorker: operationResult?.supervisorRestartedWorker === true,
      workerRecovered: operationResult?.workerRecovered === true,
      workerFromMain: operationResult?.workerFromMain === true,
      proofWrittenToSharedWorkspace: operationResult?.proofWrittenToSharedWorkspace === true,
      publicationState: safeTelemetryText(operationResult?.publicationState, 120),
      visiblePowerShellRequired: operationResult?.visiblePowerShellRequired === true,
      proofRefs: safeProofRefs(operationResult?.proofRefs),
      workerTelemetry,
      ...conveyorProjection(operationResult),
      ...programmeAuthorityProjection(operationResult),
    }),
    arbitraryFilesystemAccess: false,
    arbitraryShellAllowed: false,
    destructiveGitAllowed: false,
    sourceMutationAllowed: false,
  });
}

function compactMeterStatusForCoreReceipt(value = {}, meterLimit = 24) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const meters = Array.isArray(value.meters)
    ? value.meters.slice(0, meterLimit).map((meter) => Object.freeze({
      meterId: safeTelemetryText(meter?.meterId, 120),
      provider: safeTelemetryText(meter?.provider, 120),
      trafficLight: safeTelemetryText(meter?.trafficLight, 10).toUpperCase(),
      remainingPercent: meter?.remainingPercent ?? null,
      availability: safeTelemetryText(meter?.availability, 80).toUpperCase(),
      observedAtUtc: safeTimestamp(meter?.observedAtUtc),
      naturalResetAtUtc: safeTimestamp(meter?.naturalResetAtUtc),
      blocker: safeTelemetryText(meter?.blocker, 120).toUpperCase(),
    }))
    : [];
  return Object.freeze({
    schemaVersion: safeTelemetryText(value.schemaVersion, 120),
    ok: value.ok === true,
    capturedAtUtc: safeTimestamp(value.capturedAtUtc),
    counts: value.counts && typeof value.counts === 'object' ? Object.freeze({
      total: Number(value.counts.total || 0),
      green: Number(value.counts.green || 0),
      amber: Number(value.counts.amber || 0),
      red: Number(value.counts.red || 0),
      grey: Number(value.counts.grey || 0),
    }) : null,
    meters: Object.freeze(meters),
    metersPublished: meters.length,
    metersTruncated: Array.isArray(value.meters) && value.meters.length > meters.length,
    readOnly: value.readOnly === true,
    secretMaterialIncluded: value.secretMaterialIncluded === true,
    unknownMeansGreen: value.unknownMeansGreen === true,
    finalVerdict: safeTelemetryText(value.finalVerdict, 100).toUpperCase(),
  });
}

function compactVisibilityHeadlineForCoreReceipt(value = {}) {
  const snapshot = safeVisibilitySnapshotReceiptProjection(value);
  if (!snapshot) return null;

  const services = snapshot?.observation?.services || {};
  const serviceHeadline = Object.freeze(Object.fromEntries(
    ['ui', 'backend', 'openclaw', 'sovereign-commander', 'ollama']
      .map((id) => [id, Object.freeze({
        reachable: services?.[id]?.reachable === true,
        ready: services?.[id]?.ready === true,
        httpStatus: Number.isInteger(Number(services?.[id]?.httpStatus))
          ? Number(services[id].httpStatus)
          : 0,
      })]),
  ));

  const controllers = snapshot?.controllers || null;
  const meters = snapshot?.meters || null;
  return Object.freeze({
    schemaVersion: 'stephanos.sovereign-visibility-headline.v1',
    capturedAtUtc: snapshot.capturedAtUtc,
    repository: snapshot.repository ? Object.freeze({
      available: snapshot.repository.available === true,
      head: snapshot.repository.head,
      branch: snapshot.repository.branch,
      dirty: snapshot.repository.dirty === true,
      changedEntryCount: snapshot.repository.changedEntryCount,
      remoteMainAvailable: snapshot.repository.remoteMainAvailable === true,
      remoteMainHead: snapshot.repository.remoteMainHead,
    }) : null,
    headSync: snapshot.headSync ? Object.freeze({
      canonicalMainHead: snapshot.headSync.canonicalMainHead,
      repositoryHead: snapshot.headSync.repositoryHead,
      runtimeHead: snapshot.headSync.runtimeHead,
      remoteMainAvailable: snapshot.headSync.remoteMainAvailable === true,
      exactHeadChainProven: snapshot.headSync.exactHeadChainProven === true,
      syncState: snapshot.headSync.syncState,
      trafficLight: snapshot.headSync.trafficLight,
      exactNextAction: snapshot.headSync.exactNextAction,
      unknownMeansGreen: false,
      finalVerdict: snapshot.headSync.finalVerdict,
    }) : null,
    services: serviceHeadline,
    core: snapshot.core ? Object.freeze({
      available: snapshot.core.available === true,
      daemonHealthy: snapshot.core.daemonHealthy === true,
      readiness: snapshot.core.readiness,
      wakeState: snapshot.core.wakeState,
      awake: snapshot.core.awake === true,
      repairRequired: snapshot.core.repairRequired === true,
      repairReason: snapshot.core.repairReason,
      controlPlaneFinalVerdict: snapshot.core.controlPlaneFinalVerdict,
      sourceHead: snapshot.core.sourceHead,
      heartbeatAgeSeconds: snapshot.core.heartbeatAgeSeconds,
      sovereignCommanderHealthy: snapshot.core.sovereignCommanderHealthy === true,
      backendHealthy: snapshot.core.backendHealthy === true,
      missionWorkerHealthy: snapshot.core.missionWorkerHealthy === true,
      gamingActive: snapshot.core.gamingActive === true,
    }) : null,
    selfHeal: snapshot.selfHeal ? Object.freeze({
      available: snapshot.selfHeal.available === true,
      outerBridgeRunCount: snapshot.selfHeal.outerBridgeRunCount,
      outerBridgeInFlight: snapshot.selfHeal.outerBridgeInFlight === true,
      outerBridgeLastPublicationOk: snapshot.selfHeal.outerBridgeLastPublicationOk === true,
      outerBridgeLastStage: snapshot.selfHeal.outerBridgeLastStage,
      outerBridgeLastBlocker: snapshot.selfHeal.outerBridgeLastBlocker,
      outerBridgeLastVerdict: snapshot.selfHeal.outerBridgeLastVerdict,
      dependencySelfHealEnabled: snapshot.selfHeal.dependencySelfHealEnabled === true,
      dependencySelfHealLastAttemptAtUtc: snapshot.selfHeal.dependencySelfHealLastAttemptAtUtc,
      dependencySelfHealAttemptCount: snapshot.selfHeal.dependencySelfHealAttemptCount,
      dependencySelfHealLastVerdict: snapshot.selfHeal.dependencySelfHealLastVerdict,
      dependencySelfHealLastBlocker: snapshot.selfHeal.dependencySelfHealLastBlocker,
      octopusSelfHealEnabled: snapshot.selfHeal.octopusSelfHealEnabled === true,
      octopusSelfHealLastAttemptAtUtc: snapshot.selfHeal.octopusSelfHealLastAttemptAtUtc,
      octopusSelfHealAttemptCount: snapshot.selfHeal.octopusSelfHealAttemptCount,
      octopusSelfHealLastVerdict: snapshot.selfHeal.octopusSelfHealLastVerdict,
      octopusSelfHealLastBlocker: snapshot.selfHeal.octopusSelfHealLastBlocker,
      flywheelCycleRunning: snapshot.selfHeal.flywheelCycleRunning === true,
      flywheelLastCycleFinishedAtUtc: snapshot.selfHeal.flywheelLastCycleFinishedAtUtc,
      flywheelLastStatus: snapshot.selfHeal.flywheelLastStatus,
      flywheelLastAction: snapshot.selfHeal.flywheelLastAction,
      flywheelLastBlockerCount: snapshot.selfHeal.flywheelLastBlockerCount,
    }) : null,
    controllers: controllers ? Object.freeze({
      capturedAtUtc: controllers.capturedAtUtc,
      physical: controllers.physical ? Object.freeze({
        expected: controllers.physical.expected,
        building: controllers.physical.building,
        amber: controllers.physical.amber,
        red: controllers.physical.red,
        unknown: controllers.physical.unknown,
        allCurrent: controllers.physical.allCurrent === true,
        allObservedEnabled: controllers.physical.allObservedEnabled === true,
        finalVerdict: controllers.physical.finalVerdict,
      }) : null,
      logical: controllers.logical ? Object.freeze({
        current: controllers.logical.current === true,
        valid: controllers.logical.valid === true,
        total: controllers.logical.total,
        active: controllers.logical.active,
        tracking: controllers.logical.tracking,
        parked: controllers.logical.parked,
        selectedForAdmission: controllers.logical.selectedForAdmission,
        finalVerdict: controllers.logical.finalVerdict,
      }) : null,
      lanes: controllers.lanes ? Object.freeze({
        targetMaterialLanes: controllers.lanes.targetMaterialLanes,
        activeMaterialLaneCount: controllers.lanes.activeMaterialLaneCount,
        occupancyPercent: controllers.lanes.occupancyPercent,
        freeTargetLaneSlots: controllers.lanes.freeTargetLaneSlots,
        runnableBacklogCount: controllers.lanes.runnableBacklogCount,
        reportedSafeEligibleWorkMax: controllers.lanes.reportedSafeEligibleWorkMax,
        refillHealth: controllers.lanes.refillHealth,
        refillState: controllers.lanes.refillState,
      }) : null,
      finalVerdict: controllers.finalVerdict,
    }) : null,
    meters: meters ? Object.freeze({
      capturedAtUtc: meters.capturedAtUtc,
      counts: meters.counts,
      finalVerdict: meters.finalVerdict,
    }) : null,
    outerBridge: snapshot.outerBridge,
    relay: snapshot.relay ? Object.freeze({
      available: snapshot.relay.available === true,
      daemonHealthy: snapshot.relay.daemonHealthy === true,
      carrierHealthy: snapshot.relay.carrierHealthy === true,
      deliveryState: snapshot.relay.deliveryState,
      adaptivePollMode: snapshot.relay.adaptivePollMode,
      nextPollMs: snapshot.relay.nextPollMs,
      heartbeatAtUtc: snapshot.relay.heartbeatAtUtc,
      heartbeatAgeSeconds: snapshot.relay.heartbeatAgeSeconds,
      carrierConsecutiveFailures: snapshot.relay.carrierConsecutiveFailures,
      blocker: snapshot.relay.blocker,
      finalVerdict: snapshot.relay.finalVerdict,
    }) : null,
    health: snapshot.health,
    readOnly: true,
    remoteCommanderRequired: false,
    unknownMeansGreen: false,
    finalVerdict: snapshot.finalVerdict,
  });
}

// Even when an oversized 59-lane Programme Authority packet is reduced to a
// compact GitHub receipt, retain the *actual blocker codes* and controlling
// readiness edges. No raw diagnostics, local paths, goals, or credentials.
function compactProgrammeAuthorityForCoreReceipt(receipt, inner) {
  if (receipt?.operation !== 'READ_PROGRAMME_AUTHORITY_STATUS') return {};
  const token = (value, max = 120) => {
    const safe = safeTelemetryText(value, max).toUpperCase();
    return /^[A-Z0-9][A-Z0-9._:-]{0,119}$/.test(safe) ? safe : '';
  };
  const blockers = (Array.isArray(inner?.programmeBlockers) ? inner.programmeBlockers : [])
    .map((item) => token(item))
    .filter(Boolean).slice(0, 16);
  const sources = (value) => token(value);
  // The native publisher is independently signed and verified upstream. Keep
  // that bounded evidence through the final 9 KiB public receipt, but never
  // turn missing/mismatched proof into a green capacity claim.
  const nativeSourceHead = safeTelemetrySha(inner?.nativeCapacitySourceHead);
  const nativeReceiptId = safeTelemetryId(inner?.nativeCapacityReceiptId);
  const candidateModel = safeTelemetryText(inner?.nativeCapacityModel, 120);
  const nativeModel = /^[a-z0-9][a-z0-9._:-]{0,119}$/i.test(candidateModel)
    ? candidateModel : '';
  const nativeVerified = inner?.nativeCapacityVerified === true
    && Boolean(nativeSourceHead)
    && nativeSourceHead === safeTelemetrySha(receipt?.expectedHead)
    && Boolean(nativeReceiptId)
    && Boolean(nativeModel);
  return Object.freeze({
    programmeStatus: token(inner?.programmeStatus, 80),
    programmeFinalVerdict: token(inner?.programmeFinalVerdict),
    programmeBlockers: Object.freeze(blockers),
    elasticLeaseId: safeTelemetryId(inner?.elasticLeaseId),
    elasticLeaseRevision: safeOptionalNonNegativeInteger(inner?.elasticLeaseRevision),
    elasticBindingValid: inner?.elasticBindingValid === true,
    elasticBindingBlocker: token(inner?.elasticBindingBlocker),
    elasticOriginalMissionUnique: inner?.elasticOriginalMissionUnique === true,
    elasticObservedMissionRevision: safeOptionalNonNegativeInteger(inner?.elasticObservedMissionRevision),
    elasticObservedMissionPhase: token(inner?.elasticObservedMissionPhase),
    elasticObservedDispatchStatus: token(inner?.elasticObservedDispatchStatus),
    schedulerFailClosed: inner?.schedulerFailClosed === true,
    schedulerProgrammeStatus: token(inner?.schedulerProgrammeStatus),
    schedulerDecisionStatus: token(inner?.schedulerDecisionStatus),
    schedulerSelectedIssue: safeGoalIssue(inner?.schedulerSelectedIssue),
    elasticCapacityStatus: token(inner?.elasticCapacityStatus),
    nativeCapacityVerified: nativeVerified,
    nativeCapacityReason: token(inner?.nativeCapacityReason),
    nativeCapacityModel: nativeVerified ? nativeModel : '',
    nativeCapacitySourceHead: nativeVerified ? nativeSourceHead : '',
    nativeCapacityReceiptId: nativeVerified ? nativeReceiptId : '',
    nativePublisherDiagnosticOnly: inner?.nativePublisherDiagnosticOnly === true,
    nativePublisherObservedHead: safeTelemetrySha(inner?.nativePublisherObservedHead),
    nativePublisherHeadMatchesExpected: inner?.nativePublisherHeadMatchesExpected === true,
    nativePublisherDiagnosticReason: token(inner?.nativePublisherDiagnosticReason, 120),
    nativePublisherDiagnosticBinding: token(inner?.nativePublisherDiagnosticBinding, 45),
    elasticDesiredWidth: safeNonNegativeNumber(inner?.elasticDesiredWidth),
    elasticRemainingAdmissionSlots: safeNonNegativeNumber(inner?.elasticRemainingAdmissionSlots),
    controllerValid: inner?.controllerValid === true,
    controllerFresh: inner?.controllerFresh === true,
    workerValid: inner?.workerValid === true,
    workerFresh: inner?.workerFresh === true,
    criticalBacklogDecision: safeConveyorDecision(inner?.criticalBacklogDecision),
    sourceReadRepositoryHead: sources(inner?.sourceReadRepositoryHead),
    sourceReadControllerHeartbeat: sources(inner?.sourceReadControllerHeartbeat),
    sourceReadWorkerHeartbeat: sources(inner?.sourceReadWorkerHeartbeat),
    sourceReadGithubGoalEstate: sources(inner?.sourceReadGithubGoalEstate),
    originalProgrammeLaneListOmitted: true,
  });
}

// The normal READ receipt serializer can exceed the 9 KiB public bound. Keep
// the selected Starfield build's own validated request/head and both typed
// proof surfaces through the core fallback, without retaining raw logs or
// borrowing the later READ command's source identity.
function compactStarfieldNativeReadbackReceipt(compactReceipt, inner) {
  if (compactReceipt?.operation !== 'READ_MAILBOX_RECEIPT') return null;
  const original = inner?.receipt;
  if (!original || original.operation !== STARFIELD_VR_NATIVE_BUILD_OPERATION
    || original.schemaVersion !== 'stephanos.battle-bridge-github-command-receipt.v1'
    || !projectMailboxReceiptRequestId(original.requestId)
    || original.requestId !== inner?.targetRequestId
    || !/^[a-f0-9]{40}$/.test(original.expectedHead || '')
    || !['DONE', 'BLOCKED'].includes(original.state)
    || original.execution?.operation !== original.operation
    || original.execution?.requestId !== original.requestId) return null;
  const fromInner = projectStarfieldVrNativeBuildReceipt(
    original.operationResult?.nativeBuild, original.expectedHead, original.requestId);
  const fromTop = projectStarfieldVrNativeBuildReceipt(
    original.nativeBuild, original.expectedHead, original.requestId);
  if (!fromInner || !fromTop || JSON.stringify(fromInner) !== JSON.stringify(fromTop)) return null;
  return Object.freeze({
    schemaVersion: original.schemaVersion, requestId: original.requestId,
    operation: original.operation, state: original.state, expectedHead: original.expectedHead,
    execution: Object.freeze({ ok: original.execution?.ok !== false,
      verdict: safeTelemetryText(original.execution?.verdict, 120).toUpperCase(),
      operation: original.operation, requestId: original.requestId }),
    nativeBuild: fromInner,
    operationResult: Object.freeze({
      ok: original.operationResult?.ok !== false,
      finalVerdict: safeTelemetryText(original.operationResult?.finalVerdict, 160).toUpperCase(),
      launchAllowed: false, nativeBuild: fromInner,
    }),
  });
}

function buildCoreGitHubReceiptProjection(compactReceipt, fullBytes, meterLimit = 24, fleetHeldLimit = 8) {
  const inner = compactReceipt?.result?.result || {};
  const starfieldNativeReadback = compactStarfieldNativeReadbackReceipt(compactReceipt, inner);
  // Preserve only the existing typed owner failure, including its unknown exit,
  // when byte-budget compaction removes optional diagnostics. This is no grant
  // or fleet completion proof; command identities and native output stay private.
  const fleetOwnerFailure = inner.remoteAction === FLEET_SUPERVISOR_ACTION && inner.ok === false
    && inner.processId === FLEET_SUPERVISOR_ACTION && inner.maintenanceStatus === null
    && inner.publicReceiptSafe === true && inner.secretMaterialReturned === false
    && [SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER, 'SOVEREIGN_MAINTENANCE_OWNER_BUSY',
      'SOVEREIGN_MAINTENANCE_OWNER_UNAVAILABLE'].includes(inner.executionBlocker)
    && ['', 'ETIMEDOUT', 'ABORT_ERR'].includes(inner.errorCode)
    ? { processId: FLEET_SUPERVISOR_ACTION, errorCode: inner.errorCode,
      executionBlocker: inner.executionBlocker } : null;
  return Object.freeze({
    schemaVersion: compactReceipt.schemaVersion,
    requestId: compactReceipt.requestId,
    operation: compactReceipt.operation,
    repository: compactReceipt.repository,
    issueNumber: compactReceipt.issueNumber,
    branch: compactReceipt.branch,
    state: compactReceipt.state,
    acceptedAt: compactReceipt.acceptedAt,
    heartbeatAt: compactReceipt.heartbeatAt,
    completedAt: compactReceipt.completedAt,
    expectedHead: compactReceipt.expectedHead,
    processSourceHead: compactReceipt.processSourceHead,
    blocker: compactReceipt.blocker,
    proofRefs: Array.isArray(compactReceipt.proofRefs) ? compactReceipt.proofRefs.slice(0, 4) : [],
    result: Object.freeze({
      ok: compactReceipt?.result?.ok !== false,
      verdict: compactReceipt?.result?.verdict || '',
      operation: compactReceipt?.result?.operation || compactReceipt.operation,
      requestId: compactReceipt?.result?.requestId || compactReceipt.requestId,
      result: Object.freeze({
        ok: inner?.ok !== false,
        ...projectMaintenanceRecoveryReceiptV1(inner?.maintenanceRecovery, compactReceipt.operation),
        ...projectMailboxRotationReceipt(inner, compactReceipt.operation),
        ...projectHistoricalTerminalAttestation(inner, compactReceipt),
        ...projectFrontendVisibilityReceiptV1(inner?.frontendVisibility, compactReceipt.operation,
          { expectedHead: compactReceipt.expectedHead, expectedDistFingerprint: inner?.expectedDistFingerprint }),
        blocker: inner?.blocker || '',
        finalVerdict: inner?.finalVerdict || '',
        expectedHead: inner?.expectedHead || compactReceipt.expectedHead,
        sourceHead: inner?.sourceHead || '',
        branch: inner?.branch || compactReceipt.branch,
        expectedHeadMatch: inner?.expectedHeadMatch ?? null,
        ...controlPlaneCaretakerReceiptProjection(compactReceipt, inner),
        ...controlPlaneCaretakerReadbackProjection(compactReceipt, inner),
        ...coreDaemonStatusReceiptProjection(compactReceipt, inner),
        ...coreDaemonStatusReadbackProjection(compactReceipt, inner),
        remoteAction: inner?.remoteAction || '',
        ...(inner?.remoteAction === SPATIAL_PREPARE_ACTION
          && projectSpatialPreparationReceiptV1(inner.spatialPreparation, inner.sourceHead)
          ? { spatialPreparation: projectSpatialPreparationReceiptV1(inner.spatialPreparation, inner.sourceHead) } : {}),
        remotePlan: Array.isArray(inner?.remotePlan) ? inner.remotePlan.slice(0, 3) : [],
        ...projectCanonicalGitWorktreeConfigEvidence(inner),
        ...(fleetOwnerFailure ? {
          ...fleetOwnerFailure,
          remotePlan: Array.isArray(inner?.remotePlan) ? inner.remotePlan.slice(0, 6) : [],
        } : {}),
        ...(inner?.remoteAction === FLEET_SUPERVISOR_ACTION && inner?.fleetSupervisor
          ? { fleetSupervisor: compactFleetSupervisorReceiptV1(inner.fleetSupervisor, fleetHeldLimit) } : {}),
        ...(Array.isArray(inner?.completedSteps)
          && inner.completedSteps.some(step => step?.remoteAction === FLEET_SUPERVISOR_ACTION) ? {
            remotePlan: Array.isArray(inner?.remotePlan) ? inner.remotePlan.slice(0, 6) : [],
            completedSteps: inner.completedSteps.slice(0, 6).map(step => Object.freeze({
              stepIndex: step.stepIndex, remoteAction: step.remoteAction,
              proofHash: step.proofHash, processId: step.processId,
              status: step.status, errorCode: step.errorCode,
              ...(step.remoteAction === FLEET_SUPERVISOR_ACTION && step.fleetSupervisor
                ? { fleetSupervisor: compactFleetSupervisorReceiptV1(step.fleetSupervisor, fleetHeldLimit) } : {}),
            })),
          } : {}),
        stepCount: inner?.stepCount ?? null,
        proofHash: inner?.proofHash || '',
        planProofHash: inner?.planProofHash || '',
        maintenanceStatus: inner?.maintenanceStatus ?? null,
        meterStatus: compactMeterStatusForCoreReceipt(inner?.meterStatus, meterLimit),
        visibilityHeadline: compactVisibilityHeadlineForCoreReceipt(inner?.visibilitySnapshot),
        nativeBuild: compactReceipt?.operation === STARFIELD_VR_NATIVE_BUILD_OPERATION
          ? projectStarfieldVrNativeBuildReceipt(inner?.nativeBuild, compactReceipt?.expectedHead, compactReceipt?.requestId) : null,
        ...(starfieldNativeReadback ? { targetRequestId: starfieldNativeReadback.requestId,
          receipt: starfieldNativeReadback } : {}),
        starfieldVrTelemetry: inner?.starfieldVrTelemetry ?? null,
        cpuPressure: inner?.cpuPressure ?? null,
        uiHealthSnapshot: inner?.uiHealthSnapshot ?? null,
        starfieldVrTelemetryArchive: inner?.starfieldVrTelemetryArchive ?? null,
        // inner was built by sovereignCommanderRemoteProjection above, not from raw input.
        rescueIslandBoundary: inner?.rescueIslandBoundary ?? null,
        originalSourceCustodyCensus: inner?.originalSourceCustodyCensus ?? null,
        originalSourceCustodyProjectionDiagnostic: inner?.originalSourceCustodyProjectionDiagnostic ?? null,
        witnessReadiness: inner?.witnessReadiness ?? null,
        ...originalR7WitnessReadinessGuardProjection(inner),
        publicReceiptSafe: inner?.publicReceiptSafe ?? null,
        secretMaterialReturned: inner?.secretMaterialReturned ?? null,
        ...compactProgrammeAuthorityForCoreReceipt(compactReceipt, inner),
        githubProjectionTruncated: true,
        originalBytes: fullBytes,
      }),
    }),
    arbitraryShellAllowed: false,
    destructiveGitAllowed: false,
    liveOpenClawUpdateAllowed: false,
    githubProjectionTruncated: true,
  });
}

export function serializeBoundedReceiptJson(receipt, maxBytes = MAX_GITHUB_RECEIPT_JSON_BYTES) {
  const fullJson = JSON.stringify(receipt, null, 2);
  const fullBytes = Buffer.byteLength(fullJson, 'utf8');
  const { execution, operationResult } = mailboxReceiptResultParts(receipt);
  const projectReadinessBlocker = starfieldVrReadinessBlockerProjector(receipt, execution);
  const { requested: requestedPullRequestHead, observed: observedPullRequestHead } = projectedPullRequestHeads(receipt, operationResult);
  const compactReceipt = {
    schemaVersion: safeTelemetryText(receipt?.schemaVersion, 120),
    requestId: projectMailboxReceiptRequestId(receipt?.requestId),
    operation: safeTelemetryText(receipt?.operation, 120),
    repository: safeTelemetryText(receipt?.repository, 180),
    issueNumber: Number(receipt?.issueNumber || 0),
    branch: safeTelemetryBranch(receipt?.operation === 'REPAIR_BATTLE_BRIDGE_CONTROL_PLANE'
      && !Object.prototype.hasOwnProperty.call(receipt, 'branch') ? operationResult.branch : receipt?.branch),
    state: safeTelemetryText(receipt?.state, 80).toUpperCase(),
    acceptedAt: safeTelemetryText(receipt?.acceptedAt, 80),
    heartbeatAt: safeTelemetryText(receipt?.heartbeatAt, 80),
    completedAt: safeTelemetryText(receipt?.completedAt, 80),
    expectedHead: projectedReceiptExpectedHead(receipt, operationResult),
    processSourceHead: safeTelemetrySha(receipt?.processSourceHead),
    missionId: safeConveyorId(receipt?.missionId || operationResult?.missionId),
    commandId: safeTelemetryId(receipt?.commandId || operationResult?.commandId),
    currentPhase: safeConveyorId(operationResult?.currentPhase),
    duplicate: operationResult?.duplicate === true,
    ...forgeM2HeaderProjection(receipt, operationResult),
    prNumber: safeNonNegativeNumber(receipt?.prNumber || operationResult?.prNumber),
    proofScenario: safeTelemetryText(receipt?.proofScenario || operationResult?.proofScenario, 160),
    proofTarget: safeTelemetryText(receipt?.proofTarget || operationResult?.proofTarget, 80),
    taskId: safeTelemetryId(receipt?.taskId || operationResult?.taskId),
    ...providerExecutionTruthProjection(operationResult),
    pullRequestHead: safeTelemetrySha(requestedPullRequestHead),
    requestedPullRequestHead: safeTelemetrySha(requestedPullRequestHead),
    observedPullRequestHead: safeTelemetrySha(observedPullRequestHead),
    mergeCommitHead: safeTelemetrySha(operationResult?.mergeCommitHead),
    githubMainHead: safeTelemetrySha(operationResult?.githubMainHead),
    mergeCommitIncluded: operationResult?.mergeCommitIncluded === true,
    localHead: safeTelemetrySha(operationResult?.localHead),
    executionProvider: safeTelemetryText(operationResult?.executionProvider, 80),
    proofCompleted: operationResult?.proofCompleted === true,
    nativeProof: projectNativeBrowserProof(operationResult),
    rescueIslandBuild: projectRescueIslandBuild(operationResult),
    nativeBuild: receipt?.operation === STARFIELD_VR_NATIVE_BUILD_OPERATION
      ? projectStarfieldVrNativeBuildReceipt(operationResult?.nativeBuild, receipt?.expectedHead, receipt?.requestId) : null,
    blocker: safeTelemetryText(receipt?.blocker || operationResult?.blocker, 240),
    proofRefs: safeProofRefs(receipt?.proofRefs),
    result: {
      ok: execution?.ok !== false,
      verdict: safeTelemetryText(execution?.verdict, 120).toUpperCase(),
      operation: safeTelemetryText(execution?.operation || receipt?.operation, 120),
      requestId: projectMailboxReceiptRequestId(receipt?.requestId),
      result: {
        ok: operationResult?.ok !== false,
        blocker: safeTelemetryText(operationResult?.blocker, 240),
        finalVerdict: safeTelemetryText(operationResult?.finalVerdict, 160).toUpperCase(),
        launchReady: safeBoolean(operationResult?.launchReady),
        launchAllowed: safeBoolean(operationResult?.launchAllowed),
        providerMutationAllowed: safeBoolean(operationResult?.providerMutationAllowed),
        selectedProvider: safeTelemetryText(operationResult?.selectedProvider, 120),
        providerReadiness: safeStarfieldVrProviderReadinessProjection(operationResult?.providerReadiness, projectReadinessBlocker),
        blockers: Array.isArray(operationResult?.blockers)
          ? operationResult.blockers.map(projectReadinessBlocker).filter(Boolean).slice(0, 30)
          : [],
        warnings: Array.isArray(operationResult?.warnings)
          ? operationResult.warnings.map((item) => safeTelemetryText(item, 200)).filter(Boolean).slice(0, 30)
          : [],
        receiptWritten: safeBoolean(operationResult?.receiptWritten),
        expectedHead: safeTelemetrySha(receipt?.expectedHead || operationResult?.expectedHead),
        missionId: safeConveyorId(receipt?.missionId || operationResult?.missionId),
        commandId: safeTelemetryId(receipt?.commandId || operationResult?.commandId),
        currentPhase: safeConveyorId(operationResult?.currentPhase),
        duplicate: operationResult?.duplicate === true,
        prNumber: safeNonNegativeNumber(receipt?.prNumber || operationResult?.prNumber),
        proofScenario: safeTelemetryText(receipt?.proofScenario || operationResult?.proofScenario, 160),
        proofTarget: safeTelemetryText(receipt?.proofTarget || operationResult?.proofTarget, 80),
        taskId: safeTelemetryId(receipt?.taskId || operationResult?.taskId),
        ...providerExecutionTruthProjection(operationResult),
        codexTaskStatus: safeTelemetryText(operationResult?.codexTaskStatus, 80).toUpperCase(),
        codexResultVerdict: safeTelemetryText(operationResult?.codexResultVerdict, 80).toUpperCase(),
        codexLastMessage: safeTelemetryText(operationResult?.codexLastMessage, 4000),
        codexNextOperatorAction: safeTelemetryText(operationResult?.codexNextOperatorAction, 1200),
        codexSourceHeadBefore: safeTelemetrySha(operationResult?.codexSourceHeadBefore),
        codexSourceHeadAfter: safeTelemetrySha(operationResult?.codexSourceHeadAfter),
        codexSourceHeadUnchanged: operationResult?.codexSourceHeadUnchanged === true,
        codexSourceMutationDetected: operationResult?.codexSourceMutationDetected === true,
        codexGeneratedRuntimeMutationDetected: operationResult?.codexGeneratedRuntimeMutationDetected === true,
        codexEventCount: Number(operationResult?.codexEventCount || 0),
        pullRequestHead: safeTelemetrySha(requestedPullRequestHead),
        requestedPullRequestHead: safeTelemetrySha(requestedPullRequestHead),
        observedPullRequestHead: safeTelemetrySha(observedPullRequestHead),
        mergeCommitHead: safeTelemetrySha(operationResult?.mergeCommitHead),
        githubMainHead: safeTelemetrySha(operationResult?.githubMainHead),
        mergeCommitIncluded: operationResult?.mergeCommitIncluded === true,
        localHead: safeTelemetrySha(operationResult?.localHead),
        executionProvider: safeTelemetryText(operationResult?.executionProvider, 80),
        proofCompleted: operationResult?.proofCompleted === true,
        nativeProof: projectNativeBrowserProof(operationResult),
    rescueIslandBuild: projectRescueIslandBuild(operationResult),
    nativeBuild: receipt?.operation === STARFIELD_VR_NATIVE_BUILD_OPERATION
      ? projectStarfieldVrNativeBuildReceipt(operationResult?.nativeBuild, receipt?.expectedHead, receipt?.requestId) : null,
        sourceHead: safeTelemetrySha(operationResult?.sourceHead),
        branch: safeTelemetryBranch(operationResult?.branch),
        expectedHeadMatch: projectedExpectedHeadMatch(receipt, operationResult),
        ...controlPlaneCaretakerReceiptProjection(receipt, operationResult),
        ...sovereignCommanderRemoteProjection(operationResult, findStarfieldVrTelemetryReceiptSource(receipt?.result)),
        ...coreDaemonStatusReceiptProjection(receipt, operationResult),
      ...projectMaintenanceRecoveryReceiptV1(operationResult, receipt?.operation),
      ...projectFrontendVisibilityReceiptV1(operationResult, receipt?.operation, { expectedHead: receipt?.expectedHead }),
      ...projectMailboxRotationReceipt(operationResult, receipt?.operation),
      ...projectHistoricalTerminalAttestation(operationResult, receipt),
        ...forgeM2ResultProjection(receipt, operationResult),
        ...forgeDigestResolutionProjection(operationResult),
        ...postSyncVerificationProjection(receipt, operationResult),
        monitorCount: Number(operationResult?.monitorCount || 0),
        executedCount: Number(operationResult?.executedCount || 0),
        unaffectedMonitorCount: Number(operationResult?.unaffectedMonitorCount || 0),
        expectedFailureCount: Number(operationResult?.expectedFailureCount || 0),
        notificationBatchCount: Number(operationResult?.notificationBatchCount || 0),
        notificationCount: Number(operationResult?.notificationCount || 0),
        notificationSurface: safeTelemetryText(operationResult?.notificationSurface, 120),
        externalTaskSlotsRequired: Number(operationResult?.externalTaskSlotsRequired || 0),
        maxConcurrencyObserved: Number(operationResult?.maxConcurrencyObserved || 0),
        receiptCount: Number(operationResult?.receiptCount || 0),
        ...sovereignCommanderWatchdogProjection(operationResult, execution),
        targetRequestId: safeTelemetryId(operationResult?.targetRequestId),
        receipt: operationResult?.receipt ? createSanitizedMailboxReceiptProjection(operationResult.receipt) : null,
        ...controlPlaneCaretakerReadbackProjection(receipt, operationResult),
        ...coreDaemonStatusReadbackProjection(receipt, operationResult),
        initialPid: Number(operationResult?.initialPid || 0),
        recoveredPid: Number(operationResult?.recoveredPid || 0),
        workerKilledObserved: operationResult?.workerKilledObserved === true,
        supervisorDetectedWorkerDown: operationResult?.supervisorDetectedWorkerDown === true,
        supervisorRestartedWorker: operationResult?.supervisorRestartedWorker === true,
        workerRecovered: operationResult?.workerRecovered === true,
        workerFromMain: operationResult?.workerFromMain === true,
        proofWrittenToSharedWorkspace: operationResult?.proofWrittenToSharedWorkspace === true,
        visiblePowerShellRequired: operationResult?.visiblePowerShellRequired === true,
        proofRefs: safeProofRefs(operationResult?.proofRefs),
        workerTelemetry: projectWorkerTelemetry(operationResult?.workerTelemetry),
        ...conveyorProjection(operationResult),
        ...programmeAuthorityProjection(operationResult),
        githubProjectionTruncated: fullBytes > maxBytes,
        originalBytes: fullBytes,
      },
    },
    arbitraryShellAllowed: false,
    destructiveGitAllowed: false,
    liveOpenClawUpdateAllowed: false,
    githubProjectionTruncated: fullBytes > maxBytes,
  };
  const compactJson = JSON.stringify(compactReceipt, null, 2);
  if (Buffer.byteLength(compactJson, 'utf8') <= maxBytes) return compactJson;

  const denseCompactJson = JSON.stringify(compactReceipt);
  if (Buffer.byteLength(denseCompactJson, 'utf8') <= maxBytes) return denseCompactJson;

  for (const [meterLimit, fleetHeldLimit] of [[24, 8], [12, 4], [6, 1], [0, 0]]) {
    const coreReceipt = buildCoreGitHubReceiptProjection(compactReceipt, fullBytes, meterLimit, fleetHeldLimit);
    const coreJson = JSON.stringify(coreReceipt);
    if (Buffer.byteLength(coreJson, 'utf8') <= maxBytes) return coreJson;
  }
  throw new Error(`GITHUB_RECEIPT_CORE_PROJECTION_TOO_LARGE:${fullBytes}:${maxBytes}`);
}

function loadState() {
  return readJsonObject(statePath, { allowMissing: true,
    missingValue: { consumedRequestIds: [], acceptedRequestIds: [], pendingReceiptPublications: [] } });
}

function saveState(state) {
  mkdirSync(mailboxStateRoot, { recursive: true });
  atomicWriteJson(statePath, state);
}

export function checkpointTerminalMailboxReceipt(state, receipt, {
  persist = saveState,
} = {}) {
  if (!state || typeof state !== 'object' || !receipt || !['DONE', 'BLOCKED'].includes(receipt.state)
    || !projectMailboxReceiptRequestId(receipt.requestId) || typeof persist !== 'function') {
    throw new Error('MAILBOX_TERMINAL_CHECKPOINT_INVALID');
  }
  state.consumedRequestIds = [...new Set([
    ...(Array.isArray(state.consumedRequestIds) ? state.consumedRequestIds : []),
    receipt.requestId,
  ])];
  state.acceptedRequestIds = (Array.isArray(state.acceptedRequestIds) ? state.acceptedRequestIds : [])
    .filter((requestId) => requestId !== receipt.requestId);
  state.lastReceipt = JSON.parse(serializeBoundedReceiptJson(receipt, MAX_LOCAL_RECEIPT_BYTES));
  persist(state);
  return state;
}

export function checkpointAcceptedMailboxReceipt(state, receipt, {
  persist = saveState,
} = {}) {
  if (!state || typeof state !== 'object' || !receipt || receipt.state !== 'ACCEPTED'
    || !projectMailboxReceiptRequestId(receipt.requestId) || typeof persist !== 'function') {
    throw new Error('MAILBOX_ACCEPTED_CHECKPOINT_INVALID');
  }
  state.acceptedRequestIds = [...new Set([
    ...(Array.isArray(state.acceptedRequestIds) ? state.acceptedRequestIds : []),
    receipt.requestId,
  ])];
  state.lastAcceptedReceipt = JSON.parse(serializeBoundedReceiptJson(receipt, MAX_LOCAL_RECEIPT_BYTES));
  persist(state);
  return state;
}

export function renewAcceptedMailboxReceiptHeartbeat(state, receipt, heartbeatAt, {
  persist = saveState,
  writeReceiptFn = writeReceipt,
} = {}) {
  const timestampMs = Date.parse(String(heartbeatAt || ''));
  if (!state || typeof state !== 'object' || !receipt || receipt.state !== 'ACCEPTED'
    || !projectMailboxReceiptRequestId(receipt.requestId)
    || !Number.isFinite(timestampMs) || typeof persist !== 'function' || typeof writeReceiptFn !== 'function') {
    throw new Error('MAILBOX_ACCEPTED_HEARTBEAT_RENEWAL_INVALID');
  }
  const renewed = Object.freeze({
    ...receipt,
    heartbeatAt: new Date(timestampMs).toISOString(),
  });
  const receiptLocation = writeReceiptFn(renewed);
  checkpointAcceptedMailboxReceipt(state, renewed, { persist });
  return Object.freeze({ receipt: renewed, receiptLocation });
}

export function buildRejectedMailboxTerminalReceipt(rejection, completedAt) {
  if (!rejection?.command || !projectMailboxReceiptRequestId(rejection.command.requestId)
    || !isTerminalizableOwnerCommandBlocker(rejection.blocker)
    || !Number.isFinite(Date.parse(String(completedAt || '')))) {
    throw new Error('MAILBOX_REJECTION_RECEIPT_INVALID');
  }
  const timestamp = new Date(completedAt).toISOString();
  return buildBattleBridgeGitHubCommandReceipt({
    command: rejection.command,
    state: 'BLOCKED',
    acceptedAt: '',
    heartbeatAt: timestamp,
    completedAt: timestamp,
    blocker: rejection.blocker,
    proofRefs: [rejection.commentUrl].filter(Boolean),
    result: Object.freeze({
      ok: false,
      verdict: 'COMMAND_VALIDATION_BLOCKED',
      blocker: rejection.blocker,
      finalVerdict: 'COMMAND_REJECTED_BEFORE_ACCEPTANCE',
      requestId: rejection.command.requestId,
      operation: rejection.command.operation,
      expectedHead: rejection.command.expectedHead || '',
    }),
  });
}

function receiptPublicationId(receipt = {}) {
  return [receipt.requestId, receipt.state, receipt.completedAt || receipt.acceptedAt || 'unknown'].join(':');
}

export function checkpointMailboxReceiptPublication(state, receipt, publication, {
  persist = saveState,
} = {}) {
  if (!state || typeof state !== 'object' || !receipt || typeof persist !== 'function') {
    throw new Error('MAILBOX_RECEIPT_PUBLICATION_CHECKPOINT_INVALID');
  }
  if (!projectMailboxReceiptRequestId(receipt.requestId)) {
    throw new Error('MAILBOX_RECEIPT_PUBLICATION_IDENTITY_UNSAFE');
  }
  const publicationId = receiptPublicationId(receipt);
  const pending = (Array.isArray(state.pendingReceiptPublications) ? state.pendingReceiptPublications : [])
    .filter((entry) => entry?.publicationId !== publicationId)
    .filter((entry) => !(receipt.state !== 'ACCEPTED'
      && entry?.receipt?.requestId === receipt.requestId
      && entry?.receipt?.state === 'ACCEPTED'));
  if (publication?.ok !== true) {
    pending.push(Object.freeze({
      publicationId,
      receipt: JSON.parse(serializeBoundedReceiptJson(receipt, MAX_LOCAL_RECEIPT_BYTES)),
    }));
  }
  // The segmented outer guard is the durable capacity boundary. Truncating here
  // would silently discard authority-bearing terminal receipts during an outage.
  state.pendingReceiptPublications = pending;
  persist(state);
  return publication;
}

export function flushMailboxReceiptPublicationOutbox(state, {
  publish = postReceipt,
  persist = saveState,
} = {}) {
  if (!state || typeof state !== 'object' || typeof publish !== 'function' || typeof persist !== 'function') {
    throw new Error('MAILBOX_RECEIPT_OUTBOX_INVALID');
  }
  const pending = Array.isArray(state.pendingReceiptPublications) ? state.pendingReceiptPublications : [];
  if (pending.some((entry) => !projectMailboxReceiptRequestId(entry?.receipt?.requestId))) {
    throw new Error('MAILBOX_PENDING_RECEIPT_IDENTITY_UNSAFE');
  }
  const retained = [];
  let attemptedCount = 0;
  let publishedCount = 0;
  for (const entry of pending) {
    const publication = publish(entry.receipt);
    if (publication?.publicationDeferred !== true) attemptedCount += 1;
    if (publication?.ok === true) publishedCount += 1;
    else retained.push(entry);
  }
  state.pendingReceiptPublications = retained;
  persist(state);
  return Object.freeze({ attemptedCount, publishedCount, pendingCount: retained.length });
}

export function terminalizeRejectedMailboxCommands(state, rejections = [], {
  now = () => new Date(),
  write = writeReceipt,
  publish = postReceipt,
  persist = saveState,
  ledger = null,
} = {}) {
  const terminal = [];
  const consumed = new Set(Array.isArray(state?.consumedRequestIds) ? state.consumedRequestIds : []);
  for (const rejection of Array.isArray(rejections) ? rejections : []) {
    const requestId = String(rejection?.command?.requestId || '');
    if (consumed.has(requestId)) continue;
    const receipt = buildRejectedMailboxTerminalReceipt(rejection, now().toISOString());
    const receiptLocation = write(receipt);
    ledger?.complete(receipt);
    checkpointTerminalMailboxReceipt(state, receipt, { persist });
    consumed.add(requestId);
    const publishable = { ...receipt, receiptRef: receiptLocation.ref };
    const publication = publish(publishable);
    checkpointMailboxReceiptPublication(state, receipt, publication, { persist });
    terminal.push(Object.freeze({ requestId, blocker: receipt.blocker, receipt, receiptLocation, publication }));
  }
  return Object.freeze(terminal);
}

function writeReceipt(receipt) {
  mkdirSync(mailboxStateRoot, { recursive: true });
  mkdirSync(canonicalReceiptRoot, { recursive: true });
  const filename = createWindowsSafeMailboxReceiptFilename(receipt.requestId);
  const legacyPath = join(mailboxStateRoot, filename);
  const canonicalPath = join(canonicalReceiptRoot, filename);
  const payload = `${serializeBoundedReceiptJson(receipt, MAX_LOCAL_RECEIPT_BYTES)}\n`;
  writeFileSync(legacyPath, payload, 'utf8');
  writeFileSync(canonicalPath, payload, 'utf8');
  return {
    path: canonicalPath,
    legacyPath,
    ref: `receipts/github-command-mailbox/${filename}`,
  };
}

function ghJson(args) {
  const result = run(BATTLE_BRIDGE_WINDOWS_HOST.githubCli, args, {
    timeout: 120000,
    preserveStdout: true,
    maxBuffer: MAX_GITHUB_JSON_BYTES,
  });
  if (!result.ok) throw new Error(result.error || result.stderr || 'gh command failed');
  return parseBoundedGitHubJson(result.stdout);
}

function readGitHubMainHead() {
  const commit = ghJson([
    'api',
    `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/commits/main`,
  ]);
  const head = String(commit?.sha || '').toLowerCase();
  if (!EXACT_GIT_HEAD_PATTERN.test(head)) throw new Error('GITHUB_MAIN_HEAD_INVALID');
  return head;
}

export function preflightMailboxControlExpectedHead(selected, {
  readMainHead = readGitHubMainHead,
} = {}) {
  const command = selected?.command || {};
  if (selected?.partition !== 'CONTROL' || !MAIN_TARGETING_CONTROL_OPERATIONS.has(command.operation)) {
    return Object.freeze({ ok: true, verdict: 'COMMAND_PREFLIGHT_NOT_REQUIRED' });
  }
  const expectedHead = String(command.expectedHead || '').toLowerCase();
  const githubMainHead = String(readMainHead() || '').toLowerCase();
  if (!EXACT_GIT_HEAD_PATTERN.test(expectedHead) || !EXACT_GIT_HEAD_PATTERN.test(githubMainHead)) {
    return Object.freeze({ ok: false, blocker: 'COMMAND_MAIN_HEAD_PREFLIGHT_INVALID', expectedHead, githubMainHead });
  }
  if (expectedHead !== githubMainHead) {
    return Object.freeze({
      ok: false,
      blocker: 'COMMAND_EXPECTED_HEAD_SUPERSEDED',
      expectedHead,
      githubMainHead,
      finalVerdict: 'COMMAND_REJECTED_BEFORE_ACCEPTANCE',
    });
  }
  return Object.freeze({ ok: true, verdict: 'COMMAND_MAIN_HEAD_CURRENT', expectedHead, githubMainHead });
}

export function latestMailboxCommentPage(commentCount, perPage = 100) {
  const count = Number(commentCount);
  const pageSize = Number(perPage);
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new Error('MAILBOX_COMMENT_PAGE_SIZE_INVALID');
  }
  const boundedCount = Number.isSafeInteger(count) && count >= 0 ? count : 0;
  return Math.max(1, Math.ceil(boundedCount / pageSize));
}

export function boundedMailboxCommentPages(commentCount, perPage = 100) {
  const latest = latestMailboxCommentPage(commentCount, perPage);
  return Object.freeze([...new Set([Math.max(1, latest - 1), latest, latest + 1])]);
}

function loadBoundedMailboxComments() {
  const issueEndpoint = `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/issues/${BATTLE_BRIDGE_GITHUB_COMMAND_ISSUE}`;
  const issueObservation = readBrokeredGithubJson({
    key: `command-mailbox-issue:${BATTLE_BRIDGE_GITHUB_COMMAND_ISSUE}`,
    endpoint: issueEndpoint,
    ttlMs: 90_000,
    maxStaleMs: 5 * 60_000,
    ghCommand: BATTLE_BRIDGE_WINDOWS_HOST.githubCli,
    cwd: repoRoot,
  });
  if (!issueObservation.ok) throw new Error(issueObservation.reason || 'MAILBOX_ISSUE_READ_FAILED');
  const issue = issueObservation.payload;
  const commentsById = new Map();
  for (const page of boundedMailboxCommentPages(issue?.comments, 100)) {
    const endpoint = `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/issues/${BATTLE_BRIDGE_GITHUB_COMMAND_ISSUE}/comments?per_page=100&page=${page}`;
    const observation = readBrokeredGithubJson({
      key: `command-mailbox-comments:${BATTLE_BRIDGE_GITHUB_COMMAND_ISSUE}:page:${page}`,
      endpoint,
      ttlMs: 90_000,
      maxStaleMs: 5 * 60_000,
      ghCommand: BATTLE_BRIDGE_WINDOWS_HOST.githubCli,
      cwd: repoRoot,
    });
    const comments = observation.ok ? observation.payload : null;
    if (!Array.isArray(comments)) {
      throw new Error(observation.reason || 'MAILBOX_COMMENT_PAGE_INVALID');
    }
    for (const comment of comments) {
      const id = Number(comment?.id || 0);
      if (Number.isSafeInteger(id) && id > 0) commentsById.set(id, comment);
    }
  }
  return [...commentsById.values()].sort((left, right) => Number(left.id) - Number(right.id));
}

export function loadCompleteMailboxComments(issueNumber, { read = ghJson } = {}) {
  if (![CANONICAL_MAILBOX_ISSUE, ...RETIRED_CANONICAL_MAILBOX_ISSUES].includes(issueNumber)) throw new Error('MAILBOX_HISTORY_ISSUE_NOT_AUTHORIZED');
  const comments = [];
  for (let page = 1; page <= 30; page++) {
    const batch = read(['api', `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/issues/${issueNumber}/comments?per_page=100&page=${page}`]);
    if (!Array.isArray(batch)) throw new Error('MAILBOX_HISTORY_PAGE_INVALID');
    comments.push(...batch);
    if (batch.length < 100) return comments;
  }
  throw new Error('MAILBOX_HISTORY_ENUMERATION_INCOMPLETE');
}

export function bootstrapMailboxExecutionHistory(state, { ledger = executionLedger, readComments = loadCompleteMailboxComments,
  persist = saveState } = {}) {
  const issues = [...RETIRED_CANONICAL_MAILBOX_ISSUES, CANONICAL_MAILBOX_ISSUE];
  const bootstrapped = state.executionLedgerBootstrappedIssues || [];
  if (!Array.isArray(bootstrapped) || bootstrapped.some(issue => !issues.includes(issue))) throw new Error('MAILBOX_EXECUTION_HISTORY_STATE_INVALID');
  for (const issue of issues) {
    if (bootstrapped.includes(issue)) continue;
    const inventory = auditMailboxRotationComments(readComments(issue), { issueNumber: issue });
    const terminal = new Set(inventory.terminalIds), accepted = new Set(inventory.acceptedIds);
    for (const id of inventory.requestIds) {
      if (issue !== CANONICAL_MAILBOX_ISSUE) ledger.importHistorical(id, issue, terminal.has(id) ? 'TERMINAL' : 'RETIRED');
      else if (terminal.has(id) || accepted.has(id)) ledger.importHistorical(id, issue, terminal.has(id) ? 'TERMINAL' : 'RESERVED');
    }
    bootstrapped.push(issue);
    state.executionLedgerBootstrappedIssues = [...bootstrapped];
    persist(state);
  }
  for (const id of state.consumedRequestIds || []) if (MAILBOX_ROTATION_REQUEST_ID.test(id)) ledger.importHistorical(id, CANONICAL_MAILBOX_ISSUE, 'TERMINAL');
  for (const id of state.acceptedRequestIds || []) if (MAILBOX_ROTATION_REQUEST_ID.test(id)) ledger.importHistorical(id, CANONICAL_MAILBOX_ISSUE, 'RESERVED');
}

function readRotationAuthoritySource(head) {
  if (!EXACT_GIT_HEAD_PATTERN.test(head)) throw new Error('MAILBOX_ROTATION_HEAD_INVALID');
  const file = ghJson(['api', `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/contents/shared/agents/canonicalMailboxAuthorityV1.mjs?ref=${head}`]);
  if (file?.encoding !== 'base64' || !Number.isSafeInteger(file.size) || file.size > 64000) throw new Error('MAILBOX_ROTATION_SOURCE_UNPROVEN');
  return Buffer.from(file.content, 'base64').toString('utf8');
}

function readRotationPull(number) {
  if (!Number.isSafeInteger(number) || number <= 0) throw new Error('MAILBOX_ROTATION_PR_INVALID');
  return ghJson(['api', `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/pulls/${number}`]);
}

function loadRotationGoalComments() {
  const comments = [];
  for (let page=1; page<=30; page++) {
    const batch = ghJson(['api', `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/issues/2315/comments?per_page=100&page=${page}`]);
    if (!Array.isArray(batch)) throw new Error('MAILBOX_ROTATION_OWNER_HISTORY_INVALID');
    comments.push(...batch);
    if (batch.length < 100) return comments;
  }
  throw new Error('MAILBOX_ROTATION_OWNER_HISTORY_INCOMPLETE');
}

function publishRotationFence(record, proof) {
  const existing = findMailboxRotationFence(loadRotationGoalComments());
  const body = buildMailboxRotationFence(record, proof);
  const endpoint = existing ? `issues/comments/${existing.id}` : 'issues/2315/comments';
  const created = ghJson(['api', '--method', existing ? 'PATCH' : 'POST',
    `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/${endpoint}`, '-f', `body=${body}`]);
  const observed = ghJson(['api', `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/issues/comments/${created.id}`]);
  if (observed.user?.login !== 'Cheekyfellastef' || observed.body !== body) throw new Error('MAILBOX_ROTATION_GLOBAL_FENCE_READBACK_FAILED');
  return { commentId: observed.id };
}

function readRotationActions(record) {
  return inventoryMailboxRotationExecution({activationHead:record?.cutoverHead,
    collectProofs:collectMailboxActionProofsNative,
    read:path=>ghJson(['api',`repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/${path}`])});
}

function approvedRotationUpdateHead(record, mainHead) {
  if (!record || !EXACT_GIT_HEAD_PATTERN.test(mainHead)) return '';
  const pull = readRotationPull(record.cutoverPrNumber);
  return verifyMailboxRotationActivationPull(pull, record, readMailboxAuthorityLiteral(readRotationAuthoritySource(mainHead)),
    { merged: true, mainHead }) ? mainHead : '';
}

export function prepareMailboxRotationPoll(state, comments, { readComments = loadCompleteMailboxComments,
  ledger = executionLedger, approvedUpdateHead = '', now = new Date(), sourceHead = '', persist = () => {} } = {}) {
  const consumed = new Set([...(state.consumedRequestIds || []), ...(state.acceptedRequestIds || [])]);
  let record = state.mailboxRotation;
  if (record) {
    validateMailboxRotationRecord(record);
    if (!['VERIFIED', 'CANCELLED'].includes(record.phase)) {
      let invalidated = false;
      try {
        state.mailboxRotationInventory = auditMailboxRotationComments(readComments(record.predecessorIssue), {
          issueNumber: record.predecessorIssue, barrierCommentId: record.barrierCommentId,
        });
        const inventory = state.mailboxRotationInventory;
        invalidated = !!(inventory.pendingBeforeBarrier.length || inventory.pendingAfterBarrier.length || inventory.acceptedIds.length);
      } catch {
        state.mailboxRotationInventory = null;
        invalidated = true;
      }
      if (invalidated) {
        state.mailboxRotation = { ...state.mailboxRotation, phase: 'DRAINING', drained: false };
        persist(state);
      }
    }
  }
  record = state.mailboxRotation;
  const filtered = [], deferredRequestIds = [];
  for (const comment of comments) {
    const parsed = parseMailboxRotationComment(comment, CANONICAL_MAILBOX_ISSUE);
    if (parsed?.type === 'command') {
      if (ledger.has(parsed.value.requestId)) consumed.add(parsed.value.requestId);
      if (parsed.value.operation === MAILBOX_ROTATION_OPERATION && parsed.value.rotationAction === 'VERIFY'
        && parsed.value.transitionId === record?.transitionId && !consumed.has(parsed.value.requestId)) {
        // The complete predecessor read can be slow. Resolve the trusted
        // clock at admission, rather than certifying with the poll start time.
        const admissionNow = typeof now === 'function' ? now() : now;
        const validation = validateBattleBridgeGitHubCommand(parsed.value, {
          authorLogin: comment.user?.login, authoredAt: comment.created_at || admissionNow, now: admissionNow,
        });
        // Malformed, expired and superseded packets still reach the original
        // terminal rejection path. Only a valid waiting VERIFY is deferred.
        if (validation.ok && (!MAILBOX_ROTATION_SHA.test(sourceHead) || parsed.value.expectedHead === sourceHead)
          && !mailboxRotationVerifyAdmissionReady(state, { now: new Date(admissionNow).toISOString(), sourceHead })) {
          deferredRequestIds.push(parsed.value.requestId); continue;
        }
      }
      if (!mailboxRotationCommandAllowed(parsed.value, parsed.commentId, record, { approvedUpdateHead })) {
        deferredRequestIds.push(parsed.value.requestId); continue;
      }
    }
    filtered.push(comment);
  }
  return { comments: filtered, consumedRequestIds: consumed, deferredRequestIds };
}

// A matching, owner-authenticated CANCEL can unwind an existing DRAINING
// fence without the expensive full-history/Actions read needed for FROZEN.
// This is a selection shortcut only: ordinary native validation, ledger,
// preflight, receipt and global-fence readback are never bypassed.
export function prepareBoundedMailboxRotationCancelPoll(state, comments, { ledger = executionLedger } = {}) {
  const record = state?.mailboxRotation;
  if (!record || !['DRAINING', 'FROZEN'].includes(record.phase)) return null;
  validateMailboxRotationRecord(record);
  if (!Array.isArray(comments) || comments.length > 300) throw new Error('MAILBOX_ROTATION_CANCEL_WINDOW_INVALID');
  const consumed = new Set([...(state.consumedRequestIds || []), ...(state.acceptedRequestIds || [])]);
  const candidates = [];
  for (const comment of comments) {
    const parsed = parseMailboxRotationComment(comment, CANONICAL_MAILBOX_ISSUE);
    if (parsed?.type !== 'command'
      || parsed.value.operation !== MAILBOX_ROTATION_OPERATION
      || parsed.value.rotationAction !== 'CANCEL'
      || parsed.value.transitionId !== record.transitionId
      || parsed.commentId <= record.barrierCommentId) continue;
    if (ledger.has(parsed.value.requestId)) consumed.add(parsed.value.requestId);
    if (!consumed.has(parsed.value.requestId)) candidates.push(comment);
  }
  return candidates.length ? Object.freeze({
    comments: candidates,
    consumedRequestIds: consumed,
    deferredRequestIds: [],
    boundedCancelOnly: true,
  }) : null;
}

function postReceipt(receipt) {
  const issueNumber = receipt?.issueNumber;
  const historical = RETIRED_CANONICAL_MAILBOX_ISSUES.includes(issueNumber)
    && ['DONE', 'BLOCKED'].includes(receipt.state) && executionLedger.read(receipt.requestId)?.issueNumber === issueNumber;
  if (issueNumber !== CANONICAL_MAILBOX_ISSUE && !historical) return { ok: false, blocker: 'MAILBOX_RECEIPT_ORIGIN_NOT_AUTHORIZED' };
  const body = [
    '<!-- stephanos-battle-bridge-command-receipt -->',
    '```json',
    serializeBoundedReceiptJson(receipt),
    '```',
  ].join('\n');
  const published = run(BATTLE_BRIDGE_WINDOWS_HOST.githubCli, ['issue', 'comment', String(issueNumber), '--repo', BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY, '--body', body], { timeout: 120000 });
  if (published.ok && receipt.operation === MAILBOX_ROTATION_OPERATION && receipt.state === 'DONE') {
    // The fence may relax only after the actual owner terminal receipt exists.
    // Failure here holds the previous global fence; never retry the effect.
    try {
      const state = loadState(), record = state.mailboxRotation;
      const match = published.stdout.trim().match(new RegExp(`^https://github.com/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/issues/${issueNumber}#issuecomment-([1-9][0-9]*)$`));
      const projected = (receipt.result?.result || receipt.result || {}).mailboxRotation;
      if (record && match && projected?.phase === record.phase) publishRotationFence(record, {
        commandCommentId: record.controlCommentId, receiptCommentId: Number(match[1]), receiptIssue: issueNumber,
      });
    } catch { published.rotationFencePublication = 'HELD'; }
  }
  return published;
}

export function verifyFreshSelectedMailboxCommand(selected = {}, {
  now = new Date(),
  readComment = (commentId) => ghJson([
    'api',
    `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/issues/comments/${commentId}`,
  ]),
  selectBatch = selectBattleBridgeGitHubCommandBatch,
} = {}) {
  const commentId = Number(selected?.commentId || 0);
  if (!Number.isSafeInteger(commentId) || commentId <= 0) {
    return Object.freeze({ ok: false, blocker: 'COMMAND_FRESH_COMMENT_ID_INVALID' });
  }
  let comment;
  try {
    comment = readComment(commentId);
  } catch {
    return Object.freeze({ ok: false, blocker: 'COMMAND_FRESH_COMMENT_READ_FAILED', commentId });
  }
  const verified = selectBatch([comment], {
    consumedRequestIds: new Set(),
    now,
    maxBatch: 1,
  });
  const fresh = Array.isArray(verified?.commands) ? verified.commands[0] : null;
  const sameIdentity = verified?.ok === true
    && fresh
    && Number(fresh.commentId) === commentId
    && String(fresh.commentUrl || '') === String(selected.commentUrl || '')
    && JSON.stringify(fresh.command) === JSON.stringify(selected.command)
    && String(fresh.partition || '') === String(selected.partition || '');
  if (!sameIdentity) {
    return Object.freeze({ ok: false, blocker: 'COMMAND_FRESH_COMMENT_IDENTITY_MISMATCH', commentId });
  }
  return Object.freeze({ ok: true, verdict: 'COMMAND_FRESH_COMMENT_VERIFIED', commentId });
}

export function createBoundedMailboxReceiptPublisher({
  publish = postReceipt,
  maxAttempts = BATTLE_BRIDGE_MAILBOX_MAX_RECEIPT_PUBLICATION_ATTEMPTS_PER_CYCLE,
} = {}) {
  if (typeof publish !== 'function'
    || !Number.isSafeInteger(maxAttempts)
    || maxAttempts < 0
    || maxAttempts > BATTLE_BRIDGE_MAILBOX_MAX_RECEIPT_PUBLICATION_ATTEMPTS_PER_CYCLE) {
    throw new Error('MAILBOX_RECEIPT_PUBLICATION_BUDGET_INVALID');
  }
  let attemptedCount = 0;
  let deferredCount = 0;
  return Object.freeze({
    publish(receipt) {
      if (attemptedCount >= maxAttempts) {
        deferredCount += 1;
        return Object.freeze({
          ok: false,
          blocker: 'MAILBOX_RECEIPT_PUBLICATION_DEFERRED',
          publicationAttempted: false,
          publicationDeferred: true,
        });
      }
      attemptedCount += 1;
      const publication = publish(receipt);
      return Object.freeze({
        ...(publication && typeof publication === 'object' ? publication : {}),
        ok: publication?.ok === true,
        publicationAttempted: true,
        publicationDeferred: false,
      });
    },
    snapshot() {
      return Object.freeze({
        maxAttempts,
        attemptedCount,
        deferredCount,
      });
    },
  });
}

async function installUnattendedSync() {
  const installer = join(repoRoot, 'scripts', 'windows', 'install-battle-bridge-github-sync.ps1');
  if (!existsSync(installer)) return { ok: false, blocker: 'MERGED_SYNC_INSTALLER_MISSING', installer };
  const result = run(BATTLE_BRIDGE_WINDOWS_HOST.powershell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', installer, '-StartNow']);
  return { ...result, installer, fixedCommand: true, arbitraryShellAllowed: false };
}

export function validateBattleBridgeRecoveryMeshInstallReceipt(receipt, { startNow = true } = {}) {
  const routes = Array.isArray(receipt?.recoveryRoutes) ? receipt.recoveryRoutes : [];
  const expectedRoutes = [
    'LOCAL_WINDOWS_SUPERVISOR',
    'GITHUB_MAILBOX',
    'TAILSCALE_CONTROL',
    'OPENCLAW_WHATSAPP',
    'AUTHENTICATED_BREAK_GLASS',
  ];
  const valid = receipt?.schemaVersion === 'stephanos.battle-bridge-recovery-mesh-install.v1'
    && receipt?.taskName === 'Stephanos Battle Bridge Recovery Mesh'
    && receipt?.installed === true
    && receipt?.taskPresentAfter === true
    && receipt?.whatIf === false
    && receipt?.maximumConcurrentExecutors === 1
    && receipt?.arbitraryShellAllowed === false
    && receipt?.arbitraryTaskNameAllowed === false
    && receipt?.sourceMutationAllowed === false
    && receipt?.pcRestartAllowed === false
    && routes.length === expectedRoutes.length
    && expectedRoutes.every((route, index) => routes[index] === route)
    && (!startNow || receipt?.startedNow === true);
  return valid
    ? Object.freeze({ ok: true, blocker: '', receipt })
    : Object.freeze({ ok: false, blocker: 'RECOVERY_MESH_INSTALL_POSTCONDITION_FAILED' });
}

async function startRemoteCommander(command = {}) {
  const identity = readCanonicalSourceIdentity(command);
  if (!identity.ok) return identity;

  const installer = join(repoRoot, 'scripts', 'windows', 'install-desktop-commander-watchdog.ps1');
  const runner = join(repoRoot, 'scripts', 'windows', 'run-desktop-commander-watchdog-hidden.ps1');
  if (!existsSync(installer) || !existsSync(runner)) {
    return {
      ...identity,
      ok: false,
      blocker: 'REMOTE_COMMANDER_FIXED_RECOVERY_SCRIPT_MISSING',
      finalVerdict: 'REMOTE_COMMANDER_START_BLOCKED',
    };
  }

  const installResult = run(BATTLE_BRIDGE_WINDOWS_HOST.powershell, [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', installer, '-StartNow',
  ], {
    timeout: 120_000,
    preserveStdout: true,
    maxBuffer: 32 * 1024,
  });
  let installReceipt = null;
  try { installReceipt = parseBoundedGitHubJson(installResult.stdout, 32 * 1024); } catch {}
  const installVerified = installResult.ok
    && installReceipt?.schemaVersion === 'stephanos.desktop-commander-watchdog-install.v1'
    && installReceipt?.taskName === 'Stephanos Commander Watchdog'
    && installReceipt?.installed === true
    && installReceipt?.startedNow === true
    && installReceipt?.requiredVersion === '0.2.52'
    && installReceipt?.networkInstallAllowed === false
    && installReceipt?.packageMutationAllowed === false
    && installReceipt?.arbitraryExecutableAllowed === false
    && installReceipt?.arbitraryShellAllowed === false
    && installReceipt?.unrelatedProcessRestartAllowed === false
    && installReceipt?.pcRestartAllowed === false;
  if (!installVerified) {
    return {
      ...identity,
      ok: false,
      blocker: 'REMOTE_COMMANDER_WATCHDOG_INSTALL_FAILED',
      finalVerdict: 'REMOTE_COMMANDER_START_BLOCKED',
      installerExitCode: installResult.status,
      installReceiptVerified: false,
      arbitraryShellAllowed: false,
      sourceMutationAllowed: false,
      packageInstallAllowed: false,
    };
  }

  const runResult = run(BATTLE_BRIDGE_WINDOWS_HOST.powershell, [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', runner,
  ], {
    timeout: 120_000,
    preserveStdout: true,
    maxBuffer: 32 * 1024,
  });
  let runReceipt = null;
  try { runReceipt = parseBoundedGitHubJson(runResult.stdout, 32 * 1024); } catch {}
  const receiptValid = runReceipt?.schemaVersion === 'stephanos.desktop-commander-watchdog.v1'
    && runReceipt?.taskName === 'Stephanos Commander Watchdog'
    && runReceipt?.requiredVersion === '0.2.52'
    && runReceipt?.networkInstallAllowed === false
    && runReceipt?.packageMutationAllowed === false
    && runReceipt?.arbitraryExecutableAllowed === false
    && runReceipt?.arbitraryShellAllowed === false
    && runReceipt?.unrelatedProcessRestartAllowed === false
    && runReceipt?.pcRestartAllowed === false;
  const healthy = runResult.ok
    && receiptValid
    && runReceipt?.healthy === true
    && Number(runReceipt?.afterProcessCount || 0) >= 1;
  return {
    ...identity,
    ok: healthy,
    blocker: healthy ? '' : safeTelemetryText(runReceipt?.blocker || 'REMOTE_COMMANDER_WATCHDOG_RUN_FAILED', 160),
    finalVerdict: healthy ? 'REMOTE_COMMANDER_STARTED' : 'REMOTE_COMMANDER_START_BLOCKED',
    installReceiptVerified: true,
    watchdogReceiptVerified: receiptValid,
    commanderHealthy: healthy,
    beforeProcessCount: Number(runReceipt?.beforeProcessCount || 0),
    afterProcessCount: Number(runReceipt?.afterProcessCount || 0),
    startRequested: runReceipt?.startRequested === true,
    packageSource: safeTelemetryText(runReceipt?.packageSource, 80),
    packageVersion: safeTelemetryText(runReceipt?.packageVersion, 40),
    arbitraryTaskNameAllowed: false,
    arbitraryPathAllowed: false,
    arbitraryExecutableAllowed: false,
    arbitraryShellAllowed: false,
    sourceMutationAllowed: false,
    gitMutationAllowed: false,
    packageInstallAllowed: false,
    packageMutationAllowed: false,
    unrelatedProcessRestartAllowed: false,
    pcRestartAllowed: false,
  };
}

async function repairBattleBridgeControlPlane(command = {}) {
  const identity = readCanonicalSourceIdentity(command);
  if (!identity.ok) return identity;
  const repair = reconcileBattleBridgeControlPlane({
    repoRoot,
    expectedHead: identity.sourceHead,
    platform: process.platform,
    skipTaskIds: ['githubCommandMailbox'],
  });
  const ok = repair?.ok === true;
  return {
    ...identity,
    ok,
    blocker: ok ? '' : String(repair?.blocker || 'CONTROL_PLANE_REPAIR_BLOCKED'),
    finalVerdict: ok ? 'BATTLE_BRIDGE_CONTROL_PLANE_REPAIRED' : 'BATTLE_BRIDGE_CONTROL_PLANE_REPAIR_BLOCKED',
    taskCount: Number(repair?.taskCount || 0),
    canonicalTaskNames: Array.isArray(repair?.canonicalTaskNames) ? repair.canonicalTaskNames : [],
    failedTaskId: String(repair?.failedTaskId || ''),
    repair,
    arbitraryTaskNameAllowed: false,
    arbitraryPathAllowed: false,
    arbitraryExecutableAllowed: false,
    arbitraryShellAllowed: false,
    sourceMutationAllowed: false,
    gitMutationAllowed: false,
    mergeAuthority: false,
    runtimeMutationAuthority: false,
  };
}

async function installBattleBridgeRecoveryMesh(command = {}) {
  const identity = readCanonicalSourceIdentity(command);
  if (!identity.ok) return identity;
  const installer = join(repoRoot, 'scripts', 'windows', 'install-battle-bridge-recovery-mesh.ps1');
  if (!existsSync(installer)) return { ...identity, ok: false, blocker: 'RECOVERY_MESH_INSTALLER_MISSING' };
  const result = run(BATTLE_BRIDGE_WINDOWS_HOST.powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', installer, '-StartNow'], {
    preserveStdout: true,
    maxBuffer: 16 * 1024,
  });
  let receiptValidation = Object.freeze({ ok: false, blocker: 'RECOVERY_MESH_INSTALL_FAILED' });
  if (result.ok) {
    try {
      receiptValidation = validateBattleBridgeRecoveryMeshInstallReceipt(parseBoundedGitHubJson(result.stdout, 16 * 1024), { startNow: true });
    } catch {
      receiptValidation = Object.freeze({ ok: false, blocker: 'RECOVERY_MESH_INSTALL_RECEIPT_INVALID' });
    }
  }
  return {
    ...identity,
    ...result,
    stdout: '',
    ok: receiptValidation.ok,
    blocker: receiptValidation.blocker,
    finalVerdict: receiptValidation.ok ? 'BATTLE_BRIDGE_RECOVERY_MESH_INSTALLED' : 'BATTLE_BRIDGE_RECOVERY_MESH_INSTALL_BLOCKED',
    installReceiptVerified: receiptValidation.ok,
    fixedCommand: true,
    arbitraryShellAllowed: false,
    arbitraryTaskNameAllowed: false,
    sourceMutationAllowed: false,
  };
}

async function wakeBattleBridgeRecoveryMesh(command = {}, { receiptRef = '' } = {}) {
  const identity = readCanonicalSourceIdentity(command);
  if (!identity.ok) return identity;
  const evidenceSubject = safeTelemetryId(command.requestId);
  const evidenceProofRef = safeTelemetryText(receiptRef, 180);
  if (!evidenceSubject || !/^receipts\/github-command-mailbox\/[A-Za-z0-9._-]+\.json$/.test(evidenceProofRef)) {
    return { ...identity, ok: false, blocker: 'RECOVERY_MESH_GITHUB_EVIDENCE_INVALID' };
  }
  const adapter = join(repoRoot, 'scripts', 'windows', 'request-battle-bridge-recovery.ps1');
  if (!existsSync(adapter)) return { ...identity, ok: false, blocker: 'RECOVERY_MESH_WAKE_ADAPTER_MISSING' };
  const invocation = run(BATTLE_BRIDGE_WINDOWS_HOST.powershell, [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', adapter,
    '-Route', 'GITHUB_MAILBOX',
    '-EvidenceIssuer', 'battle-bridge-github-command-mailbox',
    '-EvidenceSubject', evidenceSubject,
    '-EvidenceProofRef', evidenceProofRef,
  ], { timeout: 60_000, preserveStdout: true });
  if (!invocation.ok) {
    const blocker = classifyRecoveryMeshWakeAdapterFailure(invocation);
    return {
      ...identity,
      ok: false,
      blocker,
      finalVerdict: 'BATTLE_BRIDGE_RECOVERY_MESH_WAKE_BLOCKED',
      exitCode: invocation.status,
    };
  }
  let result;
  try { result = parseBoundedGitHubJson(invocation.stdout, 16 * 1024); } catch {
    return { ...identity, ok: false, blocker: 'RECOVERY_MESH_WAKE_RECEIPT_INVALID' };
  }
  const queued = result?.queued === true && result?.route === 'GITHUB_MAILBOX';
  return {
    ...identity,
    ok: queued,
    blocker: queued ? '' : 'RECOVERY_MESH_WAKE_NOT_QUEUED',
    requestId: safeTelemetryId(result?.requestId),
    route: safeTelemetryText(result?.route, 80),
    coordinatorTask: safeTelemetryText(result?.coordinatorTask, 120),
    finalVerdict: queued ? 'BATTLE_BRIDGE_RECOVERY_MESH_WAKE_QUEUED' : 'BATTLE_BRIDGE_RECOVERY_MESH_WAKE_BLOCKED',
    arbitraryShellAllowed: false,
    arbitraryTaskNameAllowed: false,
    sourceMutationAllowed: false,
  };
}

function readCanonicalSourceIdentity(command = {}) {
  const source = run(BATTLE_BRIDGE_WINDOWS_HOST.git, ['rev-parse', 'HEAD'], { timeout: 120000 });
  const branch = run(BATTLE_BRIDGE_WINDOWS_HOST.git, ['branch', '--show-current'], { timeout: 120000 });
  const sourceHead = source.stdout.trim().toLowerCase();
  const branchName = branch.stdout.trim();
  if (!source.ok || !branch.ok || !/^[0-9a-f]{40}$/.test(sourceHead)) {
    return { ok: false, blocker: 'SOURCE_IDENTITY_READ_FAILED', sourceHead: '', branch: branchName || '' };
  }
  if (branchName !== 'main') {
    return { ok: false, blocker: 'SOURCE_BRANCH_NOT_MAIN', sourceHead, branch: branchName };
  }
  const expectedHead = String(command.expectedHead || '').trim().toLowerCase();
  if (expectedHead && expectedHead !== sourceHead) {
    return { ok: false, blocker: 'EXPECTED_HEAD_MISMATCH', sourceHead, expectedHead, branch: branchName };
  }
  return { ok: true, sourceHead, expectedHead, expectedHeadMatch: !expectedHead || expectedHead === sourceHead, branch: branchName };
}

async function readDeploymentStatus(command = {}) {
  const identity = readCanonicalSourceIdentity(command);
  const task = run(BATTLE_BRIDGE_WINDOWS_HOST.powershell, ['-NoProfile', '-Command', "Get-ScheduledTask -TaskName 'Stephanos Battle Bridge GitHub Sync' -ErrorAction SilentlyContinue | Select-Object TaskName,State | ConvertTo-Json -Compress"], { timeout: 120000 });
  return { ...identity, task };
}

async function readCapabilityRegistry(command = {}) {
  const identity = readCanonicalSourceIdentity(command);
  if (!identity.ok) return identity;
  const registry = buildStephanosCapabilityRegistrySummary({
    sourceHead: identity.sourceHead,
    generatedAtUtc: new Date().toISOString(),
  });
  const validation = validateStephanosCapabilityRegistry();
  return {
    ok: validation.valid,
    blocker: validation.valid ? '' : 'CAPABILITY_REGISTRY_INVALID',
    finalVerdict: validation.finalVerdict,
    sourceHead: identity.sourceHead,
    branch: identity.branch,
    expectedHeadMatch: identity.expectedHeadMatch,
    registry,
  };
}

async function readSharedWorkspaceStatus(command = {}) {
  const identity = readCanonicalSourceIdentity(command);
  if (!identity.ok) return identity;
  const projection = await createSanitizedSharedWorkspaceProjection({
    workspaceRoot: sharedWorkspaceRoot,
    repoRoot,
    timestampUtc: new Date().toISOString(),
  });
  const ready = projection.aggregationOk === true
    && projection.aggregationVerdict === 'SHARED_WORKSPACE_LATEST_STATUS_READY'
    && projection.currentStatus !== null;
  return {
    ok: ready,
    blocker: ready ? '' : 'SHARED_WORKSPACE_STATUS_NOT_READY',
    finalVerdict: ready ? 'SHARED_WORKSPACE_STATUS_READY' : 'SHARED_WORKSPACE_STATUS_BLOCKED',
    workspaceVerdict: projection.aggregationVerdict,
    sourceHead: identity.sourceHead,
    branch: identity.branch,
    expectedHeadMatch: identity.expectedHeadMatch,
    projection,
    arbitraryFilesystemAccess: false,
    commandExecutionAccess: false,
    sourceMutationAccess: false,
  };
}

export function createSanitizedCriticalBacklogStatusProjection(record = {}, {
  nowMs = Date.now(),
  staleAfterMs = DEFAULT_STALE_AFTER_MS,
} = {}) {
  const statusTimestampUtc = safeTimestamp(record?.timestampUtc || record?.statusTimestampUtc);
  const recordMs = Date.parse(statusTimestampUtc);
  return Object.freeze({
    decision: safeConveyorDecision(record?.decision),
    selectedItemId: safeConveyorId(record?.selectedItemId),
    activeMissionId: safeConveyorId(record?.activeMissionId),
    activePhase: safeConveyorId(record?.activePhase),
    completedItemIds: safeConveyorIds(record?.completedItemIds),
    remainingItemIds: safeConveyorIds(record?.remainingItemIds),
    exactNextAction: safeConveyorAction(record?.exactNextAction),
    statusTimestampUtc,
    statusAgeMs: Number.isFinite(recordMs) ? Math.max(0, nowMs - recordMs) : 0,
    staleAfterMs: safeNonNegativeNumber(staleAfterMs),
    oneActiveMissionEnforced: record?.oneActiveMissionEnforced === true,
    duplicateCodexDispatchAllowed: record?.duplicateCodexDispatchAllowed === true,
    mergeAuthority: record?.mergeAuthority === true,
    exactHeadApprovalRequired: record?.exactHeadApprovalRequired === true,
  });
}

export function validateCriticalBacklogStatusRecord(record = {}, {
  nowMs = Date.now(),
  staleAfterMs = DEFAULT_STALE_AFTER_MS,
} = {}) {
  const validation = validateSharedWorkspaceRecord(record, { nowMs, staleAfterMs });
  const projection = createSanitizedCriticalBacklogStatusProjection(record, { nowMs, staleAfterMs });
  if (!validation.valid) {
    return Object.freeze({ ok: false, blocker: 'CRITICAL_BACKLOG_STATUS_RECORD_INVALID', validation, ...projection });
  }
  if (String(record?.statusId || '') !== 'critical-backlog-conveyor-current'
    || String(record?.participantId || '') !== 'critical-backlog-conveyor') {
    return Object.freeze({ ok: false, blocker: 'CRITICAL_BACKLOG_STATUS_IDENTITY_MISMATCH', validation, ...projection });
  }
  if (!projection.decision) {
    return Object.freeze({ ok: false, blocker: 'CRITICAL_BACKLOG_STATUS_DECISION_INVALID', validation, ...projection });
  }
  if (validation.stale) {
    return Object.freeze({ ok: false, blocker: 'CRITICAL_BACKLOG_STATUS_STALE', validation, ...projection });
  }
  return Object.freeze({ ok: true, blocker: '', validation, ...projection });
}

function programmeAuthorityPacketReady(packet = {}) {
  return Boolean(
    packet
    && typeof packet === 'object'
    && !Array.isArray(packet)
    && safeTelemetryText(packet.programmeStatus, 80)
    && safeTelemetryText(packet.sourceReadRepositoryHead, 120)
    && safeTelemetryText(packet.sourceReadGithubGoalEstate, 120)
  );
}

// Reuse the native capacity router's authenticated signature, authority and freshness
// gates. No raw Shared Workspace records, paths, keys or signed payloads leave this
// read-only programme status route. A missing proof must stay explicitly non-green.
// Independent READ-ONLY diagnostic of the local publisher's *untrusted*
// source-head claim. This cannot satisfy the signed capacity verifier.
export function readNativeCapacityPublisherHeadDiagnosticV1({
  expectedHead = '',
  readStatus = () => readFileSync(
    join(sharedWorkspaceRoot, 'status', 'stephanos-native-capacity-current.json'), 'utf8',
  ),
} = {}) {
  const unknown = (reason) => Object.freeze({
    nativePublisherDiagnosticOnly: true,
    nativePublisherObservedHead: '',
    nativePublisherHeadMatchesExpected: false,
    nativePublisherDiagnosticReason: reason,
    nativePublisherDiagnosticBinding: 'UNBOUND_UNSIGNED_STATUS',
  });
  const target = safeTelemetrySha(expectedHead);
  if (!target) return unknown('NATIVE_PUBLISHER_EXPECTED_HEAD_INVALID');
  let record;
  try {
    const raw = readStatus();
    if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > 64 * 1024) {
      return unknown('NATIVE_PUBLISHER_STATUS_BOUNDED_READ_FAILED');
    }
    record = JSON.parse(raw);
  } catch (error) {
    return unknown(error?.code === 'ENOENT'
      ? 'NATIVE_PUBLISHER_STATUS_MISSING'
      : 'NATIVE_PUBLISHER_STATUS_READ_FAILED');
  }
  if (record?.schemaVersion !== 'shared-agent-workspace-record.v1'
    || record?.statusId !== 'stephanos-native-capacity-current') {
    return unknown('NATIVE_PUBLISHER_STATUS_IDENTITY_INVALID');
  }
  const observed = safeTelemetrySha(record?.capacityReceipt?.payload?.sourceHead);
  if (!observed) return unknown('NATIVE_PUBLISHER_PAYLOAD_HEAD_UNPROVEN');
  return Object.freeze({
    nativePublisherDiagnosticOnly: true,
    nativePublisherObservedHead: observed,
    nativePublisherHeadMatchesExpected: observed === target,
    nativePublisherDiagnosticReason: observed === target
      ? 'NATIVE_PUBLISHER_HEAD_MATCH_BUT_NOT_VERIFIED'
      : 'NATIVE_PUBLISHER_STALE_SOURCE_HEAD',
    // A separate unsigned status read is not the same signed snapshot.
    nativePublisherDiagnosticBinding: 'UNBOUND_UNSIGNED_STATUS',
  });
}

export async function readNativeCapacityProgrammeTelemetry({
  expectedHead = '',
  nowUtc = new Date().toISOString(),
  verifier = readVerifiedStephanosNativeRoutingCandidate,
  diagnosticReader = readNativeCapacityPublisherHeadDiagnosticV1,
} = {}) {
  const sourceHead = safeTelemetrySha(expectedHead);
  // The signed router is authoritative. A separately sampled unsigned file
  // may have advanced in the meantime and must never contradict a signed PASS.
  const unsignedDiagnostic = () => {
    let diagnostic;
    try { diagnostic = diagnosticReader({ expectedHead }); }
    catch { diagnostic = null; }
    if (diagnostic?.nativePublisherDiagnosticOnly !== true) {
      diagnostic = readNativeCapacityPublisherHeadDiagnosticV1({
        expectedHead, readStatus: () => { throw new Error('UNAVAILABLE'); },
      });
    }
    return {
      ...diagnostic,
      nativePublisherDiagnosticBinding: 'UNBOUND_UNSIGNED_STATUS',
    };
  };
  const unknown = (reason) => Object.freeze({
    ...unsignedDiagnostic(),
    nativeCapacityVerified: false,
    nativeCapacityReason: safeTelemetryText(reason, 160).toUpperCase(),
    nativeCapacityModel: '',
    nativeCapacitySourceHead: '',
    nativeCapacityReceiptId: '',
  });
  if (!sourceHead) return unknown('NATIVE_CAPACITY_EXPECTED_HEAD_INVALID');
  let verified;
  try {
    verified = await verifier({
      nowUtc,
      repository: BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY,
      sourceHead,
      taskClass: 'FOCUSED_REPAIR',
      root: sharedWorkspaceRoot,
      repoRoot,
      env: process.env,
    });
  } catch {
    return unknown('NATIVE_CAPACITY_VERIFIER_FAILED');
  }
  const candidate = verified?.candidate;
  if (verified?.ok !== true) {
    return unknown(verified?.reason || 'NATIVE_CAPACITY_UNVERIFIED');
  }
  if (!candidate || candidate.sourceHead !== sourceHead
      || candidate.repository !== BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY
      || candidate.taskClass !== 'FOCUSED_REPAIR'
      || candidate.sourceMutationAllowed !== true
      || candidate.mergeAuthority !== false
      || candidate.leaseSeizureAllowed !== false) {
    return unknown('NATIVE_CAPACITY_CANDIDATE_IDENTITY_INVALID');
  }
  return Object.freeze({
    // Bind the visible head to the SAME signed verifier candidate. Never
    // report the raced unsigned file as if it were that signed record.
    nativePublisherDiagnosticOnly: true,
    nativePublisherObservedHead: sourceHead,
    nativePublisherHeadMatchesExpected: true,
    nativePublisherDiagnosticReason: 'NATIVE_PUBLISHER_VERIFIED_CANDIDATE_HEAD',
    nativePublisherDiagnosticBinding: 'SIGNED_VERIFIER_CANDIDATE',
    nativeCapacityVerified: true,
    nativeCapacityReason: 'STEPHANOS_NATIVE_ROUTING_CANDIDATE_VERIFIED',
    nativeCapacityModel: safeTelemetryText(candidate.model, 120),
    nativeCapacitySourceHead: sourceHead,
    nativeCapacityReceiptId: safeTelemetryId(candidate.capacityReceiptId),
  });
}

async function readProgrammeAuthorityStatus(command = {}) {
  const identity = readCanonicalSourceIdentity(command);
  if (!identity.ok) return identity;
  const projection = await readAuthoritativeProgrammeProjection({
    env: process.env,
    repoRoot,
    nowUtc: new Date().toISOString(),
  });
  const nativeCapacity = await readNativeCapacityProgrammeTelemetry({
    expectedHead: command.expectedHead,
    nowUtc: new Date().toISOString(),
  });
  const programmeAuthority = Object.freeze({
    ...createSanitizedProgrammeAuthorityStatusProjection(projection),
    ...nativeCapacity,
  });
  const telemetryReady = programmeAuthorityPacketReady(programmeAuthority);
  return {
    ...identity,
    programmeAuthorityTelemetry: telemetryReady,
    programmeAuthority,
    ok: telemetryReady,
    blocker: telemetryReady ? '' : 'PROGRAMME_AUTHORITY_TELEMETRY_MISSING',
    finalVerdict: telemetryReady
      ? 'PROGRAMME_AUTHORITY_STATUS_READY'
      : 'PROGRAMME_AUTHORITY_TELEMETRY_BLOCKED',
    arbitraryFilesystemAccess: false,
    commandExecutionAccess: false,
    sourceMutationAccess: false,
  };
}

export async function ensureProgrammeAuthorityTerminalTelemetry(command = {}, execution = {}, {
  readStatus = readProgrammeAuthorityStatus,
} = {}) {
  if (String(command?.operation || '') !== 'READ_PROGRAMME_AUTHORITY_STATUS'
    || execution?.ok === false) {
    return execution;
  }
  if (
    execution?.result?.programmeAuthorityTelemetry === true
    && programmeAuthorityPacketReady(execution?.result?.programmeAuthority)
  ) {
    return execution;
  }
  let refreshed = null;
  try {
    refreshed = await readStatus(command);
  } catch {
    refreshed = null;
  }
  if (
    refreshed?.ok !== false
    && refreshed?.programmeAuthorityTelemetry === true
    && programmeAuthorityPacketReady(refreshed?.programmeAuthority)
  ) {
    return Object.freeze({
      ...execution,
      ok: true,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: 'READ_PROGRAMME_AUTHORITY_STATUS',
      requestId: String(command?.requestId || execution?.requestId || ''),
      result: refreshed,
    });
  }
  const blocker = 'PROGRAMME_AUTHORITY_TELEMETRY_MISSING';
  return Object.freeze({
    ...execution,
    ok: false,
    verdict: 'COMMAND_EXECUTION_BLOCKED',
    blocker,
    operation: 'READ_PROGRAMME_AUTHORITY_STATUS',
    requestId: String(command?.requestId || execution?.requestId || ''),
    result: Object.freeze({
      ...(refreshed && typeof refreshed === 'object' && !Array.isArray(refreshed) ? refreshed : {}),
      ok: false,
      blocker,
      finalVerdict: 'PROGRAMME_AUTHORITY_TELEMETRY_BLOCKED',
      programmeAuthorityTelemetry: false,
    }),
  });
}

async function readCriticalBacklogStatus(command = {}) {
  const identity = readCanonicalSourceIdentity(command);
  if (!identity.ok) return identity;
  let payload;
  try {
    payload = readFileSync(criticalBacklogStatusPath, 'utf8');
  } catch {
    return { ...identity, ok: false, blocker: 'CRITICAL_BACKLOG_STATUS_NOT_FOUND' };
  }
  if (Buffer.byteLength(payload, 'utf8') > MAX_CRITICAL_BACKLOG_STATUS_BYTES) {
    return { ...identity, ok: false, blocker: 'CRITICAL_BACKLOG_STATUS_TOO_LARGE' };
  }
  let record;
  try {
    record = JSON.parse(payload);
  } catch {
    return { ...identity, ok: false, blocker: 'CRITICAL_BACKLOG_STATUS_JSON_INVALID' };
  }
  const status = validateCriticalBacklogStatusRecord(record);
  if (!status.ok) {
    return {
      ...identity,
      ...status,
      validation: undefined,
      arbitraryFilesystemAccess: false,
      commandExecutionAccess: false,
      sourceMutationAccess: false,
    };
  }
  return {
    ...identity,
    ...status,
    validation: undefined,
    ok: true,
    finalVerdict: 'CRITICAL_BACKLOG_STATUS_READY',
    arbitraryFilesystemAccess: false,
    commandExecutionAccess: false,
    sourceMutationAccess: false,
  };
}

export async function cancelMissionOrchestratorMission(command = {}, {
  readSourceIdentity = readCanonicalSourceIdentity,
  cancelMission = cancelBoundedMission,
  quarantineSourceAttempt = quarantineOriginalSourceAttempt,
  quarantineUnknownClaim = quarantineUnknownProcessingClaim,
} = {}) {
  const identity = await readSourceIdentity(command);
  if (!identity.ok) return identity;
  try {
    const prospective = command.prospectiveOrphanQuarantineRequested === true;
    const quarantining = prospective || Boolean(command.originalLeaseId);
    const handler = prospective ? quarantineUnknownClaim
      : command.originalLeaseId ? quarantineSourceAttempt : cancelMission;
    const result = await handler({
      missionId: command.missionId,
      commandId: command.commandId,
      reason: command.reason,
      ...(command.originalLeaseId ? {
        originalLeaseId: command.originalLeaseId,
        originalLeaseDigest: command.originalLeaseDigest,
        expectedMissionRevision: command.expectedMissionRevision,
        ...(command.legacyOrphanQuarantineRequested === true
          ? { legacyOrphanQuarantineRequested: true } : {}),
        operatorSourceRevision: identity.sourceHead,
        operatorRequestId: command.requestId,
      } : {}),
      ...(prospective ? {
        sourceExecutionId: command.sourceExecutionId,
        sourceExecutionLeaseKey: command.sourceExecutionLeaseKey,
        processingClaimSha256: command.processingClaimSha256,
        expectedMissionRevision: command.expectedMissionRevision,
        operatorSourceRevision: identity.sourceHead,
        operatorRequestId: command.requestId,
      } : {}),
    }, quarantining ? {
      paths: resolveCriticalBacklogRuntimePaths({}),
      authenticateOriginalWriterExclusionEvidence,
      authenticateLegacyOrphanQuarantine,
      authenticateProspectiveOrphanQuarantine,
    } : {});
    const missionId = safeConveyorId(result?.state?.missionId || command.missionId);
    const currentPhase = safeConveyorId(result?.state?.currentPhase);
    const cancelled = currentPhase === 'CANCELLED';
    return {
      ...identity,
      ok: cancelled,
      blocker: cancelled ? '' : 'MISSION_CANCEL_POSTCONDITION_FAILED',
      finalVerdict: cancelled
        ? 'MISSION_ORCHESTRATOR_MISSION_CANCELLED'
        : 'MISSION_ORCHESTRATOR_MISSION_CANCEL_BLOCKED',
      missionId,
      commandId: safeTelemetryId(command.commandId),
      currentPhase,
      duplicate: result?.duplicate === true,
      eventId: safeTelemetryId(result?.eventId),
      originalSourceAttemptFence: result?.state?.storeMetadata?.originalSourceAttemptFence || null,
      processingClaimQuarantined: result?.processingClaimQuarantine?.quarantined === true,
      processingClaimSha256: safeSha256(result?.processingClaimQuarantine?.processingClaimSha256),
      operatorActionRequired: result?.state?.operatorActionRequired === true,
      arbitraryFilesystemAccess: false,
      commandExecutionAccess: false,
      sourceMutationAccess: false,
    };
  } catch {
    return {
      ...identity,
      ok: false,
      blocker: 'MISSION_CANCEL_FAILED',
      finalVerdict: 'MISSION_ORCHESTRATOR_MISSION_CANCEL_BLOCKED',
      missionId: safeConveyorId(command.missionId),
      commandId: safeTelemetryId(command.commandId),
      currentPhase: '',
      duplicate: false,
      arbitraryFilesystemAccess: false,
      commandExecutionAccess: false,
      sourceMutationAccess: false,
    };
  }
}

export async function readMailboxReceipt(command = {}, {
  readSourceIdentity = readCanonicalSourceIdentity,
  receiptRoot = canonicalReceiptRoot,
  readExecutionLedger = requestId => executionLedger.read(requestId),
  processSourceHead = MAILBOX_PROCESS_SOURCE_HEAD,
  readCommentId = 0,
  now = () => new Date(),
} = {}) {
  const identity = await readSourceIdentity(command);
  if (!identity.ok) return identity;
  const targetRequestId = String(command.targetRequestId || '');
  if (!SAFE_REQUEST_ID_PATTERN.test(targetRequestId)) {
    return { ...identity, ok: false, blocker: 'MAILBOX_RECEIPT_TARGET_INVALID' };
  }
  for (const filename of getReadableMailboxReceiptFilenames(targetRequestId)) {
    const receiptPath = join(receiptRoot, filename);
    let info;
    try {
      info = lstatSync(receiptPath);
    } catch (error) {
      if (error?.code === 'ENOENT') continue;
      return { ...identity, ok: false, blocker: 'MAILBOX_RECEIPT_READ_FAILED', targetRequestId };
    }
    if (!info.isFile()) {
      return { ...identity, ok: false, blocker: 'MAILBOX_RECEIPT_NOT_REGULAR_FILE', targetRequestId };
    }
    let payload;
    try {
      payload = readFileSync(receiptPath, 'utf8');
    } catch {
      return { ...identity, ok: false, blocker: 'MAILBOX_RECEIPT_READ_FAILED', targetRequestId };
    }
    if (Buffer.byteLength(payload, 'utf8') > MAX_LOCAL_RECEIPT_BYTES) {
      return { ...identity, ok: false, blocker: 'MAILBOX_RECEIPT_TOO_LARGE', targetRequestId };
    }
    let receipt;
    try {
      receipt = JSON.parse(payload);
    } catch {
      return { ...identity, ok: false, blocker: 'MAILBOX_RECEIPT_JSON_INVALID', targetRequestId };
    }
    if (String(receipt?.requestId || '') !== targetRequestId) {
      const historical = inspectHistoricalMailboxTerminal({
        command, identity, processSourceHead, readCommentId, unidentifiedReceipt: receipt,
        readLedger: readExecutionLedger, now,
      });
      const historicalTerminalAttestation = historical.attestation;
      if (historicalTerminalAttestation) return {
        ...identity, ok: true, finalVerdict: HISTORICAL_TERMINAL_ATTESTATION_VERDICT,
        historicalTerminalAttestation,
        arbitraryFilesystemAccess: false, commandExecutionAccess: false, sourceMutationAccess: false,
      };
      return { ...identity, ok: false, blocker: historical.blocker || 'MAILBOX_RECEIPT_ID_MISMATCH', targetRequestId };
    }
    return {
      ...identity,
      ok: true,
      finalVerdict: 'MAILBOX_RECEIPT_READ_READY',
      targetRequestId,
      receipt: createSanitizedMailboxReceiptProjection(receipt),
      arbitraryFilesystemAccess: false,
      commandExecutionAccess: false,
      sourceMutationAccess: false,
    };
  }
  return { ...identity, ok: false, blocker: 'MAILBOX_RECEIPT_NOT_FOUND', targetRequestId };
}

export function shouldRolloverMailboxGenerationAfterTerminal(selected = {}, terminal = {}) {
  if (String(selected?.command?.operation || '') !== 'UPDATE_STEPHANOS_FROM_CHAT') return false;
  const execution = terminal?.execution || terminal;
  const update = execution?.result;
  const expectedHead = String(selected?.command?.expectedHead || '').toLowerCase();
  const sourceHead = String(update?.sourceHead || '').toLowerCase();
  const generationAdvanced = update?.sourceInstalled === true
    && update?.sync?.updated === true
    && update?.expectedHeadMatch === true
    && /^[0-9a-f]{40}$/i.test(sourceHead)
    && sourceHead === expectedHead
    && String(update?.sync?.afterHead || '').toLowerCase() === expectedHead;
  if (!generationAdvanced) return false;
  return Object.freeze({
    yield: true,
    reason: 'SOURCE_GENERATION_ADVANCED',
    sourceHead,
  });
}

async function executeSelectedMailboxCommand(selected, receiptRef, state) {
  return executeBattleBridgeGitHubCommand(selected.command, {
    executeMailboxRotationFn: command => executeMailboxRotationOnHost(command, {
      state, selectedCommentId: selected.commentId, sourceHead: readMailboxCheckoutHead(),
      readIssue: number => ghJson(['api', `repos/${BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY}/issues/${number}`]),
      readPull: readRotationPull, readAuthoritySource: readRotationAuthoritySource,
      readAncestry: (ancestor, head) => {
        if (![ancestor, head].every(sha => EXACT_GIT_HEAD_PATTERN.test(sha))) return false;
        const repo = BATTLE_BRIDGE_GITHUB_COMMAND_REPOSITORY;
        const current = ghJson(['api', `repos/${repo}/branches/main`]);
        if (current?.commit?.sha !== head) return false;
        const diff = ghJson(['api', `repos/${repo}/compare/${ancestor}...${head}?per_page=1`]);
        return diff?.base_commit?.sha === ancestor && diff.merge_base_commit?.sha === ancestor &&
          ['ahead', 'identical'].includes(diff.status) && diff.behind_by === 0;
      },
      readComments: loadCompleteMailboxComments, persist: saveState,
      publishFence: publishRotationFence, readActions: readRotationActions,
    }),
    updateStephanos: (command) => updateStephanosFromChat({
      operatorApproval: command.operatorApproval,
      expectedBranch: 'main',
      expectedHead: command.expectedHead,
    }),
    installUnattendedSync,
    runDiagnostics: () => runBattleBridgeDiagnostics(),
    readDeploymentStatus,
    readCapabilityRegistry,
    readSharedWorkspaceStatus,
    readCriticalBacklogStatus,
    readProgrammeAuthorityStatus,
    readMailboxReceipt: command => readMailboxReceipt(command, { readCommentId: selected.commentId }),
    cancelMissionOrchestratorMission,
    runWorkerWatchdogAcceptance: (command) => runBattleBridgeWorkerWatchdogAcceptance({ expectedHead: command.expectedHead }),
    startRemoteCommander,
    repairControlPlane: repairBattleBridgeControlPlane,
    installRecoveryMesh: installBattleBridgeRecoveryMesh,
    wakeRecoveryMesh: (command) => wakeBattleBridgeRecoveryMesh(command, { receiptRef }),
    runMonitorMultiplexerAcceptance: (command) => runBattleBridgeMonitorMultiplexerCanary({ expectedHead: command.expectedHead, requestId: command.requestId }),
    runExactHeadWindowsBrowserProof: (command) => dispatchExactHeadWindowsBrowserProof(command),
    executeGuardedCodexTaskOnBattleBridgeFn: (command) => executeGuardedCodexTaskOnBattleBridge(command, {
      repoRoot,
      now: new Date(),
    }),
    queueVerifiedSpotifyLink: async (command) => {
      const identity = readCanonicalSourceIdentity(command);
      if (!identity.ok) return identity;
      return appendMusicSpotifyLinkCandidate(command, {
        root: sharedWorkspaceRoot,
        repoRoot,
        expectedHead: command.expectedHead,
        receiptRef,
      });
    },
    publishCodexCapacityStatus: publishCodexCapacityToSharedWorkspace,
    sharedWorkspaceRoot,
    repoRoot,
    capacityPublicationTimestampUtc: new Date().toISOString(),
  });
}

async function runBattleBridgeGitHubCommandMailboxCore({ now = () => new Date() } = {}) {
  if (process.platform !== 'win32') return { ok: false, blocker: 'WINDOWS_REQUIRED' };
  if (repoRoot.toLowerCase() !== expectedRepoRoot.toLowerCase()) {
    return { ok: false, blocker: 'CANONICAL_CHECKOUT_REQUIRED', repoRoot, expectedRepoRoot };
  }
  const openingGenerationDecision = decideMailboxProcessGeneration(
    MAILBOX_PROCESS_SOURCE_HEAD,
    readMailboxCheckoutHead(),
  );
  if (openingGenerationDecision) {
    return Object.freeze({
      ok: true,
      verdict: 'COMMAND_BATCH_GENERATION_ROLLOVER',
      finalVerdict: 'MAILBOX_PROCESS_GENERATION_ROLLOVER',
      selectedCount: 0,
      executedCount: 0,
      readyCount: 0,
      deferredCount: 0,
      generationBoundaryDeferredCount: 0,
      processGenerationBoundary: Object.freeze({
        beforeIndex: 0,
        afterIndex: null,
        requestId: '',
        operation: '',
        ...openingGenerationDecision,
      }),
      controlCount: 0,
      observationCount: 0,
      blockedCount: 0,
      doneCount: 0,
      maxConcurrencyObserved: 0,
      controlSerialized: true,
      duplicateWorkerAllowed: false,
    });
  }
  const state = loadState();
  const publicationBudget = createBoundedMailboxReceiptPublisher();
  const publicationOutbox = flushMailboxReceiptPublicationOutbox(state, {
    publish: publicationBudget.publish,
  });
  bootstrapMailboxExecutionHistory(state);
  const rotationActive = state.mailboxRotation && !['VERIFIED', 'CANCELLED'].includes(state.mailboxRotation.phase);
  // A source-bound CANCEL must remain executable even if Actions inventory
  // collection is slow or unavailable. The bounded window cannot certify drain.
  const boundedComments = loadBoundedMailboxComments();
  const cancellation = rotationActive
    ? prepareBoundedMailboxRotationCancelPoll(state, boundedComments) : null;
  const comments = cancellation ? cancellation.comments
    : rotationActive ? loadCompleteMailboxComments(CANONICAL_MAILBOX_ISSUE) : boundedComments;
  const currentHead = readGitHubMainHead();
  if (rotationActive && !cancellation) {
    await refreshMailboxRotationActionsEvidence({ state, sourceHead: currentHead,
      readActions: readRotationActions, persist: saveState, now: () => now().toISOString() });
  }
  const rotationPoll = cancellation || prepareMailboxRotationPoll(state, comments, {
    // Full predecessor history is already authenticated for the active epoch;
    // avoid reading its 25 pages a second time in this polling cycle.
    now, sourceHead: currentHead, persist: saveState,
    readComments: issueNumber => issueNumber === CANONICAL_MAILBOX_ISSUE
      ? comments : loadCompleteMailboxComments(issueNumber),
    approvedUpdateHead: state.mailboxRotation && currentHead !== MAILBOX_PROCESS_SOURCE_HEAD
      ? approvedRotationUpdateHead(state.mailboxRotation, currentHead) : '',
  });
  saveState(state);
  const batch = selectBattleBridgeGitHubCommandBatch(rotationPoll.comments, {
    consumedRequestIds: rotationPoll.consumedRequestIds,
    now: now(),
    maxBatch: 1,
    currentHead,
  });
  const rejectedTerminal = terminalizeRejectedMailboxCommands(state, batch.terminalRejections, {
    now,
    publish: publicationBudget.publish,
    ledger: executionLedger,
  });
  if (batch.verdict === 'NO_COMMAND_READY') return Object.freeze({
    ...batch,
    terminalizedRejectionCount: rejectedTerminal.length,
    receiptPublicationOutbox: publicationOutbox,
    receiptPublicationBudget: publicationBudget.snapshot(),
    rotationDeferredCount: rotationPoll.deferredRequestIds.length,
    mailboxRotation: projectMailboxRotation(state.mailboxRotation, state.mailboxRotationInventory),
  });
  if (!batch.ok) return batch;

  const accepted = new Map();
  const executionBatch = await executeBattleBridgeGitHubCommandBatch(batch, {
    now,
    shouldYieldBeforeExecute: async () => decideMailboxProcessGeneration(
      MAILBOX_PROCESS_SOURCE_HEAD,
      readMailboxCheckoutHead(),
    ),
    preflightCommand: async (selected) => {
      const freshVerification = verifyFreshSelectedMailboxCommand(selected, { now: now() });
      if (!freshVerification.ok) return freshVerification;
      return preflightMailboxControlExpectedHead(selected);
    },
    beforeExecute: async (selected) => {
      executionLedger.reserve(selected.command);
      const acceptedAt = now().toISOString();
      const receipt = buildBattleBridgeGitHubCommandReceipt({
        command: selected.command,
        state: 'ACCEPTED',
        acceptedAt,
        heartbeatAt: acceptedAt,
        proofRefs: [selected.commentUrl],
        processSourceHead: MAILBOX_PROCESS_SOURCE_HEAD,
      });
      const receiptLocation = writeReceipt(receipt);
      checkpointAcceptedMailboxReceipt(state, receipt);
      const publishable = { ...receipt, receiptRef: receiptLocation.ref };
      checkpointMailboxReceiptPublication(state, receipt, publicationBudget.publish(publishable));
      accepted.set(selected.command.requestId, Object.freeze({ acceptedAt, receiptLocation }));
    },
    executeCommand: async (selected) => {
      const prepared = accepted.get(selected.command.requestId);
      let acceptedReceipt = buildBattleBridgeGitHubCommandReceipt({
        command: selected.command,
        state: 'ACCEPTED',
        acceptedAt: prepared.acceptedAt,
        heartbeatAt: prepared.acceptedAt,
        proofRefs: [selected.commentUrl],
        processSourceHead: MAILBOX_PROCESS_SOURCE_HEAD,
      });
      const renew = () => {
        const renewed = renewAcceptedMailboxReceiptHeartbeat(
          state,
          acceptedReceipt,
          now().toISOString(),
        );
        acceptedReceipt = renewed.receipt;
      };
      const heartbeatTimer = setInterval(renew, 60_000);
      heartbeatTimer?.unref?.();
      try {
        return await executeSelectedMailboxCommand(selected, prepared.receiptLocation.ref, state);
      } finally {
        clearInterval(heartbeatTimer);
      }
    },
    onTerminal: async (selected, execution) => {
      const prepared = accepted.get(selected.command.requestId) || null;
      const terminalExecution = await ensureProgrammeAuthorityTerminalTelemetry(
        selected.command,
        execution,
      );
      const completedAt = now().toISOString();
      const receipt = buildBattleBridgeGitHubCommandReceipt({
        command: selected.command,
        state: terminalExecution.ok ? 'DONE' : 'BLOCKED',
        acceptedAt: prepared?.acceptedAt || '',
        heartbeatAt: completedAt,
        completedAt,
        result: terminalExecution,
        blocker: terminalExecution.blocker || terminalExecution.result?.blocker || '',
        proofRefs: [selected.commentUrl, prepared?.receiptLocation?.ref].filter(Boolean),
        processSourceHead: MAILBOX_PROCESS_SOURCE_HEAD,
      });
      executionLedger.complete(receipt);
      const receiptLocation = writeReceipt(receipt);
      checkpointTerminalMailboxReceipt(state, receipt);
      const publishable = { ...receipt, receiptRef: receiptLocation.ref };
      checkpointMailboxReceiptPublication(state, receipt, publicationBudget.publish(publishable));
      return Object.freeze({ receipt, execution: terminalExecution, receiptLocation });
    },
    shouldYieldAfterTerminal: shouldRolloverMailboxGenerationAfterTerminal,
  });

  const terminal = executionBatch.results.map(({ entry, result }) => Object.freeze({
    requestId: entry.command.requestId,
    operation: entry.command.operation,
    partition: entry.partition,
    state: result.receipt.state,
    blocker: result.receipt.blocker || '',
    receiptRef: result.receiptLocation.ref,
  }));
  const generationBoundaryDeferredCount = Number(executionBatch.generationBoundaryDeferredCount || 0);
  const totalDeferredCount = batch.deferredCount + generationBoundaryDeferredCount;
  state.lastBatch = {
    completedAt: now().toISOString(),
    requestIds: terminal.map((item) => item.requestId),
    selectedCount: batch.selectedCount,
    executedCount: executionBatch.executedCount,
    terminalizedCount: executionBatch.terminalizedCount,
    deferredCount: totalDeferredCount,
    generationBoundaryDeferredCount,
    processGenerationBoundary: executionBatch.processGenerationBoundary,
    controlCount: batch.controlCount,
    observationCount: batch.observationCount,
    maxConcurrencyObserved: executionBatch.maxConcurrencyObserved,
  };
  saveState(state);

  const blockedCount = terminal.filter((item) => item.state === 'BLOCKED').length;
  return Object.freeze({
    ok: true,
    verdict: 'COMMAND_BATCH_COMPLETE',
    finalVerdict: executionBatch.processGenerationBoundary
      ? 'MAILBOX_PROCESS_GENERATION_ROLLOVER'
      : (blockedCount === 0 ? 'MAILBOX_BATCH_DRAINED' : 'MAILBOX_BATCH_DRAINED_WITH_BLOCKERS'),
    selectedCount: batch.selectedCount,
    executedCount: executionBatch.executedCount,
    terminalizedCount: executionBatch.terminalizedCount,
    readyCount: batch.readyCount,
    deferredCount: totalDeferredCount,
    generationBoundaryDeferredCount,
    processGenerationBoundary: executionBatch.processGenerationBoundary,
    controlCount: batch.controlCount,
    observationCount: batch.observationCount,
    blockedCount,
    doneCount: terminal.length - blockedCount,
    maximumBatchSize: BATTLE_BRIDGE_MAILBOX_MAX_BATCH,
    maxConcurrencyObserved: executionBatch.maxConcurrencyObserved,
    controlSerialized: true,
    duplicateWorkerAllowed: false,
    terminalizedRejectionCount: rejectedTerminal.length,
    receiptPublicationOutbox: publicationOutbox,
    receiptPublicationBudget: publicationBudget.snapshot(),
    terminal: Object.freeze(terminal),
  });
}

export async function runBattleBridgeGitHubCommandMailbox({ now = () => new Date() } = {}) {
  if (process.platform !== 'win32') return { ok: false, blocker: 'WINDOWS_REQUIRED' };
  const leaseBefore = verifyMailboxOutboxGuardLease();
  if (!leaseBefore.ok) return Object.freeze({
    ok: false,
    blocker: leaseBefore.blocker,
    finalVerdict: 'MAILBOX_COMMAND_POLL_BLOCKED',
    duplicateWorkerAllowed: false,
    arbitraryShellAllowed: false,
    sourceMutationAccess: false,
  });
  const result = await runBattleBridgeGitHubCommandMailboxCore({ now });
  const leaseAfter = verifyMailboxOutboxGuardLease();
  if (!leaseAfter.ok) return Object.freeze({
    ok: false,
    blocker: leaseAfter.blocker,
    finalVerdict: 'MAILBOX_COMMAND_POLL_BLOCKED',
    duplicateWorkerAllowed: false,
    arbitraryShellAllowed: false,
    sourceMutationAccess: false,
  });
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runBattleBridgeGitHubCommandMailbox()
    .then((result) => {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      process.exitCode = result?.ok === false ? 1 : 0;
    })
    .catch((error) => {
      process.stderr.write(`${error?.stack || error?.message || String(error)}\n`);
      process.exitCode = 1;
    });
}
