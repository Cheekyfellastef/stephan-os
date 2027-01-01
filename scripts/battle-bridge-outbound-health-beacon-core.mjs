#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BATTLE_BRIDGE_WINDOWS_HOST } from '../shared/agents/battleBridgeWindowsHosts.mjs';
import { buildBattleBridgeTelemetryAutorepairProjection } from '../shared/agents/battleBridgeTelemetryAutorepairV1.mjs';
import { projectMissionWorkerBeaconState } from '../shared/agents/missionWorkerBeaconStateV1.mjs';
import {
  POST_SYNC_REFRESH_CLASSIFICATIONS,
  POST_SYNC_REFRESH_TARGETS,
  projectPostSyncSovereignRelayObservation,
  projectPostSyncTargetFailureHistory,
} from '../shared/agents/postSyncRuntimeRefreshCoordinator.mjs';
import { projectSovereignCaretakerExecutionEvidence } from '../shared/agents/battleBridgeControlPlaneSelfRepairV1.mjs';
import { invalidateBrokeredGithubObservation, publishBrokeredGithubMutation, readBrokeredGithubJson } from '../shared/agents/githubObservationBrokerV1.mjs';
import {
  MAILBOX_RECEIPT_GITHUB_ISSUE,
  MAILBOX_RECEIPT_GITHUB_REPOSITORY,
  extractTrustedMailboxCommandComment,
  extractTrustedMailboxReceiptComment,
} from '../shared/agents/mailboxReceiptIndexGitHubMirror.mjs';

export const BATTLE_BRIDGE_OUTBOUND_BEACON_SCHEMA = 'stephanos.battle-bridge-outbound-health-beacon.v1';
export const BATTLE_BRIDGE_OUTBOUND_BEACON_MARKER = '<!-- stephanos-battle-bridge-outbound-health-beacon -->';
export const BATTLE_BRIDGE_OUTBOUND_BEACON_ISSUE = 1889;
export const BATTLE_BRIDGE_OUTBOUND_BEACON_REPOSITORY = 'Cheekyfellastef/stephan-os';
export const BATTLE_BRIDGE_OUTBOUND_BEACON_OWNER = 'Cheekyfellastef';
export const MAILBOX_INGRESS_GRACE_MS = 10 * 60 * 1000;
export const MAILBOX_INGRESS_LOOKBACK_MS = 4 * 60 * 60 * 1000;
export const MAILBOX_INGRESS_PAGE_SIZE = 25;
export const MAILBOX_INGRESS_MAX_PAGES = 24;
export const DIRT_ITEM_IDENTITY_SCHEME = 'sha256-domain-separated-path-v1';

const SHA = /^[0-9a-f]{40}$/;
const MAX_STATUS_BYTES = 64 * 1024;
const MAX_GITHUB_BYTES = 512 * 1024;
const MAX_DIRT_IDENTITIES = 64;
const REFRESH_TARGET_IDS = new Set(Object.values(POST_SYNC_REFRESH_TARGETS));
const REFRESH_CLASSIFICATIONS = new Set(Object.values(POST_SYNC_REFRESH_CLASSIFICATIONS));
const SYNC_AND_REFRESH_STATUS_PATH = 'status/battle-bridge-sync-and-refresh-current.json';
const STEPHANOS_CORE_STATUS_PATH = 'status/stephanos-core-daemon-current.json';
const STATUS_SPECS = Object.freeze([
  Object.freeze({ id: 'githubSync', path: 'status/battle-bridge-github-sync-current.json', staleAfterMs: 180_000 }),
  Object.freeze({ id: 'postSyncRefresh', path: 'status/post-sync-runtime-refresh-current.json', staleAfterMs: 300_000 }),
  Object.freeze({ id: 'ignition', path: 'status/battle-bridge-ignition-supervisor-current.json', staleAfterMs: 300_000 }),
  Object.freeze({ id: 'battleBridge', path: 'status/battle-bridge-current.json', staleAfterMs: 300_000 }),
  Object.freeze({ id: 'recoveryMesh', path: 'status/battle-bridge-recovery-mesh-current.json', staleAfterMs: 180_000 }),
  Object.freeze({ id: 'mailbox', path: 'status/battle-bridge-mailbox-receipt-index.json', staleAfterMs: 420_000 }),
  Object.freeze({ id: 'missionWorker', path: 'status/mission-orchestrator-worker-heartbeat.json', staleAfterMs: 180_000 }),
]);

function text(value, limit = 180) {
  const normalized = String(value ?? '').trim();
  return normalized.length > limit ? normalized.slice(0, limit) : normalized;
}

function safeStatusCode(value) {
  const normalized = text(value, 180).toUpperCase();
  return normalized && /^[A-Z0-9_:-]+$/.test(normalized) ? normalized : '';
}

function safeSha(value) {
  const normalized = text(value, 40).toLowerCase();
  return SHA.test(normalized) ? normalized : '';
}

function timestamp(value) {
  const ms = Date.parse(String(value || ''));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}

