#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { lstat, mkdir, open, readFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  createSharedWorkspaceProofRecord,
  createSharedWorkspaceStatusRecord,
  createSharedWorkspaceEventRecord,
  ensureSharedWorkspaceLayout,
  writeAtomicJson,
} from '../shared/agents/sharedAgentWorkspaceStore.mjs';
import {
  coreGamingProtectionFromGovernor,
  coreWorkerDependentWorkAllowed,
  projectStephanosCoreDaemonState,
  shouldReloadStephanosCoreDaemon,
} from '../shared/agents/stephanosCoreDaemonV1.mjs';
import {
  DEFAULT_OCTOPUS_SELF_HEAL_COOLDOWN_MS,
  DEFAULT_PERSISTENT_FLYWHEEL_FALLBACK_MS,
  projectOctopusRepairEscalation,
  projectOctopusSelfHealDecision,
  projectPersistentFlywheelTrigger,
  projectPersistentFlywheelStageWatchV1,
  summarizeLogicalGoalControllerFabric,
  summarizeOctopusBuildProductivity,
  summarizePersistentGapClosure,
  summarizePersistentFlywheelResult,
  summarizePersistentRefillSweep,
  auditCoreLoopClosureV1,
  planCoreLoopCheckerEscalationsV1,
  projectOctopusFailedRepairLearningEventV1,
} from '../shared/agents/stephanosCorePersistentFlywheelV1.mjs';
import { projectStephanosCoreOnionContinuationV1 } from '../shared/agents/stephanosCoreOnionContinuationV1.mjs';
import { createCoreRepairAttemptControllerV1 } from '../shared/agents/stephanosCoreRepairAttemptV1.mjs';
import {
  querySovereignMaintenanceRequestStatusV1, prepareSovereignMaintenanceRequestV1,
} from '../shared/agents/sovereignCommanderRemoteMailboxV1.mjs';
import { runDurableFlywheelStartupCycle } from '../shared/agents/durableFlywheelControllerVNext.mjs';
import {
  buildStephanosExecutionCommandEnvelopeV1,
  buildStephanosExecutionSurfaceCatalogV1,
  STEPHANOS_EXECUTION_SURFACE,
} from '../shared/agents/stephanosExecutionCommandFabricV1.mjs';
import {
  executeSovereignCommanderCommandV1,
  SOVEREIGN_COMMANDER_OPERATION,
} from '../shared/agents/sovereignCommanderV1.mjs';
import { projectStephanosControlPlaneSpine } from '../shared/agents/stephanosControlPlaneSpineV1.mjs';
import { projectCoreGateEvidenceV1, planCoreGateStewardV1 } from '../shared/runtime/goalConveyorGateStewardV1.mjs';
import { executeCoreGateReadOnlyActionV1 } from '../shared/runtime/goalConveyorGateReadOnlyExecutionV1.mjs';
import { readVerifiedStephanosNativeRoutingCandidate } from '../shared/agents/stephanosNativeCapacityRoutingAdmissionV1.mjs';
import { publishSignedCoreGateEvidenceV1 } from '../shared/runtime/goalBuildGateSignedPublisherV1.mjs';
import { runBattleBridgeGoalDiscoveryHeartbeat } from './battle-bridge-goal-discovery-heartbeat.mjs';
import { readCanonicalMissionWorkerHeartbeatAgeMs, canonicalMissionWorkerEvidenceAllowsWork } from '../shared/agents/canonicalMissionWorkerEvidenceV1.mjs';
import { createSovereignOuterBridgeSupervisorV1 } from './sovereign-outer-bridge-service.mjs';
import { CORE_LOCK_SCHEMA, exactCoreLockOwnerV1 } from '../shared/agents/stephanosCoreLockOwnerV1.mjs';
import { inspectFixedRuntimeQualificationV1 } from './sovereign-fixed-runtime-parent-v1.mjs';
import { unqualifiedCoreWindowsRepairV1 } from '../shared/agents/sovereignMaintenanceAdmissionV1.mjs';
import {
  buildStephanosBuildTruth,
  collectSovereignControllerLaneStatus,
  publishSharedWorkspaceControllerLaneStatus,
  publishSharedWorkspaceStephanosBuildTruth,
} from './sovereign-controller-lane-status.mjs';
import {
  probeSovereignCommanderRuntimeCompatibility,
} from './sovereign-commander-ignition-autoheal.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const profile = String(process.env.USERPROFILE || process.env.HOME || homedir()).trim();
const workspaceRoot = resolve(
  process.env.STEPHANOS_SHARED_AGENT_WORKSPACE
    || resolve(profile, 'Documents', 'Stephanos-openclaw-workspace'),
);
const localStateRoot = resolve(process.env.LOCALAPPDATA || resolve(profile, 'AppData', 'Local'), 'Stephanos');
const lockPath = resolve(localStateRoot, 'stephanos-core-daemon.lock.json');
const workerHeartbeatPath = resolve(workspaceRoot, 'status', 'mission-orchestrator-worker-heartbeat.json');
const sourceLeasePath = resolve(workspaceRoot, 'status', 'source-mutation-lease-current.json');
const coreStatusPath = resolve(workspaceRoot, 'status', 'stephanos-core-daemon-current.json');
const gamingStatePath = resolve(workspaceRoot, 'vr', 'vr-resource-governor-current.json');
const GIT = process.platform === 'win32' ? 'C:\\Program Files\\Git\\cmd\\git.exe' : 'git';
const HEARTBEAT_MS = 15_000;
const FLYWHEEL_FALLBACK_MS = DEFAULT_PERSISTENT_FLYWHEEL_FALLBACK_MS;
const TARGET_MATERIAL_LANES = 15;
const OCTOPUS_SELF_HEAL_COOLDOWN_MS = DEFAULT_OCTOPUS_SELF_HEAL_COOLDOWN_MS;
const DEPENDENCY_SELF_HEAL_COOLDOWN_MS = 2 * 60_000;
const OCTOPUS_SELF_HEAL_ACTION_ID = 'repair-goal-builder-flow';
const OCTOPUS_SELF_HEAL_RELATED_ISSUE = '#2961';
const CONTROL_PLANE_SELF_HEAL_ACTION_ID = 'repair-control-plane';
const BATTLE_BRIDGE_SELF_HEAL_ACTION_ID = 'repair-battle-bridge';
const UI_4173_SELF_HEAL_ACTION_ID = 'refresh-stephanos-ui-4173';
const RELATED_ISSUE = '#2593';
const PROOF_REF = 'proof/stephanos-core-daemon-current.json';
const bootstrapSovereignParentProofEligible = (
  process.env.STEPHANOS_CORE_BOOTSTRAP_SOVEREIGN_PARENT_PROVEN === '1'
  && process.env.STEPHANOS_SOVEREIGN_COMMANDER_COMMAND_PATH_PROVEN === '1'
  && process.env.STEPHANOS_SOVEREIGN_COMMANDER_AUTHENTICATED_MCP === '1'
  && process.env.STEPHANOS_SOVEREIGN_COMMANDER_MCP_SESSION_READY === '1'
);
let bootstrapSovereignParentProofAvailable = bootstrapSovereignParentProofEligible;

function currentHead() {
  const result = spawnSync(GIT, ['-C', repoRoot, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    timeout: 10_000,
  });
  const head = String(result.stdout || '').trim().toLowerCase();
  if (result.error || result.status !== 0 || !/^[0-9a-f]{40}$/.test(head)) {
    throw new Error('STEPHANOS_CORE_DAEMON_SOURCE_HEAD_UNAVAILABLE');
  }
  return head;
}

async function readExactCurrentLock(identity) {
  try { return exactCoreLockOwnerV1(JSON.parse(await readFile(lockPath, 'utf8')), identity); }
  catch { return false; }
}

// Core source never removes an EXISTING lock while acquiring one.
// PID liveness is not an atomic lock ownership test; competing attempts can
// otherwise delete each other's newly created lock. Stale lock recovery must
// use the separately reviewed, exclusive custody authority after proving no
// original Core worker exists.
async function acquireSingleInstance(sourceHead) {
  await mkdir(localStateRoot, { recursive: true });
  const identity = Object.freeze({
    pid: process.pid, sourceHead, startedAtUtc: new Date().toISOString(),
  });
  let handle;
  try {
    handle = await open(lockPath, 'wx', 0o600);
    await handle.writeFile(JSON.stringify({ schemaVersion: CORE_LOCK_SCHEMA, ...identity }));
    if (!(await readExactCurrentLock(identity))) {
      try { await handle.close(); } catch {}
      return null;
    }
    return Object.freeze({ handle, identity });
  } catch (error) {
    if (handle) { try { await handle.close(); } catch {} }
    if (error?.code === 'EEXIST') return null;
    throw error;
  }
}

async function probe(url, expectedService = '') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(url, { method: 'GET', signal: controller.signal });
    if (!response.ok) return false;
    if (!expectedService) return true;
    const body = await response.json();
    return body?.ok === true && body?.service === expectedService;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function probeSovereignCommander() {
  return probe('http://127.0.0.1:18791/health', 'stephanos-sovereign-commander');
}

async function probeBackendHealth() {
  return probe('http://127.0.0.1:8787/api/health');
}

async function probeStephanosUiBuildIdentity(sourceHead) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('http://127.0.0.1:4173/__stephanos/health', {
      method: 'GET',
      signal: controller.signal,
    });
    if (!response.ok) return false;
    const body = await response.json();
    const shaRegex = /^[0-9a-f]{40}$/i;

    // Check all build identity conditions
    if (body.runtimeBuildCurrent !== true) {
      return false; // Stale build detected
    }
    if (!shaRegex.test(body.commitHash || '')) {
      return false; // Truncated or invalid commit hash
    }
    if (body.commitHash.toLowerCase() !== sourceHead.toLowerCase()) {
      return false; // HEAD mismatch - dist not rebuilt after git update
    }
    if (body.blocker && body.blocker.length > 0) {
      return false; // Runtime blocker present
    }

    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function gamingActive() {
  try {
    return coreGamingProtectionFromGovernor(JSON.parse(await readFile(gamingStatePath, 'utf8')));
  } catch {
    // No authoritative gaming truth means no new local CPU/GPU-intensive work.
    // Do not block separately hosted GitHub Actions or lightweight heartbeats.
    return true;
  }
}

