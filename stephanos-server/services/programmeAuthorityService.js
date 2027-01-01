import { missionWorkerActionGrantsMatchV1 } from '../../shared/agents/missionOrchestratorWorker.mjs';
import { execFile } from 'node:child_process';
import { projectPrimaryOwnerCommentReadRequirementV1, goalEstateCoversPrimaryOwnerCommentReadV1, projectRequestedPrimaryOwnerEvidenceV1 } from '../../shared/agents/goalAdmissionRequiredTestsV1.mjs';
import { createHash } from 'node:crypto';
import { assertOriginalSourceAttemptNotFenced } from './originalSourceAttemptFenceService.js';
import { readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual, promisify } from 'node:util';
import { createBoundedParallelConstructionAuthority } from '../../shared/agents/boundedParallelConstructionLanesV1.mjs';
import { fixedBackendExecutable } from './fixedBackendExecutable.js';

import {
  AUTHORITATIVE_PROGRAMME_PROJECTION_SCHEMA,
  PROGRAMME_CONTROLLER_HEARTBEAT_STATUS_ID,
  PROGRAMME_STALL_MONITOR_HANDLER_ID,
  MAX_PROGRAMME_PROGRESS_FUTURE_SKEW_MS,
  SOURCE_MUTATION_LEASE_STATUS_ID,
  TERMINAL_LANE_FINALIZATION_SCHEMA,
  buildAuthoritativeProgrammeProjection,
  buildCanonicalImplementationLaneProjection,
  projectElasticMissionPhaseBindingV1,
  buildProgrammeStallMonitorDefinition,
  buildSchedulerGoalsFromProgrammeSources,
  buildTerminalLaneFinalizationPlan,
  createProgrammeControllerHeartbeat,
  createProgrammeStallMonitorHandler,
  createSourceMutationLeaseRecord,
  createSourceMutationLeaseReleaseRecord,
  createTerminalLaneEvidenceId,
  createTerminalLaneEvidenceRecords,
  projectProgrammeControllerHeartbeat,
  renewSourceMutationLeaseRecord,
  validateSourceMutationLease,
  validateSourceMutationLeaseReleaseRecord,
} from '../../shared/agents/programmeAuthorityV1.mjs';
import {
  DEFAULT_STALE_AFTER_MS,
  SHARED_WORKSPACE_RECORD_KINDS,
  createSharedWorkspaceStatusRecord,
  ensureSharedWorkspaceLayout,
  resolveSharedWorkspacePath,
  renameAtomicJsonWithRetry,
  validateSharedWorkspaceRecord,
  validateSharedWorkspaceWriteAncestors,
  writeAtomicJson,
} from '../../shared/agents/sharedAgentWorkspaceStore.mjs';
import { readSharedWorkspaceDashboardFeed } from '../../shared/agents/shared-workspace-dashboard-feed.mjs';
import { validateSeedGrowthWorkV1 } from '../../shared/runtime/seedGrowthWorkV1.mjs';
import {
  appendExecutionReceipt,
  readExecutionReceiptHistory,
  createExecutionReceipt,
  acquireSharedWorkspaceOperationLock,
  canonicalSourceClaimFenceDescriptorV1,
  readCurrentExecutionReceipt,
} from '../../shared/agents/executionReceiptV1.mjs';
import { buildCriticalBacklogProjection } from '../../shared/agents/criticalBacklogConveyor.mjs';
import {
  SELF_HOSTING_CRITICAL_BACKLOG,
  projectSelfHostingCriticalMissionRecords,
} from '../../shared/agents/criticalBacklogGoalBuildingBootstrapV1.mjs';
import { buildStephanosCapabilityRegistryProjection } from '../../shared/agents/stephanosCapabilityRegistry.mjs';
import { buildMissionScheduler } from '../../shared/runtime/missionScheduler.mjs';
import {
  executePlannedGoalClosure,
  planCanonicalGoalClosure,
} from '../../shared/agents/goalClosureConsumerV1.mjs';
import {
  closeGithubGoalIssue,
  fetchGithubGoalIssues,
  fetchGithubPrEvidence,
  readGithubGoalIssue,
  resolveGithubTokenConfig,
} from './githubPrEvidenceService.js';
import { listMissionRecords } from './missionOrchestratorStore.js';
import { validateExistingSharedWorkspaceRuntimeConfig } from '../../shared/agents/sharedWorkspaceRuntimeConfig.mjs';
import {
  projectMissionWorkerHeartbeat,
  resolveCanonicalMissionWorkerPaths,
} from '../../scripts/mission-orchestrator-worker-heartbeat.mjs';
import { validateBuildLaneCapacityReceipt } from '../../shared/agents/missionControllerCapacityRouterV1.mjs';
import {
  LOGICAL_GOAL_CONTROLLER_FABRIC_FILE,
  LOGICAL_GOAL_CONTROLLER_FABRIC_SCHEMA,
  projectLogicalGoalControllerFabric,
} from '../../shared/agents/logicalGoalControllerFabricV1.mjs';
import { getSharedWorkspaceSpecializedStatusRecord } from '../../shared/agents/sharedWorkspaceSpecializedStatusRegistryV1.mjs';

import { projectGoalAdmissionRequiredTestsV1 } from '../../shared/agents/goalAdmissionRequiredTestsV1.mjs';

export const PROGRAMME_AUTHORITY_SERVICE_SCHEMA = 'stephanos.programme-authority-service.v1';
export const SOURCE_MUTATION_LEASE_FILE = `${SOURCE_MUTATION_LEASE_STATUS_ID}.json`;
export const PROGRAMME_CONTROLLER_HEARTBEAT_FILE = `${PROGRAMME_CONTROLLER_HEARTBEAT_STATUS_ID}.json`;
const EXPLICIT_TIMEZONE = /(?:Z|[+-]\d{2}:\d{2})$/i;
const SHA_40 = /^[0-9a-f]{40}$/i;
const execFileAsync = promisify(execFile);
const AFFIRMATIVE_PROOF_STATUSES = new Set([
  'COMPLETE',
  'COMPLETED',
  'MERGED',
  'PASS',
  'PASSED',
  'PROVED',
  'SUCCEEDED',
  'SUCCESS',
  'VERIFIED',
]);

function text(value, fallback = '') {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized || fallback;
}

