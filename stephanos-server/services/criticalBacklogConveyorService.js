import { createHash } from 'node:crypto';
import { projectExternalMergeExecutionObligationV1 } from '../../shared/agents/externalMergeObservationV1.mjs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { readFileSync, readdirSync, lstatSync, realpathSync } from 'node:fs';
import { readExecutionReceiptHistory } from '../../shared/agents/executionReceiptV1.mjs';
import { readFile } from 'node:fs/promises';

import {
  SELF_HOSTING_CRITICAL_BACKLOG,
  SELF_HOSTING_NON_BLOCKING_MISSION_ACCEPTANCES,
  projectSelfHostingCriticalMissionRecords,
} from '../../shared/agents/criticalBacklogGoalBuildingBootstrapV1.mjs';
import { isRetryableAgentFailureBlocker, isRetryableParkedAgentFailure, projectNarrowedMissionSourceScopeV1 } from '../../shared/agents/missionOrchestrator.mjs';
import { projectOwnerGoalRequiredTestsV1, projectStrengthenedRetryTestsV1, projectFreshOwnerGoalRetryContractV1 } from '../../shared/agents/goalAdmissionRequiredTestsV1.mjs';
import { isModelTransportFailureV1, modelTransportFailureProofMatchesV1 } from '../../shared/agents/modelTransportFailureRetryV1.mjs';
import { isKnownMalformedPatchRetryV1, knownMalformedPatchDigestV1 } from '../../shared/agents/knownMalformedPatchRetryV1.mjs';
import { projectKnownMalformedPatchOwnerPlanV1 } from '../../shared/agents/knownMalformedPatchOwnerPlanV1.mjs';
import { collectKnownMalformedPatchRetryEvidenceV1 } from './knownMalformedPatchRetryService.js';
import { createFleetRetryScanObservationV1, fleetRetryAcceptanceGateCodeV1 } from '../../shared/agents/sovereignCommanderFleetGoalSupervisorReceiptV1.mjs';
import { projectCanonicalResourceIds } from '../../shared/agents/elasticBuildCapacityV1.mjs';
import {
  createSharedWorkspaceEventRecord,
  resolveSharedWorkspacePath,
  writeAtomicJson,
} from '../../shared/agents/sharedAgentWorkspaceStore.mjs';
import { validateSourceMutationLease } from '../../shared/agents/programmeAuthorityV1.mjs';
import { projectMissionWorkerHeartbeat } from '../../scripts/mission-orchestrator-worker-heartbeat.mjs';
import {
  CRITICAL_BACKLOG_CONVEYOR_SERVICE_SCHEMA,
  ELASTIC_GOAL_BUILD_IGNITION_SCHEMA,
  dispatchElasticGoalBuilds as dispatchElasticGoalBuildsCore,
  ensureCriticalBacklogMission as ensureCriticalBacklogMissionCore,
  publishCriticalBacklogProjection as publishCriticalBacklogProjectionCore,
  resolveCriticalBacklogRuntimePaths,
} from './criticalBacklogConveyorServiceCore.js';
import { withOriginalSourceLeaseFenceGuard, readSourceMutationLease, readAuthoritativeProgrammeProjection } from './programmeAuthorityService.js';
import { finalizeRetainedOriginalMissionCreation } from './missionOrchestratorStore.js';
import {
  readElasticMissionControllerCapacityRoutingInput,
  resolveElasticExternalCapacityCandidates,
} from './elasticOpenClawProviderPoolService.js';
import { dispatchElasticPrHeadBuildsFromCanonicalLease } from './elasticPrHeadLeaseService.js';
import { proveMissionWorkerRetryOwnershipReleased } from './missionOrchestratorWorkerConsumer.js';
import { publishMissionWorkerAction, resolveMissionWorkerQueueRoot } from './missionOrchestratorWorkerService.js';
import { missionSnapshotMatches, reconcileManualWorktreeParking, legacyMissionOwner, appendMissionEvent, listMissionRecords, MISSION_STATE_LOCK_BUSY } from './missionOrchestratorStore.js';

const SHA_40 = /^[0-9a-f]{40}$/i;
const ACTIVE_SOURCE_PHASES = new Set(['AGENT_IMPLEMENTATION', 'REPAIR_REQUIRED']);
const LEGACY_CAPACITY_PARKED_PHASES = new Set(['COMPLETE', 'CANCELLED', 'BLOCKED', 'AWAITING_OPERATOR_APPROVAL', 'MERGE_PULL_REQUEST']);
const ELASTIC_GOAL_MISSION_ID = /^critical-[1-9]\d*-elastic-goal(?:$|[-_.])/i;
const REENTRY_READY = 'REENTRY_READY';
const PARKED_BLOCKED = 'PARKED_BLOCKED';
const ACTIVE_CONTINUITY = 'ACTIVE';
const NON_RUNNING_DISPATCH_STATUSES = new Set(['pending', 'failed', 'complete', 'stopped', 'idle']);
export const ORPHANED_LEGACY_MISSION_AFTER_MS = 30 * 60 * 1000;
const ORPHAN_RECOVERABLE_PHASES = new Set(['CREATE_WORKTREE']);

function text(value, fallback = '') {
  const normalized = String(value ?? '').trim();
  return normalized || fallback;
}

function defaultGitCommand(executable, args, options = {}) {
  return spawnSync(executable, args, {
    cwd: options.cwd, encoding: 'utf8', shell: false, windowsHide: true, timeout: 30_000,
  });
}

export function refreshRetryWorktreeToCurrentMain({ mission, repoRoot, expectedSourceHead, runCommand = defaultGitCommand } = {}) {
  const worktreePath = text(mission?.git?.worktreePath);
  const expectedBranch = text(mission?.git?.branch);
  const repositoryRoot = text(repoRoot || mission?.repositoryRoot);
  if (!worktreePath || !expectedBranch || !repositoryRoot) return Object.freeze({ ok: false, classification: 'RETRY_WORKTREE_IDENTITY_INCOMPLETE' });
  const runGit = (cwd, args) => runCommand('git.exe', ['-C', cwd, ...args], { cwd });
  const status = runGit(worktreePath, ['status', '--porcelain=v1', '--untracked-files=all']);
  if (status.error || status.status !== 0 || text(status.stdout)) return Object.freeze({ ok: false, classification: 'RETRY_WORKTREE_NOT_CLEAN', worktreePath, detail: text(status.error?.message || status.stderr || status.stdout) });
  const branchResult = runGit(worktreePath, ['branch', '--show-current']);
  const actualBranch = text(branchResult.stdout);
  if (branchResult.error || branchResult.status !== 0 || actualBranch !== expectedBranch) return Object.freeze({ ok: false, classification: 'RETRY_WORKTREE_BRANCH_MISMATCH', worktreePath, expectedBranch, actualBranch });
  const currentHeadResult = runGit(repositoryRoot, ['rev-parse', 'HEAD']);
  const worktreeHeadResult = runGit(worktreePath, ['rev-parse', 'HEAD']);
  const targetHead = text(currentHeadResult.stdout).toLowerCase();
  const beforeHead = text(worktreeHeadResult.stdout).toLowerCase();
  if (currentHeadResult.error || currentHeadResult.status !== 0 || worktreeHeadResult.error || worktreeHeadResult.status !== 0 || !SHA_40.test(targetHead) || !SHA_40.test(beforeHead)) return Object.freeze({ ok: false, classification: 'RETRY_WORKTREE_HEAD_UNPROVEN', worktreePath, beforeHead, targetHead });
  if (expectedSourceHead !== undefined && (!SHA_40.test(expectedSourceHead) || targetHead !== expectedSourceHead)) return Object.freeze({ ok: false, classification: 'RETRY_WORKTREE_EXPECTED_HEAD_MOVED', worktreePath, beforeHead, targetHead });
  if (beforeHead !== targetHead) {
    const ancestor = runGit(worktreePath, ['merge-base', '--is-ancestor', beforeHead, targetHead]);
    if (ancestor.error || ancestor.status !== 0) return Object.freeze({ ok: false, classification: 'RETRY_WORKTREE_NOT_FAST_FORWARDABLE', worktreePath, beforeHead, targetHead });
    const fastForward = runGit(worktreePath, ['merge', '--ff-only', targetHead]);
    if (fastForward.error || fastForward.status !== 0) return Object.freeze({ ok: false, classification: 'RETRY_WORKTREE_FAST_FORWARD_FAILED', worktreePath, beforeHead, targetHead, detail: text(fastForward.error?.message || fastForward.stderr || fastForward.stdout) });
  }
  const verifiedHeadResult = runGit(worktreePath, ['rev-parse', 'HEAD']);
  const verifiedStatus = runGit(worktreePath, ['status', '--porcelain=v1', '--untracked-files=all']);
  const afterHead = text(verifiedHeadResult.stdout).toLowerCase();
  const clean = !text(verifiedStatus.stdout);
  const ok = !verifiedHeadResult.error && verifiedHeadResult.status === 0 && !verifiedStatus.error && verifiedStatus.status === 0 && afterHead === targetHead && clean;
  return Object.freeze({ ok, classification: ok ? (beforeHead === targetHead ? 'RETRY_WORKTREE_ALREADY_CURRENT' : 'RETRY_WORKTREE_FAST_FORWARDED') : 'RETRY_WORKTREE_POST_REFRESH_PROOF_FAILED', worktreePath, branch: expectedBranch, beforeHead, targetHead, afterHead, clean });
}
function positiveIssue(value) {
  const match = text(value).match(/^#?([1-9]\d*)$/);
  const issue = Number(match?.[1]);
  return Number.isSafeInteger(issue) && issue > 0 ? issue : null;
}

function issueFromMissionId(value) {
  const match = text(value).toLowerCase().match(/^critical-([1-9]\d*)(?:$|[-_.])/);
  const issue = Number(match?.[1]);
  return Number.isSafeInteger(issue) && issue > 0 ? issue : null;
}

function acceptedIssueFromConveyorResult(result = {}) {
  const missionIds = [
    result?.elasticAdmission?.selectedMission?.missionId,
    result?.missionRecord?.missionId,
    result?.projection?.activeMission?.missionId,
  ];
  for (const missionId of missionIds) {
    const issue = issueFromMissionId(missionId);
    if (issue) return issue;
  }
  const selectedIssues = result?.projection?.selectedItem?.issueNumbers;
  if (Array.isArray(selectedIssues)) {
    for (const value of selectedIssues) {
      const issue = positiveIssue(value);
      if (issue) return issue;
    }
  }
  return null;
}

function executiveIngressRequested(options = {}) {
  return Boolean(
    text(options.executiveSelectedGoal)
    || text(options.executiveHandoffId)
    || text(options.executiveCorrelationId),
  );
}

export function projectExecutiveIngressAcceptance(options = {}, result = {}) {
  if (!executiveIngressRequested(options)) return null;
  const selectedIssue = positiveIssue(options.executiveSelectedGoal);
  const handoffId = text(options.executiveHandoffId);
  const correlationId = text(options.executiveCorrelationId);
  const acceptedGoalIssue = acceptedIssueFromConveyorResult(result);
  const base = {
    schemaVersion: 'stephanos.critical-backlog-executive-ingress-acceptance.v1',
    consumer: 'critical-backlog-conveyor',
    handoffId,
    correlationId,
    selectedGoal: selectedIssue ? `#${selectedIssue}` : '',
    acceptedGoalIssue,
    dispatchClassification: text(
      result?.elasticIgnition?.classification
      || result?.activeMissionIgnition?.classification,
    ),
    mergeAuthority: false,
    runtimeMutationAuthority: false,
  };
  if (!selectedIssue || !handoffId || !correlationId) {
    return Object.freeze({
      ...base,
      accepted: false,
      classification: 'EXECUTIVE_INGRESS_BINDING_INVALID',
      finalVerdict: 'EXECUTIVE_INGRESS_BLOCKED',
    });
  }
  if (result?.ok !== true) {
    return Object.freeze({
      ...base,
      accepted: false,
      classification: 'EXECUTIVE_INGRESS_CONVEYOR_NOT_READY',
      finalVerdict: 'EXECUTIVE_INGRESS_BLOCKED',
    });
  }
  if (acceptedGoalIssue !== selectedIssue) {
    return Object.freeze({
      ...base,
      accepted: false,
      classification: 'EXECUTIVE_INGRESS_SELECTED_GOAL_MISMATCH',
      finalVerdict: 'EXECUTIVE_INGRESS_BLOCKED',
    });
  }
  return Object.freeze({
    ...base,
    accepted: true,
    classification: 'EXECUTIVE_INGRESS_ACCEPTED',
    finalVerdict: 'EXECUTIVE_INGRESS_ACCEPTED',
  });
}

function capacityRoutingWithBlockedAdapters(capacityRouting, blockedAdapters = []) {
  if (!capacityRouting || typeof capacityRouting !== 'object' || Array.isArray(capacityRouting)) return capacityRouting;
  const blocked = [...new Set([
    ...(Array.isArray(capacityRouting.blockedAdapters) ? capacityRouting.blockedAdapters : []),
    ...(Array.isArray(blockedAdapters) ? blockedAdapters : []),
  ].map((value) => text(value).toLowerCase()).filter(Boolean))].sort();
  return Object.freeze({
    ...capacityRouting,
    blockedAdapters: Object.freeze(blocked),
  });
}

function continuityStatus(record = {}) {
  return text(record?.continuity?.parkingStatus, ACTIVE_CONTINUITY).toUpperCase();
}

function isElasticGoalMission(record = {}) {
  return ELASTIC_GOAL_MISSION_ID.test(text(record?.missionId).toLowerCase());
}

function isLegacyCapacityActive(record = {}) {
  if (isElasticGoalMission(record)) return false;
  if (projectExternalMergeExecutionObligationV1(record).acceptanceOnly) return false;
  if (continuityStatus(record) !== ACTIVE_CONTINUITY) return false;
  return !LEGACY_CAPACITY_PARKED_PHASES.has(text(record?.currentPhase).toUpperCase());
}

function criticalBacklogPriority(backlog = [], missionId = '') {
  const wanted = text(missionId).toLowerCase();
  const entry = (Array.isArray(backlog) ? backlog : []).find((item) => text(item?.mission?.missionId).toLowerCase() === wanted);
  return Number.isSafeInteger(entry?.priority) ? entry.priority : Number.MAX_SAFE_INTEGER;
}

function orderedBacklogCandidates(backlog, records, predicate) {
  return records
    .filter((record) => !isElasticGoalMission(record) && predicate(record))
    .filter((record) => criticalBacklogPriority(backlog, record.missionId) !== Number.MAX_SAFE_INTEGER)
    .sort((left, right) => (
      criticalBacklogPriority(backlog, left.missionId) - criticalBacklogPriority(backlog, right.missionId)
      || text(left.missionId).localeCompare(text(right.missionId))
    ));
}

function orderedContinuityCandidates(backlog, records, predicate) {
  return records
    .filter((record) => predicate(record))
    .filter((record) => (
      isElasticGoalMission(record)
      || criticalBacklogPriority(backlog, record.missionId) !== Number.MAX_SAFE_INTEGER
    ))
    .sort((left, right) => {
      const leftPriority = criticalBacklogPriority(backlog, left.missionId);
      const rightPriority = criticalBacklogPriority(backlog, right.missionId);
      if (leftPriority !== rightPriority
        && leftPriority !== Number.MAX_SAFE_INTEGER
        && rightPriority !== Number.MAX_SAFE_INTEGER) {
        return leftPriority - rightPriority;
      }
      if (leftPriority !== rightPriority) {
        return leftPriority === Number.MAX_SAFE_INTEGER ? 1 : -1;
      }
      return text(left.missionId).localeCompare(text(right.missionId));
    });
}


async function readJsonIfPresent(filePath) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    return undefined;
  }
}