async function readJsonIfPresent(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return null;
  }
}

function safeSemanticWorkerState(value = {}) {
  return {
    activeTaskId: String(value?.activeTaskId || ''),
    activeReceiptId: String(value?.activeReceiptId || ''),
    executionPhase: String(value?.executionPhase || ''),
    lastTickVerdict: String(value?.lastTickVerdict || ''),
    headSha: /^[0-9a-f]{40}$/i.test(String(value?.headSha || ''))
      ? String(value.headSha).toLowerCase()
      : '',
  };
}

function safeSemanticLeaseState(value = {}) {
  return {
    leaseId: String(value?.leaseId || ''),
    ownerId: String(value?.ownerId || ''),
    resourceId: String(value?.resourceId || value?.resource || ''),
    goalId: String(value?.goalId || ''),
    active: value?.active === true,
    expiresAtUtc: String(value?.expiresAtUtc || ''),
  };
}

async function persistentFlywheelEventFingerprint() {
  const [worker, lease] = await Promise.all([
    readJsonIfPresent(workerHeartbeatPath),
    readJsonIfPresent(sourceLeasePath),
  ]);
  return JSON.stringify({
    worker: safeSemanticWorkerState(worker || {}),
    lease: safeSemanticLeaseState(lease || {}),
  });
}

let flywheelCycleRunning = false;
let dependencyRepairRunning = false;
let coreRepairAttempts = null;
let flywheelCurrentStage = 'IDLE';
let flywheelStageStartedAtUtc = '';

function markFlywheelStage(stage) {
  flywheelCurrentStage = stage;
  flywheelStageStartedAtUtc = new Date().toISOString();
}
let lastFlywheelCycleAtMs = null;
let lastFlywheelCycleStartedAtUtc = '';
let lastFlywheelCycleFinishedAtUtc = '';
let lastFlywheelEventFingerprint = '';
let lastFlywheelWakeReason = 'PERSISTENT_FLYWHEEL_NOT_STARTED';
let lastFlywheelSummary = Object.freeze({
  status: 'NOT_RUN',
  action: 'NONE',
  blockerCount: 0,
  allowWorkerTick: false,
  boundedMutationSteps: 0,
  sourceRevision: '',
  safeSummaryOnly: true,
});
let lastFlywheelError = '';
let lastOnionContinuation = projectStephanosCoreOnionContinuationV1();
let lastLogicalLaneSummary = Object.freeze({
  logicalLaneTruth: 'UNKNOWN',
  logicalControllerCount: 0,
  logicalActiveLaneCount: 0,
  logicalTrackingLaneCount: 0,
  logicalParkedLaneCount: 0,
  logicalSelectedForAdmissionCount: 0,
  targetMaterialLanes: TARGET_MATERIAL_LANES,
  logicalLaneDeficitToTarget: null,
});
let lastRefillSummary = Object.freeze({
  refillStatus: 'NOT_RUN',
  refillMaterialActionsSucceeded: 0,
  refillSweepAttemptCount: 0,
  refillSafeEligibleWorkRemaining: 0,
  refillProvenSafeFreeLanes: 0,
  refillNoRunnableSourceWorkProven: false,
  refillWorkConservingSweepExhausted: false,
  refillParkedLaneCount: 0,
  refillFinalVerdict: 'NOT_RUN',
});
let lastRefillError = '';
let lastControllerLanePublicationVerdict = 'NOT_RUN';
let lastControllerLanePublicationBlocker = '';
let lastOctopusMaterialBuildAtUtc = '';
let lastGapClosureSummary = summarizePersistentGapClosure();
let lastOctopusBuildSummary = summarizeOctopusBuildProductivity(lastRefillSummary, {
  lastMaterialBuildAtUtc: lastOctopusMaterialBuildAtUtc,
gapClosureSummary: lastGapClosureSummary,
});
let lastOctopusSelfHealAtMs = null;
let lastOctopusSelfHealAtUtc = '';
let lastOctopusSelfHealVerdict = 'NOT_RUN';
let lastOctopusSelfHealBlocker = '';
let lastNativeGateProbeAtMs = 0;
let lastNativeGateRouting = null;
let lastGateSignedPublicationAtMs = 0;
let lastGateSignedPublicationVerdict = 'NOT_COMMISSIONED';
let lastGateStewardActionKey = '';
let lastGateStewardAttemptAtMs = null;
// One bounded cooldown per independent gate/evidence reason. In-memory only:
// Core may re-propose after a restart, but never writes/executes an approval.
let lastGateStewardAttempts = [];
let lastOctopusSelfHealSourceHead = '';
let lastOctopusSelfHealProgrammeBlockerIdentity = '';
let lastOctopusSelfHealAttemptCount = 0;
let lastOctopusSelfHealProofHash = '';
let lastOctopusSelfHealProofHashes = Object.freeze([]);
let lastOctopusSelfHealControlPlaneEscalationCount = 0;
let lastDependencySelfHealAtMs = null;
let lastDependencySelfHealAtUtc = '';
let lastDependencySelfHealVerdict = 'NOT_RUN';
let lastDependencySelfHealBlocker = '';
let lastDependencySelfHealAttemptCount = 0;
let lastDependencySelfHealProofHashes = Object.freeze([]);
let lastLoopGapEventPublicationVerdict = 'NOT_RUN';

async function publishControllerLaneTruth() {
  try {
    const status = await collectSovereignControllerLaneStatus({ repoRoot, env: process.env });
    const lanePublication = await publishSharedWorkspaceControllerLaneStatus(status, {
      repoRoot,
      env: process.env,
    });
    const buildTruth = buildStephanosBuildTruth(status);
    const buildTruthPublication = await publishSharedWorkspaceStephanosBuildTruth(buildTruth, {
      repoRoot,
      env: process.env,
    });
    const ok = lanePublication?.ok === true && buildTruthPublication?.ok === true;
    lastControllerLanePublicationVerdict = ok
      ? 'CONTROLLER_LANE_TRUTH_PUBLISHED'
      : 'CONTROLLER_LANE_TRUTH_PUBLICATION_BLOCKED';
    lastControllerLanePublicationBlocker = ok
      ? ''
      : String(
          lanePublication?.reason
          || buildTruthPublication?.reason
          || 'CONTROLLER_LANE_TRUTH_PUBLICATION_BLOCKED',
        ).slice(0, 160);
    return Object.freeze({ ok, status, lanePublication, buildTruthPublication });
  } catch (error) {
    lastControllerLanePublicationVerdict = 'CONTROLLER_LANE_TRUTH_PUBLICATION_FAILED';
    lastControllerLanePublicationBlocker = String(
      error?.code || error?.message || error || 'CONTROLLER_LANE_TRUTH_PUBLICATION_FAILED',
    ).slice(0, 160);
    return Object.freeze({
      ok: false,
      blocker: lastControllerLanePublicationBlocker,
    });
  }
}

async function runBoundedDependencyMaintenance(actionId, sourceHead, missionId) {
  return coreRepairAttempts.execute({ actionId, missionId, phase: 'backend',
    admit: async () => await assertCoreRepairOwner() && !(await gamingActive()),
    dispatch: continuation => dispatchCoreMaintenance(continuation),
  });
}

async function assertCoreRepairOwner() {
  if (shuttingDown || !(await readExactCurrentLock(ownedLock.identity))) return false;
  try { return currentHead() === sourceHead; } catch { return false; }
}

async function coreAffectedWorkAdmitted() {
  return await assertCoreRepairOwner() && !(await gamingActive())
    && canonicalMissionWorkerEvidenceAllowsWork(readCanonicalMissionWorkerHeartbeatAgeMs({ workspaceRoot, expectedSourceHead: sourceHead }));
}

async function runCoreAffectedWork(run) {
  const result = await coreRepairAttempts.runAffectedWork({ admit: coreAffectedWorkAdmitted, run });
  if (result.ok !== true) throw new Error(result.blocker || 'CORE_REPAIR_CURRENT_ADMISSION_HELD');
  return result.result;
}

async function dispatchCoreMaintenance(continuation) {
  const catalog = buildStephanosExecutionSurfaceCatalogV1({
    repositoryRoot: repoRoot,
    sharedWorkspaceRoot: workspaceRoot,
  });
  const envelope = buildStephanosExecutionCommandEnvelopeV1({
    catalog,
    surface: STEPHANOS_EXECUTION_SURFACE.SOVEREIGN_COMMANDER,
    actionId: continuation.requestId,
    missionId: continuation.missionId,
    relatedIssue: '#2961',
    operation: SOVEREIGN_COMMANDER_OPERATION.MAINTENANCE_ACTION,
    payload: { actionId: continuation.actionId },
    proofRefs: [PROOF_REF, `source:${continuation.sourceHead}`],
  });
  return executeSovereignCommanderCommandV1(envelope, { repoRoot, coreContinuation: continuation });
}

async function resumeOriginalCoreMaintenance(sourceHead) {
  const pending = coreRepairAttempts.pendingAttempt();
  if (!pending) return null;
  const { continuation, phase } = pending;
  // Reconcile may retire a never-reserved stale preparation through owner
  // metadata. A still-pending old-source identity must never reach execution.
  if (continuation.sourceHead !== sourceHead) return Object.freeze({ ok: false, attempted: false,
    blocker: 'CORE_REPAIR_SOURCE_ADVANCED_ORIGINAL_RETAINED', originalOutcomeProven: false });
  if (continuation.missionId === 'stephanos-core-backend-self-heal'
      && continuation.actionId === BATTLE_BRIDGE_SELF_HEAL_ACTION_ID)
    return runBoundedDependencyMaintenance(continuation.actionId, sourceHead, continuation.missionId);
  if (continuation.missionId === 'stephanos-core-octopus-self-heal'
      && [OCTOPUS_SELF_HEAL_ACTION_ID, CONTROL_PLANE_SELF_HEAL_ACTION_ID].includes(continuation.actionId))
    return runBoundedOctopusMaintenance(continuation.actionId, sourceHead, phase);
  return Object.freeze({ ok: false, attempted: false, blocker: 'CORE_REPAIR_ORIGINAL_INTENT_UNSUPPORTED',
    originalOutcomeProven: false });
}

