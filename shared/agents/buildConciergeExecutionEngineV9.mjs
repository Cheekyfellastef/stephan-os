import { validateConciergeCommand } from './battleBridgeBuildConciergeV2.mjs';
import { routeProviderIndependentMissionCapacityV1 } from './providerIndependentMissionCapacityRouteV1.mjs';
import { projectMissionOrchestratorSourceAdmissionV1 } from './missionOrchestrator.mjs';
import {
  MAXIMUM_BUILD_LANES,
  MINIMUM_BUILD_LANES,
  deriveElasticBuildWidth,
  selectResourceDisjointCandidates,
} from './elasticBuildCapacityV1.mjs';

export const BUILD_CONCIERGE_EXECUTION_ENGINE_V9_SCHEMA = 'stephanos.build-concierge.execution-engine.v9';
export const CONNECTOR_CAPABILITY_PROBE_V1_SCHEMA = 'stephanos.connector-capability-probe.v1';
export const BUILD_ENGINE_READINESS_V1_SCHEMA = 'stephanos.build-engine-readiness.v1';

const COMMANDS = Object.freeze({
  source_only_build_goal: ['npm run stephanos:build', 'npm run stephanos:verify'],
  proof_only_goal: ['npm run stephanos:verify'],
  ui_surface_goal: ['npm run stephanos:build', 'npm run stephanos:browser-proof'],
  backend_api_goal: ['npm run stephanos:build', 'npm run stephanos:verify'],
});
const PROOFS = Object.freeze({
  source_only_build_goal: ['source-diff', 'local-build', 'local-verify'],
  proof_only_goal: ['local-verify', 'receipt-review'],
  ui_surface_goal: ['source-diff', 'local-build', 'browser-proof', 'surface-render'],
  backend_api_goal: ['source-diff', 'local-build', 'api-route-proof', 'local-verify'],
});
const LANES = Object.freeze({
  source_only_build_goal: 'source-build-proof-lane',
  proof_only_goal: 'proof-only-lane',
  ui_surface_goal: 'ui-surface-proof-lane',
  backend_api_goal: 'backend-api-proof-lane',
  unknown: 'unknown-inspection-lane',
});

const PROGRAM_ISSUES = Object.freeze([1284, 1286, 1287, 1290, 1291, 1292, 1293]);
const ISSUE_TITLES = Object.freeze({
  1284: 'Codex-resilience builder lane capability',
  1286: 'Operator automation layer',
  1287: 'Verification Harness V1',
  1290: 'Shared Agent Workspace V1',
  1291: 'Remote Battle Bridge Bootstrap V1',
  1292: 'Codex Dispatch Queue V1',
  1293: 'Automated Codex Dispatcher V1',
});
const PRIORITY_ORDER = Object.freeze([1290, 1287, 1291, 1292, 1293, 1284, 1286]);

function text(value, fallback = '') { const normalized = String(value ?? '').trim(); return normalized || fallback; }
function list(value) { return Array.isArray(value) ? value : []; }
function unique(values = []) { return [...new Set(values.filter(Boolean).map(String))]; }
function goalFromReceipt(receipt = {}) { return receipt.goal && typeof receipt.goal === 'object' ? receipt.goal : receipt; }
function candidateId(receipt = {}, index = 0) { const goal = goalFromReceipt(receipt); return text(goal.id || receipt.receiptId || `live-goal-${index + 1}`); }
function boolCapability(value) { return value === true ? 'OK' : (value === false ? 'BLOCKED' : 'UNKNOWN'); }
function issueKey(issue) { return `#${issue}`; }
function normalizedResourceIds(value) {
  return unique(list(value).map((entry) => text(entry).toLowerCase()));
}
function activeLane(value, index) {
  if (typeof value === 'string') return { laneId:text(value, `active-lane-${index + 1}`), resourceIds:[] };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { laneId:'', resourceIds:[] };
  return { laneId:text(value.laneId || value.id), resourceIds:normalizedResourceIds(value.resourceIds) };
}

