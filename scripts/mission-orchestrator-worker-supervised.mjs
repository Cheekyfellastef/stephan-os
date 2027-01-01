#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { ensureBattleBridgeGitHubCommandMailbox } from '../shared/agents/battleBridgeGitHubCommandMailboxBootstrap.mjs';
import { BATTLE_BRIDGE_WINDOWS_HOST } from '../shared/agents/battleBridgeWindowsHosts.mjs';
import { runDurableFlywheelStartupCycle } from '../shared/agents/durableFlywheelControllerVNext.mjs';
import { projectElasticMissionExecutionObligation } from '../shared/agents/criticalBacklogConveyor.mjs';
import { projectExternalMergeExecutionObligationV1 } from '../shared/agents/externalMergeObservationV1.mjs';
import { readMissionControllerCapacityRoutingInput } from '../stephanos-server/services/programmeAuthorityService.js';
import { appendMissionEvent, listMissionRecords, readMissionRecord } from '../stephanos-server/services/missionOrchestratorStore.js';
import { classifyDirt } from './battle-bridge-github-sync-policy.mjs';
import { runCompletionGuardian } from './completion-guardian.mjs';
import { readMissionWorkerActiveClaim } from './mission-orchestrator-worker-heartbeat-active-claim.mjs';
import { missionWorkerActionGrantsMatchV1 } from '../shared/agents/missionOrchestratorWorker.mjs';
import { runMissionWorkerTick } from './mission-orchestrator-worker.mjs';
import { writeMissionWorkerHeartbeat } from './mission-orchestrator-worker-heartbeat.mjs';

export const MISSION_WORKER_LOG_PROJECTION_SCHEMA = 'stephanos.mission-worker-log-projection.v1';
export const MISSION_WORKER_CANONICAL_RELOAD_EXIT_CODE = 75;
export const MISSION_WORKER_LOG_MAX_BYTES = 1_024;
export const MISSION_WORKER_ACTIVE_CLAIM_PROBE_INTERVAL_MS = 10;

const SHA_40 = /^[0-9a-f]{40}$/;
const MAX_GIT_STATUS_BYTES = 64 * 1024;
const PROGRESS_RECHECK_INTERVAL_MS = 250;
const MAX_CONSECUTIVE_PROGRESS_RECHECKS = 8;
const MAX_EMPTY_CONTROLLER_DELAY_MS = 15_000;
const MAX_SURFACE_FAILURE_HISTORY = 16;
const DURABLE_SURFACE_FAILURE_WINDOW_MS = 60 * 60 * 1000;
export const MISSION_WORKER_DEADLOCK_FAILURE_THRESHOLD = 4;
const DURABLE_LIVENESS_ADAPTERS = new Set([
  'codex',
  'chatgpt-github',
  'foundry-forge',
  'openclaw-local',
  'stephanos-native',
  'verification',
]);

function ownData(value, key) {
  if (!value || typeof value !== 'object') return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
  } catch {
    return undefined;
  }
}

function boundedText(value, maximumEncodedBytes = 96) {
  if (typeof value !== 'string') return '';
  const normalized = value.trim();
  let encodedBytes = 0;
  let output = '';
  for (const character of normalized) {
    const encodedCharacter = JSON.stringify(character).slice(1, -1);
    const nextBytes = Buffer.byteLength(encodedCharacter);
    if (encodedBytes + nextBytes > maximumEncodedBytes) break;
    output += character;
    encodedBytes += nextBytes;
  }
  return output;
}

function boundedTextList(value, maximumItems = 4, maximumItemEncodedBytes = 48) {
  try {
    if (!Array.isArray(value)) return [];
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
    const length = lengthDescriptor && Object.hasOwn(lengthDescriptor, 'value') ? lengthDescriptor.value : Number.NaN;
    if (!Number.isInteger(length) || length < 0 || length > maximumItems) return [];
    const output = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) return [];
      const item = boundedText(descriptor.value, maximumItemEncodedBytes);
      if (item) output.push(item);
    }
    return output;
  } catch {
    return [];
  }
}

export function createMissionWorkerControllerLogProjection(controller, checkedAt) {
  const grant = ownData(controller, 'workerActionGrant');
  return Object.freeze({ schemaVersion: MISSION_WORKER_LOG_PROJECTION_SCHEMA, event: 'controller-cycle', checkedAt: boundedText(checkedAt, 32), status: boundedText(ownData(controller, 'status'), 32), action: boundedText(ownData(controller, 'action'), 48), finalVerdict: boundedText(ownData(controller, 'finalVerdict'), 64), allowWorkerTick: ownData(controller, 'allowWorkerTick') === true, blockers: Object.freeze(boundedTextList(ownData(controller, 'blockers'))), missionId: boundedText(ownData(grant, 'missionId'), 96), actionId: boundedText(ownData(grant, 'actionId'), 96), adapter: boundedText(ownData(grant, 'adapter'), 32) });
}

export function createMissionWorkerTickLogProjection(result, checkedAt, expectedAction) {
  const publication = ownData(result, 'publish');
  const processing = ownData(result, 'processed');
  const progress = projectMissionWorkerProgress(result, expectedAction);
  return Object.freeze({ schemaVersion: MISSION_WORKER_LOG_PROJECTION_SCHEMA, event: 'worker-tick', checkedAt: boundedText(checkedAt, 32), status: boundedText(ownData(result, 'status'), 32), state: boundedText(ownData(result, 'state'), 32), phase: boundedText(ownData(result, 'phase'), 48), finalVerdict: boundedText(ownData(result, 'finalVerdict'), 64), blocker: boundedText(ownData(result, 'blocker'), 96), publishOk: ownData(publication, 'published') === true,
    processed:ownData(processing,'processed')===true,
    processingSuccess:progress.madeProgress,
    processingVerdict:typedProcessingCode(result,'finalVerdict'),
    processingBlocker:progress.blocker });
}

function stableLogSignature(projection) { const { checkedAt: _checkedAt, ...stable } = projection; return JSON.stringify(stable); }
function processResultText(result, key) { const value = ownData(result, key); return typeof value === 'string' ? value : ''; }
function workerProcessingOutcome(result) {
  const processing = ownData(result, 'processed');
  const consumed = ownData(processing, 'result');
  return ownData(consumed, 'schemaVersion') === 'stephanos.mission-worker-consumption-result.v1'
    ? consumed : processing;
}
function typedProcessingCode(result,key) {
  const code=processResultText(workerProcessingOutcome(result),key);
  return /^[A-Z][A-Z0-9_:-]{0,95}$/.test(code)?code:'';
}
function workerOutcomeMatchesAction(result, expectedAction) {
  const outcome = workerProcessingOutcome(result);
  // The controller validates authority. This binds the producer's outcome to
  // that invocation; a result cannot supply its own expected action identity.
  return ['missionId', 'actionId', 'adapter'].every((key) => {
    const expected = ownData(expectedAction, key);
    return typeof expected === 'string' && expected.length > 0 && expected.length <= 256
      && expected === expected.trim() && ownData(outcome, key) === expected;
  });
}
function projectMissionWorkerProgress(result, expectedAction) {
  const material = workerOutcomeShowsMaterialProgress(result);
  const identityMatches = workerOutcomeMatchesAction(result, expectedAction);
  return Object.freeze({
    madeProgress: material && identityMatches,
    blocker: material && !identityMatches
      ? 'MISSION_WORKER_RESULT_IDENTITY_MISMATCH' : typedProcessingCode(result, 'reason'),
  });
}
export function missionWorkerTickMadeProgress(result, expectedAction) {
  return projectMissionWorkerProgress(result, expectedAction).madeProgress;
}
function workerOutcomeShowsMaterialProgress(result) {
  const processing = ownData(result, 'processed');
  if (ownData(processing, 'processed') !== true || ownData(processing, 'success') === false) return false;
  if(ownData(processing,'schemaVersion')==='stephanos.provider-neutral-source-builder.v1') {
    return ownData(processing,'processed')===true && ownData(processing,'success')===true
      && ownData(processing,'testsPassed')===true && ownData(processing,'executionCustodyReleased')===true
      && processResultText(processing,'finalVerdict')==='PROVIDER_NEUTRAL_SOURCE_CHANGED_AND_TESTED'
      && Boolean(processResultText(processing,'sourceArtifactRef'))
      && Boolean(processResultText(processing,'offlinePublicationOutboxId'));
  }
  // Ordinary consumers put their terminal outcome inside result. The outer
  // processed bit only means the queue claim was handled, including failures.
  const consumed = ownData(processing, 'result');
  if (ownData(consumed, 'schemaVersion') !== 'stephanos.mission-worker-consumption-result.v1') return false;
  const verdict = processResultText(consumed, 'finalVerdict');
  const adapter = processResultText(consumed, 'adapter');
  if (verdict === 'VERIFICATION_EVIDENCE_GROUNDED') {
    const count = ownData(consumed, 'evidenceReceiptCount');
    return adapter === 'verification' && Number.isSafeInteger(count) && count > 0;
  }
  if (verdict !== 'MISSION_WORKER_ITEM_COMPLETE') return false;
  if (adapter === 'forge-publication') {
    const prNumber = ownData(consumed, 'prNumber');
    return Number.isSafeInteger(prNumber) && prNumber > 0
      && SHA_40.test(processResultText(consumed, 'commitSha'));
  }
  return ownData(ownData(consumed, 'execution'), 'success') === true;
}
function missionWorkerTickHadActivity(result) { const publication = ownData(result, 'publish'); return ownData(publication, 'published') === true || ownData(ownData(result,'processed'),'processed')===true; }