async function maybeRepairCoreDependencies(state, sourceHead) {
  const repairRequired = state.sovereignCommanderHealthy !== true
    || state.backendHealthy !== true
    || state.missionWorkerHealthy !== true;
  // A no-work health observation must not acquire the repair controller ahead
  // of every material Flywheel wake. Retained intent still takes the original
  // reconciliation path; Flywheel authenticates its own affected admission.
  if (!repairRequired && !coreRepairAttempts.pendingAttempt()) {
    lastDependencySelfHealVerdict = 'CORE_DEPENDENCIES_HEALTHY';
    lastDependencySelfHealBlocker = '';
    return Object.freeze({ attempted: false, recovered: true });
  }
  // Only retained work needs an up-front owner reconciliation. No-action
  // dependency observations must not hold this controller while Flywheel is
  // awaiting its own fresh admission. New execute() calls observe independently.
  if (coreRepairAttempts.pendingAttempt()) await coreRepairAttempts.reconcile();
  // A fresh healthy sample does not cancel an original prepared repair. The
  // existing owner alone proves no launch or terminal release; resume only the
  // retained action through its ordinary current guards before choosing work.
  const resumed = await resumeOriginalCoreMaintenance(sourceHead);
  if (resumed) {
    if (resumed.attempted === true) {
      lastDependencySelfHealAtMs = Date.now();
      lastDependencySelfHealAtUtc = new Date(lastDependencySelfHealAtMs).toISOString();
      lastDependencySelfHealAttemptCount += 1;
    }
    lastDependencySelfHealVerdict = resumed.attempted === true
      ? 'CORE_REPAIR_ORIGINAL_ATTEMPT_OBSERVED' : 'CORE_REPAIR_ORIGINAL_ATTEMPT_HELD';
    lastDependencySelfHealBlocker = String(resumed.blocker || '').slice(0, 160);
    lastDependencySelfHealProofHashes = Object.freeze(resumed.proofHash ? [String(resumed.proofHash)] : []);
    return Object.freeze({ attempted: resumed.attempted === true, recovered: false,
      originalContinuationRetained: true, blocker: lastDependencySelfHealBlocker });
  }
  if (!repairRequired) {
    lastDependencySelfHealVerdict = 'CORE_DEPENDENCIES_HEALTHY';
    lastDependencySelfHealBlocker = '';
    return Object.freeze({ attempted: false, recovered: true });
  }
  if (state.gamingActive === true) {
    // Keep the lightweight Core heartbeat, but do not spawn expensive
    // machine repair/worker bootstrap while local gaming owns the PC.
    lastDependencySelfHealVerdict = 'CORE_DEPENDENCY_SELF_HEAL_GAMING_PROTECTED';
    lastDependencySelfHealBlocker = '';
    return Object.freeze({ attempted: false, recovered: false });
  }

  const nowMs = Date.now();
  if (lastDependencySelfHealAtMs !== null
    && nowMs - lastDependencySelfHealAtMs < DEPENDENCY_SELF_HEAL_COOLDOWN_MS) {
    lastDependencySelfHealVerdict = 'CORE_DEPENDENCY_SELF_HEAL_COOLDOWN_ACTIVE';
    return Object.freeze({ attempted: false, recovered: false });
  }

  lastDependencySelfHealAtMs = nowMs;
  lastDependencySelfHealAtUtc = new Date(nowMs).toISOString();
  lastDependencySelfHealAttemptCount += 1;
  lastDependencySelfHealBlocker = '';
  const proofHashes = [];

  if (state.sovereignCommanderHealthy !== true) {
    // The Core cannot durably deduplicate a bootstrap of the very owner that
    // authenticates maintenance history. Leave recovery with the established
    // independent supervisor; do not launch an untracked fallback process.
    lastDependencySelfHealVerdict = 'SOVEREIGN_COMMANDER_BOOTSTRAP_CONTINUITY_HELD';
    lastDependencySelfHealBlocker = 'CORE_REPAIR_OWNER_BOOTSTRAP_HISTORY_UNPROVEN';
    lastDependencySelfHealProofHashes = Object.freeze(proofHashes);
    return Object.freeze({ attempted: false, recovered: false });
  }

  const commanderHealthy = await probe(
    'http://127.0.0.1:18791/health',
    'stephanos-sovereign-commander',
  );
  if (!commanderHealthy) {
    lastDependencySelfHealVerdict = 'SOVEREIGN_COMMANDER_BOOTSTRAP_UNVERIFIED';
    lastDependencySelfHealBlocker = 'SOVEREIGN_COMMANDER_HEALTH_UNAVAILABLE_AFTER_BOOTSTRAP';
    lastDependencySelfHealProofHashes = Object.freeze(proofHashes);
    return Object.freeze({ attempted: true, recovered: false });
  }

  if (state.backendHealthy !== true) {
    const backendRepair = await runBoundedDependencyMaintenance(
      BATTLE_BRIDGE_SELF_HEAL_ACTION_ID,
      sourceHead,
      'stephanos-core-backend-self-heal',
    );
    if (backendRepair?.proofHash) proofHashes.push(String(backendRepair.proofHash));
    if (backendRepair?.ok !== true) {
      lastDependencySelfHealVerdict = 'BATTLE_BRIDGE_SELF_HEAL_BLOCKED';
      lastDependencySelfHealBlocker = String(
        backendRepair?.blocker || 'BATTLE_BRIDGE_SELF_HEAL_BLOCKED',
      ).slice(0, 160);
      lastDependencySelfHealProofHashes = Object.freeze(proofHashes);
      return Object.freeze({ attempted: true, recovered: false });
    }
  }

  if (state.missionWorkerHealthy !== true) {
    // Neither missing nor measured-stale heartbeats exclude a detached live
    // worker. The Core observes/escalates; restart remains with the existing
    // Windows owner after process/launch/lease custody is independently proven.
    // Do not infer restart authority from a heartbeat's numeric age.
    lastDependencySelfHealVerdict = 'MISSION_WORKER_SELF_HEAL_CUSTODY_HELD';
    lastDependencySelfHealBlocker = 'MISSION_WORKER_CUSTODY_UNPROVEN';
    lastDependencySelfHealProofHashes = Object.freeze(proofHashes);
    return Object.freeze({ attempted: true, recovered: false });
  }

  // Check if UI 4173 build identity is healthy (added for port 4173 monitoring)
  let uiHealthy = await probeStephanosUiBuildIdentity(sourceHead);
  if (!uiHealthy) {
    // Attempt bounded repair using the refresh script
    const uiRepair = await runBoundedDependencyMaintenance(
      UI_4173_SELF_HEAL_ACTION_ID,
      sourceHead,
      'stephanos-ui-4173-build-refresh',
    );
    if (uiRepair?.proofHash) proofHashes.push(String(uiRepair.proofHash));
    if (uiRepair?.ok !== true) {
      lastDependencySelfHealVerdict = 'UI_4173_BUILD_REFRESH_BLOCKED';
      lastDependencySelfHealBlocker = String(
        uiRepair?.blocker || 'UI_4173_BUILD_REFRESH_BLOCKED',
      ).slice(0, 160);
      lastDependencySelfHealProofHashes = Object.freeze(proofHashes);
      return Object.freeze({ attempted: true, recovered: false });
    }
    // Re-verify after repair
    uiHealthy = await probeStephanosUiBuildIdentity(sourceHead);
  }

  const [verifiedCommander, verifiedBackend, verifiedWorkerAge] = await Promise.all([
    probeSovereignCommander(),
    probeBackendHealth(),
    readCanonicalMissionWorkerHeartbeatAgeMs({ workspaceRoot, expectedSourceHead: sourceHead }),
  ]);
  const verifiedWorker = canonicalMissionWorkerEvidenceAllowsWork(verifiedWorkerAge);
  const recovered = verifiedCommander && verifiedBackend && verifiedWorker;
  // uiHealthy is already computed above after potential repair
  lastDependencySelfHealProofHashes = Object.freeze(proofHashes);
  lastDependencySelfHealVerdict = recovered && uiHealthy
    ? 'CORE_DEPENDENCY_SELF_HEAL_VERIFIED_RECOVERED'
    : 'CORE_DEPENDENCY_SELF_HEAL_VERIFICATION_STILL_UNHEALTHY';
  lastDependencySelfHealBlocker = recovered && uiHealthy
    ? ''
    : !uiHealthy
      ? 'UI_4173_BUILD_IDENTITY_UNHEALTHY'
      : !verifiedCommander
        ? 'SOVEREIGN_COMMANDER_UNHEALTHY_AFTER_REPAIR'
        : !verifiedBackend
          ? 'BACKEND_8787_UNHEALTHY_AFTER_REPAIR'
          : 'MISSION_WORKER_UNHEALTHY_AFTER_REPAIR';
  return Object.freeze({ attempted: true, recovered: recovered && uiHealthy });
}

function startOptionalDependencyRepair(state, sourceHead) {
  if (dependencyRepairRunning) return;
  dependencyRepairRunning = true;
  // Keep optional owner IO/maintenance off the heartbeat path. The durable
  // attempt controller serializes this with detached goal-builder repair.
  void maybeRepairCoreDependencies(state, sourceHead).catch(() => {
    lastDependencySelfHealVerdict = 'CORE_DEPENDENCY_SELF_HEAL_CONTINUATION_HELD';
    lastDependencySelfHealBlocker = coreRepairAttempts?.snapshot().blocker || 'CORE_REPAIR_OPTIONAL_ACTION_FAILED';
  }).finally(() => { dependencyRepairRunning = false; });
}

