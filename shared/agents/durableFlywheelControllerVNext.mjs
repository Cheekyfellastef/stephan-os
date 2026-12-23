import {
  AUTHORITATIVE_PROGRAMME_PROJECTION_SCHEMA,
  projectElasticMissionPhaseBindingV1,
} from './programmeAuthorityV1.mjs';
import {
  SHARED_WORKSPACE_RECORD_KINDS,
  createSharedWorkspaceReceiptRecord,
  writeAtomicJson,
} from './sharedAgentWorkspaceStore.mjs';
import {
  ENGINEERING_INCIDENT_METHOD_RECORD_SCHEMA_V1,
  buildEngineeringCodingMemoryPackV1,
} from './engineeringIncidentMethodMemoryV1.mjs';
import {
  promoteSharedWorkspaceLearningCandidatesV1,
} from './flywheelLearningFabricV1.mjs';
import {
  publishStarfieldVrOutcomeOwnershipSeedV1,
} from './starfieldVrOutcomeOwnershipSeedV1.mjs';
import {
  publishWorkspaceIntegritySeedPressureEventV1,
} from './workspaceIntegritySeedPressureV1.mjs';
import { evaluateRecurringCalibrationReadinessV1 } from './recurringCalibrationRunnerV1.mjs';
import {
  closeCanonicalGoalFromProgrammeProjection,
  finalizeTerminalImplementationLane,
  publishProgrammeControllerHeartbeat,
  readAuthoritativeProgrammeProjection,
  resolveProgrammeAuthorityPaths,
} from '../../stephanos-server/services/programmeAuthorityService.js';
import {
  ensureCriticalBacklogMission,
  recoverOrphanedLegacyCriticalMission,
} from '../../stephanos-server/services/criticalBacklogConveyorService.js';
import {
  readElasticMissionControllerCapacityRoutingInput,
  resolveElasticExternalCapacityCandidates,
} from '../../stephanos-server/services/elasticOpenClawProviderPoolService.js';
import {
  reconcileFlywheelLearningGoalsV1,
} from '../../stephanos-server/services/flywheelLearningGoalBridgeService.js';
import {
  buildMissionWorkerAction,
  createMissionWorkerActionGrantV1,
  missionWorkerActionGrantsMatchV1,
  projectMissionWorkerActionState,
} from './missionOrchestratorWorker.mjs';

import { projectElasticMissionExecutionObligation } from './criticalBacklogConveyor.mjs';
import { readMissionRecord } from '../../stephanos-server/services/missionOrchestratorStore.js';

export const DURABLE_FLYWHEEL_CONTROLLER_SCHEMA = 'stephanos.durable-flywheel-controller.vnext';
export const DURABLE_FLYWHEEL_CYCLE_RECEIPT_SCHEMA = 'stephanos.durable-flywheel-cycle-receipt.vnext';
export const DURABLE_FLYWHEEL_ACTION_JOURNAL_SCHEMA = 'stephanos.flywheel-action-journal.v1';
export const DURABLE_FLYWHEEL_CONTROLLER_ID = 'durable-flywheel-controller';
export const DURABLE_FLYWHEEL_CONTROLLER_ISSUE = 1497;

const SHA_40 = /^[0-9a-f]{40}$/i;
const SAFE_ID = /^[a-z0-9][a-z0-9._:-]{0,79}$/i;
const WORKER_SAFE_ID = /^[a-z0-9][a-z0-9._:-]{0,159}$/i;
const EXPLICIT_TIMEZONE = /(?:Z|[+-]\d{2}:\d{2})$/i;
const KNOWN_PROJECTION_STATES = new Set([
  'HOLD',
  'TERMINAL_RECONCILIATION_REQUIRED',
  'ACTIVE',
  'READY',
  'IDLE',
]);
const ORPHAN_DEADLOCK_BLOCKERS = new Set([
  'critical-backlog-idle-selection-identity-mismatch',
  'critical-backlog-idle-selection-mission-mismatch',
  'critical-backlog-did-not-authorize-idle-selection',
]);

function text(value, fallback = '') {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized || fallback;
}

function safeNow(value) {
  const normalized = text(value);
  return EXPLICIT_TIMEZONE.test(normalized) && Number.isFinite(Date.parse(normalized))
    ? new Date(Date.parse(normalized)).toISOString()
    : '';
}

function sha(value) {
  const normalized = text(value).toLowerCase();
  return SHA_40.test(normalized) ? normalized : '';
}

