import { projectGoalAdmissionRequiredTestsV1, projectStrengthenedRetryTestsV1 } from './goalAdmissionRequiredTestsV1.mjs';
import { isModelTransportFailureV1, modelTransportFailureProofMatchesV1 } from './modelTransportFailureRetryV1.mjs';
import { isKnownMalformedPatchRetryV1, knownMalformedPatchEvidenceMatchesV1 } from './knownMalformedPatchRetryV1.mjs';
import { validateExternalMergeObservationV1, hasExternalMergeObservationV1 } from './externalMergeObservationV1.mjs';

const MAX_REPAIR_ROUNDS = 3;
const SHA40_PATTERN = /^[a-f0-9]{40}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const MISSION_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{2,127}$/;
const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SAFE_BRANCH_PATTERN = /^(?:codex|openclaw|orchestrator)\/[a-z0-9][a-z0-9._/-]{2,127}$/;
const FORBIDDEN_PATH_PATTERN = /^(?:apps\/stephanos\/dist|stephanos-server\/data|runtime|runtime-data|root-data|root data|data|tmp)(?:\/|$)|(^|\/)(?:\.git|node_modules)(\/|$)|(^|\/)\.env(\.|$)|\.(pem|pfx|key)$/i;
const RECEIPT_PATH_PATTERN = /^(?:proof|proofs|receipts|evidence\/receipts)\//;

export const MISSION_ORCHESTRATOR_SCHEMA_VERSION = 'stephanos.mission-orchestrator.v1';
export const MISSION_ORCHESTRATOR_EVENT_SCHEMA_VERSION = 'stephanos.mission-orchestrator-event.v1';
export const MISSION_ORCHESTRATOR_MAX_REPAIR_ROUNDS = MAX_REPAIR_ROUNDS;
export const RETRYABLE_AGENT_FAILURE_BLOCKERS = Object.freeze([
  'PROVIDER_NEUTRAL_MODEL_RESULT_INVALID_JSON',
  'PROVIDER_NEUTRAL_MODEL_STRUCTURED_EDITS_MISSING',
  'PROVIDER_NEUTRAL_MODEL_PATCH_MISSING',
  'SOURCE_ARTIFACT_DIFF_CHECK_FAILED',
]);
const RETRYABLE_AGENT_FAILURE_BLOCKER_SET = new Set(RETRYABLE_AGENT_FAILURE_BLOCKERS);
const RETRYABLE_AGENT_FAILURE_PATH_PREFIXES = Object.freeze([
  'PROVIDER_NEUTRAL_STRUCTURED_EDIT_CONTENT_INVALID:',
]);
export const MISSION_CONTINUITY_PARKING_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  PARKED_BLOCKED: 'PARKED_BLOCKED',
  REENTRY_READY: 'REENTRY_READY',
});