async function runBoundedOctopusMaintenance(actionId, sourceHead, phase) {
  // The asynchronous refill/escalation may outlive cycle-entry evidence.
  // Every initial, control-plane and retry edge shares this admission point.
  const workerState = projectStephanosCoreDaemonState({
    sourceHead, missionWorkerHeartbeatAgeMs: readCanonicalMissionWorkerHeartbeatAgeMs({ workspaceRoot, expectedSourceHead: sourceHead }),
  });
  if (!coreWorkerDependentWorkAllowed(workerState)) {
    return Object.freeze({ ok: false, attempted: false, blocker: 'MISSION_WORKER_CUSTODY_UNPROVEN',
      finalVerdict: 'OCTOPUS_WORKER_CUSTODY_HELD', sourceMutationAllowed: false });
  }
  // Compute actual installed identity here, then let the authenticated owner
  // independently qualify again at reservation. No qualification flag crosses
  // the transport and an unsupported escalation never reserves custody.
  if (actionId !== 'repair-goal-builder-flow' || typeof inspectFixedRuntimeQualificationV1 !== 'function')
    return unqualifiedCoreWindowsRepairV1();
  const native = inspectFixedRuntimeQualificationV1();
  if (native?.ok !== true || native.sourceHead !== sourceHead
      || !native.profiles?.includes('MAINTENANCE_GOAL_BUILDER_V1'))
    return unqualifiedCoreWindowsRepairV1();
  return coreRepairAttempts.execute({ actionId, missionId: 'stephanos-core-octopus-self-heal', phase,
    admit: async () => {
      if (!(await assertCoreRepairOwner()) || await gamingActive()
        || !canonicalMissionWorkerEvidenceAllowsWork(readCanonicalMissionWorkerHeartbeatAgeMs({ workspaceRoot, expectedSourceHead: sourceHead }))) return false;
      const current = inspectFixedRuntimeQualificationV1();
      return current?.ok === true && current.sourceHead === sourceHead
        && current.profiles?.includes('MAINTENANCE_GOAL_BUILDER_V1');
    },
    dispatch: continuation => dispatchCoreMaintenance(continuation),
  });
}

async function runBoundedOctopusSelfHeal(sourceHead) {
  const decision = projectOctopusSelfHealDecision(lastOctopusBuildSummary, {
    nowMs: Date.now(),
    lastAttemptAtMs: lastOctopusSelfHealAtMs,
    cooldownMs: OCTOPUS_SELF_HEAL_COOLDOWN_MS,
    lastBlocker: lastOctopusSelfHealBlocker,
    lastAttemptSourceHead: lastOctopusSelfHealSourceHead,
    sourceHead,
    programmeBlockerIdentity: lastRefillSummary.refillCanonicalProgrammeBlockerIdentity,
    lastAttemptProgrammeBlockerIdentity: lastOctopusSelfHealProgrammeBlockerIdentity,
  });
  if (!decision.shouldRepair) {
    lastOctopusSelfHealVerdict = decision.reason;
    return Object.freeze({ ok: false, attempted: false, decision });
  }

  lastOctopusSelfHealSourceHead = sourceHead;
  lastOctopusSelfHealProgrammeBlockerIdentity = lastRefillSummary.refillCanonicalProgrammeBlockerIdentity;
  lastOctopusSelfHealAtMs = Date.now();
  lastOctopusSelfHealAtUtc = new Date(lastOctopusSelfHealAtMs).toISOString();
  lastOctopusSelfHealAttemptCount += 1;
  lastOctopusSelfHealBlocker = '';
  lastOctopusSelfHealProofHash = '';
  lastOctopusSelfHealProofHashes = Object.freeze([]);
  const proofHashes = [];

  let result = await runBoundedOctopusMaintenance(
    OCTOPUS_SELF_HEAL_ACTION_ID,
    sourceHead,
    'goal-builder',
  );
  if (result?.proofHash) proofHashes.push(String(result.proofHash));

  const escalation = projectOctopusRepairEscalation(result?.blocker);
  if (result?.ok !== true && escalation.shouldRepairControlPlane) {
    lastOctopusSelfHealControlPlaneEscalationCount += 1;
    const controlPlaneRepair = await runBoundedOctopusMaintenance(
      CONTROL_PLANE_SELF_HEAL_ACTION_ID,
      sourceHead,
      'control-plane',
    );
    if (controlPlaneRepair?.proofHash) proofHashes.push(String(controlPlaneRepair.proofHash));
    if (controlPlaneRepair?.ok !== true) {
      lastOctopusSelfHealProofHashes = Object.freeze(proofHashes);
      lastOctopusSelfHealProofHash = proofHashes.at(-1) || '';
      lastOctopusSelfHealBlocker = String(
        controlPlaneRepair?.blocker || 'OCTOPUS_CONTROL_PLANE_SELF_HEAL_BLOCKED',
      ).slice(0, 160);
      lastOctopusSelfHealVerdict = 'OCTOPUS_CONTROL_PLANE_SELF_HEAL_BLOCKED';
      return Object.freeze({
        ok: false,
        attempted: true,
        decision,
        escalatedToControlPlane: true,
        proofHash: lastOctopusSelfHealProofHash,
        proofHashes: lastOctopusSelfHealProofHashes,
        blocker: lastOctopusSelfHealBlocker,
      });
    }

    result = await runBoundedOctopusMaintenance(
      OCTOPUS_SELF_HEAL_ACTION_ID,
      sourceHead,
      'goal-builder-retry',
    );
    if (result?.proofHash) proofHashes.push(String(result.proofHash));
  }

  lastOctopusSelfHealProofHashes = Object.freeze(proofHashes);
  lastOctopusSelfHealProofHash = proofHashes.at(-1) || '';
  lastOctopusSelfHealBlocker = result?.ok === true
    ? ''
    : String(result?.blocker || 'OCTOPUS_SELF_HEAL_SOVEREIGN_ACTION_FAILED').slice(0, 160);
  lastOctopusSelfHealVerdict = result?.ok === true
    ? escalation.shouldRepairControlPlane
      ? 'OCTOPUS_CONTROLLER_FABRIC_SELF_HEAL_COMPLETED'
      : 'OCTOPUS_SELF_HEAL_ACTION_COMPLETED'
    : escalation.shouldRepairControlPlane
      ? 'OCTOPUS_CONTROLLER_FABRIC_RETRY_BLOCKED'
      : 'OCTOPUS_SELF_HEAL_ACTION_BLOCKED';

  return Object.freeze({
    ok: result?.ok === true,
    attempted: true,
    decision,
    escalatedToControlPlane: escalation.shouldRepairControlPlane,
    proofHash: lastOctopusSelfHealProofHash,
    proofHashes: lastOctopusSelfHealProofHashes,
    blocker: lastOctopusSelfHealBlocker,
  });
}

async function maybeSelfHealOctopus(sourceHead) {
  if (!lastOctopusBuildSummary.octopusNeedsRepair) return;

  const selfHeal = await runBoundedOctopusSelfHeal(sourceHead);
  if (!selfHeal.ok) return;

  try {
    if (coreRepairAttempts.snapshot().held || !(await assertCoreRepairOwner()) || await gamingActive()) return;
    const verificationRefill = await runCoreAffectedWork(() => runBattleBridgeGoalDiscoveryHeartbeat({
      maxWorkConservingAttempts: TARGET_MATERIAL_LANES,
    }));
    lastRefillSummary = summarizePersistentRefillSweep(verificationRefill);
    if (lastRefillSummary.refillMaterialActionsSucceeded > 0) {
      lastOctopusMaterialBuildAtUtc = new Date().toISOString();
    }
    lastOctopusBuildSummary = summarizeOctopusBuildProductivity(lastRefillSummary, {
      lastMaterialBuildAtUtc: lastOctopusMaterialBuildAtUtc,
    gapClosureSummary: lastGapClosureSummary,
    });
    lastOctopusSelfHealVerdict = lastOctopusBuildSummary.octopusNeedsRepair
      ? 'OCTOPUS_SELF_HEAL_VERIFICATION_STILL_UNHEALTHY'
      : 'OCTOPUS_SELF_HEAL_VERIFIED_RECOVERED';
    lastOctopusSelfHealBlocker = lastOctopusBuildSummary.octopusNeedsRepair
      ? lastOctopusBuildSummary.octopusBuildVerdict
      : '';
  } catch (verificationError) {
    lastOctopusSelfHealVerdict = 'OCTOPUS_SELF_HEAL_VERIFICATION_FAILED';
    lastOctopusSelfHealBlocker = String(
      verificationError?.message || verificationError || 'OCTOPUS_SELF_HEAL_VERIFICATION_FAILED',
    ).slice(0, 160);
  }
}

async function restoreOnionContinuation() {
  try {
    const persistedCoreStatus = await readJsonIfPresent(coreStatusPath);
    lastOnionContinuation = projectStephanosCoreOnionContinuationV1({
      persisted: persistedCoreStatus?.onionContinuation,
    });
  } catch {
    // This advisory record must not crash the already locked Core. An invalid
    // projection is not restored intent, terminal proof or execution clearance.
    lastOnionContinuation = projectStephanosCoreOnionContinuationV1({
      current: { blocker: 'CORE_PERSISTED_CONTINUATION_INVALID', safeRepairAvailable: false },
    });
  }
}