function readJsonBounded(path) {
  if (!existsSync(path)) return null;
  try {
    const source = readFileSync(path, 'utf8');
    if (Buffer.byteLength(source, 'utf8') > MAX_STATUS_BYTES) return null;
    const parsed = JSON.parse(source);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function nestedHead(record = {}) {
  return record.backendIdentity?.sourceHead
    || record.sourceTruth?.head
    || record.sourceTruthVerdict?.sourceHead
    || record.servedRuntimeProof?.sourceHead
    || '';
}

function recordHead(record = {}) {
  return safeSha(
    record.localHeadAfter
    || record.localHead
    || record.sourceHead
    || record.headSha
    || record.afterHead
    || record.currentHead
    || record.expectedHead
    || record.remoteHeadObserved
    || nestedHead(record),
  );
}

function recordObservedAt(record = {}) {
  return timestamp(
    record.timestampUtc
    || record.observedAtUtc
    || record.heartbeatAtUtc
    || record.heartbeatAt
    || record.completedAt
    || record.updatedAtUtc
    || record.generatedAt
    || record.generatedAtUtc
    || record.publishedAtUtc,
  );
}

function recordRawState(record = {}) {
  return text(
    record.classification
    || record.finalVerdict
    || record.status
    || record.state
    || record.phase
    || record.tickVerdict
    || record.readiness
    || record.trafficLight
    || 'UNKNOWN',
    120,
  ).toUpperCase();
}

function serviceFacts(record = {}) {
  const facts = record.observedServiceFacts || record.services || {};
  if (!facts || typeof facts !== 'object' || Array.isArray(facts)) return Object.freeze({});
  const allowed = {};
  for (const [id, value] of Object.entries(facts)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    allowed[id] = Object.freeze({
      ready: value.ready === true,
      state: text(value.state || '', 40),
      head: safeSha(value.head || value.sourceHead || value.runtimeHead || value.expectedHead),
    });
  }
  return Object.freeze(allowed);
}

function numericCount(value) {
  const count = Number(value);
  return Number.isInteger(count) && count >= 0 ? count : null;
}

function dirtPathValue(value) {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  return value.path || value.relativePath || value.file || value.fileName || value.name || '';
}

function normalizeDirtPath(value) {
  const path = String(dirtPathValue(value) || '').trim();
  if (!path || path.length > 4096) return '';
  return path
    .replaceAll('\\', '/')
    .replace(/^\.\/+/, '')
    .replace(/\/{2,}/g, '/')
    .toLowerCase();
}

function dirtItemId(classification, normalizedPath) {
  return createHash('sha256')
    .update(`stephanos.battle-bridge.dirt.v1\0${BATTLE_BRIDGE_OUTBOUND_BEACON_REPOSITORY}\0${classification}\0${normalizedPath}`)
    .digest('hex');
}

function dirtItemIdentities(source) {
  const buckets = [
    ['tracked-source', ['trackedSource', 'trackedSourcePaths']],
    ['untracked-source', ['untrackedSource', 'untrackedSourcePaths']],
    ['unknown', ['unknown', 'unknownPaths']],
    ['generated-source', ['generatedSource', 'generatedSourcePaths']],
    ['runtime-only', ['runtimeOnly', 'runtimeOnlyPaths']],
    ['blocking-hidden', ['hiddenSource', 'hidden', 'hiddenPaths']],
    ['blocking-sample', ['blockingSamples']],
  ];
  const blockingClasses = new Set(['tracked-source', 'untracked-source', 'unknown', 'blocking-hidden', 'blocking-sample']);
  const seenPaths = new Set();
  const identities = [];
  let limitReached = false;
  for (const [classification, keys] of buckets) {
    for (const key of keys) {
      const values = Array.isArray(source[key]) ? source[key] : [];
      for (const value of values) {
        const normalizedPath = normalizeDirtPath(value);
        if (!normalizedPath || seenPaths.has(normalizedPath)) continue;
        seenPaths.add(normalizedPath);
        if (identities.length >= MAX_DIRT_IDENTITIES) {
          limitReached = true;
          continue;
        }
        identities.push(Object.freeze({
          classification,
          id: dirtItemId(classification, normalizedPath),
        }));
      }
    }
  }
  const blockingIdentityCount = identities.filter((item) => blockingClasses.has(item.classification)).length;
  return Object.freeze({
    identities: Object.freeze(identities),
    blockingIdentityCount,
    limitReached,
  });
}

function dirtFacts(record = {}) {
  const source = record.dirtClassification || record.dirtSummary || record.sourceDirt || record.dirt || null;
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return Object.freeze({ known: false, blocksSync: false, blockingCount: 0 });
  }
  const tracked = numericCount(source.trackedSourceCount) ?? (Array.isArray(source.trackedSource) ? source.trackedSource.length : null);
  const untracked = numericCount(source.untrackedSourceCount) ?? (Array.isArray(source.untrackedSource) ? source.untrackedSource.length : null);
  const unknown = numericCount(source.unknownCount) ?? (Array.isArray(source.unknown) ? source.unknown.length : null);
  const runtimeOnly = numericCount(source.runtimeOnlyCount) ?? (Array.isArray(source.runtimeOnly) ? source.runtimeOnly.length : null);
  const generated = numericCount(source.generatedSourceCount) ?? (Array.isArray(source.generatedSource) ? source.generatedSource.length : null);
  const known = [tracked, untracked, unknown, runtimeOnly, generated].some((value) => value !== null) || typeof source.blocksSync === 'boolean';
  const blockingCount = (tracked || 0) + (untracked || 0) + (unknown || 0);
  const identity = dirtItemIdentities(source);
  const identityCoverage = blockingCount === 0
    ? 'NOT_REQUIRED'
    : identity.blockingIdentityCount >= blockingCount
      ? 'COMPLETE'
      : identity.blockingIdentityCount > 0
        ? 'PARTIAL'
        : 'UNAVAILABLE';
  return Object.freeze({
    known,
    blocksSync: source.blocksSync === true || blockingCount > 0,
    blockingCount,
    trackedSourceCount: tracked ?? 0,
    untrackedSourceCount: untracked ?? 0,
    unknownCount: unknown ?? 0,
    runtimeOnlyCount: runtimeOnly ?? 0,
    generatedSourceCount: generated ?? 0,
    pathValuesPublished: false,
    pathIdentityValuesPublished: identity.identities.length > 0,
    pathIdentityScheme: DIRT_ITEM_IDENTITY_SCHEME,
    pathIdentityLimit: MAX_DIRT_IDENTITIES,
    pathIdentityLimitReached: identity.limitReached,
    blockingIdentityCount: identity.blockingIdentityCount,
    identityCoverage,
    itemIdentities: identity.identities,
  });
}

function housekeeperFacts(record = {}) {
  const source = record.housekeeper || record.housekeeperStatus || record.housekeep || record.housekeeperCycle || null;
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return Object.freeze({ observed: false, state: 'UNPROVEN', observedAtUtc: '', head: '', blocker: '' });
  }
  return Object.freeze({
    observed: true,
    state: text(source.state || source.status || source.finalVerdict || 'UNKNOWN', 80).toUpperCase(),
    observedAtUtc: timestamp(source.observedAtUtc || source.timestampUtc || source.completedAt || source.generatedAtUtc),
    head: safeSha(source.head || source.sourceHead || source.expectedHead),
    blocker: text(source.blocker || source.blockerId || '', 120),
  });
}

function runtimeHeads(record = {}) {
  const served = record.servedRuntimeProof || record.servedRuntime || {};
  const build = record.buildProof || record.build || {};
  return Object.freeze({
    builtHead: safeSha(record.builtHead || record.buildHead || build.head || build.sourceHead),
    servedHead: safeSha(record.servedHead || served.head || served.sourceHead || served.expectedHead),
    runtimeHead: safeSha(record.runtimeHead || record.backendIdentity?.sourceHead || record.runtimeIdentity?.sourceHead),
  });
}

// This is bounded observation of the existing refresh plan and checkpoints.
// A target's reported result is not proof of an installed/loaded process.
function projectCaretakerBeaconFacts(value, expectedHead, nowMs, historical = false) {
  const evidence = projectSovereignCaretakerExecutionEvidence(value);
  const absent = evidenceState => Object.freeze({ evidenceState, historical, diagnosticOnly: true });
  if (!evidence) return absent(value == null ? 'MISSING' : 'INVALID');
  const observedMs = Date.parse(evidence.observedAtUtc);
  if (!Number.isFinite(nowMs) || observedMs > nowMs + 60_000) return absent('FUTURE_DATED');
  const expected = typeof expectedHead === 'string' && /^[a-f0-9]{40}$/.test(expectedHead) ? expectedHead : '';
  const sourceHeadMatchesExpected = expected ? evidence.expectedSourceHead === expected : null;
  const ageMs = Math.max(0, nowMs - observedMs);
  return Object.freeze({
    ...evidence,
    historical,
    sourceHeadMatchesExpected,
    ageMs,
    evidenceState: historical ? 'HISTORICAL'
      : sourceHeadMatchesExpected !== true ? 'HEAD_MISMATCH' : ageMs > 300_000 ? 'STALE' : 'OBSERVED',
  });
}

function projectTargetFailureBeaconFacts(value, expectedHead, nowMs) {
  const history = projectPostSyncTargetFailureHistory(value, { nowMs });
  if (!history) return Object.freeze({ evidenceState: value == null ? 'MISSING' : 'INVALID',
    failures: Object.freeze([]), historical: true, diagnosticOnly: true });
  const sourceHeadMatchesExpected = typeof expectedHead === 'string' && /^[a-f0-9]{40}$/.test(expectedHead)
    ? history.expectedSourceHead === expectedHead : null;
  return Object.freeze({ ...history, sourceHeadMatchesExpected,
    evidenceState: sourceHeadMatchesExpected !== true ? 'HEAD_MISMATCH' : history.failures.length ? 'HISTORICAL' : 'EMPTY',
    failures: Object.freeze(history.failures.map(row => Object.freeze({ ...row,
      ageMs: Math.max(0, nowMs - Date.parse(row.observedAtUtc)), historical: true, diagnosticOnly: true }))),
  });
}