function executionSurfaceId(actionGrant) {
  return boundedText(ownData(actionGrant, 'adapter'), 80).toLowerCase();
}

function executionSurfaceFailureClass(result, fallback = 'NO_MATERIAL_PROGRESS') {
  return typedProcessingCode(result,'reason') || typedProcessingCode(result,'finalVerdict')
    || boundedText(ownData(result, 'blocker'), 96)
    || boundedText(ownData(result, 'finalVerdict'), 96)
    || boundedText(ownData(result, 'status'), 64)
    || fallback;
}

function appendSurfaceFailure(history, surfaceId, failureClass, evidenceId = '') {
  if (!surfaceId || !failureClass) return history;
  return [...history, Object.freeze({
    surfaceId,
    failureClass,
    evidenceId: boundedText(evidenceId, 96).toLowerCase(),
  })].slice(-MAX_SURFACE_FAILURE_HISTORY);
}

function clearSurfaceFailures(history, surfaceId) {
  return surfaceId ? history.filter((entry) => entry.surfaceId !== surfaceId) : history;
}

function clearMissionFailures(history, missionId) {
  const wanted = boundedText(missionId, 96).toLowerCase();
  return wanted
    ? history.filter((entry) => boundedText(ownData(entry, 'evidenceId'), 96).toLowerCase() !== wanted)
    : history;
}

export function planMissionDeadlockSideline({
  missionId,
  failureHistory = [],
  missionRecord = null,
  threshold = MISSION_WORKER_DEADLOCK_FAILURE_THRESHOLD,
} = {}) {
  const normalizedMissionId = boundedText(missionId, 96).toLowerCase();
  const state = durableMissionState(missionRecord);
  const currentPhase = boundedText(ownData(state, 'currentPhase'), 48).toUpperCase();
  const revision = Number(ownData(state, 'revision'));
  const dispatch = ownData(state, 'dispatch');
  const dispatchStatus = boundedText(ownData(dispatch, 'status'), 32).toLowerCase();
  const safeThreshold = Number.isSafeInteger(threshold) && threshold >= 2 ? threshold : MISSION_WORKER_DEADLOCK_FAILURE_THRESHOLD;
  const missionFailures = Array.isArray(failureHistory)
    ? failureHistory.filter((entry) => boundedText(ownData(entry, 'evidenceId'), 96).toLowerCase() === normalizedMissionId)
    : [];
  const surfaces = [...new Set(missionFailures.map((entry) => boundedText(ownData(entry, 'surfaceId'), 80).toLowerCase()).filter(Boolean))].sort();
  const failureClasses = [...new Set(missionFailures.map((entry) => boundedText(ownData(entry, 'failureClass'), 96)).filter(Boolean))].sort();
  const trip = Boolean(
    normalizedMissionId
    && state
    && boundedText(ownData(state, 'missionId'), 96).toLowerCase() === normalizedMissionId
    && Number.isSafeInteger(revision)
    && revision >= 0
    && currentPhase
    && !['BLOCKED', 'COMPLETE', 'CANCELLED', 'RETIRED'].includes(currentPhase)
    && dispatchStatus !== 'running'
    && missionFailures.length >= safeThreshold
  );
  const reason = trip
    ? `CONTROLLER_STALLED_MISSION: ${normalizedMissionId} made no material progress across ${missionFailures.length} bounded attempts on ${surfaces.join(', ') || 'unknown-surface'}; sideline for repair and keep the controller work-conserving.`
    : '';
  const digest = trip
    ? createHash('sha256').update(`${normalizedMissionId}:${revision}:${missionFailures.length}:${surfaces.join(',')}:${failureClasses.join(',')}`).digest('hex').slice(0, 20)
    : '';
  return Object.freeze({
    trip,
    missionId: normalizedMissionId,
    revision: Number.isSafeInteger(revision) ? revision : null,
    currentPhase,
    dispatchStatus,
    failureCount: missionFailures.length,
    threshold: safeThreshold,
    surfaces: Object.freeze(surfaces),
    failureClasses: Object.freeze(failureClasses),
    eventId: digest ? `deadlock-${digest}` : '',
    reason,
  });
}

function surfaceFailureEvidenceKey(entry) {
  const evidenceId = boundedText(ownData(entry, 'evidenceId'), 96).toLowerCase();
  if (evidenceId) return `mission:${evidenceId}`;
  const surfaceId = boundedText(ownData(entry, 'surfaceId'), 80).toLowerCase();
  const failureClass = boundedText(ownData(entry, 'failureClass'), 96);
  return surfaceId && failureClass ? `anonymous:${surfaceId}:${failureClass}` : '';
}

function mergeSurfaceFailureHistory(durableHistory, processHistory) {
  const normalizedEntry = (entry) => {
    const surfaceId = boundedText(ownData(entry, 'surfaceId'), 80).toLowerCase();
    const failureClass = boundedText(ownData(entry, 'failureClass'), 96);
    if (!surfaceId || !failureClass) return null;
    return Object.freeze({
      surfaceId,
      failureClass,
      evidenceId: boundedText(ownData(entry, 'evidenceId'), 96).toLowerCase(),
    });
  };
  const merged = [];
  const durableMissionCounts = new Map();
  for (const entry of durableHistory) {
    const normalized = normalizedEntry(entry);
    if (!normalized) continue;
    merged.push(normalized);
    const key = surfaceFailureEvidenceKey(normalized);
    if (key.startsWith('mission:')) {
      durableMissionCounts.set(key, (durableMissionCounts.get(key) ?? 0) + 1);
    }
  }
  const processMissionCounts = new Map();
  for (const entry of processHistory) {
    const normalized = normalizedEntry(entry);
    if (!normalized) continue;
    const key = surfaceFailureEvidenceKey(normalized);
    if (key.startsWith('mission:')) {
      const processCount = (processMissionCounts.get(key) ?? 0) + 1;
      processMissionCounts.set(key, processCount);
      if (processCount <= (durableMissionCounts.get(key) ?? 0)) continue;
    }
    merged.push(normalized);
  }
  return merged.slice(-MAX_SURFACE_FAILURE_HISTORY);
}