async function reconcileOnionContinuation(flywheelResult = {}) {
  const persistedCoreStatus = await readJsonIfPresent(coreStatusPath);
  const savedContinuation = projectStephanosCoreOnionContinuationV1({
    persisted: persistedCoreStatus?.onionContinuation,
  });
  const retainedContinuation = savedContinuation.originalOutcomeId || savedContinuation.terminalRequested
    ? savedContinuation : lastOnionContinuation;
  const projected = flywheelResult?.onionContinuation
    || flywheelResult?.authoritativeProjection?.onionContinuation
    || {};
  const hasProjectedContinuation = Boolean(
    String(projected?.originalOutcomeId || '').trim()
    || String(projected?.blocker || '').trim()
    || projected?.originalOutcomeProven === true
    || projected?.hardBoundary === true
    || projected?.safeRepairAvailable === false
  );
  const refillCanaryRequired = lastRefillSummary.refillSafeEligibleWorkRemaining > 0
    && lastRefillSummary.refillMaterialActionsSucceeded === 0
    // Refresh only this canary's own nonterminal observation, or supply a
    // missing parent. No generic observation clears even an unproven boundary.
    && retainedContinuation.terminalRequested !== true
    && (!retainedContinuation.originalOutcomeId
      || retainedContinuation.originalOutcomeId === 'automatic-building-refill');
  const refillCanary = refillCanaryRequired
    ? {
        originalOutcomeId: 'automatic-building-refill',
        blocker: String(
          lastRefillSummary.refillFinalVerdict
          || lastOctopusBuildSummary.octopusBuildVerdict
          || 'REFILL_PICKUP_NOT_PROVEN',
        ).trim(),
        safeRepairAvailable: true,
      }
    : {};

  lastOnionContinuation = projectStephanosCoreOnionContinuationV1({
    current: hasProjectedContinuation ? projected : refillCanary,
    persisted: retainedContinuation,
  });
  return lastOnionContinuation;
}

function persistentFlywheelStatus() {
  const stageWatch = projectPersistentFlywheelStageWatchV1({
    cycleRunning: flywheelCycleRunning,
    stage: flywheelCurrentStage,
    stageStartedAtUtc: flywheelStageStartedAtUtc,
  });
  return Object.freeze({
    flywheelCurrentStage,
    flywheelStageStartedAtUtc,
    flywheelStageWatchState: stageWatch.state,
    flywheelStageWatchBlocker: stageWatch.blocker,
    flywheelStageElapsedMs: stageWatch.elapsedMs,
    flywheelStageDeadlineMs: stageWatch.deadlineMs,
    flywheelStageWatchOwner: stageWatch.ownerIssue,
    flywheelStageWatchSingleFlightRetained: stageWatch.singleFlightRetained,
    persistentFlywheelEnabled: true,
    flywheelEventDriven: true,
    flywheelSingleFlight: true,
    flywheelCycleRunning,
    flywheelFallbackIntervalMs: FLYWHEEL_FALLBACK_MS,
    loopClosureGapEventPublicationVerdict: lastLoopGapEventPublicationVerdict,
    flywheelLastCycleStartedAtUtc: lastFlywheelCycleStartedAtUtc,
    flywheelLastCycleFinishedAtUtc: lastFlywheelCycleFinishedAtUtc,
    flywheelLastStatus: lastFlywheelSummary.status,
    flywheelLastAction: lastFlywheelSummary.action,
    flywheelLastBlockerCount: lastFlywheelSummary.blockerCount,
    flywheelLastIdleGrantWait: lastFlywheelSummary.idleGrantWait === true,
    flywheelLastError: lastFlywheelError ? 'PERSISTENT_FLYWHEEL_CYCLE_FAILED' : '',
    flywheelLastWakeReason: lastFlywheelWakeReason,
    octopusLastError: lastRefillError ? 'OCTOPUS_REFILL_CYCLE_FAILED' : '',
    controllerLaneTruthPublicationVerdict: lastControllerLanePublicationVerdict,
    controllerLaneTruthPublicationBlocker: lastControllerLanePublicationBlocker,
    octopusSelfHealEnabled: true,
    octopusSelfHealActionId: OCTOPUS_SELF_HEAL_ACTION_ID,
    octopusControlPlaneSelfHealActionId: CONTROL_PLANE_SELF_HEAL_ACTION_ID,
    octopusSelfHealCooldownMs: OCTOPUS_SELF_HEAL_COOLDOWN_MS,
    octopusSelfHealLastAttemptAtUtc: lastOctopusSelfHealAtUtc,
    octopusSelfHealAttemptCount: lastOctopusSelfHealAttemptCount,
    octopusSelfHealLastVerdict: lastOctopusSelfHealVerdict,
    octopusSelfHealLastBlocker: lastOctopusSelfHealBlocker,
    octopusSelfHealLastProofHash: lastOctopusSelfHealProofHash,
    octopusSelfHealProofHashes: lastOctopusSelfHealProofHashes,
    octopusSelfHealControlPlaneEscalationCount: lastOctopusSelfHealControlPlaneEscalationCount,
    dependencySelfHealEnabled: true,
    dependencySelfHealCooldownMs: DEPENDENCY_SELF_HEAL_COOLDOWN_MS,
    dependencySelfHealLastAttemptAtUtc: lastDependencySelfHealAtUtc,
    dependencySelfHealAttemptCount: lastDependencySelfHealAttemptCount,
    dependencySelfHealLastVerdict: lastDependencySelfHealVerdict,
    dependencySelfHealLastBlocker: lastDependencySelfHealBlocker,
    dependencySelfHealProofHashes: lastDependencySelfHealProofHashes,
    dependencyRepairRunning,
    repairContinuation: coreRepairAttempts?.snapshot() || {
      held: true, blocker: 'CORE_REPAIR_CONTINUATION_NOT_RESTORED', originalOutcomeProven: false,
    },
    canonicalSchedulerDelegation: true,
    duplicateSchedulerAllowed: false,
    onionContinuation: lastOnionContinuation,
    ...lastLogicalLaneSummary,
    ...lastGapClosureSummary,
    ...lastRefillSummary,
    ...lastOctopusBuildSummary,
  });
}

async function maybeStartPersistentFlywheel(sourceHead, gamingProtected = false, workerState = {}) {
  if (!coreWorkerDependentWorkAllowed(workerState)
      || !canonicalMissionWorkerEvidenceAllowsWork(readCanonicalMissionWorkerHeartbeatAgeMs({ workspaceRoot, expectedSourceHead: sourceHead }))) {
    lastFlywheelWakeReason = 'PERSISTENT_FLYWHEEL_WORKER_CUSTODY_HELD';
    return Object.freeze({ shouldRun: false, reason: lastFlywheelWakeReason });
  }
  if (gamingProtected) {
    lastFlywheelWakeReason = 'PERSISTENT_FLYWHEEL_GAMING_PROTECTED';
    return Object.freeze({
      shouldRun: false,
      reason: lastFlywheelWakeReason,
    });
  }
  const eventFingerprint = await persistentFlywheelEventFingerprint();
  const trigger = projectPersistentFlywheelTrigger({
    nowMs: Date.now(),
    lastCycleAtMs: lastFlywheelCycleAtMs,
    eventFingerprint,
    lastEventFingerprint: lastFlywheelEventFingerprint,
    cycleRunning: flywheelCycleRunning,
    fallbackMs: FLYWHEEL_FALLBACK_MS,
  });
  if (!trigger.shouldRun) return trigger;

  lastFlywheelEventFingerprint = eventFingerprint;
  lastFlywheelWakeReason = trigger.reason;
  flywheelCycleRunning = true;
  lastFlywheelCycleStartedAtUtc = new Date().toISOString();
  lastFlywheelError = '';
  lastRefillError = '';
  markFlywheelStage('REFILL');

  void (async () => {
    try {
      await coreRepairAttempts.reconcile();
      // Keep Octopus construction work ahead of analytical reconciliation. A
      // slow or failed Flywheel pass must not starve the canonical 15-lane
      // refill path that actually produces material source changes.
      try {
        if (coreRepairAttempts.snapshot().held) throw new Error(coreRepairAttempts.snapshot().blocker);
        if (!(await assertCoreRepairOwner()) || await gamingActive()) throw new Error('CORE_REPAIR_CURRENT_ADMISSION_UNPROVEN');
        const refill = await runCoreAffectedWork(() => runBattleBridgeGoalDiscoveryHeartbeat({
          maxWorkConservingAttempts: TARGET_MATERIAL_LANES,
        }));
        lastRefillSummary = summarizePersistentRefillSweep(refill);
        if (lastRefillSummary.refillMaterialActionsSucceeded > 0) {
          lastOctopusMaterialBuildAtUtc = new Date().toISOString();
        }
        lastOctopusBuildSummary = summarizeOctopusBuildProductivity(lastRefillSummary, {
          lastMaterialBuildAtUtc: lastOctopusMaterialBuildAtUtc,
        gapClosureSummary: lastGapClosureSummary,
        });

      } catch (error) {
        lastRefillError = String(error?.message || error).slice(0, 200);
        lastRefillSummary = summarizePersistentRefillSweep({
          ok: false,
          finalVerdict: 'OCTOPUS_REFILL_CYCLE_FAILED',
        });
        lastOctopusBuildSummary = summarizeOctopusBuildProductivity(lastRefillSummary, {
          lastMaterialBuildAtUtc: lastOctopusMaterialBuildAtUtc,
        gapClosureSummary: lastGapClosureSummary,
        });
      }

      // A thrown refill and a truthfully stalled refill are both repair
      // signals. Consume the signal through the existing bounded Sovereign
      // goal-builder recovery path, then verify with another canonical refill.
      markFlywheelStage('SELF_HEAL');
      try { await maybeSelfHealOctopus(sourceHead); }
      catch {
        // The original durable attempt stays retained by its controller.
        // An optional maintenance error cannot reject this detached cycle.
        lastOctopusSelfHealVerdict = 'OCTOPUS_SELF_HEAL_CONTINUATION_HELD';
        lastOctopusSelfHealBlocker = coreRepairAttempts.snapshot().blocker || 'CORE_REPAIR_OPTIONAL_ACTION_FAILED';
      }

      // Reconcile after the material build/refill attempt so Flywheel
      // degradation cannot suppress Octopus construction progress.
      try {
        markFlywheelStage('RECONCILE');
        if (!canonicalMissionWorkerEvidenceAllowsWork(readCanonicalMissionWorkerHeartbeatAgeMs({ workspaceRoot, expectedSourceHead: sourceHead }))) {
          throw new Error('MISSION_WORKER_CUSTODY_UNPROVEN');
        }
        const cycleOptions = {
          sourceRevision: sourceHead,
          repoRoot,
          root: workspaceRoot,
          workspaceRoot,
          env: process.env,
          calibrationTrigger: 'CORE_DAEMON',
        };
        const affected = await coreRepairAttempts.runAffectedWork({ admit: coreAffectedWorkAdmitted,
          run: () => runDurableFlywheelStartupCycle({}, cycleOptions) });
        const result = affected.ok === true ? affected.result
          : await runDurableFlywheelStartupCycle({}, { ...cycleOptions,
            maintenanceContinuationHold: { blocker: affected.blocker || 'CORE_REPAIR_ORIGINAL_RESULT_UNPROVEN' } });
        lastFlywheelSummary = summarizePersistentFlywheelResult(result);
        lastGapClosureSummary = summarizePersistentGapClosure(result?.learningGoalReconciliation);
        lastOctopusBuildSummary = summarizeOctopusBuildProductivity(lastRefillSummary, {
          lastMaterialBuildAtUtc: lastOctopusMaterialBuildAtUtc,
          gapClosureSummary: lastGapClosureSummary,
        });
        lastLogicalLaneSummary = summarizeLogicalGoalControllerFabric(result, TARGET_MATERIAL_LANES);
        // Publish the existing proof-backed controller/lane observer after the
        // canonical programme reconciliation. This adds no scheduler, timer or
        // mutation authority; it only makes the current handoff/refill truth
        // continuously visible to Shared Workspace and the outbound beacon.
        markFlywheelStage('PUBLISH_LANE_TRUTH');
        await publishControllerLaneTruth();
        markFlywheelStage('RECONCILE_ONION');
        await reconcileOnionContinuation(result);
      } catch (error) {
        lastFlywheelError = String(error?.message || error).slice(0, 200);
        lastFlywheelSummary = Object.freeze({
          status: 'DEGRADED',
          action: 'RECONCILE_ON_NEXT_EVENT_OR_FALLBACK',
          blockerCount: 1,
          allowWorkerTick: false,
          boundedMutationSteps: 0,
          sourceRevision: sourceHead,
          safeSummaryOnly: true,
        });
        markFlywheelStage('RECONCILE_ONION');
        await reconcileOnionContinuation({});
      }
    } catch {
      // Final containment includes optional reconciliation/publication errors;
      // lock and source checks remain in the main owner loop and every action.
      lastFlywheelError = 'CORE_OPTIONAL_FLYWHEEL_CYCLE_FAILED';
    } finally {
      lastFlywheelCycleAtMs = Date.now();
      lastFlywheelCycleFinishedAtUtc = new Date().toISOString();
      flywheelCycleRunning = false;
      flywheelCurrentStage = 'IDLE';
      flywheelStageStartedAtUtc = '';
    }
  })().catch(() => { lastFlywheelError = 'CORE_OPTIONAL_FLYWHEEL_CYCLE_FAILED'; });

  return trigger;
}