function hasOwn(value, key) {
  return Boolean(value && Object.prototype.hasOwnProperty.call(value, key));
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

function safeNow(value) {
  const normalized = text(value);
  return EXPLICIT_TIMEZONE.test(normalized) && Number.isFinite(Date.parse(normalized))
    ? new Date(Date.parse(normalized)).toISOString()
    : '';
}

function parseRepository(value) {
  const match = /^([a-z0-9_.-]+)\/([a-z0-9_.-]+)$/i.exec(text(value));
  return match ? { owner: match[1], repo: match[2] } : null;
}

function positiveInteger(value) {
  const normalized = typeof value === 'number' ? String(value) : text(value).replace(/^#/, '');
  if (!/^[1-9]\d*$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function requestedLaneSelector(options = {}) {
  const requested = [
    options.targetLaneId,
    options.targetRepository,
    options.targetIssueNumber,
    options.targetPrNumber,
  ].some((value) => value !== undefined && value !== null && value !== '');
  const selector = {
    requested,
    laneId: text(options.targetLaneId),
    repository: text(options.targetRepository),
    issueNumber: positiveInteger(options.targetIssueNumber),
    prNumber: positiveInteger(options.targetPrNumber),
  };
  const complete = Boolean(
    selector.laneId
    && /^[a-z0-9][a-z0-9._:-]{0,79}$/i.test(selector.laneId)
    && parseRepository(selector.repository)
    && selector.issueNumber
    && selector.prNumber,
  );
  return Object.freeze({ ...selector, complete });
}

function dependencies(options = {}) {
  if (options.dependencies && options.testOnly !== true) {
    throw new TypeError('dependency overrides are test-only');
  }
  return {
    validateWorkspaceConfig: validateExistingSharedWorkspaceRuntimeConfig,
    readWorkspaceFeed: readSharedWorkspaceDashboardFeed,
    fetchGithubGoalIssues,
    fetchGithubPrEvidence,
    readGithubGoalIssue,
    closeGithubGoalIssue,
    resolveGithubTokenConfig,
    readCurrentExecutionReceipt,
    listMissionRecords,
    buildMissionScheduler,
    buildCriticalBacklogProjection,
    buildCapabilityRegistry: buildStephanosCapabilityRegistryProjection,
    acquireSharedWorkspaceOperationLock,
    readFile,
    writeFile,
    unlink,
    writeAtomicJson,
    readRepositoryHead: ({ repositoryRoot }) => readCanonicalRepositoryHead({
      repositoryRoot,
      execFileImpl: options.testOnly === true && options.execFile
        ? options.execFile
        : execFileAsync,
    }),
    proveCommitAncestor: ({ repositoryRoot, ancestor, descendant }) => proveCanonicalCommitAncestor({
      repositoryRoot,
      ancestor,
      descendant,
      execFileImpl: options.testOnly === true && options.execFile
        ? options.execFile
        : execFileAsync,
    }),
    ...(options.dependencies ?? {}),
  };
}

export const GITHUB_GOAL_MIRROR_SCHEMA = 'stephanos.github-goal-mirror.v1';
export const GITHUB_GOAL_MIRROR_RECONCILIATION_SCHEMA = 'stephanos.github-goal-mirror-reconciliation.v1';
export const GITHUB_GOAL_MIRROR_RECONCILIATION_STATUS_ID = 'github-goal-mirror-reconciliation';
export const GITHUB_GOAL_MIRROR_RECONCILIATION_FILE = `${GITHUB_GOAL_MIRROR_RECONCILIATION_STATUS_ID}.json`;
export const GITHUB_GOAL_MIRROR_RECONCILIATION_LOCK_FILE = 'github-goal-mirror-reconciliation.lock';
export const DEFAULT_GITHUB_GOAL_MIRROR_MAX_OUTAGE_MS = 24 * 60 * 60 * 1000;
export const MAX_GITHUB_GOAL_MIRROR_OUTAGE_MS = 24 * 60 * 60 * 1000;
const CANONICAL_GOAL_REPOSITORY = 'Cheekyfellastef/stephan-os';
export const GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_SCHEMA = 'stephanos.github-goal-estate-shared-snapshot.v1';
export const GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_TTL_MS = 5 * 60 * 1000;
export const GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_MAX_STALE_MS = 15 * 60 * 1000;
const GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_FILE = 'github-goal-estate-shared-snapshot.json';
const GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_LOCK_FILE = 'github-goal-estate-shared-snapshot.lock';
const GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_LOCK_STALE_MS = 30 * 1000;
const GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_PROOF_SOURCES = new Set([
  'OWNER_AUTHENTICATED_GOAL_LABEL_EVENT',
  'OWNER_AUTHENTICATED_COMMENT',
  'PRIOR_MIRROR_ADMISSION_REVALIDATED',
]);

async function writeLogicalGoalControllerFabricSpecializedStatus(options = {}, fabric = null) {
  if (fabric?.schemaVersion !== LOGICAL_GOAL_CONTROLLER_FABRIC_SCHEMA
    || fabric?.valid !== true
    || !Array.isArray(fabric?.controllers)) {
    return Object.freeze({ ok: false, reason: 'LOGICAL_GOAL_CONTROLLER_FABRIC_INVALID' });
  }
  const registration = getSharedWorkspaceSpecializedStatusRecord(LOGICAL_GOAL_CONTROLLER_FABRIC_FILE);
  if (!registration?.schemaIds?.includes(LOGICAL_GOAL_CONTROLLER_FABRIC_SCHEMA)) {
    return Object.freeze({ ok: false, reason: 'LOGICAL_GOAL_CONTROLLER_FABRIC_NOT_REGISTERED' });
  }
  const layout = await ensureSharedWorkspaceLayout({ root: options.root, repoRoot: options.repoRoot });
  if (!layout.ok) return Object.freeze({ ok: false, reason: layout.reason || 'LOGICAL_GOAL_CONTROLLER_FABRIC_WORKSPACE_UNAVAILABLE' });
  const resolved = resolveSharedWorkspacePath({
    root: layout.root,
    repoRoot: options.repoRoot,
    segments: ['status', LOGICAL_GOAL_CONTROLLER_FABRIC_FILE],
  });
  if (!resolved.ok) return Object.freeze({ ok: false, reason: resolved.reason || 'LOGICAL_GOAL_CONTROLLER_FABRIC_PATH_BLOCKED' });
  const ancestors = await validateSharedWorkspaceWriteAncestors(resolved);
  if (!ancestors.ok) return Object.freeze({ ok: false, reason: ancestors.reason || 'LOGICAL_GOAL_CONTROLLER_FABRIC_ANCESTOR_BLOCKED' });

  const payload = `${JSON.stringify(fabric, null, 2)}\n`;
  const tempPath = `${resolved.path}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(tempPath, payload, { flag: 'wx', mode: 0o600 });
    const publicationAncestors = await validateSharedWorkspaceWriteAncestors(resolved);
    if (!publicationAncestors.ok) {
      try { await unlink(tempPath); } catch {}
      return Object.freeze({ ok: false, reason: publicationAncestors.reason || 'LOGICAL_GOAL_CONTROLLER_FABRIC_ANCESTOR_BLOCKED' });
    }
    await renameAtomicJsonWithRetry(tempPath, resolved.path);
    return Object.freeze({
      ok: true,
      reason: 'LOGICAL_GOAL_CONTROLLER_FABRIC_PUBLISHED',
      path: resolved.path,
      bytes: Buffer.byteLength(payload),
    });
  } catch (error) {
    const atomicErrorCode = text(error?.code || error?.message || 'UNKNOWN').slice(0, 120);
    if (['EPERM', 'EACCES', 'EBUSY'].includes(atomicErrorCode)) {
      try {
        const fallbackAncestors = await validateSharedWorkspaceWriteAncestors(resolved);
        if (!fallbackAncestors.ok) throw new Error(fallbackAncestors.reason || 'LOGICAL_GOAL_CONTROLLER_FABRIC_ANCESTOR_BLOCKED');
        await writeFile(resolved.path, payload, { flag: 'w', mode: 0o600, flush: true });
        const verifiedPayload = await readFile(resolved.path, 'utf8');
        if (verifiedPayload !== payload) throw new Error('LOGICAL_GOAL_CONTROLLER_FABRIC_DIRECT_REWRITE_VERIFY_FAILED');
        try { await unlink(tempPath); } catch {}
        return Object.freeze({
          ok: true,
          reason: 'LOGICAL_GOAL_CONTROLLER_FABRIC_PUBLISHED_DIRECT_REWRITE',
          path: resolved.path,
          bytes: Buffer.byteLength(payload),
          publicationMode: 'direct-rewrite-after-atomic-lock',
          atomicRenameErrorCode: atomicErrorCode,
        });
      } catch (fallbackError) {
        try { await unlink(tempPath); } catch {}
        return Object.freeze({
          ok: false,
          reason: 'LOGICAL_GOAL_CONTROLLER_FABRIC_PUBLICATION_FAILED',
          errorCode: text(fallbackError?.code || fallbackError?.message || atomicErrorCode).slice(0, 120),
        });
      }
    }
    try { await unlink(tempPath); } catch {}
    return Object.freeze({
      ok: false,
      reason: 'LOGICAL_GOAL_CONTROLLER_FABRIC_PUBLICATION_FAILED',
      errorCode: atomicErrorCode,
    });
  }
}

function validGithubGoalEstateSnapshotIssue(issue = {}) {
  const issueNumber = positiveInteger(issue?.issueNumber);
  const repository = text(issue?.repository);
  const admission = issue?.admission && typeof issue.admission === 'object' && !Array.isArray(issue.admission)
    ? issue.admission
    : null;
  const proofSource = text(issue?.admissionProofSource);
  const admissionState = text(issue?.admissionState);
  const contained = admissionState === 'OPERATOR_CONTAINED';
  const resourceIds = Array.isArray(admission?.resourceIds) ? admission.resourceIds.map((value) => text(value)) : null;
  const resourcePrefix = `repo:${CANONICAL_GOAL_REPOSITORY.toLowerCase()}:path:`;

  if (!issueNumber || repository !== CANONICAL_GOAL_REPOSITORY || text(issue?.state).toLowerCase() !== 'open') return false;
  if (!text(issue?.title) || !Array.isArray(issue?.labels) || !issue.labels.map((label) => text(label).toLowerCase()).includes('goal')) return false;
  if (!safeNow(issue?.retrievedAt) || !GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_PROOF_SOURCES.has(proofSource)) return false;
  if (!['ADMISSION_PROVEN', 'OPERATOR_CONTAINED'].includes(admissionState)) return false;
  if (issue?.schedulerEligible !== !contained) return false;
  if (contained && issue?.operatorLaneContainment?.active !== true) return false;
  if (!contained && issue?.operatorLaneContainment?.active === true) return false;
  if ((proofSource === 'OWNER_AUTHENTICATED_GOAL_LABEL_EVENT' || proofSource === 'PRIOR_MIRROR_ADMISSION_REVALIDATED')
    && (text(issue?.creatorLogin).toLowerCase() !== 'cheekyfellastef' || text(issue?.authorAssociation).toUpperCase() !== 'OWNER')) return false;

  if (!admission
    || admission.schemaVersion !== 'stephanos.github-goal-admission.v1'
    || positiveInteger(admission.issueNumber) !== issueNumber
    || text(admission.repository) !== CANONICAL_GOAL_REPOSITORY
    || text(admission.state).toUpperCase() !== 'READY'
    || text(admission.route).toUpperCase() !== 'OPENCLAW_LOCAL'
    || !Array.isArray(admission.prerequisites)
    || admission.prerequisites.length !== 0
    || admission.sourceImplementationAllowed !== true
    || admission.mergeAuthority !== false
    || admission.deploymentAuthority !== false
    || admission.runtimeMutationAuthority !== false
    || admission.arbitraryShellAllowed !== false
    || resourceIds === null
    || resourceIds.some((value) => !value || value.includes('..') || !value.toLowerCase().startsWith(resourcePrefix))
    || new Set(resourceIds).size !== resourceIds.length
    || !projectGoalAdmissionRequiredTestsV1(admission.requiredTests).valid) return false;

  return true;
}

async function resolveProgrammeGithubAuth(options, deps) {
  const authOptions = {};
  if (Object.prototype.hasOwnProperty.call(options, 'env')) authOptions.env = options.env;
  if (typeof options.ghTokenProvider === 'function') authOptions.ghTokenProvider = options.ghTokenProvider;
  if (typeof options.execFile === 'function') authOptions.execFile = options.execFile;
  return deps.resolveGithubTokenConfig(authOptions);
}

function githubGoalEstateSharedSnapshotPaths(options = {}) {
  const root = text(options.root);
  const repoRoot = text(options.repoRoot);
  if (!root) return null;
  const snapshot = resolveSharedWorkspacePath({
    root,
    repoRoot,
    segments: ['status', GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_FILE],
  });
  const lock = resolveSharedWorkspacePath({
    root,
    repoRoot,
    segments: ['status', GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_LOCK_FILE],
  });
  return snapshot.ok && lock.ok ? { snapshotPath: snapshot.path, lockPath: lock.path } : null;
}

export async function readGithubGoalEstateSharedSnapshot(options = {}) {
  const paths = githubGoalEstateSharedSnapshotPaths(options);
  if (!paths) return null;
  let document;
  try {
    document = JSON.parse(await readFile(paths.snapshotPath, 'utf8'));
  } catch {
    return null;
  }
  if (
    document?.schemaVersion !== GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_SCHEMA
    || text(document?.repository).toLowerCase() !== CANONICAL_GOAL_REPOSITORY.toLowerCase()
    || !document?.goalEstateRead?.ok
    || !Array.isArray(document?.goalEstateRead?.issues)
    || document.goalEstateRead.issues.some((issue) => !validGithubGoalEstateSnapshotIssue(issue))
  ) return null;
  const cachedAtUtc = safeNow(document.cachedAtUtc);
  const nowUtc = safeNow(options.nowUtc) || new Date().toISOString();
  const ageMs = cachedAtUtc ? Date.parse(nowUtc) - Date.parse(cachedAtUtc) : Number.POSITIVE_INFINITY;
  const requirement = projectPrimaryOwnerCommentReadRequirementV1(options.requiredPrimaryOwnerCommentIssueNumbers);
  if (!goalEstateCoversPrimaryOwnerCommentReadV1(document.goalEstateRead, requirement, nowUtc)) return null;
  const maxAgeMs = options.allowStale === true
    ? GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_MAX_STALE_MS
    : GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_TTL_MS;
  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > maxAgeMs) return null;
  return Object.freeze({
    ...document.goalEstateRead,
    reason: ageMs <= GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_TTL_MS
      ? 'GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT'
      : 'GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_STALE',
    sharedSnapshot: true,
    snapshotAgeMs: ageMs,
  });
}

export async function writeGithubGoalEstateSharedSnapshot(options = {}, goalEstateRead = null) {
  if (!goalEstateRead?.ok || !Array.isArray(goalEstateRead.issues)) return false;
  const layout = await ensureSharedWorkspaceLayout({ root: options.root, repoRoot: options.repoRoot });
  if (!layout.ok) return false;
  const paths = githubGoalEstateSharedSnapshotPaths({ ...options, root: layout.root });
  if (!paths) return false;
  const snapshotResolved = resolveSharedWorkspacePath({ root: layout.root, repoRoot: options.repoRoot, segments: ['status', GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_FILE] });
  const ancestors = await validateSharedWorkspaceWriteAncestors(snapshotResolved);
  if (!ancestors.ok) return false;
  const cachedAtUtc = safeNow(options.nowUtc) || new Date().toISOString();
  const payload = {
    schemaVersion: GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_SCHEMA,
    repository: CANONICAL_GOAL_REPOSITORY,
    cachedAtUtc,
    goalEstateRead,
  };
  const tempPath = `${paths.snapshotPath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(tempPath, `${JSON.stringify(payload, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    await rename(tempPath, paths.snapshotPath);
    return true;
  } catch {
    try { await unlink(tempPath); } catch {}
    return false;
  }
}

async function acquireGithubGoalEstateSharedRefreshLock(options = {}) {
  const layout = await ensureSharedWorkspaceLayout({ root: options.root, repoRoot: options.repoRoot });
  if (!layout.ok) return '';
  const paths = githubGoalEstateSharedSnapshotPaths({ ...options, root: layout.root });
  if (!paths) return '';
  const lockResolved = resolveSharedWorkspacePath({ root: layout.root, repoRoot: options.repoRoot, segments: ['status', GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_LOCK_FILE] });
  const ancestors = await validateSharedWorkspaceWriteAncestors(lockResolved);
  if (!ancestors.ok) return '';
  const attempt = async () => {
    await writeFile(paths.lockPath, JSON.stringify({ pid: process.pid, acquiredAtUtc: new Date().toISOString() }), { flag: 'wx', mode: 0o600 });
    return paths.lockPath;
  };
  try {
    return await attempt();
  } catch (error) {
    if (error?.code !== 'EEXIST') return '';
  }
  try {
    const metadata = await stat(paths.lockPath);
    if (Date.now() - metadata.mtimeMs <= GITHUB_GOAL_ESTATE_SHARED_SNAPSHOT_LOCK_STALE_MS) return '';
    await unlink(paths.lockPath);
    return await attempt();
  } catch {
    return '';
  }
}

async function observeGithubGoalEstate(options, deps, nowUtc, authOverride) {
  const sharedSnapshotEnabled = options.sharedGoalEstateSnapshot !== false && options.testOnly !== true;
  let refreshLockPath = '';
  if (sharedSnapshotEnabled) {
    const freshSnapshot = await readGithubGoalEstateSharedSnapshot({ ...options, nowUtc });
    if (freshSnapshot) return freshSnapshot;
    refreshLockPath = await acquireGithubGoalEstateSharedRefreshLock(options);
    if (!refreshLockPath) {
      const staleSnapshot = await readGithubGoalEstateSharedSnapshot({ ...options, nowUtc, allowStale: true });
      return staleSnapshot || Object.freeze({
        ok: false,
        reason: 'GITHUB_GOAL_ESTATE_SHARED_REFRESH_IN_PROGRESS',
        issues: [],
      });
    }
  }
  try {
    const repository = parseRepository(CANONICAL_GOAL_REPOSITORY);
    const auth = authOverride === undefined
      ? await resolveProgrammeGithubAuth(options, deps)
      : authOverride;
    if (!auth.configured) {
      const staleSnapshot = sharedSnapshotEnabled
        ? await readGithubGoalEstateSharedSnapshot({ ...options, nowUtc, allowStale: true })
        : null;
      return staleSnapshot || Object.freeze({ ok: false, reason: 'GITHUB_GOAL_ESTATE_AUTH_UNAVAILABLE', issues: [] });
    }
    const observation = await deps.fetchGithubGoalIssues({
      owner: repository.owner,
      repo: repository.repo,
      auth,
      ghTokenProvider: options.ghTokenProvider,
      fetchImpl: options.testOnly === true ? options.fetchImpl : undefined,
      priorGoalRecords: Array.isArray(options.priorGoalRecords) ? options.priorGoalRecords : [],
      requiredPrimaryOwnerCommentIssueNumbers: options.requiredPrimaryOwnerCommentIssueNumbers,
    });
    if (observation?.status !== 'fetched' || !Array.isArray(observation.issues)) {
      const staleSnapshot = sharedSnapshotEnabled
        ? await readGithubGoalEstateSharedSnapshot({ ...options, nowUtc, allowStale: true })
        : null;
      return staleSnapshot || Object.freeze({ ok: false, reason: 'GITHUB_GOAL_ESTATE_READ_FAILED', issues: [] });
    }
    const result = Object.freeze({
      ok: true,
      reason: 'GITHUB_GOAL_ESTATE_FETCHED',
      ...(observation.primaryOwnerCommentRequestIssueNumbers ? { primaryOwnerCommentRequestIssueNumbers: observation.primaryOwnerCommentRequestIssueNumbers } : {}),
      issues: observation.issues,
      discoveredIssues: Array.isArray(observation.discoveredIssues) ? observation.discoveredIssues : observation.issues,
      retrievedAt: safeNow(observation.retrievedAt) || nowUtc,
    });
    if (sharedSnapshotEnabled) {
      await writeGithubGoalEstateSharedSnapshot({ ...options, nowUtc }, result);
    }
    return result;
  } catch {
    const staleSnapshot = sharedSnapshotEnabled
      ? await readGithubGoalEstateSharedSnapshot({ ...options, nowUtc, allowStale: true })
      : null;
    return staleSnapshot || Object.freeze({ ok: false, reason: 'GITHUB_GOAL_ESTATE_READ_FAILED', issues: [] });
  } finally {
    if (refreshLockPath) {
      try { await unlink(refreshLockPath); } catch {}
    }
  }
}

export function applyGoalClosureReceipts(goalRecords, receiptRecords, goalEstateRead = null) {
  const closures = new Map();
  for (const record of list(receiptRecords)) {
    const timestampUtc = safeNow(record?.timestampUtc);
    const issueNumber = positiveInteger(record?.goalClosureIssueNumber);
    const closureState = text(record?.goalClosureState).toUpperCase();
    if (
      !timestampUtc
      || !issueNumber
      || !['CLOSED_COMPLETED', 'ALREADY_CLOSED'].includes(closureState)
      || record?.kind !== SHARED_WORKSPACE_RECORD_KINDS.RECEIPT
      || record?.schema !== 'stephanos.durable-flywheel-cycle-receipt.vnext'
      || record?.participantId !== 'durable-flywheel-controller'
      || record?.controllerId !== 'durable-flywheel-controller'
      || text(record?.goalClosureRepository) !== CANONICAL_GOAL_REPOSITORY
      || text(record?.goalClosureStateReason).toLowerCase() !== 'completed'
      || !Array.isArray(record?.goalClosureResultProofRefs)
      || record.goalClosureResultProofRefs.length === 0
      || record.goalClosureResultProofRefs.some((ref) => !text(ref))
      || !text(record?.goalClosureReusableCapabilityId)
      || !text(record?.goalClosureSharedLessonId)
      || record?.mergeAuthority !== false
      || !validateSharedWorkspaceRecord(record, { nowMs: Date.parse(timestampUtc) }).valid
    ) continue;
    const current = closures.get(issueNumber);
    if (!current || Date.parse(timestampUtc) > Date.parse(current.timestampUtc)) {
      closures.set(issueNumber, record);
    }
  }

  const liveOpenIssues = new Map();
  if (goalEstateRead?.ok === true && Array.isArray(goalEstateRead.issues)) {
    for (const issue of goalEstateRead.issues) {
      const issueNumber = positiveInteger(issue?.issueNumber);
      const observedAt = safeNow(issue?.retrievedAt);
      if (!issueNumber || !observedAt || text(issue?.state).toLowerCase() !== 'open') continue;
      const current = liveOpenIssues.get(issueNumber);
      if (!current || Date.parse(observedAt) > Date.parse(current.retrievedAt)) {
        liveOpenIssues.set(issueNumber, issue);
      }
    }
  }

  return Object.freeze(list(goalRecords).map((record) => {
    const issueNumber = positiveInteger(
      record?.issueNumber
      ?? record?.issue
      ?? record?.relatedIssue
      ?? /^goal-([1-9]\d*)$/i.exec(text(record?.goalId))?.[1],
    );
    const closure = issueNumber ? closures.get(issueNumber) : null;
    if (!closure) return record;

    const reopened = liveOpenIssues.get(issueNumber);
    if (
      reopened
      && Date.parse(reopened.retrievedAt) > Date.parse(closure.timestampUtc)
    ) {
      return Object.freeze({
        ...record,
        state: 'READY',
        status: 'READY',
        evidenceAt: reopened.retrievedAt,
        goalClosureReceiptId: text(closure.receiptId),
        goalClosureState: 'REOPENED_AFTER_COMPLETION',
        reopenedAfterCompletion: true,
      });
    }

    return Object.freeze({
      ...record,
      state: 'CLOSED',
      status: 'CLOSED',
      evidenceAt: closure.timestampUtc,
      goalClosureReceiptId: text(closure.receiptId),
      goalClosureState: text(closure.goalClosureState).toUpperCase(),
    });
  }));
}

export function mergeGithubGoalEstate(workspaceGoalRecords, goalEstateRead, nowUtc) {
  const workspaceRecords = list(workspaceGoalRecords);
  if (!goalEstateRead.ok) return Object.freeze(workspaceRecords);
  const issueIndex = new Map();
  workspaceRecords.forEach((record, index) => {
    const issueNumber = positiveInteger(
      record?.issueNumber ?? record?.issue ?? record?.relatedIssue ?? /^goal-(\d+)$/.exec(text(record?.goalId))?.[1],
    );
    if (issueNumber && !issueIndex.has(issueNumber)) issueIndex.set(issueNumber, index);
  });
  const observedRecords = [...workspaceRecords];

  for (const issue of goalEstateRead.issues) {
    const issueNumber = positiveInteger(issue?.issueNumber);
    if (!issueNumber) continue;
    const observedAt = safeNow(issue.retrievedAt) || nowUtc;
    const admittedResourceIds = Array.isArray(issue.admission?.resourceIds)
      ? [...new Set(issue.admission.resourceIds.map((value) => text(value)).filter(Boolean))].sort()
      : [];
    const operatorLaneContainment = issue?.operatorLaneContainment && typeof issue.operatorLaneContainment === 'object'
      ? issue.operatorLaneContainment
      : null;
    const contained = operatorLaneContainment?.active === true;
    const existingIndex = issueIndex.get(issueNumber);

    if (existingIndex !== undefined) {
      const { requiredTests: _previousTests, ...existingWithoutTests } = observedRecords[existingIndex];
      const existing = Object.freeze({ ...existingWithoutTests,
        ...(issue.admission?.requiredTests === undefined ? {} : { requiredTests: issue.admission.requiredTests }) });
      observedRecords[existingIndex] = existing;
      const existingResourceIds = Array.isArray(existing?.resourceIds)
        ? existing.resourceIds.map((value) => text(value)).filter(Boolean)
        : [];
      const resourceIds = existingResourceIds.length === 0 && admittedResourceIds.length > 0
        ? admittedResourceIds
        : existingResourceIds;
      const wasOperatorContained = existing?.operatorLaneContainment?.active === true;

      if (contained) {
        observedRecords[existingIndex] = Object.freeze({
          ...existing,
          repository: text(existing?.repository, text(issue.repository, CANONICAL_GOAL_REPOSITORY)),
          status: 'WAITING_FOR_EXTERNAL_CONDITION',
          state: 'WAITING_FOR_EXTERNAL_CONDITION',
          route: 'WAITING_FOR_EXTERNAL_CONDITION',
          resourceIds: Object.freeze(resourceIds),
          evidenceAt: observedAt,
          sourceUrl: text(existing?.sourceUrl, text(issue.htmlUrl)),
          githubAdmissionState: 'OPERATOR_CONTAINED',
          githubAdmissionObservedAt: observedAt,
          operatorLaneContainment,
        });
        continue;
      }

      if (wasOperatorContained) {
        observedRecords[existingIndex] = Object.freeze({
          ...existing,
          repository: text(existing?.repository, text(issue.repository, CANONICAL_GOAL_REPOSITORY)),
          status: 'READY',
          state: 'READY',
          route: 'OPENCLAW_LOCAL',
          resourceIds: Object.freeze(resourceIds),
          evidenceAt: observedAt,
          sourceUrl: text(existing?.sourceUrl, text(issue.htmlUrl)),
          githubAdmissionState: 'ADMISSION_PROVEN',
          githubAdmissionObservedAt: observedAt,
          operatorLaneContainment,
        });
        continue;
      }

      // Proposal publication cannot grant dispatch. Only a fresh admission
      // already proved by the canonical GitHub observer can release this hold.
      if (existing.admissionSource === 'flywheel-canonical-goal-admission-v1'
        && validateSeedGrowthWorkV1(existing.seedGrowthWork)
        && existing.status === 'BLOCKED' && (!existing.state || existing.state === 'BLOCKED')
        && existing.route === 'BLOCKED_UNSAFE_OR_UNKNOWN'
        && existing.dispatchAdmissionState === 'PENDING_CANONICAL_DISPATCH_ADMISSION'
        && existing.approvalRequired === false
        && existing.repository === CANONICAL_GOAL_REPOSITORY
        && existing.goalId === `goal-${issueNumber}`
        && validGithubGoalEstateSnapshotIssue(issue)
        && issue.admissionState === 'ADMISSION_PROVEN'
        && Date.parse(observedAt) <= Date.parse(nowUtc)
        && Date.parse(nowUtc) - Date.parse(observedAt) <= DEFAULT_STALE_AFTER_MS
        && admittedResourceIds.length > 0) {
        observedRecords[existingIndex] = Object.freeze({
          ...existing, status: 'READY', state: 'READY', route: issue.admission.route,
          resourceIds: Object.freeze(admittedResourceIds), evidenceAt: observedAt,
          dispatchAdmissionState: 'CANONICAL_DISPATCH_ADMISSION_PROVEN',
          githubAdmissionState: 'ADMISSION_PROVEN', githubAdmissionObservedAt: observedAt,
          sourceUrl: text(issue.htmlUrl), operatorLaneContainment,
        });
        continue;
      }

      if (existingResourceIds.length === 0 && admittedResourceIds.length > 0) {
        const existingRoute = text(existing?.route);
        observedRecords[existingIndex] = Object.freeze({
          ...existing,
          repository: text(existing?.repository, text(issue.repository, CANONICAL_GOAL_REPOSITORY)),
          route: !existingRoute || existingRoute === 'WAITING_FOR_EXTERNAL_CONDITION'
            ? 'OPENCLAW_LOCAL'
            : existingRoute,
          resourceIds: Object.freeze(resourceIds),
          evidenceAt: observedAt,
          sourceUrl: text(existing?.sourceUrl, text(issue.htmlUrl)),
          githubAdmissionState: 'ADMISSION_PROVEN',
          githubAdmissionObservedAt: observedAt,
          operatorLaneContainment,
        });
      }
      continue;
    }

    issueIndex.set(issueNumber, observedRecords.length);
    observedRecords.push(Object.freeze({
      schemaVersion: 'shared-agent-workspace-record.v1',
      kind: SHARED_WORKSPACE_RECORD_KINDS.GOAL,
      goalId: `goal-${issueNumber}`,
      participantId: 'programme-authority',
      timestampUtc: observedAt,
      issueNumber,
      relatedIssue: `#${issueNumber}`,
      repository: text(issue.repository, CANONICAL_GOAL_REPOSITORY),
      title: text(issue.title, `Goal #${issueNumber}`),
      status: contained ? 'WAITING_FOR_EXTERNAL_CONDITION' : 'READY',
      state: contained ? 'WAITING_FOR_EXTERNAL_CONDITION' : 'READY',
      prerequisites: [],
      priority: Number.isFinite(issue.priority) ? issue.priority : 0,
      criticalPathWeight: 0,
      goalClass: text(issue.goalClass, 'DURABLE_GOAL').toUpperCase(),
      automationDebtWeight: Number.isFinite(issue.automationDebtWeight) ? issue.automationDebtWeight : 0,
      recurrenceCount: Number.isFinite(issue.recurrenceCount) ? issue.recurrenceCount : 0,
      operatorToilWeight: Number.isFinite(issue.operatorToilWeight) ? issue.operatorToilWeight : 0,
      blastRadiusWeight: Number.isFinite(issue.blastRadiusWeight) ? issue.blastRadiusWeight : 0,
      effortWeight: Number.isFinite(issue.effortWeight) ? issue.effortWeight : 0,
      createdAt: safeNow(issue.createdAt) || null,
      route: contained ? 'WAITING_FOR_EXTERNAL_CONDITION' : 'OPENCLAW_LOCAL',
      resourceIds: Object.freeze(admittedResourceIds),
      ...(issue.admission?.requiredTests === undefined ? {} : { requiredTests: issue.admission.requiredTests }),
      evidenceAt: observedAt,
      source: 'github-goal-estate',
      sourceUrl: text(issue.htmlUrl),
      githubAdmissionState: contained ? 'OPERATOR_CONTAINED' : 'ADMISSION_PROVEN',
      githubAdmissionObservedAt: observedAt,
      operatorLaneContainment,
      mergeAuthority: false,
      deploymentAuthority: false,
      runtimeMutationAuthority: false,
      arbitraryShellAllowed: false,
    }));
  }
  return Object.freeze(observedRecords);
}


function boundedGoalMirrorOutageMs(value) {
  const requested = Number(value);
  if (!Number.isFinite(requested) || requested <= 0) return DEFAULT_GITHUB_GOAL_MIRROR_MAX_OUTAGE_MS;
  return Math.min(Math.max(Math.trunc(requested), 15 * 60 * 1000), MAX_GITHUB_GOAL_MIRROR_OUTAGE_MS);
}

function goalIssueNumber(record = {}) {
  const goalIdMatch = text(record?.goalId).match(/^goal-([1-9]\d*)$/i);
  return positiveInteger(
    record?.issueNumber
    ?? record?.issue
    ?? record?.relatedIssue
    ?? goalIdMatch?.[1],
  );
}

function mirrorLeaseExpiry(observedAtUtc, maxOutageMs) {
  const observedMs = Date.parse(observedAtUtc);
  return Number.isFinite(observedMs)
    ? new Date(observedMs + boundedGoalMirrorOutageMs(maxOutageMs)).toISOString()
    : '';
}

export function selectGoalRecordsForProgrammeProjection(
  goalMirrorEstate = {},
  goalMirrorPublication = {},
  effectiveWorkspaceFeed = {},
  nowUtc = new Date().toISOString(),
) {
  return projectGoalMirrorAdmissionSnapshot(goalMirrorEstate, goalMirrorPublication, effectiveWorkspaceFeed, nowUtc).goalRecords;
}

function validGoalMirrorLeaseWindow(observedAtUtc, expiresAtUtc, nowUtc) {
  const nowMs = Date.parse(nowUtc);
  const observedAtMs = Date.parse(text(observedAtUtc));
  const expiresAtMs = Date.parse(text(expiresAtUtc));
  const durationMs = expiresAtMs - observedAtMs;
  return Boolean(
    Number.isFinite(nowMs)
    && Number.isFinite(observedAtMs)
    && Number.isFinite(expiresAtMs)
    && observedAtMs <= nowMs + MAX_PROGRAMME_PROGRESS_FUTURE_SKEW_MS
    && expiresAtMs > nowMs
    && durationMs > 0
    && durationMs <= MAX_GITHUB_GOAL_MIRROR_OUTAGE_MS
  );
}

// Publication completion and outage eligibility are different truths. All
// publisher paths and the outage consumer must interpret this one state model.
export function projectGoalMirrorReconciliationState(record, nowUtc, candidateObservedAtUtc = '') {
  const nowMs = Date.parse(nowUtc);
  const observedMs = Date.parse(record?.mirrorObservedAtUtc);
  const timestampMs = Date.parse(record?.timestampUtc);
  const envelope = validateSharedWorkspaceRecord(record ?? {}, {
    nowMs, staleAfterMs: MAX_GITHUB_GOAL_MIRROR_OUTAGE_MS,
  });
  const ready = record?.status === 'READY' && record?.fallbackAllowed === true;
  const fenced = ['RECONCILING', 'BLOCKED'].includes(record?.status) && record?.fallbackAllowed === false;
  const issues = record?.mirroredIssueNumbers;
  const valid = Boolean(
    envelope.valid && !envelope.stale
    && record?.kind === 'stephanos.shared_workspace.status'
    && record?.schema === GITHUB_GOAL_MIRROR_RECONCILIATION_SCHEMA
    && record?.statusId === GITHUB_GOAL_MIRROR_RECONCILIATION_STATUS_ID
    && record?.participantId === 'programme-authority'
    // Historical canonical records bind identity by path/status/participant;
    // they have no repository field. An explicit foreign binding is forbidden.
    && (record.repository === undefined || record.repository === CANONICAL_GOAL_REPOSITORY)
    && record.singleCanonicalScheduler === true
    && record.duplicateMissionPreventionByCanonicalIssueIdentity === true
    && ['mergeAuthority', 'deploymentAuthority', 'runtimeMutationAuthority', 'arbitraryShellAllowed']
      .every((field) => record[field] === false)
    && Array.isArray(issues)
    && issues.every((issue) => Number.isSafeInteger(issue) && issue > 0)
    && new Set(issues).size === issues.length
    && Number.isFinite(timestampMs) && timestampMs >= observedMs
    && timestampMs <= nowMs + MAX_PROGRAMME_PROGRESS_FUTURE_SKEW_MS
    && validGoalMirrorLeaseWindow(record.mirrorObservedAtUtc, record.mirrorLeaseExpiresAtUtc, nowUtc)
    && (ready || fenced)
  );
  const candidateMs = Date.parse(candidateObservedAtUtc);
  const observationRelation = !valid || !Number.isFinite(candidateMs) ? 'UNPROVEN'
    : observedMs > candidateMs ? 'NEWER_WINNER'
      : observedMs === candidateMs ? 'SAME_OBSERVATION' : 'OLDER_PUBLISHER';
  const durableWinner = ['NEWER_WINNER', 'SAME_OBSERVATION'].includes(observationRelation);
  return Object.freeze({
    valid,
    state: valid ? (ready ? 'READY' : 'FENCED') : 'UNKNOWN',
    fallbackAllowed: valid && ready,
    fallbackFenced: valid && fenced,
    observedAtUtc: valid ? record.mirrorObservedAtUtc : '',
    observationRelation,
    goalRecordsSource: durableWinner ? 'durable-winner' : 'live-observation',
    projectionMirrorObservedAtUtc: durableWinner ? record.mirrorObservedAtUtc : '',
  });
}

function canonicalGoalMirrorFeedObservation(statusRecords, nowUtc) {
  const candidates = list(statusRecords).filter((record) => record?.statusId === GITHUB_GOAL_MIRROR_RECONCILIATION_STATUS_ID);
  if (!candidates.length) return null;
  const observations = candidates.map((record) => ({ record, state: projectGoalMirrorReconciliationState(record, nowUtc) }));
  // Invalid evidence at the canonical identity cannot borrow an older valid
  // record's authority. In one unordered feed, ambiguous same-epoch phases
  // remain fenced; a singular later read can legitimately advance to READY.
  if (observations.some(({ state }) => !state.valid)) return null;
  observations.sort((a, b) => Date.parse(b.state.observedAtUtc) - Date.parse(a.state.observedAtUtc)
    || Number(b.state.fallbackFenced) - Number(a.state.fallbackFenced));
  return observations[0];
}

function unknownGoalMirrorAdmission(reason) {
  return Object.freeze({
    valid: false, state: 'UNKNOWN', publicationComplete: false, fallbackFenced: false,
    reconciliationStatus: null, winningObservedAtUtc: '', goalRecordsSource: 'none', goalRecords: Object.freeze([]),
    reason,
  });
}

function validGoalMirrorRecordIdentity(record, issueNumber, nowUtc) {
  return Boolean(record
    && record.mirrorSchema === GITHUB_GOAL_MIRROR_SCHEMA
    && record.mirrorRepository === CANONICAL_GOAL_REPOSITORY
    && record.repository === CANONICAL_GOAL_REPOSITORY
    && Number.isSafeInteger(issueNumber) && issueNumber > 0
    && record.goalId === `goal-${issueNumber}`
    && record.mirrorIssueNumber === issueNumber
    && goalIssueNumber(record) === issueNumber
    && typeof record.mirrorBuildPickupAllowed === 'boolean'
    && typeof record.state === 'string' && record.state === record.status
    && (record.mirrorBuildPickupAllowed === false || record.state === 'READY')
    && validateSharedWorkspaceRecord(record, { nowMs: Date.parse(nowUtc) }).valid
    && validGoalMirrorLeaseWindow(record.mirrorObservedAtUtc, record.mirrorLeaseExpiresAtUtc, nowUtc)
    && ['mergeAuthority', 'deploymentAuthority', 'runtimeMutationAuthority', 'arbitraryShellAllowed']
      .every((field) => record[field] === false));
}

export function projectGoalMirrorAdmissionSnapshot(mirrorEstate = {}, publication = {}, feed = {}, nowUtc) {
  const current = canonicalGoalMirrorFeedObservation(feed?.records?.statusRecords, nowUtc);
  if (!current) return unknownGoalMirrorAdmission('CURRENT_FENCE_UNPROVEN');
  const prior = projectGoalMirrorReconciliationState(publication?.reconciliationStatus, nowUtc);
  const winner = prior.valid && Date.parse(prior.observedAtUtc) > Date.parse(current.state.observedAtUtc)
    ? publication.reconciliationStatus : current.record;
  const state = projectGoalMirrorReconciliationState(winner, nowUtc, mirrorEstate.observedAtUtc);
  const durable = mirrorEstate.ok !== true || state.goalRecordsSource === 'durable-winner';
  const rows = durable ? list(feed?.records?.goalRecords) : list(mirrorEstate.records);
  const expectedObservation = durable ? state.observedAtUtc : mirrorEstate.observedAtUtc;
  const expectedExpiry = durable ? winner.mirrorLeaseExpiresAtUtc : mirrorLeaseExpiry(expectedObservation, mirrorEstate.maxOutageMs);
  const memberIssues = new Set(durable ? winner.mirroredIssueNumbers : list(mirrorEstate.mirroredIssueNumbers));
  const isMirrorRow = (record) => record?.mirrorSchema !== undefined || record?.mirrorRepository !== undefined || record?.mirrorObservedAtUtc !== undefined;
  if ([...list(feed?.records?.goalRecords), ...list(mirrorEstate.records)].some((record) => (
    isMirrorRow(record) && Date.parse(record.mirrorObservedAtUtc) > Date.parse(expectedObservation)
  ))) return unknownGoalMirrorAdmission('GOAL_ROWS_AHEAD_OF_FENCE');
  const identities = new Map();
  for (const record of rows) {
    if (isMirrorRow(record) && record.mirrorObservedAtUtc === expectedObservation) {
      const issue = goalIssueNumber(record);
      identities.set(issue, (identities.get(issue) || 0) + 1);
    }
  }
  const goalRecords = rows.filter((record) => (
    !isMirrorRow(record)
    || (validGoalMirrorRecordIdentity(record, goalIssueNumber(record), nowUtc)
      && record.mirrorObservedAtUtc === expectedObservation
      && record.mirrorLeaseExpiresAtUtc === expectedExpiry
      && (record.mirrorBuildPickupAllowed === false || memberIssues.has(goalIssueNumber(record)))
      && identities.get(goalIssueNumber(record)) === 1
      // An in-progress phase cannot certify even same-epoch READY rows:
      // they may precede a pending revocation in a repeated observation.
      && (!durable || !state.fallbackFenced || (record.mirrorBuildPickupAllowed === false && record.state !== 'READY')))
  ));
  return Object.freeze({
    valid: true, state: state.state,
    publicationComplete: durable && state.state === 'READY',
    fallbackFenced: state.fallbackFenced,
    reconciliationStatus: winner,
    winningObservedAtUtc: state.observedAtUtc,
    goalRecordsSource: durable ? 'durable-winner' : 'live-observation',
    goalRecords: Object.freeze(goalRecords),
  });
}

function stampGoalMirrorRecord(record = {}, {
  issueNumber,
  observedAtUtc,
  githubAdmissionState,
  buildPickupAllowed,
  state,
  route,
  maxOutageMs,
} = {}) {
  const repository = text(record.repository, CANONICAL_GOAL_REPOSITORY);
  return Object.freeze({
    ...record,
    schemaVersion: 'shared-agent-workspace-record.v1',
    kind: SHARED_WORKSPACE_RECORD_KINDS.GOAL,
    goalId: `goal-${issueNumber}`,
    participantId: text(record.participantId, 'programme-authority'),
    timestampUtc: observedAtUtc,
    issueNumber,
    relatedIssue: `#${issueNumber}`,
    repository,
    status: state,
    state,
    route,
    evidenceAt: observedAtUtc,
    source: 'github-goal-estate-mirror',
    githubAdmissionState,
    githubAdmissionObservedAt: observedAtUtc,
    mirrorSchema: GITHUB_GOAL_MIRROR_SCHEMA,
    mirrorRepository: CANONICAL_GOAL_REPOSITORY,
    mirrorIssueNumber: issueNumber,
    mirrorObservedAtUtc: observedAtUtc,
    mirrorLeaseExpiresAtUtc: mirrorLeaseExpiry(observedAtUtc, maxOutageMs),
    mirrorBuildPickupAllowed: buildPickupAllowed === true,
    mirrorPrimarySource: 'github-goal-estate',
    mirrorFallbackSource: 'shared-workspace',
    mirrorFailoverCreatesSecondScheduler: false,
    mergeAuthority: false,
    deploymentAuthority: false,
    runtimeMutationAuthority: false,
    arbitraryShellAllowed: false,
  });
}

export function buildGithubGoalMirrorEstate(workspaceGoalRecords, goalEstateRead, nowUtc, options = {}) {
  const workspaceRecords = list(workspaceGoalRecords);
  const maxOutageMs = boundedGoalMirrorOutageMs(options.maxOutageMs);
  if (goalEstateRead?.ok !== true) {
    return Object.freeze({
      ok: false,
      classification: 'GITHUB_GOAL_MIRROR_PRIMARY_UNAVAILABLE',
      records: Object.freeze(workspaceRecords),
      mirroredIssueNumbers: Object.freeze([]),
      maxOutageMs,
    });
  }

  const merged = mergeGithubGoalEstate(workspaceRecords, goalEstateRead, nowUtc);
  const admitted = new Map(list(goalEstateRead.issues)
    .map((issue) => [positiveInteger(issue?.issueNumber), issue])
    .filter(([issueNumber]) => issueNumber));
  const discovered = new Map(list(goalEstateRead.discoveredIssues)
    .map((issue) => [positiveInteger(issue?.issueNumber), issue])
    .filter(([issueNumber]) => issueNumber));
  const mirroredIssueNumbers = [];
  const records = merged.map((record) => {
    const issueNumber = goalIssueNumber(record);
    if (!issueNumber) return record;
    const live = admitted.get(issueNumber);
    if (live) {
      const observedAtUtc = safeNow(live.retrievedAt) || safeNow(goalEstateRead.retrievedAt) || nowUtc;
      const contained = live?.operatorLaneContainment?.active === true;
      const mirrorParkingState = record?.mirrorSchema === GITHUB_GOAL_MIRROR_SCHEMA
        && ['ADMISSION_UNPROVEN', 'NOT_OPEN_OR_GOAL_LABEL_REMOVED'].includes(
          text(record?.githubAdmissionState).toUpperCase(),
        );
      const liveAdmissionState = text(live?.admission?.state, 'READY').toUpperCase();
      const liveAdmissionRoute = text(live?.admission?.route, 'OPENCLAW_LOCAL').toUpperCase();
      const lifecycleState = contained
        ? 'WAITING_FOR_EXTERNAL_CONDITION'
        : mirrorParkingState
          ? liveAdmissionState
          : text(record?.state ?? record?.status, 'READY').toUpperCase();
      const lifecycleRoute = contained
        ? 'WAITING_FOR_EXTERNAL_CONDITION'
        : mirrorParkingState
          ? liveAdmissionRoute
          : text(record?.route, 'OPENCLAW_LOCAL');
      const buildPickupAllowed = !contained
        && lifecycleState === 'READY'
        && !['WAITING_FOR_EXTERNAL_CONDITION', 'CLOSED'].includes(lifecycleRoute.toUpperCase());
      mirroredIssueNumbers.push(issueNumber);
      return stampGoalMirrorRecord({
        ...record,
        title: text(live.title, text(record.title, `Goal #${issueNumber}`)),
        sourceUrl: text(live.htmlUrl, text(record.sourceUrl)),
        operatorLaneContainment: live.operatorLaneContainment ?? record.operatorLaneContainment ?? null,
        requiredTests: live.admission?.requiredTests,
      }, {
        issueNumber,
        observedAtUtc,
        githubAdmissionState: contained ? 'OPERATOR_CONTAINED' : 'ADMISSION_PROVEN',
        buildPickupAllowed,
        state: lifecycleState,
        route: lifecycleRoute,
        maxOutageMs,
      });
    }
    if (record?.mirrorSchema !== GITHUB_GOAL_MIRROR_SCHEMA
      || text(record?.mirrorRepository) !== CANONICAL_GOAL_REPOSITORY) {
      return record;
    }
    const observedAtUtc = safeNow(goalEstateRead.retrievedAt) || nowUtc;
    const stillDiscovered = discovered.has(issueNumber);
    mirroredIssueNumbers.push(issueNumber);
    return stampGoalMirrorRecord(record, {
      issueNumber,
      observedAtUtc,
      githubAdmissionState: stillDiscovered ? 'ADMISSION_UNPROVEN' : 'NOT_OPEN_OR_GOAL_LABEL_REMOVED',
      buildPickupAllowed: false,
      state: stillDiscovered ? 'WAITING_FOR_EXTERNAL_CONDITION' : 'CLOSED',
      route: stillDiscovered ? 'WAITING_FOR_EXTERNAL_CONDITION' : 'CLOSED',
      maxOutageMs,
    });
  });

  return Object.freeze({
    ok: true,
    classification: 'GITHUB_GOAL_MIRROR_RECONCILED',
    records: Object.freeze(records),
    mirroredIssueNumbers: Object.freeze([...new Set(mirroredIssueNumbers)].sort((a, b) => a - b)),
    maxOutageMs,
    observedAtUtc: safeNow(goalEstateRead.retrievedAt) || nowUtc,
  });
}

function createGoalMirrorReconciliationStatus(mirrorEstate = {}, input = {}) {
  const observedAtUtc = safeNow(mirrorEstate.observedAtUtc);
  const status = text(input.status, 'RECONCILING').toUpperCase();
  const fallbackAllowed = status === 'READY' && input.fallbackAllowed === true;
  return Object.freeze({
    ...createSharedWorkspaceStatusRecord({
      statusId: GITHUB_GOAL_MIRROR_RECONCILIATION_STATUS_ID,
      participantId: 'programme-authority',
      timestampUtc: text(input.timestampUtc, observedAtUtc),
      status,
      summary: fallbackAllowed
        ? 'GitHub goal mirror reconciliation is complete and bounded outage pickup is available.'
        : 'GitHub goal mirror reconciliation is incomplete; outage pickup is fenced.',
    }),
    schema: GITHUB_GOAL_MIRROR_RECONCILIATION_SCHEMA,
    mirrorObservedAtUtc: observedAtUtc,
    mirrorLeaseExpiresAtUtc: mirrorLeaseExpiry(observedAtUtc, mirrorEstate.maxOutageMs),
    mirroredIssueNumbers: Object.freeze(list(mirrorEstate.mirroredIssueNumbers).map(positiveInteger).filter(Boolean)),
    fallbackAllowed,
    singleCanonicalScheduler: true,
    duplicateMissionPreventionByCanonicalIssueIdentity: true,
    mergeAuthority: false,
    deploymentAuthority: false,
    runtimeMutationAuthority: false,
    arbitraryShellAllowed: false,
  });
}

async function readGoalMirrorReconciliationStatus(root, repoRoot, deps) {
  const resolved = resolveSharedWorkspacePath({
    root,
    repoRoot,
    segments: ['status', GITHUB_GOAL_MIRROR_RECONCILIATION_FILE],
  });
  if (!resolved.ok) return Object.freeze({ present: false, record: null, reason: resolved.reason });
  const loaded = await readJson(resolved.path, deps.readFile);
  if (loaded.error) return Object.freeze({ present: false, record: null, reason: 'GOAL_MIRROR_STATUS_READ_FAILED' });
  return Object.freeze({
    present: loaded.present,
    record: loaded.present ? loaded.value : null,
    path: resolved.path,
    reason: loaded.present ? 'GOAL_MIRROR_STATUS_READ' : 'GOAL_MIRROR_STATUS_MISSING',
  });
}

async function readExistingGoalMirror(root, repoRoot, issueNumber, deps) {
  const resolved = resolveSharedWorkspacePath({
    root,
    repoRoot,
    segments: ['goals', `goal-${issueNumber}.json`],
  });
  if (!resolved.ok) return Object.freeze({ present: false, record: null, reason: resolved.reason });
  const loaded = await readJson(resolved.path, deps.readFile);
  if (loaded.error) return Object.freeze({ present: false, record: null, reason: 'GOAL_MIRROR_RECORD_READ_FAILED' });
  return Object.freeze({
    present: loaded.present,
    record: loaded.present ? loaded.value : null,
    path: resolved.path,
    reason: loaded.present ? 'GOAL_MIRROR_RECORD_READ' : 'GOAL_MIRROR_RECORD_MISSING',
  });
}

export async function publishGithubGoalMirrorEstate(mirrorEstate = {}, options = {}) {
  const deps = dependencies(options);
  const observationTime = () => safeNow(options.nowUtc) || new Date().toISOString();
  const records = list(mirrorEstate.records).filter((record) => record?.mirrorSchema === GITHUB_GOAL_MIRROR_SCHEMA);
  if (mirrorEstate.ok !== true) {
    return Object.freeze({
      ok: false,
      classification: 'GITHUB_GOAL_MIRROR_PUBLICATION_SKIPPED',
      publishedIssueNumbers: Object.freeze([]),
      supersededIssueNumbers: Object.freeze([]),
      failures: Object.freeze([]),
      fallbackFenced: false,
    });
  }

  const lock = await deps.acquireSharedWorkspaceOperationLock(
    options.root,
    ['status', GITHUB_GOAL_MIRROR_RECONCILIATION_LOCK_FILE],
    {
      repoRoot: options.repoRoot,
      operationLockTimeoutMs: 2_000,
      operationLockRetryMs: 25,
      operationStaleLockMs: 30_000,
      operationLockHeartbeatMs: 5_000,
    },
  );
  if (!lock?.ok) {
    const currentStatus = await readGoalMirrorReconciliationStatus(options.root, options.repoRoot, deps);
    const state = projectGoalMirrorReconciliationState(currentStatus.record, observationTime(), mirrorEstate.observedAtUtc);
    return Object.freeze({
      ok: state.goalRecordsSource === 'durable-winner' && state.state === 'READY',
      classification: 'GITHUB_GOAL_MIRROR_RECONCILIATION_BUSY',
      publishedIssueNumbers: Object.freeze([]),
      supersededIssueNumbers: Object.freeze([]),
      failures: Object.freeze([{ issueNumber: null, reason: text(lock?.reason, 'GOAL_MIRROR_LOCK_FAILED') }]),
      fallbackFenced: state.fallbackFenced,
      reconciliationState: state,
      reconciliationStatus: currentStatus.record,
      goalRecordsSource: state.goalRecordsSource,
      projectionMirrorObservedAtUtc: state.projectionMirrorObservedAtUtc,
    });
  }

  let result;
  let thrown = null;
  try {
    const currentStatus = await readGoalMirrorReconciliationStatus(options.root, options.repoRoot, deps);
    const currentState = projectGoalMirrorReconciliationState(currentStatus.record, observationTime(), mirrorEstate.observedAtUtc);
    if (currentState.observationRelation === 'NEWER_WINNER') {
      result = Object.freeze({
        ok: currentState.state === 'READY',
        classification: 'GITHUB_GOAL_MIRROR_OBSERVATION_SUPERSEDED',
        publishedIssueNumbers: Object.freeze([]),
        supersededIssueNumbers: Object.freeze([...records.map(goalIssueNumber).filter(Boolean)].sort((a, b) => a - b)),
        failures: Object.freeze([]),
        fallbackFenced: currentState.fallbackFenced,
        reconciliationStatus: currentStatus.record,
        reconciliationState: currentState,
        goalRecordsSource: currentState.goalRecordsSource,
        projectionMirrorObservedAtUtc: currentState.projectionMirrorObservedAtUtc,
      });
    } else {
      const reconcilingStatus = createGoalMirrorReconciliationStatus(mirrorEstate, {
        status: 'RECONCILING',
        fallbackAllowed: false,
      });
      const fenceWrite = await deps.writeAtomicJson(
        options.root,
        ['status', GITHUB_GOAL_MIRROR_RECONCILIATION_FILE],
        reconcilingStatus,
        { repoRoot: options.repoRoot, nowMs: Date.parse(reconcilingStatus.timestampUtc) },
      );
      if (fenceWrite?.ok !== true) {
        result = Object.freeze({
          ok: false,
          classification: 'GITHUB_GOAL_MIRROR_FENCE_WRITE_FAILED',
          publishedIssueNumbers: Object.freeze([]),
          supersededIssueNumbers: Object.freeze([]),
          failures: Object.freeze([{ issueNumber: null, reason: text(fenceWrite?.reason, 'GOAL_MIRROR_FENCE_WRITE_FAILED') }]),
          fallbackFenced: false,
          fenceWrite,
        });
      } else {
        const publishedIssueNumbers = [];
        const supersededIssueNumbers = [];
        const failures = [];
        for (const record of records) {
          const issueNumber = goalIssueNumber(record);
          if (!issueNumber) {
            failures.push(Object.freeze({ issueNumber: null, reason: 'GOAL_MIRROR_ISSUE_INVALID' }));
            continue;
          }
          try {
            const existing = await readExistingGoalMirror(options.root, options.repoRoot, issueNumber, deps);
            const existingObservedAtMs = Date.parse(text(existing.record?.mirrorObservedAtUtc));
            const recordObservedAtMs = Date.parse(text(record.mirrorObservedAtUtc));
            if (
              existing.present
              && existing.record?.mirrorSchema === GITHUB_GOAL_MIRROR_SCHEMA
              && Number.isFinite(existingObservedAtMs)
              && Number.isFinite(recordObservedAtMs)
              && existingObservedAtMs > recordObservedAtMs
            ) {
              supersededIssueNumbers.push(issueNumber);
              continue;
            }
            const write = await deps.writeAtomicJson(
              options.root,
              ['goals', `goal-${issueNumber}.json`],
              record,
              { repoRoot: options.repoRoot, nowMs: Date.parse(record.timestampUtc) },
            );
            if (write?.ok === true) publishedIssueNumbers.push(issueNumber);
            else failures.push(Object.freeze({ issueNumber, reason: text(write?.reason, 'GOAL_MIRROR_WRITE_FAILED') }));
          } catch (error) {
            failures.push(Object.freeze({
              issueNumber,
              reason: `GOAL_MIRROR_WRITE_EXCEPTION:${text(error?.code, error?.message || 'UNKNOWN')}`,
            }));
          }
        }

        let terminalStatus = reconcilingStatus;
        let terminalWrite = fenceWrite;
        if (failures.length === 0) {
          terminalStatus = createGoalMirrorReconciliationStatus(mirrorEstate, {
            status: 'READY',
            fallbackAllowed: true,
          });
          terminalWrite = await deps.writeAtomicJson(
            options.root,
            ['status', GITHUB_GOAL_MIRROR_RECONCILIATION_FILE],
            terminalStatus,
            { repoRoot: options.repoRoot, nowMs: Date.parse(terminalStatus.timestampUtc) },
          );
          if (terminalWrite?.ok !== true) {
            failures.push(Object.freeze({
              issueNumber: null,
              reason: text(terminalWrite?.reason, 'GOAL_MIRROR_READY_FENCE_WRITE_FAILED'),
            }));
            terminalStatus = reconcilingStatus;
          }
        } else {
          terminalStatus = createGoalMirrorReconciliationStatus(mirrorEstate, {
            status: 'BLOCKED',
            fallbackAllowed: false,
          });
          try {
            const blockedWrite = await deps.writeAtomicJson(
              options.root,
              ['status', GITHUB_GOAL_MIRROR_RECONCILIATION_FILE],
              terminalStatus,
              { repoRoot: options.repoRoot, nowMs: Date.parse(terminalStatus.timestampUtc) },
            );
            if (blockedWrite?.ok === true) terminalWrite = blockedWrite;
          } catch {
            // The already-persisted RECONCILING fence remains fail-closed.
          }
        }
        const ok = failures.length === 0 && terminalWrite?.ok === true && terminalStatus.fallbackAllowed === true;
        result = Object.freeze({
          ok,
          classification: ok
            ? 'GITHUB_GOAL_MIRROR_PUBLISHED'
            : (publishedIssueNumbers.length ? 'GITHUB_GOAL_MIRROR_PARTIAL' : 'GITHUB_GOAL_MIRROR_FAILED'),
          publishedIssueNumbers: Object.freeze([...new Set(publishedIssueNumbers)].sort((a, b) => a - b)),
          supersededIssueNumbers: Object.freeze([...new Set(supersededIssueNumbers)].sort((a, b) => a - b)),
          failures: Object.freeze(failures),
          fallbackFenced: projectGoalMirrorReconciliationState(terminalStatus, observationTime()).fallbackFenced,
          reconciliationStatus: terminalStatus,
          fenceWrite,
          terminalWrite,
        });
      }
    }
  } catch (error) {
    thrown = error;
  }

  const released = await lock.release();
  if (thrown) throw thrown;
  if (!released) {
    const currentStatus = await readGoalMirrorReconciliationStatus(options.root, options.repoRoot, deps);
    const state = projectGoalMirrorReconciliationState(currentStatus.record, observationTime(), mirrorEstate.observedAtUtc);
    return Object.freeze({
      ...(result || {}),
      ok: false,
      classification: 'GITHUB_GOAL_MIRROR_LOCK_RELEASE_FAILED',
      fallbackFenced: state.fallbackFenced,
      reconciliationState: state,
      reconciliationStatus: currentStatus.record,
      // Lost lock ownership never certifies publication. The same ordering
      // model still prevents an older persisted row replacing newer live truth.
      goalRecordsSource: state.goalRecordsSource,
      projectionMirrorObservedAtUtc: state.projectionMirrorObservedAtUtc,
    });
  }
  return result;
}

function validFailoverMirrorRecord(record, issueNumber, nowUtc) {
  return Boolean(
    validGoalMirrorRecordIdentity(record, issueNumber, nowUtc)
    && record?.mirrorBuildPickupAllowed === true
    && record.state === 'READY'
  );
}

export function projectGithubGoalMirrorFallback(goalRecords, goalEstateRead, scheduler, nowUtc, statusRecords = []) {
  if (goalEstateRead?.ok === true) {
    return Object.freeze({
      active: false,
      valid: false,
      classification: 'GITHUB_GOAL_PRIMARY_AVAILABLE',
      issueNumbers: Object.freeze([]),
      mergeAuthority: false,
      runtimeMutationAuthority: false,
    });
  }
  const candidateIssues = [...new Set([
    positiveInteger(scheduler?.selectedGoal),
    positiveInteger(scheduler?.decisionReceipt?.selectedIssue),
    ...list(scheduler?.parallelCandidateDetails).map((candidate) => positiveInteger(candidate?.issue)),
  ].filter(Boolean))].sort((a, b) => a - b);
  if (candidateIssues.length === 0) {
    return Object.freeze({
      active: false,
      valid: false,
      classification: 'GOAL_MIRROR_FAILOVER_NO_RUNNABLE_SELECTION',
      issueNumbers: Object.freeze([]),
      mergeAuthority: false,
      runtimeMutationAuthority: false,
    });
  }
  const records = list(goalRecords);
  const reconciliationStatus = canonicalGoalMirrorFeedObservation(statusRecords, nowUtc)?.record ?? null;
  const reconciliationIssues = new Set(list(reconciliationStatus?.mirroredIssueNumbers).map(positiveInteger).filter(Boolean));
  const reconciliationValid = Boolean(
    projectGoalMirrorReconciliationState(reconciliationStatus, nowUtc).fallbackAllowed
    && candidateIssues.every((issueNumber) => reconciliationIssues.has(issueNumber))
  );
  const missing = [];
  for (const issueNumber of candidateIssues) {
    const matches = records.filter((candidate) => goalIssueNumber(candidate) === issueNumber);
    if (matches.length !== 1 || !validFailoverMirrorRecord(matches[0], issueNumber, nowUtc)) missing.push(issueNumber);
  }
  return Object.freeze({
    active: true,
    valid: reconciliationValid && missing.length === 0,
    classification: !reconciliationValid
      ? 'GOAL_MIRROR_FAILOVER_RECONCILIATION_UNPROVEN'
      : missing.length
        ? 'GOAL_MIRROR_FAILOVER_BLOCKED'
        : 'GOAL_MIRROR_FAILOVER_READY',
    issueNumbers: Object.freeze(candidateIssues),
    missingIssueNumbers: Object.freeze(missing),
    reconciliationStatusId: text(reconciliationStatus?.statusId),
    reconciliationStatus: text(reconciliationStatus?.status),
    githubPrimaryReason: text(goalEstateRead?.reason, 'GITHUB_GOAL_ESTATE_UNAVAILABLE'),
    singleCanonicalScheduler: true,
    duplicateMissionPreventionByCanonicalIssueIdentity: true,
    mergeAuthority: false,
    runtimeMutationAuthority: false,
  });
}

async function readCanonicalRepositoryHead({ repositoryRoot, execFileImpl = execFileAsync } = {}) {
  const expectedRepositoryRoot = text(repositoryRoot);
  if (!expectedRepositoryRoot) {
    return Object.freeze({ ok: false, reason: 'CANONICAL_REPOSITORY_ROOT_MISSING', headSha: '' });
  }
  try {
    const commandOptions = { encoding: 'utf8', windowsHide: true, timeout: 5_000, maxBuffer: 64 * 1024 };
    const [headResult, branchResult] = await Promise.all([
      execFileImpl(fixedBackendExecutable('git'), ['-C', expectedRepositoryRoot, 'rev-parse', 'HEAD'], commandOptions),
      execFileImpl(fixedBackendExecutable('git'), ['-C', expectedRepositoryRoot, 'rev-parse', '--abbrev-ref', 'HEAD'], commandOptions),
    ]);
    const headSha = text(headResult?.stdout ?? headResult).toLowerCase();
    const branch = text(branchResult?.stdout ?? branchResult);
    if (!SHA_40.test(headSha)) {
      return Object.freeze({ ok: false, reason: 'CANONICAL_REPOSITORY_HEAD_INVALID', headSha: '' });
    }
    if (branch !== 'main') {
      return Object.freeze({
        ok: false,
        reason: 'CANONICAL_REPOSITORY_BRANCH_NOT_MAIN',
        repositoryRoot: expectedRepositoryRoot,
        branch,
        headSha,
      });
    }
    return Object.freeze({
      ok: true,
      reason: 'CANONICAL_REPOSITORY_HEAD_READ',
      repositoryRoot: expectedRepositoryRoot,
      branch,
      headSha,
    });
  } catch (error) {
    return Object.freeze({
      ok: false,
      reason: 'CANONICAL_REPOSITORY_HEAD_READ_FAILED',
      repositoryRoot: expectedRepositoryRoot,
      headSha: '',
      errorCode: error?.code || '',
    });
  }
}

async function proveCanonicalCommitAncestor({
  repositoryRoot, ancestor, descendant, execFileImpl = execFileAsync,
} = {}) {
  const root = text(repositoryRoot);
  const before = text(ancestor).toLowerCase();
  const after = text(descendant).toLowerCase();
  if (!root || !SHA_40.test(before) || !SHA_40.test(after) || before === after) {
    return Object.freeze({
      ok: false,
      reason: 'TERMINAL_FINALIZATION_ANCESTRY_IDENTITY_INVALID',
      ancestor: before,
      descendant: after,
    });
  }
  try {
    await execFileImpl(fixedBackendExecutable('git'), [
      '-C', root, 'merge-base', '--is-ancestor', before, after,
    ], { encoding: 'utf8', windowsHide: true, timeout: 10_000, maxBuffer: 64 * 1024 });
    return Object.freeze({
      ok: true,
      reason: 'TERMINAL_FINALIZATION_LEASE_HEAD_ANCESTOR_PROVEN',
      ancestor: before,
      descendant: after,
    });
  } catch (error) {
    return Object.freeze({
      ok: false,
      reason: Number(error?.code) === 1
        ? 'TERMINAL_FINALIZATION_LEASE_HEAD_NOT_ANCESTOR'
        : 'TERMINAL_FINALIZATION_ANCESTRY_PROOF_FAILED',
      ancestor: before,
      descendant: after,
      errorCode: String(error?.code || '').slice(0, 80),
    });
  }
}

function blockedRead(reason, additions = {}) {
  return Object.freeze({
    ok: false,
    present: false,
    reason,
    record: null,
    validation: null,
    ...additions,
  });
}

async function readJson(path, read = readFile) {
  try {
    return { present: true, value: JSON.parse(await read(path, 'utf8')), error: null };
  } catch (error) {
    if (error?.code === 'ENOENT') return { present: false, value: null, error: null };
    return { present: false, value: null, error };
  }
}

function authorityPath(root, repoRoot, directory, file) {
  return resolveSharedWorkspacePath({
    root,
    repoRoot,
    segments: [directory, file],
  });
}

async function withSourceMutationLeaseOperationGuard({
  root,
  repoRoot,
  deps,
  failure,
}, action) {
  const descriptor=canonicalSourceClaimFenceDescriptorV1(repoRoot);
  const guard = await deps.acquireSharedWorkspaceOperationLock(
    root, descriptor.segments, descriptor.options,
  );
  if (!guard.ok) {
    return Object.freeze({
      ...failure,
      reason: guard.reason === 'SHARED_WORKSPACE_OPERATION_LOCK_TIMEOUT'
        ? 'SOURCE_MUTATION_LEASE_OPERATION_BUSY'
        : 'SOURCE_MUTATION_LEASE_OPERATION_GUARD_FAILED',
      guard,
      leaseOperationGuardIsAuthority: false,
      leaseSeizureAllowed: false,
    });
  }

  // Observe only the incumbent cooperative lock. This does not authenticate
  // assignment, inventory, or exclusion from independently owned writers.
  let active = true;
  const fenceObservation = Object.freeze({
    async verifyStillHeld() {
      if (!active || typeof guard.verifyOwnership !== 'function') return false;
      try { return await guard.verifyOwnership() === true && active; }
      catch { return false; }
    },
  });
  let result;
  let actionError = null;
  try {
    result = await action(fenceObservation);
  } catch (error) {
    actionError = error;
  } finally {
    active = false;
  }
  const released = await guard.release();
  if (actionError) throw actionError;
  if (!released) {
    return Object.freeze({
      ...failure,
      reason: 'SOURCE_MUTATION_LEASE_OPERATION_GUARD_RELEASE_FAILED',
      operationCommitted: result?.ok === true || result?.accepted === true
        || (result?.duplicate === false && result?.preconditionFailed !== true
          && typeof result?.eventId === 'string' && result.eventId.length > 0
          && result.state?.storeMetadata?.lastEventId === result.eventId),
      operationResult: result,
      guard,
      leaseOperationGuardIsAuthority: false,
      leaseSeizureAllowed: false,
    });
  }
  return result;
}

export function resolveProgrammeAuthorityPaths({ root, repoRoot } = {}) {
  const lease = authorityPath(root, repoRoot, 'status', SOURCE_MUTATION_LEASE_FILE);
  const controllerHeartbeat = authorityPath(root, repoRoot, 'status', PROGRAMME_CONTROLLER_HEARTBEAT_FILE);
  return Object.freeze({
    ok: lease.ok && controllerHeartbeat.ok,
    reason: lease.ok ? controllerHeartbeat.reason : lease.reason,
    root: lease.root || controllerHeartbeat.root || '',
    leasePath: lease.path,
    controllerHeartbeatPath: controllerHeartbeat.path,
  });
}

const OPENAI_CAPACITY_MAX_AGE_MS = 15 * 60 * 1000;
const TRUE_ENV_VALUES = new Set(['1', 'true', 'yes', 'on']);

function environmentFlag(value) {
  return TRUE_ENV_VALUES.has(text(value).toLowerCase());
}

function freshObservation(value, nowUtc, maxAgeMs = OPENAI_CAPACITY_MAX_AGE_MS) {
  const nowMs = Date.parse(nowUtc);
  const observedMs = Date.parse(value);
  return Number.isFinite(nowMs)
    && Number.isFinite(observedMs)
    && observedMs <= nowMs + 30_000
    && nowMs - observedMs <= maxAgeMs;
}

function codexBuildCapacityProven(status, nowUtc) {
  if (!status || typeof status !== 'object' || Array.isArray(status)) return false;
  const nowMs = Date.parse(nowUtc);
  const validation = validateSharedWorkspaceRecord(status, {
    nowMs,
    staleAfterMs: OPENAI_CAPACITY_MAX_AGE_MS,
  });
  return Boolean(
    validation.valid
    && validation.stale !== true
    && status?.schemaVersion === 'shared-agent-workspace-record.v1'
    && status?.kind === SHARED_WORKSPACE_RECORD_KINDS.STATUS
    && status?.statusId === 'codex-capacity-current'
    && status?.truthState === 'CURRENT'
    && status?.meterTruthUsable === true
    && status?.capacityUsable === true
    && text(status?.availability).toUpperCase() === 'AVAILABLE'
    && Array.isArray(status?.proofRefs)
    && status.proofRefs.length > 0
    && freshObservation(status?.observedAtUtc || status?.timestampUtc, nowUtc)
  );
}

// The current canonical status can retire an otherwise unexpired receipt.
// Do not detach nested positive evidence from its current worker or slot.
export function currentReadyBuildLaneCapacityReceipt(record, { statusId, route, nowUtc, staleAfterMs } = {}) {
  if (!record || record.kind !== SHARED_WORKSPACE_RECORD_KINDS.STATUS
      || !statusId || record.statusId !== statusId || record.status !== 'READY') return null;
  const receipt = record.capacityReceipt;
  if (!receipt || receipt.route !== route || receipt.workerId !== record.participantId
      || Date.parse(record.timestampUtc) !== Date.parse(receipt.observedAtUtc)) return null;
  const recordProof = validateSharedWorkspaceRecord(record, { nowMs: Date.parse(nowUtc), staleAfterMs });
  const receiptProof = validateBuildLaneCapacityReceipt(receipt, {
    repository: receipt.repository, taskClass: list(receipt.supportedTaskClasses)[0],
    nowUtc, sourceHead: receipt.sourceHead,
  });
  // This is a typed liveness prefilter, not source/operation authority. The
  // router still checks exact target, provenance and mission compatibility.
  return recordProof.valid && !recordProof.stale && receiptProof.valid ? receipt : null;
}

export async function readMissionControllerCapacityRoutingInput({
  root,
  repoRoot,
  nowUtc,
  readFileImpl = readFile,
  env = process.env,
} = {}) {
  const names = {
    codexStatus: 'codex-capacity-current.json',
    github: 'chatgpt-github-build-capacity-current.json',
    commander: 'desktop-commander-build-capacity-current.json',
    sovereign: 'sovereign-commander-build-capacity-current.json',
    forge: 'foundry-forge-build-capacity-current.json',
    forgeSidecar: 'foundry-forge-sidecar-current.json',
  };
  const resolved = Object.fromEntries(Object.entries(names).map(([key, file]) => [
    key,
    authorityPath(root, repoRoot, 'status', file),
  ]));
  if (Object.values(resolved).some((entry) => !entry.ok)) return null;
  const loaded = Object.fromEntries(await Promise.all(Object.entries(resolved).map(async ([key, entry]) => {
    const result = await readJson(entry.path, readFileImpl);
    return [key, result.present && !result.error ? result.value : null];
  })));
  const codexOpenAiCapacityProven = codexBuildCapacityProven(loaded.codexStatus, nowUtc);
  const githubLaneReceipt = currentReadyBuildLaneCapacityReceipt(loaded.github, {
    statusId: 'chatgpt-github-build-capacity-current', route: 'CHATGPT_GITHUB',
    nowUtc, staleAfterMs: OPENAI_CAPACITY_MAX_AGE_MS,
  });
  const chatgptGithubOpenAiCapacityProven = githubLaneReceipt !== null;
  const forcedOpenAiBlackout = environmentFlag(env?.STEPHANOS_OPENAI_BLACKOUT);
  const openAiBlackout = forcedOpenAiBlackout
    || (!codexOpenAiCapacityProven && !chatgptGithubOpenAiCapacityProven);
  return Object.freeze({
    nowUtc,
    codexStatus: loaded.codexStatus,
    githubLaneReceipt,
    desktopCommanderLaneReceipt: currentReadyBuildLaneCapacityReceipt(loaded.commander, {
      statusId: 'desktop-commander-build-capacity-current', route: 'DESKTOP_COMMANDER', nowUtc,
    }),
    sovereignCommanderLaneReceipt: currentReadyBuildLaneCapacityReceipt(loaded.sovereign, {
      statusId: 'sovereign-commander-build-capacity-current', route: 'SOVEREIGN_COMMANDER', nowUtc,
    }),
    forgeLaneReceipt: currentReadyBuildLaneCapacityReceipt(loaded.forge, {
      statusId: 'foundry-forge-build-capacity-current', route: 'FOUNDRY_FORGE', nowUtc,
    }),
    forgeSidecar: loaded.forgeSidecar?.forgeSidecar ?? loaded.forgeSidecar,
    preferNonOpenAi: true,
    openAiBlackout,
    openAiBlackoutReason: forcedOpenAiBlackout
      ? 'OPERATOR_FORCED_OPENAI_BLACKOUT'
      : openAiBlackout
        ? 'OPENAI_BUILD_CAPACITY_UNPROVEN'
        : '',
    openAiCapacityProven: Object.freeze({
      codex: codexOpenAiCapacityProven,
      chatgptGithub: chatgptGithubOpenAiCapacityProven,
    }),
  });
}

export async function readSourceMutationLease({
  root,
  repoRoot,
  nowUtc,
  readFileImpl = readFile,
} = {}) {
  const resolved = authorityPath(root, repoRoot, 'status', SOURCE_MUTATION_LEASE_FILE);
  if (!resolved.ok) return blockedRead(resolved.reason);
  const loaded = await readJson(resolved.path, readFileImpl);
  if (loaded.error) return blockedRead('SOURCE_MUTATION_LEASE_READ_FAILED', { errorCode: loaded.error.code || '' });
  if (!loaded.present) {
    return Object.freeze({
      ok: true,
      present: false,
      reason: 'SOURCE_MUTATION_LEASE_NOT_CLAIMED',
      record: null,
      validation: null,
      path: resolved.path,
    });
  }
  const validation = validateSourceMutationLease(loaded.value, { nowUtc });
  if (validation.valid) {
    const expectedRelease = createSourceMutationLeaseReleaseRecord(loaded.value, { timestampUtc: nowUtc });
    const releasePath = authorityPath(
      resolved.root,
      repoRoot,
      'status',
      `${expectedRelease.statusId}.json`,
    );
    if (!releasePath.ok) return blockedRead(releasePath.reason, { present: true, record: loaded.value, validation });
    const release = await readJson(releasePath.path, readFileImpl);
    if (release.error) {
      return blockedRead('SOURCE_MUTATION_LEASE_RELEASE_RECORD_READ_FAILED', {
        present: true,
        record: loaded.value,
        validation,
      });
    }
    if (release.present) {
      const exact = exactSourceMutationLeaseRelease(release.value, loaded.value, nowUtc);
      return Object.freeze({
        ok: false,
        present: true,
        reason: exact
          ? 'SOURCE_MUTATION_LEASE_RELEASE_MARKER_PRESENT'
          : 'SOURCE_MUTATION_LEASE_RELEASE_RECORD_CONFLICT',
        record: loaded.value,
        validation: Object.freeze({
          ...validation,
          active: false,
          stale: false,
          finalVerdict: 'SOURCE_MUTATION_LEASE_RELEASED',
        }),
        releaseRecord: release.value,
        path: resolved.path,
      });
    }
  }
  return Object.freeze({
    ok: validation.valid,
    present: true,
    reason: validation.finalVerdict,
    record: loaded.value,
    validation,
    path: resolved.path,
  });
}

// The host resolves the assignment from its authenticated owner record and performs
// the existing cross-writer compare-and-reserve operation. A queued receipt
// records intent only. No public handler accepts an assignment or an issuer.
export function createProgrammeConstructionAuthority({
  root, repoRoot, readAuthenticatedAssignment, reserveConstructionLane,
  resolveConstructionLaneReservation, resolveVerifierEvidence, resolveReadinessAuthoritySnapshot, nowMs,
}) {
  if (!root || typeof readAuthenticatedAssignment !== 'function' || typeof reserveConstructionLane !== 'function')
    throw new TypeError('A trusted Programme Authority host is required');

  const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const attemptId = (missionId, revision) => 'prepr-' + digest(['Cheekyfellastef/stephan-os', missionId, revision]);
  const hold = (code, reservationId) => Object.assign(new Error(code), {code, reservationId});

  const bindingDigest = (assignment, lane, issuedAt, expiresAt, inventoryFingerprint) =>
    digest([assignment.repository, assignment.issueNumber, assignment.missionId, assignment.revision,
      assignment.decisionSha256, assignment.proofRef, lane, issuedAt, expiresAt, inventoryFingerprint]);

  // Scope survives a lost acknowledgement. Only an authenticated host may
  // attest an effect. Expiry never proves that a writer actually stopped.
  async function observeAttempt(missionId, revision, prior) {
    if (typeof missionId !== 'string' || !missionId || !Number.isSafeInteger(revision) || revision < 1)
      throw new TypeError('Mission identity and revision are required');
    const reservationId = attemptId(missionId, revision);
    const unknown = {reservationId, effect:'UNPROVEN'};
    const history = prior ? null : await readCurrentExecutionReceipt(root, {leaseKey:reservationId}, {repoRoot});
    const record = prior || (history.ok && history.receipt);
    if (!record || record.phase !== intentPhase(missionId, revision)
        || record.workerId !== 'programme-authority' || record.sequence !== 1
        || record.repository !== 'Cheekyfellastef/stephan-os' || record.state !== 'queued'
        || record.executionId !== reservationId || record.leaseKey !== reservationId) return unknown;
    let assignment;
    try { assignment = structuredClone(await readAuthenticatedAssignment(missionId, revision)); }
    catch { return unknown; }
    const lane = assignment?.lane;
    const inventoryHash = record.proofRefs[1]?.match(/^inventory-([a-f0-9]{64})$/)?.[1];
    if (!inventoryHash || !lane || assignment.missionId !== missionId || assignment.revision !== revision
        || assignment.repository !== record.repository || assignment.issueNumber !== record.issueNumber
        || lane.id !== missionId || lane.branch !== record.branch || lane.headSha !== record.sourceHead
        || assignment.issuedAt !== record.timestampUtc || assignment.proofRef !== record.proofRefs[0]
        || record.proofRefs.length !== 2) return unknown;
    const binding = bindingDigest(assignment, lane, assignment.issuedAt, assignment.expiresAt, inventoryHash);
    if (record.receiptId !== 'intent-' + binding) return unknown;
    // A failed host lookup cannot erase an independently authenticated scope.
    // Until that binding is proven, no narrower exclusion would be safe.
    let observed;
    try { observed = await resolveConstructionLaneReservation({reservationId}); }
    catch { return {...unknown, lane}; }
    const bound = observed?.authenticated === true && observed.immutable === true
      && observed.reservationId === reservationId && isDeepStrictEqual(lane, observed.lane)
      && assignment.expiresAt === observed.expiresAt && assignment.issuedAt === observed.issuedAt
      && digest(observed.inventoryFingerprint ?? null) === inventoryHash && observed.bindingSha256 === binding;
    if (!bound) return {...unknown, lane};
    const now = nowMs();
    if (!Number.isFinite(now) || now < Date.parse(observed.issuedAt)) return {...unknown, lane};
    let effect = 'UNPROVEN';
    if (observed.active === true && (observed.disposition === undefined || observed.disposition === 'ACTIVE')
        && now < Date.parse(observed.expiresAt)) effect = 'ACTIVE_RESERVATION_OBSERVED';
    if (observed.active === false && observed.disposition === 'REFUSED') effect = 'REFUSAL_OBSERVED';
    if (observed.active === false && observed.disposition === 'RELEASED') effect = 'RELEASE_OBSERVED';
    return {reservationId, effect, lane, assignment, workerActionGrant:observed.workerActionGrant};
  }


  async function inspectReservationAttempt(id, revision) {
    const {reservationId, effect} = await observeAttempt(id, revision);
    return Object.freeze({reservationId, effect,
      sourceMutationAllowed:false, leaseIssued:false});
  }

  // Observation only: a live host must return the complete action grant in
  // its authenticated immutable reservation readback. The queue and intent
  // journal are never worker-affinity authorities. This is not execution or
  // pickup authorisation; the existing worker still owns those boundaries.
  async function inspectPrePrWorkerAdmission(input) {
    const verdict = (admissionProven, reason) => Object.freeze({
      admissionProven, reason, sourceMutationAllowed:false, leaseIssued:false, pickupProven:false,
    });
    if (!missionWorkerActionGrantsMatchV1(input, input))
      return verdict(false, 'PRE_PR_WORKER_GRANT_INVALID');
    try {
      const grant=structuredClone(input);
      if (grant.actionKind !== 'agent-handoff' || grant.prNumber !== null || grant.headSha !== null
          || grant.laneId !== grant.missionId || !grant.workerId || !grant.capacityReceiptId)
        return verdict(false, 'PRE_PR_WORKER_GRANT_INVALID');
      const observed = await observeAttempt(grant.missionId, grant.missionRevision);
      if (observed.effect !== 'ACTIVE_RESERVATION_OBSERVED')
        return verdict(false, 'PRE_PR_NATIVE_RESERVATION_UNPROVEN');
      if (observed.assignment.repository !== grant.repository || observed.assignment.issueNumber !== grant.issueNumber
          || observed.lane.branch !== grant.branch || observed.lane.baseSha !== grant.sourceRevision
          || !missionWorkerActionGrantsMatchV1(observed.workerActionGrant, grant))
        return verdict(false, 'PRE_PR_NATIVE_WORKER_AFFINITY_UNPROVEN');
      const current = structuredClone(await readAuthenticatedAssignment(grant.missionId));
      const now = nowMs();
      if (!isDeepStrictEqual(current, observed.assignment) || !Number.isFinite(now)
          || now < Date.parse(current.issuedAt) || now >= Date.parse(current.expiresAt))
        return verdict(false, 'PRE_PR_NATIVE_ASSIGNMENT_NOT_CURRENT');
      return verdict(true, 'PRE_PR_NATIVE_WORKER_AFFINITY_OBSERVED');
    } catch {
      return verdict(false, 'PRE_PR_NATIVE_RESERVATION_UNPROVEN');
    }
  }

  const intentPhase = (id, revision) => 'PRE_PR_RESERVATION_INTENT/' + id + '/' + revision;
  const reconcile = id => hold('CONSTRUCTION_RESERVATION_RECONCILE_ORIGINAL', id);

  // Serialize the check, durable intent, host CAS and readback with other
  // Programme Authority operations. The host must also fence external writers.
  async function reserveOnce(request) {
    const guarded = await withOriginalSourceLeaseFenceGuard(fence => reserveUnderGuard(request, fence), {root, repoRoot});
    if (!guarded?.accepted) {
      const original = guarded?.operationResult?.reservationId;
      if (original) throw reconcile(original);
      throw hold(guarded?.reason || 'CONSTRUCTION_RESERVATION_LOCK_UNPROVEN', null);
    }
    return guarded;
  }

  async function reserveUnderGuard(request, fence) {

    const {lane, lease, expectedInventoryFingerprint} = request;
    const current = structuredClone(await readAuthenticatedAssignment(lane.id));
    if (!Number.isSafeInteger(current?.revision) || current.revision < 1)
      throw hold('CONSTRUCTION_RESERVATION_INITIAL_ASSIGNMENT_INVALID', null);
    const assignment = structuredClone(await readAuthenticatedAssignment(lane.id, current.revision));
    if (!isDeepStrictEqual(current, assignment)) throw hold('CONSTRUCTION_RESERVATION_ASSIGNMENT_UNPROVEN', null);
    if (!assignment || assignment.repository !== 'Cheekyfellastef/stephan-os'
        || !Number.isSafeInteger(assignment.issueNumber) || assignment.issueNumber < 1
        || String(assignment.issueNumber) !== lane.goalId || assignment.missionId !== lane.id
        || !Number.isSafeInteger(assignment.revision) || assignment.revision < 1
        || !/^[a-f0-9]{64}$/.test(assignment.decisionSha256)
        || typeof assignment.proofRef !== 'string' || !assignment.proofRef
        || !isDeepStrictEqual(assignment.lane, lane)
        || assignment.issuedAt !== lease.issuedAt || assignment.expiresAt !== lease.expiresAt)
      throw new Error('CONSTRUCTION_RESERVATION_ASSIGNMENT_UNPROVEN');

    // Changing approval bytes or paths at the same revision must conflict
    // with the first receipt, never allocate a new attempt.
    const receiptRevision = assignment.revision;
    const reservationId = attemptId(lane.id, receiptRevision);
    const bindingSha256 = bindingDigest(assignment, lane, lease.issuedAt, lease.expiresAt, digest(expectedInventoryFingerprint));
    const receipt = createExecutionReceipt({
      repository:assignment.repository, issueNumber:assignment.issueNumber, prNumber:0,
      branch:lane.branch, sourceHead:lane.headSha, workerId:'programme-authority',
      workerType:'orchestration-engine', executionId:reservationId, leaseKey:reservationId,
      receiptId:'intent-' + bindingSha256, sequence:1, state:'queued', phase:intentPhase(lane.id, receiptRevision),
      timestampUtc:assignment.issuedAt, proofRefs:[assignment.proofRef, 'inventory-' + digest(expectedInventoryFingerprint)],
      expectedNextAction:'Reconcile the original reservation before any further source action.',
    });
    const existing = await readSourceMutationLease({root, repoRoot, nowUtc:new Date(nowMs()).toISOString()});
    if (!existing.ok || existing.present) throw hold('CONSTRUCTION_SOURCE_LEASE_NOT_CLEAR', reservationId);

    // A prior unknown write cannot be forgotten just because its revision
    // changed, its heartbeat expired or a caller supplied an empty inventory.
    const history = await readExecutionReceiptHistory(root, {}, {repoRoot});
    if (!history.ok) throw hold('CONSTRUCTION_RESERVATION_HISTORY_UNPROVEN', reservationId);
    const occupied = [];
    for (const prior of history.receipts) {
      if (!prior.phase.startsWith('PRE_PR_RESERVATION_INTENT')) continue;
      if (prior.executionId === reservationId) {
        if (prior.receiptId !== receipt.receiptId)
          throw hold('CONSTRUCTION_RESERVATION_INTENT_UNPROVEN', reservationId);
        throw reconcile(reservationId);
      }
      const [, id, rev] = prior.phase.split('/');
      if (!id || !Number.isSafeInteger(Number(rev)) || Number(rev) < 1
          || attemptId(id, Number(rev)) !== prior.executionId) throw reconcile(prior.executionId);
      const seen = await observeAttempt(id, Number(rev), prior);
      if (['REFUSAL_OBSERVED', 'RELEASE_OBSERVED'].includes(seen.effect)) continue;
      if (!seen.lane) throw reconcile(prior.executionId);
      occupied.push(seen.lane);
      const decision = authority.evaluateAdmission(lane, {
        constructionLanes:occupied, integrationLane:null,
        completedGoalIds:JSON.parse(expectedInventoryFingerprint).completedGoalIds,
      }, {maxLanes:request.maxLanes});
      if (decision.status !== 'ADMITTED') throw reconcile(prior.executionId);
    }
    const stillCurrent = async () => {
      try {
        const latest = await readAuthenticatedAssignment(lane.id);
        const now = nowMs();
        return isDeepStrictEqual(latest, assignment) && Number.isFinite(now)
          && now >= Date.parse(lease.issuedAt) && now < Date.parse(lease.expiresAt);
      } catch { return false; }
    };
    if (!await stillCurrent()) throw hold('CONSTRUCTION_RESERVATION_ASSIGNMENT_UNPROVEN', reservationId);
    const saved = await appendExecutionReceipt(root, receipt, {repoRoot});
    if (!saved.ok || !['EXECUTION_RECEIPT_APPENDED', 'EXECUTION_RECEIPT_ALREADY_APPENDED'].includes(saved.reason))
      throw new Error('CONSTRUCTION_RESERVATION_INTENT_UNPROVEN');

    if (saved.reason === 'EXECUTION_RECEIPT_ALREADY_APPENDED')
      throw hold('CONSTRUCTION_RESERVATION_RECONCILE_ORIGINAL', reservationId);
    // Only the first durable appender may enter the host. A lost reply is
    // ambiguous, so reconciliation below uses independent read-back.
    if (!await stillCurrent() || !await fence.verifyStillHeld()) throw reconcile(reservationId);
    let response;
    try {
      response = await reserveConstructionLane({...request, reservationId, bindingSha256,
        assignmentRef:assignment.proofRef, missionRevision:assignment.revision}, fence);
    } catch { /* Resolve only this attempt. */ }
    const observation = await inspectReservationAttempt(lane.id, receiptRevision);
    if (observation.effect === 'REFUSAL_OBSERVED')
      throw hold('CONSTRUCTION_RESERVATION_HOST_REFUSED', reservationId);
    if (!await stillCurrent() || !await fence.verifyStillHeld()
        || response?.accepted === false || observation.effect !== 'ACTIVE_RESERVATION_OBSERVED')
      throw hold('CONSTRUCTION_RESERVATION_EFFECT_UNPROVEN', reservationId);
    return {accepted:true, reservationId, inventoryFingerprint:expectedInventoryFingerprint};
  }

  const authority = createBoundedParallelConstructionAuthority({reserveConstructionLane:reserveOnce,
    resolveConstructionLaneReservation, resolveVerifierEvidence, resolveReadinessAuthoritySnapshot, nowMs});
  // A PR lease is workspace-wide. Use the same authenticated historical reader
  // as pre-PR admission and never acquire the operation guard recursively.
  const claim = (input, options = {}) => claimUnderProgrammeAuthority(input,
    {...options, root, repoRoot}, async prior => {
      const [, id, rev] = prior.phase.split('/');
      if (!id || !Number.isSafeInteger(Number(rev)) || Number(rev) < 1
          || attemptId(id, Number(rev)) !== prior.executionId) return false;
      const seen = await observeAttempt(id, Number(rev), prior);
      return ['REFUSAL_OBSERVED', 'RELEASE_OBSERVED'].includes(seen.effect);
    });
  return Object.freeze({...authority, inspectReservationAttempt, inspectPrePrWorkerAdmission, claimSourceMutationLease:claim});
}

export async function claimSourceMutationLease(input = {}, options = {}) {
  return claimUnderProgrammeAuthority(input, options, null);
}

async function claimUnderProgrammeAuthority(input = {}, options, confirmTerminal) {
  const nowUtc = safeNow(input.nowUtc ?? input.acquiredAtUtc);
  const requestedRepository = text(input.repository);
  const requestedPrNumber = positiveInteger(input.prNumber);
  if (!nowUtc || !parseRepository(requestedRepository) || !requestedPrNumber) {
    return Object.freeze({
      ok: false,
      claimed: false,
      reason: !nowUtc
        ? 'SOURCE_MUTATION_LEASE_CLAIM_TIME_INVALID'
        : !parseRepository(requestedRepository)
          ? 'SOURCE_MUTATION_LEASE_REPOSITORY_INVALID'
          : 'SOURCE_MUTATION_LEASE_PR_INVALID',
      record: null,
    });
  }
  const deps = dependencies(options);
  const layout = await ensureSharedWorkspaceLayout({ root: options.root, repoRoot: options.repoRoot });
  if (!layout.ok) return Object.freeze({ ok: false, claimed: false, reason: layout.reason, record: null });
  const resolved = authorityPath(layout.root, options.repoRoot, 'status', SOURCE_MUTATION_LEASE_FILE);
  if (!resolved.ok) return Object.freeze({ ok: false, claimed: false, reason: resolved.reason, record: null });
  return withSourceMutationLeaseOperationGuard({
    root: layout.root,
    repoRoot: options.repoRoot,
    deps,
    failure: { ok: false, claimed: false, record: null },
  }, async () => {
    const github = await githubEvidenceForLaneIdentity({
      repository: requestedRepository,
      prNumber: requestedPrNumber,
    }, options, deps);
    const canonicalRepository = text(github?.repository);
    const canonicalPrNumber = positiveInteger(github?.prNumber);
    const canonicalBranch = text(github?.headBranch);
    const canonicalHead = text(github?.headSha).toLowerCase();
    const githubValid = Boolean(
      github?.status === 'fetched'
      && canonicalRepository === requestedRepository
      && canonicalPrNumber === requestedPrNumber
      && github?.merged !== true
      && text(github?.prState).toUpperCase() === 'OPEN'
      && canonicalBranch
      && SHA_40.test(canonicalHead)
    );
    if (!githubValid) {
      return Object.freeze({
        ok: false,
        claimed: false,
        reason: 'SOURCE_MUTATION_LEASE_GITHUB_TRUTH_INVALID_OR_NON_ACTIVE',
        record: null,
        github,
      });
    }
    if ((text(input.branch) && text(input.branch) !== canonicalBranch)
      || (text(input.headSha) && text(input.headSha).toLowerCase() !== canonicalHead)) {
      return Object.freeze({
        ok: false,
        claimed: false,
        reason: 'SOURCE_MUTATION_LEASE_GITHUB_IDENTITY_MISMATCH',
        record: null,
        github,
      });
    }
    const record = createSourceMutationLeaseRecord({
      ...input,
      repository: canonicalRepository,
      prNumber: canonicalPrNumber,
      branch: canonicalBranch,
      headSha: canonicalHead,
      acquiredAtUtc: nowUtc,
    });
    const leaseValidation = validateSourceMutationLease(record, { nowUtc });
    const workspaceValidation = validateSharedWorkspaceRecord(record, { nowMs: Date.parse(nowUtc) });
    if (!leaseValidation.valid || !leaseValidation.active || !workspaceValidation.valid) {
      return Object.freeze({
        ok: false,
        claimed: false,
        reason: leaseValidation.errors[0] || workspaceValidation.refusalReason || 'SOURCE_MUTATION_LEASE_INVALID',
        record,
        leaseValidation,
        workspaceValidation,
        github,
      });
    }
    try { await assertOriginalSourceAttemptNotFenced(record.laneId, { env: options.env }); }
    catch { return Object.freeze({ ok: false, claimed: false, reason: 'ORIGINAL_SOURCE_ATTEMPT_FENCED_OR_UNOBSERVABLE' }); }
    // Both admission directions inspect durable intent while holding the same
    // source guard. An absent host, expiry or a missing reply cannot free it.
    const history = await readExecutionReceiptHistory(layout.root, {}, {repoRoot:options.repoRoot});
    if (!history.ok) return Object.freeze({
      ok:false, claimed:false, reason:'CONSTRUCTION_RESERVATION_HISTORY_UNPROVEN', record:null,
    });
    for (const prior of history.receipts) {
      if (!prior.phase.startsWith('PRE_PR_RESERVATION_INTENT')) continue;
      let terminal = false;
      try { terminal = await confirmTerminal?.(prior); }
      catch { /* Unavailable independent readback retains the original reservation. */ }
      if (terminal !== true) return Object.freeze({
        ok:false, claimed:false, reason:'CONSTRUCTION_RESERVATION_RECONCILE_ORIGINAL',
        reservationId:prior.executionId, record:null,
      });
    }
    const releaseMarker = createSourceMutationLeaseReleaseRecord(record, { timestampUtc: nowUtc });
    const releaseMarkerPath = authorityPath(
      layout.root,
      options.repoRoot,
      'status',
      `${releaseMarker.statusId}.json`,
    );
    if (!releaseMarkerPath.ok) {
      return Object.freeze({ ok: false, claimed: false, reason: releaseMarkerPath.reason, record });
    }
    const priorRelease = await readJson(releaseMarkerPath.path, deps.readFile);
    if (priorRelease.error) {
      return Object.freeze({
        ok: false,
        claimed: false,
        reason: 'SOURCE_MUTATION_LEASE_RELEASE_RECORD_READ_FAILED',
        record,
      });
    }
    if (priorRelease.present) {
      return Object.freeze({
        ok: false,
        claimed: false,
        reason: 'SOURCE_MUTATION_LEASE_IDENTITY_ALREADY_RELEASED',
        record,
        leaseSeizureAllowed: false,
        github,
      });
    }
    try {
      await deps.writeFile(resolved.path, `${JSON.stringify(record, null, 2)}\n`, {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600,
      });
      return Object.freeze({
        schemaVersion: PROGRAMME_AUTHORITY_SERVICE_SCHEMA,
        ok: true,
        claimed: true,
        idempotent: false,
        reason: 'SOURCE_MUTATION_LEASE_CLAIMED',
        record,
        path: resolved.path,
        leaseSeizureAllowed: false,
      });
    } catch (error) {
      if (error?.code !== 'EEXIST') {
        return Object.freeze({ ok: false, claimed: false, reason: 'SOURCE_MUTATION_LEASE_WRITE_FAILED', errorCode: error?.code || '', record });
      }
    }
    const existing = await readSourceMutationLease({
      root: layout.root,
      repoRoot: options.repoRoot,
      nowUtc,
      readFileImpl: deps.readFile,
    });
    if (!existing.ok) {
      return Object.freeze({
        ok: false,
        claimed: false,
        reason: existing.reason,
        existing,
        leaseSeizureAllowed: false,
      });
    }
    const exact = validateSourceMutationLease(existing.record, {
      nowUtc,
      expected: {
        leaseId: record.leaseId,
        laneId: record.laneId,
        repository: record.repository,
        issueNumber: record.issueNumber,
        prNumber: record.prNumber,
        branch: record.branch,
        headSha: record.headSha,
        ownerId: record.ownerId,
      },
    });
    if (exact.valid && exact.active) {
      return Object.freeze({
        schemaVersion: PROGRAMME_AUTHORITY_SERVICE_SCHEMA,
        ok: true,
        claimed: false,
        idempotent: true,
        reason: 'SOURCE_MUTATION_LEASE_ALREADY_CLAIMED_BY_EXACT_OWNER',
        record: existing.record,
        path: existing.path,
        leaseSeizureAllowed: false,
      });
    }
    return Object.freeze({
      ok: false,
      claimed: false,
      idempotent: false,
      reason: exact.valid
        ? 'SOURCE_MUTATION_LEASE_STALE_REQUIRES_RECONCILIATION'
        : 'SOURCE_MUTATION_LEASE_ALREADY_OWNED',
      existing,
      exactBindingErrors: exact.errors,
      leaseSeizureAllowed: false,
    });
  });
}

export async function renewSourceMutationLease(input = {}, options = {}) {
  const deps = dependencies(options);
  const layout = await ensureSharedWorkspaceLayout({ root: options.root, repoRoot: options.repoRoot });
  if (!layout.ok) return Object.freeze({ ok: false, renewed: false, reason: layout.reason });
  return withSourceMutationLeaseOperationGuard({
    root: layout.root,
    repoRoot: options.repoRoot,
    deps,
    failure: { ok: false, renewed: false },
  }, async () => {
    const current = await readSourceMutationLease({
      root: layout.root,
      repoRoot: options.repoRoot,
      nowUtc: input.nowUtc,
      readFileImpl: deps.readFile,
    });
    if (!current.ok || !current.present) {
      return Object.freeze({ ok: false, renewed: false, reason: current.reason, current });
    }
    try { await assertOriginalSourceAttemptNotFenced(current.record.laneId, { env: options.env }); }
    catch { return Object.freeze({ ok: false, renewed: false, reason: 'ORIGINAL_SOURCE_ATTEMPT_FENCED_OR_UNOBSERVABLE' }); }
    const renewal = renewSourceMutationLeaseRecord(current.record, input);
    if (!renewal.ok) return Object.freeze({ ok: false, renewed: false, reason: renewal.reason, current, renewal });
    const github = await githubEvidenceForLaneIdentity(current.record, options, deps);
    const githubActive = Boolean(
      github?.status === 'fetched'
      && text(github.repository) === current.record.repository
      && positiveInteger(github.prNumber) === current.record.prNumber
      && github.merged !== true
      && text(github.prState).toUpperCase() === 'OPEN'
      && text(github.headBranch)
      && SHA_40.test(text(github.headSha))
    );
    if (!githubActive) {
      return Object.freeze({
        ok: false,
        renewed: false,
        reason: 'SOURCE_MUTATION_LEASE_RENEWAL_GITHUB_TRUTH_INVALID_OR_NON_ACTIVE',
        current,
        renewal,
        github,
      });
    }
    if (
      text(github.headBranch) !== current.record.branch
      || text(github.headSha).toLowerCase() !== current.record.headSha
    ) {
      return Object.freeze({
        ok: false,
        renewed: false,
        reason: 'SOURCE_MUTATION_LEASE_RENEWAL_GITHUB_IDENTITY_MISMATCH',
        current,
        renewal,
        github,
      });
    }
    const write = await deps.writeAtomicJson(
      layout.root,
      ['status', SOURCE_MUTATION_LEASE_FILE],
      renewal.record,
      { repoRoot: options.repoRoot, nowMs: Date.parse(input.nowUtc) },
    );
    return Object.freeze({
      ok: write.ok === true,
      renewed: write.ok === true,
      reason: write.ok ? 'SOURCE_MUTATION_LEASE_RENEWED_AND_PUBLISHED' : write.reason,
      record: renewal.record,
      write,
    });
  });
}

// Reuses the canonical operation lock; callers already hold the mission lock.
export async function withOriginalSourceLeaseFenceGuard(operation, options = {}) {
  const deps = dependencies(options);
  const layout = await ensureSharedWorkspaceLayout({ root: options.root, repoRoot: options.repoRoot });
  if (!layout.ok) throw new Error(layout.reason);
  return withSourceMutationLeaseOperationGuard({
    root: layout.root, repoRoot: options.repoRoot, deps,
    failure: { ok: false, reason: 'ORIGINAL_SOURCE_LEASE_FENCE_LOCK_UNAVAILABLE' },
  }, operation);
}

export async function releaseSourceMutationLease(expected = {}, options = {}) {
  const deps = dependencies(options);
  const nowUtc = safeNow(expected.nowUtc);
  const expectedIdentity = terminalIdentity(expected);
  if (!nowUtc || !expectedIdentity.complete) {
    return Object.freeze({
      ok: false,
      released: false,
      reason: !nowUtc
        ? 'SOURCE_MUTATION_LEASE_RELEASE_TIME_INVALID'
        : 'SOURCE_MUTATION_LEASE_RELEASE_IDENTITY_INCOMPLETE',
      releaseOnlyExactLease: true,
    });
  }
  const layout = await ensureSharedWorkspaceLayout({ root: options.root, repoRoot: options.repoRoot });
  if (!layout.ok) return Object.freeze({ ok: false, released: false, reason: layout.reason, releaseOnlyExactLease: true });
  return withSourceMutationLeaseOperationGuard({
    root: layout.root,
    repoRoot: options.repoRoot,
    deps,
    failure: { ok: false, released: false, releaseOnlyExactLease: true },
  }, async () => {
    const expectedReleaseRecord = createSourceMutationLeaseReleaseRecord(expectedIdentity, { timestampUtc: nowUtc });
    const releaseRecordPath = authorityPath(
      layout.root,
      options.repoRoot,
      'status',
      `${expectedReleaseRecord.statusId}.json`,
    );
    if (!releaseRecordPath.ok) {
      return Object.freeze({ ok: false, released: false, reason: releaseRecordPath.reason, releaseOnlyExactLease: true });
    }
    const existingRelease = await readJson(releaseRecordPath.path, deps.readFile);
    if (existingRelease.error) {
      return Object.freeze({
        ok: false,
        released: false,
        reason: 'SOURCE_MUTATION_LEASE_RELEASE_RECORD_READ_FAILED',
        releaseOnlyExactLease: true,
      });
    }
    const current = await readSourceMutationLease({
      root: layout.root,
      repoRoot: options.repoRoot,
      nowUtc,
      readFileImpl: deps.readFile,
    });
    if (expected.originalLeaseDigest !== undefined
        && ((current.present && createHash('sha256').update(JSON.stringify(current.record)).digest('hex') !== expected.originalLeaseDigest)
          || (existingRelease.present && existingRelease.value.originalLeaseDigest !== expected.originalLeaseDigest))) {
      return Object.freeze({ ok: false, released: false, reason: 'SOURCE_MUTATION_LEASE_RELEASE_RECORD_CHANGED' });
    }
    if (
      current.present
      && current.reason === 'SOURCE_MUTATION_LEASE_RELEASE_MARKER_PRESENT'
      && existingRelease.present
      && exactSourceMutationLeaseRelease(existingRelease.value, current.record, nowUtc)
    ) {
      try {
        await deps.unlink(current.path);
        return Object.freeze({
          ok: true,
          released: true,
          idempotent: true,
          recoveredInterruptedRelease: true,
          reason: 'SOURCE_MUTATION_LEASE_RELEASE_COMPLETED_FROM_DURABLE_MARKER',
          releaseRecord: existingRelease.value,
          releaseOnlyExactLease: true,
        });
      } catch (error) {
        if (error?.code === 'ENOENT') {
          return Object.freeze({
            ok: true,
            released: false,
            idempotent: true,
            recoveredInterruptedRelease: true,
            reason: 'SOURCE_MUTATION_LEASE_ALREADY_RELEASED',
            releaseRecord: existingRelease.value,
            releaseOnlyExactLease: true,
          });
        }
        return Object.freeze({
          ok: false,
          released: false,
          reason: 'SOURCE_MUTATION_LEASE_RELEASE_RECOVERY_FAILED',
          errorCode: error?.code || '',
          releaseOnlyExactLease: true,
        });
      }
    }
    if (current.ok && !current.present) {
      if (!existingRelease.present || !exactSourceMutationLeaseRelease(existingRelease.value, expectedIdentity, nowUtc)) {
        return Object.freeze({
          ok: false,
          released: false,
          idempotent: false,
          reason: 'SOURCE_MUTATION_LEASE_RELEASE_EVIDENCE_MISSING_OR_CONFLICTING',
          releaseOnlyExactLease: true,
        });
      }
      return Object.freeze({
        ok: true,
        released: false,
        idempotent: true,
        reason: 'SOURCE_MUTATION_LEASE_ALREADY_RELEASED',
        releaseRecord: existingRelease.value,
        releaseOnlyExactLease: true,
      });
    }
    if (!current.ok) return Object.freeze({ ok: false, released: false, reason: current.reason, current });
    if (expected.originalLeaseDigest !== undefined
        && createHash('sha256').update(JSON.stringify(current.record)).digest('hex') !== expected.originalLeaseDigest) {
      return Object.freeze({ ok: false, released: false, reason: 'SOURCE_MUTATION_LEASE_RELEASE_RECORD_CHANGED' });
    }
    const validation = validateSourceMutationLease(current.record, {
      nowUtc,
      expected: expectedIdentity,
    });
    if (!validation.valid) {
      return Object.freeze({
        ok: false,
        released: false,
        reason: 'SOURCE_MUTATION_LEASE_RELEASE_BINDING_MISMATCH',
        validation,
        releaseOnlyExactLease: true,
      });
    }
    const releaseRecord = { ...createSourceMutationLeaseReleaseRecord(current.record, { timestampUtc: nowUtc }),
      ...(expected.originalLeaseDigest !== undefined ? { originalLeaseDigest: expected.originalLeaseDigest } : {}) };
    let releasePublication;
    if (existingRelease.present) {
      if (!exactSourceMutationLeaseRelease(existingRelease.value, current.record, nowUtc)) {
        return Object.freeze({
          ok: false,
          released: false,
          reason: 'SOURCE_MUTATION_LEASE_RELEASE_RECORD_CONFLICT',
          releaseOnlyExactLease: true,
        });
      }
      releasePublication = Object.freeze({
        ok: true,
        idempotent: true,
        reason: 'SOURCE_MUTATION_LEASE_RELEASE_RECORD_ALREADY_PUBLISHED',
        path: releaseRecordPath.path,
      });
    } else {
      releasePublication = await deps.writeAtomicJson(
        layout.root,
        ['status', `${releaseRecord.statusId}.json`],
        releaseRecord,
        { repoRoot: options.repoRoot, nowMs: Date.parse(nowUtc),
          durable: expected.originalLeaseDigest !== undefined },
      );
      if (!releasePublication.ok) {
        return Object.freeze({
          ok: false,
          released: false,
          reason: releasePublication.reason,
          releasePublication,
          releaseOnlyExactLease: true,
        });
      }
    }
    try {
      await deps.unlink(current.path);
      return Object.freeze({
        schemaVersion: PROGRAMME_AUTHORITY_SERVICE_SCHEMA,
        ok: true,
        released: true,
        idempotent: false,
        reason: 'SOURCE_MUTATION_LEASE_RELEASED',
        leaseId: current.record.leaseId,
        laneId: current.record.laneId,
        headSha: current.record.headSha,
        releaseRecord,
        releasePublication,
        releaseOnlyExactLease: true,
      });
    } catch (error) {
      if (error?.code === 'ENOENT') {
        return Object.freeze({
          ok: true,
          released: false,
          idempotent: true,
          reason: 'SOURCE_MUTATION_LEASE_ALREADY_RELEASED',
          releaseRecord,
          releasePublication,
          releaseOnlyExactLease: true,
        });
      }
      return Object.freeze({
        ok: false,
        released: false,
        reason: 'SOURCE_MUTATION_LEASE_RELEASE_FAILED',
        errorCode: error?.code || '',
      });
    }
  });
}

export async function readProgrammeControllerHeartbeat({
  root,
  repoRoot,
  nowUtc,
  maxAgeMs,
  expectedSourceRevision,
  readFileImpl = readFile,
} = {}) {
  const resolved = authorityPath(root, repoRoot, 'status', PROGRAMME_CONTROLLER_HEARTBEAT_FILE);
  if (!resolved.ok) return blockedRead(resolved.reason);
  const loaded = await readJson(resolved.path, readFileImpl);
  if (loaded.error) return blockedRead('PROGRAMME_CONTROLLER_HEARTBEAT_READ_FAILED', { errorCode: loaded.error.code || '' });
  if (!loaded.present) return blockedRead('PROGRAMME_CONTROLLER_HEARTBEAT_MISSING', { path: resolved.path });
  const projection = projectProgrammeControllerHeartbeat(loaded.value, {
    nowUtc: nowUtc === undefined ? new Date().toISOString() : nowUtc,
    maxAgeMs,
    expectedSourceRevision,
  });
  return Object.freeze({
    ok: projection.valid,
    present: true,
    reason: projection.finalVerdict,
    record: loaded.value,
    projection,
    path: resolved.path,
  });
}

export async function publishProgrammeControllerHeartbeat(input = {}, options = {}) {
  const timestampUtc = safeNow(input.timestampUtc);
  const record = createProgrammeControllerHeartbeat({ ...input, timestampUtc });
  const projection = projectProgrammeControllerHeartbeat(record, {
    nowUtc: timestampUtc,
    maxAgeMs: options.maxAgeMs,
  });
  if (!projection.valid) return Object.freeze({ ok: false, reason: projection.errors[0], record, projection });
  const write = await dependencies(options).writeAtomicJson(
    options.root,
    ['status', PROGRAMME_CONTROLLER_HEARTBEAT_FILE],
    record,
    { repoRoot: options.repoRoot, nowMs: Date.parse(timestampUtc) },
  );
  return Object.freeze({
    ok: write.ok === true,
    reason: write.ok ? 'PROGRAMME_CONTROLLER_HEARTBEAT_PUBLISHED' : write.reason,
    record,
    projection,
    write,
  });
}

async function readMissionWorkerHeartbeat(options, deps, nowUtc, expectedHeadSha) {
  const paths = resolveCanonicalMissionWorkerPaths({
    env: options.env || process.env,
    home: options.home,
  });
  const loaded = await readJson(paths.heartbeatPath, deps.readFile);
  if (loaded.error || !loaded.present) {
    return Object.freeze({
      ok: false,
      record: null,
      projection: Object.freeze({
        valid: false,
        fresh: false,
        errors: Object.freeze([loaded.error ? 'worker-heartbeat-read-failed' : 'worker-heartbeat-missing']),
        controllerHeartbeatAuthority: false,
        finalVerdict: 'MISSION_WORKER_HEARTBEAT_BLOCKED',
      }),
      path: paths.heartbeatPath,
    });
  }
  return Object.freeze({
    ok: true,
    record: loaded.value,
    projection: projectMissionWorkerHeartbeat(loaded.value, {
      nowUtc: options.nowUtc === undefined ? new Date().toISOString() : nowUtc,
      maxAgeMs: options.workerHeartbeatMaxAgeMs,
      expectedRepositoryRoot: paths.repositoryRoot,
      expectedHeadSha,
    }),
    path: paths.heartbeatPath,
  });
}

function isAffirmativeProofRecord(record) {
  return Boolean(
    record
    && validateSharedWorkspaceRecord(record).valid
    && record.kind === 'stephanos.shared_workspace.proof'
    && AFFIRMATIVE_PROOF_STATUSES.has(text(record.status).toUpperCase())
  );
}

function canonicalPositiveAlias(values) {
  const supplied = values.filter((value) => (
    value !== undefined
    && value !== null
    && String(value).trim()
  ));
  if (!supplied.length) return null;
  const normalized = supplied.map(positiveInteger);
  if (normalized.some((value) => !value)) return null;
  const uniqueValues = [...new Set(normalized)];
  return uniqueValues.length === 1 ? uniqueValues[0] : null;
}

function canonicalShaAlias(values) {
  const supplied = values.filter((value) => (
    value !== undefined
    && value !== null
    && String(value).trim()
  ));
  if (!supplied.length) return null;
  const normalized = supplied.map((value) => text(value).toLowerCase());
  if (normalized.some((value) => !SHA_40.test(value))) return null;
  const uniqueValues = [...new Set(normalized)];
  return uniqueValues.length === 1 ? uniqueValues[0] : null;
}

function canonicalTextAlias(values, normalize = text) {
  const supplied = values.filter((value) => (
    value !== undefined
    && value !== null
    && String(value).trim()
  ));
  if (!supplied.length) return null;
  const normalized = supplied.map(normalize);
  if (normalized.some((value) => !value)) return null;
  const uniqueValues = [...new Set(normalized)];
  return uniqueValues.length === 1 ? uniqueValues[0] : null;
}

function canonicalRecordAlias(record, keys, canonicalize) {
  const values = [];
  for (const key of keys) {
    if (!hasOwn(record, key)) continue;
    const value = record[key];
    if (value === undefined || value === null || !String(value).trim()) return null;
    values.push(value);
  }
  return values.length ? canonicalize(values) : null;
}

export function buildAffirmativeSchedulerProofSources(workspaceFeed, executionReceipt, options = {}) {
  const records = list(workspaceFeed?.records?.proofRecords);
  const proofHeadShas = [];
  const proofReceipts = [];
  const proofRefs = [];
  const nowUtc = safeNow(options.nowUtc);
  const nowMs = nowUtc ? Date.parse(nowUtc) : null;
  const maxProofAgeMs = Number.isFinite(options.maxProofAgeMs)
    ? Math.max(0, Math.floor(options.maxProofAgeMs))
    : DEFAULT_STALE_AFTER_MS;
  for (const record of records) {
    if (!isAffirmativeProofRecord(record)) continue;
    const proofTimestampUtc = safeNow(record.timestampUtc);
    const proofTimestampMs = proofTimestampUtc ? Date.parse(proofTimestampUtc) : null;
    if (
      nowMs === null
      || proofTimestampMs === null
      || proofTimestampMs - nowMs > MAX_PROGRAMME_PROGRESS_FUTURE_SKEW_MS
      || nowMs - proofTimestampMs > maxProofAgeMs
    ) continue;
    const headSha = canonicalRecordAlias(record, ['headSha', 'sourceHead'], canonicalShaAlias);
    const issue = canonicalRecordAlias(record, ['issueNumber', 'relatedIssue'], canonicalPositiveAlias);
    const activePr = canonicalRecordAlias(record, ['prNumber', 'relatedPr'], canonicalPositiveAlias);
    const repository = canonicalRecordAlias(
      record,
      ['repository', 'repositoryFullName'],
      (values) => canonicalTextAlias(values, (value) => text(value).toLowerCase()),
    );
    const branch = canonicalRecordAlias(record, ['branch', 'headBranch'], canonicalTextAlias);
    if (!issue || !activePr || !/^[0-9a-f]{40}$/.test(headSha) || !repository || !branch) continue;
    proofHeadShas.push(headSha);
    proofReceipts.push({ issue, activePr, headSha, repository, branch });
    proofRefs.push(...list(record.proofRefs), ...list(record.refs));
  }
  if (executionReceipt?.state === 'completed') proofRefs.push(...list(executionReceipt.proofRefs));
  return Object.freeze({
    records: Object.freeze(records),
    proofHeadShas: Object.freeze([...new Set(proofHeadShas)]),
    proofReceipts: Object.freeze(proofReceipts),
    proofRefs: Object.freeze([...new Set(proofRefs.map(String).map((value) => value.trim()).filter(Boolean))]),
  });
}

async function githubEvidenceForLaneIdentity(identity, options, deps, authOverride) {
  const repository = parseRepository(identity?.repository);
  if (!repository) return { status: 'error', source: 'github-api', recommendedNextAction: 'Lane repository identity is invalid.' };
  const auth = authOverride === undefined
    ? await resolveProgrammeGithubAuth(options, deps)
    : authOverride;
  if (!auth.configured) {
    return {
      status: 'error',
      source: 'github-api',
      repository: identity.repository,
      prNumber: identity.prNumber,
      recommendedNextAction: 'GitHub read authority is unavailable.',
    };
  }
  return deps.fetchGithubPrEvidence({
    owner: repository.owner,
    repo: repository.repo,
    prNumber: identity.prNumber,
    auth,
    ghTokenProvider: options.ghTokenProvider,
    fetchImpl: options.testOnly === true ? options.fetchImpl : undefined,
  });
}

function holdProjection(nowUtc, reason, additions = {}) {
  return buildAuthoritativeProgrammeProjection({
    nowUtc,
    workspaceFeed: additions.workspaceFeed,
    lane: additions.lane,
    mutationLease: additions.mutationLease,
    controllerHeartbeatProjection: additions.controllerHeartbeatProjection,
    workerHeartbeatProjection: additions.workerHeartbeatProjection,
    executionReceipt: additions.executionReceipt,
    battleBridgeProofs: additions.battleBridgeProofs,
    runtimeHealthRecords: additions.runtimeHealthRecords,
    scheduler: additions.scheduler,
    criticalBacklog: additions.criticalBacklog,
    machineryInventory: additions.machineryInventory,
    receiptId: additions.receiptId,
    additionalBlockers: [`service:${reason}`],
    sourceConstructionMode: 'production-contracts',
  });
}

export async function readAuthoritativeProgrammeProjection(options = {}) {
  const deps = dependencies(options);
  const suppliedNow = options.nowUtc === undefined ? '' : safeNow(options.nowUtc);
  let nowUtc = suppliedNow || new Date().toISOString();
  const primaryRequirement = projectPrimaryOwnerCommentReadRequirementV1(options.requiredPrimaryOwnerCommentIssueNumbers);
  if (!primaryRequirement.valid) return holdProjection(nowUtc, 'PRIMARY_OWNER_READ_REQUIREMENT_INVALID');
  if (options.nowUtc !== undefined && !suppliedNow) {
    const projection = holdProjection(nowUtc, 'PROGRAMME_OBSERVATION_TIME_INVALID');
    return Object.freeze({
      ...projection,
      productionSourcesConstructed: true,
      dependencyInjectionUsed: options.dependencies ? true : false,
    });
  }
  const workspaceConfig = await deps.validateWorkspaceConfig({
    root: options.root,
    repoRoot: options.repoRoot,
    env: options.env || process.env,
  });
  if (!workspaceConfig.ok) {
    const projection = holdProjection(nowUtc, workspaceConfig.reason);
    return Object.freeze({
      ...projection,
      productionSourcesConstructed: true,
      workspaceConfig,
    });
  }
  const root = workspaceConfig.root;
  const selector = requestedLaneSelector(options);
  const missionWorkerPaths = resolveCanonicalMissionWorkerPaths({
    env: options.env || process.env,
    home: options.home,
  });
  const repositoryHeadRead = await deps.readRepositoryHead({
    repositoryRoot: missionWorkerPaths.repositoryRoot,
  });
  const repositoryHeadValid = Boolean(
    repositoryHeadRead.ok
    && repositoryHeadRead.branch === 'main'
    && SHA_40.test(text(repositoryHeadRead.headSha)),
  );
  const expectedSourceRevision = repositoryHeadValid ? repositoryHeadRead.headSha : 'invalid';
  const [
    leaseRead,
    controllerHeartbeatRead,
    workspaceFeed,
    missionRecords,
  ] = await Promise.all([
    readSourceMutationLease({ root, repoRoot: options.repoRoot, nowUtc, readFileImpl: deps.readFile }),
    readProgrammeControllerHeartbeat({
      root,
      repoRoot: options.repoRoot,
      nowUtc: suppliedNow ? nowUtc : undefined,
      maxAgeMs: options.controllerHeartbeatMaxAgeMs,
      expectedSourceRevision,
      readFileImpl: deps.readFile,
    }),
    deps.readWorkspaceFeed({
      root,
      repoRoot: options.repoRoot,
      nowMs: suppliedNow ? Date.parse(nowUtc) : undefined,
      staleAfterMs: options.workspaceStaleAfterMs,
    }),
    deps.listMissionRecords({
      root: options.orchestratorRoot,
      snapshotRoot: options.snapshotRoot,
      env: options.env || process.env,
    }),
  ]);
  const workerHeartbeatRead = await readMissionWorkerHeartbeat(
    options,
    deps,
    nowUtc,
    expectedSourceRevision,
  );
  let githubAuth = null;
  let githubGoalEstateRead = options.testOnly === true
    ? null
    : await readGithubGoalEstateSharedSnapshot({ ...options, root, nowUtc });
  if (!githubGoalEstateRead) {
    githubAuth = await resolveProgrammeGithubAuth(options, deps);
    githubGoalEstateRead = await observeGithubGoalEstate({
      ...options,
      root,
      priorGoalRecords: workspaceFeed?.records?.goalRecords,
    }, deps, nowUtc, githubAuth);
  }
  const goalMirrorEstate = buildGithubGoalMirrorEstate(
    workspaceFeed?.records?.goalRecords,
    githubGoalEstateRead,
    nowUtc,
    { maxOutageMs: options.goalMirrorMaxOutageMs },
  );
  const goalMirrorPublication = await publishGithubGoalMirrorEstate(goalMirrorEstate, {
    ...options,
    root,
    repoRoot: options.repoRoot,
  });
  const effectiveWorkspaceFeed = goalMirrorEstate.ok === true
    ? await deps.readWorkspaceFeed({
      root,
      repoRoot: options.repoRoot,
      nowMs: suppliedNow ? Date.parse(nowUtc) : undefined,
      staleAfterMs: options.workspaceStaleAfterMs,
    })
    : workspaceFeed;

  const releasedLeaseIsSafelyInactive = Boolean(
    !leaseRead.ok
    && leaseRead.present
    && leaseRead.reason === 'SOURCE_MUTATION_LEASE_RELEASE_MARKER_PRESENT'
    && leaseRead.validation?.valid === true
    && leaseRead.validation?.active === false
    && leaseRead.validation?.finalVerdict === 'SOURCE_MUTATION_LEASE_RELEASED'
    && leaseRead.releaseRecord,
  );
  const lease = releasedLeaseIsSafelyInactive
    ? null
    : (leaseRead.present ? leaseRead.record : null);
  const elasticMissionPhaseBinding = lease
    ? projectElasticMissionPhaseBindingV1(lease, missionRecords)
    : null;
  const githubIdentity = lease ?? (selector.complete ? selector : null);
  if (githubIdentity && !githubAuth) githubAuth = await resolveProgrammeGithubAuth(options, deps);
  const github = githubIdentity
    ? await githubEvidenceForLaneIdentity(githubIdentity, options, deps, githubAuth)
    : null;
  const executionRead = lease
    ? await deps.readCurrentExecutionReceipt(root, {
      leaseKey: lease.leaseId,
      repository: lease.repository,
      issueNumber: lease.issueNumber,
      branch: lease.branch,
      expectedHead: lease.headSha,
    }, { repoRoot: options.repoRoot, nowMs: Date.parse(nowUtc) })
    : null;
  const executionReceipt = executionRead?.receipt ?? null;
  if (!suppliedNow) nowUtc = new Date().toISOString();
  const proof = buildAffirmativeSchedulerProofSources(effectiveWorkspaceFeed, executionReceipt, {
    nowUtc,
    maxProofAgeMs: options.workspaceStaleAfterMs,
  });
  const lane = githubIdentity
    ? buildCanonicalImplementationLaneProjection({
      laneId: selector.laneId || lease?.laneId,
      issueNumber: selector.issueNumber ?? lease?.issueNumber,
      prNumber: selector.prNumber ?? lease?.prNumber,
      headSha: lease?.headSha ?? github?.headSha,
      branch: lease?.branch ?? github?.headBranch,
      repository: selector.repository || lease?.repository,
      github,
      mutationLease: lease,
      elasticMissionPhaseBinding,
      executionReceipt,
      proofRefs: proof.proofRefs,
      nowUtc,
    })
    : null;
  const criticalMissionPolicy = projectSelfHostingCriticalMissionRecords(missionRecords);
  const criticalBacklog = Object.freeze({
    ...deps.buildCriticalBacklogProjection({
      backlog: SELF_HOSTING_CRITICAL_BACKLOG,
      missionRecords: criticalMissionPolicy.schedulableMissionRecords,
    }),
    nonBlockingMissionAcceptances: criticalMissionPolicy.nonBlockingMissionAcceptances,
    nonBlockingPersistedMissionIds: criticalMissionPolicy.nonBlockingPersistedMissionIds,
  });
  if (!suppliedNow) nowUtc = new Date().toISOString();
  const goalMirrorAdmission = projectGoalMirrorAdmissionSnapshot(goalMirrorEstate, goalMirrorPublication, effectiveWorkspaceFeed, nowUtc);
  const effectiveGoalRecords = applyGoalClosureReceipts(
    goalMirrorAdmission.goalRecords,
    effectiveWorkspaceFeed?.records?.receiptRecords,
    githubGoalEstateRead,
  );
  const schedulerGoals = buildSchedulerGoalsFromProgrammeSources({
    nowUtc,
    lane,
    goalRecords: effectiveGoalRecords,
    trustedOperatorApprovalReceipts: github?.trustedOperatorApprovalReceipts,
    criticalBacklog,
  });
  const schedulerInput = {
    now: nowUtc,
    goals: schedulerGoals.goals,
    proofHeadShas: proof.proofHeadShas,
    proofReceipts: proof.proofReceipts,
    proofRefs: proof.proofRefs,
    correlationId: text(options.correlationId, `programme-${nowUtc.replace(/[^0-9]/g, '').slice(0, 14)}`),
  };
  const scheduler = deps.buildMissionScheduler(schedulerInput);
  const logicalGoalControllerFabric = projectLogicalGoalControllerFabric({
    scheduler,
    observedAtUtc: nowUtc,
    repository: CANONICAL_GOAL_REPOSITORY,
  });
  const logicalGoalControllerFabricPublication = logicalGoalControllerFabric.valid
    ? await writeLogicalGoalControllerFabricSpecializedStatus({
      root,
      repoRoot: options.repoRoot,
    }, logicalGoalControllerFabric)
    : Object.freeze({ ok: false, reason: 'LOGICAL_GOAL_CONTROLLER_FABRIC_INVALID' });
  const goalMirrorFallback = projectGithubGoalMirrorFallback(
    effectiveGoalRecords,
    githubGoalEstateRead,
    scheduler,
    nowUtc,
    goalMirrorAdmission.reconciliationStatus ? [goalMirrorAdmission.reconciliationStatus] : [],
  );
  const goalClosurePlan = planCanonicalGoalClosure({
    repository: CANONICAL_GOAL_REPOSITORY,
    schedulerInput,
  });
  const sourceHead = repositoryHeadValid ? repositoryHeadRead.headSha : '';
  const machineryInventory = deps.buildCapabilityRegistry({
    sourceHead,
    generatedAtUtc: nowUtc,
  });
  const sourceBlockers = [
    ...(!leaseRead.ok && !releasedLeaseIsSafelyInactive ? [`source:${leaseRead.reason}`] : []),
    ...(!controllerHeartbeatRead.ok ? [`source:${controllerHeartbeatRead.reason}`] : []),
    ...(!workerHeartbeatRead.ok ? ['source:mission-worker-heartbeat-unavailable'] : []),
    ...(!repositoryHeadValid ? [`source:${repositoryHeadRead.reason || 'CANONICAL_REPOSITORY_HEAD_INVALID'}`] : []),
    ...(githubGoalEstateRead.ok === true && goalMirrorAdmission.publicationComplete !== true && goalMirrorAdmission.fallbackFenced !== true
      ? ['source:github-goal-mirror-fail-closed-fence-unproven']
      : []),
    ...(!schedulerGoals.valid ? schedulerGoals.blockers.map((blocker) => `source:${blocker}`) : []),
    ...(selector.requested && !selector.complete ? ['source:lane-selector-incomplete-or-invalid'] : []),
    ...(githubIdentity && github?.status !== 'fetched' ? ['source:github-pr-evidence-unavailable'] : []),
    ...(
      lease && executionRead?.ok === false
      && !(
        elasticMissionPhaseBinding?.valid === true
        && elasticMissionPhaseBinding.reviewOnly === true
        && leaseRead.ok === true
        && lane?.valid === true
        && executionRead.reason === 'NO_EXECUTION_RECEIPTS'
      )
        ? [`source:${executionRead.reason}`] : []
    ),
  ];
  if (!suppliedNow) nowUtc = new Date().toISOString();
  const observedControllerHeartbeat = controllerHeartbeatRead.record
    ? projectProgrammeControllerHeartbeat(controllerHeartbeatRead.record, {
      nowUtc, maxAgeMs: options.controllerHeartbeatMaxAgeMs, expectedSourceRevision,
    }) : controllerHeartbeatRead.projection;
  const observedWorkerHeartbeat = workerHeartbeatRead.record
    ? projectMissionWorkerHeartbeat(workerHeartbeatRead.record, {
      nowUtc, maxAgeMs: options.workerHeartbeatMaxAgeMs, expectedHeadSha: expectedSourceRevision,
      expectedRepositoryRoot: missionWorkerPaths.repositoryRoot,
    }) : workerHeartbeatRead.projection;
  const projection = buildAuthoritativeProgrammeProjection({
    nowUtc,
    workspaceFeed: effectiveWorkspaceFeed,
    goalMirrorFallback,
    lane,
    mutationLease: lease,
    controllerHeartbeatProjection: observedControllerHeartbeat,
    workerHeartbeatProjection: observedWorkerHeartbeat,
    executionReceipt,
    battleBridgeProofs: proof.records,
    runtimeHealthRecords: effectiveWorkspaceFeed?.records?.statusRecords,
    scheduler,
    criticalBacklog,
    machineryInventory,
    receiptId: text(options.receiptId),
    stallAfterMs: options.stallAfterMs,
    additionalBlockers: sourceBlockers,
    sourceConstructionMode: 'production-contracts',
  });
  return Object.freeze({
    ...projection,
    schema: PROGRAMME_AUTHORITY_SERVICE_SCHEMA,
    ...(primaryRequirement.requested ? { githubGoalEstateRead: projectRequestedPrimaryOwnerEvidenceV1(githubGoalEstateRead, primaryRequirement) } : {}),
    productionSourcesConstructed: true,
    dependencyInjectionUsed: options.dependencies ? true : false,
    goalClosurePlan,
    goalMirrorEstate,
    goalMirrorPublication,
    goalMirrorAdmission: Object.freeze({
      valid: goalMirrorAdmission.valid,
      state: goalMirrorAdmission.state,
      winningObservedAtUtc: goalMirrorAdmission.winningObservedAtUtc,
      publicationComplete: goalMirrorAdmission.publicationComplete,
      fallbackFenced: goalMirrorAdmission.fallbackFenced,
      goalRecordsSource: goalMirrorAdmission.goalRecordsSource,
      goalRecordsCount: goalMirrorAdmission.goalRecords.length,
    }),
    goalMirrorFallback,
    logicalGoalControllerFabric,
    logicalGoalControllerFabricPublication,
    goalHydrationProof: schedulerGoals.hydrationProof,
    sourceReads: Object.freeze({
      workspaceConfig,
      repositoryHead: repositoryHeadRead.reason,
      lease: releasedLeaseIsSafelyInactive
        ? 'SOURCE_MUTATION_LEASE_RELEASED_INACTIVE'
        : leaseRead.reason,
      controllerHeartbeat: controllerHeartbeatRead.reason,
        workerHeartbeat: observedWorkerHeartbeat.finalVerdict,
        github: github?.status ?? 'not-required',
        githubGoalEstate: githubGoalEstateRead.reason,
        githubGoalMirror: goalMirrorPublication.classification,
        githubGoalMirrorFailover: goalMirrorFallback.classification,
        laneSelector: selector.requested ? (selector.complete ? 'complete' : 'invalid') : 'not-requested',
        logicalGoalControllerFabric: logicalGoalControllerFabric.valid
          ? (logicalGoalControllerFabricPublication.ok === true
            ? 'published'
            : text(logicalGoalControllerFabricPublication.reason, 'publication-failed'))
          : 'invalid',
      goalHydration: schedulerGoals.hydrationProof?.proven === true
        ? 'CANONICAL_GOAL_HYDRATION_PROVEN'
        : 'CANONICAL_GOAL_HYDRATION_NOT_FULLY_PROVEN',
      executionReceipt: executionRead?.reason ?? 'not-required',
      elasticMissionPhase: elasticMissionPhaseBinding?.valid === true
        ? elasticMissionPhaseBinding.phase
        : (elasticMissionPhaseBinding?.elastic === true ? 'UNPROVEN' : 'not-elastic'),
    }),
  });
}


export async function closeCanonicalGoalFromProgrammeProjection(projection = {}, options = {}) {
  const request = projection?.goalClosurePlan?.request;
  const scheduler = projection?.scheduler;
  const requestIssue = positiveInteger(request?.issueNumber);
  const portfolioRows = Array.isArray(scheduler?.portfolio)
    ? scheduler.portfolio.filter((row) => positiveInteger(row?.issue) === requestIssue)
    : [];
  const row = portfolioRows.length === 1 ? portfolioRows[0] : null;
  const requestProofRefs = list(request?.resultProofRefs);
  const rowProofRefs = list(row?.resultProofRefs);
  const schedulerBindingValid = Boolean(
    scheduler?.failClosed === false
    && scheduler?.decisionReceipt?.failClosed === false
    && Array.isArray(scheduler?.decisionReceipt?.contradictionCodes)
    && scheduler.decisionReceipt.contradictionCodes.length === 0
    && requestIssue
    && row?.lifecycle === 'CLOSE_READY'
    && text(row?.state).toUpperCase() === 'COMPLETE'
    && text(request?.repository) === CANONICAL_GOAL_REPOSITORY
    && text(request?.reusableCapabilityId) === text(row?.reusableCapabilityId)
    && text(request?.sharedLessonId) === text(row?.sharedLessonId)
    && requestProofRefs.length > 0
    && requestProofRefs.length === rowProofRefs.length
    && requestProofRefs.every((ref, index) => text(ref) === text(rowProofRefs[index]))
    && Array.isArray(request?.concurrentActiveIssues)
    && Array.isArray(scheduler?.decisionReceipt?.activeIssues)
    && request.concurrentActiveIssues.length === scheduler.decisionReceipt.activeIssues.length
    && request.concurrentActiveIssues.every(
      (issue, index) => positiveInteger(issue) === positiveInteger(scheduler.decisionReceipt.activeIssues[index]),
    )
  );
  if (
    projection?.schemaVersion !== AUTHORITATIVE_PROGRAMME_PROJECTION_SCHEMA
    || projection?.sourceConstructionMode !== 'production-contracts'
    || projection?.chatMemoryAuthoritative !== false
    || projection?.goalClosurePlan?.state !== 'READY'
    || !schedulerBindingValid
  ) {
    return Object.freeze({
      state: 'BLOCKED',
      reason: schedulerBindingValid
        ? 'CANONICAL_PROGRAMME_GOAL_CLOSURE_PLAN_REQUIRED'
        : 'CANONICAL_GOAL_CLOSURE_PLAN_SCHEDULER_MISMATCH',
      issueStateMutationAllowed: false,
      mergeAuthority: false,
      deploymentAuthority: false,
      runtimeMutationAuthority: false,
      arbitraryCommandAuthority: false,
    });
  }

  const deps = dependencies(options);
  const auth = await resolveProgrammeGithubAuth(options, deps);
  if (!auth?.configured || !text(auth?.token)) {
    return Object.freeze({
      state: 'BLOCKED',
      reason: 'GITHUB_GOAL_CLOSURE_AUTH_UNAVAILABLE',
      issueStateMutationAllowed: false,
      mergeAuthority: false,
      deploymentAuthority: false,
      runtimeMutationAuthority: false,
      arbitraryCommandAuthority: false,
    });
  }
  const repository = parseRepository(CANONICAL_GOAL_REPOSITORY);
  const common = {
    owner: repository.owner,
    repo: repository.repo,
    auth,
    ghTokenProvider: options.ghTokenProvider,
    fetchImpl: options.testOnly === true ? options.fetchImpl : undefined,
  };
  return executePlannedGoalClosure(projection.goalClosurePlan.request, {
    readIssue: ({ issueNumber }) => deps.readGithubGoalIssue({ ...common, issueNumber }),
    closeIssue: ({ issueNumber }) => deps.closeGithubGoalIssue({ ...common, issueNumber }),
  });
}

function exactTerminalReceipt(record, records) {
  const proofRef = `proof/${records.evidenceId}.json`;
  return Boolean(
    record
    && validateSharedWorkspaceRecord(record).valid
    && record.kind === SHARED_WORKSPACE_RECORD_KINDS.RECEIPT
    && record.schema === records.receipt.schema
    && record.receiptId === records.receipt.receiptId
    && record.participantId === 'terminal-lane-finalizer'
    && record.correlationId === records.receipt.leaseId
    && record.relatedIssue === `#${records.receipt.issueNumber}`
    && record.relatedPr === `#${records.receipt.prNumber}`
    && record.receivedRecordId === records.evidenceId
    && Array.isArray(record.proofRefs)
    && record.proofRefs.length === 1
    && record.proofRefs[0] === proofRef
    && record.laneId === records.receipt.laneId
    && record.repository === records.receipt.repository
    && record.issueNumber === records.receipt.issueNumber
    && record.prNumber === records.receipt.prNumber
    && record.branch === records.receipt.branch
    && record.headSha === records.receipt.headSha
    && record.leaseId === records.receipt.leaseId
    && record.ownerId === records.receipt.ownerId
    && record.disposition === 'terminal-evidence-published'
    && record.releaseOnlyExactLease === true
    && record.mergeAuthority === false
  );
}

function exactSourceMutationLeaseRelease(record, identity, nowUtc) {
  return validateSourceMutationLeaseReleaseRecord(record, identity, { nowUtc }).valid;
}

function terminalIdentity(input = {}) {
  const issueNumber = Number(input.issueNumber);
  const prNumber = Number(input.prNumber);
  const headSha = text(input.headSha).toLowerCase();
  const complete = Boolean(
    text(input.leaseId)
    && text(input.laneId)
    && text(input.repository)
    && Number.isSafeInteger(issueNumber)
    && issueNumber > 0
    && Number.isSafeInteger(prNumber)
    && prNumber > 0
    && text(input.branch)
    && /^[0-9a-f]{40}$/.test(headSha)
    && text(input.ownerId),
  );
  return Object.freeze({
    complete,
    leaseId: text(input.leaseId),
    laneId: text(input.laneId),
    repository: text(input.repository),
    issueNumber,
    prNumber,
    branch: text(input.branch),
    headSha,
    ownerId: text(input.ownerId),
    evidenceId: complete ? createTerminalLaneEvidenceId(input, input) : '',
  });
}

function exactTerminalReceiptForIdentity(record, identity) {
  const proofRef = `proof/${identity.evidenceId}.json`;
  return Boolean(
    record
    && validateSharedWorkspaceRecord(record).valid
    && record.kind === SHARED_WORKSPACE_RECORD_KINDS.RECEIPT
    && record.schema === TERMINAL_LANE_FINALIZATION_SCHEMA
    && record.receiptId === identity.evidenceId
    && record.participantId === 'terminal-lane-finalizer'
    && record.correlationId === identity.leaseId
    && record.relatedIssue === `#${identity.issueNumber}`
    && record.relatedPr === `#${identity.prNumber}`
    && record.receivedRecordId === identity.evidenceId
    && Array.isArray(record.proofRefs)
    && record.proofRefs.length === 1
    && record.proofRefs[0] === proofRef
    && record.laneId === identity.laneId
    && record.repository === identity.repository
    && record.issueNumber === identity.issueNumber
    && record.prNumber === identity.prNumber
    && record.branch === identity.branch
    && record.headSha === identity.headSha
    && record.leaseId === identity.leaseId
    && record.ownerId === identity.ownerId
    && record.disposition === 'terminal-evidence-published'
    && record.releaseOnlyExactLease === true
    && record.mergeAuthority === false
  );
}

function exactTerminalProofForIdentity(record, identity, expectedProof = null) {
  const proofRef = `proof/${identity.evidenceId}.json`;
  const leaseHeadSha = text(record?.leaseHeadSha || record?.headSha).toLowerCase();
  const mergedHeadSha = text(record?.mergedHeadSha || record?.headSha).toLowerCase();
  const advanced = record?.leaseHeadIsAncestor === true;
  const headFactsValid = leaseHeadSha === identity.headSha
    && SHA_40.test(mergedHeadSha)
    && (advanced ? mergedHeadSha !== leaseHeadSha : mergedHeadSha === leaseHeadSha);
  const mergeFactsMatch = !expectedProof || (
    text(record?.mergeCommitSha).toLowerCase() === text(expectedProof.mergeCommitSha).toLowerCase()
    && safeNow(record?.mergedAtUtc) === safeNow(expectedProof.mergedAtUtc)
    && mergedHeadSha === text(expectedProof.mergedHeadSha || expectedProof.headSha).toLowerCase()
    && leaseHeadSha === text(expectedProof.leaseHeadSha || expectedProof.headSha).toLowerCase()
    && advanced === (expectedProof.leaseHeadIsAncestor === true)
  );
  return Boolean(
    record
    && validateSharedWorkspaceRecord(record).valid
    && record.kind === SHARED_WORKSPACE_RECORD_KINDS.PROOF
    && record.schema === TERMINAL_LANE_FINALIZATION_SCHEMA
    && record.proofId === identity.evidenceId
    && record.participantId === 'terminal-lane-finalizer'
    && record.correlationId === identity.leaseId
    && record.relatedIssue === `#${identity.issueNumber}`
    && record.relatedPr === `#${identity.prNumber}`
    && Array.isArray(record.proofRefs)
    && record.proofRefs.length === 1
    && record.proofRefs[0] === proofRef
    && Array.isArray(record.refs)
    && record.refs.length === 1
    && record.refs[0] === proofRef
    && record.laneId === identity.laneId
    && record.repository === identity.repository
    && record.issueNumber === identity.issueNumber
    && record.prNumber === identity.prNumber
    && record.branch === identity.branch
    && record.headSha === identity.headSha
    && headFactsValid
    && record.leaseId === identity.leaseId
    && record.ownerId === identity.ownerId
    && record.status === 'MERGED'
    && SHA_40.test(text(record.mergeCommitSha))
    && Boolean(safeNow(record.mergedAtUtc))
    && mergeFactsMatch
    && record.releaseOnlyExactLease === true
    && record.mergeAuthority === false
  );
}

export async function finalizeTerminalImplementationLane(input = {}, options = {}) {
  const deps = dependencies(options);
  const suppliedNow = input.nowUtc === undefined ? '' : safeNow(input.nowUtc);
  if (input.nowUtc !== undefined && !suppliedNow) {
    return Object.freeze({ ok: false, finalized: false, reason: 'TERMINAL_FINALIZATION_TIME_INVALID' });
  }
  const nowUtc = suppliedNow || new Date().toISOString();
  const expected = terminalIdentity(input);
  if (!expected.complete) {
    return Object.freeze({ ok: false, finalized: false, reason: 'TERMINAL_FINALIZATION_IDENTITY_INCOMPLETE' });
  }
  const workspaceConfig = await deps.validateWorkspaceConfig({
    root: options.root,
    repoRoot: options.repoRoot,
    env: options.env || process.env,
  });
  if (!workspaceConfig.ok) return Object.freeze({ ok: false, finalized: false, reason: workspaceConfig.reason });
  const root = workspaceConfig.root;
  const leaseRead = await readSourceMutationLease({
    root,
    repoRoot: options.repoRoot,
    nowUtc,
    readFileImpl: deps.readFile,
  });
  const leaseAlreadyAbsent = leaseRead.ok && !leaseRead.present;
  const interruptedReleaseRecovery = (
    !leaseRead.ok
    && leaseRead.present
    && leaseRead.reason === 'SOURCE_MUTATION_LEASE_RELEASE_MARKER_PRESENT'
  );
  if (leaseAlreadyAbsent || interruptedReleaseRecovery) {
    const receiptPath = authorityPath(root, options.repoRoot, 'receipts', `${expected.evidenceId}.json`);
    const proofPath = authorityPath(root, options.repoRoot, 'proof', `${expected.evidenceId}.json`);
    if (!receiptPath.ok || !proofPath.ok) {
      return Object.freeze({
        ok: false,
        finalized: false,
        reason: receiptPath.ok ? proofPath.reason : receiptPath.reason,
        leaseRead,
      });
    }
    const [existingReceipt, existingProof] = await Promise.all([
      readJson(receiptPath.path, deps.readFile),
      readJson(proofPath.path, deps.readFile),
    ]);
    if (
      existingReceipt.present
      && existingProof.present
      && exactTerminalReceiptForIdentity(existingReceipt.value, expected)
      && exactTerminalProofForIdentity(existingProof.value, expected)
    ) {
      const release = await releaseSourceMutationLease({
        ...expected,
        nowUtc,
      }, {
        ...options,
        root,
        dependencies: options.dependencies,
      });
      if (!release.ok) {
        return Object.freeze({
          ok: false,
          finalized: false,
          reason: release.reason,
          release,
          terminalEvidencePublished: true,
        });
      }
      return Object.freeze({
        schemaVersion: PROGRAMME_AUTHORITY_SERVICE_SCHEMA,
        ok: true,
        finalized: true,
        idempotent: true,
        reason: 'TERMINAL_LANE_ALREADY_FINALIZED',
        release,
        schedulesWork: false,
        dispatchesWork: false,
        mergeAuthority: false,
      });
    }
    return Object.freeze({ ok: false, finalized: false, reason: 'TERMINAL_FINALIZATION_EVIDENCE_MISSING', leaseRead });
  }
  if (!leaseRead.ok) return Object.freeze({ ok: false, finalized: false, reason: leaseRead.reason, leaseRead });
  const lease = leaseRead.record;
  const exactLease = validateSourceMutationLease(lease, { nowUtc, expected });
  if (!exactLease.valid) {
    return Object.freeze({
      ok: false,
      finalized: false,
      reason: 'TERMINAL_FINALIZATION_LEASE_IDENTITY_MISMATCH',
      exactLease,
    });
  }
  const github = await githubEvidenceForLaneIdentity(lease, options, deps);
  const githubHead = text(github?.headSha ?? github?.head?.sha).toLowerCase();
  let terminalHeadAdvance = null;
  if (SHA_40.test(githubHead) && githubHead !== lease.headSha) {
    const sameIdentity = Number(github?.prNumber ?? github?.number) === lease.prNumber
      && text(github?.repository).toLowerCase() === text(lease.repository).toLowerCase()
      && text(github?.headBranch) === lease.branch
      && github?.merged === true;
    if (!sameIdentity) {
      return Object.freeze({
        ok: false,
        finalized: false,
        reason: 'TERMINAL_FINALIZATION_HEAD_ADVANCE_IDENTITY_MISMATCH',
        github,
      });
    }
    const ancestry = await deps.proveCommitAncestor({
      repositoryRoot: options.repoRoot,
      ancestor: lease.headSha,
      descendant: githubHead,
    });
    if (!ancestry?.ok) {
      return Object.freeze({
        ok: false,
        finalized: false,
        reason: ancestry?.reason || 'TERMINAL_FINALIZATION_ANCESTRY_PROOF_FAILED',
        ancestry,
        github,
      });
    }
    terminalHeadAdvance = Object.freeze({
      leaseHeadSha: lease.headSha,
      mergedHeadSha: githubHead,
      leaseHeadIsAncestor: true,
    });
  }
  const lane = buildCanonicalImplementationLaneProjection({
    laneId: lease.laneId,
    issueNumber: lease.issueNumber,
    prNumber: lease.prNumber,
    headSha: terminalHeadAdvance ? githubHead : lease.headSha,
    branch: lease.branch,
    repository: lease.repository,
    github,
    mutationLease: lease,
    terminalHeadAdvance,
    nowUtc,
  });
  const plan = buildTerminalLaneFinalizationPlan({
    lane,
    mutationLease: lease,
    github,
    leaseId: expected.leaseId,
    ownerId: expected.ownerId,
    nowUtc,
  });
  if (!plan.valid) {
    return Object.freeze({
      ok: false,
      finalized: false,
      reason: plan.blockers[0] || 'TERMINAL_LANE_FINALIZATION_HOLD',
      plan,
      github,
    });
  }
  const records = createTerminalLaneEvidenceRecords(plan, { timestampUtc: nowUtc });
  const receiptPath = authorityPath(root, options.repoRoot, 'receipts', `${records.evidenceId}.json`);
  const proofPath = authorityPath(root, options.repoRoot, 'proof', `${records.evidenceId}.json`);
  if (!receiptPath.ok || !proofPath.ok) {
    return Object.freeze({
      ok: false,
      finalized: false,
      reason: receiptPath.ok ? proofPath.reason : receiptPath.reason,
      plan,
    });
  }
  const [existing, existingProof] = await Promise.all([
    readJson(receiptPath.path, deps.readFile),
    readJson(proofPath.path, deps.readFile),
  ]);
  if (existing.error || existingProof.error) {
    return Object.freeze({ ok: false, finalized: false, reason: 'TERMINAL_EVIDENCE_READ_FAILED', plan });
  }
  let evidencePublication = null;
  let receiptPublication = null;
  let idempotent = false;
  if (existing.present) {
    if (!exactTerminalReceipt(existing.value, records) || !exactTerminalProofForIdentity(existingProof.value, expected, records.proof)) {
      return Object.freeze({ ok: false, finalized: false, reason: 'TERMINAL_RECEIPT_IDENTITY_CONFLICT', plan });
    }
    idempotent = true;
  } else {
    if (existingProof.present && !exactTerminalProofForIdentity(existingProof.value, expected, records.proof)) {
      return Object.freeze({ ok: false, finalized: false, reason: 'TERMINAL_PROOF_IDENTITY_CONFLICT', plan });
    }
    if (existingProof.present) {
      evidencePublication = Object.freeze({ ok: true, idempotent: true, reason: 'TERMINAL_PROOF_ALREADY_PUBLISHED' });
    } else {
      evidencePublication = await deps.writeAtomicJson(
        root,
        ['proof', `${records.evidenceId}.json`],
        records.proof,
        { repoRoot: options.repoRoot, nowMs: Date.parse(nowUtc) },
      );
      if (!evidencePublication.ok) {
        return Object.freeze({
          ok: false,
          finalized: false,
          reason: evidencePublication.reason,
          plan,
          evidencePublication,
        });
      }
    }
    receiptPublication = await deps.writeAtomicJson(
      root,
      ['receipts', `${records.evidenceId}.json`],
      records.receipt,
      { repoRoot: options.repoRoot, nowMs: Date.parse(nowUtc) },
    );
    if (!receiptPublication.ok) {
      return Object.freeze({
        ok: false,
        finalized: false,
        reason: receiptPublication.reason,
        plan,
        evidencePublication,
        receiptPublication,
      });
    }
  }
  const release = await releaseSourceMutationLease({
    nowUtc,
    leaseId: lease.leaseId,
    laneId: lane.laneId,
    repository: lane.repository,
    issueNumber: lane.issueNumber,
    prNumber: lane.prNumber,
    branch: lane.branch,
    headSha: lease.headSha,
    ownerId: lease.ownerId,
  }, {
    ...options,
    root,
    dependencies: options.dependencies,
  });
  if (!release.ok) {
    return Object.freeze({
      ok: false,
      finalized: false,
      reason: release.reason,
      plan,
      records,
      evidencePublication,
      receiptPublication,
      release,
      terminalEvidencePublished: true,
    });
  }
  return Object.freeze({
    schemaVersion: PROGRAMME_AUTHORITY_SERVICE_SCHEMA,
    ok: true,
    finalized: true,
    idempotent,
    reason: idempotent ? 'TERMINAL_LANE_ALREADY_FINALIZED' : 'TERMINAL_LANE_FINALIZED',
    plan,
    records,
    evidencePublication,
    receiptPublication,
    release,
    schedulesWork: false,
    dispatchesWork: false,
    mergeAuthority: false,
  });
}

export function buildProgrammeStallMonitorRegistration(options = {}) {
  const definition = buildProgrammeStallMonitorDefinition(options);
  if (!definition.ok) return definition;
  const handler = createProgrammeStallMonitorHandler({
    stallAfterMs: options.stallAfterMs,
    loadProjection: ({ nowUtc }) => readAuthoritativeProgrammeProjection({
      ...options,
      nowUtc,
      dependencies: options.dependencies,
      testOnly: options.testOnly,
    }),
  });
  return Object.freeze({
    ok: true,
    definition: definition.definition,
    handlers: Object.freeze({ [PROGRAMME_STALL_MONITOR_HANDLER_ID]: handler }),
    runtime: 'monitor-multiplexer',
    startsNewRuntime: false,
    createsScheduler: false,
    createsWorker: false,
    finalVerdict: 'PROGRAMME_STALL_MONITOR_REGISTERED_WITH_EXISTING_MULTIPLEXER',
  });
}