export function projectPostSyncRefreshBeaconFacts(record, expectedHead = '', nowMs = Date.now()) {
  const source = record && typeof record === 'object' && !Array.isArray(record) ? record : null;
  const strictHead = (value) => typeof value === 'string' && value.length === 40 && /^[a-f0-9]{40}$/i.test(value)
    ? value.toLowerCase() : '';
  const pathCount = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const boolean = (value) => typeof value === 'boolean' ? value : null;
  const typedBlocker = (value) => {
    if (typeof value !== 'string' || value.length > 160) return '';
    const parts = value.split(':');
    if (!/^[A-Z][A-Z0-9_]*$/.test(parts[0]) || parts.length > 2) return '';
    if (parts.length === 2 && !REFRESH_TARGET_IDS.has(parts[1]) && !/^[A-Z0-9_]+$/.test(parts[1])) return '';
    return value;
  };
  const classification = REFRESH_CLASSIFICATIONS.has(source?.classification) ? source.classification : 'UNKNOWN';
  const spatialAdoptionRequired = boolean(source?.spatialAdoptionRequired);
  const spatialAdoptionPathCount = Number.isSafeInteger(source?.spatialAdoptionPathCount)
    && source.spatialAdoptionPathCount >= 0 && source.spatialAdoptionPathCount <= 2 ? source.spatialAdoptionPathCount : null;
  const spatialSuccessContradiction = spatialAdoptionRequired === true && (
    classification === POST_SYNC_REFRESH_CLASSIFICATIONS.REFRESH_COMPLETE
    || classification === POST_SYNC_REFRESH_CLASSIFICATIONS.NO_RUNTIME_REFRESH_REQUIRED
    || source?.phase === 'complete' || source?.finalVerdict === 'POST_SYNC_RUNTIME_REFRESH_PASS'
    || source?.ok === true || source?.exactHeadProofOk === true);
  const spatialMetadataInvalid = (source?.spatialAdoptionRequired !== undefined && spatialAdoptionRequired === null)
    || (source?.spatialAdoptionPathCount !== undefined && spatialAdoptionPathCount === null)
    || (spatialAdoptionPathCount > 0 && spatialAdoptionRequired !== true)
    || (classification === POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED && spatialAdoptionRequired !== true)
    || spatialSuccessContradiction;
  const targets = Array.isArray(source?.targetIds) ? source.targetIds : null;
  const results = Array.isArray(source?.resultTargets) ? source.resultTargets : null;
  const limit = REFRESH_TARGET_IDS.size;
  const truncated = Boolean((targets && targets.length > limit) || (results && results.length > limit));
  let invalid = Boolean(source && classification === 'UNKNOWN') || spatialMetadataInvalid;
  const targetIds = [];
  const seenTargets = new Set();
  for (const targetId of targets?.slice(0, limit) || []) {
    if (!REFRESH_TARGET_IDS.has(targetId) || seenTargets.has(targetId)) { invalid = true; continue; }
    seenTargets.add(targetId);
    targetIds.push(targetId);
  }
  const boundedResults = results?.slice(0, limit) || [];
  const resultCounts = new Map();
  for (const entry of boundedResults) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || !REFRESH_TARGET_IDS.has(entry.targetId)) {
      invalid = true;
      continue;
    }
    resultCounts.set(entry.targetId, (resultCounts.get(entry.targetId) || 0) + 1);
  }
  const expected = strictHead(expectedHead);
  const beforeHead = strictHead(source?.beforeHead);
  const afterHead = strictHead(source?.afterHead);
  const resultTargets = [];
  // An oversized result list could hide a later contradictory observation.
  // Preserve the plan, but do not select a favorable prefix as target proof.
  for (const entry of results && results.length <= limit ? boundedResults : []) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || !REFRESH_TARGET_IDS.has(entry.targetId)) continue;
    if (resultCounts.get(entry.targetId) !== 1) { invalid = true; continue; }
    const sourceHead = strictHead(entry.sourceHead);
    const blocker = typedBlocker(entry.blocker);
    if (!seenTargets.has(entry.targetId)
      || (entry.ok != null && typeof entry.ok !== 'boolean')
      || (entry.exactHeadProofOk != null && typeof entry.exactHeadProofOk !== 'boolean')
      || (entry.sourceHead != null && entry.sourceHead !== '' && !sourceHead)
      || (entry.blocker != null && entry.blocker !== '' && !blocker)) invalid = true;
    const sovereignRelayObservation = entry.targetId === POST_SYNC_REFRESH_TARGETS.SOVEREIGN_COMMANDER
      ? projectPostSyncSovereignRelayObservation(entry.sovereignRelayObservation, expected)
      : null;
    resultTargets.push(Object.freeze({
      targetId: entry.targetId,
      ok: boolean(entry.ok),
      exactHeadProofOk: boolean(entry.exactHeadProofOk),
      sourceHead,
      sourceHeadMatchesExpected: sourceHead && expected ? sourceHead === expected : null,
      blocker,
      ...(sovereignRelayObservation ? { sovereignRelayObservation } : {}),
    }));
  }
  return Object.freeze({
    classification,
    evidenceState: truncated ? 'TRUNCATED' : invalid ? 'INVALID' : !source || !targets || !results ? 'MISSING' : 'OBSERVED',
    truncated,
    // Existing Git-range observations only; no path values or refresh authority.
    beforeHead,
    afterHead,
    afterHeadMatchesExpected: afterHead && expected ? afterHead === expected : null,
    changedPathCount: pathCount(source?.changedPathCount),
    noRuntimePathCount: pathCount(source?.noRuntimePathCount),
    openClawPathCount: pathCount(source?.openClawPathCount),
    spatialAdoptionPathCount,
    spatialAdoptionRequired,
    unknownPathCount: pathCount(source?.unknownPathCount),
    unsafePathCount: pathCount(source?.unsafePathCount),
    targetIds: Object.freeze(targetIds),
    resultTargets: Object.freeze(resultTargets),
    sovereignCaretakerExecution: projectCaretakerBeaconFacts(source?.sovereignCaretakerExecution, expected, nowMs),
    lastSovereignCaretakerFailure: projectCaretakerBeaconFacts(source?.lastSovereignCaretakerFailure, expected, nowMs, true),
    targetFailureHistory: projectTargetFailureBeaconFacts(source?.targetFailureHistory, expected, nowMs),
  });
}

// Public completion is a statement about outstanding obligations, not the most
// recent refresh phase. Target checkpoints and their age cannot pay Spatial debt.
function projectPostSyncRefreshPublicState(runtimeRefresh, { rawState, blocker, stale }) {
  if (runtimeRefresh.evidenceState === 'INVALID' || runtimeRefresh.evidenceState === 'TRUNCATED') {
    return Object.freeze({ state: 'UNPROVEN', blocker: `POST_SYNC_REFRESH_EVIDENCE_${runtimeRefresh.evidenceState}` });
  }
  if (runtimeRefresh.spatialAdoptionRequired === true) {
    return Object.freeze({
      state: POST_SYNC_REFRESH_CLASSIFICATIONS.BLOCKED_SPATIAL_ADOPTION_REQUIRED,
      blocker: blocker || 'SPATIAL_RESIDENT_ADOPTION_UNPROVEN',
    });
  }
  return Object.freeze({ state: stale ? 'STALE' : (rawState || 'UNKNOWN'), blocker });
}