function ownedJob(value) {
  return value !== undefined && value !== null
    && !(typeof value === 'string' && ['', 'none'].includes(value.trim().toLowerCase()));
}

function buildExecutionCapacity(input) {
  // Re-evaluate the existing route from its source evidence. A readiness enum,
  // connector flag or previously projected dispatchAllowed is not capacity.
  const mission = input.mission;
  const sourceAdmission = projectMissionOrchestratorSourceAdmissionV1(mission);
  const ownerHeld = Boolean(mission?.dispatch && mission.dispatch.status !== 'pending')
    || [input.activeJob, input.nativeJob, input.activeNativeJob].some(ownedJob);
  let route;
  // Derive task class/cost from the existing mission, rather than accepting a
  // cheaper caller-selected task to qualify the same mission's capacity.
  try { route = routeProviderIndependentMissionCapacityV1({ ...input, task: undefined }); }
  catch { route = null; }
  const missionBound = Boolean(sourceAdmission.valid && typeof input.sourceHead === 'string'
    && /^[a-f0-9]{40}$/.test(input.sourceHead));
  const eligible = missionBound && !ownerHeld && route?.dispatchAllowed === true;
  const blockers = unique([
    ...sourceAdmission.blockers,
    ...(!missionBound ? ['Existing pending source mission and exact source head are not proven.'] : []),
    ...(ownerHeld ? ['An existing or unproven job owns the mission; preserve its current provider and custody.'] : []),
    ...(!eligible ? list(route?.blockers) : []),
  ]);
  const stage = eligible ? 'QUALIFIED_CAPACITY_SELECTED'
    : ownerHeld || route?.finalVerdict === 'MISSION_CONTROLLER_EXISTING_DISPATCH_PRESERVED'
      ? 'PRESERVED_REPORTED_DISPATCH' : 'BLOCKED_OR_UNPROVEN';
  return Object.freeze({ eligible, ownerHeld, missionId: text(mission?.missionId),
    stage,
    reportedMissionProvider: text(mission?.dispatch?.adapter, 'UNKNOWN'),
    sourceHead: missionBound ? input.sourceHead : 'UNKNOWN',
    selectedRoute: eligible ? text(route?.route, 'UNKNOWN') : 'none',
    selectedProvider: eligible ? text(route?.adapter, 'UNKNOWN') : 'none',
    selectedWorkerId: eligible ? text(route?.workerId, 'UNKNOWN') : 'none',
    selectedCapacityReceiptId: eligible ? text(route?.selectedCapacityReceiptId, 'none') : 'none',
    taskClass: text(route?.task?.taskClass, 'UNKNOWN'), routeVerdict: text(route?.finalVerdict, 'UNKNOWN'),
    capacityDecision: text(route?.codex?.decision, 'CODEX_CAPACITY_UNKNOWN'),
    blockers });
}