export function deriveDurableSurfaceFailureHistory(records = [], nowUtc = new Date().toISOString()) {
  const nowMs = Date.parse(String(nowUtc || ''));
  if (!Number.isFinite(nowMs) || !Array.isArray(records)) return Object.freeze([]);
  const chronological = records
    .filter((record) => {
      const updatedMs = Date.parse(String(ownData(record, 'updatedAt') || ''));
      return Number.isFinite(updatedMs)
        && updatedMs <= nowMs + 60_000
        && nowMs - updatedMs <= DURABLE_SURFACE_FAILURE_WINDOW_MS;
    })
    .sort((left, right) => Date.parse(String(ownData(left, 'updatedAt') || ''))
      - Date.parse(String(ownData(right, 'updatedAt') || '')));
  let history = [];
  for (const record of chronological) {
    const dispatch = ownData(record, 'dispatch');
    const surfaceId = boundedText(ownData(dispatch, 'adapter'), 80).toLowerCase();
    if (!DURABLE_LIVENESS_ADAPTERS.has(surfaceId)) continue;
    const dispatchStatus = boundedText(ownData(dispatch, 'status'), 32).toLowerCase();
    const phase = boundedText(ownData(record, 'currentPhase'), 48).toUpperCase();
    const blockers = boundedTextList(ownData(record, 'blockers'), 8, 96);
    const evidenceId = boundedText(ownData(record, 'missionId'), 96).toLowerCase();
    if (dispatchStatus === 'complete' && phase !== 'BLOCKED' && blockers.length === 0) {
      history = clearSurfaceFailures(history, surfaceId);
      continue;
    }
    if (dispatchStatus === 'failed' && phase === 'BLOCKED') {
      history = appendSurfaceFailure(
        history,
        surfaceId,
        blockers[0] || 'MISSION_SURFACE_TERMINAL_FAILURE',
        evidenceId,
      );
    }
  }
  return Object.freeze(history.map((entry) => Object.freeze({ ...entry })));
}

function livenessEvidence(surfaceFailures) {
  return Object.freeze({
    surfaceFailures: Object.freeze(surfaceFailures.map((entry) => Object.freeze({
      surfaceId: boundedText(ownData(entry, 'surfaceId'), 80).toLowerCase(),
      failureClass: boundedText(ownData(entry, 'failureClass'), 96),
    }))),
  });
}

function externalHandoffPending(result) {
  const processed = ownData(result, 'processed');
  return ownData(processed, 'processed') === false
    && boundedText(ownData(processed, 'reason'), 96) === 'proven-external-lane-handoff-pending';
}

function durableMissionState(record) {
  const state = ownData(record, 'state');
  return state && typeof state === 'object' ? state : record;
}

// Event ids are persisted in canonical commit order by the existing mission
// store. Require this exact pickup/result pair, not merely the current adapter
// label. Never accept the 128-character truncation boundary as exact identity.
function externalTerminalActionBound(state, pending) {
  const actionId = ownData(pending, 'actionId');
  if (typeof actionId !== 'string' || !/^[a-z0-9][a-z0-9._-]{2,119}$/.test(actionId)) return false;
  const dispatch = ownData(state, 'dispatch');
  const resultId = ownData(dispatch, 'resultId');
  if (typeof resultId !== 'string' || !resultId.trim()) return false;
  const metadata = ownData(state, 'storeMetadata');
  const events = ownData(metadata, 'processedEventIds');
  if (!Array.isArray(events) || events.length < 2 || events.length > 1000
      || ownData(metadata, 'pendingWorkerPickupAuditV1') !== undefined) return false;
  const seen = new Set();
  let pickup = '', result = '', pickupIndex = -1, resultIndex = -1;
  let latestEvidence = '', evidenceIndex = -1;
  for (let index = 0; index < events.length; index++) {
    const eventId = ownData(events, String(index));
    if (typeof eventId !== 'string' || !/^[a-z0-9][a-z0-9._-]{7,127}$/.test(eventId)
        || seen.has(eventId)) return false;
    seen.add(eventId);
    if (eventId.startsWith('pickup-')) { pickup = eventId; pickupIndex = index; }
    if (eventId.startsWith('result-')) { result = eventId; resultIndex = index; }
    if (eventId.startsWith('evidence-')) { latestEvidence = eventId; evidenceIndex = index; }
  }
  const terminalEvent = ownData(metadata, 'lastEventId');
  if (terminalEvent !== ownData(events, String(events.length - 1))
      || (terminalEvent !== `result-${actionId}` && terminalEvent !== `evidence-${actionId}`)) return false;
  return pickup === `pickup-${actionId}`
    && result === `result-${actionId}`
    && pickupIndex < resultIndex
    && (evidenceIndex < resultIndex || latestEvidence === `evidence-${actionId}`);
}

function externalTerminalOutcome(record, pending) {
  const state = durableMissionState(record);
  if (!state || typeof state !== 'object') return Object.freeze({ state: 'PENDING' });
  // Correlation uses full canonical mission identity, never bounded log text.
  if (typeof pending.missionId !== 'string'
      || !/^[a-z0-9][a-z0-9._-]{2,127}$/.test(pending.missionId)
      || ownData(state, 'missionId') !== pending.missionId) {
    return Object.freeze({ state: 'PENDING' });
  }
  const dispatch = ownData(state, 'dispatch');
  if (!['chatgpt-github','foundry-forge','desktop-commander','sovereign-commander'].includes(pending.surfaceId)
      || ownData(dispatch, 'adapter') !== pending.surfaceId) {
    return Object.freeze({ state: 'PENDING' });
  }
  if (!externalTerminalActionBound(state, pending)) return Object.freeze({ state: 'PENDING' });
  const dispatchStatus = boundedText(ownData(dispatch, 'status'), 32).toLowerCase();
  const phase = boundedText(ownData(state, 'currentPhase'), 48).toUpperCase();
  const blockers = boundedTextList(ownData(state, 'blockers'), 8, 96);
  if (dispatchStatus === 'complete' && phase !== 'BLOCKED' && blockers.length === 0) {
    return Object.freeze({ state: 'SUCCEEDED' });
  }
  if (dispatchStatus === 'failed' && phase === 'BLOCKED') {
    return Object.freeze({
      state: 'FAILED',
      failureClass: blockers[0] || 'EXTERNAL_LANE_TERMINAL_FAILURE',
    });
  }
  return Object.freeze({ state: 'PENDING' });
}
export function controllerRequiresMaterialProgress(controller) {
  const projection = ownData(controller, 'authoritativeProjection');
  const status = boundedText(ownData(projection, 'status'), 32).toUpperCase();
  if (!status || status === 'HOLD') return false;
  // An observed PR/lease is not material execution. Consume the canonical
  // lane's ACTIVE decision rather than recreating authority from its presence.
  // An elastic selected mission may instead be an occupied external fallback.
  // Only a coherent canonical inventory can establish that observation state.
  const action = ownData(controller, 'actionResult');
  const admission = ownData(action, 'elasticAdmission');
  const critical = ownData(action, 'projection');
  const acceptancePending = projectExternalMergeExecutionObligationV1(
    ownData(critical, 'activeMission'),
  ).acceptanceOnly;
  const occupied = ownData(critical, 'decision') === 'WAIT_EXTERNAL_ACTIVE_MISSION'
    && Boolean(ownData(critical, 'activeMission'))
    && projectElasticMissionExecutionObligation(admission, ownData(critical, 'activeMission')).state === 'OCCUPIED';
  return ownData(controller, 'allowWorkerTick') === true
    || ownData(ownData(projection, 'lane'), 'active') === true
    || (!occupied && (Boolean(ownData(admission, 'selectedMission'))
      || (Boolean(ownData(critical, 'activeMission')) && !acceptancePending)));
}
function invalidRepositoryIdentity(blocker, overrides = {}) { return Object.freeze({ valid: false, canonical: false, branch: '', headSha: '', sourceClean: false, worktreeClean: false, runtimeDirtCount: 0, blocker, ...overrides }); }