export function projectBeaconStatus(record, spec, nowMs = Date.now(), expectedHead = '') {
  if (!record) {
    return Object.freeze({
      id: spec.id,
      state: 'UNPROVEN',
      rawState: 'UNPROVEN',
      observedAtUtc: '',
      ageMs: null,
      head: '',
      blocker: 'STATUS_MISSING',
      serviceFacts: Object.freeze({}),
      dirtFacts: Object.freeze({ known: false, blocksSync: false, blockingCount: 0 }),
      housekeeperFacts: Object.freeze({ observed: false, state: 'UNPROVEN', observedAtUtc: '', head: '', blocker: '' }),
      runtimeHeads: Object.freeze({ builtHead: '', servedHead: '', runtimeHead: '' }),
      ...(spec.id === 'postSyncRefresh' ? { runtimeRefresh: projectPostSyncRefreshBeaconFacts(record, expectedHead, nowMs) } : {}),
    });
  }
  const observedAtUtc = recordObservedAt(record);
  const observedMs = Date.parse(observedAtUtc);
  // Generic recurring telemetry must not present future records as fresh proof.
  // Preserve the established 60s tolerance and specialized source-event/worker paths.
  if (['githubSync', 'ignition', 'battleBridge', 'recoveryMesh', 'mailbox'].includes(spec.id)
    && Number.isFinite(nowMs) && Number.isFinite(observedMs) && observedMs - nowMs > 60_000) {
    return Object.freeze({
      ...projectBeaconStatus(null, spec, nowMs, expectedHead),
      rawState: recordRawState(record), observedAtUtc,
      blocker: 'STATUS_FUTURE_DATED',
    });
  }
  const ageMs = Number.isFinite(observedMs) ? Math.max(0, nowMs - observedMs) : null;
  const stale = ageMs === null || ageMs > spec.staleAfterMs;
  const rawState = recordRawState(record);
  const blocker = text(record.blocker || record.exactNextAction || record.blockerId || '', 180);
  if (spec.id === 'missionWorker' && safeSha(expectedHead)) {
    const missionWorkerFacts = projectMissionWorkerBeaconState(record, {
      nowMs,
      staleAfterMs: spec.staleAfterMs,
      expectedHead,
    });
    return Object.freeze({
      id: spec.id,
      state: missionWorkerFacts.state,
      rawState: missionWorkerFacts.rawState,
      observedAtUtc: missionWorkerFacts.observedAtUtc,
      ageMs: missionWorkerFacts.ageMs,
      head: missionWorkerFacts.head,
      blocker: missionWorkerFacts.blocker || blocker,
      serviceFacts: serviceFacts(record),
      dirtFacts: dirtFacts(record),
      housekeeperFacts: housekeeperFacts(record),
      runtimeHeads: runtimeHeads(record),
      missionWorkerFacts,
    });
  }
  const runtimeRefresh = spec.id === 'postSyncRefresh' ? projectPostSyncRefreshBeaconFacts(record, expectedHead, nowMs) : null;
  const publicState = runtimeRefresh
    ? projectPostSyncRefreshPublicState(runtimeRefresh, { rawState, blocker, stale })
    : { state: stale ? 'STALE' : (rawState || 'UNKNOWN'), blocker };
  return Object.freeze({
    id: spec.id,
    state: publicState.state,
    rawState,
    observedAtUtc,
    ageMs,
    head: recordHead(record),
    blocker: publicState.blocker,
    serviceFacts: serviceFacts(record),
    dirtFacts: dirtFacts(record),
    housekeeperFacts: housekeeperFacts(record),
    runtimeHeads: runtimeHeads(record),
    ...(runtimeRefresh ? { runtimeRefresh } : {}),
  });
}

// The fixed Core status is the writer's self-report, not a native process or
// lock-ownership witness. Never use the generic service/publication aliases
// (including desired head) as proof of this writer's observed identity/time.
function coreAutonomyOwn(record, field) {
  const descriptor = Object.getOwnPropertyDescriptor(record, field);
  return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
}

function coreAutonomyStatusCode(value) {
  return typeof value === 'string' ? safeStatusCode(value) : '';
}

function coreAutonomyCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function coreAutonomyText(value, limit) {
  return typeof value === 'string' ? text(value, limit) : '';
}

function coreAutonomySha(value) {
  return typeof value === 'string' && value.length === 40 && SHA.test(value) ? value : '';
}

function coreAutonomyHeartbeatMs(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return Number.NaN;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return Number.NaN;
  return new Date(ms).toISOString() === (value.length === 20 ? value.slice(0, -1) + '.000Z' : value) ? ms : Number.NaN;
}

function coreAutonomyObservedIdentity(record) {
  const identity = {
    schemaVersion: 'shared-agent-workspace-record.v1',
    kind: 'stephanos.shared_workspace.status',
    statusId: 'stephanos-core-daemon-current',
    participantId: 'stephanos-core',
  };
  // Historical schema-less fixtures retain actual owned source/heartbeat.
  // A supplied canonical record identity must be internally consistent.
  if (Object.keys(identity).some(field => Object.hasOwn(record, field))
      && Object.entries(identity).some(([field, value]) => coreAutonomyOwn(record, field) !== value)) return '';
  const head = coreAutonomySha(coreAutonomyOwn(record, 'sourceHead'));
  if (!head) return '';
  for (const field of ['localHeadAfter', 'localHead', 'headSha', 'afterHead', 'currentHead']) {
    if (!Object.hasOwn(record, field)) continue;
    const alias = coreAutonomyOwn(record, field);
    if (alias !== '' && alias !== head) return '';
  }
  return head;
}

function coreAutonomyObservedHeartbeat(record) {
  const ms = coreAutonomyHeartbeatMs(coreAutonomyOwn(record, 'heartbeatAtUtc'));
  if (!Number.isFinite(ms)) return Number.NaN;
  if (Object.hasOwn(record, 'timestampUtc')
      && coreAutonomyHeartbeatMs(coreAutonomyOwn(record, 'timestampUtc')) !== ms) return Number.NaN;
  // A canonical status producer owns both timestamps for the same heartbeat.
  if (Object.hasOwn(record, 'schemaVersion') && !Object.hasOwn(record, 'timestampUtc')) return Number.NaN;
  return ms;
}

export function projectAutonomyFacts(record = {}, { nowMs = Date.now(), expectedHead = '' } = {}) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return Object.freeze({
      observed: false,
      state: 'UNPROVEN',
      observedAtUtc: '',
      ageMs: null,
      head: '',
      exactHeadMatch: false,
      daemonHealthy: false,
      reportedDaemonHealthy: false,
      nativeWriterProven: false,
      daemonHealthEvidenceClass: 'MISSING_SELF_REPORT',
      flywheelCycleRunning: false,
      flywheelLastStatus: '',
      flywheelLastAction: '',
      flywheelLastBlockerCount: null,
      octopusBuildVerdict: '',
      octopusNeedsRepair: false,
      octopusMaterialActionsLastCycle: null,
      octopusEligibleWorkRemaining: null,
      octopusProvenSafeFreeLanes: null,
      octopusSelfHealAttemptCount: null,
      octopusSelfHealLastVerdict: '',
      octopusSelfHealLastBlocker: '',
      octopusSelfHealControlPlaneEscalationCount: null,
      refillFinalVerdict: '',
      refillSafeEligibleWorkRemaining: null,
      refillMaterialActionsSucceeded: null,
      logicalLaneTruth: '',
      logicalActiveLaneCount: null,
      logicalSelectedForAdmissionCount: null,
      blocker: 'CORE_STATUS_MISSING',
    });
  }
  const observedMs = coreAutonomyObservedHeartbeat(record);
  const observedAtUtc = Number.isFinite(observedMs) ? new Date(observedMs).toISOString() : '';
  const clockValid = Number.isFinite(nowMs);
  const futureDated = clockValid && Number.isFinite(observedMs) && observedMs - nowMs > 60_000;
  const ageMs = clockValid && Number.isFinite(observedMs) && !futureDated ? Math.max(0, nowMs - observedMs) : null;
  const head = coreAutonomyObservedIdentity(record);
  const expected = coreAutonomySha(expectedHead);
  const reportedDaemonHealthy = coreAutonomyOwn(record, 'daemonHealthy') === true;
  const fresh = !futureDated && ageMs !== null && ageMs <= 60_000;
  const exactHeadMatch = Boolean(expected && head && expected === head);
  const readiness = coreAutonomyOwn(record, 'readiness');
  const canonical = Object.hasOwn(record, 'schemaVersion');
  const hasStatus = Object.hasOwn(record, 'status');
  const readinessCurrent = Object.hasOwn(record, 'readiness')
    ? ['READY', 'DEGRADED'].includes(readiness)
      && (hasStatus ? coreAutonomyOwn(record, 'status') === readiness : !canonical)
    : !canonical && !hasStatus;
  const daemonHealthy = reportedDaemonHealthy && fresh && exactHeadMatch && readinessCurrent;
  const state = daemonHealthy ? 'CURRENT' : (!fresh ? 'STALE' : (!exactHeadMatch ? 'HEAD_MISMATCH' : 'UNHEALTHY'));
  const field = (key) => coreAutonomyOwn(record, key);
  const safeCount = coreAutonomyCount;
  const reportedBlocker = ['octopusSelfHealLastBlocker', 'refillBlocker', 'flywheelLastError']
    .map(key => coreAutonomyText(field(key), 160)).find(Boolean) || '';
  return Object.freeze({
    observed: true,
    state,
    observedAtUtc,
    ageMs,
    head,
    exactHeadMatch,
    daemonHealthy,
    reportedDaemonHealthy,
    nativeWriterProven: false,
    daemonHealthEvidenceClass: !head || !clockValid || !Number.isFinite(observedMs) || futureDated
      ? 'UNPROVEN_SELF_REPORT'
      : fresh && exactHeadMatch ? 'CURRENT_SELF_REPORT_ONLY' : 'HISTORICAL_SELF_REPORT_ONLY',
    flywheelCycleRunning: field('flywheelCycleRunning') === true,
    flywheelLastStatus: coreAutonomyStatusCode(field('flywheelLastStatus')),
    flywheelLastAction: coreAutonomyStatusCode(field('flywheelLastAction')),
    flywheelLastBlockerCount: safeCount(field('flywheelLastBlockerCount')),
    octopusBuildVerdict: coreAutonomyStatusCode(field('octopusBuildVerdict')),
    octopusNeedsRepair: field('octopusNeedsRepair') === true,
    octopusMaterialActionsLastCycle: safeCount(field('octopusMaterialActionsLastCycle')),
    octopusEligibleWorkRemaining: safeCount(field('octopusEligibleWorkRemaining')),
    octopusProvenSafeFreeLanes: safeCount(field('octopusProvenSafeFreeLanes')),
    octopusSelfHealAttemptCount: safeCount(field('octopusSelfHealAttemptCount')),
    octopusSelfHealLastVerdict: coreAutonomyStatusCode(field('octopusSelfHealLastVerdict')),
    octopusSelfHealLastBlocker: coreAutonomyStatusCode(field('octopusSelfHealLastBlocker')),
    octopusSelfHealControlPlaneEscalationCount: safeCount(field('octopusSelfHealControlPlaneEscalationCount')),
    refillFinalVerdict: coreAutonomyStatusCode(field('refillFinalVerdict')),
    refillSafeEligibleWorkRemaining: safeCount(field('refillSafeEligibleWorkRemaining')),
    refillMaterialActionsSucceeded: safeCount(field('refillMaterialActionsSucceeded')),
    logicalLaneTruth: coreAutonomyStatusCode(field('logicalLaneTruth')),
    logicalActiveLaneCount: safeCount(field('logicalActiveLaneCount')),
    logicalSelectedForAdmissionCount: safeCount(field('logicalSelectedForAdmissionCount')),
    blocker: futureDated ? 'CORE_STATUS_FUTURE_DATED'
      : (!clockValid || !Number.isFinite(observedMs)) ? 'CORE_STATUS_HEARTBEAT_UNPROVEN'
      : !fresh ? 'CORE_STATUS_STALE'
      : (!head || !expected) ? 'CORE_STATUS_SOURCE_IDENTITY_UNPROVEN'
      : !exactHeadMatch ? 'CORE_STATUS_HEAD_MISMATCH'
      : !readinessCurrent ? 'CORE_STATUS_READINESS_UNPROVEN'
      : reportedBlocker,
  });
}