export function buildConnectorCapabilityProbeV1(input = {}) {
  const github = input.github || input.githubConnector || {};
  const codex = input.codex || {};
  const read = boolCapability(github.readAvailable ?? github.read ?? github.adapterAvailable);
  const comment = boolCapability(github.commentAvailable ?? github.comment ?? github.issueCommentWriteAvailable);
  const branch = boolCapability(github.branchCreateAvailable ?? github.branchCreate ?? github.createBranchAvailable);
  const fileWrite = boolCapability(github.fileWriteAvailable ?? github.fileWrite ?? github.contentsWriteAvailable);
  const prCreate = boolCapability(github.prCreateAvailable ?? github.prCreate ?? github.pullRequestCreateAvailable);
  const codexDispatch = boolCapability(codex.dispatchIntegrationAvailable ?? codex.dispatchAvailable ?? codex.integrationAvailable);
  const blockers = unique([
    read !== 'OK' ? 'GitHub read capability is not proven.' : '',
    comment !== 'OK' ? 'GitHub comment capability is not proven.' : '',
    branch !== 'OK' ? 'GitHub branch creation capability is not proven.' : '',
    fileWrite !== 'OK' ? 'GitHub file write capability is not proven.' : '',
    prCreate !== 'OK' ? 'GitHub PR creation capability is not proven.' : '',
    codexDispatch !== 'OK' ? 'Codex dispatch integration is not proven.' : '',
  ]);
  return Object.freeze({
    schemaVersion: CONNECTOR_CAPABILITY_PROBE_V1_SCHEMA,
    github: { read, comment, branch, fileWrite, prCreate },
    codex: {
      dispatchIntegration: codexDispatch,
      capacityState: text(codex.capacityState || codex.meterState, codexDispatch === 'OK' ? 'unknown' : 'blocked-by-no-integration'),
      lastAttemptUtc: text(codex.lastAttemptUtc || codex.lastDispatchAttemptUtc, 'none'),
      nextRetryUtc: text(codex.nextRetryUtc || codex.nextDispatchRetryUtc, 'unknown'),
    },
    blockers,
    finalVerdict: blockers.length ? 'CONNECTOR_CAPABILITY_PROBE_BLOCKED_OR_UNKNOWN' : 'CONNECTOR_CAPABILITY_PROBE_READY',
  });
}

function classifyProgramIssue(issue, context = {}) {
  const probe = context.connectorCapabilityProbe || buildConnectorCapabilityProbeV1(context);
  const workspaceReady = context.sharedWorkspaceReady === true || context.workspace?.ready === true;
  const verificationReady = context.verificationHarnessReady === true || context.verification?.ready === true;
  const localWindowsProofReady = context.localWindowsProofReady === true || context.localWindowsProof?.ready === true;
  const openclawReady = context.openclawReady === true || context.openclaw?.builderReady === true;
  const codexDispatchReady = probe.codex.dispatchIntegration === 'OK';
  const githubWritesReady = ['branch', 'fileWrite', 'prCreate'].every((key) => probe.github[key] === 'OK');

  if (context.doneIssues && list(context.doneIssues).map(Number).includes(Number(issue))) return 'DONE';
  if (issue === 1290) return githubWritesReady ? 'READY_TO_BUILD' : 'BLOCKED_BY_SAFETY_POLICY';
  if (issue === 1287) return workspaceReady ? (githubWritesReady ? 'READY_TO_BUILD' : 'BLOCKED_BY_SAFETY_POLICY') : 'NEEDS_CODEX';
  if (issue === 1291) return verificationReady ? 'NEEDS_LOCAL_WINDOWS_PROOF' : 'NEEDS_CODEX';
  if (issue === 1292) return workspaceReady ? (githubWritesReady ? 'READY_TO_BUILD' : 'BLOCKED_BY_SAFETY_POLICY') : 'NEEDS_CODEX';
  if (issue === 1293) return codexDispatchReady ? 'READY_TO_BUILD' : 'BLOCKED_BY_MISSING_INTEGRATION';
  if (issue === 1284) return openclawReady ? 'READY_TO_BUILD' : 'NEEDS_OPENCLAW';
  if (issue === 1286) return localWindowsProofReady ? 'READY_TO_BUILD' : 'NEEDS_OPENCLAW';
  return 'BLOCKED_BY_UNCLEAR_SCOPE';
}