function missionAgeMs(record = {}, now = new Date()) {
  const timestamp = Date.parse(text(record.updatedAt || record.createdAt));
  return Number.isFinite(timestamp) ? Math.max(0, now.getTime() - timestamp) : null;
}

function manualQueueClear(candidate, queue) {
  try {
    if (!queue || !lstatSync(queue).isDirectory()) return false;
    let inspected = 0;
    let bytes = 0;
    const adapters = readdirSync(queue, { withFileTypes: true });
    if (adapters.length > 64) return false;
    for (const adapter of adapters) {
      if (adapter.isSymbolicLink()) return false;
      if (!adapter.isDirectory()) continue;
      for (const bucket of ['pending', 'processing']) {
        let entries;
        try {
          const bucketPath = path.join(queue, adapter.name, bucket);
          if (!(lstatSync(bucketPath)).isDirectory()) return false;
          entries = readdirSync(bucketPath, { withFileTypes: true });
        }
        catch (error) { if (error?.code === 'ENOENT') continue; throw error; }
        if (entries.length > 128) return false;
        for (const entry of entries) {
          if (entry.isSymbolicLink()) return false;
          if (!entry.isFile() || !entry.name.endsWith('.json')) return false;
          const file = path.join(queue, adapter.name, bucket, entry.name);
          const info = lstatSync(file);
          bytes += info.size;
          if (bytes > 4194304 || ++inspected > 128 || !info.isFile() || info.size > 1048576) return false;
          const task = JSON.parse(readFileSync(file, 'utf8'));
          if (!text(task.missionId) || legacyMissionOwner(text(task.missionId).toLowerCase()) === candidate.missionId) return false;
        }
      }
    }
    return true;
  } catch { return false; }
}


// Exact migration inputs, not a general-purpose unpark operation. The later
// manual edit has no canonical event ID. Never synthesize a historical event.
const MANUAL_RECOVERY = new Map([
  ['critical-1418-universal-chat-bootstrap', [
    '0a50fbc790a356ee2e67caf036e098c731979490f51c478b5cdf65de105307f9',
    'f3971ef502e70caa004206050d157fcd5a39f24636c32b69bc43780783b6f477']],
  ['critical-2002-goal-building-self-hosting', [
    '38dcae45a3be2750c34532fea95ba3f2cde7c2bf77403943a775df1af9884d9e',
    'ec83de020fcddbe14279941db5e9df3d592ed7f0c3a267596261c016fc8253db']],
]);


/** Existing #2002 native-owner integration only; never an intake/public route. */
export async function finalizeExistingOriginalProgrammeCreation(input, {
  paths, authenticateOriginalNativeCreationCustody,
} = {}) {
  if (!paths?.workspaceRoot || !paths?.repoRoot || !paths?.orchestratorRoot || !paths?.snapshotRoot
      || typeof authenticateOriginalNativeCreationCustody !== 'function')
    return Object.freeze({ ok: false, reason: 'ORIGINAL_CREATION_NATIVE_CUSTODY_ADAPTER_UNAVAILABLE',
      replayAllowed: false, releaseAllowed: false });
  const context = { root: paths.workspaceRoot, repoRoot: paths.repoRoot };
  return finalizeRetainedOriginalMissionCreation(input, {
    root: paths.orchestratorRoot, snapshotRoot: paths.snapshotRoot,
    withOriginalSourceLeaseFenceGuard: operation => withOriginalSourceLeaseFenceGuard(operation, context),
    authorizeOriginalMissionCreationFinalization: async witness => {
      // The Store holds mission lock -> lease-operation lock at this point.
      // Absent/invalid/inconclusive lease are distinct; absence is not a freeze.
      const nowUtc = new Date().toISOString();
      const lease = await readSourceMutationLease({ ...context, nowUtc });
      if (!lease.ok || lease.present !== false) return null;
      // Must authenticate the existing original native execution-domain freeze
      // and historical reservation custody independently of this lease read.
      return authenticateOriginalNativeCreationCustody(witness, { nowUtc, leaseObservation: 'ABSENCE_VERIFIED_UNDER_CANONICAL_FENCE' });
    },
  });
}

// Read-only retention preflight; never an execution exclusion proof. Run
// only inside the original mission/lease locks, after exact preimage checks.
function assertManualLegacyWorktreeRetention(identity, repoRoot) {
  const fail = code => { throw new Error('MANUAL_WORKTREE_' + code); };
  const {branch,worktreePath} = identity || {};
  if (typeof branch !== 'string' || !branch || typeof worktreePath !== 'string'
      || !path.isAbsolute(worktreePath) || typeof repoRoot !== 'string' || !path.isAbsolute(repoRoot))
    fail('IDENTITY_UNPROVEN');
  const canonical = candidate => {
    try {
      const resolved = realpathSync.native(candidate);
      return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
    } catch { return null; }
  };
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  const git = (...args) => {
    const result = spawnSync('git',['--no-optional-locks','-c','core.fsmonitor=false',...args],{
      cwd:worktreePath,env,encoding:'utf8',shell:false,windowsHide:true,timeout:5_000,maxBuffer:64*1024,
    });
    if (result.error || result.status !== 0 || typeof result.stdout !== 'string') fail('IDENTITY_UNPROVEN');
    return result.stdout;
  };
  let worktreeCanonical,commonCanonical;
  try {
    if (lstatSync(worktreePath).isDirectory() && lstatSync(path.join(worktreePath,'.git')).isFile()
        && lstatSync(path.join(repoRoot,'.git')).isDirectory()) {
      worktreeCanonical=canonical(worktreePath);
      commonCanonical=canonical(path.join(repoRoot,'.git'));
    }
  } catch {}
  if (!worktreeCanonical || !commonCanonical
      || canonical(git('rev-parse','--show-toplevel').trim()) !== worktreeCanonical
      || canonical(git('rev-parse','--path-format=absolute','--git-common-dir').trim()) !== commonCanonical)
    fail('IDENTITY_UNPROVEN');
  // Prefer the branch mismatch over dirt: the worktree may belong to a different
  // original owner, and must not be reset or checked out to clear this failure.
  const readBranch = () => git('branch','--show-current').trim();
  if (readBranch() !== branch) fail('BRANCH_MISMATCH');
  if (git('status','--porcelain=v1','-z','--untracked-files=normal','--ignore-submodules=none') !== '')
    fail('DIRTY');
  if (readBranch() !== branch) fail('BRANCH_MISMATCH');
}

export async function recoverManualLegacyWorktree(missionId, { paths, env, expectedHead }) {
  if (!MANUAL_RECOVERY.has(missionId) || !SHA_40.test(expectedHead))
    throw new Error('MANUAL_WORKTREE_BINDING_REQUIRED');
  const [stateSha256, journalSha256] = MANUAL_RECOVERY.get(missionId);
  const context = {root:paths.workspaceRoot,repoRoot:paths.repoRoot};
  const queue = resolveMissionWorkerQueueRoot({...env,STEPHANOS_MISSION_ORCHESTRATOR_DIR:paths.orchestratorRoot});
  return reconcileManualWorktreeParking(missionId, {
    root:paths.orchestratorRoot, snapshotRoot:paths.snapshotRoot, stateSha256, journalSha256,
    withLeaseGuard: operation => withOriginalSourceLeaseFenceGuard(operation,context),
    async withMigrationObservation(_operation, {branch,worktreePath}) {
      assertManualLegacyWorktreeRetention({branch,worktreePath},paths.repoRoot);
      // No authenticated producer currently proves this original signed
      // execution domain quiescent. Heartbeat omissions are UNREPORTED, not
      // custody. Keep fresh lifecycle migration held; committed projection
      // recovery neither invokes this observation nor replays lifecycle work.
      throw new Error('MANUAL_WORKTREE_EXECUTION_DOMAIN_UNPROVEN');
    },
    async assertIdle(state) {
      assertManualLegacyWorktreeRetention({branch:state.git?.branch,worktreePath:state.git?.worktreePath},paths.repoRoot);
      const nowUtc = new Date().toISOString();
      const lease = await readSourceMutationLease({...context,nowUtc});
      if (!lease.ok || lease.present !== false) return false;
      const history = await readExecutionReceiptHistory(context.root,{},context);
      if (!history.ok) throw new Error('MANUAL_WORKTREE_RESERVATION_HISTORY_UNPROVEN');
      // No authenticated historical reservation reader is installed in this sweep.
      // Neither age nor a terminal-looking log row establishes owner release.
      if (history.receipts.some(r => r.phase.startsWith('PRE_PR_RESERVATION_INTENT')))
        throw new Error('MANUAL_WORKTREE_RESERVATION_TERMINAL_AUTHORITY_REQUIRED');
      return lstatSync(state.git.worktreePath).isDirectory()
        && lstatSync(path.join(state.git.worktreePath,'.git')).isFile()
        && manualQueueClear(state,queue);
    },
  });
}