// Bounded historical ingress observation only: this is neither current executor
// readiness nor permission to admit, extend, or replay a command.
export const MAILBOX_TERMINAL_INGRESS_CURRENT_MAX_AGE_MS = 5 * 60 * 1000;
export const MAILBOX_TERMINAL_INGRESS_OBSERVATION_MAX_AGE_MS = 30 * 60 * 1000;

function ingressTimestampMs(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return Number.NaN;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return Number.NaN;
  return new Date(ms).toISOString() === (value.length === 20 ? value.slice(0, -1) + '.000Z' : value) ? ms : Number.NaN;
}

function ingressCommentTime(comment) {
  return ingressTimestampMs(comment?.created_at ?? comment?.createdAt);
}

function ingressCommentContainsTime(comment, eventMs) {
  const created = comment?.created_at ?? comment?.createdAt;
  const createdMs = ingressTimestampMs(created);
  // GitHub REST created_at has whole-second precision; do not mistake the
  // fractional completion timestamp in that same second for a future event.
  return Number.isFinite(createdMs) && eventMs <= createdMs + (created.length === 20 ? 999 : 0);
}

function trustedIngressCommand(comment, command, nowMs) {
  if (!command || typeof comment?.body !== 'string') return null;
  const match = comment.body.match(/```stephanos-battle-bridge-command\s*([\s\S]*?)```/i);
  if (!match) return null;
  let raw;
  try { raw = JSON.parse(match[1]); } catch { return null; }
  if (typeof raw?.requestId !== 'string' || raw.requestId !== command.requestId
      || raw.issueNumber !== MAILBOX_RECEIPT_GITHUB_ISSUE
      || typeof raw.expectedHead !== 'string' || !SHA.test(raw.expectedHead)
      || raw.expectedHead !== command.expectedHead
      || typeof raw.operation !== 'string' || !/^[A-Z][A-Z0-9_]{2,80}$/.test(raw.operation)) return null;
  const createdAtMs = ingressCommentTime(comment);
  const expiresAtMs = ingressTimestampMs(raw.expiresAt);
  if (!Number.isFinite(createdAtMs) || createdAtMs > nowMs
      || !Number.isFinite(expiresAtMs) || expiresAtMs <= createdAtMs) return null;
  return { ...command, operation: raw.operation, createdAtMs, expiresAtMs, commentId: Number(comment?.id || 0) };
}

function trustedIngressReceipt(comment, receipt, command, nowMs) {
  if (!receipt || !command || receipt.requestId !== command.requestId
      || receipt.issueNumber !== MAILBOX_RECEIPT_GITHUB_ISSUE
      || receipt.expectedHead !== command.expectedHead || receipt.operation !== command.operation
      || !['ACCEPTED', 'DONE', 'BLOCKED'].includes(receipt.state)) return null;
  const commentCreatedMs = ingressCommentTime(comment);
  const acceptedAtMs = ingressTimestampMs(receipt.acceptedAt);
  if (!Number.isFinite(commentCreatedMs) || commentCreatedMs > nowMs
      || commentCreatedMs < command.createdAtMs) return null;
  // The incumbent rejection producer emits BLOCKED with an explicitly empty
  // acceptedAt. It proves observation/refusal, not successful admission.
  const rejectedBeforeAcceptance = receipt.state === 'BLOCKED' && receipt.acceptedAt === ''
    && typeof receipt.blocker === 'string' && /^[A-Z0-9][A-Z0-9._:-]{0,159}$/.test(receipt.blocker);
  if (!rejectedBeforeAcceptance && (!Number.isFinite(acceptedAtMs)
      || acceptedAtMs < command.createdAtMs || acceptedAtMs >= command.expiresAtMs
      || acceptedAtMs > nowMs || !ingressCommentContainsTime(comment, acceptedAtMs))) return null;
  if (receipt.state === 'ACCEPTED') {
    // The canonical producer emits an explicitly empty completion field.
    // A terminal timestamp on an acceptance is contradictory, not ingress proof.
    if (receipt.completedAt !== '') return null;
    return { state: receipt.state, acceptedAtMs };
  }
  const completedAtMs = ingressTimestampMs(receipt.completedAt);
  if (!Number.isFinite(completedAtMs) || completedAtMs < (rejectedBeforeAcceptance ? command.createdAtMs : acceptedAtMs)
      || completedAtMs > nowMs || !ingressCommentContainsTime(comment, completedAtMs)) return null;
  return { state: receipt.state, acceptedAtMs: rejectedBeforeAcceptance ? null : acceptedAtMs, completedAtMs };
}