export function buildBuildEngineReadinessV1(input = {}) {
  const probe = buildConnectorCapabilityProbeV1(input);
  const executionCapacity = buildExecutionCapacity(input);
  const issueClassifications = PRIORITY_ORDER.map((issue) => {
    const scopeClassification = classifyProgramIssue(issue, { ...input, connectorCapabilityProbe: probe });
    const classification = scopeClassification === 'READY_TO_BUILD'
      ? 'SCOPE_SELECTED_ONLY' : scopeClassification;
    const reason = scopeClassification === 'READY_TO_BUILD'
      ? 'Scope selection is modeled separately from current route eligibility and physical worker pickup.'
      : classification === 'NEEDS_CODEX'
        ? 'Source implementation is needed before this dependent lane can be proven.'
        : classification === 'NEEDS_OPENCLAW'
          ? 'OpenClaw local capability/proof is needed before this lane can advance.'
          : classification === 'NEEDS_LOCAL_WINDOWS_PROOF'
            ? 'Battle Bridge scheduled task, service, or worker recovery proof must be captured locally.'
            : classification === 'BLOCKED_BY_MISSING_INTEGRATION'
              ? 'Automated Codex dispatch integration is not proven; record blocked-by-no-integration until a real path exists.'
              : classification === 'BLOCKED_BY_SAFETY_POLICY'
                ? 'GitHub write capability is not fully proven for branch/file/PR operations.'
                : classification === 'DONE'
                  ? 'Done marker supplied by receipts/context.'
                  : 'Scope is not yet precise enough for a safe build.';
    return Object.freeze({ issue: issueKey(issue), title: ISSUE_TITLES[issue], classification, scopeClassification, reason });
  });
  const nextBuild = issueClassifications.find((item) => item.scopeClassification === 'READY_TO_BUILD') || null;
  const blockers = unique([
    ...executionCapacity.blockers,
    ...(!executionCapacity.eligible ? list(probe.blockers) : []),
  ]);
  return Object.freeze({
    schemaVersion: BUILD_ENGINE_READINESS_V1_SCHEMA,
    connectorCapabilityProbe: probe,
    issueClassifications,
    priorityOrder: PRIORITY_ORDER.map(issueKey),
    selectedNextBuild: nextBuild ? `${nextBuild.issue} ${nextBuild.title}` : 'none',
    selectedNextBuildAdvisory: true,
    buildingNow: 'none',
    physicalPickupProven: false,
    executionCapacity,
    retry: {
      lastAttemptUtc: text(input.codexStatus?.lastAttemptUtc || input.mission?.dispatch?.lastAttemptUtc, 'unknown'),
      nextRetryUtc: text(input.codexStatus?.naturalResetAtUtc || input.mission?.dispatch?.nextRetryUtc, 'unknown'),
      automaticResumeEligible: executionCapacity.eligible,
      resumeAdmissionRequired: true,
      automaticResumeExecuted: false,
      selectedFallbackProvider: executionCapacity.eligible && executionCapacity.selectedProvider !== 'codex'
        ? executionCapacity.selectedProvider : 'none',
      fallbackOwner: 'none',
      handoffResponsibilityRetained: true,
    },
    nextThreeActions: executionCapacity.eligible ? [
      'Continue the same pending mission through its existing qualified provider route.',
      'Retain ownership until exact task/source/worker pickup is proven.',
      'Run the existing proof and protected publication gates before reporting completion.',
    ] : [
      'Preserve the original mission and any existing dispatch owner.',
      'Refresh canonical capacity and qualification receipts through the existing provider router.',
      'Re-evaluate the same pending mission without treating reset time or selection as pickup.',
    ],
    operatorNeeded: blockers.some((blocker) => /approval|policy|local windows/i.test(blocker)),
    localWindowsProofNeeded: issueClassifications.some((item) => item.classification === 'NEEDS_LOCAL_WINDOWS_PROOF'),
    codexNeeded: issueClassifications.some((item) => item.classification === 'NEEDS_CODEX'),
    openclawNeeded: issueClassifications.some((item) => item.classification === 'NEEDS_OPENCLAW'),
    blockers,
    exactNextPromptOrCommand: executionCapacity.eligible
      ? 'Continue the original mission through the canonical provider router; selection does not prove pickup.'
      : (blockers[0] || 'Refresh canonical capacity evidence and re-evaluate the same mission.'),
    finalVerdict: executionCapacity.eligible ? 'BUILD_ENGINE_READINESS_READY_MODEL_ONLY' : 'BUILD_ENGINE_READINESS_BLOCKED_OR_WAITING',
    commandExecutionAllowed: false,
    mergeAllowed: false,
    codexDispatchAllowed: false,
  });
}