async function publish(state, timestampUtc, flywheel = persistentFlywheelStatus(), loopEvidence = {}) {
  const layout = await ensureSharedWorkspaceLayout({ root: workspaceRoot, repoRoot });
  if (!layout.ok) throw new Error('STEPHANOS_CORE_DAEMON_SHARED_WORKSPACE_UNAVAILABLE');

  const controlPlane = projectStephanosControlPlaneSpine({
    coreState: state,
    flywheelStatus: flywheel,
  });

  const { schemaVersion: controlPlaneSchemaVersion, ...controlPlaneFields } = controlPlane;
  const loopClosureAudit = auditCoreLoopClosureV1({
    coreState: state, flywheel, observedAtUtc: timestampUtc,
    worker: loopEvidence.worker, lease: loopEvidence.lease,
  });

  const checkerEscalationPlan = planCoreLoopCheckerEscalationsV1(loopClosureAudit, {
    sourceHead: state.sourceHead, observedAtUtc: timestampUtc,
  });
  const failedRepairGap = projectOctopusFailedRepairLearningEventV1({
    sourceHead: state.sourceHead,
    attemptAtUtc: lastOctopusSelfHealAtUtc,
    attemptCount: lastOctopusSelfHealAttemptCount,
    blocker: lastOctopusSelfHealBlocker,
    needsRepair: flywheel?.octopusNeedsRepair === true,
  });
  // Only use existing canonical evidence and the existing locked daemon.
  // Never make the heartbeat depend on this optional read-only observer.
  // Share one bounded native capacity probe per minute across existing
  // heartbeats. The signer and publisher own their own trust boundaries.
  if (Date.parse(timestampUtc) - lastNativeGateProbeAtMs >= 60_000) {
    lastNativeGateProbeAtMs = Date.parse(timestampUtc);
    try {
      lastNativeGateRouting = await readVerifiedStephanosNativeRoutingCandidate({
        root: workspaceRoot, repoRoot, env: process.env,
        repository: 'Cheekyfellastef/stephan-os',
        sourceHead: state.sourceHead, taskClass: 'FOCUSED_REPAIR',
        nowUtc: timestampUtc,
      });
    } catch { lastNativeGateRouting = null; }
  }
  const nativeRouting = lastNativeGateRouting;
  const gateEvidence = projectCoreGateEvidenceV1({
    sourceHead: state.sourceHead, observedAtUtc: timestampUtc, state,
    refillSummary: lastRefillSummary,
    lastRepairBlocker: lastOctopusSelfHealBlocker,
    lastRepairSourceHead: lastOctopusSelfHealSourceHead,
    nativeRouting,
  });
  // Raw Core facts are only shadow-mode suggestions; the public observatory
  // intentionally rejects them until separately pinned, signed, immutable
  // status+proof records exist. Never convert a proposal into a PASS.
  const gateSteward = planCoreGateStewardV1({
    sourceHead: state.sourceHead,
    gates: gateEvidence.ok ? gateEvidence.evidence.gates : [],
  }, {
    nowMs: Date.parse(timestampUtc), gamingProtected: state.gamingActive,
    previousActionKey: lastGateStewardActionKey,
    previousAttemptAtMs: lastGateStewardAttemptAtMs,
    previousAttempts: lastGateStewardAttempts,
  });
  // The Gate Steward can now execute its exact, qualified READ-ONLY Gate 13
  // probe without awaiting external privileged actions. Original Windows
  // custody, task restart and protected approvals remain held.
  const gateReadOnlyExecution = await executeCoreGateReadOnlyActionV1(gateSteward, {
    sourceHead: state.sourceHead,
    observedAtUtc: timestampUtc,
    nowUtc: new Date().toISOString(),
    gamingProtected: state.gamingActive,
    probeNativeRouting: () => readVerifiedStephanosNativeRoutingCandidate({
      root: workspaceRoot, repoRoot, env: process.env,
      repository: 'Cheekyfellastef/stephan-os',
      sourceHead: state.sourceHead, taskClass: 'FOCUSED_REPAIR',
      nowUtc: new Date().toISOString(),
    }),
  });
  // Persist the last diagnostic suggestion across heartbeats. Protected
  // mutation stays with its independent owner, never with this read-only probe.
  if (gateSteward.decision === 'PROPOSE_EXISTING_AUTHORITY_ACTION' && gateSteward.proofKey) {
    const proposedAtMs = Date.parse(timestampUtc);
    lastGateStewardActionKey = gateSteward.proofKey;
    lastGateStewardAttemptAtMs = proposedAtMs;
    lastGateStewardAttempts = [
      ...lastGateStewardAttempts.filter(entry =>
        entry.key !== gateSteward.proofKey &&
        entry.atMs >= proposedAtMs - 60 * 60_000 && entry.atMs <= proposedAtMs),
      { key: gateSteward.proofKey, atMs: proposedAtMs },
    ].slice(-23);
  }
  // Optional, independently commissioned private signing key, never in Git
  // or the Shared Workspace. Lack of key leaves all 23 observable gates
  // UNVERIFIED and does not hinder the Core heartbeat.
  if (gateEvidence.ok && !state.gamingActive
    && Date.parse(timestampUtc) - lastGateSignedPublicationAtMs >= 60_000) {
    lastGateSignedPublicationAtMs = Date.parse(timestampUtc);
    try {
      const keyFile = resolve(localStateRoot, 'keys', 'stephanos-goal-build-gates-private.pem');
      const meta = await lstat(keyFile);
      if (!meta.isFile() || meta.isSymbolicLink() || meta.size > 8192) {
        lastGateSignedPublicationVerdict = 'SIGNING_KEY_NOT_QUALIFIED';
      } else {
        const outcome = await publishSignedCoreGateEvidenceV1({
          root: workspaceRoot, repoRoot, sourceHead: state.sourceHead,
          observedAtUtc: timestampUtc, coreEvidence: gateEvidence.evidence,
          signingPrivateKeyPem: await readFile(keyFile, 'utf8'),
        });
        lastGateSignedPublicationVerdict = outcome.reason;
      }
    } catch {
      lastGateSignedPublicationVerdict = 'GATE_SIGNING_AUTHORITY_NOT_COMMISSIONED';
    }
  }
  const outerBridgeState = sovereignOuterBridge.snapshot();
  const common = {
    // Core's separately persisted heartbeat is the fallback diagnostic if
    // the outer-bridge's own status publication is missing or blocked.
    outerBridgeRunCount: outerBridgeState.runCount,
    outerBridgeInFlight: outerBridgeState.inFlight,
    outerBridgeLastPublicationOk: outerBridgeState.lastResult?.publicationOk === true,
    outerBridgeLastStage: String(outerBridgeState.lastResult?.stage || 'NOT_OBSERVED').slice(0, 80),
    outerBridgeLastBlocker: String(outerBridgeState.lastResult?.rescueBlocker || 'NOT_OBSERVED').slice(0, 120),
    outerBridgeLastVerdict: String(outerBridgeState.lastResult?.finalVerdict || 'NOT_RUN').slice(0, 120),
    heartbeatAtUtc: timestampUtc,
    sourceHead: state.sourceHead,
    goalBuildGateEvidence: gateEvidence.evidence,
    goalConveyorGateSteward: gateSteward,
    goalConveyorGateReadOnlyExecution: gateReadOnlyExecution,
    goalBuildGateSignedPublisherVerdict: lastGateSignedPublicationVerdict,
    processId: process.pid,
    readiness: state.readiness,
    daemonHealthy: state.daemonHealthy,
    sovereignCommanderHealthy: state.sovereignCommanderHealthy,
    backendHealthy: state.backendHealthy,
    missionWorkerHealthy: state.missionWorkerHealthy,
    missionWorkerHeartbeatAgeMs: state.missionWorkerHeartbeatAgeMs,
    gamingActive: state.gamingActive,
    computePosture: state.computePosture,
    uiRequired: false,
    sourceMutationAllowed: false,
    mergeAuthority: false,
    schedulerAuthority: false,
    leaseAuthority: false,
    arbitraryShellAllowed: false,
    pcRestartAuthority: false,
    canonicalMissionWorkerOnly: true,
    sovereignCommanderIsMachineExecutor: true,
    duplicateControllerFabricAllowed: false,
    ...flywheel,
    loopClosureAudit,
    checkerEscalationPlan,
    checkerEscalationCandidateCount: checkerEscalationPlan.candidates.length,
    checkerUnprovenHandoffCount: checkerEscalationPlan.needsProofEdgeCount,
    checkerMeasuredGapCount: checkerEscalationPlan.measuredGapEdgeCount,
    failedOctopusRepairGapPressure: failedRepairGap.publish ? failedRepairGap.reason : '',
    failedOctopusRepairGapOwner: failedRepairGap.publish ? failedRepairGap.ownerIssue : '',
    loopClosureAuditSchemaVersion: loopClosureAudit.schemaVersion,
    allGoalBuildLoopsProvenClosed: loopClosureAudit.allLoopsProvenClosed,
    loopClosureObservedGapCount: loopClosureAudit.gapCount,
    loopClosureUnprovenEdgeCount: loopClosureAudit.unprovenCount,
    loopClosureNextAction: loopClosureAudit.nextAction,
    loopClosureGapEventPublicationVerdict: lastLoopGapEventPublicationVerdict,
    ...controlPlaneFields,
    controlPlaneSchemaVersion,
    coreDaemonFinalVerdict: state.finalVerdict,
    finalVerdict: state.finalVerdict,
  };

  const status = {
    ...createSharedWorkspaceStatusRecord({
      statusId: 'stephanos-core-daemon-current',
      participantId: 'stephanos-core',
      timestampUtc,
      relatedIssue: RELATED_ISSUE,
      status: state.readiness,
      summary: `Stephanos control plane is ${controlPlane.wakeState}; Core Daemon is ${state.readiness}; UI is not required for core continuity.`,
      proofRefs: [PROOF_REF],
    }),
    ...common,
  };
  const proof = {
    ...createSharedWorkspaceProofRecord({
      proofId: 'stephanos-core-daemon-current',
      participantId: 'stephanos-core',
      timestampUtc,
      correlationId: 'stephanos-core-daemon-heartbeat',
      relatedIssue: RELATED_ISSUE,
      status: state.readiness,
      summary: 'Persistent Core Daemon heartbeat and bounded dependency observation.',
      refs: [`source:${state.sourceHead}`],
      proofRefs: [PROOF_REF],
    }),
    ...common,
  };
  const [statusWrite, proofWrite] = await Promise.all([
    writeAtomicJson(workspaceRoot, ['status', 'stephanos-core-daemon-current.json'], status, { repoRoot }),
    writeAtomicJson(workspaceRoot, ['proof', 'stephanos-core-daemon-current.json'], proof, { repoRoot }),
  ]);
  if (!statusWrite.ok || !proofWrite.ok) throw new Error('STEPHANOS_CORE_DAEMON_HEARTBEAT_WRITE_FAILED');

  // Only observed GAPs, never unproven UNKNOWN stages, enter the existing
  // Flywheel gap-to-goal intake. One stable issue-owned event per edge/source
  // head avoids duplicate queues and GitHub polling; publishing is local.
  if (loopEvidence.publishEvents === true) {
    // A failed local event write cannot take down the Core Daemon.
    try {
    let specificGapPublished = false;
    if (failedRepairGap.publish) {
      const segments = ['events', failedRepairGap.eventId + '.json'];
      const exists = await readJsonIfPresent(resolve(workspaceRoot, ...segments));
      if (!exists) {
        const event = {
          ...createSharedWorkspaceEventRecord({
            eventId: failedRepairGap.eventId,
            participantId: 'stephanos-core',
            timestampUtc,
            eventKind: 'goal-conveyor-incident',
            summary: 'Bounded Sovereign goal-builder repair blocked: ' + failedRepairGap.reason,
            capabilityFailure: {
              failureClass: 'CAPABILITY_GAP',
              genuineCapabilityFailure: true,
              capabilityId: failedRepairGap.capabilityId,
              targetRefs: ['goal:' + failedRepairGap.ownerIssue],
              teacherHint: 'stephanos-core',
              observedAtUtc: failedRepairGap.attemptAtUtc,
            },
          }),
          missionId: 'goal-conveyor-fleet-care',
          relatedIssue: failedRepairGap.ownerIssue,
          rootGapId: failedRepairGap.capabilityId,
          capabilityId: failedRepairGap.capabilityId,
          failedRepairAtUtc: failedRepairGap.attemptAtUtc,
          blocker: failedRepairGap.reason,
          proofRefs: ['proof/stephanos-core-daemon-current.json'],
          canonicalOwner: failedRepairGap.ownerIssue,
          createsReplacementScheduler: false,
          sourceMutationAuthority: false,
          mergeAuthority: false,
          leaseOverrideAllowed: false,
        };
        const write = await writeAtomicJson(workspaceRoot, segments, event, { repoRoot });
        if (write.ok !== true) throw new Error('CORE_FAILED_REPAIR_GAP_EVENT_WRITE_FAILED');
        lastLoopGapEventPublicationVerdict = 'CANONICAL_FAILED_REPAIR_GAP_EVENT_PUBLISHED';
        specificGapPublished = true;
      }
    }
    // Exhaust the entire 12-edge checker plan over bounded heartbeats, not
    // just the first repeated GAP. GAPs outrank UNKNOWN evidence requests,
    // but already-published GAPs must never starve independent UNKNOWNs.
    // Every unresolved edge re-enters the same canonical owner's intake once
    // per six-hour observation window, without opening new scope or sending
    // a GitHub command from this read-only checker.
    if (!specificGapPublished && state.gamingActive !== true) {
      for (const candidate of checkerEscalationPlan.candidates) {
        const segments = ['events', candidate.eventId + '.json'];
        if (await readJsonIfPresent(resolve(workspaceRoot, ...segments))) continue;
        const isMeasuredGap = candidate.state === 'GAP';
        const ownerIssue = candidate.ownerIssue;
        const capabilityId = 'core-loop-closure-' + candidate.edgeId.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const event = {
          ...createSharedWorkspaceEventRecord({
            eventId: candidate.eventId,
            participantId: 'stephanos-core',
            timestampUtc,
            eventKind: isMeasuredGap ? 'goal-conveyor-incident' : 'goal-conveyor-proof-needed',
            summary: (isMeasuredGap
              ? 'Core loop gap persists: '
              : 'Core handoff remains unproven: ') + candidate.reason
              + '. Existing owner: ' + ownerIssue,
            ...(isMeasuredGap ? {
              capabilityFailure: {
                failureClass: 'CAPABILITY_GAP',
                genuineCapabilityFailure: true,
                capabilityId,
                targetRefs: ['goal:' + ownerIssue],
                teacherHint: 'stephanos-core',
                observedAtUtc: timestampUtc,
              },
            } : {
              learningCandidate: {
                capabilityId: 'core-loop-evidence-' + candidate.edgeId.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                requiresExistingGoalSearch: true,
                repairReplayRequired: false,
                componentAndOwnerRefs: [ownerIssue],
                existingGoalCandidates: [ownerIssue],
                proofRequired: true,
                observedState: 'UNKNOWN',
              },
            }),
          }),
          missionId: 'goal-conveyor-fleet-care',
          relatedIssue: ownerIssue,
          loopClosureEdgeId: candidate.edgeId,
          checkerWindowId: checkerEscalationPlan.windowId,
          evidenceTruth: candidate.state,
          requestedProofReason: candidate.reason,
          ...(isMeasuredGap ? { rootGapId: capabilityId, capabilityId } : {}),
          proofRefs: ['proof/stephanos-core-daemon-current.json'],
          canonicalOwner: ownerIssue,
          createsReplacementScheduler: false,
          newGoalScopeAuthorized: false,
          sourceMutationAuthority: false,
          leaseOverrideAllowed: false,
          mergeAuthority: false,
        };
        const write = await writeAtomicJson(workspaceRoot, segments, event, { repoRoot });
        if (write.ok !== true) {
          throw new Error('CORE_LOOP_CHECKER_EVENT_WRITE_FAILED:' + String(write.reason || 'UNKNOWN'));
        }
        lastLoopGapEventPublicationVerdict = isMeasuredGap
          ? 'CANONICAL_FLYWHEEL_GAP_EVENT_PUBLISHED'
          : 'CANONICAL_FLYWHEEL_PROOF_REQUEST_PUBLISHED';
        break; // Never more than one escalation from the plan per heartbeat.
      }
    }
    } catch (error) {
      lastLoopGapEventPublicationVerdict = 'CANONICAL_FLYWHEEL_GAP_EVENT_BLOCKED:' + String(error?.message || error).slice(0, 90);
      // The next heartbeat surfaces the blocker without inhibiting repairs
      // already eligible through the other canonical Core Daemon loops.
    }
  }
}