export function projectMailboxIngressLiveness(comments = [], {
  sourceHead,
  ownerLogin = BATTLE_BRIDGE_OUTBOUND_BEACON_OWNER,
  now = new Date(),
  graceMs = MAILBOX_INGRESS_GRACE_MS,
} = {}) {
  const head = typeof sourceHead === 'string' && SHA.test(sourceHead) ? sourceHead : '';
  const nowMs = now.getTime();
  if (!head || !Array.isArray(comments) || !Number.isFinite(nowMs)) {
    return Object.freeze({ state: 'UNPROVEN', blocker: 'MAILBOX_INGRESS_OBSERVATION_INVALID', pendingRequestCount: 0 });
  }
  const commands = [];
  const commandCounts = new Map();
  for (const comment of comments) {
    const parsed = extractTrustedMailboxCommandComment(comment, ownerLogin);
    if (!parsed) continue;
    commandCounts.set(parsed.requestId, (commandCounts.get(parsed.requestId) || 0) + 1);
    const command = trustedIngressCommand(comment, parsed, nowMs);
    if (command && command.expectedHead === head) commands.push(command);
  }
  const uniqueCommands = new Map(commands.filter(command => commandCounts.get(command.requestId) === 1)
    .map(command => [command.requestId, command]));
  const observedRequests = new Set();
  const acceptanceByRequest = new Map();
  const conflictingRequests = new Set();
  const terminalByRequest = new Map();
  for (const comment of comments) {
    let parsed;
    try { parsed = extractTrustedMailboxReceiptComment(comment, ownerLogin); } catch { continue; }
    if (!parsed) continue;
    const receipt = trustedIngressReceipt(comment, parsed, uniqueCommands.get(parsed.requestId), nowMs);
    if (!receipt) continue;
    observedRequests.add(parsed.requestId);
    // Repeated mirrors may agree; a different admission time or a refusal
    // before acceptance paired with an acceptance cannot prove one request.
    if (acceptanceByRequest.has(parsed.requestId)
        && acceptanceByRequest.get(parsed.requestId) !== receipt.acceptedAtMs) conflictingRequests.add(parsed.requestId);
    else if (!acceptanceByRequest.has(parsed.requestId)) acceptanceByRequest.set(parsed.requestId, receipt.acceptedAtMs);
    if (receipt.state === 'ACCEPTED') continue;
    const existing = terminalByRequest.get(parsed.requestId);
    if (!existing) terminalByRequest.set(parsed.requestId, receipt);
    else if (existing.state !== receipt.state || existing.acceptedAtMs !== receipt.acceptedAtMs
        || existing.completedAtMs !== receipt.completedAtMs) terminalByRequest.set(parsed.requestId, { state: 'CONFLICT' });
  }
  const matureCommands = [];
  let validExactHeadCommandCount = 0;
  let latestLinkedTerminalAtMs = Number.NEGATIVE_INFINITY;
  for (const command of commands) {
    const terminal = terminalByRequest.get(command.requestId);
    if (command.expiresAtMs <= nowMs) {
      if (!conflictingRequests.has(command.requestId) && terminal && ['DONE', 'BLOCKED'].includes(terminal.state)
          && nowMs - terminal.completedAtMs <= MAILBOX_TERMINAL_INGRESS_OBSERVATION_MAX_AGE_MS) {
        latestLinkedTerminalAtMs = Math.max(latestLinkedTerminalAtMs, terminal.completedAtMs);
      }
      continue;
    }
    validExactHeadCommandCount += 1;
    if (nowMs - command.createdAtMs > graceMs) {
      matureCommands.push({
        ...command,
        hasReceipt: observedRequests.has(command.requestId) && !conflictingRequests.has(command.requestId) && terminal?.state !== 'CONFLICT',
      });
    }
  }
  matureCommands.sort((left, right) => left.createdAtMs - right.createdAtMs || left.commentId - right.commentId);
  let lastReceiptIndex = -1;
  for (let index = 0; index < matureCommands.length; index += 1) {
    if (matureCommands[index].hasReceipt) lastReceiptIndex = index;
  }
  const pending = matureCommands.slice(lastReceiptIndex + 1).filter((command) => !command.hasReceipt);
  if (pending.length > 0) {
    return Object.freeze({
      state: 'BLOCKED_COMMAND_INGRESS_UNOBSERVED',
      blocker: 'PENDING_EXACT_HEAD_COMMAND_NOT_ACCEPTED',
      pendingRequestCount: pending.length,
    });
  }
  if (validExactHeadCommandCount === 0) {
    if (nowMs - latestLinkedTerminalAtMs <= MAILBOX_TERMINAL_INGRESS_CURRENT_MAX_AGE_MS) return Object.freeze({
      state: 'OBSERVED', blocker: '', pendingRequestCount: 0,
      proofKind: 'RECENT_LINKED_TERMINAL_RECEIPT',
    });
    if (Number.isFinite(latestLinkedTerminalAtMs)) return Object.freeze({
      state: 'HISTORICAL_TERMINAL_OBSERVED', blocker: 'MAILBOX_INGRESS_CURRENT_READINESS_UNPROVEN', pendingRequestCount: 0,
      proofKind: 'HISTORICAL_LINKED_TERMINAL_RECEIPT',
    });
    return Object.freeze({
      state: 'UNPROVEN',
      blocker: 'MAILBOX_INGRESS_NO_RECENT_EXACT_HEAD_PROOF',
      pendingRequestCount: 0,
    });
  }
  return Object.freeze({ state: 'OBSERVED', blocker: '', pendingRequestCount: 0 });
}

export function projectMailboxPulseFacts(record = {}) {
  const pulse = record?.mailboxPulse;
  const compatibleRecord = record?.schemaVersion === 'stephanos.battle-bridge-sync-and-refresh-status.v1'
    || (
      record?.schemaVersion === 'shared-agent-workspace-record.v1'
      && record?.schema === 'stephanos.battle-bridge-sync-and-refresh-status.v1'
      && record?.statusId === 'battle-bridge-sync-and-refresh-current'
    );
  if (!record || typeof record !== 'object' || Array.isArray(record)
    || !compatibleRecord
    || !pulse || typeof pulse !== 'object' || Array.isArray(pulse)) {
    return Object.freeze({
      observed: false,
      observedAtUtc: '',
      sourceHead: '',
      ok: null,
      classification: '',
      blocker: '',
      detailCode: '',
      finalVerdict: '',
      pulseAttempted: false,
    });
  }
  return Object.freeze({
    observed: record.mailboxPulseObserved === true,
    observedAtUtc: timestamp(record.observedAtUtc),
    sourceHead: safeSha(record.sourceHead),
    ok: typeof pulse.ok === 'boolean' ? pulse.ok : null,
    classification: text(pulse.classification, 120).toUpperCase(),
    blocker: text(pulse.blocker, 180),
    detailCode: safeStatusCode(pulse.detailCode),
    finalVerdict: text(pulse.finalVerdict, 120).toUpperCase(),
    pulseAttempted: pulse.pulseAttempted === true,
  });
}

function combineMailboxStatus(localStatus, ingressObservation, mailboxPulseFacts = null) {
  const ingressProof = ((ingressObservation?.state === 'OBSERVED' && ingressObservation.proofKind === 'RECENT_LINKED_TERMINAL_RECEIPT')
    || (ingressObservation?.state === 'HISTORICAL_TERMINAL_OBSERVED' && ingressObservation.proofKind === 'HISTORICAL_LINKED_TERMINAL_RECEIPT'))
    ? { ingressProofKind: ingressObservation.proofKind } : {};
  if (!ingressObservation || ingressObservation.state === 'OBSERVED') return Object.freeze({
    ...localStatus,
    ingressState: ingressObservation?.state || 'UNKNOWN',
    ingressBlocker: ingressObservation?.blocker || '',
    ...ingressProof,
    mailboxPulseFacts: mailboxPulseFacts || projectMailboxPulseFacts(),
  });
  if (localStatus.state === 'STALE' || localStatus.state === 'UNPROVEN' || localStatus.state.includes('BLOCK')) return Object.freeze({
    ...localStatus,
    ingressState: ingressObservation.state,
    ingressBlocker: ingressObservation.blocker,
    ...ingressProof,
    mailboxPulseFacts: mailboxPulseFacts || projectMailboxPulseFacts(),
  });
  return Object.freeze({
    ...localStatus,
    state: ingressObservation.state === 'HISTORICAL_TERMINAL_OBSERVED' ? 'UNPROVEN' : ingressObservation.state,
    blocker: ingressObservation.blocker,
    ingressState: ingressObservation.state,
    ingressBlocker: ingressObservation.blocker,
    ...ingressProof,
    mailboxPulseFacts: mailboxPulseFacts || projectMailboxPulseFacts(),
  });
}