export function classifyBuildConciergeGoal(goalInput = {}) {
  const goal = goalFromReceipt(goalInput);
  const haystack = `${goal.title || ''}\n${goal.intent || ''}`.toLowerCase();
  const blockers = [];
  if (!text(goal.title) || !text(goal.intent)) blockers.push('Goal title and intent are required before classification.');
  const unsafe = /\b(merge|push|deploy|delete|secret|token|password|approval token|sudo|curl|wget|rm -rf|checkout|reset)\b/i;
  if (unsafe.test(haystack)) blockers.push('Goal contains unsafe automation, secret, merge, or destructive-command intent.');
  let classification = 'unknown';
  if (!blockers.length) {
    if (/\b(ui|surface|dashboard|panel|render|browser|dom|css|clipboard|mission operations|goal dashboard)\b/.test(haystack)) classification = 'ui_surface_goal';
    else if (/\b(api|backend|server|route|endpoint|service|receipt|projection)\b/.test(haystack)) classification = 'backend_api_goal';
    else if (/\b(proof|verify|test|receipt|evidence|browser proof)\b/.test(haystack) && !/\b(build|implement|add|fix|source|code)\b/.test(haystack)) classification = 'proof_only_goal';
    else if (/\b(build|implement|add|fix|source|code|refactor|test)\b/.test(haystack)) classification = 'source_only_build_goal';
  }
  if (classification === 'unknown' && !blockers.length) blockers.push('Goal intent does not match source-only, proof-only, UI/surface, or backend/API classifiers; unknown stays unknown.');
  return { classification, blockers, confidence: classification === 'unknown' ? 'low' : 'medium' };
}

export function buildCodexMissionPacket({ receipt = {}, candidate = {} } = {}) {
  const goal = goalFromReceipt(receipt);
  return [
    `Build Concierge V9 mission packet for ${candidate.candidateId || candidateId(receipt)}`,
    `Title: ${text(goal.title, candidate.title || 'unknown')}`,
    `Intent: ${text(goal.intent, 'unknown')}`,
    `Suggested lane: ${candidate.suggestedLane || 'unknown'}`,
    `Required proof families: ${list(candidate.requiredProofFamilies).join(', ') || 'unknown'}`,
    `Allowlisted proof commands: ${list(candidate.declaredAllowlistedProofCommands).join(' && ') || 'none'}`,
    'Guardrails: no command execution by projection, no merge execution, no fake GitHub/local/browser proof, preserve exact-head approval and post-merge reproof.',
  ].join('\n');
}