function positiveInteger(value) {
  const normalized = typeof value === 'string'
    ? Number(value.replace(/^#/, ''))
    : Number(value);
  return Number.isSafeInteger(normalized) && normalized > 0 ? normalized : null;
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

function freeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  if (Array.isArray(value)) return Object.freeze(value.map(freeze));
  for (const key of Object.keys(value)) value[key] = freeze(value[key]);
  return Object.freeze(value);
}

function requiredFunction(value, name) {
  if (typeof value !== 'function') throw new TypeError(`${name} must be a function`);
  return value;
}

function receiptId(nowUtc) {
  const timestamp = nowUtc.replace(/[^0-9]/g, '').slice(0, 17);
  return `durable-flywheel-${timestamp || 'invalid'}`;
}

function projectionIdentity(projection = {}) {
  const lane = projection?.lane;
  const issueNumber = positiveInteger(
    lane?.issueNumber
      ?? projection?.scheduler?.decisionReceipt?.selectedIssue
      ?? projection?.scheduler?.selectedGoal,
  ) ?? DURABLE_FLYWHEEL_CONTROLLER_ISSUE;
  const prNumber = positiveInteger(lane?.prNumber);
  return freeze({
    laneId: text(lane?.laneId),
    repository: text(lane?.repository),
    issueNumber,
    prNumber,
    branch: text(lane?.branch),
    headSha: sha(lane?.headSha),
    leaseId: text(projection?.mutationLease?.leaseId),
    ownerId: text(projection?.mutationLease?.ownerId),
  });
}

function encodedMissionIdentity(missionId = '') {
  const normalized = text(missionId).toLowerCase();
  const goalLane = /^goal-([1-9]\d*)-pr-([1-9]\d*)(?:$|[-_.])/.exec(normalized);
  if (goalLane) {
    return freeze({
      issueNumber: positiveInteger(goalLane[1]),
      prNumber: positiveInteger(goalLane[2]),
    });
  }
  const criticalGoal = /^critical-([1-9]\d*)(?:$|[-_.])/.exec(normalized);
  return freeze({
    issueNumber: positiveInteger(criticalGoal?.[1]),
    prNumber: null,
  });
}

export function resolveMissionWorkerGrantIdentity(state = {}, fallback = {}) {
  const missionId = text(state?.missionId).toLowerCase();
  const encoded = encodedMissionIdentity(missionId);
  const explicitIssueNumber = positiveInteger(state?.issueNumber ?? state?.relatedIssue);
  const explicitPrNumber = positiveInteger(
    state?.pullRequest?.number ?? state?.prNumber ?? state?.relatedPr,
  );
  if (
    explicitIssueNumber
    && encoded.issueNumber
    && explicitIssueNumber !== encoded.issueNumber
  ) return null;
  if (
    explicitPrNumber
    && encoded.prNumber
    && explicitPrNumber !== encoded.prNumber
  ) return null;
  const missionBound = Boolean(encoded.issueNumber);
  return freeze({
    laneId: missionId || text(fallback?.laneId),
    repository: text(state?.repository) || text(fallback?.repository),
    issueNumber: explicitIssueNumber ?? encoded.issueNumber ?? positiveInteger(fallback?.issueNumber),
    prNumber: explicitPrNumber ?? encoded.prNumber ?? (missionBound ? null : positiveInteger(fallback?.prNumber)),
    branch: text(state?.git?.branch ?? state?.branch) || (missionBound ? '' : text(fallback?.branch)),
    headSha: sha(state?.pullRequest?.headSha ?? state?.headSha ?? state?.git?.headSha)
      || (missionBound ? '' : sha(fallback?.headSha)),
  });
}

function workerAdapter(action = {}) {
  if (action.actionKind === 'signed-openclaw-operation') return 'openclaw-signed';
  if (action.actionKind === 'forge-escrow-publication' && action.adapter === 'forge-publication') return 'forge-publication';
  if (action.actionKind === 'github-inspection') return 'openclaw-github-readonly';
  if (action.actionKind === 'agent-handoff') return text(action.adapter);
  if (action.actionKind === 'local-deployment') return 'openclaw-local-deployment';
  if (action.actionKind === 'evidence-judgment') return 'verification';
  return '';
}

function elasticCandidateReceiptId(candidate = {}) {
  return text(candidate.receiptId || candidate.capacityReceiptId || candidate.selectedCapacityReceiptId);
}

function missionSpecificCapacityRouting(
  mission,
  capacityRouting,
  sourceRevision,
  nowUtc,
  resolveCapacityCandidates = resolveElasticExternalCapacityCandidates,
) {
  if (!capacityRouting || typeof capacityRouting !== 'object' || Array.isArray(capacityRouting)) {
    return capacityRouting;
  }
  // Even when enumeration finds no candidate, action composition must use the
  // controller's current source identity, never a stale capacity snapshot head.
  const routedSourceHead = sha(sourceRevision);
  const currentCapacityRouting = freeze({ ...capacityRouting, sourceHead: routedSourceHead });
  const candidates = resolveCapacityCandidates(
    mission,
    currentCapacityRouting,
    sourceRevision,
    nowUtc,
  );
  if (!Array.isArray(candidates) || candidates.length === 0) return currentCapacityRouting;

  let nativeRoutingCandidate = capacityRouting.nativeRoutingCandidate ?? null;
  let forgeLaneReceipt = capacityRouting.forgeLaneReceipt ?? null;

  const nativeCandidates = capacityRouting.nativeRoutingCandidatesByTaskClass
    && typeof capacityRouting.nativeRoutingCandidatesByTaskClass === 'object'
    && !Array.isArray(capacityRouting.nativeRoutingCandidatesByTaskClass)
      ? Object.values(capacityRouting.nativeRoutingCandidatesByTaskClass)
      : [];
  const forgeReceipts = Array.isArray(capacityRouting.forgeLaneReceipts)
    ? capacityRouting.forgeLaneReceipts
    : [];

  for (const candidate of candidates) {
    const adapter = text(candidate?.adapter).toLowerCase();
    const workerId = text(candidate?.workerId);
    const receiptId = elasticCandidateReceiptId(candidate);
    if (!nativeRoutingCandidate && adapter === 'stephanos-native') {
      nativeRoutingCandidate = nativeCandidates.find((value) => (
        text(value?.adapter).toLowerCase() === adapter
        && text(value?.workerId) === workerId
        && text(value?.capacityReceiptId) === receiptId
      )) ?? null;
    }
    if (!forgeLaneReceipt && adapter === 'foundry-forge') {
      forgeLaneReceipt = forgeReceipts.find((value) => (
        text(value?.workerId) === workerId
        && text(value?.receiptId) === receiptId
      )) ?? null;
    }
  }

  if (
    nativeRoutingCandidate === (capacityRouting.nativeRoutingCandidate ?? null)
    && forgeLaneReceipt === (capacityRouting.forgeLaneReceipt ?? null)
  ) return currentCapacityRouting;

  return freeze({
    ...currentCapacityRouting,
    ...(nativeRoutingCandidate ? { nativeRoutingCandidate } : {}),
    ...(forgeLaneReceipt ? { forgeLaneReceipt } : {}),
  });
}

function missionEngineeringProblemClass(mission = {}) {
  const source = text(mission?.problemClass)
    || text(mission?.title)
    || text(mission?.operatorIntent)
    || text(mission?.missionId)
    || 'repository-engineering';
  const normalized = source
    .toLowerCase()
    .replace(/[^a-z0-9._:-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return normalized || 'repository-engineering';
}

function missionEngineeringComponentRefs(mission = {}) {
  const refs = [...new Set([
    ...list(mission?.allowedFiles),
    ...list(mission?.targetFiles),
  ].map((value) => text(value).replace(/\\/g, '/')).filter(Boolean))];
  return refs.slice(0, 24);
}

function buildMissionEngineeringMemoryPack(projection = {}, mission = {}) {
  const records = list(projection?.engineeringLessonRecords)
    .filter((lesson) => lesson?.kind === SHARED_WORKSPACE_RECORD_KINDS.LESSON)
    .map((lesson) => lesson?.engineeringRecord)
    .filter((record) => record?.schemaVersion === ENGINEERING_INCIDENT_METHOD_RECORD_SCHEMA_V1);
  const componentRefs = missionEngineeringComponentRefs(mission);
  if (!records.length || !componentRefs.length) return null;
  try {
    return buildEngineeringCodingMemoryPackV1({
      problemClass: missionEngineeringProblemClass(mission),
      componentRefs,
      createdAtUtc: safeNow(projection?.observedAtUtc) || new Date().toISOString(),
      records,
      maxRecords: 8,
      maxBytes: 24 * 1024,
    });
  } catch {
    return null;
  }
}

async function exactPublishedReviewGrantProjection(projection, readCurrentMission, options) {
  const lane = projection?.lane;
  const lease = projection?.mutationLease;
  const binding = lane?.elasticMissionPhaseBinding;
  if (projection?.status !== 'IDLE' || lane?.valid !== true || lane?.active !== false
      || lane?.reviewPending !== true || lane?.status !== 'REVIEW_PENDING'
      || projection?.criticalBacklog?.activeMission
      || binding?.valid !== true || binding?.reviewOnly !== true
      || binding?.phase !== 'CHECK_PULL_REQUEST'
      || !/^critical-[1-9][0-9]*-elastic-goal$/.test(text(binding?.missionId))
      || lane?.mutationLeaseIdentity?.active !== true || lane?.mutationLeaseIdentity?.stale !== false
      || lane?.mutationLeaseIdentity?.leaseId !== lease?.leaseId
      || lease?.ownerId !== 'mission-worker'
      || lease?.repository !== lane.repository || lease?.branch !== lane.branch
      || lease?.headSha !== lane.headSha || lease?.prNumber !== lane.prNumber
      || lease?.issueNumber !== lane.issueNumber || binding.issueNumber !== lane.issueNumber)
    return null;
  let mission;
  try { mission = (await readCurrentMission(binding.missionId, { env: options.env }))?.state; }
  catch { return null; }
  const currentBinding = projectElasticMissionPhaseBindingV1(lease, [mission]);
  if (!currentBinding.valid || !currentBinding.reviewOnly
      || currentBinding.missionId !== binding.missionId || currentBinding.revision !== binding.revision
      || mission?.continuity?.parkingStatus !== 'ACTIVE' || mission?.cancelled === true
      || mission?.dispatch?.status === 'running' || mission?.storeMetadata?.originalSourceAttemptFence)
    return null;
  // A projection adapter for one exact read-only action; it never creates or
  // replaces the legacy mission slot, the persisted owner, or the source lease.
  return { ...projection, criticalBacklog: { ...projection.criticalBacklog, activeMission: mission } };
}

export function createExactWorkerActionGrant(
  projection = {},
  sourceRevision = '',
  capacityRouting = null,
  resolveCapacityCandidates = resolveElasticExternalCapacityCandidates,
) {
  const activeMission = projection?.criticalBacklog?.activeMission;
  const actionState = projectMissionWorkerActionState(activeMission, {
    now: new Date(safeNow(projection?.observedAtUtc) || new Date().toISOString()),
  });
  const missionId = text(actionState?.missionId).toLowerCase();
  const missionRevision = Number(actionState?.revision);
  const currentPhase = text(actionState?.currentPhase).toUpperCase();
  if (
    !WORKER_SAFE_ID.test(missionId)
    || !Number.isSafeInteger(missionRevision)
    || missionRevision < 0
    || !currentPhase
  ) {
    return null;
  }
  const actionNow = new Date(safeNow(projection?.observedAtUtc) || new Date().toISOString());
  const routedCapacity = ['AGENT_IMPLEMENTATION', 'REPAIR_REQUIRED'].includes(currentPhase)
    ? missionSpecificCapacityRouting(
        actionState,
        capacityRouting,
        sourceRevision,
        actionNow.toISOString(),
        resolveCapacityCandidates,
      )
    : capacityRouting;
  const action = buildMissionWorkerAction(actionState, {
    now: actionNow,
    capacityRouting: routedCapacity,
  });
  const actionId = text(action?.actionId).toLowerCase();
  const adapter = workerAdapter(action);
  if (action?.executable !== true || !WORKER_SAFE_ID.test(actionId) || !adapter) return null;
  const identity = resolveMissionWorkerGrantIdentity(actionState, projectionIdentity(projection));
  if (!identity?.laneId || !identity?.repository || !identity?.issueNumber || !identity?.branch) return null;
  const engineeringMemoryPack = buildMissionEngineeringMemoryPack(projection, activeMission);
  return freeze(createMissionWorkerActionGrantV1({
    schemaVersion: 'stephanos.mission-worker-action-grant.v1',
    grantId: `grant-${actionId}`.slice(0, 80),
    controllerId: DURABLE_FLYWHEEL_CONTROLLER_ID,
    sourceRevision,
    missionId,
    missionRevision,
    currentPhase,
    actionId,
    actionKind: text(action.actionKind),
    adapter,
    operation: text(action.operation),
    providerRouteIntent: text(actionState.providerRouteIntent, 'AUTO').toUpperCase(),
    capacityRoute: text(action.capacityRoute),
    capacityReceiptId: text(action.capacityReceiptId) || null,
    capacityProofRefs: freeze(list(action.capacityProofRefs)),
    workerId: text(action.owner) || null,
    laneId: identity.laneId,
    repository: identity.repository,
    issueNumber: identity.issueNumber,
    prNumber: identity.prNumber,
    branch: identity.branch,
    headSha: identity.headSha || null,
    engineeringMemoryPack,
    engineeringMemoryPackId: engineeringMemoryPack?.packId || null,
    boundedActionCount: 1,
    mergeAuthority: false,
    leaseSeizureAllowed: false,
  }));
}

export const CONTROLLER_LIVENESS_DECISION_SCHEMA = 'stephanos.controller-liveness-decision.v1';

export function evaluateControllerLivenessDecision(input = {}) {
  const safeEligibleWorkRemaining = input?.safeEligibleWorkRemaining === true;
  const operatorDisableRequested = input?.operatorDisableRequested === true;
  const terminalCompletion = input?.terminalCompletion === true && !safeEligibleWorkRemaining;
  const scopedActions = [...new Set(list(input?.scopedActions).map(text).filter(Boolean))].sort();
  const unsafeScopedActions = [...new Set(list(input?.unsafeScopedActions).map(text).filter(Boolean))].sort();
  // Caller-supplied action sets cannot prove the controller's *entire* work
  // universe unsafe. Keep unsafe actions held, but never disable the recurring
  // controller or a disjoint qualified provider without operator intent.
  const scopedUnsafeActionsReported = input?.controllerLevelUnsafe === true
    && scopedActions.length > 0
    && scopedActions.length === unsafeScopedActions.length
    && scopedActions.every((action, index) => action === unsafeScopedActions[index]);

  const failureCounts = new Map();
  for (const failure of list(input?.surfaceFailures)) {
    const surfaceId = text(failure?.surfaceId);
    const failureClass = text(failure?.failureClass);
    if (!surfaceId || !failureClass) continue;
    failureCounts.set(surfaceId, (failureCounts.get(surfaceId) ?? 0) + 1);
  }
  const blockedSurfaceIds = [...failureCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([surfaceId]) => surfaceId)
    .sort();
  const qualifiedSurfaces = [...new Set(list(input?.qualifiedSurfaces).map(text).filter(Boolean))];
  const alternateQualifiedSurfaces = qualifiedSurfaces.filter(
    (surfaceId) => !blockedSurfaceIds.includes(surfaceId),
  );

  // Completing one goal does not retire its recurring controller.
  // Keep the original hourly fleet live for the next qualified task.
  const disableAllowed = operatorDisableRequested;
  const reason = operatorDisableRequested
    ? 'EXPLICIT_OPERATOR_DISABLE'
    : scopedUnsafeActionsReported
      ? 'SCOPED_UNSAFE_CONTROLLER_LIVE'
      : terminalCompletion
        ? 'TERMINAL_GOAL_COMPLETE_CONTROLLER_LIVE'
        : blockedSurfaceIds.length
          ? 'SURFACE_BLOCKED_CONTROLLER_LIVE'
          : 'CONTROLLER_LIVE';

  return freeze({
    schemaVersion: CONTROLLER_LIVENESS_DECISION_SCHEMA,
    decision: disableAllowed ? 'DISABLE_ALLOWED' : 'REMAIN_ENABLED',
    reason,
    disableAllowed,
    controllerShouldRemainEnabled: !disableAllowed,
    blockedSurfaceIds: freeze(blockedSurfaceIds),
    qualifiedSurfaces: freeze(qualifiedSurfaces),
    alternateQualifiedSurfaces: freeze(alternateQualifiedSurfaces),
    selectedAlternateSurface: alternateQualifiedSurfaces[0] ?? null,
    retryNextScheduledRun: !disableAllowed && alternateQualifiedSurfaces.length === 0,
    safeEligibleWorkRemaining,
    // A reported action subset is not authenticated controller-wide coverage.
    controllerLevelUnsafeProven: false,
    scopedUnsafeActionsReported,
    surfaceBlockScope: 'SURFACE_OR_LANE_ONLY',
  });
}

function controllerLivenessBlockDecision(options = {}) {
  const evidence = options?.controllerLivenessEvidence && typeof options.controllerLivenessEvidence === 'object'
    ? options.controllerLivenessEvidence
    : {};
  return evaluateControllerLivenessDecision({
    ...evidence,
    qualifiedSurfaces: [],
  });
}

function controllerLivenessDecisionForAdjudicatedGrant(options = {}, blockDecision = null, workerActionGrant = null) {
  const evidence = options?.controllerLivenessEvidence && typeof options.controllerLivenessEvidence === 'object'
    ? options.controllerLivenessEvidence
    : {};
  const blockedSurfaceIds = list(blockDecision?.blockedSurfaceIds);
  const admittedAdapter = text(workerActionGrant?.adapter);
  return evaluateControllerLivenessDecision({
    ...evidence,
    qualifiedSurfaces: blockedSurfaceIds.length && admittedAdapter
      ? [admittedAdapter]
      : [],
  });
}

function capacityRoutingWithLiveness(capacityRouting, decision) {
  if (!capacityRouting || typeof capacityRouting !== 'object' || Array.isArray(capacityRouting)) return capacityRouting;
  return freeze({
    ...capacityRouting,
    blockedAdapters: freeze([...list(decision?.blockedSurfaceIds)]),
  });
}

function holdResult(reason, additions = {}) {
  const blockers = [...new Set([
    reason,
    ...list(additions.blockers),
  ].map((item) => text(item)).filter(Boolean))];
  return freeze({
    schemaVersion: DURABLE_FLYWHEEL_CONTROLLER_SCHEMA,
    status: 'HOLD',
    finalVerdict: 'DURABLE_FLYWHEEL_CONTROLLER_HOLD',
    observedAtUtc: additions.observedAtUtc ?? null,
    sourceRevision: additions.sourceRevision ?? null,
    projectionStatus: additions.projectionStatus ?? null,
    activeLane: additions.activeLane ?? null,
    blockers,
    allowWorkerTick: false,
    boundedMutationSteps: 0,
    chatMemoryAuthoritative: false,
    productionContractsOnly: true,
    createsReplacementMachinery: false,
    mergeAuthority: false,
    leaseSeizureAllowed: false,
    controllerDisableAllowed: false,
    controllerShouldRemainEnabled: true,
    surfaceBlockScope: 'SURFACE_OR_LANE_ONLY',
    nextAction: 'Publish the exact blocker, park only that surface or lane, and keep the controller live.',
  });
}

export function reconcileDurableFlywheelController(projection = {}, options = {}) {
  const observedAtUtc = safeNow(options.nowUtc ?? projection?.observedAtUtc);
  const sourceRevision = sha(options.sourceRevision);
  const blockers = [];
  if (!projection || typeof projection !== 'object' || Array.isArray(projection)) {
    blockers.push('authoritative-programme-projection-invalid');
  }
  if (projection?.schemaVersion !== AUTHORITATIVE_PROGRAMME_PROJECTION_SCHEMA) {
    blockers.push('authoritative-programme-projection-schema-mismatch');
  }
  if (projection?.sourceConstructionMode !== 'production-contracts') {
    blockers.push('authoritative-programme-projection-not-production-constructed');
  }
  if (projection?.chatMemoryAuthoritative !== false) {
    blockers.push('chat-memory-authority-not-explicitly-disabled');
  }
  if (!observedAtUtc) blockers.push('controller-observation-time-invalid');
  if (!sourceRevision) blockers.push('controller-source-revision-invalid');
  const status = text(projection?.status).toUpperCase();
  if (!KNOWN_PROJECTION_STATES.has(status)) blockers.push('authoritative-programme-status-invalid');
  if (status === 'HOLD') blockers.push(...list(projection?.blockers).map((blocker) => `authority:${text(blocker)}`));
  if (blockers.length) {
    return holdResult('authoritative-programme-reconciliation-blocked', {
      blockers,
      observedAtUtc: observedAtUtc || null,
      sourceRevision: sourceRevision || null,
      projectionStatus: status || null,
      activeLane: projection?.lane ?? null,
    });
  }

  const identity = projectionIdentity(projection);
  const common = {
    schemaVersion: DURABLE_FLYWHEEL_CONTROLLER_SCHEMA,
    status,
    finalVerdict: 'DURABLE_FLYWHEEL_CONTROLLER_READY',
    observedAtUtc,
    sourceRevision,
    projectionStatus: status,
    activeLane: projection?.lane ?? null,
    laneIdentity: identity,
    blockers: [],
    boundedMutationSteps: 1,
    chatMemoryAuthoritative: false,
    productionContractsOnly: true,
    createsReplacementMachinery: false,
    mergeAuthority: false,
    leaseSeizureAllowed: false,
    controllerDisableAllowed: false,
    controllerShouldRemainEnabled: true,
    surfaceBlockScope: 'SURFACE_OR_LANE_ONLY',
  };
  if (status === 'TERMINAL_RECONCILIATION_REQUIRED') {
    return freeze({
      ...common,
      action: 'FINALIZE_EXACT_TERMINAL_LANE',
      allowWorkerTick: false,
      nextAction: 'Publish exact terminal evidence, release only the matching lease, then reconcile again.',
    });
  }
  if (status === 'ACTIVE') {
    return freeze({
      ...common,
      action: 'ADVANCE_EXISTING_ACTIVE_LANE',
      allowWorkerTick: true,
      nextAction: 'Allow the existing Mission Worker to advance one bounded action under the current lease.',
    });
  }
  if (status === 'READY') {
    return freeze({
      ...common,
      action: 'CREATE_CANONICAL_CONVEYOR_MISSION',
      allowWorkerTick: false,
      nextAction: 'Ask the Critical Backlog Conveyor to create the scheduler-authorized mission.',
    });
  }
  return freeze({
    ...common,
    action: 'WAIT_FOR_DURABLE_GOAL_EVIDENCE',
    allowWorkerTick: false,
    boundedMutationSteps: 0,
    nextAction: 'Remain idle until canonical durable sources expose buildable work.',
  });
}

export function buildFlywheelActionJournalV1({
  nowUtc,
  sourceRevision,
  result = {},
  actionResult = null,
  outcomeOwnershipSeedPublication = null,
  recurringCalibrationReadiness = null,
  learningPromotion = null,
  workspaceIntegritySeedPressurePublication = null,
  learningGoalReconciliation = null,
} = {}) {
  const learning = learningGoalReconciliation && typeof learningGoalReconciliation === 'object'
    ? learningGoalReconciliation
    : {};
  const diagnoses = list(learning.brainDiagnoses).map((entry) => freeze({
    eventId: text(entry?.eventId),
    capabilityId: text(entry?.capabilityId),
    attempted: entry?.attempted === true,
    ok: entry?.ok === true,
    reason: text(entry?.reason, 'UNKNOWN'),
    provider: text(entry?.provider),
    model: text(entry?.model),
    fallbackUsed: entry?.fallbackUsed === true,
  }));
  const attachments = list(learning.attachments).map((entry) => freeze({
    eventId: text(entry?.eventId),
    capabilityId: text(entry?.capabilityId),
    disposition: text(entry?.disposition, 'UNKNOWN'),
    ownerGoals: freeze(list(entry?.ownerGoals).map((value) => text(value)).filter(Boolean)),
    candidateId: text(entry?.candidateId),
    schedulerGoalId: text(entry?.schedulerGoalId),
  }));
  const promotedLessonIds = freeze(list(learningPromotion?.promotedLessonIds)
    .map((value) => text(value))
    .filter(Boolean));
  const createdCanonicalGoalIssueNumbers = freeze(list(learning.createdCanonicalGoalIssueNumbers)
    .map(positiveInteger)
    .filter(Boolean));
  const dedupedCanonicalGoalIssueNumbers = freeze(list(learning.dedupedCanonicalGoalIssueNumbers)
    .map(positiveInteger)
    .filter(Boolean));
  const actions = [
    outcomeOwnershipSeedPublication && freeze({
      actionKind: 'OUTCOME_OWNERSHIP_SEED_PUBLICATION',
      ok: outcomeOwnershipSeedPublication?.ok === true,
      reason: text(outcomeOwnershipSeedPublication?.reason || outcomeOwnershipSeedPublication?.finalVerdict, 'UNKNOWN'),
      missionId: text(outcomeOwnershipSeedPublication?.missionId),
    }),
    recurringCalibrationReadiness && freeze({
      actionKind: 'RECURRING_CALIBRATION',
      ok: recurringCalibrationReadiness?.ok === true,
      reason: text(recurringCalibrationReadiness?.reason || recurringCalibrationReadiness?.finalVerdict, 'UNKNOWN'),
    }),
    learningPromotion && freeze({
      actionKind: 'LEARNING_PROMOTION',
      ok: learningPromotion?.ok === true,
      reason: text(learningPromotion?.reason || learningPromotion?.finalVerdict, 'UNKNOWN'),
      promotedLessonCount: promotedLessonIds.length,
    }),
    workspaceIntegritySeedPressurePublication && freeze({
      actionKind: 'WORKSPACE_INTEGRITY_SEED_PRESSURE',
      ok: workspaceIntegritySeedPressurePublication?.ok === true,
      reason: text(workspaceIntegritySeedPressurePublication?.reason || workspaceIntegritySeedPressurePublication?.finalVerdict, 'UNKNOWN'),
      published: workspaceIntegritySeedPressurePublication?.published === true,
      deduped: workspaceIntegritySeedPressurePublication?.deduped === true,
      capabilityId: text(workspaceIntegritySeedPressurePublication?.capabilityId),
      targetRung: text(workspaceIntegritySeedPressurePublication?.targetRung),
      eventId: text(workspaceIntegritySeedPressurePublication?.eventId),
    }),
    learningGoalReconciliation && freeze({
      actionKind: 'LEARNING_GOAL_RECONCILIATION',
      ok: learning.ok === true,
      reason: text(learning.reason || learning.finalVerdict, 'UNKNOWN'),
      observedActionableEventCount: Number(learning.observedActionableEventCount || 0),
      attachedExistingOwnerCount: Number(learning.attachedExistingOwnerCount || 0),
      createdCanonicalGoalCount: Number(learning.createdCanonicalGoalCount || 0),
      dedupedCanonicalGoalCount: Number(learning.dedupedCanonicalGoalCount || 0),
      createdGoalCandidateCount: Number(learning.createdGoalCandidateCount || 0),
      brainDiagnosisAttemptCount: Number(learning.brainDiagnosisAttemptCount || 0),
      brainDiagnosisSuccessCount: Number(learning.brainDiagnosisSuccessCount || 0),
    }),
    freeze({
      actionKind: 'CONTROLLER_CYCLE_ACTION',
      ok: text(result?.status).toUpperCase() !== 'HOLD',
      status: text(result?.status, 'UNKNOWN'),
      action: text(result?.action, 'HOLD'),
      workerMissionId: text(result?.workerActionGrant?.missionId),
      workerActionId: text(result?.workerActionGrant?.actionId),
      actionResultOk: actionResult?.ok === true,
      blockers: freeze(list(result?.blockers).map((value) => text(value)).filter(Boolean)),
    }),
  ].filter(Boolean);

  return freeze({
    schemaVersion: DURABLE_FLYWHEEL_ACTION_JOURNAL_SCHEMA,
    participantId: DURABLE_FLYWHEEL_CONTROLLER_ID,
    observedAtUtc: text(nowUtc),
    sourceRevision: sha(sourceRevision),
    actions: freeze(actions),
    learning: freeze({
      promotedLessonIds,
      diagnoses: freeze(diagnoses),
      attachments: freeze(attachments),
      createdCanonicalGoalIssueNumbers,
      dedupedCanonicalGoalIssueNumbers,
      canonicalGoalAdmissionBlockers: freeze(list(learning.canonicalGoalAdmissionBlockers)
        .map((value) => text(value))
        .filter(Boolean)),
      createdGoalCandidateIds: freeze(list(learning.createdGoalCandidateIds)
        .map((value) => text(value))
        .filter(Boolean)),
      dedupedGoalCandidateIds: freeze(list(learning.dedupedGoalCandidateIds)
        .map((value) => text(value))
        .filter(Boolean)),
    }),
    provenance: freeze({
      source: 'durable-flywheel-controller',
      sharedWorkspacePublished: true,
      chatMemoryAuthoritative: false,
    }),
    authority: freeze({
      sourceMutationAuthorityAdded: false,
      runtimeMutationAuthorityAdded: false,
      mergeAuthorityAdded: false,
      deploymentAuthorityAdded: false,
      approvalBypassAuthorityAdded: false,
    }),
  });
}

function createCycleReceipt(result, projection, nowUtc, options = {}) {
  const identity = result.laneIdentity ?? projectionIdentity(projection);
  const id = text(options.receiptId, receiptId(nowUtc));
  const proofRef = `receipts/${id}.json`;
  return freeze({
    ...createSharedWorkspaceReceiptRecord({
      receiptId: id,
      participantId: DURABLE_FLYWHEEL_CONTROLLER_ID,
      timestampUtc: nowUtc,
      correlationId: identity.laneId || id,
      relatedIssue: `#${identity.issueNumber || DURABLE_FLYWHEEL_CONTROLLER_ISSUE}`,
      relatedPr: identity.prNumber ? `#${identity.prNumber}` : '',
      receivedRecordId: text(projection?.projectionReceipt?.receiptId, id),
      disposition: text(result.status, 'HOLD').toLowerCase(),
      summary: `${text(result.action, 'HOLD')}: ${text(result.nextAction, 'Stopped without mutation.')}`,
      proofRefs: [proofRef],
    }),
    schema: DURABLE_FLYWHEEL_CYCLE_RECEIPT_SCHEMA,
    controllerId: DURABLE_FLYWHEEL_CONTROLLER_ID,
    sourceRevision: result.sourceRevision,
    programmeStatus: text(result.projectionStatus, 'UNKNOWN'),
    action: text(result.action, 'HOLD'),
    laneId: identity.laneId || null,
    repository: identity.repository || null,
    issueNumber: identity.issueNumber,
    prNumber: identity.prNumber,
    branch: identity.branch || null,
    headSha: identity.headSha || null,
    blockers: list(result.blockers),
    allowWorkerTick: result.allowWorkerTick === true,
    boundedMutationSteps: result.boundedMutationSteps === 1 ? 1 : 0,
    workerActionGrantId: text(result.workerActionGrant?.grantId) || null,
    workerMissionId: text(result.workerActionGrant?.missionId) || null,
    workerActionId: text(result.workerActionGrant?.actionId) || null,
    goalClosureState: text(result.goalClosureResult?.state) || null,
    goalClosureStateReason: text(result.goalClosureResult?.stateReason) || null,
    goalClosureRepository: text(result.goalClosureResult?.repository) || null,
    goalClosureIssueNumber: positiveInteger(result.goalClosureResult?.issueNumber),
    goalClosureResultProofRefs: freeze(list(result.goalClosureResult?.resultProofRefs)),
    goalClosureReusableCapabilityId: text(result.goalClosureResult?.reusableCapabilityId) || null,
    goalClosureSharedLessonId: text(result.goalClosureResult?.sharedLessonId) || null,
    controllerDisableAllowed: result.controllerLivenessDecision?.disableAllowed === true,
    controllerShouldRemainEnabled: result.controllerLivenessDecision
      ? result.controllerLivenessDecision.controllerShouldRemainEnabled === true
      : result.controllerShouldRemainEnabled !== false,
    blockedSurfaceIds: freeze(list(result.controllerLivenessDecision?.blockedSurfaceIds)),
    selectedAlternateSurface: text(result.controllerLivenessDecision?.selectedAlternateSurface) || null,
    retryNextScheduledRun: result.controllerLivenessDecision?.retryNextScheduledRun === true,
    flywheelActionJournal: options.actionJournal || null,
    chatMemoryAuthoritative: false,
    createsReplacementMachinery: false,
    mergeAuthority: false,
    leaseSeizureAllowed: false,
  });
}

function transitionAuthorityResult(projection, sourceRevision, nowUtc, transitionState) {
  const terminal = transitionState === 'FINALIZING';
  const identity = projectionIdentity(projection);
  return freeze({
    schemaVersion: DURABLE_FLYWHEEL_CONTROLLER_SCHEMA,
    status: terminal ? 'TERMINAL_RECONCILIATION_REQUIRED' : 'ACTIVE',
    finalVerdict: 'DURABLE_FLYWHEEL_TRANSITION_RECONCILED',
    observedAtUtc: nowUtc,
    sourceRevision,
    projectionStatus: terminal ? 'TERMINAL_RECONCILIATION_REQUIRED' : 'ACTIVE',
    activeLane: projection?.lane ?? null,
    laneIdentity: identity,
    action: terminal
      ? 'ESTABLISH_EXACT_TERMINAL_RECONCILIATION_AUTHORITY'
      : 'ESTABLISH_EXACT_ACTIVE_LANE_AUTHORITY',
    blockers: [],
    allowWorkerTick: false,
    boundedMutationSteps: 0,
    chatMemoryAuthoritative: false,
    productionContractsOnly: true,
    createsReplacementMachinery: false,
    mergeAuthority: false,
    leaseSeizureAllowed: false,
    nextAction: 'Publish durable reconciliation evidence before exposing one bounded mutation step.',
  });
}

function hasOnlyTransitionAuthorityBlocker(projection, transitionState) {
  const expected = transitionState === 'FINALIZING'
    ? 'controller-heartbeat-terminal-lane-authority-unproven'
    : 'controller-heartbeat-active-lane-authority-unproven';
  return projection?.status === 'HOLD'
    && list(projection?.blockers).length === 1
    && projection.blockers[0] === expected;
}

function hasExactTerminalLaneIdentity(projection) {
  const identity = projectionIdentity(projection);
  return Boolean(
    projection?.lane?.valid === true
    && projection?.lane?.terminal === true
    && projection?.lane?.mergeEvidence?.affirmativelyMerged === true
    && projection?.mutationLease
    && identity.laneId
    && identity.repository
    && identity.issueNumber
    && identity.prNumber
    && identity.branch
    && identity.headSha
    && identity.leaseId
    && identity.ownerId
  );
}

function canBootstrapExactTerminalCleanupAuthority(projection) {
  if (!hasExactTerminalLaneIdentity(projection)) return false;
  const heartbeat = projection?.controllerHeartbeat;
  return projection?.status === 'HOLD'
    && list(projection?.blockers).includes('controller-heartbeat-terminal-lane-authority-unproven')
    && heartbeat?.valid === true
    && heartbeat?.fresh === true
    && heartbeat?.cycleState === 'FINALIZING'
    && heartbeat?.activeLaneId === projection.lane.laneId;
}

function hasExactTerminalCleanupAuthority(projection) {
  if (!hasExactTerminalLaneIdentity(projection)) return false;
  const heartbeat = projection?.controllerHeartbeat;
  return heartbeat?.valid === true
    && heartbeat?.fresh === true
    && heartbeat?.cycleState === 'FINALIZING'
    && heartbeat?.activeLaneId === projection.lane.laneId
    && heartbeat?.reconciliationSucceeded === true
    && heartbeat?.boundedMutationSteps === 1;
}

export async function publishDurableFlywheelCycleReceipt(receipt, options = {}) {
  const paths = resolveProgrammeAuthorityPaths({
    root: options.root,
    repoRoot: options.repoRoot,
  });
  if (!paths.ok) return freeze({ ok: false, reason: paths.reason, receipt });
  const write = await writeAtomicJson(
    paths.root,
    ['receipts', `${receipt.receiptId}.json`],
    receipt,
    { repoRoot: options.repoRoot, nowMs: Date.parse(receipt.timestampUtc) },
  );
  return freeze({
    ok: write.ok === true,
    reason: write.ok ? 'DURABLE_FLYWHEEL_CYCLE_RECEIPT_PUBLISHED' : write.reason,
    receipt,
    write,
  });
}

function heartbeatInput({
  state,
  sourceRevision,
  activeLaneId = '',
  nowUtc,
  boundedMutationSteps = 0,
  successful = false,
  cycleReceiptId = '',
}) {
  return freeze({
    controllerId: DURABLE_FLYWHEEL_CONTROLLER_ID,
    sourceRevision,
    cycleState: state,
    activeLaneId,
    lastSuccessfulReconciliationUtc: successful ? nowUtc : '',
    lastPublishedReceiptId: successful ? cycleReceiptId : '',
    timestampUtc: nowUtc,
    boundedMutationSteps,
    proofRefs: successful ? [`receipts/${cycleReceiptId}.json`] : [],
  });
}

function productionMachinery(overrides = {}) {
  const productionMode = Object.keys(overrides || {}).length === 0;
  return freeze({
    productionMode,
    publishControllerHeartbeat: overrides.publishControllerHeartbeat ?? publishProgrammeControllerHeartbeat,
    promoteIncidentLessons: overrides.promoteIncidentLessons
      ?? (productionMode
        ? promoteSharedWorkspaceLearningCandidatesV1
        : async () => freeze({
          ok: true,
          reason: 'INJECTED_MACHINERY_LEARNING_NOOP',
          promotedLessonIds: freeze([]),
          skippedLessonIds: freeze([]),
          errors: freeze([]),
          finalVerdict: 'FLYWHEEL_LEARNING_PROMOTION_TEST_SEAM',
        })),
    publishOutcomeOwnershipSeed: overrides.publishOutcomeOwnershipSeed
      ?? (productionMode
        ? publishStarfieldVrOutcomeOwnershipSeedV1
        : async () => freeze({
          ok: true,
          reason: 'INJECTED_MACHINERY_OUTCOME_OWNERSHIP_SEED_NOOP',
          missionId: 'starfield-vr-outcome-ownership',
          growthStage: 'SEEDED',
          finalVerdict: 'STARFIELD_VR_OUTCOME_OWNERSHIP_SEED_TEST_SEAM',
        })),
    readMissionRecord: overrides.readMissionRecord ?? readMissionRecord,
    loadAuthoritativeProjection: overrides.loadAuthoritativeProjection ?? readAuthoritativeProgrammeProjection,
    closeReadyGoal: overrides.closeReadyGoal ?? closeCanonicalGoalFromProgrammeProjection,
    finalizeTerminalLane: overrides.finalizeTerminalLane ?? finalizeTerminalImplementationLane,
    ensureBacklogMission: overrides.ensureBacklogMission ?? ensureCriticalBacklogMission,
    recoverOrphanedBacklogMission: overrides.recoverOrphanedBacklogMission ?? recoverOrphanedLegacyCriticalMission,
    publishReceipt: overrides.publishReceipt ?? publishDurableFlywheelCycleReceipt,
    loadCapacityRoutingInput: overrides.loadCapacityRoutingInput ?? readElasticMissionControllerCapacityRoutingInput,
    resolveCapacityCandidates: overrides.resolveCapacityCandidates ?? resolveElasticExternalCapacityCandidates,
    runRecurringCalibrationReadiness: overrides.runRecurringCalibrationReadiness ?? evaluateRecurringCalibrationReadinessV1,
    publishWorkspaceIntegritySeedPressure: overrides.publishWorkspaceIntegritySeedPressure
      ?? (productionMode
        ? publishWorkspaceIntegritySeedPressureEventV1
        : async () => null),
    reconcileLearningGoals: overrides.reconcileLearningGoals
      ?? (productionMode
        ? reconcileFlywheelLearningGoalsV1
        : async () => freeze({
          ok: true,
          reason: 'INJECTED_MACHINERY_LEARNING_GOAL_NOOP',
          observedActionableEventCount: 0,
          attachedExistingOwnerCount: 0,
          createdGoalCandidateCount: 0,
          dedupedGoalCandidateCount: 0,
          finalVerdict: 'FLYWHEEL_LEARNING_GOAL_RECONCILIATION_TEST_SEAM',
        })),
  });
}

// A queued grant is immutable. External publication has no lesson pack.
// Rebuild the current authority without attaching later advisory memory,
// then require the entire accepted envelope, including both memory fields.
function grantForPublication(projection, result, sourceRevision, capacity, resolveCandidates) {
  const missionId = projection.criticalBacklog?.activeMission?.missionId;
  const rows = list(result?.elasticIgnition?.dispatched).filter(row => row?.missionId === missionId);
  const grant = createExactWorkerActionGrant(
    rows.length ? { ...projection, engineeringLessonRecords: [] } : projection,
    sourceRevision, capacity, resolveCandidates,
  );
  if (!rows.length) return grant;
  const [entry] = rows;
  if (rows.length !== 1 || !grant || !missionWorkerActionGrantsMatchV1(entry.publishedActionGrant, grant)
      || entry.route !== grant.capacityRoute
      || !['missionId', 'missionRevision', 'issueNumber', 'actionId', 'grantId', 'adapter', 'workerId',
        'capacityReceiptId', 'sourceRevision'].every(key => entry[key] === grant[key])) return null;
  return freeze(entry.publishedActionGrant);
}

// Selection is ordered by mission recency. The capacity-aware publisher may
// have admitted a different runnable mission while the first one was held.
// Recheck that exact publication against fresh routing. Never issue a second
// publication or treat an outstanding handoff as proof of pickup.
function publishedRepairGrant(projection, result, sourceRevision, capacity, resolveCandidates) {
  const admission = result?.elasticAdmission;
  const ignition = result?.elasticIgnition;
  const selected = admission?.selectedMission;
  const entries = ignition?.dispatched;
  if (projection.status !== 'READY' || projection.lane || projection.mutationLease
      || result.programmeStatus !== 'READY' || result.workerRuntimeHold !== false
      || result.elasticAdmissionGate?.admissionPreflightEligible !== true
      || result.projection?.decision !== 'WAIT_EXTERNAL_ACTIVE_MISSION' || !result.projection.activeMission
      || projectElasticMissionExecutionObligation(admission, result.projection.activeMission).state !== 'RUNNABLE'
      || !['AGENT_IMPLEMENTATION', 'REPAIR_REQUIRED'].includes(selected?.currentPhase)
      || selected.dispatch?.status !== 'pending' || selected.cancelled === true
      || ignition?.ok !== true || ignition.resourceDisjointOneWriterProven !== true
      || ignition.indeterminatePublicationCount !== 0 || ignition.prHeadLease?.activeLease
      || !Array.isArray(entries) || entries.length !== ignition.dispatchCount
      || entries.some(row => row?.missionId === selected.missionId)) return null;
  const holds = list(ignition.held).filter(row => row?.missionId === selected.missionId);
  if (holds.length !== 1 || holds[0].reason !== 'DISTINCT_PROVEN_EXTERNAL_CAPACITY_UNAVAILABLE') return null;

  for (const entry of entries) {
    if (!entry || entry.sourceRevision !== sourceRevision || !entry.capacityReceiptId
        || entry.publicationIsTerminal !== false || entry.pickupProven !== false
        || entry.responsibilityRetained !== true || entry.handoffState !== 'PICKUP_PENDING'
        || entries.filter(row => row?.missionId === entry.missionId || row?.actionId === entry.actionId
          || row?.grantId === entry.grantId || row?.capacityReceiptId === entry.capacityReceiptId).length !== 1
        || list(ignition.held).some(row => row?.missionId === entry.missionId)) continue;
    const matches = admission.runnableMissions.filter(row => row?.missionId === entry.missionId);
    if (matches.length !== 1) continue;
    const [mission] = matches;
    if (mission.revision !== entry.missionRevision || mission.dispatch?.status !== 'pending'
        || mission.continuity?.parkingStatus !== 'ACTIVE' || mission.cancelled === true
        || !['AGENT_IMPLEMENTATION', 'REPAIR_REQUIRED'].includes(mission.currentPhase)
        || mission.repository !== 'Cheekyfellastef/stephan-os' || mission.git?.worktreeReady !== true
        || mission.dispatch.startedAt || mission.pullRequest?.number || mission.pullRequest?.headSha
        || mission.git.branch !== 'openclaw/elastic-goal-' + entry.issueNumber
        || mission.storeMetadata?.originalSourceAttemptFence || mission.storeMetadata?.supervisedRecoveryMaintenance
        || projectElasticMissionExecutionObligation({ ...admission, selectedMission: mission }, mission).state !== 'RUNNABLE') continue;
    const grant = grantForPublication({
      ...projection, criticalBacklog: { ...result.projection, activeMission: mission },
    }, result, sourceRevision, capacity, resolveCandidates);
    if (grant?.actionKind === 'agent-handoff' && !grant.prNumber && !grant.headSha) return grant;
  }
  return null;
}

function shouldAttemptOrphanRecovery(projection = {}) {
  const blockers = list(projection?.blockers).map((blocker) => text(blocker));
  return projection?.status === 'HOLD'
    && !projection?.lane
    && Boolean(projection?.scheduler?.selectedGoal)
    && projection?.criticalBacklog?.decision === 'WAIT_ACTIVE_MISSION'
    && text(projection?.criticalBacklog?.activeMission?.currentPhase).toUpperCase() === 'CREATE_WORKTREE'
    && blockers.some((blocker) => ORPHAN_DEADLOCK_BLOCKERS.has(blocker));
}

export async function runDurableFlywheelStartupCycle(machinery = {}, options = {}) {
  const deps = productionMachinery(machinery);
  let nowUtc = safeNow(options.nowUtc) || new Date().toISOString();
  const env = options.env ?? process.env;
  const sourceRevision = sha(options.sourceRevision ?? env.STEPHANOS_MISSION_WORKER_HEAD_SHA);
  const cycleReceiptId = receiptId(nowUtc);
  let controllerLivenessDecision = controllerLivenessBlockDecision(options);
  const serviceOptions = {
    ...options,
    env,
    nowUtc,
    sourceRevision,
    blockedAdapters: freeze([...list(controllerLivenessDecision?.blockedSurfaceIds)]),
  };
  if (!sourceRevision) {
    const result = holdResult('controller-source-revision-invalid', { observedAtUtc: nowUtc });
    const receipt = createCycleReceipt(result, null, nowUtc);
    const publication = await requiredFunction(deps.publishReceipt, 'publishReceipt')(receipt, serviceOptions);
    return freeze({ ...result, cycleReceipt: receipt, receiptPublication: publication });
  }

  const publishHeartbeat = requiredFunction(deps.publishControllerHeartbeat, 'publishControllerHeartbeat');
  // RECONCILING permits observation of an idle scheduler during a bounded cycle,
  // but carries zero mutation steps and no success receipt. STARTING is reserved
  // for boot before the controller has entered its reconciliation loop.
  const initialHeartbeat = await publishHeartbeat(heartbeatInput({
    state: 'RECONCILING',
    sourceRevision,
    nowUtc,
  }), serviceOptions);
  if (initialHeartbeat?.ok !== true) {
    const result = holdResult(`controller-heartbeat:${text(initialHeartbeat?.reason, 'publication-failed')}`, {
      observedAtUtc: nowUtc,
      sourceRevision,
    });
    const receipt = createCycleReceipt(result, null, nowUtc);
    const publication = await requiredFunction(deps.publishReceipt, 'publishReceipt')(receipt, serviceOptions);
    return freeze({ ...result, heartbeatPublication: initialHeartbeat, cycleReceipt: receipt, receiptPublication: publication });
  }

  // An unresolved Core maintenance attempt is an authority hold for this
  // controller's affected admission/release phases. Keep incident learning and
  // proof publication alive, but do not enter goal creation, closure, orphan
  // recovery, lane finalization, capacity routing or grant issuance. This
  // option only removes authority; no caller-supplied value can grant it.
  if (options.maintenanceContinuationHold != null && options.maintenanceContinuationHold !== false) {
    const candidate = options.maintenanceContinuationHold?.blocker;
    const blocker = typeof candidate === 'string' && /^[A-Z][A-Z0-9_]{1,159}$/.test(candidate)
      ? candidate : 'CORE_REPAIR_CONTINUATION_UNPROVEN';
    let learningPromotion;
    try {
      learningPromotion = await requiredFunction(deps.promoteIncidentLessons, 'promoteIncidentLessons')({
        ...serviceOptions, repoRoot: serviceOptions.repoRoot || process.cwd(), maxPromotions: 2,
      });
    } catch {
      learningPromotion = freeze({ ok: false, reason: 'LEARNING_PROMOTION_FAILED_SOFT',
        finalVerdict: 'FLYWHEEL_LEARNING_PROMOTION_DEGRADED' });
    }
    const result = holdResult(blocker, { observedAtUtc: nowUtc, sourceRevision });
    const receipt = createCycleReceipt(result, null, nowUtc);
    const receiptPublication = await requiredFunction(deps.publishReceipt, 'publishReceipt')(receipt, serviceOptions);
    const heartbeatPublication = await publishHeartbeat(heartbeatInput({
      state: 'HOLD', sourceRevision, nowUtc, blockers: [blocker],
    }), serviceOptions);
    return freeze({ ...result, learningPromotion, cycleReceipt: receipt, receiptPublication,
      heartbeatPublication, maintenanceContinuationHeld: true });
  }

  let outcomeOwnershipSeedPublication = null;
  try {
    outcomeOwnershipSeedPublication = await requiredFunction(
      deps.publishOutcomeOwnershipSeed,
      'publishOutcomeOwnershipSeed',
    )({
      root: serviceOptions.workspaceRoot || serviceOptions.root,
      repoRoot: serviceOptions.repoRoot || process.cwd(),
      timestampUtc: nowUtc,
      nowMs: Date.parse(nowUtc),
    });
  } catch (error) {
    outcomeOwnershipSeedPublication = freeze({
      ok: false,
      reason: 'OUTCOME_OWNERSHIP_SEED_PUBLICATION_FAILED_SOFT',
      error: text(error?.message, 'unknown'),
      missionId: 'starfield-vr-outcome-ownership',
      finalVerdict: 'STARFIELD_VR_OUTCOME_OWNERSHIP_SEED_DEGRADED',
    });
  }

  let recurringCalibrationReadiness = null;
  try {
    recurringCalibrationReadiness = await requiredFunction(
      deps.runRecurringCalibrationReadiness,
      'runRecurringCalibrationReadiness',
    )({
      ...serviceOptions,
      repoRoot: serviceOptions.repoRoot || process.cwd(),
      workspaceRoot: serviceOptions.workspaceRoot || serviceOptions.root,
      trigger: text(options.calibrationTrigger, 'SCHEDULED').toUpperCase(),
    });
  } catch (error) {
    recurringCalibrationReadiness = freeze({
      ok: false,
      reason: 'RECURRING_CALIBRATION_READINESS_FAILED_SOFT',
      error: text(error?.message, 'unknown'),
    });
  }

  let learningPromotion = null;
  try {
    learningPromotion = await requiredFunction(
      deps.promoteIncidentLessons,
      'promoteIncidentLessons',
    )({
      ...serviceOptions,
      repoRoot: serviceOptions.repoRoot || process.cwd(),
    });
  } catch (error) {
    learningPromotion = freeze({
      ok: false,
      reason: 'LEARNING_PROMOTION_FAILED_SOFT',
      error: text(error?.message, 'unknown'),
      finalVerdict: 'FLYWHEEL_LEARNING_PROMOTION_DEGRADED',
    });
  }

  let workspaceIntegritySeedPressurePublication = null;
  try {
    workspaceIntegritySeedPressurePublication = await requiredFunction(
      deps.publishWorkspaceIntegritySeedPressure,
      'publishWorkspaceIntegritySeedPressure',
    )({
      ...serviceOptions,
      root: serviceOptions.workspaceRoot || serviceOptions.root,
      repoRoot: serviceOptions.repoRoot || process.cwd(),
      timestampUtc: nowUtc,
      nowMs: Date.parse(nowUtc),
    });
  } catch (error) {
    workspaceIntegritySeedPressurePublication = freeze({
      ok: false,
      published: false,
      deduped: false,
      reason: 'WORKSPACE_INTEGRITY_SEED_PRESSURE_PUBLICATION_FAILED_SOFT',
      error: text(error?.message, 'unknown'),
      finalVerdict: 'WORKSPACE_INTEGRITY_SEED_PRESSURE_DEGRADED',
    });
  }

  let learningGoalReconciliation = null;
  try {
    learningGoalReconciliation = await requiredFunction(
      deps.reconcileLearningGoals,
      'reconcileLearningGoals',
    )({
      ...serviceOptions,
      root: serviceOptions.workspaceRoot || serviceOptions.root,
      repoRoot: serviceOptions.repoRoot || process.cwd(),
      nowMs: Date.parse(nowUtc),
      canonicalGoalAdmissionAuthorized: deps.productionMode === true,
      brainDiagnosisAuthorized: deps.productionMode === true,
    });
  } catch (error) {
    learningGoalReconciliation = freeze({
      ok: false,
      reason: 'LEARNING_GOAL_RECONCILIATION_FAILED_SOFT',
      error: text(error?.message, 'unknown'),
      finalVerdict: 'FLYWHEEL_LEARNING_GOAL_RECONCILIATION_DEGRADED',
    });
  }

  // Preparation may outlive the skew window. Bookkeeping time is not a live
  // authority observation override; explicit deterministic snapshots stay fixed.
  if (options.nowUtc === undefined) {
    nowUtc = new Date().toISOString();
    serviceOptions.nowUtc = nowUtc;
    const refreshedHeartbeat = await publishHeartbeat(heartbeatInput({
      state: 'RECONCILING', sourceRevision, nowUtc,
    }), serviceOptions);
    if (refreshedHeartbeat?.ok !== true) {
      const result = holdResult('controller-heartbeat:observation-refresh-failed', { observedAtUtc: nowUtc, sourceRevision });
      const receipt = createCycleReceipt(result, null, nowUtc);
      const publication = await requiredFunction(deps.publishReceipt, 'publishReceipt')(receipt, serviceOptions);
      return freeze({ ...result, heartbeatPublication: refreshedHeartbeat, cycleReceipt: receipt, receiptPublication: publication });
    }
  }
  const readProjection = requiredFunction(deps.loadAuthoritativeProjection, 'loadAuthoritativeProjection');
  const loadProjection = settings => readProjection({
    ...settings, nowUtc: options.nowUtc === undefined ? undefined : settings.nowUtc,
  });
  let transitionAuthorityReceipt = null;
  let transitionAuthorityReceiptPublication = null;
  let transitionAuthorityHeartbeatPublication = null;
  let missionAdmissionReceipt = null;
  let missionAdmissionReceiptPublication = null;
  let projection = await loadProjection(serviceOptions);
  const transitionState = projection?.lane?.active === true
    ? 'ACTIVE_LANE'
    : projection?.lane?.terminal === true
      ? 'FINALIZING'
      : !projection?.lane && projection?.scheduler?.selectedGoal
        ? 'RECONCILING'
        : '';
  if (transitionState) {
    const transitionHeartbeat = await publishHeartbeat(heartbeatInput({
      state: transitionState,
      sourceRevision,
      activeLaneId: projection?.lane?.laneId ?? '',
      nowUtc,
      boundedMutationSteps: 0,
    }), serviceOptions);
    if (transitionHeartbeat?.ok !== true) {
      const result = holdResult(`controller-heartbeat:${text(transitionHeartbeat?.reason, 'transition-publication-failed')}`, {
        observedAtUtc: nowUtc,
        sourceRevision,
        activeLane: projection.lane,
      });
      const receipt = createCycleReceipt(result, projection, nowUtc);
      const publication = await requiredFunction(deps.publishReceipt, 'publishReceipt')(receipt, serviceOptions);
      const holdHeartbeat = await publishHeartbeat(heartbeatInput({
        state: 'HOLD',
        sourceRevision,
        nowUtc,
        cycleReceiptId: receipt.receiptId,
        successful: publication?.ok === true,
      }), serviceOptions);
      return freeze({
        ...result,
        transitionHeartbeatPublication: transitionHeartbeat,
        heartbeatPublication: holdHeartbeat,
        cycleReceipt: receipt,
        receiptPublication: publication,
      });
    }
    projection = await loadProjection(serviceOptions);
    if (
      ['ACTIVE_LANE', 'FINALIZING'].includes(transitionState)
      && (
        hasOnlyTransitionAuthorityBlocker(projection, transitionState)
        || (transitionState === 'FINALIZING' && canBootstrapExactTerminalCleanupAuthority(projection))
      )
    ) {
      const authorityResult = transitionAuthorityResult(
        projection,
        sourceRevision,
        nowUtc,
        transitionState,
      );
      transitionAuthorityReceipt = createCycleReceipt(
        authorityResult,
        projection,
        nowUtc,
        { receiptId: `${receiptId(nowUtc)}-authority` },
      );
      transitionAuthorityReceiptPublication = await requiredFunction(
        deps.publishReceipt,
        'publishReceipt',
      )(transitionAuthorityReceipt, serviceOptions);
      if (transitionAuthorityReceiptPublication?.ok === true) {
        transitionAuthorityHeartbeatPublication = await publishHeartbeat(heartbeatInput({
          state: transitionState,
          sourceRevision,
          activeLaneId: projection?.lane?.laneId ?? '',
          nowUtc,
          boundedMutationSteps: 1,
          successful: true,
          cycleReceiptId: transitionAuthorityReceipt.receiptId,
        }), serviceOptions);
        if (transitionAuthorityHeartbeatPublication?.ok === true) {
          projection = await loadProjection(serviceOptions);
        } else {
          projection = {
            ...projection,
            status: 'HOLD',
            blockers: [
              ...list(projection.blockers),
              `controller-heartbeat:${text(
                transitionAuthorityHeartbeatPublication?.reason,
                'authority-publication-failed',
              )}`,
            ],
          };
        }
      } else {
        projection = {
          ...projection,
          status: 'HOLD',
          blockers: [
            ...list(projection.blockers),
            `transition-authority-receipt:${text(
              transitionAuthorityReceiptPublication?.reason,
              'publication-failed',
            )}`,
          ],
        };
      }
    }
  }

  let orphanRecovery = null;
  let orphanRecoveryRefresh = null;
  if (shouldAttemptOrphanRecovery(projection)) {
    orphanRecovery = await requiredFunction(
      deps.recoverOrphanedBacklogMission,
      'recoverOrphanedBacklogMission',
    )({
      env,
      now: new Date(nowUtc),
    });
    if (orphanRecovery?.ok === false) {
      projection = {
        ...projection,
        status: 'HOLD',
        blockers: [
          ...list(projection.blockers),
          `orphan-recovery:${text(orphanRecovery?.classification || orphanRecovery?.reason, 'failed')}`,
        ],
      };
    } else if (orphanRecovery?.recovered === true) {
      orphanRecoveryRefresh = await requiredFunction(
        deps.ensureBacklogMission,
        'ensureBacklogMission',
      )({
        env,
        now: new Date(nowUtc),
        blockedAdapters: serviceOptions.blockedAdapters,
        allowLegacyMissionCreation: false,
        admissionOwner: 'durable-flywheel-controller-orphan-recovery',
      });
      if (orphanRecoveryRefresh?.ok !== true) {
        projection = {
          ...projection,
          status: 'HOLD',
          blockers: [
            ...list(projection.blockers),
            `orphan-recovery-refresh:${text(orphanRecoveryRefresh?.classification || orphanRecoveryRefresh?.reason, 'failed')}`,
          ],
        };
      } else {
        projection = await loadProjection(serviceOptions);
      }
    }
  }

  const terminalCleanupAuthorized = transitionState === 'FINALIZING'
    && hasExactTerminalCleanupAuthority(projection);
  let result = terminalCleanupAuthorized
    ? freeze({
      ...transitionAuthorityResult(projection, sourceRevision, nowUtc, 'FINALIZING'),
      action: 'FINALIZE_EXACT_TERMINAL_LANE',
      boundedMutationSteps: 1,
      nextAction: 'Publish exact terminal evidence, release only the matching merged lease, then reconcile unrelated programme blockers independently.',
    })
    : reconcileDurableFlywheelController(projection, { nowUtc, sourceRevision });
  let goalClosureResult = null;
  const closurePlanReady = projection?.goalClosurePlan?.state === 'READY';
  if (closurePlanReady && ['ACTIVE', 'IDLE'].includes(result.status)) {
    goalClosureResult = await requiredFunction(deps.closeReadyGoal, 'closeReadyGoal')(
      projection,
      serviceOptions,
    );
    if (['CLOSED_COMPLETED', 'ALREADY_CLOSED'].includes(text(goalClosureResult?.state))) {
      const closureMutated = goalClosureResult.state === 'CLOSED_COMPLETED';
      projection = await loadProjection(serviceOptions);
      const refreshed = reconcileDurableFlywheelController(projection, { nowUtc, sourceRevision });
      if (closureMutated && refreshed.status !== 'ACTIVE') {
        result = freeze({
          ...refreshed,
          status: 'IDLE',
          action: 'CLOSE_CANONICAL_GOAL',
          allowWorkerTick: false,
          boundedMutationSteps: 1,
          goalClosureResult,
          nextAction: 'Refresh canonical goal truth and immediately continue the work-conserving controller cycle.',
        });
      } else {
        result = freeze({
          ...refreshed,
          goalClosureResult,
          ...(closureMutated && refreshed.status === 'ACTIVE'
            ? {
                action: 'ADVANCE_ACTIVE_LANE_AND_CLOSE_COMPLETED_GOAL',
                boundedMutationSteps: 1,
                nextAction: 'Keep the active worker moving while the retired goal releases capacity for the next scheduler refill.',
              }
            : {}),
        });
      }
    } else {
      result = freeze({ ...result, goalClosureResult });
    }
  }

  let actionResult = null;
  if (result.status === 'TERMINAL_RECONCILIATION_REQUIRED') {
    const identity = result.laneIdentity;
    actionResult = await requiredFunction(deps.finalizeTerminalLane, 'finalizeTerminalLane')({
      leaseId: identity.leaseId,
      laneId: identity.laneId,
      repository: identity.repository,
      issueNumber: identity.issueNumber,
      prNumber: identity.prNumber,
      branch: identity.branch,
      headSha: identity.headSha,
      ownerId: identity.ownerId,
      nowUtc,
    }, serviceOptions);
    if (actionResult?.ok !== true) {
      result = holdResult(`terminal-finalization:${text(actionResult?.reason, 'failed')}`, {
        observedAtUtc: nowUtc,
        sourceRevision,
        activeLane: projection.lane,
      });
    }
  } else if (result.status === 'IDLE' && projection?.lane?.reviewPending === true) {
    // A published elastic lane is deliberately not material ACTIVE work.
    // Re-read its exact lease-bound mission and allow only the existing PR
    // inspection adapter, without waiting for a legacy backlog mission.
    const grantProjection = await exactPublishedReviewGrantProjection(
      projection, deps.readMissionRecord, serviceOptions,
    );
    const blockDecision = controllerLivenessBlockDecision(options);
    let workerActionGrant = grantProjection
      ? createExactWorkerActionGrant(grantProjection, sourceRevision, null, deps.resolveCapacityCandidates)
      : null;
    if (workerActionGrant?.adapter !== 'openclaw-github-readonly'
        || workerActionGrant?.actionKind !== 'github-inspection'
        || workerActionGrant?.operation !== 'check-pr'
        || list(blockDecision?.blockedSurfaceIds).includes('openclaw-github-readonly'))
      workerActionGrant = null;
    controllerLivenessDecision = controllerLivenessDecisionForAdjudicatedGrant(
      options, blockDecision, workerActionGrant,
    );
    result = workerActionGrant ? freeze({
      ...result, action: 'INSPECT_EXISTING_ELASTIC_REVIEW',
      allowWorkerTick: true, boundedMutationSteps: 1,
      workerActionGrant, controllerLivenessDecision,
      nextAction: 'Inspect the exact published PR through the existing read-only worker adapter.',
    }) : freeze({
      ...holdResult('mission-worker:exact-review-action-grant-unavailable', {
        observedAtUtc: nowUtc, sourceRevision, activeLane: projection.lane,
      }), controllerLivenessDecision,
    });
  } else if (result.status === 'ACTIVE') {
    const capacityRouting = await requiredFunction(
      deps.loadCapacityRoutingInput,
      'loadCapacityRoutingInput',
    )(serviceOptions);
    const blockDecision = controllerLivenessBlockDecision(options);
    const routedCapacity = capacityRoutingWithLiveness(capacityRouting, blockDecision);
    const workerActionGrant = createExactWorkerActionGrant(
      projection,
      sourceRevision,
      routedCapacity,
      deps.resolveCapacityCandidates,
    );
    controllerLivenessDecision = controllerLivenessDecisionForAdjudicatedGrant(
      options,
      blockDecision,
      workerActionGrant,
    );
    if (!workerActionGrant) {
      result = freeze({
        ...holdResult('mission-worker:exact-action-grant-unavailable', {
          observedAtUtc: nowUtc,
          sourceRevision,
          activeLane: projection.lane,
        }),
        controllerLivenessDecision,
      });
    } else {
      result = freeze({ ...result, workerActionGrant, controllerLivenessDecision });
    }
  } else if (result.status === 'READY') {
    missionAdmissionReceipt = createCycleReceipt(
      result,
      projection,
      nowUtc,
      { receiptId: `${receiptId(nowUtc)}-admission` },
    );
    missionAdmissionReceiptPublication = await requiredFunction(
      deps.publishReceipt,
      'publishReceipt',
    )(missionAdmissionReceipt, serviceOptions);
    if (missionAdmissionReceiptPublication?.ok !== true) {
      result = holdResult(`mission-admission-receipt:${text(
        missionAdmissionReceiptPublication?.reason,
        'publication-failed',
      )}`, {
        observedAtUtc: nowUtc,
        sourceRevision,
      });
    } else {
      actionResult = await requiredFunction(deps.ensureBacklogMission, 'ensureBacklogMission')({
        env,
        now: new Date(nowUtc),
        blockedAdapters: serviceOptions.blockedAdapters,
      });
      if (actionResult?.ok !== true) {
        result = holdResult(`critical-backlog:${text(actionResult?.classification ?? actionResult?.reason, 'mission-create-failed')}`, {
          observedAtUtc: nowUtc,
          sourceRevision,
        });
      } else {
        // Elastic missions live outside the parked legacy critical backlog.
        // Admit only the exact, current-head, already completed Forge source
        // artifact for draft publication. Never synthesize a legacy lane,
        // grant an arbitrary elastic action or override an active owner.
        const elasticPublication = actionResult?.elasticAdmission?.selectedMission;
        const eligibleElasticMission = !projection?.lane
          && projection?.status === 'READY'
          && !actionResult?.projection?.activeMission
          && /^critical-[1-9][0-9]*-elastic-goal$/.test(text(elasticPublication?.missionId))
          && text(elasticPublication?.repository) === 'Cheekyfellastef/stephan-os'
          && text(elasticPublication?.git?.branch) === 'openclaw/elastic-goal-' + text(elasticPublication?.missionId).split('-')[1]
          && elasticPublication?.continuity?.parkingStatus === 'ACTIVE';
        // Use the existing exact-action validator for ordinary stages. Never
        // revive parked work, invent writer authority or bypass source fencing.
        const eligibleReadOnlyOrSignedStep = eligibleElasticMission
          && ['CREATE_WORKTREE', 'VERIFYING', 'CHECK_PULL_REQUEST'].includes(text(elasticPublication?.currentPhase))
          && elasticPublication?.dispatch?.status !== 'running';
        const eligibleElasticPublication = eligibleElasticMission
          && elasticPublication?.currentPhase === 'GITHUB_COMMIT'
          && elasticPublication?.dispatch?.adapter === 'foundry-forge'
          && elasticPublication?.dispatch?.status === 'complete'
          && elasticPublication?.continuity?.parkingStatus === 'ACTIVE'
          && elasticPublication?.sourcePublication?.exactParentHead === sourceRevision
          && /^[a-f0-9]{64}$/.test(text(elasticPublication?.sourcePublication?.artifactSha256))
          && /^[a-f0-9]{40}$/.test(text(elasticPublication?.sourcePublication?.exactResultTree))
          && text(elasticPublication?.git?.branch) === text(elasticPublication?.sourcePublication?.canonicalBranch);
        const grantProjection = {
          ...projection,
          criticalBacklog: {
            ...actionResult.projection,
            ...((eligibleElasticPublication || eligibleReadOnlyOrSignedStep) ? { activeMission: elasticPublication } : {}),
          },
        };
        const capacityRouting = await requiredFunction(
          deps.loadCapacityRoutingInput,
          'loadCapacityRoutingInput',
        )(serviceOptions);
        const blockDecision = controllerLivenessBlockDecision(options);
        const routedCapacity = capacityRoutingWithLiveness(capacityRouting, blockDecision);
        const workerActionGrant = grantForPublication(
          grantProjection,
          actionResult,
          sourceRevision,
          routedCapacity,
          deps.resolveCapacityCandidates,
        ) ?? publishedRepairGrant(projection, actionResult, sourceRevision, routedCapacity, deps.resolveCapacityCandidates);
        controllerLivenessDecision = controllerLivenessDecisionForAdjudicatedGrant(
          options,
          blockDecision,
          workerActionGrant,
        );
        if (!workerActionGrant) {
          result = freeze({
            ...holdResult('mission-worker:exact-action-grant-unavailable', {
              observedAtUtc: nowUtc,
              sourceRevision,
            }),
            controllerLivenessDecision,
          });
        } else {
          result = freeze({
            ...result,
            workerActionGrant,
            controllerLivenessDecision,
            allowWorkerTick: true,
            nextAction: actionResult.createdMission
              ? 'Allow the existing Mission Worker to process the newly created canonical mission.'
              : 'Allow the existing Mission Worker to continue the conveyor-authorized mission.',
          });
        }
      }
    }
  }

  const flywheelActionJournal = buildFlywheelActionJournalV1({
    nowUtc,
    sourceRevision,
    result,
    actionResult,
    outcomeOwnershipSeedPublication,
    recurringCalibrationReadiness,
    learningPromotion,
    workspaceIntegritySeedPressurePublication,
    learningGoalReconciliation,
  });
  const receipt = createCycleReceipt(result, projection, nowUtc, {
    actionJournal: flywheelActionJournal,
  });
  const receiptPublication = await requiredFunction(deps.publishReceipt, 'publishReceipt')(receipt, serviceOptions);
  if (receiptPublication?.ok !== true) {
    result = holdResult(`cycle-receipt:${text(receiptPublication?.reason, 'publication-failed')}`, {
      observedAtUtc: nowUtc,
      sourceRevision,
      activeLane: projection?.lane,
      blockers: result.blockers,
    });
  }
  // A missing exact worker grant with no active lane is an idle admission wait,
  // not programme-wide mutation unsafety. Keep the heartbeat in zero-authority
  // reconciliation so independent eligible goals can still be admitted.
  const idleGrantWait = result.status === 'HOLD'
    && !projection?.lane
    && result.allowWorkerTick === false
    && result.boundedMutationSteps === 0
    && list(result.blockers).length === 1
    && result.blockers[0] === 'mission-worker:exact-action-grant-unavailable';
  const finalState = idleGrantWait ? 'RECONCILING' : result.status === 'HOLD'
    ? 'HOLD'
    : result.status === 'ACTIVE'
      ? 'ACTIVE_LANE'
      : 'IDLE';
  const finalHeartbeat = await publishHeartbeat(heartbeatInput({
    state: finalState,
    sourceRevision,
    activeLaneId: finalState === 'ACTIVE_LANE' ? text(projection?.lane?.laneId) : '',
    nowUtc,
    cycleReceiptId: idleGrantWait ? '' : receipt.receiptId,
    boundedMutationSteps: result.boundedMutationSteps,
    successful: !idleGrantWait && receiptPublication?.ok === true,
  }), serviceOptions);
  if (finalHeartbeat?.ok !== true) {
    result = holdResult(`controller-heartbeat:${text(finalHeartbeat?.reason, 'final-publication-failed')}`, {
      observedAtUtc: nowUtc,
      sourceRevision,
      activeLane: projection?.lane,
    });
  }
  return freeze({
    ...result,
    authoritativeProjection: projection,
    actionResult,
    transitionAuthorityReceipt,
    transitionAuthorityReceiptPublication,
    transitionAuthorityHeartbeatPublication,
    missionAdmissionReceipt,
    missionAdmissionReceiptPublication,
    orphanRecovery,
    orphanRecoveryRefresh,
    outcomeOwnershipSeedPublication,
    recurringCalibrationReadiness,
    learningPromotion,
    workspaceIntegritySeedPressurePublication,
    learningGoalReconciliation,
    flywheelActionJournal,
    cycleReceipt: receipt,
    receiptPublication,
    heartbeatPublication: finalHeartbeat,
    controllerLivenessDecision,
  });
}

export function renderDurableFlywheelReceipt(result) {
  if (!result || typeof result !== 'object') throw new TypeError('result is required');
  return [
    'Durable Flywheel Reconciliation Receipt VNext',
    `Status: ${text(result.status, 'HOLD')}`,
    `Observed-At: ${text(result.observedAtUtc, 'unproven')}`,
    `Source-Revision: ${text(result.sourceRevision, 'unproven')}`,
    `Projection-Status: ${text(result.projectionStatus, 'unproven')}`,
    `Action: ${text(result.action, 'none')}`,
    `Worker-Tick-Allowed: ${result.allowWorkerTick === true}`,
    'Chat-Memory-Authoritative: false',
    'Creates-Replacement-Machinery: false',
    'Merge-Authority: false',
    'Lease-Seizure-Allowed: false',
    `Next-Action: ${text(result.nextAction, 'none')}`,
    `Blockers: ${list(result.blockers).length ? result.blockers.join(', ') : 'none'}`,
  ].join('\n');
}