export function buildBattleBridgeOutboundBeacon({ sourceHead, statusRecords = {}, mailboxIngressObservation = null, syncAndRefreshRecord = null, coreStatusRecord = null, qualifiedRepairPolicies = [], now = new Date() } = {}) {
  const head = safeSha(sourceHead);
  if (!head) throw new Error('OUTBOUND_BEACON_SOURCE_HEAD_INVALID');
  const observedAtUtc = now.toISOString();
  const nowMs = now.getTime();
  const mailboxPulseFacts = projectMailboxPulseFacts(syncAndRefreshRecord || {});
  const surfaces = STATUS_SPECS.map((spec) => {
    const projected = projectBeaconStatus(statusRecords[spec.id] || null, spec, nowMs, head);
    if (spec.id === 'githubSync') return Object.freeze({
      ...projected,
      sovereignCaretakerExecution: projectCaretakerBeaconFacts(syncAndRefreshRecord?.controlPlaneRepair?.sovereignCaretakerExecution, head, nowMs),
      lastSovereignCaretakerFailure: projectCaretakerBeaconFacts(syncAndRefreshRecord?.lastSovereignCaretakerFailure, head, nowMs, true),
    });
    return spec.id === 'mailbox' ? combineMailboxStatus(projected, mailboxIngressObservation, mailboxPulseFacts) : projected;
  });
  const telemetry = buildBattleBridgeTelemetryAutorepairProjection({ sourceHead: head, surfaces, qualifiedRepairPolicies });
  const autonomy = projectAutonomyFacts(coreStatusRecord, { nowMs, expectedHead: head });
  const blockers = telemetry.repairCandidates
    .map((candidate) => `${candidate.surfaceId}:${candidate.blocker || candidate.gapClass}`)
    .slice(0, 12);
  return Object.freeze({
    schemaVersion: BATTLE_BRIDGE_OUTBOUND_BEACON_SCHEMA,
    repository: BATTLE_BRIDGE_OUTBOUND_BEACON_REPOSITORY,
    issueNumber: BATTLE_BRIDGE_OUTBOUND_BEACON_ISSUE,
    observedAtUtc,
    sourceHead: head,
    branch: 'main',
    surfaces: Object.freeze(surfaces),
    blockerCount: blockers.length,
    blockers: Object.freeze(blockers),
    freshness: blockers.length > 0 ? 'DEGRADED' : 'FRESH',
    completeStateAnswerable: telemetry.completeStateAnswerable,
    telemetryCompleteness: telemetry.telemetryCompleteness,
    operatorNeeded: telemetry.operatorNeededNow,
    operatorAuthorizationState: telemetry.operatorAuthorizationState,
    nextAutomaticAction: telemetry.nextAutomaticAction,
    telemetry,
    autonomy,
    readOnly: true,
    sourceMutationAllowed: false,
    taskMutationAllowed: false,
    processRestartAllowed: false,
    arbitraryShellAllowed: false,
    destructiveGitAllowed: false,
    liveOpenClawUpdateAllowed: false,
    pcRestartAllowed: false,
    secretValuesPublished: false,
    // A completed observation is durable locally before external publication.
    // Only the runner's publication result describes that transport outcome.
    finalVerdict: 'BATTLE_BRIDGE_OUTBOUND_HEALTH_OBSERVATION_READY',
  });
}

export function buildBattleBridgeOutboundBeaconBody(record) {
  return `${BATTLE_BRIDGE_OUTBOUND_BEACON_MARKER}\n\n\`\`\`json\n${JSON.stringify(record, null, 2)}\n\`\`\``;
}

export function buildBattleBridgeOutboundBeaconMaterialBody(body = '') {
  return String(body)
    .replace(/("(?:observedAtUtc|timestampUtc|heartbeatAtUtc)"\s*:\s*)"[^"]*"/g, (_match, prefix) => prefix + '"<volatile>"')
    .replace(/("(?:ageMs|statusAgeMs|heartbeatAgeMs|lastCompletedAgeMs)"\s*:\s*)\d+/g, (_match, prefix) => prefix + '0');
}

function runFixed(executable, args, options = {}) {
  const result = spawnSync(executable, args, {
    cwd: options.cwd,
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    timeout: options.timeout || 60_000,
    input: options.input,
    maxBuffer: MAX_GITHUB_BYTES,
  });
  return Object.freeze({
    ok: !result.error && result.status === 0,
    status: result.status ?? null,
    stdout: String(result.stdout || ''),
    stderr: text(result.stderr || result.error?.message || '', 500),
  });
}

function exactLocalHead(repoRoot) {
  const branch = runFixed(BATTLE_BRIDGE_WINDOWS_HOST.git, ['-C', repoRoot, 'branch', '--show-current'], { cwd: repoRoot });
  if (!branch.ok || branch.stdout.trim() !== 'main') throw new Error('OUTBOUND_BEACON_BRANCH_NOT_MAIN');
  const head = runFixed(BATTLE_BRIDGE_WINDOWS_HOST.git, ['-C', repoRoot, 'rev-parse', 'HEAD'], { cwd: repoRoot });
  const sourceHead = safeSha(head.stdout);
  if (!head.ok || !sourceHead) throw new Error('OUTBOUND_BEACON_HEAD_UNPROVEN');
  return sourceHead;
}