function text(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function list(value) {
  return Array.isArray(value) ? value.filter(Boolean) : [];
}

function unique(values) {
  return [...new Set(values)];
}

export function isRetryableAgentFailureBlocker(value, requiredTests = []) {
  const blocker = text(value);
  if (isModelTransportFailureV1(blocker)) return true;
  const testPrefix = 'PROVIDER_NEUTRAL_TEST_FAILED:';
  if (blocker.startsWith(testPrefix)) {
    const plan = projectGoalAdmissionRequiredTestsV1(requiredTests);
    return plan.valid && plan.supplied && plan.commands.includes(blocker.slice(testPrefix.length));
  }
  if (RETRYABLE_AGENT_FAILURE_BLOCKER_SET.has(blocker)) return true;
  return RETRYABLE_AGENT_FAILURE_PATH_PREFIXES.some((prefix) => {
    if (!blocker.startsWith(prefix) || blocker.length <= prefix.length) return false;
    return !isUnsafePath(blocker.slice(prefix.length));
  });
}

// Parking releases a construction slot; it must not change the existing bounded
// failure policy. Custody, clean worktree, CAS, acceptance and budget remain
// separate retry gates. This predicate is shared by selection and reduction.
export function isRetryableParkedAgentFailure(blockers, requiredTests = []) {
  return Array.isArray(blockers) && blockers.length > 0
    && blockers.every(reason => isRetryableAgentFailureBlocker(reason, requiredTests));
}

function normalizePath(value) {
  return text(value).replace(/\\/g, '/').replace(/^\.\/+/, '');
}

function isUnsafePath(value) {
  const path = normalizePath(value);
  return !path
    || path.startsWith('/')
    || /^[a-z]:\//i.test(path)
    || path.split('/').includes('..')
    || FORBIDDEN_PATH_PATTERN.test(path)
    || /secret|token/i.test(path);
}

function scopeAllowsPath(scope, value) {
  const normalizedScope = normalizePath(scope);
  const path = normalizePath(value);
  const scopeIdentity = normalizedScope.toLowerCase();
  const pathIdentity = path.toLowerCase();
  if (scopeIdentity === '**') return !isUnsafePath(path);
  if (scopeIdentity === pathIdentity) return true;
  if (scopeIdentity.endsWith('/**')) {
    const base = scopeIdentity.slice(0, -3);
    return pathIdentity === base || pathIdentity.startsWith(`${base}/`);
  }
  return false;
}

// A repaired failed-task plan may reduce mutation authority, never enlarge it.
// Evaluate containment with the same path semantics used at result ingestion.
function validMissionSourceScope(value) {
  return typeof value === 'string' && value === normalizePath(value)
    && !isUnsafePath(value)
    && (value === '**' || /^[A-Za-z0-9._/-]+(?:\/\*\*)?$/.test(value))
    && !value.split('/').some(part => !part || part === '.')
    && !value.replace(/\/\*\*$/, '').includes('*');
}

export function projectNarrowedMissionSourceScopeV1(previous, next) {
  const invalid = () => Object.freeze({ valid: false, allowedFiles: Object.freeze([]) });
  if (!Array.isArray(previous) || !previous.length || !Array.isArray(next) || !next.length
      || [...previous].some(value => value !== '**' && !validMissionSourceScope(value))
      || [...next].some(value => value === '**' || !validMissionSourceScope(value))) return invalid();
  const allowedFiles = [...new Set(next)];
  if (new Set(allowedFiles.map(value => value.toLowerCase())).size !== allowedFiles.length) return invalid();
  for (const candidate of allowedFiles) {
    const recursive = candidate.endsWith('/**');
    const base = recursive ? candidate.slice(0, -3) : candidate;
    if (!previous.some(scope => scopeAllowsPath(scope, base)
        && (!recursive || scope === '**' || scope.endsWith('/**')))) return invalid();
  }
  return Object.freeze({ valid: true, allowedFiles: Object.freeze(allowedFiles) });
}

function iso(value, fallback = '') {
  const parsed = Date.parse(text(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : fallback;
}

function nowIso(options = {}) {
  return options.now instanceof Date ? options.now.toISOString() : new Date().toISOString();
}

function clone(value) {
  return structuredClone(value);
}

function missionKind(input = {}) {
  const explicit = text(input.missionKind).toLowerCase();
  if (['implementation', 'live-runtime-investigation', 'github-operation'].includes(explicit)) return explicit;
  const intent = `${text(input.operatorIntent)} ${text(input.intendedOutcome)}`.toLowerCase();
  if (/browser|runtime|live.*inspect|screenshot|investigat/.test(intent) && !/implement|edit|write|build|fix/.test(intent)) {
    return 'live-runtime-investigation';
  }
  if (/implement|edit|write|build|fix|repair|code|patch/.test(intent)) return 'implementation';
  if (/pull request|github|merge|branch|worktree|check/.test(intent)) return 'github-operation';
  return 'unknown';
}

function exactMergeApproval(prNumber, headSha) {
  return `APPROVE_OPENCLAW_SQUASH_MERGE:${prNumber}:${headSha}`;
}

function validReceipt(receipt = {}) {
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) return false;
  if (!text(receipt.requirement) || !text(receipt.source) || !text(receipt.evidenceType) || receipt.verified !== true) return false;
  if (SHA256_PATTERN.test(text(receipt.sha256))) return true;
  if (SHA256_PATTERN.test(text(receipt.commandOutputHash))) return true;
  if (Number.isInteger(receipt.exitCode) && receipt.exitCode === 0) return true;
  const path = normalizePath(receipt.receiptPath);
  return Boolean(path) && RECEIPT_PATH_PATTERN.test(path) && !isUnsafePath(path);
}

function sanitizeReceipt(receipt = {}) {
  if (!validReceipt(receipt)) return null;
  const sanitized = {
    receiptId: text(receipt.receiptId || receipt.id, `receipt-${text(receipt.requirement).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`),
    requirement: text(receipt.requirement),
    source: text(receipt.source),
    evidenceType: text(receipt.evidenceType),
    verified: true,
    createdAt: iso(receipt.createdAt),
  };
  if (SHA256_PATTERN.test(text(receipt.sha256))) sanitized.sha256 = text(receipt.sha256);
  if (SHA256_PATTERN.test(text(receipt.commandOutputHash))) sanitized.commandOutputHash = text(receipt.commandOutputHash);
  if (Number.isInteger(receipt.exitCode) && receipt.exitCode === 0) sanitized.exitCode = 0;
  if (RECEIPT_PATH_PATTERN.test(normalizePath(receipt.receiptPath))) sanitized.receiptPath = normalizePath(receipt.receiptPath);
  return sanitized;
}

function normalizedRequirement(value) {
  return text(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function evidenceSatisfied(state) {
  return state.requiredEvidence.every((requirement) => state.evidenceReceipts.some(
    (receipt) => normalizedRequirement(receipt.requirement) === normalizedRequirement(requirement),
  ));
}

function checksPassing(checks = []) {
  const required = checks.filter((check) => check.required !== false);
  return required.length > 0 && required.every((check) => ['success', 'neutral', 'skipped'].includes(text(check.status).toLowerCase()));
}

function checksFailing(checks = []) {
  return checks.some((check) => check.required !== false && ['failure', 'failed', 'cancelled', 'timed_out', 'action_required'].includes(text(check.status).toLowerCase()));
}

function deploymentComplete(deployment = {}) {
  return ['sync', 'build', 'verify', 'restart'].every((step) => deployment[step]?.status === 'success');
}

function defaultContinuity() {
  return {
    parkingStatus: MISSION_CONTINUITY_PARKING_STATUS.ACTIVE,
    parkedAt: '',
    sourcePhase: '',
    reason: '',
    repairOwner: '',
    repairRef: '',
    reentryReadyAt: '',
    lastRepairReceiptId: '',
    pendingResolvedBlockers: [],
    reentryCount: 0,
    history: [],
  };
}

function ensureContinuity(state) {
  const existing = state.continuity && typeof state.continuity === 'object' ? state.continuity : {};
  const parkingStatus = Object.values(MISSION_CONTINUITY_PARKING_STATUS).includes(text(existing.parkingStatus).toUpperCase())
    ? text(existing.parkingStatus).toUpperCase()
    : MISSION_CONTINUITY_PARKING_STATUS.ACTIVE;
  state.continuity = {
    ...defaultContinuity(),
    ...existing,
    parkingStatus,
    pendingResolvedBlockers: unique(list(existing.pendingResolvedBlockers).map(text)),
    reentryCount: Number.isSafeInteger(existing.reentryCount) && existing.reentryCount >= 0 ? existing.reentryCount : 0,
    history: Array.isArray(existing.history) ? existing.history : [],
  };
  return state.continuity;
}

function activeAgentForPhase(state) {
  const phase = state.currentPhase;
  if (['CREATE_WORKTREE', 'GITHUB_COMMIT', 'GITHUB_PUSH', 'OPEN_PULL_REQUEST', 'CHECK_PULL_REQUEST', 'MERGE_PULL_REQUEST', 'LOCAL_DEPLOYMENT'].includes(phase)) {
    return { agentId: 'openclaw-standalone', label: 'OpenClaw Standalone', role: 'signed-executor', status: 'ready' };
  }
  if (phase === 'AGENT_IMPLEMENTATION') {
    const adapter = text(state.dispatch?.adapter, 'codex');
    return { agentId: adapter, label: adapter, role: 'source-writer', status: state.dispatch?.status === 'running' ? 'running' : 'ready' };
  }
  if (phase === 'LIVE_RUNTIME_INVESTIGATION') return { agentId: 'openclaw-standalone', label: 'OpenClaw Standalone', role: 'read-only-inspector', status: 'ready' };
  if (phase === 'VERIFYING') return { agentId: 'verification-judge', label: 'Verification Judge', role: 'evidence-judge', status: 'ready' };
  return { agentId: 'none', label: 'None', role: 'none', status: 'idle' };
}

function derivePhase(state) {
  if (state.cancelled) return 'CANCELLED';
  if (state.blockers.length) return 'BLOCKED';
  if (hasExternalMergeObservationV1(state)) return 'VERIFYING';
  if (state.currentMainAcceptance?.verified === true) return 'COMPLETE';
  if (state.missionKind === 'live-runtime-investigation') {
    if (!state.dispatch.startedAt) return 'LIVE_RUNTIME_INVESTIGATION';
    if (state.dispatch.status === 'running') return 'LIVE_RUNTIME_INVESTIGATION';
    return evidenceSatisfied(state) ? 'COMPLETE' : 'VERIFYING';
  }
  if (!state.git.worktreeReady) return 'CREATE_WORKTREE';
  if (!state.dispatch.startedAt || state.dispatch.status === 'running') return 'AGENT_IMPLEMENTATION';
  if (state.dispatch.status !== 'complete') return 'BLOCKED';
  if (!evidenceSatisfied(state)) return 'VERIFYING';
  if (!state.git.commitSha) return 'GITHUB_COMMIT';
  if (!state.git.pushed) return 'GITHUB_PUSH';
  if (!state.pullRequest.number) return 'OPEN_PULL_REQUEST';
  if (checksFailing(state.pullRequest.checks)) {
    return state.repair.currentRound >= MAX_REPAIR_ROUNDS ? 'BLOCKED' : 'REPAIR_REQUIRED';
  }
  if (!checksPassing(state.pullRequest.checks)) return 'CHECK_PULL_REQUEST';
  if (state.approval.status !== 'approved') return 'AWAITING_OPERATOR_APPROVAL';
  if (!state.pullRequest.merged) return 'MERGE_PULL_REQUEST';
  if (!deploymentComplete(state.deployment)) return 'LOCAL_DEPLOYMENT';
  return 'COMPLETE';
}

function nextActionForPhase(state) {
  if (state.currentPhase === 'VERIFYING' && hasExternalMergeObservationV1(state)) {
    return { type: 'RECONCILE_GOAL_ACCEPTANCE', owner: 'Verification Judge', approvalRequired: false,
      sourceIntegrationObserved: true, historicalApprovalProven: false, runtimeMutationAuthority: false };
  }
  const actions = {
    CREATE_WORKTREE: { type: 'OPENCLAW_SIGNED_OPERATION', operation: 'create-worktree', owner: 'OpenClaw', approvalRequired: false },
    AGENT_IMPLEMENTATION: { type: 'DISPATCH_AGENT', adapter: text(state.dispatch?.adapter, 'codex'), owner: text(state.dispatch?.adapter, 'codex'), approvalRequired: false },
    LIVE_RUNTIME_INVESTIGATION: { type: 'DISPATCH_AGENT', adapter: 'openclaw-readonly', owner: 'OpenClaw', approvalRequired: false },
    VERIFYING: { type: 'COLLECT_AND_JUDGE_EVIDENCE', owner: 'Verification Judge', approvalRequired: false },
    GITHUB_COMMIT: { type: 'OPENCLAW_SIGNED_OPERATION', operation: 'commit', owner: 'OpenClaw', approvalRequired: false },
    GITHUB_PUSH: { type: 'OPENCLAW_SIGNED_OPERATION', operation: 'push', owner: 'OpenClaw', approvalRequired: false },
    OPEN_PULL_REQUEST: { type: 'OPENCLAW_SIGNED_OPERATION', operation: 'open-pr', owner: 'OpenClaw', approvalRequired: false },
    CHECK_PULL_REQUEST: { type: 'OPENCLAW_SIGNED_OPERATION', operation: 'check-pr', owner: 'OpenClaw', approvalRequired: false },
    REPAIR_REQUIRED: { type: 'DISPATCH_REPAIR', adapter: text(state.dispatch?.adapter, 'codex'), owner: text(state.dispatch?.adapter, 'codex'), approvalRequired: false },
    AWAITING_OPERATOR_APPROVAL: { type: 'REQUEST_OPERATOR_APPROVAL', owner: 'Operator', approvalRequired: true, requiredToken: state.approval.requiredToken },
    MERGE_PULL_REQUEST: { type: 'OPENCLAW_SIGNED_OPERATION', operation: 'merge-pr', owner: 'OpenClaw', approvalRequired: true },
    LOCAL_DEPLOYMENT: { type: 'OPENCLAW_LOCAL_DEPLOYMENT', operation: 'sync-build-verify-restart', owner: 'OpenClaw', approvalRequired: false },
    COMPLETE: { type: 'NONE', owner: 'none', approvalRequired: false },
    BLOCKED: { type: 'STOP_AND_REPORT_BLOCKERS', owner: 'Operator', approvalRequired: true },
    CANCELLED: { type: 'NONE', owner: 'none', approvalRequired: false },
  };
  return actions[state.currentPhase] || actions.BLOCKED;
}

function refreshDerivedState(state, timestamp) {
  const continuity = ensureContinuity(state);
  state.currentPhase = derivePhase(state);
  if (state.currentPhase === 'BLOCKED' && state.repair.currentRound >= MAX_REPAIR_ROUNDS && !state.blockers.includes('Maximum repair rounds reached.')) {
    state.blockers.push('Maximum repair rounds reached.');
  }
  if (continuity.parkingStatus !== MISSION_CONTINUITY_PARKING_STATUS.ACTIVE) {
    state.activeAgent = { agentId: 'none', label: 'None', role: 'none', status: 'idle' };
    state.activeWriter = 'none';
    state.nextAction = continuity.parkingStatus === MISSION_CONTINUITY_PARKING_STATUS.REENTRY_READY
      ? { type: 'WAIT_FOR_SCHEDULER_REENTRY', owner: 'Mission Scheduler', approvalRequired: false }
      : { type: 'WAIT_FOR_REPAIR_PROOF', owner: text(continuity.repairOwner, 'Continuity Controller'), approvalRequired: false };
    state.updatedAt = timestamp;
    state.finalVerdict = continuity.parkingStatus;
    state.operatorActionRequired = state.currentPhase === 'AWAITING_OPERATOR_APPROVAL'
      || text(continuity.repairOwner).toLowerCase() === 'operator';
    return state;
  }
  state.activeAgent = activeAgentForPhase(state);
  state.activeWriter = ['AGENT_IMPLEMENTATION', 'REPAIR_REQUIRED'].includes(state.currentPhase)
    ? (text(state.dispatch?.adapter, 'codex') === 'codex' ? 'Codex' : text(state.dispatch?.adapter, 'codex'))
    : 'none';
  state.nextAction = nextActionForPhase(state);
  state.updatedAt = timestamp;
  state.finalVerdict = state.currentPhase === 'COMPLETE' ? 'MISSION_ORCHESTRATOR_COMPLETE' : state.currentPhase;
  state.operatorActionRequired = ['AWAITING_OPERATOR_APPROVAL', 'BLOCKED'].includes(state.currentPhase);
  return state;
}

function block(state, reason, timestamp) {
  if (reason && !state.blockers.includes(reason)) state.blockers.push(reason);
  return refreshDerivedState(state, timestamp);
}

// Intake and read-only readiness share these existing checks. This projection
// does not create a mission, derive lifecycle or grant execution authority.
export function projectMissionOrchestratorInputValidationV1(input = {}) {
  const resolvedMissionKind = missionKind(input);
  const missionId = text(input.missionId).toLowerCase();
  const allowedFiles = unique(list(input.allowedFiles).map(normalizePath));
  const blockers = [];
  if (!MISSION_ID_PATTERN.test(missionId)) blockers.push('Mission id is missing or invalid.');
  if (!text(input.operatorIntent)) blockers.push('Operator intent is required.');
  if (!text(input.intendedOutcome)) blockers.push('Intended outcome is required.');
  if (!REPOSITORY_PATTERN.test(text(input.repository))) blockers.push('Repository must use owner/name form.');
  if (resolvedMissionKind === 'unknown') blockers.push('Mission kind could not be resolved safely.');
  if (resolvedMissionKind === 'implementation' && !allowedFiles.length) blockers.push('Implementation requires explicit allowed files.');
  const unsafeFiles = allowedFiles.filter(isUnsafePath);
  if (unsafeFiles.length) blockers.push(`Allowed files contain forbidden paths: ${unsafeFiles.join(', ')}`);
  if (!list(input.requiredEvidence).length) blockers.push('Required evidence must be declared before dispatch.');
  if (!list(input.requiredTests).length && resolvedMissionKind === 'implementation') blockers.push('Implementation requires explicit tests.');

  const branch = text(input.branch || `orchestrator/${missionId}`);
  if (!SAFE_BRANCH_PATTERN.test(branch)) blockers.push('Mission branch is missing or outside the approved agent branch families.');
  return Object.freeze({ missionKind: resolvedMissionKind, missionId, branch,
    allowedFiles: Object.freeze(allowedFiles),
    requiredEvidence: Object.freeze(unique(list(input.requiredEvidence).map(text))),
    requiredTests: Object.freeze(unique(list(input.requiredTests).map(text))),
    blockers: Object.freeze(blockers), valid: blockers.length === 0 });
}

// Validate an existing record without manufacturing intake defaults or resetting
// custody. Capacity selection is still separate from authenticated pickup.
export function projectMissionOrchestratorSourceAdmissionV1(state = {}) {
  const mission = state && typeof state === 'object' && !Array.isArray(state) ? state : {};
  const intake = projectMissionOrchestratorInputValidationV1({ ...mission, branch: mission.git?.branch });
  const blockers = [...intake.blockers];
  if (mission.schemaVersion !== MISSION_ORCHESTRATOR_SCHEMA_VERSION) blockers.push('Canonical mission state schema is not proven.');
  if (mission.missionKind !== 'implementation') blockers.push('Existing implementation mission kind is not proven.');
  if (mission.missionId !== intake.missionId) blockers.push('Canonical mission identity is not proven.');
  if (typeof mission.git?.branch !== 'string' || mission.git.branch !== intake.branch) blockers.push('Existing mission branch is not proven; intake defaults cannot supply it.');
  for (const field of ['allowedFiles', 'requiredTests', 'requiredEvidence']) {
    if (!Array.isArray(mission[field]) || JSON.stringify(mission[field]) !== JSON.stringify(intake[field])) {
      blockers.push(`Existing mission ${field} is not canonical.`);
    }
  }
  if (!intake.allowedFiles.every(value => value === '**' || validMissionSourceScope(value))) blockers.push('Existing mission source scope is not canonical.');
  const tests = projectGoalAdmissionRequiredTestsV1(mission.requiredTests);
  if (!tests.valid || !tests.supplied) blockers.push('Existing mission test plan is not admissible.');
  if (!Array.isArray(mission.blockers) || mission.blockers.length) blockers.push('Existing mission blockers are unresolved or unproven.');
  if (mission.cancelled !== false) blockers.push('Existing mission cancellation state is not proven clear.');
  if (mission.continuity?.parkingStatus !== MISSION_CONTINUITY_PARKING_STATUS.ACTIVE) blockers.push('Existing mission continuity is not active.');
  if (mission.dispatch?.status !== 'pending') blockers.push('Existing mission dispatch is not pending; preserve its current custody.');
  let derivedPhase = '';
  try { derivedPhase = derivePhase(mission); } catch { /* Incomplete state cannot prove a source phase. */ }
  if (!['AGENT_IMPLEMENTATION', 'REPAIR_REQUIRED'].includes(mission.currentPhase) || mission.currentPhase !== derivedPhase) {
    blockers.push('Existing mission source phase is not proven by canonical lifecycle.');
  }
  return Object.freeze({ valid: blockers.length === 0, blockers: Object.freeze(unique(blockers)) });
}

export function createMissionOrchestratorState(input = {}, options = {}) {
  const timestamp = nowIso(options);
  const validation = projectMissionOrchestratorInputValidationV1(input);
  const { missionId, branch, allowedFiles, missionKind: resolvedMissionKind } = validation;
  const blockers = [...validation.blockers];
  const state = {
    schemaVersion: MISSION_ORCHESTRATOR_SCHEMA_VERSION,
    missionId,
    title: text(input.title, text(input.intendedOutcome, 'Untitled mission')),
    operatorIntent: text(input.operatorIntent),
    intendedOutcome: text(input.intendedOutcome),
    missionKind: resolvedMissionKind,
    createdAt: timestamp,
    updatedAt: timestamp,
    currentPhase: 'INTAKE',
    finalVerdict: 'INTAKE',
    revision: 0,
    repository: text(input.repository),
    repositoryRoot: text(input.repositoryRoot),
    baseBranch: text(input.baseBranch, 'main'),
    allowedFiles: allowedFiles.filter((path) => !isUnsafePath(path)),
    requiredEvidence: [...validation.requiredEvidence],
    requiredTests: [...validation.requiredTests],
    browserProofRequired: input.browserProofRequired === true,
    activeAgent: { agentId: 'none', label: 'None', role: 'none', status: 'idle' },
    supportingAgents: resolvedMissionKind === 'live-runtime-investigation'
      ? [{ agentId: 'codex', label: 'Codex', role: 'reviewer', status: 'waiting' }]
      : [{ agentId: 'openclaw-standalone', label: 'OpenClaw Standalone', role: 'github-executor-and-verifier', status: 'waiting' }],
    activeWriter: 'none',
    simultaneousWritersAllowed: false,
    dispatch: { adapter: resolvedMissionKind === 'live-runtime-investigation' ? 'openclaw-readonly' : 'codex', status: 'pending', startedAt: '', completedAt: '', resultId: '' },
    currentMainAcceptance: {
      verified: false,
      sourceRevision: '',
      canonicalMainHeadSha: '',
      worktreeHeadSha: '',
      acceptedAt: '',
      receiptId: '',
      headReceiptIds: [],
      testCommands: [],
    },
    sourcePublication: null,
    git: { branch, baseBranch: text(input.baseBranch, 'main'), worktreePath: text(input.worktreePath), worktreeReady: false, changedFiles: [], commitSha: '', pushed: false, clean: false },
    pullRequest: { number: null, url: '', headSha: '', state: 'none', mergeable: false, checks: [], merged: false, mergeCommitSha: '' },
    repair: { currentRound: 0, maximumRounds: MAX_REPAIR_ROUNDS, history: [] },
    approval: { status: 'not-requested', requiredToken: '', suppliedTokenHash: '', requestedAt: '', decidedAt: '' },
    evidenceReceipts: [],
    rejectedEvidenceCount: 0,
    deployment: { sync: { status: 'pending' }, build: { status: 'pending' }, verify: { status: 'pending' }, restart: { status: 'pending' } },
    continuity: defaultContinuity(),
    blockers,
    warnings: [],
    timeline: [{ eventType: 'MISSION_CREATED', timestamp, summary: 'Mission intake state created.' }],
    nextAction: { type: 'STOP_AND_REPORT_BLOCKERS', owner: 'Operator', approvalRequired: true },
    operatorActionRequired: blockers.length > 0,
    cancelled: false,
  };
  return refreshDerivedState(state, timestamp);
}

function appendReceipt(state, receipt) {
  const sanitized = sanitizeReceipt(receipt);
  if (!sanitized) {
    state.rejectedEvidenceCount += 1;
    return false;
  }
  const index = state.evidenceReceipts.findIndex((item) => item.receiptId === sanitized.receiptId);
  if (index >= 0) state.evidenceReceipts[index] = sanitized;
  else state.evidenceReceipts.push(sanitized);
  return true;
}

function normalizeChecks(checks) {
  return list(checks).map((check, index) => ({
    id: text(check.id || check.name, `check-${index + 1}`),
    name: text(check.name || check.id, `Check ${index + 1}`),
    status: text(check.status || check.state, 'unknown').toLowerCase(),
    required: check.required !== false,
    url: text(check.url),
    completedAt: iso(check.completedAt),
  }));
}

export function applyMissionOrchestratorEvent(currentState, event = {}, options = {}) {
  const timestamp = iso(event.timestamp, nowIso(options));
  const state = clone(currentState);
  ensureContinuity(state);
  if (state.schemaVersion !== MISSION_ORCHESTRATOR_SCHEMA_VERSION) return block(state, 'Mission orchestrator state schema is unsupported.', timestamp);
  if (event.schemaVersion && event.schemaVersion !== MISSION_ORCHESTRATOR_EVENT_SCHEMA_VERSION) return block(state, 'Mission orchestrator event schema is unsupported.', timestamp);
  if (text(event.missionId, state.missionId) !== state.missionId) return block(state, 'Event mission id does not match.', timestamp);
  if (['COMPLETE', 'CANCELLED'].includes(state.currentPhase)) return block(state, 'Terminal mission state cannot accept further events.', timestamp);

  const eventType = text(event.eventType).toUpperCase();
  state.revision += 1;
  state.timeline.push({ eventType, timestamp, summary: text(event.summary, eventType) });

  if (eventType === 'AGENT_FAILURE_RETRY_ADMITTED') {
    // The mission store authenticates this one registered failure under its lock.
    // Raw reducer data is never the production authorization boundary.
    const knownPatchRetry = isKnownMalformedPatchRetryV1(currentState);
    if (knownPatchRetry && !knownMalformedPatchEvidenceMatchesV1(event.retryKnownMalformedPatchProof,
      currentState, event.retryPlanSourceHead)) return block(state, 'Known malformed-patch retry requires native source and terminal evidence.', timestamp);
    const parkedRetry = state.continuity.parkingStatus === MISSION_CONTINUITY_PARKING_STATUS.PARKED_BLOCKED
      && (isRetryableParkedAgentFailure(state.blockers, state.requiredTests) || knownPatchRetry);
    if (state.continuity.parkingStatus !== MISSION_CONTINUITY_PARKING_STATUS.ACTIVE && !parkedRetry) return block(state, 'Retry admission requires active mission continuity or bounded parked agent failures.', timestamp);
    const transportRetry = state.blockers.some(isModelTransportFailureV1);
    if (transportRetry && (state.blockers.length !== 1
        || !SHA40_PATTERN.test(text(event.retryPlanSourceHead))
        || !modelTransportFailureProofMatchesV1(event.retryProviderFailureProof,
          state.missionId, state.dispatch.resultId, state.blockers[0]))) {
      return block(state, 'Model transport retry requires the exact failed provider terminal receipt and current owner plan.', timestamp);
    }
    const narrowedScope = event.retryAllowedFiles === undefined ? null
      : projectNarrowedMissionSourceScopeV1(state.allowedFiles, event.retryAllowedFiles);
    if (narrowedScope && (!narrowedScope.valid || !SHA40_PATTERN.test(text(event.retryPlanSourceHead)) || state.blockers.length !== 1
        || (state.blockers[0] !== 'SOURCE_ARTIFACT_DIFF_CHECK_FAILED' && !knownPatchRetry))) {
      return block(state, 'Retry scope reduction requires the original bounded source-diff failure and cannot widen authority.', timestamp);
    }
    const strengthened = event.retryRequiredTests === undefined ? null
      : projectStrengthenedRetryTestsV1(state.requiredTests, event.retryRequiredTests, narrowedScope?.allowedFiles || state.allowedFiles);
    if (((state.blockers.includes('SOURCE_ARTIFACT_DIFF_CHECK_FAILED') || knownPatchRetry) && (state.blockers.length !== 1 || !strengthened?.valid || (knownPatchRetry && !narrowedScope?.valid))) || (strengthened && !strengthened.valid)) {
      return block(state, 'Parked source retry requires strengthened independent acceptance without weakening the consumed plan.', timestamp);
    }
    if (state.currentPhase !== 'BLOCKED' || state.dispatch?.status !== 'failed') {
      return block(state, 'Retry admission requires a BLOCKED mission with a failed agent dispatch.', timestamp);
    }
    const retryableBlockers = unique(list(event.retryableBlockers).map(text));
    const retryable = reason => isRetryableAgentFailureBlocker(reason, state.requiredTests)
      || (knownPatchRetry && reason === currentState.blockers[0]);
    const currentRetryable = state.blockers.filter(retryable);
    const nonRetryable = state.blockers.filter((reason) => !retryable(reason));
    if (!retryableBlockers.length
      || retryableBlockers.some((reason) => !retryable(reason) || !state.blockers.includes(reason))
      || nonRetryable.length
      || retryableBlockers.length !== currentRetryable.length) {
      return block(state, 'Retry admission can only clear the complete current set of bounded retryable agent failures.', timestamp);
    }
    if (state.repair.currentRound >= MAX_REPAIR_ROUNDS) return block(state, 'Maximum repair rounds reached.', timestamp);
    if (!appendReceipt(state, event.receipt)) return block(state, 'Retry admission requires a valid deterministic scheduler receipt.', timestamp);
    state.repair.currentRound += 1;
    state.repair.history.push({
      round: state.repair.currentRound,
      startedAt: timestamp,
      retryableAgentFailures: retryableBlockers,
      retryReceiptId: text(event.receipt?.receiptId || event.receipt?.id),
      previousRequiredTests: [...state.requiredTests],
      ...(knownPatchRetry ? { retryKnownMalformedPatchProof: clone(event.retryKnownMalformedPatchProof) } : {}),
      ...(transportRetry ? { retryProviderFailureProof: clone(event.retryProviderFailureProof),
        retryPlanSourceHead: event.retryPlanSourceHead } : {}),
      ...(narrowedScope ? { previousAllowedFiles: [...state.allowedFiles], allowedFiles: [...narrowedScope.allowedFiles],
        retryPlanSourceHead: event.retryPlanSourceHead } : {}),
      previousDispatch: clone(state.dispatch),
      previousParkingStatus: state.continuity.parkingStatus,
      requiredTests: [...(strengthened?.commands || state.requiredTests)],
    });
    if (strengthened) state.requiredTests = [...strengthened.commands];
    if (narrowedScope) state.allowedFiles = [...narrowedScope.allowedFiles];
    if (parkedRetry) state.continuity = { ...state.continuity,
      parkingStatus: MISSION_CONTINUITY_PARKING_STATUS.ACTIVE,
      pendingResolvedBlockers: [],
      history: [...state.continuity.history, { eventType, timestamp,
        previousParkingStatus: MISSION_CONTINUITY_PARKING_STATUS.PARKED_BLOCKED,
        receiptId: text(event.receipt?.receiptId || event.receipt?.id) }],
    };
    state.blockers = state.blockers.filter((reason) => !retryableBlockers.includes(reason));
    state.dispatch = { ...state.dispatch, status: 'pending', startedAt: '', completedAt: '', resultId: '' };
  } else if (eventType === 'MISSION_PARKED_FOR_REPAIR') {
    if (state.continuity.parkingStatus !== MISSION_CONTINUITY_PARKING_STATUS.ACTIVE) return block(state, 'Mission is already continuity-parked.', timestamp);
    if (state.currentPhase !== 'BLOCKED') return block(state, 'Continuity repair parking requires the mission to be authoritatively BLOCKED first.', timestamp);
    if (!text(event.reason) || !text(event.repairOwner)) return block(state, 'Continuity parking requires a blocker reason and repair owner.', timestamp);
    if (state.dispatch?.status === 'running' && event.executionClaimReleased !== true) return block(state, 'A running dispatch cannot be parked until its execution claim is released.', timestamp);
    if (!appendReceipt(state, event.receipt)) return block(state, 'Continuity parking requires a valid deterministic stall/lease-release receipt.', timestamp);
    const sourcePhase = state.currentPhase;
    if (state.dispatch?.status === 'running') {
      state.dispatch = { ...state.dispatch, status: 'pending', startedAt: '', completedAt: '', resultId: '' };
    }
    state.continuity = {
      ...state.continuity,
      parkingStatus: MISSION_CONTINUITY_PARKING_STATUS.PARKED_BLOCKED,
      parkedAt: timestamp,
      sourcePhase,
      reason: text(event.reason),
      repairOwner: text(event.repairOwner),
      repairRef: text(event.repairRef),
      reentryReadyAt: '',
      lastRepairReceiptId: '',
      pendingResolvedBlockers: [],
      history: [...state.continuity.history, {
        eventType,
        timestamp,
        sourcePhase,
        reason: text(event.reason),
        repairOwner: text(event.repairOwner),
        repairRef: text(event.repairRef),
      }],
    };
  } else if (eventType === 'MISSION_REPAIR_PROVEN') {
    if (state.continuity.parkingStatus !== MISSION_CONTINUITY_PARKING_STATUS.PARKED_BLOCKED) return block(state, 'Repair proof can only target a repair-parked mission.', timestamp);
    const resolvedBlockers = unique(list(event.resolvedBlockers).map(text));
    const unknown = resolvedBlockers.filter((reason) => !state.blockers.includes(reason));
    if (unknown.length) return block(state, `Repair proof referenced unknown blockers: ${unknown.join(', ')}`, timestamp);
    if (!appendReceipt(state, event.receipt)) return block(state, 'Repair completion requires a valid deterministic receipt.', timestamp);
    const provenResolved = unique([...state.continuity.pendingResolvedBlockers, ...resolvedBlockers]);
    const remainingBlockers = state.blockers.filter((reason) => !provenResolved.includes(reason));
    const receiptId = text(event.receipt?.receiptId || event.receipt?.id);
    const ready = remainingBlockers.length === 0;
    state.continuity = {
      ...state.continuity,
      parkingStatus: ready ? MISSION_CONTINUITY_PARKING_STATUS.REENTRY_READY : MISSION_CONTINUITY_PARKING_STATUS.PARKED_BLOCKED,
      reentryReadyAt: ready ? timestamp : '',
      lastRepairReceiptId: receiptId,
      pendingResolvedBlockers: provenResolved,
      history: [...state.continuity.history, {
        eventType,
        timestamp,
        resolvedBlockers,
        remainingBlockers,
        receiptId,
      }],
    };
  } else if (eventType === 'MISSION_REENTERED') {
    if (state.continuity.parkingStatus !== MISSION_CONTINUITY_PARKING_STATUS.REENTRY_READY) return block(state, 'Mission re-entry requires fresh repair proof and REENTRY_READY state.', timestamp);
    if (event.capacityAvailable !== true) return block(state, 'Mission re-entry requires canonical scheduler capacity proof.', timestamp);
    const pendingResolved = unique(list(state.continuity.pendingResolvedBlockers).map(text));
    const unresolvedBlockers = state.blockers.filter((reason) => !pendingResolved.includes(reason));
    if (unresolvedBlockers.length) return block(state, 'Mission cannot re-enter while unproven blockers remain.', timestamp);
    if (!appendReceipt(state, event.receipt)) return block(state, 'Mission re-entry requires a valid scheduler-admission receipt.', timestamp);
    state.blockers = unresolvedBlockers;
    if (state.dispatch?.status === 'failed') {
      state.dispatch = { ...state.dispatch, status: 'pending', startedAt: '', completedAt: '', resultId: '' };
    }
    state.continuity = {
      ...state.continuity,
      parkingStatus: MISSION_CONTINUITY_PARKING_STATUS.ACTIVE,
      parkedAt: '',
      reason: '',
      repairOwner: '',
      repairRef: '',
      reentryReadyAt: '',
      pendingResolvedBlockers: [],
      reentryCount: state.continuity.reentryCount + 1,
      history: [...state.continuity.history, {
        eventType,
        timestamp,
        receiptId: text(event.receipt?.receiptId || event.receipt?.id),
      }],
    };
  } else if (eventType === 'CURRENT_MAIN_SATISFACTION_RECORDED') {
    // Replacement source is not whole-goal acceptance. Pilot goals require
    // independently reconciled acceptance before a terminal transition.
    if (/^critical-(1646|1717|1723)-elastic-goal$/.test(state.missionId)) {
      return block(state, 'Current-main satisfaction for this pilot mission requires independent goal-acceptance completion proof; merged source alone is insufficient.', timestamp);
    }
    if (state.missionKind !== 'implementation') return block(state, 'Current-main satisfaction is only valid for implementation missions.', timestamp);
    if (state.currentPhase !== 'AGENT_IMPLEMENTATION') return block(state, 'Current-main satisfaction can only be recorded from implementation phase.', timestamp);
    if (state.continuity.parkingStatus !== MISSION_CONTINUITY_PARKING_STATUS.ACTIVE) return block(state, 'Continuity-parked mission cannot accept current-main satisfaction.', timestamp);
    if (state.dispatch?.status === 'running') return block(state, 'Current-main satisfaction cannot race an active source writer.', timestamp);
    if (state.git.worktreeReady !== true || state.git.clean !== true || event.worktreeClean !== true) {
      return block(state, 'Current-main satisfaction requires a clean ready worktree.', timestamp);
    }
    if (state.git.changedFiles.length || list(event.changedFiles).length) {
      return block(state, 'Current-main satisfaction requires zero source delta.', timestamp);
    }
    const sourceRevision = text(event.sourceRevision).toLowerCase();
    const canonicalMainHeadSha = text(event.canonicalMainHeadSha).toLowerCase();
    const worktreeHeadSha = text(event.worktreeHeadSha).toLowerCase();
    if (!SHA40_PATTERN.test(sourceRevision)) return block(state, 'Current-main satisfaction requires an exact source revision.', timestamp);
    if (text(state.baseBranch, state.git.baseBranch).toLowerCase() !== 'main') {
      return block(state, 'Current-main satisfaction requires canonical main as the base branch.', timestamp);
    }
    if (
      !SHA40_PATTERN.test(canonicalMainHeadSha)
      || !SHA40_PATTERN.test(worktreeHeadSha)
      || canonicalMainHeadSha !== sourceRevision
      || worktreeHeadSha !== sourceRevision
    ) {
      return block(state, 'Current-main satisfaction requires canonical main HEAD and worktree HEAD bound to the exact source revision.', timestamp);
    }
    const headReceipts = list(event.headReceipts);
    const requiredHeadProofs = [
      ['canonical main head', canonicalMainHeadSha],
      ['worktree head', worktreeHeadSha],
    ];
    const missingHeadProofs = requiredHeadProofs.filter(([requirement, headSha]) => !headReceipts.some((receipt) => (
      normalizedRequirement(receipt?.requirement) === normalizedRequirement(requirement)
      && text(receipt?.headSha).toLowerCase() === headSha
      && validReceipt(receipt)
    )));
    if (missingHeadProofs.length) {
      return block(state, 'Current-main satisfaction requires deterministic canonical-main and worktree-head receipts.', timestamp);
    }

    const testReceipts = list(event.testReceipts);
    const missingTests = state.requiredTests.filter((command) => !testReceipts.some((receipt) => (
      text(receipt?.testCommand) === command
      && receipt?.exitCode === 0
      && validReceipt(receipt)
    )));
    if (missingTests.length) return block(state, `Current-main satisfaction is missing verified test receipts: ${missingTests.join(' | ')}`, timestamp);

    for (const receipt of headReceipts) appendReceipt(state, receipt);
    for (const receipt of testReceipts) appendReceipt(state, receipt);
    for (const receipt of list(event.evidenceReceipts)) appendReceipt(state, receipt);
    if (!evidenceSatisfied(state)) return block(state, 'Current-main satisfaction requires every declared evidence requirement.', timestamp);
    if (!appendReceipt(state, event.receipt)) return block(state, 'Current-main satisfaction requires a valid deterministic acceptance receipt.', timestamp);

    state.currentMainAcceptance = {
      verified: true,
      sourceRevision,
      canonicalMainHeadSha,
      worktreeHeadSha,
      acceptedAt: timestamp,
      receiptId: text(event.receipt?.receiptId || event.receipt?.id),
      headReceiptIds: Object.freeze(requiredHeadProofs.map(([requirement, headSha]) => text(
        headReceipts.find((receipt) => (
          normalizedRequirement(receipt?.requirement) === normalizedRequirement(requirement)
          && text(receipt?.headSha).toLowerCase() === headSha
        ))?.receiptId,
      ))),
      testCommands: Object.freeze([...state.requiredTests]),
    };
    state.dispatch = {
      ...state.dispatch,
      status: 'complete',
      completedAt: timestamp,
      resultId: text(event.resultId, `current-main-${sourceRevision.slice(0, 12)}`),
    };
    state.git.changedFiles = [];
    state.git.clean = true;
  } else if (eventType === 'WORKTREE_READY') {
    if (state.currentPhase !== 'CREATE_WORKTREE') return block(state, 'Worktree receipt arrived out of sequence.', timestamp);
    if (!appendReceipt(state, event.receipt)) return block(state, 'Worktree creation requires a valid deterministic receipt.', timestamp);
    state.git.worktreeReady = true;
    state.git.worktreePath = text(event.worktreePath, state.git.worktreePath);
    state.git.clean = event.clean === true;
  } else if (eventType === 'AGENT_DISPATCHED') {
    // Once canonical replacement-source repair is accepted, re-dispatching
    // Forge to regenerate those same files would duplicate merged work.
    if (state.missionId === 'critical-1717-elastic-goal'
      && state.continuity?.history?.some((entry) => entry.eventType === 'MISSION_REPAIR_PROVEN'
        && String(entry.receiptId || '').startsWith('verified-replacement-repair-'))
      && text(event.adapter, event.agentId).toLowerCase() === 'foundry-forge') {
      return block(state, 'REPLACEMENT_SOURCE_ALREADY_MERGED: Forge re-dispatch requires fresh independently approved source scope.', timestamp);
    }
    const eventAgent = text(event.agentId).toLowerCase();
    const inferredAdapter = eventAgent === 'openclaw-standalone'
      ? (state.missionKind === 'live-runtime-investigation' ? 'openclaw-readonly' : 'openclaw-standalone')
      : eventAgent === 'stephanos-scout-coder'
        ? 'openclaw-local'
        : eventAgent;
    const adapter = text(event.adapter, inferredAdapter).toLowerCase();
    const allowedAdapters = state.missionKind === 'live-runtime-investigation'
      ? new Set(['openclaw-readonly'])
      : new Set(['codex', 'chatgpt-github', 'foundry-forge', 'desktop-commander', 'sovereign-commander', 'stephanos-native', 'openclaw-standalone', 'openclaw-local']);
    const agentMatches = eventAgent === adapter
      || (eventAgent === 'openclaw-standalone' && adapter === 'openclaw-readonly')
      || (eventAgent === 'stephanos-scout-coder' && adapter === 'openclaw-local');
    if (!allowedAdapters.has(adapter) || !agentMatches) {
      return block(state, 'Dispatched agent does not match a registered deterministic adapter.', timestamp);
    }
    if (state.continuity.parkingStatus !== MISSION_CONTINUITY_PARKING_STATUS.ACTIVE) return block(state, 'Continuity-parked mission cannot accept dispatch.', timestamp);
    if (state.dispatch.status === 'running') return block(state, 'A mission agent is already running.', timestamp);
    state.dispatch = { ...state.dispatch, adapter, status: 'running', startedAt: timestamp, completedAt: '', resultId: '' };
  } else if (eventType === 'AGENT_RESULT_RECEIVED') {
    if (state.dispatch.status !== 'running') return block(state, 'Agent result arrived without an active dispatch.', timestamp);
    if (event.success !== true) {
      state.dispatch.status = 'failed';
      state.dispatch.completedAt = timestamp;
      state.dispatch.resultId = text(event.resultId);
      return block(state, text(event.error, 'Agent execution failed.'), timestamp);
    }
    if (!appendReceipt(state, event.receipt)) return block(state, 'Agent completion requires a valid deterministic receipt.', timestamp);
    state.dispatch.status = 'complete';
    state.dispatch.completedAt = timestamp;
    state.dispatch.resultId = text(event.resultId);
    state.git.changedFiles = unique(list(event.changedFiles).map(normalizePath));
    if (state.dispatch.adapter === 'foundry-forge') {
      const escrow = event.sourceArtifactEscrow;
      const outbox = event.offlinePublicationOutbox;
      const valid = escrow?.schemaVersion === 'stephanos.source-artifact-escrow.v1'
        && outbox?.schemaVersion === 'stephanos.offline-publication-outbox.v1'
        && escrow?.missionId === state.missionId
        // Escrow must be canonical. A lowercase scheduler identity is accepted
        // only for that very same repository; never trust a lookalike escrow.
        && escrow?.repository === 'Cheekyfellastef/stephan-os'
        && text(state.repository).toLowerCase() === 'cheekyfellastef/stephan-os'
        && escrow?.canonicalBranch === state.git.branch
        && escrow?.canonicalPr === null
        && outbox?.completeArtifactSha256 === escrow?.completeArtifactSha256
        && outbox?.missionId === state.missionId
        && outbox?.artifactRef === escrow?.artifactRef
        && outbox?.publicationPaused === true
        && outbox?.pushAuthority === false
        && outbox?.mergeAuthority === false
        && SHA256_PATTERN.test(text(escrow?.completeArtifactSha256))
        && SHA40_PATTERN.test(text(escrow?.exactParentHead))
        && SHA40_PATTERN.test(text(escrow?.exactResultTree));
      if (!valid) return block(state, 'Forge source result requires exact durable escrow and offline outbox.', timestamp);
      state.sourcePublication = {
        artifactSha256: escrow.completeArtifactSha256,
        outboxId: outbox.outboxId,
        exactParentHead: escrow.exactParentHead,
        exactResultTree: escrow.exactResultTree,
        canonicalBranch: escrow.canonicalBranch,
      };
    }

    const unsafeChanges = state.git.changedFiles.filter(
      (path) => isUnsafePath(path) || !state.allowedFiles.some((scope) => scopeAllowsPath(scope, path)),
    );
    if (unsafeChanges.length) return block(state, `Agent result exceeded approved source scope: ${unsafeChanges.join(', ')}`, timestamp);
  } else if (eventType === 'EVIDENCE_RECORDED') {
    for (const receipt of list(event.receipts)) appendReceipt(state, receipt);
  } else if (eventType === 'GIT_OPERATION_COMPLETED') {
    if (!appendReceipt(state, event.receipt)) return block(state, 'Git operation requires a valid signed-operation receipt.', timestamp);
    const operation = text(event.operation).toLowerCase();
    if (operation === 'commit') {
      if (!SHA40_PATTERN.test(text(event.commitSha))) return block(state, 'Commit receipt requires an exact lowercase commit SHA.', timestamp);
      state.git.commitSha = text(event.commitSha);
      state.git.clean = event.clean === true;
    } else if (operation === 'push') {
      state.git.pushed = event.success === true;
    } else {
      return block(state, 'Unsupported Git operation completion event.', timestamp);
    }
  } else if (eventType === 'FORGE_ESCROW_DRAFT_PUBLISHED') {
    // One exact, signed pre-PR publication substitutes for commit/push/open-pr.
    // No completion, merge, deploy or operator approval is implied.
    const publication = event.publication;
    if (state.currentPhase !== 'GITHUB_COMMIT'
        || state.dispatch?.adapter !== 'foundry-forge'
        || publication?.finalVerdict !== 'FORGE_PRE_PR_DRAFT_PUBLISHED_WITH_EXACT_TREE_PROOF'
        || publication?.mergeAuthority !== false
        || publication?.forcePushAllowed !== false
        || publication?.draft !== true
        || publication?.repository !== 'Cheekyfellastef/stephan-os'
        || text(state.repository).toLowerCase() !== 'cheekyfellastef/stephan-os'
        || publication?.branch !== state.git?.branch
        || !SHA40_PATTERN.test(text(publication?.commitSha))
        || !Number.isSafeInteger(publication?.prNumber)
        || publication.prNumber < 1
        || !SHA256_PATTERN.test(text(publication?.sourceArtifactSha256))
        || publication?.sourceArtifactSha256 !== state.sourcePublication?.artifactSha256
        || publication?.exactResultTree !== state.sourcePublication?.exactResultTree
        || !SHA40_PATTERN.test(text(publication?.exactResultTree))
        || !appendReceipt(state, event.receipt)) {
      return block(state, 'Forge escrow publication requires exact signed draft and verified receipt.', timestamp);
    }
    state.git.commitSha = publication.commitSha;
    state.git.pushed = true;
    state.git.clean = true;
    state.pullRequest = { ...state.pullRequest, number: publication.prNumber,
      url: text(event.prUrl), headSha: publication.commitSha, state: 'draft',
      mergeable: false, checks: [], merged: false };
    state.approval = { ...state.approval, status: 'not-requested',
      requiredToken: '', suppliedTokenHash: '', requestedAt: '', decidedAt: '' };
  } else if (eventType === 'PULL_REQUEST_OPENED') {
    if (!appendReceipt(state, event.receipt)) return block(state, 'Pull request creation requires a valid receipt.', timestamp);
    const number = Number.parseInt(event.prNumber, 10);
    if (!Number.isInteger(number) || number < 1 || !SHA40_PATTERN.test(text(event.headSha))) return block(state, 'Pull request identity is incomplete.', timestamp);
    state.pullRequest = { ...state.pullRequest, number, url: text(event.prUrl), headSha: text(event.headSha), state: 'open', mergeable: event.mergeable === true };
    state.approval = { ...state.approval, status: 'pending', requiredToken: exactMergeApproval(number, text(event.headSha)), requestedAt: timestamp };
  } else if (eventType === 'PULL_REQUEST_CHECKS_UPDATED') {
    if (Number.parseInt(event.prNumber, 10) !== state.pullRequest.number || text(event.headSha) !== state.pullRequest.headSha) {
      return block(state, 'Pull request check receipt is stale or belongs to another head.', timestamp);
    }
    state.pullRequest.checks = normalizeChecks(event.checks);
    state.pullRequest.mergeable = event.mergeable === true;
    state.pullRequest.state = text(event.prState, state.pullRequest.state);
    if (event.receipt) appendReceipt(state, event.receipt);
  } else if (eventType === 'REPAIR_STARTED') {
    if (state.currentPhase !== 'REPAIR_REQUIRED') return block(state, 'Repair can start only after required check failure.', timestamp);
    if (state.repair.currentRound >= MAX_REPAIR_ROUNDS) return block(state, 'Maximum repair rounds reached.', timestamp);
    state.repair.currentRound += 1;
    state.repair.history.push({ round: state.repair.currentRound, startedAt: timestamp, failedChecks: state.pullRequest.checks.filter((check) => !['success', 'neutral', 'skipped'].includes(check.status)).map((check) => check.name) });
    state.dispatch = { ...state.dispatch, status: 'pending', startedAt: '', completedAt: '', resultId: '' };
    state.git.commitSha = '';
    state.git.pushed = false;
    state.pullRequest.checks = [];
    state.approval = { status: 'not-requested', requiredToken: '', suppliedTokenHash: '', requestedAt: '', decidedAt: '' };
  } else if (eventType === 'OPERATOR_APPROVAL_RECORDED') {
    if (state.currentPhase !== 'AWAITING_OPERATOR_APPROVAL') return block(state, 'Approval was supplied outside the approval phase.', timestamp);
    if (text(event.approvalToken) !== state.approval.requiredToken) return block(state, 'Approval token does not match the exact pull request head.', timestamp);
    if (!checksPassing(state.pullRequest.checks) || state.pullRequest.mergeable !== true || !evidenceSatisfied(state)) {
      return block(state, 'Approval cannot advance without passing checks, mergeability, and complete evidence.', timestamp);
    }
    state.approval.status = 'approved';
    state.approval.decidedAt = timestamp;
    state.approval.suppliedTokenHash = SHA256_PATTERN.test(text(event.approvalTokenHash)) ? text(event.approvalTokenHash) : '';
  } else if (eventType === 'EXTERNAL_PULL_REQUEST_MERGE_OBSERVED') {
    const validation = validateExternalMergeObservationV1(currentState, event.observation, timestamp);
    if (!validation.valid) return block(state, validation.errors.join(':'), timestamp);
    if (event.expectedRevision !== currentState.revision
        || event.expectedCurrentPhase !== currentState.currentPhase
        || event.receipt?.source !== 'completion-guardian-github-observation'
        || event.receipt?.evidenceType !== 'github-merged-observation'
        || !SHA256_PATTERN.test(event.receipt?.commandOutputHash || '')
        || !appendReceipt(state, event.receipt)) {
      return block(state, 'EXTERNAL_MERGE_RECEIPT_UNPROVEN', timestamp);
    }
    state.externalMergeObservation = { ...event.observation,
      receiptId: event.receipt.receiptId, evidenceSha256: event.receipt.commandOutputHash,
      historicalApprovalProven: false, runtimeMutationAuthority: false, goalAcceptanceProven: false };
  } else if (eventType === 'PULL_REQUEST_MERGED') {
    if (state.currentPhase !== 'MERGE_PULL_REQUEST' || state.approval.status !== 'approved') return block(state, 'Merge receipt arrived without exact approved merge authority.', timestamp);
    if (!appendReceipt(state, event.receipt)) return block(state, 'Merge requires a valid deterministic receipt.', timestamp);
    if (!SHA40_PATTERN.test(text(event.mergeCommitSha))) return block(state, 'Merge receipt requires an exact lowercase merge commit SHA.', timestamp);
    state.pullRequest.merged = true;
    state.pullRequest.state = 'merged';
    state.pullRequest.mergeCommitSha = text(event.mergeCommitSha);
  } else if (eventType === 'LOCAL_DEPLOYMENT_STEP_RECORDED') {
    if (!state.pullRequest.merged) return block(state, 'Local deployment cannot start before merge.', timestamp);
    const step = text(event.step).toLowerCase();
    if (!['sync', 'build', 'verify', 'restart'].includes(step)) return block(state, 'Local deployment step is unsupported.', timestamp);
    if (!appendReceipt(state, event.receipt)) return block(state, 'Local deployment step requires a valid deterministic receipt.', timestamp);
    state.deployment[step] = { status: event.success === true ? 'success' : 'failed', completedAt: timestamp, commitSha: text(event.commitSha) };
    if (event.success !== true) return block(state, `Local deployment ${step} failed.`, timestamp);
  } else if (eventType === 'MISSION_CANCELLED') {
    state.cancelled = true;
  } else if (eventType === 'MISSION_BLOCKED') {
    return block(state, text(event.reason, 'Mission was blocked by an external authority.'), timestamp);
  } else {
    return block(state, 'Unsupported mission orchestrator event.', timestamp);
  }

  return refreshDerivedState(state, timestamp);
}

export function buildMissionOperationsSnapshot(state, options = {}) {
  const timestamp = nowIso(options);
  const continuity = state.continuity && typeof state.continuity === 'object' ? state.continuity : defaultContinuity();
  return {
    schemaVersion: 'stephanos.mission-operations-snapshot.v1',
    source: 'stephanos-mission-orchestrator',
    missionId: state.missionId,
    title: state.title,
    intendedOutcome: state.intendedOutcome,
    state: continuity.parkingStatus !== MISSION_CONTINUITY_PARKING_STATUS.ACTIVE
      ? continuity.parkingStatus
      : state.currentPhase === 'COMPLETE' ? 'COMPLETE' : state.currentPhase === 'BLOCKED' ? 'BLOCKED' : state.currentPhase === 'AWAITING_OPERATOR_APPROVAL' ? 'AWAITING_APPROVAL' : 'RUNNING',
    finalVerdict: state.finalVerdict,
    startedAt: state.createdAt,
    updatedAt: state.updatedAt || timestamp,
    currentPhase: state.currentPhase,
    nextAction: state.nextAction.type,
    activeAgent: state.activeAgent,
    supportingAgents: state.supportingAgents,
    continuity,
    currentMainAcceptance: {
      verified: state.currentMainAcceptance?.verified === true,
      sourceRevision: text(state.currentMainAcceptance?.sourceRevision),
      canonicalMainHeadSha: text(state.currentMainAcceptance?.canonicalMainHeadSha),
      worktreeHeadSha: text(state.currentMainAcceptance?.worktreeHeadSha),
      acceptedAt: text(state.currentMainAcceptance?.acceptedAt),
      receiptId: text(state.currentMainAcceptance?.receiptId),
      headReceiptIds: list(state.currentMainAcceptance?.headReceiptIds).map(text),
      testCommands: list(state.currentMainAcceptance?.testCommands).map(text),
    },
    github: {
      repository: state.repository,
      branch: state.git.branch,
      baseBranch: state.git.baseBranch,
      headSha: state.pullRequest.headSha || state.git.commitSha || state.currentMainAcceptance?.sourceRevision || '',
      worktreePath: state.git.worktreePath,
      changedFiles: state.git.changedFiles,
      clean: state.git.clean,
      prNumber: state.pullRequest.number,
      prUrl: state.pullRequest.url,
      prState: state.pullRequest.state,
      mergeable: state.pullRequest.mergeable,
      checks: state.pullRequest.checks,
    },
    approvals: state.approval.status === 'not-requested' ? [] : [{
      approvalId: `merge-${state.pullRequest.number || 'pending'}`,
      kind: 'squash-merge',
      status: state.approval.status,
      requiredToken: state.approval.requiredToken,
      requestedAt: state.approval.requestedAt,
      decidedAt: state.approval.decidedAt,
    }],
    receipts: state.evidenceReceipts.map((receipt) => ({
      receiptId: receipt.receiptId,
      receiptType: receipt.evidenceType,
      source: receipt.source,
      status: receipt.verified ? 'PASS' : 'BLOCKED',
      sha256: receipt.sha256 || receipt.commandOutputHash || '',
      receiptPath: receipt.receiptPath || '',
      createdAt: receipt.createdAt,
    })),
    blockers: state.blockers,
    warnings: [
      ...state.warnings,
      `Repair round ${state.repair.currentRound}/${state.repair.maximumRounds}`,
      `Deployment sync/build/verify/restart: ${['sync', 'build', 'verify', 'restart'].map((step) => state.deployment[step].status).join('/')}`,
    ],
    repair: state.repair,
    deployment: state.deployment,
  };
}