// Selection is advisory. The locked recovery authenticates the entire attempt.
export function requiresManualLegacyWorktreeRecoveryV1(state) {
  return MANUAL_RECOVERY.has(state?.missionId)
    && ((state.currentPhase === 'WORKTREE_READY' && !state.storeMetadata?.manualWorktreeParkingV1)
      || state.storeMetadata?.manualWorktreeParkingV1?.projectionPending === true);
}


export async function findManualLegacyWorktreeRecoveryV1(states, snapshotRoot) {
  const unfinished = states.find(requiresManualLegacyWorktreeRecoveryV1);
  if (unfinished) return unfinished;
  for (const state of states) {
    if (!MANUAL_RECOVERY.has(state?.missionId)
        || !state.storeMetadata?.manualWorktreeParkingV1) continue;
    if (state.storeMetadata.manualWorktreeParkingV1.projectionPending !== false
        || !await missionSnapshotMatches(state, snapshotRoot)) return state;
  }
  return undefined;
}

export async function recoverOrphanedLegacyCriticalMission({
  backlog = SELF_HOSTING_CRITICAL_BACKLOG,
  env = process.env,
  now = new Date(),
  paths = resolveCriticalBacklogRuntimePaths({ env }),
  listMissions = listMissionRecords,
  appendEvent = appendMissionEvent,
  staleAfterMs = ORPHANED_LEGACY_MISSION_AFTER_MS,
  readWorkerHeartbeat,
  readMutationLease,
} = {}) {
  const records = await listMissions({ root: paths.orchestratorRoot, snapshotRoot: paths.snapshotRoot, env });
  const candidates = orderedBacklogCandidates(backlog, records, (record) => (
    isLegacyCapacityActive(record)
    && ORPHAN_RECOVERABLE_PHASES.has(text(record?.currentPhase).toUpperCase())
    && NON_RUNNING_DISPATCH_STATUSES.has(text(record?.dispatch?.status).toLowerCase())
  ));
  if (!candidates.length) return Object.freeze({
    ok: true,
    classification: 'NO_ORPHAN_CANDIDATE',
    recovered: false,
    missionId: '',
  });

  const candidate = candidates[0];
  const ageMs = missionAgeMs(candidate, now);
  if (!Number.isFinite(ageMs) || ageMs < staleAfterMs) return Object.freeze({
    ok: true,
    classification: 'ORPHAN_CANDIDATE_WITHIN_PROGRESS_WINDOW',
    recovered: false,
    missionId: text(candidate.missionId),
    ageMs,
    staleAfterMs,
  });

  const heartbeatPath = path.join(paths.workspaceRoot, 'status', 'mission-orchestrator-worker-heartbeat.json');
  const leasePath = path.join(paths.workspaceRoot, 'status', 'source-mutation-lease-current.json');
  const workerRecord = readWorkerHeartbeat
    ? await readWorkerHeartbeat({ candidate, paths, env, now })
    : await readJsonIfPresent(heartbeatPath);
  if (!workerRecord || workerRecord === undefined) return Object.freeze({
    ok: true,
    classification: 'ORPHAN_RECOVERY_WORKER_EVIDENCE_UNAVAILABLE',
    recovered: false,
    missionId: text(candidate.missionId),
  });

  const expectedHead = SHA_40.test(text(env.STEPHANOS_MISSION_WORKER_HEAD_SHA))
    ? text(env.STEPHANOS_MISSION_WORKER_HEAD_SHA).toLowerCase()
    : text(workerRecord.headSha).toLowerCase();
  const worker = projectMissionWorkerHeartbeat(workerRecord, {
    nowUtc: now.toISOString(),
    expectedRepositoryRoot: paths.repoRoot,
    expectedHeadSha: expectedHead,
  });
  const workerIdle = worker.valid === true
    && worker.fresh === true
    && worker.lastTickVerdict !== 'MISSION_WORKER_EXTERNAL_HANDOFF_PENDING'
    && !text(workerRecord.activeTaskId)
    && !text(workerRecord.activeReceiptId)
    && !text(workerRecord.executionPhase);
  if (!workerIdle) return Object.freeze({
    ok: true,
    classification: 'ORPHAN_RECOVERY_WORKER_NOT_PROVEN_IDLE',
    recovered: false,
    missionId: text(candidate.missionId),
    workerFresh: worker.fresh === true,
    workerErrors: Object.freeze([...(worker.errors || [])]),
  });

  const leaseRecord = readMutationLease
    ? await readMutationLease({ candidate, paths, env, now })
    : await readJsonIfPresent(leasePath);
  if (leaseRecord === undefined) return Object.freeze({
    ok: true,
    classification: 'ORPHAN_RECOVERY_LEASE_EVIDENCE_UNREADABLE',
    recovered: false,
    missionId: text(candidate.missionId),
  });
  let activeLease = false;
  if (leaseRecord) {
    const lease = validateSourceMutationLease(leaseRecord, { nowUtc: now.toISOString() });
    if (!lease.valid) return Object.freeze({
      ok: true,
      classification: 'ORPHAN_RECOVERY_LEASE_EVIDENCE_INVALID',
      recovered: false,
      missionId: text(candidate.missionId),
      leaseErrors: Object.freeze([...(lease.errors || [])]),
    });
    activeLease = lease.active === true;
  }
  if (activeLease) return Object.freeze({
    ok: true,
    classification: 'ORPHAN_RECOVERY_ACTIVE_LEASE_PRESENT',
    recovered: false,
    missionId: text(candidate.missionId),
  });
  if (!Number.isSafeInteger(candidate.revision) || candidate.revision < 0) return Object.freeze({
    ok: false,
    classification: 'ORPHAN_RECOVERY_REVISION_UNPROVEN',
    recovered: false,
    missionId: text(candidate.missionId),
  });

  const timestamp = now.toISOString();
  const reason = 'ORPHANED_ACTIVE_MISSION: fresh canonical worker is idle, no active claim or mutation lease exists, and CREATE_WORKTREE made no progress within the bounded window.';
  const digest = createHash('sha256')
    .update(`${text(candidate.missionId)}:${candidate.revision}:${timestamp}:orphan-recovery`)
    .digest('hex')
    .slice(0, 20);
  const blocked = await appendEvent(candidate.missionId, {
    eventId: `orphan-${digest}`,
    eventType: 'MISSION_BLOCKED',
    expectedRevision: candidate.revision,
    expectedCurrentPhase: text(candidate.currentPhase).toUpperCase(),
    timestamp,
    reason,
    summary: `Classify ${text(candidate.missionId)} as orphaned so existing proof-parking can release the legacy construction slot.`,
  }, {
    root: paths.orchestratorRoot,
    snapshotRoot: paths.snapshotRoot,
    env,
    now,
  });
  if (blocked?.preconditionFailed === true) return Object.freeze({
    ok: true,
    classification: 'ORPHAN_RECOVERY_PRECONDITION_MOVED',
    recovered: false,
    missionId: text(candidate.missionId),
  });
  const state = blocked?.state;
  const recovered = text(state?.currentPhase).toUpperCase() === 'BLOCKED';
  return Object.freeze({
    ok: recovered,
    classification: recovered ? 'ORPHANED_ACTIVE_MISSION_BLOCKED_FOR_PARKING' : 'ORPHAN_RECOVERY_BLOCK_EVENT_FAILED',
    recovered,
    missionId: text(candidate.missionId),
    revision: Number(state?.revision),
    ageMs,
    staleAfterMs,
    workerHead: worker.headSha,
    reason,
  });
}

function selectRetryOwnerPlan(authority, issueNumber, repository, nowUtc, allowFreshOwnerContract, knownMission) {
  const mirrors = (authority?.goalMirrorEstate?.records || []).filter(record => record?.issueNumber === issueNumber);
  const record = mirrors.length === 1 ? mirrors[0] : null;
  const contract = knownMission ? projectKnownMalformedPatchOwnerPlanV1(knownMission, record, authority?.githubGoalEstateRead, nowUtc)
    : allowFreshOwnerContract ? projectFreshOwnerGoalRetryContractV1(record,
      authority?.githubGoalEstateRead, issueNumber, repository, nowUtc) : null;
  return { ownerPlan: contract?.valid ? contract : projectOwnerGoalRequiredTestsV1(record, issueNumber, repository),
    ownerResources: contract?.valid ? contract.resourceIds : record?.resourceIds,
    freshOwnerContract: contract?.valid === true, ownerContractUpdatedAt: contract?.valid ? contract.updatedAtUtc : '' };
}