function existingBeaconCommentId(repoRoot) {
  const endpoint = `repos/${BATTLE_BRIDGE_OUTBOUND_BEACON_REPOSITORY}/issues/${BATTLE_BRIDGE_OUTBOUND_BEACON_ISSUE}/comments?per_page=100`;
  const observed = readBrokeredGithubJson({
    key: `health-beacon-thread:${BATTLE_BRIDGE_OUTBOUND_BEACON_ISSUE}`,
    endpoint,
    args: ['--paginate', '--slurp'],
    ttlMs: 6 * 60 * 60_000,
    maxStaleMs: 24 * 60 * 60_000,
    ghCommand: BATTLE_BRIDGE_WINDOWS_HOST.githubCli,
    cwd: repoRoot,
  });
  if (!observed.ok) throw new Error('OUTBOUND_BEACON_GITHUB_READ_FAILED');
  const pages = observed.payload;
  const comments = Array.isArray(pages) ? pages.flat().filter((value) => value && typeof value === 'object') : [];
  const matches = comments.filter((comment) => String(comment.body || '').includes(BATTLE_BRIDGE_OUTBOUND_BEACON_MARKER));
  const id = Number(matches.at(-1)?.id || 0);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

function parseJsonObject(response, failureCode) {
  if (!response?.ok) throw new Error(failureCode);
  try {
    const parsed = JSON.parse(response.stdout);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(failureCode);
    return parsed;
  } catch {
    throw new Error(failureCode);
  }
}

function parseJsonArray(response, failureCode) {
  if (!response?.ok) throw new Error(failureCode);
  try {
    const parsed = JSON.parse(response.stdout);
    if (!Array.isArray(parsed)) throw new Error(failureCode);
    return parsed.filter((value) => value && typeof value === 'object');
  } catch {
    throw new Error(failureCode);
  }
}

export function readRecentMailboxComments(repoRoot, observedAt, {
  runCommand = runFixed,
  pageSize = MAILBOX_INGRESS_PAGE_SIZE,
  maxPages = MAILBOX_INGRESS_MAX_PAGES,
} = {}) {
  const sinceMs = observedAt.getTime() - MAILBOX_INGRESS_LOOKBACK_MS;
  const issueResponse = runCommand(BATTLE_BRIDGE_WINDOWS_HOST.githubCli, [
    'api',
    `repos/${MAILBOX_RECEIPT_GITHUB_REPOSITORY}/issues/${MAILBOX_RECEIPT_GITHUB_ISSUE}`,
  ], { cwd: repoRoot, timeout: 120_000 });
  const issue = parseJsonObject(issueResponse, 'OUTBOUND_BEACON_MAILBOX_INGRESS_ISSUE_READ_FAILED');
  const commentCount = Number(issue.comments);
  if (!Number.isSafeInteger(commentCount) || commentCount < 0) {
    throw new Error('OUTBOUND_BEACON_MAILBOX_INGRESS_COMMENT_COUNT_INVALID');
  }
  if (commentCount === 0) return [];

  const boundedPageSize = Math.max(1, Math.min(100, Number(pageSize) || MAILBOX_INGRESS_PAGE_SIZE));
  const boundedMaxPages = Math.max(1, Math.min(48, Number(maxPages) || MAILBOX_INGRESS_MAX_PAGES));
  const lastPage = Math.max(1, Math.ceil(commentCount / boundedPageSize));
  const collected = [];
  let cutoffReached = false;

  const upperTailPage = lastPage + 1;
  const upperTailResponse = runCommand(BATTLE_BRIDGE_WINDOWS_HOST.githubCli, [
    'api',
    `repos/${MAILBOX_RECEIPT_GITHUB_REPOSITORY}/issues/${MAILBOX_RECEIPT_GITHUB_ISSUE}/comments?per_page=${boundedPageSize}&page=${upperTailPage}`,
  ], { cwd: repoRoot, timeout: 120_000 });
  const upperTailComments = parseJsonArray(
    upperTailResponse,
    'OUTBOUND_BEACON_MAILBOX_INGRESS_TAIL_PROBE_FAILED',
  );
  collected.push(...upperTailComments);

  for (let offset = 0; offset < boundedMaxPages; offset += 1) {
    const page = lastPage - offset;
    if (page < 1) {
      cutoffReached = true;
      break;
    }
    const pageResponse = runCommand(BATTLE_BRIDGE_WINDOWS_HOST.githubCli, [
      'api',
      `repos/${MAILBOX_RECEIPT_GITHUB_REPOSITORY}/issues/${MAILBOX_RECEIPT_GITHUB_ISSUE}/comments?per_page=${boundedPageSize}&page=${page}`,
    ], { cwd: repoRoot, timeout: 120_000 });
    const comments = parseJsonArray(pageResponse, 'OUTBOUND_BEACON_MAILBOX_INGRESS_PAGE_READ_FAILED');
    collected.push(...comments);
    const oldestMs = Math.min(...comments
      .map((comment) => Date.parse(timestamp(comment?.created_at || comment?.createdAt)))
      .filter(Number.isFinite));
    if (Number.isFinite(oldestMs) && oldestMs <= sinceMs) {
      cutoffReached = true;
      break;
    }
    if (page === 1) {
      cutoffReached = true;
      break;
    }
  }

  for (const tailPage of [lastPage, upperTailPage]) {
    const finalTailResponse = runCommand(BATTLE_BRIDGE_WINDOWS_HOST.githubCli, [
      'api',
      `repos/${MAILBOX_RECEIPT_GITHUB_REPOSITORY}/issues/${MAILBOX_RECEIPT_GITHUB_ISSUE}/comments?per_page=${boundedPageSize}&page=${tailPage}`,
    ], { cwd: repoRoot, timeout: 120_000 });
    const finalTailComments = parseJsonArray(
      finalTailResponse,
      'OUTBOUND_BEACON_MAILBOX_INGRESS_TAIL_REPROBE_FAILED',
    );
    collected.push(...finalTailComments);
  }

  if (!cutoffReached) {
    throw new Error('OUTBOUND_BEACON_MAILBOX_INGRESS_LOOKBACK_EXCEEDS_BOUNDED_PAGE_WINDOW');
  }

  const uniqueComments = [...new Map(collected
    .map((comment) => [String(comment?.id || ''), comment])
    .filter(([id]) => id))
    .values()];

  return uniqueComments
    .filter((comment) => {
      const createdAtMs = Date.parse(timestamp(comment?.created_at || comment?.createdAt));
      return Number.isFinite(createdAtMs) && createdAtMs >= sinceMs;
    })
    .sort((left, right) => {
      const leftMs = Date.parse(timestamp(left?.created_at || left?.createdAt));
      const rightMs = Date.parse(timestamp(right?.created_at || right?.createdAt));
      return leftMs - rightMs || Number(left?.id || 0) - Number(right?.id || 0);
    });
}

function recentMailboxComments(repoRoot, observedAt) {
  return readRecentMailboxComments(repoRoot, observedAt);
}

function publishBeacon(repoRoot, body) {
  const existingId = existingBeaconCommentId(repoRoot);
  const publication = publishBrokeredGithubMutation({
    key: `health-beacon-publication:${BATTLE_BRIDGE_OUTBOUND_BEACON_ISSUE}`,
    body,
    material: buildBattleBridgeOutboundBeaconMaterialBody(body),
    heartbeatMs: 5 * 60_000,
    publish: (nextBody) => {
      const args = existingId
        ? ['api', '-X', 'PATCH', `repos/${BATTLE_BRIDGE_OUTBOUND_BEACON_REPOSITORY}/issues/comments/${existingId}`, '--input', '-']
        : ['api', '-X', 'POST', `repos/${BATTLE_BRIDGE_OUTBOUND_BEACON_REPOSITORY}/issues/${BATTLE_BRIDGE_OUTBOUND_BEACON_ISSUE}/comments`, '--input', '-'];
      const result = runFixed(BATTLE_BRIDGE_WINDOWS_HOST.githubCli, args, { cwd: repoRoot, timeout: 120_000, input: JSON.stringify({ body: nextBody }) });
      if (result.ok && !existingId) {
        invalidateBrokeredGithubObservation({ key: `health-beacon-thread:${BATTLE_BRIDGE_OUTBOUND_BEACON_ISSUE}` });
      }
      return Object.freeze({ ok: result.ok, reason: result.ok ? (existingId ? 'UPDATED' : 'CREATED') : 'OUTBOUND_BEACON_GITHUB_PUBLISH_FAILED' });
    },
  });
  if (!publication.ok) throw new Error('OUTBOUND_BEACON_GITHUB_PUBLISH_FAILED');
  return publication.published === false ? publication.reason : (existingId ? 'UPDATED' : 'CREATED');
}

export function runBattleBridgeOutboundHealthBeacon({
  platform = process.platform,
  env = process.env,
  now = () => new Date(),
  publish = publishBeacon,
} = {}) {
  if (platform !== 'win32') throw new Error('WINDOWS_REQUIRED');
  const repoRoot = resolve(env.USERPROFILE || homedir(), 'Documents', 'GitHub', 'stephan-os');
  const expectedRepoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  if (repoRoot.toLowerCase() !== expectedRepoRoot.toLowerCase()) throw new Error('OUTBOUND_BEACON_CANONICAL_CHECKOUT_REQUIRED');
  const workspaceRoot = resolve(env.STEPHANOS_SHARED_AGENT_WORKSPACE || join(env.USERPROFILE || homedir(), 'Documents', 'Stephanos-openclaw-workspace'));
  const sourceHead = exactLocalHead(repoRoot);
  const observedAt = now();
  const statusRecords = Object.fromEntries(STATUS_SPECS.map((spec) => [spec.id, readJsonBounded(join(workspaceRoot, ...spec.path.split('/')))]));
  const coreStatusRecord = readJsonBounded(join(workspaceRoot, ...STEPHANOS_CORE_STATUS_PATH.split('/')));
  const syncAndRefreshRecord = readJsonBounded(join(workspaceRoot, ...SYNC_AND_REFRESH_STATUS_PATH.split('/')));
  let mailboxIngressObservation;
  try {
    mailboxIngressObservation = projectMailboxIngressLiveness(recentMailboxComments(repoRoot, observedAt), {
      sourceHead,
      now: observedAt,
    });
  } catch {
    mailboxIngressObservation = Object.freeze({
      state: 'UNPROVEN',
      blocker: 'MAILBOX_INGRESS_OBSERVATION_UNAVAILABLE',
      pendingRequestCount: 0,
    });
  }
  const record = buildBattleBridgeOutboundBeacon({ sourceHead, statusRecords, mailboxIngressObservation, syncAndRefreshRecord, coreStatusRecord, now: observedAt });
  const publication = publish(repoRoot, buildBattleBridgeOutboundBeaconBody(record));
  return Object.freeze({ ok: true, publication, sourceHead, issueNumber: BATTLE_BRIDGE_OUTBOUND_BEACON_ISSUE, record });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const result = runBattleBridgeOutboundHealthBeacon();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${text(error?.message || error, 200)}\n`);
    process.exitCode = 1;
  }
}