function runBoundedGitObservation({ repositoryRoot, spawnSyncFn, args }) {
  let result;
  try { result = spawnSyncFn(BATTLE_BRIDGE_WINDOWS_HOST.git, ['-C', repositoryRoot, ...args], { cwd: repositoryRoot, encoding: 'utf8', windowsHide: true, shell: false, timeout: 10_000, maxBuffer: MAX_GIT_STATUS_BYTES }); } catch { return Object.freeze({ ok: false, stdout: '' }); }
  const status = ownData(result, 'status'); const signal = ownData(result, 'signal'); const error = ownData(result, 'error'); const stdout = processResultText(result, 'stdout');
  const ok = status === 0 && signal === null && error === undefined && Buffer.byteLength(stdout, 'utf8') <= MAX_GIT_STATUS_BYTES;
  return Object.freeze({ ok, stdout: ok ? stdout : '' });
}

function parsePorcelainV2Identity(stdout) {
  let branch = ''; let headSha = '';
  for (const line of stdout.split(/\r?\n/)) {
    if (line.startsWith('# branch.head ')) { if (branch) return null; branch = line.slice('# branch.head '.length).trim(); }
    else if (line.startsWith('# branch.oid ')) { if (headSha) return null; headSha = line.slice('# branch.oid '.length).trim().toLowerCase(); }
  }
  return branch && SHA_40.test(headSha) ? Object.freeze({ branch, headSha }) : null;
}

export function inspectMissionWorkerRepositoryIdentity({ env = process.env, spawnSyncFn = spawnSync } = {}) {
  const repositoryRoot = boundedText(env.STEPHANOS_MISSION_WORKER_REPOSITORY_ROOT, 1024);
  const expectedHeadSha = boundedText(env.STEPHANOS_MISSION_WORKER_HEAD_SHA, 40).toLowerCase();
  if (!path.win32.isAbsolute(repositoryRoot) || !SHA_40.test(expectedHeadSha)) return invalidRepositoryIdentity('MISSION_WORKER_LAUNCH_IDENTITY_INVALID');
  const identityArgs = ['status', '--porcelain=v2', '--branch', '--untracked-files=no'];
  const identityBeforeRead = runBoundedGitObservation({ repositoryRoot, spawnSyncFn, args: identityArgs });
  const dirtRead = runBoundedGitObservation({ repositoryRoot, spawnSyncFn, args: ['status', '--porcelain=v1', '--untracked-files=all'] });
  const identityAfterRead = runBoundedGitObservation({ repositoryRoot, spawnSyncFn, args: identityArgs });
  if (!identityBeforeRead.ok || !dirtRead.ok || !identityAfterRead.ok) return invalidRepositoryIdentity('MISSION_WORKER_REPOSITORY_IDENTITY_READ_FAILED');
  const identityBefore = parsePorcelainV2Identity(identityBeforeRead.stdout); const identityAfter = parsePorcelainV2Identity(identityAfterRead.stdout);
  if (!identityBefore || !identityAfter) return invalidRepositoryIdentity('MISSION_WORKER_REPOSITORY_IDENTITY_AMBIGUOUS');
  if (identityBefore.branch !== identityAfter.branch || identityBefore.headSha !== identityAfter.headSha) return invalidRepositoryIdentity('MISSION_WORKER_REPOSITORY_IDENTITY_CHANGED_DURING_READ');
  const dirtLines = dirtRead.stdout.split(/\r?\n/).filter(Boolean); const dirt = classifyDirt(dirtLines); const sourceClean = dirt.blocksSync === false; const worktreeClean = dirtLines.length === 0; const runtimeDirtCount = Array.isArray(dirt.runtimeOnly) ? dirt.runtimeOnly.length : 0; const { branch, headSha } = identityAfter; const canonical = branch === 'main' && headSha === expectedHeadSha && sourceClean;
  return Object.freeze({ valid: true, canonical, branch, headSha, sourceClean, worktreeClean, runtimeDirtCount, blocker: canonical ? '' : branch !== 'main' ? 'CANONICAL_REPOSITORY_BRANCH_NOT_MAIN' : !sourceClean ? 'MISSION_WORKER_CANONICAL_SOURCE_DIRTY' : 'MISSION_WORKER_CANONICAL_HEAD_CHANGED' });
}

export function createMissionWorkerRepositoryLogProjection(identity, checkedAt, reloadRequired = false) {
  return Object.freeze({ schemaVersion: MISSION_WORKER_LOG_PROJECTION_SCHEMA, event: 'repository-identity', checkedAt: boundedText(checkedAt, 48), valid: ownData(identity, 'valid') === true, canonical: ownData(identity, 'canonical') === true, branch: boundedText(ownData(identity, 'branch'), 120), headSha: boundedText(ownData(identity, 'headSha'), 40).toLowerCase(), sourceClean: ownData(identity, 'sourceClean') === true, worktreeClean: ownData(identity, 'worktreeClean') === true, runtimeDirtCount: Number.isInteger(ownData(identity, 'runtimeDirtCount')) ? Math.max(0, Math.min(ownData(identity, 'runtimeDirtCount'), 10_000)) : 0, reloadRequired, blocker: boundedText(ownData(identity, 'blocker'), 160) });
}

export function recurringCalibrationDueParticipantIds(controller) {
  const readiness = ownData(controller, 'recurringCalibrationReadiness');
  const direct = ownData(readiness, 'dueParticipantIds');
  const nested = ownData(ownData(readiness, 'readiness'), 'dueParticipantIds');
  return Object.freeze(boundedTextList(Array.isArray(direct) ? direct : nested, 8, 64));
}

export function launchRecurringCalibrationLane({
  controller,
  env = process.env,
  spawnFn = spawn,
  scriptPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'recurring-calibration-worker.mjs'),
} = {}) {
  const dueParticipantIds = recurringCalibrationDueParticipantIds(controller);
  if (dueParticipantIds.length === 0) {
    return Object.freeze({ launched: false, reason: 'CALIBRATION_NOT_DUE', dueParticipantIds });
  }
  const repoRoot = boundedText(env.STEPHANOS_MISSION_WORKER_REPOSITORY_ROOT, 512);
  const workspaceRoot = boundedText(env.STEPHANOS_SHARED_AGENT_WORKSPACE, 512);
  if (!repoRoot || !workspaceRoot) {
    return Object.freeze({ launched: false, reason: 'CALIBRATION_LANE_PATHS_UNAVAILABLE', dueParticipantIds });
  }
  const child = spawnFn(process.execPath, [scriptPath], {
    cwd: repoRoot,
    env: {
      ...env,
      STEPHANOS_CALIBRATION_DUE_PARTICIPANTS: dueParticipantIds.join(','),
    },
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    shell: false,
  });
  if (typeof child?.unref === 'function') child.unref();
  return Object.freeze({
    launched: true,
    reason: 'CALIBRATION_LANE_LAUNCHED',
    dueParticipantIds,
    pid: Number.isInteger(child?.pid) ? child.pid : null,
  });
}

export function carryCompletionGuardianFailure(tickVerdict, completionGuardianFailureActive) {
  return completionGuardianFailureActive && tickVerdict === 'MISSION_WORKER_TICK_PASS'
    ? 'MISSION_WORKER_COMPLETION_GUARDIAN_FAILED'
    : tickVerdict;
}