export async function retrySafelyBlockedAgentFailure({
  backlog = SELF_HOSTING_CRITICAL_BACKLOG,
  env = process.env,
  now = new Date(),
  paths = resolveCriticalBacklogRuntimePaths({ env }),
  listMissions = listMissionRecords,
  appendEvent = appendMissionEvent,
  proveRetryOwnershipReleased = proveMissionWorkerRetryOwnershipReleased,
  refreshRetryWorktree = refreshRetryWorktreeToCurrentMain,
  readProgrammeProjection = readAuthoritativeProgrammeProjection,
  collectKnownPatchEvidence = collectKnownMalformedPatchRetryEvidenceV1,
  blockedAdapters = [],
} = {}) {
  const retryClockStart = performance.now();
  const retryEpoch = Date.now();
  // Anchor freshness at entry, including time already spent by the caller.
  // Neither a backward wall clock nor a snapshot timestamp can renew evidence.
  const retryNow = () => new Date(Math.max(Date.now(),
    retryEpoch + Math.max(0, performance.now() - retryClockStart))).toISOString();
  const readKnownPatchRetryCapacity = async (mission, allowedFiles, requiredTests, sourceRevision) => {
    try {
      const capacityRouting = capacityRoutingWithBlockedAdapters(await readElasticMissionControllerCapacityRoutingInput({
        root: paths.workspaceRoot, repoRoot: paths.repoRoot, env,
        nowUtc: retryNow(), sourceRevision,
      }), blockedAdapters);
      const proposed = { ...mission, currentPhase: 'AGENT_IMPLEMENTATION', allowedFiles,
        requiredTests, dispatch: { ...mission.dispatch, status: 'pending' } };
      // Re-evaluate freshness after the awaited native reads. Serialized
      // caller options cannot supply a capacity verdict or replace this reader.
      const [selected] = resolveElasticExternalCapacityCandidates(proposed,
        capacityRouting, sourceRevision, retryNow());
      return selected ? JSON.stringify({ route: selected.route, adapter: selected.adapter,
        workerId: selected.workerId, receiptId: selected.receiptId, proofRefs: selected.proofRefs }) : null;
    } catch {
      return null;
    }
  };
  const records = await listMissions({ root: paths.orchestratorRoot, snapshotRoot: paths.snapshotRoot, env });
  // Observe the existing scan without selecting work or evaluating extra proof.
  // Scalar snapshots are captured before a possible retry event mutates state.
  const observation = createFleetRetryScanObservationV1(records);
  const filterPassed = new Set();
  let evaluatedCount = 0;
  const candidates = orderedContinuityCandidates(backlog, records, (record) => {
    const blockers = Array.isArray(record?.blockers) ? record.blockers.map((item) => text(item)).filter(Boolean) : [];
    const knownPatchRetry = isKnownMalformedPatchRetryV1(record);
    const currentRound = Number(record?.repair?.currentRound);
    const maximumRounds = Number(record?.repair?.maximumRounds);
    const checked = (gateCode, passed) => {
      if (!passed) observation.note(record, gateCode);
      return passed;
    };
    const eligible = checked('PHASE_NOT_BLOCKED', text(record?.currentPhase).toUpperCase() === 'BLOCKED')
      && checked('CONTINUITY_NOT_RETRYABLE', continuityStatus(record) === ACTIVE_CONTINUITY
        || (continuityStatus(record) === PARKED_BLOCKED && (isRetryableParkedAgentFailure(blockers, record.requiredTests) || knownPatchRetry)))
      && checked('DISPATCH_NOT_FAILED', text(record?.dispatch?.status).toLowerCase() === 'failed')
      && checked('NO_RETRYABLE_BLOCKERS', blockers.length > 0)
      && checked('NON_RETRYABLE_BLOCKER', knownPatchRetry || blockers.every(reason => isRetryableAgentFailureBlocker(reason, record.requiredTests)))
      && checked('REPAIR_BUDGET_INVALID', Number.isSafeInteger(currentRound))
      && checked('REPAIR_BUDGET_INVALID', currentRound >= 0)
      && checked('REPAIR_BUDGET_INVALID', Number.isSafeInteger(maximumRounds))
      && checked('REPAIR_BUDGET_INVALID', maximumRounds > 0)
      && checked('REPAIR_BUDGET_EXHAUSTED', currentRound < maximumRounds);
    if (eligible) filterPassed.add(record);
    return eligible;
  });
  const candidateSet = new Set(candidates);
  for (const record of filterPassed) if (!candidateSet.has(record)) observation.note(record, 'MISSION_OUTSIDE_RETRY_DOMAIN');
  const observedResult = result => Object.freeze({ ...result,
    retryScan: observation.snapshot(candidates, evaluatedCount) });
  if (!candidates.length) return observedResult({
    ok: true,
    classification: 'NO_RETRYABLE_BLOCKED_AGENT_FAILURE',
    retried: false,
    missionId: '',
  });

  let candidate = null;
  let candidateRecord = null;
  let firstBlockedCandidate = null;
  let retryAuthority;
  // One bounded cohort request keeps negative owner lookups cached across the scan.
  const requiredPrimaryOwnerCommentIssueNumbers = [...new Set(candidates.filter(record =>
    (record.blockers.includes('SOURCE_ARTIFACT_DIFF_CHECK_FAILED') || isKnownMalformedPatchRetryV1(record)) && !record.blockers.some(isModelTransportFailureV1))
    .map(record => issueFromMissionId(record.missionId)).filter(id => Number.isSafeInteger(id) && id > 0))];
  for (const currentCandidate of candidates) {
    evaluatedCount += 1;
    if (!Number.isSafeInteger(currentCandidate.revision) || currentCandidate.revision < 0) {
      observation.note(currentCandidate, 'REVISION_UNPROVEN');
      firstBlockedCandidate ??= {
        ok: false,
        classification: 'RETRYABLE_AGENT_FAILURE_REVISION_UNPROVEN',
        retried: false,
        missionId: text(currentCandidate.missionId),
      };
      continue;
    }

    let retryRequiredTests;
    let retryAllowedFiles;
    let retryPlanBinding;
    const knownPatchRetry = isKnownMalformedPatchRetryV1(currentCandidate);
    const transportRetry = currentCandidate.blockers.some(isModelTransportFailureV1);
    if (currentCandidate.blockers.includes('SOURCE_ARTIFACT_DIFF_CHECK_FAILED') || transportRetry || knownPatchRetry) {
      // Re-admission is not repair/completion proof. Require a newly strengthened
      // owner-authenticated acceptance contract before another consumed attempt.
      retryAuthority ??= await readProgrammeProjection({ env, nowUtc: retryNow(),
        ...(requiredPrimaryOwnerCommentIssueNumbers.length ? { requiredPrimaryOwnerCommentIssueNumbers } : {}),
        root: paths.workspaceRoot, repoRoot: paths.repoRoot,
        orchestratorRoot: paths.orchestratorRoot, snapshotRoot: paths.snapshotRoot });
      const issueNumber = issueFromMissionId(currentCandidate.missionId);
      const mirrors = (retryAuthority?.goalMirrorEstate?.records || []).filter(record => record?.issueNumber === issueNumber);
      const selectedOwner = selectRetryOwnerPlan(retryAuthority, issueNumber, currentCandidate.repository,
        retryNow(), !transportRetry, knownPatchRetry ? currentCandidate : undefined);
      const { ownerPlan, ownerResources } = selectedOwner;
      // Admission expands each resource path to path and path/**. Match its
      // resource reconstruction: remove representation duplicates before validation.
      const retainedScopes = projectCanonicalResourceIds([...new Set((currentCandidate.allowedFiles || []).map(path =>
        path === '**' ? `repo:${currentCandidate.repository}`
          : `repo:${currentCandidate.repository}:path:${path.endsWith('/**') ? path.slice(0, -3) : path}`))]);
      const currentScopes = projectCanonicalResourceIds(ownerResources || []);
      const sameSourceScope = retainedScopes.valid && currentScopes.valid && currentScopes.resourceIds.length > 0
        && JSON.stringify(retainedScopes.resourceIds) === JSON.stringify(currentScopes.resourceIds);
      const prefix = `repo:${currentCandidate.repository.toLowerCase()}:path:`;
      const narrowedScope = !transportRetry && !sameSourceScope && currentScopes.valid && Array.isArray(ownerResources)
        && ownerResources.length > 0 && ownerResources.every(value => typeof value === 'string' && value.toLowerCase().startsWith(prefix))
        ? projectNarrowedMissionSourceScopeV1(currentCandidate.allowedFiles,
          ownerResources.flatMap(value => {
            const scope = value.slice(prefix.length);
            return projectNarrowedMissionSourceScopeV1(currentCandidate.allowedFiles, [`${scope}/**`]).valid
              ? [scope, `${scope}/**`] : [scope];
          }))
        : null;
      const admittedScope = sameSourceScope || narrowedScope?.valid === true;
      const nextRequiredTests = admittedScope && ownerPlan?.valid && ownerPlan.supplied
        ? [...new Set(['npm run stephanos:verify', ...ownerPlan.commands])] : null;
      const strengthened = nextRequiredTests
        ? (transportRetry
          ? { valid: JSON.stringify(currentCandidate.requiredTests) === JSON.stringify(nextRequiredTests), commands: nextRequiredTests }
          : projectStrengthenedRetryTestsV1(currentCandidate.requiredTests, nextRequiredTests, narrowedScope?.allowedFiles || currentCandidate.allowedFiles))
        : null;
      if (currentCandidate.blockers.length !== 1 || !strengthened?.valid
          || (knownPatchRetry && (!selectedOwner.freshOwnerContract || !narrowedScope?.valid))) {
        observation.note(currentCandidate, fleetRetryAcceptanceGateCodeV1({
          singleBlocker: currentCandidate.blockers.length === 1, mirrorCount: mirrors.length,
          sameSourceScope: admittedScope, ownerPlan, previousRequiredTests: currentCandidate.requiredTests, nextRequiredTests,
        }));
        firstBlockedCandidate ??= { ok: true, classification: 'SOURCE_DIFF_RETRY_REQUIRES_STRONGER_OWNER_ACCEPTANCE',
          retried: false, missionId: currentCandidate.missionId };
        continue;
      }
      if (!transportRetry) retryRequiredTests = strengthened.commands;
      if (narrowedScope?.valid || transportRetry || selectedOwner.freshOwnerContract) {
        const sourceHead = text(retryAuthority?.machineryInventory?.sourceHead).toLowerCase();
        if (!SHA_40.test(sourceHead)) {
          observation.note(currentCandidate, 'OWNER_PLAN_INVALID');
          firstBlockedCandidate ??= { ok: true, classification: 'NARROWED_RETRY_PLAN_HEAD_UNPROVEN',
            retried: false, missionId: currentCandidate.missionId };
          continue;
        }
        if (narrowedScope?.valid) retryAllowedFiles = narrowedScope.allowedFiles;
        retryPlanBinding = { sourceHead, ownerResources: JSON.stringify(ownerResources),
          requiredTests: JSON.stringify(ownerPlan.commands), freshOwnerContract: selectedOwner.freshOwnerContract,
          ownerContractUpdatedAt: selectedOwner.ownerContractUpdatedAt };
      }
    }

    const missionId = text(currentCandidate.missionId).toLowerCase();
    const lastEventId = text(currentCandidate?.storeMetadata?.lastEventId).toLowerCase();
    // Legacy resultId recovery is valid only when the atomically persisted last
    // event is the result event that produced this exact blocked mission state.
    // Never scan older processed events because a released prior attempt must not
    // authorize retry of the current failed dispatch.
    const terminalResultEventId = lastEventId.startsWith(`result-${missionId}-`)
      ? lastEventId
      : '';
    const failedActionId = text(currentCandidate?.dispatch?.resultId).toLowerCase()
      || terminalResultEventId.replace(/^result-/, '');
    const failedAdapter = text(currentCandidate?.dispatch?.adapter).toLowerCase();
    if (!failedActionId || !failedAdapter) {
      observation.note(currentCandidate, 'TERMINAL_IDENTITY_UNPROVEN');
      firstBlockedCandidate ??= {
        ok: true,
        classification: 'RETRYABLE_AGENT_FAILURE_TERMINAL_IDENTITY_UNPROVEN',
        retried: false,
        parked: true,
        missionId: text(currentCandidate.missionId),
      };
      continue;
    }

    const workspaceResolution = resolveSharedWorkspacePath({
      root: env.STEPHANOS_SHARED_AGENT_WORKSPACE || paths.workspaceRoot,
      repoRoot: paths.repoRoot,
    });
    if (workspaceResolution.ok !== true) {
      observation.note(currentCandidate, 'WORKSPACE_UNRESOLVED');
      return observedResult({
        ok: false,
        classification: 'RETRYABLE_AGENT_FAILURE_WORKSPACE_UNRESOLVED',
        retried: false,
        missionId: text(currentCandidate.missionId),
        workspaceReason: text(workspaceResolution.reason),
      });
    }
    const ownershipRelease = await proveRetryOwnershipReleased({
      missionId: currentCandidate.missionId,
      actionId: failedActionId,
      adapter: failedAdapter,
      queueRoot: resolveMissionWorkerQueueRoot(env),
      sharedWorkspaceRoot: workspaceResolution.root,
      repoRoot: paths.repoRoot,
      env,
    });
    if (ownershipRelease?.ok !== true) {
      observation.note(currentCandidate, 'OWNERSHIP_RELEASE_UNPROVEN');
      firstBlockedCandidate ??= {
        ok: true,
        classification: ownershipRelease?.classification || 'RETRYABLE_AGENT_FAILURE_OWNERSHIP_RELEASE_UNPROVEN',
        retried: false,
        missionId: text(currentCandidate.missionId),
        ownershipRelease,
      };
      continue;
    }

    if (transportRetry && !modelTransportFailureProofMatchesV1(ownershipRelease.providerTransportFailure,
      currentCandidate.missionId, failedActionId, currentCandidate.blockers[0])) {
      observation.note(currentCandidate, 'OWNERSHIP_RELEASE_UNPROVEN');
      firstBlockedCandidate ??= { ok: true, classification: 'MODEL_TRANSPORT_RETRY_TERMINAL_FAILURE_UNPROVEN',
        retried: false, missionId: currentCandidate.missionId };
      continue;
    }
    let knownPatchEvidence;
    let retryCapacityBinding;
    if (knownPatchRetry) {
      knownPatchEvidence = await collectKnownPatchEvidence({ mission: currentCandidate,
        sourceHead: retryPlanBinding.sourceHead, ownershipRelease, repoRoot: paths.repoRoot });
      if (knownPatchEvidence?.ok !== true) {
        firstBlockedCandidate ??= { ok: true, classification: knownPatchEvidence?.reason || 'KNOWN_PATCH_SOURCE_QUALIFICATION_FAILED',
          retried: false, missionId: currentCandidate.missionId };
        continue;
      }
      // Read the same native capacity estate and use the same planner as normal
      // elastic dispatch, against the proposed scope, not the retained '**'.
      // This is a readiness precondition, never a grant or a queue reservation.
      retryCapacityBinding = await readKnownPatchRetryCapacity(currentCandidate,
        retryAllowedFiles, retryRequiredTests, retryPlanBinding.sourceHead);
      if (!retryCapacityBinding) {
        firstBlockedCandidate ??= { ok: true, classification: 'KNOWN_PATCH_COMPATIBLE_CAPACITY_UNPROVEN',
          retried: false, missionId: currentCandidate.missionId };
        continue;
      }
    }
    // This newly admitted failure must not fast-forward a subsequently fenced
    // mission. Preserve its branch only inside the store's existing CAS lock.
    const worktreeRefresh = knownPatchRetry ? { ok: true, deferredUntilMissionLock: true }
      : await refreshRetryWorktree({ mission: currentCandidate, repoRoot: paths.repoRoot, env });
    if (worktreeRefresh?.ok !== true) {
      observation.note(currentCandidate, 'WORKTREE_REFRESH_BLOCKED');
      firstBlockedCandidate ??= {
        ok: true, classification: 'RETRYABLE_AGENT_FAILURE_WORKTREE_REFRESH_BLOCKED', retried: false,
        missionId: text(currentCandidate.missionId), worktreeRefresh,
      };
      continue;
    }
    if (retryPlanBinding) {
      // Custody and worktree checks await external reads. Re-observe the same
      // authenticated plan/head before the existing revision-guarded event.
      const refreshed = await readProgrammeProjection({ env,
        ...(requiredPrimaryOwnerCommentIssueNumbers.length ? { requiredPrimaryOwnerCommentIssueNumbers } : {}),
        root: paths.workspaceRoot, repoRoot: paths.repoRoot,
        orchestratorRoot: paths.orchestratorRoot, snapshotRoot: paths.snapshotRoot });
      const issueNumber = issueFromMissionId(currentCandidate.missionId);
      const selectedOwner = selectRetryOwnerPlan(refreshed, issueNumber, currentCandidate.repository,
        retryNow(), !transportRetry, knownPatchRetry ? currentCandidate : undefined);
      const { ownerPlan, ownerResources } = selectedOwner;
      if (!ownerPlan?.valid || !ownerPlan.supplied
          || text(refreshed?.machineryInventory?.sourceHead).toLowerCase() !== retryPlanBinding.sourceHead
          || (!knownPatchRetry && (worktreeRefresh.clean !== true || worktreeRefresh.afterHead !== retryPlanBinding.sourceHead))
          || selectedOwner.freshOwnerContract !== retryPlanBinding.freshOwnerContract
          || selectedOwner.ownerContractUpdatedAt !== retryPlanBinding.ownerContractUpdatedAt
          || JSON.stringify(ownerResources) !== retryPlanBinding.ownerResources
          || JSON.stringify(ownerPlan.commands) !== retryPlanBinding.requiredTests) {
        observation.note(currentCandidate, 'OWNER_PLAN_INVALID');
        firstBlockedCandidate ??= { ok: true, classification: 'NARROWED_RETRY_PLAN_CHANGED_OR_WORKTREE_UNBOUND',
          retried: false, missionId: currentCandidate.missionId };
        continue;
      }
    }
    observation.note(currentCandidate, 'RETRY_SELECTED');
    candidateRecord = currentCandidate;
    candidate = { ...currentCandidate, retryRequiredTests, retryAllowedFiles, retryPlanBinding, knownPatchEvidence, retryCapacityBinding, retryWorkspaceRoot: workspaceResolution.root,
      retryProviderFailureProof: transportRetry ? ownershipRelease.providerTransportFailure : undefined,
      retryWorktreeRefresh: worktreeRefresh };
    break;
  }

  if (!candidate) return observedResult({
    ...(firstBlockedCandidate || {
      ok: true,
      classification: 'NO_RETRYABLE_BLOCKED_AGENT_FAILURE',
      retried: false,
      missionId: '',
    }),
    skippedCandidateIds: Object.freeze(candidates.map((item) => text(item.missionId)).filter(Boolean)),
  });

  const retryableBlockers = Object.freeze(candidate.blockers.map((item) => text(item)).filter(Boolean));
  const timestamp = candidate.retryPlanBinding?.freshOwnerContract ? retryNow()
    : now instanceof Date ? now.toISOString() : new Date().toISOString();
  const digest = createHash('sha256')
    .update([text(candidate.missionId), candidate.revision, retryableBlockers.join('|'), timestamp].join(':'))
    .digest('hex')
    .slice(0, 20);
  const receiptId = 'agent-retry-' + digest;
  const authorizeKnownMalformedPatchRetry = candidate.knownPatchEvidence ? async (current, event) => {
    const reject = () => { throw new Error('KNOWN_MALFORMED_PATCH_RETRY_REVALIDATION_FAILED'); };
    if (!isKnownMalformedPatchRetryV1(current) || current.revision !== candidate.revision
        || event.retryPlanSourceHead !== candidate.retryPlanBinding.sourceHead
        || JSON.stringify(event.retryAllowedFiles) !== JSON.stringify(candidate.retryAllowedFiles)
        || JSON.stringify(event.retryRequiredTests) !== JSON.stringify(candidate.retryRequiredTests)
        || JSON.stringify(event.retryableBlockers) !== JSON.stringify(retryableBlockers)) reject();
    const reobserve = async () => {
      const authority = await readProgrammeProjection({ env, nowUtc: retryNow(),
        requiredPrimaryOwnerCommentIssueNumbers, root: paths.workspaceRoot, repoRoot: paths.repoRoot,
        orchestratorRoot: paths.orchestratorRoot, snapshotRoot: paths.snapshotRoot });
      const owner = selectRetryOwnerPlan(authority, issueFromMissionId(current.missionId), current.repository, retryNow(), true, current);
      if (!owner.freshOwnerContract || !owner.ownerPlan?.valid
          || text(authority?.machineryInventory?.sourceHead).toLowerCase() !== candidate.retryPlanBinding.sourceHead
          || owner.ownerContractUpdatedAt !== candidate.retryPlanBinding.ownerContractUpdatedAt
          || JSON.stringify(owner.ownerResources) !== candidate.retryPlanBinding.ownerResources
          || JSON.stringify(owner.ownerPlan.commands) !== candidate.retryPlanBinding.requiredTests) reject();
      const ownershipRelease = await proveRetryOwnershipReleased({ missionId: current.missionId,
        actionId: current.dispatch.resultId, adapter: current.dispatch.adapter,
        queueRoot: resolveMissionWorkerQueueRoot(env), sharedWorkspaceRoot: candidate.retryWorkspaceRoot, repoRoot: paths.repoRoot, env });
      const evidence = await collectKnownPatchEvidence({ mission: current, sourceHead: candidate.retryPlanBinding.sourceHead,
        ownershipRelease, repoRoot: paths.repoRoot });
      if (evidence?.ok !== true
          || knownMalformedPatchDigestV1(evidence.proof) !== knownMalformedPatchDigestV1(candidate.knownPatchEvidence.proof)) reject();
      const capacity = await readKnownPatchRetryCapacity(current, candidate.retryAllowedFiles,
        candidate.retryRequiredTests, candidate.retryPlanBinding.sourceHead);
      if (!capacity || capacity !== candidate.retryCapacityBinding) reject();
      // Awaited custody/source reads cannot extend the owner observation's TTL.
      const finalOwner = selectRetryOwnerPlan(authority, issueFromMissionId(current.missionId), current.repository, retryNow(), true, current);
      if (!finalOwner.freshOwnerContract || !finalOwner.ownerPlan?.valid
          || finalOwner.ownerContractUpdatedAt !== candidate.retryPlanBinding.ownerContractUpdatedAt
          || JSON.stringify(finalOwner.ownerResources) !== candidate.retryPlanBinding.ownerResources
          || JSON.stringify(finalOwner.ownerPlan.commands) !== candidate.retryPlanBinding.requiredTests) reject();
      return evidence.proof;
    };
    await reobserve();
    const refreshed = await refreshRetryWorktree({ mission: current, repoRoot: paths.repoRoot,
      expectedSourceHead: candidate.retryPlanBinding.sourceHead, env });
    if (refreshed?.ok !== true || refreshed.clean !== true || refreshed.afterHead !== candidate.retryPlanBinding.sourceHead) reject();
    const proof = await reobserve();
    candidate.retryWorktreeRefresh = refreshed;
    return proof;
  } : undefined;
  const result = await appendEvent(candidate.missionId, {
    eventId: 'agent-retry-' + digest,
    eventType: 'AGENT_FAILURE_RETRY_ADMITTED',
    expectedRevision: candidate.revision,
    expectedCurrentPhase: 'BLOCKED',
    timestamp,
    retryableBlockers,
    ...(candidate.retryRequiredTests ? { retryRequiredTests: candidate.retryRequiredTests } : {}),
    ...(candidate.retryAllowedFiles ? { retryAllowedFiles: candidate.retryAllowedFiles } : {}),
    ...(candidate.retryPlanBinding ? { retryPlanSourceHead: candidate.retryPlanBinding.sourceHead } : {}),
    ...(candidate.retryProviderFailureProof ? { retryProviderFailureProof: candidate.retryProviderFailureProof } : {}),
    receipt: {
      receiptId,
      requirement: 'bounded retry admission for retryable agent execution failure',
      source: 'critical-backlog-conveyor',
      evidenceType: 'scheduler-retry-admission',
      verified: true,
      createdAt: timestamp,
      exitCode: 0,
    },
    summary: 'Re-admit ' + text(candidate.missionId) + ' for one bounded agent retry without widening source or merge authority.',
  }, {
    root: paths.orchestratorRoot,
    snapshotRoot: paths.snapshotRoot,
    env,
    now,
    ...(authorizeKnownMalformedPatchRetry ? { authorizeKnownMalformedPatchRetry } : {}),
  });
  if (result?.preconditionFailed === true || result?.duplicate === true) {
    observation.note(candidateRecord, 'RETRY_PRECONDITION_MOVED');
    return observedResult({
      ok: true,
      classification: 'RETRYABLE_AGENT_FAILURE_PRECONDITION_MOVED',
      retried: false,
      missionId: text(candidate.missionId),
    });
  }
  const state = result?.state;
  const retried = continuityStatus(state) === ACTIVE_CONTINUITY
    && text(state?.dispatch?.status).toLowerCase() === 'pending'
    && text(state?.currentPhase).toUpperCase() === 'AGENT_IMPLEMENTATION'
    && !(Array.isArray(state?.blockers) && state.blockers.some(reason => isRetryableAgentFailureBlocker(reason, state.requiredTests)));
  observation.note(candidateRecord, retried ? 'RETRY_READMITTED' : 'RETRY_READMISSION_BLOCKED');
  return observedResult({
    ok: retried,
    classification: retried ? 'RETRYABLE_AGENT_FAILURE_READMITTED' : 'RETRYABLE_AGENT_FAILURE_READMISSION_BLOCKED',
    retried,
    missionId: text(candidate.missionId),
    revision: Number(state?.revision),
    currentPhase: text(state?.currentPhase).toUpperCase(),
    repairRound: Number(state?.repair?.currentRound),
    receiptId,
    retryWorktreeRefresh: candidate.retryWorktreeRefresh || null,
  });
}