async function sample(sourceHead) {
  const useBootstrapParentProof = bootstrapSovereignParentProofAvailable;
  bootstrapSovereignParentProofAvailable = false;
  const sovereignCommanderRuntimePromise = useBootstrapParentProof
    ? Promise.resolve({
        ok: true,
        finalVerdict: 'SOVEREIGN_COMMANDER_AUTHENTICATED_PARENT_BOOTSTRAP_PROVEN',
      })
    : probeSovereignCommanderRuntimeCompatibility();
  const [sovereignCommanderRuntime, backendHealthy, missionWorkerHeartbeatAgeMs, isGamingActive, ui4173BuildIdentityHealthy] = await Promise.all([
    sovereignCommanderRuntimePromise,
    probeBackendHealth(),
    readCanonicalMissionWorkerHeartbeatAgeMs({ workspaceRoot, expectedSourceHead: sourceHead }),
    gamingActive(),
    probeStephanosUiBuildIdentity(sourceHead),
  ]);
  return projectStephanosCoreDaemonState({
    sourceHead,
    sovereignCommanderHealthy: sovereignCommanderRuntime?.ok === true,
    backendHealthy,
    missionWorkerHeartbeatAgeMs,
    gamingActive: isGamingActive,
    ui4173BuildIdentityHealthy,
  });
}