const liveWorkerClock = () => new Date().toISOString();

export async function runSupervisedMissionWorker({ argv = process.argv.slice(2), env = process.env, stdout = process.stdout, stderr = process.stderr, bootstrapMailbox = ensureBattleBridgeGitHubCommandMailbox, runControllerCycle = runDurableFlywheelStartupCycle, launchCalibrationLane = launchRecurringCalibrationLane, loadCapacityRoutingInput = readMissionControllerCapacityRoutingInput, runTick = runMissionWorkerTick, readMissionState = (missionId, options = {}) => readMissionRecord(missionId, options), listMissionState = (options = {}) => listMissionRecords(options), appendMissionStateEvent = appendMissionEvent, writeHeartbeat = writeMissionWorkerHeartbeat, readActiveClaim = readMissionWorkerActiveClaim, inspectRepositoryIdentity = inspectMissionWorkerRepositoryIdentity, runCompletionGuardianCycle = runCompletionGuardian, sleep = (delayMs) => new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs)), sleepActiveClaimProbe = (delayMs) => new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs)), activeClaimProbeIntervalMs = MISSION_WORKER_ACTIVE_CLAIM_PROBE_INTERVAL_MS, setIntervalFn = setInterval, clearIntervalFn = clearInterval, now = liveWorkerClock } = {}) {
  const once = argv.includes('--once'); const intervalMs = Number.parseInt(env.STEPHANOS_MISSION_WORKER_INTERVAL_MS || '2000', 10); const heartbeatIntervalMs = Math.max(Number.parseInt(env.STEPHANOS_MISSION_WORKER_HEARTBEAT_INTERVAL_MS || '30000', 10) || 30000, 1000); const claimProbeIntervalMs = Math.max(Number.isFinite(activeClaimProbeIntervalMs) ? activeClaimProbeIntervalMs : MISSION_WORKER_ACTIVE_CLAIM_PROBE_INTERVAL_MS, 1); const completionGuardianEnabled = env.STEPHANOS_COMPLETION_GUARDIAN_ENABLED === '1' || env.STEPHANOS_MISSION_WORKER_TASK_NAME === 'Stephanos Mission Orchestrator Worker'; const completionGuardianIntervalMs = Math.max(Number.parseInt(env.STEPHANOS_COMPLETION_GUARDIAN_INTERVAL_MS || '60000', 10) || 60000, 10_000); const calibrationLaunchIntervalMs = Math.max(Number.parseInt(env.STEPHANOS_CALIBRATION_LAUNCH_INTERVAL_MS || '300000', 10) || 300000, 30_000);
  let exitCode = 0; let lastControllerLogSignature = ''; let lastRepositoryLogSignature = ''; let lastTickLogSignature = ''; let repositoryDriftObserved = false; let consecutiveProgressRechecks = 0; let mailboxBootstrapPending = true; let activeActionGrant; let carriedExecutionDefect = ''; let surfaceFailures = []; let attemptedSurfaceId = ''; let attemptedMissionId = ''; let adapterInvocationStarted = false; let pendingExternalHandoff = null; let lastCompletionGuardianAtMs = 0; let completionGuardianFailureActive = false; let lastCalibrationLaunchSignature = ''; let lastCalibrationLaunchAtMs = 0;
  let consecutiveEmptyCycles = 0;
  const sidelineStalledMission = async (
    missionId,
    failureHistory,
    timestamp,
    threshold = MISSION_WORKER_DEADLOCK_FAILURE_THRESHOLD,
  ) => {
    try {
      const normalizedMissionId = boundedText(missionId, 96).toLowerCase();
      const safeThreshold = Number.isSafeInteger(threshold) && threshold >= 2
        ? threshold
        : MISSION_WORKER_DEADLOCK_FAILURE_THRESHOLD;
      const failureCount = Array.isArray(failureHistory)
        ? failureHistory.filter((entry) => boundedText(ownData(entry, 'evidenceId'), 96).toLowerCase() === normalizedMissionId).length
        : 0;
      if (!normalizedMissionId || failureCount < safeThreshold) {
        return Object.freeze({ trip: false, blocked: false, missionId: normalizedMissionId, failureCount, threshold: safeThreshold });
      }
      const record = await readMissionState(normalizedMissionId, { env });
      const plan = planMissionDeadlockSideline({
        missionId: normalizedMissionId,
        failureHistory,
        missionRecord: record,
        threshold: safeThreshold,
      });
      if (!plan.trip) return Object.freeze({ ...plan, blocked: false });
      const result = await appendMissionStateEvent(missionId, {
        eventId: plan.eventId,
        eventType: 'MISSION_BLOCKED',
        expectedRevision: plan.revision,
        expectedCurrentPhase: plan.currentPhase,
        timestamp,
        reason: plan.reason,
        summary: `Deadlock fuse sidelined ${plan.missionId} for bounded repair so the controller can refill capacity.`,
      }, {
        env,
        root: env.STEPHANOS_MISSION_ORCHESTRATOR_DIR,
        snapshotRoot: env.STEPHANOS_MISSION_OPERATIONS_DIR,
      });
      const state = durableMissionState(result);
      return Object.freeze({
        ...plan,
        blocked: boundedText(ownData(state, 'currentPhase'), 48).toUpperCase() === 'BLOCKED',
        preconditionFailed: ownData(result, 'preconditionFailed') === true,
      });
    } catch (error) {
      return Object.freeze({ trip: false, blocked: false, error: boundedText(error?.message || String(error), 160) });
    }
  };
  do {
    const checkedAt = now(); let identity;
    try { identity = await inspectRepositoryIdentity({ env }); } catch { identity = Object.freeze({ valid: false, canonical: false, branch: '', headSha: '', sourceClean: false, worktreeClean: false, runtimeDirtCount: 0, blocker: 'MISSION_WORKER_REPOSITORY_IDENTITY_READ_FAILED' }); }
    const identityValid = ownData(identity, 'valid') === true; const identityCanonical = ownData(identity, 'canonical') === true; const observedBranch = boundedText(ownData(identity, 'branch'), 120); const observedHeadSha = boundedText(ownData(identity, 'headSha'), 40).toLowerCase(); const observedSourceClean = ownData(identity, 'sourceClean') === true; const expectedHeadSha = boundedText(env.STEPHANOS_MISSION_WORKER_HEAD_SHA, 40).toLowerCase();
    const recoveredLaunchIdentity = identityValid && observedBranch === 'main' && observedHeadSha === expectedHeadSha && observedSourceClean; const changedCanonicalHead = identityValid && observedBranch === 'main' && SHA_40.test(observedHeadSha) && observedHeadSha !== expectedHeadSha && observedSourceClean; const reloadRequired = changedCanonicalHead || (repositoryDriftObserved && recoveredLaunchIdentity);
    const repositoryLog = createMissionWorkerRepositoryLogProjection(identity, checkedAt, reloadRequired); const repositoryLogSignature = stableLogSignature(repositoryLog); if (once || repositoryLogSignature !== lastRepositoryLogSignature) { stdout.write(`${JSON.stringify(repositoryLog)}\n`); lastRepositoryLogSignature = repositoryLogSignature; }
    if (reloadRequired) { stderr.write(`${JSON.stringify({ schemaVersion: MISSION_WORKER_LOG_PROJECTION_SCHEMA, event: 'worker-reload', checkedAt, finalVerdict: 'MISSION_WORKER_CANONICAL_RELOAD_REQUIRED', exitCode: MISSION_WORKER_CANONICAL_RELOAD_EXIT_CODE })}\n`); return MISSION_WORKER_CANONICAL_RELOAD_EXIT_CODE; }
    if (identityValid && !identityCanonical) repositoryDriftObserved = true;
    if (!identityCanonical) { consecutiveProgressRechecks = 0; consecutiveEmptyCycles = 0; if (once) return 0; await sleep(Math.max(Number.isFinite(intervalMs) ? intervalMs : 2000, 250)); continue; }
    if (pendingExternalHandoff && pendingExternalHandoff.missionId) {
      try {
        const durable = await readMissionState(pendingExternalHandoff.missionId, { env });
        const outcome = externalTerminalOutcome(durable, pendingExternalHandoff);
        if (outcome.state === 'SUCCEEDED') {
          surfaceFailures = clearSurfaceFailures(surfaceFailures, pendingExternalHandoff.surfaceId);
          pendingExternalHandoff = null;
          carriedExecutionDefect = '';
        } else if (outcome.state === 'FAILED') {
          surfaceFailures = appendSurfaceFailure(
            surfaceFailures,
            pendingExternalHandoff.surfaceId,
            outcome.failureClass,
            pendingExternalHandoff.missionId,
          );
          pendingExternalHandoff = null;
        }
      } catch {
        // Durable mission truth temporarily unavailable: preserve pending state and do not invent failure.
      }
    }
    let lastTickVerdict = carriedExecutionDefect || 'MISSION_WORKER_TICK_PASS'; let heartbeatWriteFailed = false; let heartbeatWrites = Promise.resolve(); let tickHadActivity = false; let materialProgressRequired = false;
    let emptyControllerCycle = false;
    let matchesCurrentClaimPublication = () => false;
    const queueHeartbeat = (lastTickVerdictValue, timestampUtc = now(), publicationStillCurrent) => {
      const heartbeatActionGrant = activeActionGrant;
      heartbeatWrites = heartbeatWrites.then(async () => {
        try {
          // A timer queued during claim publication must resolve its current
          // verdict after that write, without replaying an old failure over it.
          const deferred = typeof lastTickVerdictValue === 'function';
          if (deferred && heartbeatActionGrant !== activeActionGrant) return undefined;
          if (publicationStillCurrent && !publicationStillCurrent(heartbeatActionGrant)) return undefined;
          const verdict = deferred ? lastTickVerdictValue(heartbeatActionGrant) : lastTickVerdictValue;
          return await writeHeartbeat({ env, timestampUtc, lastTickVerdict: verdict, activeActionGrant: heartbeatActionGrant });
        } catch (error) {
          heartbeatWriteFailed = true;
          stderr.write(`${JSON.stringify({ checkedAt: timestampUtc, finalVerdict: 'MISSION_WORKER_HEARTBEAT_WRITE_FAILED', error: error.message })}\n`);
        }
      });
      return heartbeatWrites;
    };
    const authoritativeHeartbeatVerdict = grant => matchesCurrentClaimPublication(grant)
      ? 'MISSION_WORKER_TICK_RUNNING'
      : carriedExecutionDefect || 'MISSION_WORKER_TICK_RUNNING';
    await queueHeartbeat(authoritativeHeartbeatVerdict, checkedAt); const heartbeatTimer = setIntervalFn(() => { void queueHeartbeat(authoritativeHeartbeatVerdict); }, heartbeatIntervalMs);
    try {
      if (mailboxBootstrapPending) { mailboxBootstrapPending = false; try { const mailboxBootstrap = await bootstrapMailbox({ env }); stdout.write(`${JSON.stringify({ checkedAt: now(), ...mailboxBootstrap })}\n`); } catch (error) { stderr.write(`${JSON.stringify({ checkedAt: now(), finalVerdict: 'MAILBOX_SELF_BOOTSTRAP_FAILED', error: error?.message || String(error), operatorNeeded: true })}\n`); if (once) exitCode = 1; } }
      const capacityRoutingOptions = { root: env.STEPHANOS_SHARED_AGENT_WORKSPACE, repoRoot: env.STEPHANOS_MISSION_WORKER_REPOSITORY_ROOT,
        // An explicit timestamp asks Programme Authority for a fixed snapshot.
        // Live cycles must resample time after preparation and slow reads.
        ...(now === liveWorkerClock ? {} : { nowUtc: checkedAt }),
      };
      let durableSurfaceFailures = [];
      try {
        durableSurfaceFailures = deriveDurableSurfaceFailureHistory(
          await listMissionState({ env }),
          checkedAt,
        );
      } catch {
        durableSurfaceFailures = [];
      }
      const effectiveSurfaceFailures = mergeSurfaceFailureHistory(durableSurfaceFailures, surfaceFailures);
      const controller = await runControllerCycle({}, {
        env,
        ...capacityRoutingOptions,
        sourceRevision: env.STEPHANOS_MISSION_WORKER_HEAD_SHA,
        controllerLivenessEvidence: livenessEvidence(effectiveSurfaceFailures),
      }); const controllerLog = createMissionWorkerControllerLogProjection(controller, checkedAt); const controllerLogSignature = stableLogSignature(controllerLog); if (once || controllerLogSignature !== lastControllerLogSignature) { stdout.write(`${JSON.stringify(controllerLog)}\n`); lastControllerLogSignature = controllerLogSignature; }
      emptyControllerCycle = ownData(controller, 'boundedMutationSteps') === 0
        && ownData(controller, 'allowWorkerTick') === false
        && !ownData(controller, 'workerActionGrant');
      const calibrationDueIds = recurringCalibrationDueParticipantIds(controller);
      const calibrationSignature = calibrationDueIds.join(',');
      const calibrationCheckedAtMs = Date.parse(checkedAt);
      if (!calibrationSignature) {
        lastCalibrationLaunchSignature = '';
        lastCalibrationLaunchAtMs = 0;
      } else if (
        calibrationSignature !== lastCalibrationLaunchSignature
        || !Number.isFinite(calibrationCheckedAtMs)
        || lastCalibrationLaunchAtMs === 0
        || calibrationCheckedAtMs - lastCalibrationLaunchAtMs >= calibrationLaunchIntervalMs
      ) {
        try {
          const calibrationLane = await launchCalibrationLane({ controller, env, checkedAt });
          if (calibrationLane?.launched === true) {
            emptyControllerCycle = false;
            lastCalibrationLaunchSignature = calibrationSignature;
            lastCalibrationLaunchAtMs = Number.isFinite(calibrationCheckedAtMs) ? calibrationCheckedAtMs : Date.now();
            stdout.write(`${JSON.stringify({
              schemaVersion: MISSION_WORKER_LOG_PROJECTION_SCHEMA,
              event: 'calibration-lane',
              checkedAt,
              launched: true,
              dueParticipantIds: calibrationLane.dueParticipantIds,
              pid: calibrationLane.pid ?? null,
              finalVerdict: 'CALIBRATION_LANE_LAUNCHED',
            })}\n`);
          }
        } catch (error) {
          stderr.write(`${JSON.stringify({
            checkedAt,
            finalVerdict: 'CALIBRATION_LANE_LAUNCH_FAILED_SOFT',
            error: error?.message || String(error),
          })}\n`);
        }
      }
      let holdSideline = null;
      const livenessDecision = ownData(controller, 'controllerLivenessDecision');
      const controllerHoldingWithoutAlternate = controller?.allowWorkerTick !== true
        && ownData(livenessDecision, 'controllerShouldRemainEnabled') === true
        && ownData(livenessDecision, 'retryNextScheduledRun') === true
        && boundedText(ownData(livenessDecision, 'reason'), 64) === 'SURFACE_BLOCKED_CONTROLLER_LIVE';
      if (controllerHoldingWithoutAlternate) {
        const lastFailure = surfaceFailures.at(-1);
        const stalledMissionId = boundedText(ownData(lastFailure, 'evidenceId'), 96).toLowerCase();
        holdSideline = await sidelineStalledMission(stalledMissionId, surfaceFailures, checkedAt, 2);
        if (holdSideline.blocked) {
          surfaceFailures = clearMissionFailures(surfaceFailures, stalledMissionId);
          carriedExecutionDefect = '';
          lastTickVerdict = 'MISSION_WORKER_STALLED_MISSION_SIDELINED';
          tickHadActivity = true;
          stdout.write(`${JSON.stringify({
            schemaVersion: MISSION_WORKER_LOG_PROJECTION_SCHEMA,
            event: 'mission-deadlock-fuse',
            checkedAt,
            missionId: holdSideline.missionId,
            failureCount: holdSideline.failureCount,
            surfaces: holdSideline.surfaces,
            finalVerdict: lastTickVerdict,
          })}\n`);
        }
      }
      if (!holdSideline?.blocked && carriedExecutionDefect && boundedText(ownData(controller, 'status'), 32).toUpperCase() === 'HOLD') { carriedExecutionDefect = ''; lastTickVerdict = 'MISSION_WORKER_TICK_PASS'; }
      materialProgressRequired = controllerRequiresMaterialProgress(controller);
      if (controller?.allowWorkerTick === true) {
        const actionGrant = controller.workerActionGrant;
        // Capture the selected contract before any awaited adapter work. Neither
        // an old result nor an in-flight grant mutation may clear its failures.
        const originalGrantJson = JSON.stringify(actionGrant);
        const expectedAction = Object.freeze(JSON.parse(originalGrantJson));
        attemptedSurfaceId = executionSurfaceId(expectedAction);
        attemptedMissionId = boundedText(ownData(expectedAction, 'missionId'), 96).toLowerCase();
        adapterInvocationStarted = false;
        const capacityRoute = boundedText(ownData(actionGrant, 'capacityRoute'), 48);
        const capacityRouting = capacityRoute ? await loadCapacityRoutingInput({ ...capacityRoutingOptions, nowUtc: checkedAt }) : undefined;
        activeActionGrant = actionGrant;
        let tickSettled = false;
        let activeClaimHeartbeatPublished = false;
        let heartbeatGrant = actionGrant, heartbeatGrantJson = originalGrantJson;
        let publishedGrantRegistered = false, activeClaimObserved = false;
        // Publication completion is task-local. A selected or merely read claim
        // cannot stand in for the existing heartbeat writer's atomic receipt.
        let settleClaimPublication, claimPublicationOutcome = null, claimPublicationTimer;
        const claimPublication = new Promise(resolvePublication => { settleClaimPublication = resolvePublication; });
        const finishClaimPublication = value => {
          if (claimPublicationOutcome !== null) return;
          claimPublicationOutcome = value === true;
          clearTimeout(claimPublicationTimer);
          settleClaimPublication(claimPublicationOutcome);
        };
        const sameInFlightGrant = grant => !tickSettled && activeActionGrant === heartbeatGrant
          && JSON.stringify(actionGrant) === originalGrantJson
          && JSON.stringify(heartbeatGrant) === heartbeatGrantJson
          && JSON.stringify(grant) === heartbeatGrantJson;
        // Current claim execution and historical failed outcomes are separate.
        // Settling or changing this exact grant invalidates this witness.
        matchesCurrentClaimPublication = grant => activeClaimHeartbeatPublished && sameInFlightGrant(grant);
        const acceptPublishedActionGrant = grant => {
          // Locked publication may retain the original action's advisory pack.
          // Bind it once before pickup; preserve the independent controller
          // snapshot, and never substitute identity, authority or live custody.
          if (tickSettled || publishedGrantRegistered || activeClaimObserved
              || activeClaimHeartbeatPublished || claimPublicationOutcome !== null
              || !sameInFlightGrant(heartbeatGrant)
              || !missionWorkerActionGrantsMatchV1(actionGrant, actionGrant)) return false;
          const expected = { ...expectedAction,
            engineeringMemoryPack: grant?.engineeringMemoryPack ?? null,
            engineeringMemoryPackId: grant?.engineeringMemoryPackId ?? null };
          if (!missionWorkerActionGrantsMatchV1(expected, grant)) return false;
          heartbeatGrantJson = JSON.stringify(grant);
          heartbeatGrant = Object.freeze(JSON.parse(heartbeatGrantJson));
          activeActionGrant = heartbeatGrant;
          publishedGrantRegistered = true;
          return true;
        };
        const awaitActiveClaimHeartbeat = async grant => {
          if (!sameInFlightGrant(grant)) return false;
          if (!claimPublicationTimer && claimPublicationOutcome === null)
            claimPublicationTimer = setTimeout(() => finishClaimPublication(false), 5000);
          const published = await claimPublication;
          return published && sameInFlightGrant(grant);
        };
        const watchActiveClaim = async () => {
          while (!tickSettled && !activeClaimHeartbeatPublished && claimPublicationOutcome !== false) {
            const observedGrant = heartbeatGrant;
            let activeClaim = null;
            try { activeClaim = await readActiveClaim({ env, actionGrant: observedGrant }); } catch { activeClaim = null; }
            if (tickSettled) { finishClaimPublication(false); return; }
            if (observedGrant !== heartbeatGrant) continue;
            if (activeClaim) {
              if (!sameInFlightGrant(observedGrant)) { finishClaimPublication(false); return; }
              activeClaimObserved = true;
              const published = await queueHeartbeat('MISSION_WORKER_TICK_RUNNING', now(), sameInFlightGrant);
              const record = ownData(published, 'record');
              const exact = sameInFlightGrant(observedGrant) && ownData(published, 'ok') === true
                && ownData(record, 'activeTaskId') === ownData(observedGrant, 'actionId')
                && ownData(record, 'activeTaskId') === ownData(activeClaim, 'activeTaskId')
                && ownData(record, 'activeReceiptId') === ownData(activeClaim, 'activeReceiptId')
                && ownData(record, 'executionPhase') === ownData(activeClaim, 'executionPhase')
                && ownData(record, 'lastTickVerdict') === 'MISSION_WORKER_TICK_RUNNING';
              activeClaimHeartbeatPublished = exact;
              finishClaimPublication(exact);
              return;
            }
            await sleepActiveClaimProbe(claimProbeIntervalMs);
          }
          if (!activeClaimHeartbeatPublished) finishClaimPublication(false);
        };
        adapterInvocationStarted = true;
        let result;
        const tickPromise = runTick({ env, actionGrant, capacityRouting,
          acceptPublishedActionGrant, awaitActiveClaimHeartbeat });
        const activeClaimWatcher = watchActiveClaim();
        try { result = await tickPromise; }
        finally { tickSettled = true; finishClaimPublication(false); await activeClaimWatcher; activeActionGrant = undefined; }
        const tickLog = createMissionWorkerTickLogProjection(result, checkedAt,
          JSON.stringify(actionGrant) === originalGrantJson ? expectedAction : null);
        const tickMadeMaterialProgress = tickLog.processingSuccess;
        tickHadActivity = missionWorkerTickHadActivity(result);
        if (externalHandoffPending(result)) {
          const externalMissionId = ownData(expectedAction, 'missionId');
          pendingExternalHandoff = Object.freeze({
            surfaceId: ownData(expectedAction, 'adapter'),
            missionId: typeof externalMissionId === 'string' && /^[a-z0-9][a-z0-9._-]{2,127}$/.test(externalMissionId) ? externalMissionId : '',
            actionId: ownData(expectedAction, 'actionId'),
          });
          carriedExecutionDefect = '';
          lastTickVerdict = 'MISSION_WORKER_EXTERNAL_HANDOFF_PENDING';
        }
        else if (tickMadeMaterialProgress) {
          surfaceFailures = clearMissionFailures(
            clearSurfaceFailures(surfaceFailures, attemptedSurfaceId),
            attemptedMissionId,
          );
          carriedExecutionDefect = '';
          lastTickVerdict = 'MISSION_WORKER_TICK_PASS';
        }
        else if (materialProgressRequired) {
          surfaceFailures = appendSurfaceFailure(
            surfaceFailures,
            attemptedSurfaceId,
            tickLog.processingBlocker || executionSurfaceFailureClass(result),
            attemptedMissionId,
          );
          const sideline = await sidelineStalledMission(attemptedMissionId, surfaceFailures, checkedAt);
          if (sideline.blocked) {
            surfaceFailures = clearMissionFailures(surfaceFailures, attemptedMissionId);
            carriedExecutionDefect = '';
            lastTickVerdict = 'MISSION_WORKER_STALLED_MISSION_SIDELINED';
            tickHadActivity = true;
            stdout.write(`${JSON.stringify({
              schemaVersion: MISSION_WORKER_LOG_PROJECTION_SCHEMA,
              event: 'mission-deadlock-fuse',
              checkedAt,
              missionId: sideline.missionId,
              failureCount: sideline.failureCount,
              surfaces: sideline.surfaces,
              finalVerdict: lastTickVerdict,
            })}\n`);
          } else {
            lastTickVerdict = 'CONTROLLER_EXECUTION_DEFECT_NO_MATERIAL_PROGRESS';
            carriedExecutionDefect = lastTickVerdict;
            stderr.write(`${JSON.stringify({ checkedAt: now(), finalVerdict: lastTickVerdict, missionId: boundedText(ownData(actionGrant, 'missionId'), 96), actionId: boundedText(ownData(actionGrant, 'actionId'), 96) })}\n`); if (once) exitCode = 1;
          }
        }
        const tickLogSignature = stableLogSignature(tickLog); if (once || tickLogSignature !== lastTickLogSignature) { stdout.write(`${JSON.stringify(tickLog)}\n`); lastTickLogSignature = tickLogSignature; }
      } else if (materialProgressRequired) { lastTickVerdict = 'CONTROLLER_EXECUTION_DEFECT_NO_WORKER_GRANT'; carriedExecutionDefect = lastTickVerdict; stderr.write(`${JSON.stringify({ checkedAt: now(), finalVerdict: lastTickVerdict })}\n`); if (once) exitCode = 1; }
    } catch (error) {
      let sideline = null;
      if (attemptedSurfaceId && adapterInvocationStarted) {
        surfaceFailures = appendSurfaceFailure(
          surfaceFailures,
          attemptedSurfaceId,
          'MISSION_WORKER_TICK_FAILED',
          attemptedMissionId,
        );
        sideline = await sidelineStalledMission(attemptedMissionId, surfaceFailures, checkedAt);
      }
      activeActionGrant = undefined;
      if (sideline?.blocked === true) {
        surfaceFailures = clearMissionFailures(surfaceFailures, attemptedMissionId);
        carriedExecutionDefect = '';
        lastTickVerdict = 'MISSION_WORKER_STALLED_MISSION_SIDELINED';
        tickHadActivity = true;
        stdout.write(`${JSON.stringify({
          schemaVersion: MISSION_WORKER_LOG_PROJECTION_SCHEMA,
          event: 'mission-deadlock-fuse',
          checkedAt,
          missionId: sideline.missionId,
          failureCount: sideline.failureCount,
          surfaces: sideline.surfaces,
          finalVerdict: lastTickVerdict,
        })}\n`);
      } else {
        lastTickVerdict = 'MISSION_WORKER_TICK_FAILED';
        stderr.write(`${JSON.stringify({ checkedAt, finalVerdict: lastTickVerdict, error: error.message })}\n`); if (once) exitCode = 1;
      }
    } finally { clearIntervalFn(heartbeatTimer); await heartbeatWrites; }
    attemptedSurfaceId = ''; attemptedMissionId = ''; adapterInvocationStarted = false;
    if (completionGuardianEnabled) {
      const checkedAtMs = Date.parse(checkedAt);
      const guardianDue = Number.isFinite(checkedAtMs)
        && (once || lastCompletionGuardianAtMs === 0 || checkedAtMs - lastCompletionGuardianAtMs >= completionGuardianIntervalMs);
      if (guardianDue) {
        lastCompletionGuardianAtMs = checkedAtMs;
        try {
          const guardian = await runCompletionGuardianCycle({
            env,
            observedAtUtc: checkedAt,
            repoRoot: env.STEPHANOS_MISSION_WORKER_REPOSITORY_ROOT,
            workspaceRoot: env.STEPHANOS_SHARED_AGENT_WORKSPACE,
            missionRoot: env.STEPHANOS_MISSION_ORCHESTRATOR_DIR,
          });
          stdout.write(`${JSON.stringify({
            schemaVersion: MISSION_WORKER_LOG_PROJECTION_SCHEMA,
            event: 'completion-guardian',
            checkedAt,
            ok: guardian?.ok === true,
            finalVerdict: boundedText(guardian?.finalVerdict, 64),
            publicationBlocker: boundedText(guardian?.writes?.statusWrite?.reason, 80),
            actionableCount: Number.isInteger(guardian?.projection?.actionableCount)
              ? guardian.projection.actionableCount
              : 0,
          })}\n`);
          if (guardian?.ok !== true) {
            completionGuardianFailureActive = true;
            lastTickVerdict = 'MISSION_WORKER_COMPLETION_GUARDIAN_FAILED';
            if (once) exitCode = 1;
          } else {
            completionGuardianFailureActive = false;
          }
        } catch (error) {
          completionGuardianFailureActive = true;
          lastTickVerdict = 'MISSION_WORKER_COMPLETION_GUARDIAN_FAILED';
          stderr.write(`${JSON.stringify({
            checkedAt,
            finalVerdict: lastTickVerdict,
            error: error?.message || String(error),
          })}\n`);
          if (once) exitCode = 1;
        }
      }
    }
    await queueHeartbeat(carryCompletionGuardianFailure(lastTickVerdict, completionGuardianFailureActive)); if (heartbeatWriteFailed && once) exitCode = 1;
    if (!once) {
      const steadyDelayMs = Math.max(Number.isFinite(intervalMs) ? intervalMs : 2000, 250);
      const canBackOff = emptyControllerCycle && !tickHadActivity && !materialProgressRequired
        && !pendingExternalHandoff && !activeActionGrant && !heartbeatWriteFailed
        && !completionGuardianFailureActive && lastTickVerdict === 'MISSION_WORKER_TICK_PASS';
      consecutiveEmptyCycles = canBackOff ? Math.min(consecutiveEmptyCycles + 1, 8) : 0;
      // Every cycle still reads fresh canonical evidence. Only explicitly
      // non-mutating cycles back off; active grants and progress retain their
      // existing cadence. Avoid reopening the entire history every two seconds
      // while held/idle, which otherwise drives thousands of Defender checks.
      let delayMs = canBackOff
        ? Math.max(steadyDelayMs, Math.min(MAX_EMPTY_CONTROLLER_DELAY_MS, steadyDelayMs * (2 ** consecutiveEmptyCycles)))
        : steadyDelayMs;
      if (tickHadActivity && consecutiveProgressRechecks < MAX_CONSECUTIVE_PROGRESS_RECHECKS) {
        consecutiveProgressRechecks += 1;
        delayMs = PROGRESS_RECHECK_INTERVAL_MS;
      } else { consecutiveProgressRechecks = 0; }
      await sleep(delayMs);
    }
  } while (!once);
  return exitCode;
}

export function isDirectCliEntrypoint({ metaUrl = import.meta.url, argv1 = process.argv[1] } = {}) { if (!argv1) return false; return path.resolve(fileURLToPath(metaUrl)) === path.resolve(argv1); }
if (isDirectCliEntrypoint()) process.exitCode = await runSupervisedMissionWorker();