export async function parkSafelyBlockedCriticalMission({
  backlog = SELF_HOSTING_CRITICAL_BACKLOG,
  env = process.env,
  now = new Date(),
  paths = resolveCriticalBacklogRuntimePaths({ env }),
  listMissions = listMissionRecords,
  appendEvent = appendMissionEvent,
} = {}) {
  const records = await listMissions({ root: paths.orchestratorRoot, snapshotRoot: paths.snapshotRoot, env });
  const candidates = orderedContinuityCandidates(backlog, records, (record) => (
    text(record?.currentPhase).toUpperCase() === 'BLOCKED'
    && continuityStatus(record) === ACTIVE_CONTINUITY
  ));
  if (!candidates.length) return Object.freeze({
    ok: true,
    classification: 'NO_UNPARKED_BLOCKED_MISSION',
    parked: false,
    missionId: '',
  });

  const candidate = candidates[0];
  const dispatchStatus = text(candidate?.dispatch?.status).toLowerCase();
  if (!NON_RUNNING_DISPATCH_STATUSES.has(dispatchStatus)) return Object.freeze({
    ok: true,
    classification: dispatchStatus === 'running'
      ? 'BLOCKED_MISSION_RUNNING_CLAIM_REQUIRES_RELEASE'
      : 'BLOCKED_MISSION_CLAIM_STATE_UNPROVEN',
    parked: false,
    missionId: text(candidate.missionId),
    dispatchStatus,
  });
  if (!Number.isSafeInteger(candidate.revision) || candidate.revision < 0) return Object.freeze({
    ok: false,
    classification: 'BLOCKED_MISSION_REVISION_UNPROVEN',
    parked: false,
    missionId: text(candidate.missionId),
  });

  const timestamp = now instanceof Date ? now.toISOString() : new Date().toISOString();
  const digest = createHash('sha256')
    .update(`${text(candidate.missionId)}:${candidate.revision}:${dispatchStatus}:${timestamp}`)
    .digest('hex')
    .slice(0, 20);
  const blockers = Array.isArray(candidate.blockers) ? candidate.blockers.map((item) => text(item)).filter(Boolean) : [];
  const reason = blockers.join('; ') || `blocked mission dispatch is ${dispatchStatus}`;
  const receiptId = `critical-park-${digest}`;
  const result = await appendEvent(candidate.missionId, {
    eventId: `park-${digest}`,
    eventType: 'MISSION_PARKED_FOR_REPAIR',
    expectedRevision: candidate.revision,
    expectedCurrentPhase: 'BLOCKED',
    timestamp,
    reason,
    repairOwner: 'goal-building-agent',
    repairRef: '#2002',
    receipt: {
      receiptId,
      requirement: 'blocked mission construction claim release',
      source: 'critical-backlog-conveyor',
      evidenceType: 'scheduler-parking-admission',
      verified: true,
      createdAt: timestamp,
      exitCode: 0,
    },
    summary: `Proof-park ${text(candidate.missionId)} for bounded repair and release the legacy construction slot.`,
  }, {
    root: paths.orchestratorRoot,
    snapshotRoot: paths.snapshotRoot,
    env,
    now,
  });
  if (result?.preconditionFailed === true) return Object.freeze({
    ok: true,
    classification: 'PARKING_PRECONDITION_MOVED',
    parked: false,
    missionId: text(candidate.missionId),
  });
  const state = result?.state;
  const parked = continuityStatus(state) === PARKED_BLOCKED && text(state?.currentPhase).toUpperCase() === 'BLOCKED';
  return Object.freeze({
    ok: parked,
    classification: parked ? 'BLOCKED_MISSION_PROOF_PARKED' : 'BLOCKED_MISSION_PARKING_FAILED',
    parked,
    missionId: text(candidate.missionId),
    revision: Number(state?.revision),
    currentPhase: text(state?.currentPhase).toUpperCase(),
    receiptId,
  });
}