// One shutdown request owns the existing cleanup. A repeated signal must await
// its report, not exit while the first cleanup or diagnostic is still running.
function buildCoreExitWorkspaceStatus(diagnostic) {
  return {
    ...createSharedWorkspaceStatusRecord({
      statusId: 'stephanos-core-daemon-last-exit', participantId: 'stephanos-core',
      timestampUtc: diagnostic.observedAtUtc, relatedIssue: RELATED_ISSUE,
      status: 'UNKNOWN', summary: 'Core Daemon exit planned; inspect this exact generation before any recovery.',
      proofRefs: [],
    }),
    exitDiagnostic: diagnostic,
  };
}

function createCoreExitCoordinator({ closeOwnedLock, readExactOwner, unlinkOwnedLock,
  writeExitDiagnostic, reportCleanupOutcome, exitProcess, now = () => new Date().toISOString(),
  diagnosticTimeoutMs = 2_000, identity }) {
  let pending;
  return function requestExit({ reason, exitCode, startupStage, retentionReason }) {
    if (pending) return pending;
    pending = Promise.resolve().then(async () => {
      const proposed = Object.freeze({
        schemaVersion: 'stephanos.core-daemon-exit-diagnostic.v1',
        pid: identity.pid, sourceHead: identity.sourceHead, startedAtUtc: identity.startedAtUtc,
        observedAtUtc: now(), reason, startupStage, plannedExitCode: exitCode,
        phase: 'EXIT_PLANNED', handleClosed: false, lockDisposition: 'UNLINK_NOT_ATTEMPTED',
        retentionPlanned: retentionReason, processExitObserved: false,
        currentOwnerProven: false, lockReleaseAuthority: false, runtimeActivationAllowed: false,
      });
      // Only persist before releasing original lock custody. Do not extend the
      // old generation's life after unlink while asynchronous Core work could
      // still settle. Diagnostic I/O must not indefinitely delay exit.
      const budget = Number.isFinite(diagnosticTimeoutMs)
        ? Math.max(1, Math.min(2_000, diagnosticTimeoutMs)) : 2_000;
      let timer, persisted = false;
      try {
        persisted = await Promise.race([
          Promise.resolve().then(() => writeExitDiagnostic(proposed)).then(value => value?.ok === true, () => false),
          new Promise(resolveWait => { timer = setTimeout(() => resolveWait(false), budget); }),
        ]);
      } finally { clearTimeout(timer); }
      let handleClosed = false, lockDisposition = 'RETAINED_HANDLE_CLOSE_UNPROVEN';
      try { await closeOwnedLock(); handleClosed = true; } catch {}
      if (handleClosed) {
        if (retentionReason) lockDisposition = retentionReason;
        else {
          // Preserve the existing exact current owner predicate. A failed
          // observation is not authority to remove a possibly foreign lock.
          let exact = false;
          try { exact = await readExactOwner() === true; } catch {}
          lockDisposition = 'RETAINED_OWNER_UNPROVEN';
          if (exact) {
            try {
              await unlinkOwnedLock();
              lockDisposition = 'EXACT_OWNER_UNLINK_RETURNED';
            } catch { lockDisposition = 'RETAINED_UNLINK_UNPROVEN'; }
          }
        }
      }
      const outcome = Object.freeze({
        ...proposed, observedAtUtc: now(), phase: 'CLEANUP_RETURNED',
        handleClosed, lockDisposition, diagnosticPersisted: persisted,
      });
      // Best effort synchronous reporting only. A hidden launcher may not
      // retain stderr; this is not a durable terminal receipt. In particular,
      // there must be no additional await between unlink and process.exit.
      try { reportCleanupOutcome(outcome); } catch {}
      exitProcess(exitCode);
      return outcome;
    });
    return pending;
  };
}

const sourceHead = currentHead();
const ownedLock = await acquireSingleInstance(sourceHead);
if (!ownedLock) {
  console.log(JSON.stringify({
    ok: true,
    finalVerdict: 'STEPHANOS_CORE_DAEMON_ALREADY_RUNNING',
    sourceHead,
  }));
  process.exit(0);
}

let shuttingDown = false;
let startupStage = 'REPAIR_RESTORE';
let startupComplete = false;
const coordinateExit = createCoreExitCoordinator({
  identity: ownedLock.identity,
  closeOwnedLock: () => ownedLock.handle.close(),
  readExactOwner: async () => {
    if (await readExactCurrentLock(ownedLock.identity)) {
      return true;
    }
    return false;
  },
  unlinkOwnedLock: () => unlink(lockPath),
  // Separate bounded diagnostic, never replace the ordinary heartbeat/proof.
  // The recorded process generation must be checked by any consumer.
  writeExitDiagnostic: diagnostic => writeAtomicJson(workspaceRoot,
    ['status', 'stephanos-core-daemon-last-exit.json'], buildCoreExitWorkspaceStatus(diagnostic), { repoRoot, durable: true }),
  reportCleanupOutcome: outcome => console.error(JSON.stringify(outcome)),
  exitProcess: code => process.exit(code),
});
function requestCoreExit(reason, exitCode) {
  shuttingDown = true;
  const retentionReason = !startupComplete ? 'RETAINED_STARTUP_UNSETTLED'
    : reason === 'OWNER_LOCK_CHANGED' ? 'RETAINED_OWNER_UNPROVEN' : '';
  return coordinateExit({ reason, exitCode, startupStage, retentionReason });
}
process.on('SIGINT', () => { void requestCoreExit('SIGINT', 0); });
process.on('SIGTERM', () => { void requestCoreExit('SIGTERM', 0); });

try {
  coreRepairAttempts = createCoreRepairAttemptControllerV1({
    workspaceRoot, repoRoot, observerSourceHead: sourceHead,
    assertCoreOwner: assertCoreRepairOwner,
    readOwnerStatus: request => querySovereignMaintenanceRequestStatusV1(request),
    prepareOwner: request => prepareSovereignMaintenanceRequestV1(request),
  });
  await coreRepairAttempts.restore();
  startupStage = 'ONION_RESTORE';
  // Restore retained parent intent before the first heartbeat can replace the
  // status record while background refill is still awaiting its own outcome.
  // This projection grants no execution, scheduler or merge authority.
  await restoreOnionContinuation();
} catch {
  // Startup never had the authority of a settled runtime. Retain its lock,
  // but record exactly which stage failed rather than leaving no diagnosis.
  await requestCoreExit('STARTUP_FAILED', 2);
}

// This bridge reuses the ALREADY locked Core Daemon task and continues even
// if Recovery Mesh wake/elastic admission is broken. No new controller.
try {
  if (shuttingDown) await requestCoreExit('STARTUP_FAILED', 2);
  startupStage = 'BRIDGE_CREATE';
  const sovereignOuterBridge = createSovereignOuterBridgeSupervisorV1({
    root: repoRoot, workspaceRoot,
  });
  startupComplete = true;
  startupStage = 'RUN_LOOP';
  while (true) {
    if (shuttingDown) await requestCoreExit('RUNTIME_FAILED', 2);
    // Even if a stale-lock contender displaced this record, only the
    // exact current owner may continue Core work. No second source writer.
    if (!(await readExactCurrentLock(ownedLock.identity))) {
      console.error('STEPHANOS_CORE_OWNER_LOCK_CHANGED_HELD');
      await requestCoreExit('OWNER_LOCK_CHANGED', 76);
    }
    const observedHead = currentHead();
    if (shouldReloadStephanosCoreDaemon(sourceHead, observedHead)) {
      const state = projectStephanosCoreDaemonState({
        sourceHead,
        sovereignCommanderHealthy: false,
        backendHealthy: false,
        missionWorkerHeartbeatAgeMs: null,
        gamingActive: false,
      });
      await publish(
        { ...state, readiness: 'RELOAD_REQUIRED', finalVerdict: 'STEPHANOS_CORE_DAEMON_SOURCE_ADVANCED' },
        new Date().toISOString(),
        persistentFlywheelStatus(),
      );
      await requestCoreExit('SOURCE_ADVANCED', 75);
    }
    const observedState = await sample(sourceHead);
    if (shuttingDown) await requestCoreExit('RUNTIME_FAILED', 2);
    // A side path from the healthy Core heartbeat to the canonical lease
    // reconciler. Never await this optional cycle on the 15s heartbeat;
    // the supervisor enforces single-flight and a 60s minimum interval.
    sovereignOuterBridge.tick({
      sourceHead,
      gamingActive: observedState.gamingActive,
      shutdown: shuttingDown,
    });
    startOptionalDependencyRepair(observedState, sourceHead);
    const state = observedState;
    await maybeStartPersistentFlywheel(sourceHead, state.gamingActive, state);
    await publish(state, new Date().toISOString(), persistentFlywheelStatus(), {
      worker: await readJsonIfPresent(workerHeartbeatPath),
      lease: await readJsonIfPresent(sourceLeasePath),
      publishEvents: true,
    });
    await new Promise((resolveWait) => setTimeout(resolveWait, HEARTBEAT_MS));
  }
} catch (error) {
  console.error(JSON.stringify({
    ok: false,
    blocker: String(error?.message || error),
    finalVerdict: 'STEPHANOS_CORE_DAEMON_FAILED',
  }));
  await requestCoreExit(startupComplete ? 'RUNTIME_FAILED' : 'STARTUP_FAILED', 2);
}