export function buildConciergeExecutionEngineV9(input = {}) {
  const receipts = list(input.receipts || input.goalReceipts);
  const adapterAvailable = input.dispatchAdapterAvailable === true || input.githubCodexMissionDispatchAvailable === true;
  const sourceApproved = input.sourceApproved === true || input.explicitSourceApproval === true;
  const requestedActive = list(input.activeExecutionLanes || input.activeExecutionLane || input.activeProofLane).filter(Boolean).map(activeLane);
  const minimumParallelLanes = input.minimumParallelLanes ?? MINIMUM_BUILD_LANES;
  const maximumParallelLanes = input.maximumParallelLanes ?? MAXIMUM_BUILD_LANES;
  const availableExecutorSlots = input.availableExecutorSlots ?? MAXIMUM_BUILD_LANES;
  const blockers = [];
  if (requestedActive.some((lane) => !lane.laneId)) blockers.push('Active execution lane identity is invalid.');
  if (requestedActive.length > 1 && requestedActive.some((lane) => lane.resourceIds.length === 0)) blockers.push('Multiple active execution lanes require explicit resource scopes.');
  const activeResources = requestedActive.flatMap((lane) => lane.resourceIds);
  if (new Set(activeResources).size !== activeResources.length) blockers.push('Multiple active execution lanes conflict on a declared resource scope.');
  const buildEngineReadiness = buildBuildEngineReadinessV1(input);
  const executionCapacity = buildEngineReadiness.executionCapacity;
  const enrichedCandidates = receipts.map((receipt, index) => {
    const goal = goalFromReceipt(receipt);
    const classified = classifyBuildConciergeGoal(receipt);
    const commands = COMMANDS[classified.classification] || [];
    const commandProof = commands.map(validateConciergeCommand);
    const unsafeCommandBlockers = commandProof.filter((proof) => !proof.allowed).map((proof) => proof.blocker);
    const manualDispatchRequired = classified.classification !== 'unknown' && !adapterAvailable
      && !executionCapacity.eligible && !executionCapacity.ownerHeld;
    const dispatchReady = classified.classification !== 'unknown' && (adapterAvailable || executionCapacity.eligible)
      && sourceApproved && !classified.blockers.length && !unsafeCommandBlockers.length;
    const candidate = {
      candidateId: candidateId(receipt, index),
      missionId: text(goal.missionId || receipt.missionId),
      title: text(goal.title, 'Untitled Build Concierge goal'),
      classification: classified.classification,
      suggestedLane: LANES[classified.classification],
      resourceIds: normalizedResourceIds(goal.resourceIds),
      requiredProofFamilies: PROOFS[classified.classification] || [],
      declaredAllowlistedProofCommands: commandProof.filter((proof) => proof.allowed).map((proof) => proof.command),
      dispatchReadiness: dispatchReady ? 'ELIGIBLE_FOR_RESOURCE_ADMISSION' : (manualDispatchRequired ? 'MANUAL_DISPATCH_REQUIRED' : 'BLOCKED_OR_UNKNOWN'),
      dispatchReady:false,
      blockerReasons: unique([...classified.blockers, ...unsafeCommandBlockers, ...(adapterAvailable && !sourceApproved && classified.classification !== 'unknown' ? ['Safe dispatch adapter present, but exact source approval for dispatch is absent; readiness is modeled only.'] : [])]),
      nextOperatorAction: manualDispatchRequired ? 'Prepare the mission packet without claiming dispatch or pickup.'
        : buildEngineReadiness.exactNextPromptOrCommand,
      commandExecutionAllowed: false,
      mergeAllowed: false,
      codexDispatchExecuted: false
    };
    return { ...candidate, codexMissionPacket: manualDispatchRequired ? buildCodexMissionPacket({ receipt, candidate }) : '' };
  });
  const eligible = enrichedCandidates.filter((candidate) => candidate.dispatchReadiness === 'ELIGIBLE_FOR_RESOURCE_ADMISSION');
  const capacity = deriveElasticBuildWidth({
    minimumLanes:minimumParallelLanes,
    maximumLanes:maximumParallelLanes,
    activeLaneCount:requestedActive.length,
    readyIndependentWorkCount:eligible.length,
    availableExecutorSlots,
  });
  if (capacity.status === 'SAFE_HOLD_INVALID_CAPACITY') blockers.push('Parallel execution capacity evidence is invalid.');
  if (capacity.status === 'DEGRADED_CAPACITY') blockers.push('Parallel execution capacity is below the healthy five-lane baseline; admissions are held.');
  const selection = blockers.length || capacity.scaleAction === 'SAFE_HOLD'
    ? { selected:[], held:eligible.map(({ candidateId }) => ({ candidateId, reasonCode:'CAPACITY_SAFE_HOLD' })), reasonCodes:['CAPACITY_SAFE_HOLD'] }
    : eligible.length === 1 && requestedActive.length === 0 && eligible[0].resourceIds.length === 0
      ? { selected:eligible, held:[], reasonCodes:['LEGACY_SINGLE_LANE'] }
      : selectResourceDisjointCandidates(eligible, { limit:capacity.remainingAdmissionSlots, activeResourceIds:activeResources });
  if (selection.reasonCodes.includes('DUPLICATE_CANDIDATE_ID')) blockers.push('Candidate identities must be unique before parallel admission.');
  const selectedIds = new Set(selection.selected.map(({ candidateId }) => candidateId));
  const heldById = new Map(selection.held.map((entry) => [entry.candidateId, entry]));
  const boundMissionCandidates = enrichedCandidates.filter(candidate => candidate.missionId
    && candidate.missionId === executionCapacity.missionId);
  const admittedCandidates = enrichedCandidates.map((candidate) => {
    const selected = selectedIds.has(candidate.candidateId);
    const missionBound = candidate.missionId && candidate.missionId === executionCapacity.missionId
      && boundMissionCandidates.length === 1;
    const admitted = selected && executionCapacity.eligible && Boolean(missionBound);
    const held = heldById.get(candidate.candidateId);
    const capacityHold = executionCapacity.ownerHeld ? 'EXISTING_JOB_OWNED'
      : !executionCapacity.eligible ? 'CAPACITY_UNPROVEN' : 'MISSION_BINDING_UNPROVEN';
    return {
      ...candidate,
      modelSelected: selected,
      dispatchReady:admitted,
      dispatchReadiness:admitted ? 'READY_MODEL_ONLY_SOURCE_APPROVED' : candidate.dispatchReadiness === 'ELIGIBLE_FOR_RESOURCE_ADMISSION' ? (held?.reasonCode || capacityHold) : candidate.dispatchReadiness,
      parallelAdmission:selected ? 'SELECTED_MODEL_ONLY' : (held?.reasonCode || 'NOT_ELIGIBLE'),
      blockerReasons: unique([...candidate.blockerReasons, ...(selected && !admitted ? [capacityHold] : [])]),
    };
  });
  const dispatchPackets = enrichedCandidates.filter((c) => c.dispatchReadiness === 'MANUAL_DISPATCH_REQUIRED').map((c) => ({ candidateId: c.candidateId, status: 'MANUAL_DISPATCH_REQUIRED', packet: c.codexMissionPacket }));
  const classifiedGoalCount = admittedCandidates.filter((c) => c.classification !== 'unknown').length;
  const allBlockers = unique([...blockers, ...buildEngineReadiness.blockers, ...admittedCandidates.flatMap((c) => c.blockerReasons)]);
  return {
    schemaVersion: BUILD_CONCIERGE_EXECUTION_ENGINE_V9_SCHEMA,
    status: allBlockers.length ? 'blocked_or_manual' : (enrichedCandidates.length ? 'ready_model_only' : 'idle'),
    watchedGoalCount: receipts.length,
    classifiedGoalCount,
    enrichedCandidateCount: admittedCandidates.length,
    dispatchReadyCount: admittedCandidates.filter((c) => c.dispatchReady).length,
    manualDispatchRequiredCount: dispatchPackets.length,
    activeExecutionLane: 'none',
    activeExecutionLanes:[],
    reportedExecutionLanes: requestedActive,
    physicalPickupProven: false,
    elasticCapacity:capacity,
    parallelModelCandidates:selection.selected.map(({ candidateId }) => candidateId),
    parallelDispatchCandidates:admittedCandidates.filter(candidate => candidate.dispatchReady).map(({ candidateId }) => candidateId),
    parallelHeld:selection.held,
    buildEngineReadiness,
    connectorCapabilityProbe: buildEngineReadiness.connectorCapabilityProbe,
    enrichedCandidates:admittedCandidates,
    dispatchPackets,
    blockers: allBlockers,
    nextOperatorAction: dispatchPackets.length ? 'Copy a MANUAL_DISPATCH_REQUIRED Codex mission packet; do not claim Codex ran until a receipt exists.' : (allBlockers[0] || 'Continue guarded Build Concierge execution modeling; no commands or merges executed.'),
    finalVerdict: allBlockers.length ? 'BUILD_CONCIERGE_V9_BLOCKED_OR_MANUAL_DISPATCH_REQUIRED' : 'BUILD_CONCIERGE_V9_READY_MODEL_ONLY',
    commandExecutionAllowed: false,
    mergeAllowed: false,
    codexDispatchAllowed: false,
  };
}