export async function readmitReentryReadyCriticalMission({
  backlog = SELF_HOSTING_CRITICAL_BACKLOG,
  env = process.env,
  now = new Date(),
  paths = resolveCriticalBacklogRuntimePaths({ env }),
  listMissions = listMissionRecords,
  appendEvent = appendMissionEvent,
} = {}) {
  const records = await listMissions({ root: paths.orchestratorRoot, snapshotRoot: paths.snapshotRoot, env });
  const active = records.filter(isLegacyCapacityActive);
  const ready = orderedContinuityCandidates(backlog, records, (record) => continuityStatus(record) === REENTRY_READY);

  if (!ready.length) return Object.freeze({
    ok: true,
    classification: 'NO_REENTRY_READY_MISSION',
    reentered: false,
    missionId: '',
  });
  if (active.length) return Object.freeze({
    ok: true,
    classification: 'REENTRY_HELD_BY_ACTIVE_LEGACY_MISSION',
    reentered: false,
    missionId: text(ready[0].missionId),
    activeMissionIds: Object.freeze(active.map((record) => text(record.missionId)).sort()),
  });

  const candidate = ready[0];
  if (text(candidate.currentPhase).toUpperCase() !== 'BLOCKED') return Object.freeze({
    ok: false,
    classification: 'REENTRY_READY_PHASE_CONTRADICTION',
    reentered: false,
    missionId: text(candidate.missionId),
  });
  if (!Number.isSafeInteger(candidate.revision) || candidate.revision < 0) return Object.freeze({
    ok: false,
    classification: 'REENTRY_READY_REVISION_UNPROVEN',
    reentered: false,
    missionId: text(candidate.missionId),
  });

  const timestamp = now instanceof Date ? now.toISOString() : new Date().toISOString();
  const digest = createHash('sha256')
    .update(`${text(candidate.missionId)}:${candidate.revision}:${timestamp}`)
    .digest('hex')
    .slice(0, 20);
  const receiptId = `critical-reentry-${digest}`;
  const result = await appendEvent(candidate.missionId, {
    eventId: `reentry-${digest}`,
    eventType: 'MISSION_REENTERED',
    expectedRevision: candidate.revision,
    expectedCurrentPhase: 'BLOCKED',
    capacityAvailable: true,
    timestamp,
    receipt: {
      receiptId,
      requirement: 'canonical scheduler mission re-entry',
      source: 'critical-backlog-conveyor',
      evidenceType: 'scheduler-admission',
      verified: true,
      createdAt: timestamp,
      exitCode: 0,
    },
    summary: `Canonical critical backlog slot re-admitted ${text(candidate.missionId)} after repair proof.`,
  }, {
    root: paths.orchestratorRoot,
    snapshotRoot: paths.snapshotRoot,
    env,
    now,
  });
  if (result?.preconditionFailed === true) return Object.freeze({
    ok: true,
    classification: 'REENTRY_PRECONDITION_MOVED',
    reentered: false,
    missionId: text(candidate.missionId),
  });
  const state = result?.state;
  const reentered = continuityStatus(state) === ACTIVE_CONTINUITY && text(state?.currentPhase).toUpperCase() !== 'BLOCKED';
  return Object.freeze({
    ok: reentered,
    classification: reentered ? 'REENTRY_ADMITTED' : 'REENTRY_ADMISSION_BLOCKED',
    reentered,
    missionId: text(candidate.missionId),
    revision: Number(state?.revision),
    currentPhase: text(state?.currentPhase).toUpperCase(),
    receiptId,
  });
}

function parkedProjection(projection = {}) {
  return Object.freeze({
    parkedItemIds: Object.freeze(Array.isArray(projection.parkedItemIds) ? [...projection.parkedItemIds] : []),
    parkedMissionIds: Object.freeze(Array.isArray(projection.parkedMissionIds) ? [...projection.parkedMissionIds] : []),
    parkedApprovalMissionIds: Object.freeze(Array.isArray(projection.parkedApprovalMissionIds) ? [...projection.parkedApprovalMissionIds] : []),
    parkedBlockedMissionIds: Object.freeze(Array.isArray(projection.parkedBlockedMissionIds) ? [...projection.parkedBlockedMissionIds] : []),
    parkedAcceptanceMissionIds: Object.freeze(Array.isArray(projection.parkedAcceptanceMissionIds) ? [...projection.parkedAcceptanceMissionIds] : []),
    parkedAcceptanceCount: Array.isArray(projection.parkedAcceptanceMissionIds)
      ? projection.parkedAcceptanceMissionIds.length : 0,
    parkedApprovalCount: Number.isSafeInteger(projection.parkedApprovalCount)
      ? projection.parkedApprovalCount
      : Array.isArray(projection.parkedApprovalMissionIds)
        ? projection.parkedApprovalMissionIds.length
        : 0,
    parkedBlockedCount: Number.isSafeInteger(projection.parkedBlockedCount)
      ? projection.parkedBlockedCount
      : Array.isArray(projection.parkedBlockedMissionIds)
        ? projection.parkedBlockedMissionIds.length
        : 0,
  });
}

function nonBlockingProjection(projection = {}) {
  const acceptances = (Array.isArray(projection.nonBlockingMissionAcceptances)
    ? projection.nonBlockingMissionAcceptances
    : [])
    .map((acceptance) => Object.freeze({
      issueNumber: Number(acceptance?.issueNumber || 0),
      missionId: text(acceptance?.missionId),
      state: text(acceptance?.state),
      successorIssueNumbers: Object.freeze((Array.isArray(acceptance?.successorIssueNumbers)
        ? acceptance.successorIssueNumbers
        : []).map(Number).filter((value) => Number.isSafeInteger(value) && value > 0)),
      reason: text(acceptance?.reason),
    }))
    .filter((acceptance) => acceptance.issueNumber > 0 && acceptance.missionId && acceptance.state);
  return Object.freeze({
    nonBlockingMissionAcceptances: Object.freeze(acceptances),
    nonBlockingPersistedMissionIds: Object.freeze(
      (Array.isArray(projection.nonBlockingPersistedMissionIds)
        ? projection.nonBlockingPersistedMissionIds
        : []).map((value) => text(value)).filter(Boolean).sort(),
    ),
  });
}

function supplementalProjection(projection = {}) {
  return Object.freeze({
    ...parkedProjection(projection),
    ...nonBlockingProjection(projection),
  });
}

function supplementalSignature(value = {}) {
  return JSON.stringify(supplementalProjection(value));
}

async function readCurrentConveyorStatus(paths) {
  const resolved = resolveSharedWorkspacePath({
    root: paths.workspaceRoot,
    repoRoot: paths.repoRoot,
    segments: ['status', 'critical-backlog-conveyor-current.json'],
  });
  if (!resolved.ok) return null;
  try {
    return JSON.parse(await readFile(resolved.path, 'utf8'));
  } catch {
    return null;
  }
}

export function canonicalElasticSourceRevision(authoritative = {}) {
  const sourceRevision = text(authoritative?.machineryInventory?.sourceHead).toLowerCase();
  return SHA_40.test(sourceRevision) ? sourceRevision : '';
}

export async function publishCriticalBacklogProjection(projection, options = {}) {
  const normalized = options && typeof options === 'object' ? options : {};
  const paths = normalized.paths;
  const before = paths ? await readCurrentConveyorStatus(paths) : null;
  const result = await publishCriticalBacklogProjectionCore(projection, normalized);
  if (result?.ok !== true || !paths) return result;

  const supplemental = supplementalProjection(projection);
  const status = await readCurrentConveyorStatus(paths);
  if (!status) return Object.freeze({ ...result, ok: false, reason: 'CONVEYOR_STATUS_RELOAD_FAILED' });

  const statusWrite = await writeAtomicJson(
    paths.workspaceRoot,
    ['status', 'critical-backlog-conveyor-current.json'],
    Object.freeze({ ...status, ...supplemental }),
    { repoRoot: paths.repoRoot },
  );
  if (!statusWrite.ok) return Object.freeze({ ...result, ok: false, reason: statusWrite.reason, statusWrite });

  const supplementalChanged = supplementalSignature(before || {}) !== supplementalSignature(supplemental);
  let eventWrite = result.eventWrite;
  if (supplementalChanged && result.changed !== true) {
    const timestampUtc = normalized.now instanceof Date ? normalized.now.toISOString() : new Date().toISOString();
    const digest = createHash('sha256')
      .update(`${text(projection.decision)}:${supplementalSignature(supplemental)}`)
      .digest('hex')
      .slice(0, 20);
    const transitionEventId = `critical-backlog-${digest}`;
    const eventRecord = Object.freeze({
      ...createSharedWorkspaceEventRecord({
        eventId: transitionEventId,
        participantId: 'critical-backlog-conveyor',
        timestampUtc,
        eventKind: 'critical-backlog-state-changed',
        summary: `Critical backlog ${text(projection.decision)} parked/non-blocking mission set changed.`,
      }),
      decision: projection.decision,
      selectedItemId: text(projection.selectedItem?.itemId),
      activeMissionId: text(projection.activeMission?.missionId),
      activePhase: text(projection.activeMission?.currentPhase),
      ...supplemental,
    });
    eventWrite = await writeAtomicJson(
      paths.workspaceRoot,
      ['events', 'critical-backlog-conveyor', `${transitionEventId}.json`],
      eventRecord,
      { repoRoot: paths.repoRoot },
    );
    if (!eventWrite.ok) return Object.freeze({ ...result, ok: false, reason: eventWrite.reason, statusWrite, eventWrite });
  }

  return Object.freeze({
    ...result,
    changed: result.changed === true || supplementalChanged,
    reason: result.changed === true || supplementalChanged
      ? 'CONVEYOR_STATUS_AND_EVENT_PUBLISHED'
      : 'CONVEYOR_STATUS_REFRESHED',
    statusWrite,
    eventWrite,
  });
}

function missionById(admission = {}, missionId = '') {
  const wanted = text(missionId).toLowerCase();
  const inventory = [
    admission.selectedMission,
    ...(Array.isArray(admission.elasticMissions) ? admission.elasticMissions : []),
    ...(Array.isArray(admission.activeMissions) ? admission.activeMissions : []),
    ...(Array.isArray(admission.runnableMissions) ? admission.runnableMissions : []),
  ];
  return inventory.find((mission) => text(mission?.missionId).toLowerCase() === wanted) ?? null;
}

function admissionAfterPrHeadDispatch(admission = {}, prHeadLease = {}) {
  const handled = new Set(Array.isArray(prHeadLease.handledMissionIds) ? prHeadLease.handledMissionIds : []);
  const newlyOccupied = new Set(Array.isArray(prHeadLease.newlyOccupiedMissionIds) ? prHeadLease.newlyOccupiedMissionIds : []);
  const dispatchedByMission = new Map(
    (Array.isArray(prHeadLease.dispatched) ? prHeadLease.dispatched : [])
      .map((item) => [text(item?.missionId).toLowerCase(), item]),
  );
  const activeById = new Map(
    (Array.isArray(admission.activeMissions) ? admission.activeMissions : [])
      .map((mission) => [text(mission?.missionId).toLowerCase(), mission])
      .filter(([missionId]) => missionId),
  );
  for (const missionId of newlyOccupied) {
    const mission = activeById.get(missionId) ?? missionById(admission, missionId);
    if (!mission) continue;
    const dispatched = dispatchedByMission.get(missionId) ?? {};
    activeById.set(missionId, Object.freeze({
      ...mission,
      dispatch: Object.freeze({
        ...(mission.dispatch ?? {}),
        status: 'running',
        adapter: text(dispatched.adapter),
        workerId: text(dispatched.workerId),
        capacityReceiptId: text(dispatched.capacityReceiptId),
      }),
    }));
  }
  const selectedMissionId = text(admission?.selectedMission?.missionId).toLowerCase();
  const selectedRunning = text(activeById.get(selectedMissionId)?.dispatch?.status).toLowerCase() === 'running';
  return Object.freeze({
    ...admission,
    selectedMission: handled.has(selectedMissionId) && !selectedRunning
      ? null
      : admission.selectedMission,
    activeMissions: Object.freeze([...activeById.values()]),
    runnableMissions: Object.freeze(
      (Array.isArray(admission.runnableMissions) ? admission.runnableMissions : [])
        .filter((mission) => !handled.has(text(mission?.missionId).toLowerCase())),
    ),
  });
}

function capacityReceiptKey(value = {}) {
  const adapter = text(value?.adapter).toLowerCase();
  const receiptId = text(value?.receiptId ?? value?.selectedCapacityReceiptId ?? value?.capacityReceiptId);
  return adapter && receiptId ? `${adapter}:${receiptId}` : '';
}

export async function dispatchElasticGoalBuildsFromCanonicalMain(admission = {}, options = {}) {
  const normalized = options && typeof options === 'object' ? options : {};
  const env = normalized.env || process.env;
  const now = normalized.now instanceof Date ? normalized.now : new Date();
  const paths = normalized.paths || resolveCriticalBacklogRuntimePaths({ env });
  const readProgrammeProjection = normalized.testOnly === true && typeof normalized.readProgrammeProjection === 'function'
    ? normalized.readProgrammeProjection
    : readAuthoritativeProgrammeProjection;
  const authoritative = await readProgrammeProjection({
    env,
    nowUtc: now.toISOString(),
    root: paths.workspaceRoot,
    repoRoot: paths.repoRoot,
    orchestratorRoot: paths.orchestratorRoot,
    snapshotRoot: paths.snapshotRoot,
  });
  const sourceRevision = canonicalElasticSourceRevision(authoritative);
  const rawCapacityRouting = normalized.capacityRouting ?? (sourceRevision
    ? await (normalized.readCapacityRouting ?? readElasticMissionControllerCapacityRoutingInput)({
        root: paths.workspaceRoot,
        repoRoot: paths.repoRoot,
        nowUtc: now.toISOString(),
        sourceRevision,
        env,
      })
    : null);
  const capacityRouting = capacityRoutingWithBlockedAdapters(rawCapacityRouting, normalized.blockedAdapters);
  const dispatchPrHeadBuilds = normalized.dispatchPrHeadBuilds ?? dispatchElasticPrHeadBuildsFromCanonicalLease;
  const prHeadLease = await dispatchPrHeadBuilds(admission, {
    ...normalized,
    env,
    now,
    paths,
    sourceRevision,
    capacityRouting,
  });
  const adjustedAdmission = admissionAfterPrHeadDispatch(admission, prHeadLease);
  const consumedCapacity = new Set(
    (Array.isArray(prHeadLease?.dispatched) ? prHeadLease.dispatched : [])
      .map(capacityReceiptKey)
      .filter(Boolean),
  );
  const baseResolver = normalized.resolveCapacityCandidates ?? resolveElasticExternalCapacityCandidates;
  const resolveCapacityCandidates = (...args) => baseResolver(...args)
    .filter((candidate) => !consumedCapacity.has(capacityReceiptKey(candidate)));
  const prePr = await dispatchElasticGoalBuildsCore(adjustedAdmission, {
    ...normalized,
    env,
    now,
    paths,
    sourceRevision,
    capacityRouting,
    resolveCapacityCandidates,
  });
  const dispatched = Object.freeze([
    ...(Array.isArray(prHeadLease?.dispatched) ? prHeadLease.dispatched : []),
    ...(Array.isArray(prePr?.dispatched) ? prePr.dispatched : []),
  ]);
  const held = Object.freeze([
    ...(Array.isArray(prHeadLease?.held) ? prHeadLease.held : []),
    ...(Array.isArray(prePr?.held) ? prePr.held : []),
  ]);
  const combinedOk = prHeadLease?.ok !== false && prePr?.ok === true;
  return Object.freeze({
    ...prePr,
    ok: combinedOk,
    classification: !combinedOk
      ? 'ELASTIC_GOAL_BUILD_DISPATCH_PARTIAL_BLOCKED'
      : dispatched.length
        ? 'ELASTIC_GOAL_BUILD_DISPATCH_LIVE'
        : held.length
          ? 'ELASTIC_GOAL_BUILD_DISPATCH_HELD'
          : prePr?.classification,
    dispatchCount: dispatched.length,
    dispatched,
    held,
    prHeadLease,
    blockedLaneDoesNotStallFleet: held.length === 0 || dispatched.length > 0,
    resourceDisjointOneWriterProven: prePr?.resourceDisjointOneWriterProven !== false,
    mergeAuthority: false,
    runtimeMutationAuthority: false,
  });
}

export async function dispatchActiveCriticalMissionFromCanonicalMain(serviceResult = {}, options = {}) {
  const normalized = options && typeof options === 'object' ? options : {};
  const mission = serviceResult?.classification === 'WAIT_ACTIVE_MISSION'
    ? serviceResult?.projection?.activeMission
    : null;
  const currentPhase = text(mission?.currentPhase).toUpperCase();
  if (!mission || !ACTIVE_SOURCE_PHASES.has(currentPhase)) {
    return Object.freeze({
      ok: true,
      classification: 'CRITICAL_ACTIVE_MISSION_DISPATCH_NOT_REQUIRED',
      published: false,
      missionId: text(mission?.missionId),
      currentPhase,
      blockers: Object.freeze([]),
      mergeAuthority: false,
      runtimeMutationAuthority: false,
    });
  }
  if (text(mission?.dispatch?.status).toLowerCase() === 'running') {
    return Object.freeze({
      ok: true,
      classification: 'CRITICAL_ACTIVE_MISSION_ALREADY_RUNNING',
      published: false,
      missionId: text(mission.missionId),
      currentPhase,
      blockers: Object.freeze([]),
      mergeAuthority: false,
      runtimeMutationAuthority: false,
    });
  }

  const env = normalized.env || process.env;
  const now = normalized.now instanceof Date ? normalized.now : new Date();
  const paths = normalized.paths || resolveCriticalBacklogRuntimePaths({ env });
  const readProgrammeProjection = normalized.testOnly === true && typeof normalized.readProgrammeProjection === 'function'
    ? normalized.readProgrammeProjection
    : readAuthoritativeProgrammeProjection;
  const readCapacityRouting = normalized.readCapacityRouting ?? readElasticMissionControllerCapacityRoutingInput;
  const publishActiveMission = normalized.publishActiveMission ?? publishMissionWorkerAction;
  const authoritative = await readProgrammeProjection({
    env,
    nowUtc: now.toISOString(),
    root: paths.workspaceRoot,
    repoRoot: paths.repoRoot,
    orchestratorRoot: paths.orchestratorRoot,
    snapshotRoot: paths.snapshotRoot,
  });
  const sourceRevision = canonicalElasticSourceRevision(authoritative);
  if (!sourceRevision) {
    return Object.freeze({
      ok: false,
      classification: 'CRITICAL_ACTIVE_MISSION_SOURCE_REVISION_UNPROVEN',
      published: false,
      missionId: text(mission.missionId),
      currentPhase,
      sourceRevision: '',
      blockers: Object.freeze(['canonical-source-revision-unproven']),
      mergeAuthority: false,
      runtimeMutationAuthority: false,
    });
  }

  const rawCapacityRouting = await readCapacityRouting({
    root: paths.workspaceRoot,
    repoRoot: paths.repoRoot,
    nowUtc: now.toISOString(),
    sourceRevision,
    env,
  });
  const capacityRouting = capacityRoutingWithBlockedAdapters(rawCapacityRouting, normalized.blockedAdapters);
  if (!capacityRouting) {
    return Object.freeze({
      ok: false,
      classification: 'CRITICAL_ACTIVE_MISSION_CAPACITY_ROUTING_UNAVAILABLE',
      published: false,
      missionId: text(mission.missionId),
      currentPhase,
      sourceRevision,
      blockers: Object.freeze(['provider-independent-capacity-routing-unavailable']),
      mergeAuthority: false,
      runtimeMutationAuthority: false,
    });
  }

  let publication;
  try {
    publication = await publishActiveMission(mission, {
      ...normalized,
      env,
      now,
      root: paths.orchestratorRoot,
      snapshotRoot: paths.snapshotRoot,
      repoRoot: paths.repoRoot,
      sharedWorkspaceRoot: paths.workspaceRoot,
      sourceRevision,
      capacityRouting,
    });
  } catch (error) {
    publication = {
      published: false,
      reason: `publication-exception:${text(error?.message, 'unknown')}`,
      action: null,
    };
  }
  if (publication?.published === true) {
    return Object.freeze({
      ok: true,
      classification: 'CRITICAL_ACTIVE_MISSION_DISPATCH_LIVE',
      published: true,
      missionId: text(mission.missionId),
      currentPhase,
      sourceRevision,
      adapter: text(publication?.adapter || publication?.action?.adapter),
      capacityRoute: text(publication?.action?.capacityRoute),
      capacityReceiptId: text(publication?.action?.capacityReceiptId),
      blockers: Object.freeze([]),
      mergeAuthority: false,
      runtimeMutationAuthority: false,
    });
  }
  if (publication?.reason === 'agent-already-running') {
    return Object.freeze({
      ok: true,
      classification: 'CRITICAL_ACTIVE_MISSION_ALREADY_RUNNING',
      published: false,
      missionId: text(mission.missionId),
      currentPhase,
      sourceRevision,
      blockers: Object.freeze([]),
      mergeAuthority: false,
      runtimeMutationAuthority: false,
    });
  }
  const blockers = Array.isArray(publication?.action?.blockers) && publication.action.blockers.length
    ? publication.action.blockers.map((item) => text(item)).filter(Boolean)
    : [text(publication?.reason, 'active-mission-dispatch-not-published')];
  return Object.freeze({
    ok: false,
    classification: 'CRITICAL_ACTIVE_MISSION_DISPATCH_HELD',
    published: false,
    missionId: text(mission.missionId),
    currentPhase,
    sourceRevision,
    blockers: Object.freeze(blockers),
    mergeAuthority: false,
    runtimeMutationAuthority: false,
  });
}

export const dispatchElasticGoalBuilds = dispatchElasticGoalBuildsCore;

export {
  CRITICAL_BACKLOG_CONVEYOR_SERVICE_SCHEMA,
  ELASTIC_GOAL_BUILD_IGNITION_SCHEMA,
  resolveCriticalBacklogRuntimePaths,
};

function decorateSelfHostingProjection(projection = {}, nonBlockingPersistedMissionIds = []) {
  return Object.freeze({
    ...projection,
    nonBlockingMissionAcceptances: SELF_HOSTING_NON_BLOCKING_MISSION_ACCEPTANCES,
    nonBlockingPersistedMissionIds: Object.freeze([...new Set(nonBlockingPersistedMissionIds)].sort()),
  });
}

export async function ensureCriticalBacklogMission(options = {}) {
  const normalized = options && typeof options === 'object' ? options : {};
  const env = normalized.env || process.env;
  const now = normalized.now instanceof Date ? normalized.now : new Date();
  const paths = normalized.paths || resolveCriticalBacklogRuntimePaths({ env });
  const backlog = normalized.backlog ?? SELF_HOSTING_CRITICAL_BACKLOG;
  const sourceListMissions = normalized.listMissions ?? listMissionRecords;
  const appendEvent = normalized.appendMissionEvent ?? appendMissionEvent;
  const selfHostingPolicyActive = backlog === SELF_HOSTING_CRITICAL_BACKLOG;
  let observedNonBlockingPersistedMissionIds = [];
  const listMissions = async (...args) => {
    const records = await sourceListMissions(...args);
    if (!selfHostingPolicyActive) return records;
    const projection = projectSelfHostingCriticalMissionRecords(records);
    observedNonBlockingPersistedMissionIds = [...new Set([
      ...observedNonBlockingPersistedMissionIds,
      ...projection.nonBlockingPersistedMissionIds,
    ])].sort();
    return projection.schedulableMissionRecords;
  };
  const decorateProjection = (projection) => selfHostingPolicyActive
    ? decorateSelfHostingProjection(projection, observedNonBlockingPersistedMissionIds)
    : projection;
  const publishProjectionDelegate = normalized.publishProjection ?? publishCriticalBacklogProjection;
  const publishProjection = (projection, publishOptions) => publishProjectionDelegate(
    decorateProjection(projection),
    publishOptions,
  );

  // Only the existing local discovery sweep performs this bounded migration.
  // Disallow caller-selected roots, alternate backlogs or injected stores.
  if (normalized.admissionOwner === 'battle-bridge-goal-discovery'
      && normalized.allowLegacyMissionCreation === false && selfHostingPolicyActive
      && !normalized.paths && !normalized.env && !normalized.listMissions && !normalized.appendMissionEvent) {
    const existing = await listMissions({root:paths.orchestratorRoot});
    const conflict = await findManualLegacyWorktreeRecoveryV1(existing, paths.snapshotRoot);
    if (conflict) {
      const git = (...args) => {
        const result = defaultGitCommand('git',args,{cwd:paths.repoRoot});
        return result.status === 0 ? text(result.stdout) : '';
      };
      const expectedHead = git('rev-parse','HEAD');
      if (!SHA_40.test(expectedHead) || git('branch','--show-current') !== 'main'
          || expectedHead !== git('rev-parse','refs/remotes/origin/main'))
        throw new Error('MANUAL_WORKTREE_MAIN_UNPROVEN');
      const repaired = await recoverManualLegacyWorktree(conflict.missionId,{paths, env, expectedHead});
      if (!repaired?.ok) throw new Error(repaired?.reason || 'MANUAL_WORKTREE_REPAIR_UNKNOWN');
    }
  }

  const orphanRecovery = await recoverOrphanedLegacyCriticalMission({
    backlog,
    env,
    now,
    paths,
    listMissions,
    appendEvent,
    staleAfterMs: normalized.orphanedMissionAfterMs,
    readWorkerHeartbeat: normalized.readWorkerHeartbeat,
    readMutationLease: normalized.readMutationLease,
  });
  if (orphanRecovery?.ok === false) {
    return Object.freeze({
      schemaVersion: CRITICAL_BACKLOG_CONVEYOR_SERVICE_SCHEMA,
      ok: false,
      classification: orphanRecovery.classification,
      orphanRecovery,
      arbitraryShellAllowed: false,
      destructiveGitAllowed: false,
      duplicateActiveMissionAllowed: false,
      mergeAuthority: false,
      finalVerdict: 'CRITICAL_BACKLOG_CONVEYOR_SERVICE_BLOCKED',
    });
  }

  const retryAdmission = await retrySafelyBlockedAgentFailure({
    backlog,
    env,
    now,
    paths,
    listMissions,
    appendEvent,
    blockedAdapters: normalized.blockedAdapters,
  });
  if (retryAdmission?.ok === false) {
    return Object.freeze({
      schemaVersion: CRITICAL_BACKLOG_CONVEYOR_SERVICE_SCHEMA,
      ok: false,
      classification: retryAdmission.classification,
      orphanRecovery,
      retryAdmission,
      arbitraryShellAllowed: false,
      destructiveGitAllowed: false,
      duplicateActiveMissionAllowed: false,
      mergeAuthority: false,
      finalVerdict: 'CRITICAL_BACKLOG_CONVEYOR_SERVICE_BLOCKED',
    });
  }

  let parking;
  try {
    parking = await parkSafelyBlockedCriticalMission({ backlog, env, now, paths, listMissions, appendEvent });
  } catch (error) {
    if (error?.code !== MISSION_STATE_LOCK_BUSY
        || !/^[a-z0-9][a-z0-9._-]{2,127}$/.test(error?.missionId || '')) throw error;
    // Parking is mission-local housekeeping. Retain its exact failed state,
    // lock and claim; ordinary authority still decides unrelated admission.
    parking = Object.freeze({
      ok: true,
      classification: 'BLOCKED_MISSION_PARKING_LOCK_BUSY',
      blocker: MISSION_STATE_LOCK_BUSY,
      missionId: error.missionId,
      parked: false,
      stateTransitionDeferred: true,
    });
  }
  if (parking?.ok === false) {
    return Object.freeze({
      schemaVersion: CRITICAL_BACKLOG_CONVEYOR_SERVICE_SCHEMA,
      ok: false,
      classification: parking.classification,
      parking,
      arbitraryShellAllowed: false,
      destructiveGitAllowed: false,
      duplicateActiveMissionAllowed: false,
      mergeAuthority: false,
      finalVerdict: 'CRITICAL_BACKLOG_CONVEYOR_SERVICE_BLOCKED',
    });
  }

  const reentry = await readmitReentryReadyCriticalMission({ backlog, env, now, paths, listMissions, appendEvent });
  if (reentry?.ok === false) {
    return Object.freeze({
      schemaVersion: CRITICAL_BACKLOG_CONVEYOR_SERVICE_SCHEMA,
      ok: false,
      classification: reentry.classification,
      parking,
      reentry,
      arbitraryShellAllowed: false,
      destructiveGitAllowed: false,
      duplicateActiveMissionAllowed: false,
      mergeAuthority: false,
      finalVerdict: 'CRITICAL_BACKLOG_CONVEYOR_SERVICE_BLOCKED',
    });
  }
  const sourceReadCapacityRouting = normalized.readCapacityRouting ?? readElasticMissionControllerCapacityRoutingInput;
  const readCapacityRouting = async (routingOptions) => capacityRoutingWithBlockedAdapters(
    await sourceReadCapacityRouting(routingOptions),
    normalized.blockedAdapters,
  );
  const result = await ensureCriticalBacklogMissionCore({
    ...normalized,
    env,
    now,
    paths,
    backlog,
    listMissions,
    publishProjection,
    readCapacityRouting,
    dispatchElasticBuilds: normalized.dispatchElasticBuilds ?? ((admission, routing) =>
      dispatchElasticGoalBuildsFromCanonicalMain(admission, {
        ...routing,
        nativeProgrammeConstructionHost: normalized.nativeProgrammeConstructionHost,
      })),
  });
  const projectedResult = selfHostingPolicyActive && result?.projection
    ? Object.freeze({ ...result, projection: decorateProjection(result.projection) })
    : result;
  if (projectedResult?.ok !== true) return Object.freeze({ ...projectedResult, orphanRecovery, retryAdmission, parking, reentry });
  const dispatchActiveCriticalMission = normalized.dispatchActiveCriticalMission ?? dispatchActiveCriticalMissionFromCanonicalMain;
  const activeMissionIgnition = await dispatchActiveCriticalMission(projectedResult, normalized);
  if (activeMissionIgnition?.ok === false) {
    return Object.freeze({
      ...projectedResult,
      ok: false,
      orphanRecovery,
      retryAdmission,
      parking,
      reentry,
      activeMissionIgnition,
      finalVerdict: 'CRITICAL_BACKLOG_CONVEYOR_SERVICE_BLOCKED',
    });
  }
  const completed = Object.freeze({ ...projectedResult, orphanRecovery, retryAdmission, parking, reentry, activeMissionIgnition });
  const executiveIngressAcceptance = projectExecutiveIngressAcceptance(normalized, completed);
  if (!executiveIngressAcceptance) return completed;
  if (executiveIngressAcceptance.accepted !== true) {
    return Object.freeze({
      ...completed,
      ok: false,
      classification: executiveIngressAcceptance.classification,
      executiveIngressAcceptance,
      finalVerdict: 'CRITICAL_BACKLOG_CONVEYOR_SERVICE_BLOCKED',
    });
  }
  return Object.freeze({ ...completed, executiveIngressAcceptance });
}
