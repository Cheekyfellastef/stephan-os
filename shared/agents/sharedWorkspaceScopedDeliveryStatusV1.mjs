import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import {
  resolveSharedWorkspacePath,
  validateSharedWorkspaceRecord,
} from './sharedAgentWorkspaceStore.mjs';

export const SHARED_WORKSPACE_SCOPED_DELIVERY_STATUS_SCHEMA = 'stephanos.shared-workspace.scoped-delivery-status.v1';
export const SHARED_WORKSPACE_SCOPED_DELIVERY_STATUS_DIRECTORIES = Object.freeze([
  Object.freeze(['status']),
  Object.freeze(['proof']),
  Object.freeze(['receipts']),
  Object.freeze(['events']),
  Object.freeze(['github-command-mailbox']),
  Object.freeze(['evidence', 'receipts']),
]);
export const SHARED_WORKSPACE_SCOPED_DELIVERY_MAX_RECORDS = 512;
export const SHARED_WORKSPACE_SCOPED_DELIVERY_MAX_FILES_PER_DIRECTORY = 160;
export const SHARED_WORKSPACE_SCOPED_DELIVERY_MAX_FILE_BYTES = 64 * 1024;
export const SHARED_WORKSPACE_SCOPED_DELIVERY_DEFAULT_STALE_AFTER_MS = 2 * 60 * 60 * 1000;

const FIXED_REPOSITORY = 'Cheekyfellastef/stephan-os';
const SAFE_ID = /^[a-z0-9][a-z0-9._-]{0,159}$/i;
const FULL_SHA = /^[0-9a-f]{40}$/i;
const SAFE_PROOF_REF = /^(?:proof|proofs|receipts|evidence\/receipts)\/[a-z0-9][a-z0-9._\/-]{0,240}$/i;
const STATUS_KEYS = new Set([
  'status',
  'state',
  'classification',
  'finalverdict',
  'disposition',
  'reason',
  'blocker',
  'summary',
  'result',
]);
const HEAD_KEYS = Object.freeze({
  synced: new Set(['localheadafter', 'sourcehead', 'checkouthead', 'servedsourcehead']),
  built: new Set(['builtdisthead', 'buildhead', 'distcommit', 'distgitcommit']),
  served: new Set(['servedbrowserhead', 'servedhead', 'servedcommit', 'runtimecommit', 'servedgitcommit']),
});
const FEATURE_KEYS = Object.freeze({
  updatedMusicTileServed: new Set(['updatedmusictileserved']),
  playbackContinuedAfterRating: new Set(['playbackcontinuedafterrating']),
  autoUrlAndArtworkRuntimeProof: new Set([
    'autourlandartworkruntimeproof',
    'autourlandartworkproof',
    'musictileautourlandartworkpass',
  ]),
});

function text(value, fallback = '') {
  const out = String(value ?? '').trim();
  return out || fallback;
}

function plainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function normalizedKey(value) {
  return text(value).toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function normalizePrNumber(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 && value <= 9_999_999 ? value : 0;
  if (typeof value !== 'string' || !/^#?[1-9]\d{0,6}$/.test(value) || value !== value.trim()) return 0;
  return Number(value.replace(/^#/, ''));
}

// Only exact explicit-zone observations can establish current evidence.
function timestampMs(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{3}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match || match[0] !== value) return null;
  const wallClock = `${match[1]}.${match[2] || '000'}Z`;
  const wallMs = Date.parse(wallClock);
  if (!Number.isFinite(wallMs) || new Date(wallMs).toISOString() !== wallClock) return null;
  const observed = Date.parse(value);
  return Number.isFinite(observed) ? observed : null;
}

function recordTimestamp(record) {
  for (const key of ['timestampUtc', 'acceptedAt', 'completedAt', 'updatedAt']) {
    if (record && Object.hasOwn(record, key)) return record[key];
  }
  return null;
}

function newestFirst(left, right) {
  return (timestampMs(recordTimestamp(right)) ?? -Infinity)
    - (timestampMs(recordTimestamp(left)) ?? -Infinity);
}

function safeId(value) {
  const out = text(value);
  return SAFE_ID.test(out) ? out : '';
}

function recordId(record = {}) {
  for (const key of [
    'recordId', 'receiptId', 'statusId', 'proofId', 'eventId', 'messageId',
    'handoffId', 'requestId', 'taskId', 'id',
  ]) {
    const candidate = safeId(record?.[key]);
    if (candidate) return candidate;
  }
  return '';
}

function collectPairs(value, output = [], depth = 0, seen = new WeakSet(), strictKeys = null, traversal = null) {
  const incomplete = () => { if (traversal) traversal.incomplete = true; };
  if (depth > 7 || output.length >= 320) { incomplete(); return output; }
  if (Array.isArray(value)) {
    if (seen.has(value)) { incomplete(); return output; }
    seen.add(value);
    if (value.length > 80) incomplete();
    for (const item of value.slice(0, 80)) collectPairs(item, output, depth + 1, seen, strictKeys, traversal);
    return output;
  }
  if (!plainObject(value)) return output;
  if (seen.has(value)) { incomplete(); return output; }
  seen.add(value);
  const entries = Object.entries(value);
  if (entries.length > 120) incomplete();
  for (const [key, child] of entries.slice(0, 120)) {
    const normalized = normalizedKey(key);
    if (child === null || child === undefined || ['string', 'number', 'boolean'].includes(typeof child)) {
      output.push({ key: normalized, value: child });
    } else {
      // A present malformed alias is not the same as an absent alias.
      if (strictKeys?.has(normalized)) output.push({ key: normalized, value: child });
      collectPairs(child, output, depth + 1, seen, strictKeys, traversal);
    }
    if (output.length >= 320) { incomplete(); break; }
  }
  return output;
}

function boundedJson(record) {
  try {
    const json = JSON.stringify(record);
    return typeof json === 'string' ? json.slice(0, SHARED_WORKSPACE_SCOPED_DELIVERY_MAX_FILE_BYTES) : '';
  } catch {
    return '';
  }
}

function statusText(record = {}) {
  return collectPairs(record)
    .filter((pair) => STATUS_KEYS.has(pair.key) && typeof pair.value !== 'boolean')
    .map((pair) => text(pair.value).toUpperCase())
    .filter(Boolean)
    .join(' | ');
}

function valueForKeys(record, keys) {
  const traversal = { incomplete: false };
  const values = collectPairs(record, [], 0, new WeakSet(), keys, traversal)
    .filter((pair) => keys.has(pair.key))
    .map((pair) => pair.value);
  // A bounded scan is not proof that no conflicting alias was omitted.
  if (traversal.incomplete) values.push(null);
  return values;
}

function exactHead(value, expectedHead) {
  return typeof value === 'string' && value.toLowerCase() === expectedHead;
}

function exactHeadForKeys(record, keys, expectedHead) {
  const values = valueForKeys(record, keys);
  return values.length > 0 && values.every((value) => exactHead(value, expectedHead));
}

function booleanForKeys(record, keys) {
  const values = valueForKeys(record, keys);
  return values.length > 0
    && values.every((value) => value === true);
}

function safeProofRefs(record = {}) {
  const refs = [];
  for (const pair of collectPairs(record)) {
    if (pair.key !== 'proofrefs' && pair.key !== 'refs') continue;
    if (typeof pair.value === 'string' && SAFE_PROOF_REF.test(pair.value)) refs.push(pair.value);
  }
  const direct = [record.proofRefs, record.refs].flatMap((value) => Array.isArray(value) ? value : []);
  for (const ref of direct.map(String)) if (SAFE_PROOF_REF.test(ref)) refs.push(ref);
  return [...new Set(refs)].slice(0, 20);
}

function relatedPrMatches(record, prNumber) {
  return normalizePrNumber(record?.relatedPr ?? record?.prNumber ?? record?.pullRequestNumber) === prNumber;
}

const IDENTITY_KEYS = Object.freeze({
  repository: new Set(['repository', 'repositoryfullname', 'repofullname']),
  pr: new Set(['relatedpr', 'prnumber', 'pullrequestnumber']),
  merge: new Set(['mergecommit']),
  deploymentHead: new Set(['deploymenthead', 'expectedhead']),
  deployment: new Set(['deploymentrequestid']),
  deploymentFallback: new Set(['correlationid', 'requestid']),
  feature: new Set(['featureid']),
});
const ALL_STAGE_HEAD_KEYS = new Set([
  ...HEAD_KEYS.synced,
  ...HEAD_KEYS.built,
  ...HEAD_KEYS.served,
]);
const EXPLICIT_DEPLOYMENT_IDENTITY_KEYS = new Set(['deploymenthead', 'expectedhead']);

function exactTextValues(values, expected) {
  const normalizedExpected = typeof expected === 'string' ? expected.toLowerCase() : '';
  return Boolean(normalizedExpected) && values.length > 0
    && values.every((value) => typeof value === 'string' && value.toLowerCase() === normalizedExpected);
}

function exactTextForKeys(record, keys, expected) {
  return exactTextValues(valueForKeys(record, keys), expected);
}

function deploymentValues(values) {
  const explicit = values(IDENTITY_KEYS.deployment);
  // A valid explicit deployment ID can coexist with a separate stage request
  // correlation; fallback is permitted only when the explicit key is absent.
  return explicit.length > 0 ? explicit : values(IDENTITY_KEYS.deploymentFallback);
}

function identityMatchesValues(values, subject) {
  const prs = values(IDENTITY_KEYS.pr);
  const deployment = deploymentValues(values);
  return exactTextValues(values(IDENTITY_KEYS.repository), subject.repository)
    && prs.length > 0 && prs.every((value) => normalizePrNumber(value) === subject.prNumber)
    && exactTextValues(values(IDENTITY_KEYS.merge), subject.mergeCommit)
    && exactTextValues(values(IDENTITY_KEYS.deploymentHead), subject.deploymentHead)
    && deployment.length > 0 && deployment.every((value) => value === subject.deploymentRequestId)
    && exactTextValues(values(IDENTITY_KEYS.feature), subject.featureId);
}

const ALL_IDENTITY_KEYS = new Set([...Object.values(IDENTITY_KEYS)].flatMap((keys) => [...keys]));

function outerIdentityProvablyForeign(values, subject) {
  const foreign = (rows, valid, matches) => rows.length > 0
    && rows.every(valid) && rows.every((value) => !matches(value));
  const validRepository = (value) => typeof value === 'string' && value === value.trim()
    && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value);
  const validSha = (value) => typeof value === 'string' && value.length === 40 && FULL_SHA.test(value);
  const validId = (value) => typeof value === 'string' && value !== '' && safeId(value) === value;
  const sameText = (expected) => (value) => value.toLowerCase() === expected.toLowerCase();
  return foreign(values(IDENTITY_KEYS.repository), validRepository, sameText(subject.repository))
    || foreign(values(IDENTITY_KEYS.pr), (value) => normalizePrNumber(value) > 0,
      (value) => normalizePrNumber(value) === subject.prNumber)
    || foreign(values(IDENTITY_KEYS.merge), validSha, sameText(subject.mergeCommit))
    || foreign(values(IDENTITY_KEYS.deploymentHead), validSha, sameText(subject.deploymentHead))
    // A fallback stage correlation can differ when an explicit deployment ID
    // exists beyond the bounded scan; only an outer explicit ID proves foreign.
    || foreign(values(IDENTITY_KEYS.deployment), validId, (value) => value === subject.deploymentRequestId)
    || foreign(values(IDENTITY_KEYS.feature), validId, sameText(subject.featureId));
}

function assessIdentity(record, subject) {
  const traversal = { incomplete: false };
  const pairs = collectPairs(record, [], 0, new WeakSet(), ALL_IDENTITY_KEYS, traversal);
  const values = (keys) => pairs.filter((pair) => keys.has(pair.key)).map((pair) => pair.value);
  const outer = Object.entries(record).slice(0, 120)
    .map(([key, value]) => ({ key: normalizedKey(key), value }));
  const outerValues = (keys) => outer.filter((pair) => keys.has(pair.key)).map((pair) => pair.value);
  const matches = !traversal.incomplete && identityMatchesValues(values, subject);
  // Bounded, possibly relevant contrary evidence is not an unrelated row.
  // A truly foreign outer identity remains distinguishable without a wider
  // scan; a complete row with exact outer identity and conflicting nested
  // aliases is also an incomplete basis for a positive current verdict.
  const uncertain = !matches && traversal.incomplete
    && !outerIdentityProvablyForeign(outerValues, subject);
  // A complete row can carry the remaining identity dimensions in its
  // nested result. If every expected dimension appears but another alias
  // conflicts, missing an outer field cannot make that row unrelated.
  const hasTextMatch = (rows, expected) => rows.some((value) =>
    typeof value === 'string' && value.toLowerCase() === expected.toLowerCase());
  const apparent = hasTextMatch(values(IDENTITY_KEYS.repository), subject.repository)
    && values(IDENTITY_KEYS.pr).some((value) => normalizePrNumber(value) === subject.prNumber)
    && hasTextMatch(values(IDENTITY_KEYS.merge), subject.mergeCommit)
    && hasTextMatch(values(IDENTITY_KEYS.deploymentHead), subject.deploymentHead)
    && deploymentValues(values).some((value) => value === subject.deploymentRequestId)
    && hasTextMatch(values(IDENTITY_KEYS.feature), subject.featureId);
  const contradictory = !matches && !traversal.incomplete
    && (identityMatchesValues(outerValues, subject)
      || (apparent && !outerIdentityProvablyForeign(outerValues, subject)));
  return { matches, uncertain, contradictory };
}

function hasConflictingStageHead(record, expectedHead) {
  return valueForKeys(record, ALL_STAGE_HEAD_KEYS).some((value) => !exactHead(value, expectedHead));
}

function trustedStatusStageHead(record, keys, expectedHead, trustedStatusPattern) {
  if (hasConflictingStageHead(record, expectedHead)) return false;
  const stageValues = valueForKeys(record, keys);
  if (stageValues.length) {
    return stageValues.every((value) => exactHead(value, expectedHead));
  }
  return exactTextForKeys(record, EXPLICIT_DEPLOYMENT_IDENTITY_KEYS, expectedHead)
    && trustedStatusPattern.test(statusText(record));
}

function safeSummary(record = {}) {
  const summary = text(record.summary || record.title || record.reason || record.disposition || record.status || record.state);
  if (!summary) return '';
  return summary.length > 500 ? summary.slice(0, 500) + '…' : summary;
}

function evidenceRecord(record = {}) {
  return Object.freeze({
    recordId: recordId(record),
    schemaVersion: text(record.schemaVersion),
    kind: text(record.kind),
    timestampUtc: text(recordTimestamp(record)),
    status: text(record.status || record.state || record.classification || record.finalVerdict || record.disposition),
    summary: safeSummary(record),
    proofRefs: safeProofRefs(record),
  });
}

function latestBlockedRecord(records) {
  return records.find((record) => {
    const status = statusText(record);
    if (!status) return false;
    const blocked = /(?:^|\W)(BLOCKED|FAILED|FAILURE|ERROR)(?:$|\W)/.test(status);
    // Mixed terminal status tokens in the same scoped proof are ambiguous;
    // a nested positive token cannot cancel an explicit blocked observation.
    return blocked;
  }) || null;
}

function stageResult(pass, evidence = [], unknownReason = 'NO_MATCHING_EVIDENCE') {
  return Object.freeze({
    status: pass ? 'PASS' : 'UNKNOWN',
    reason: pass ? 'EXACT_EVIDENCE_MATCHED' : unknownReason,
    proofRefs: [...new Set(evidence.flatMap((record) => safeProofRefs(record)))].slice(0, 20),
  });
}

export function validateDeliveryStatusSubject(input = {}) {
  const errors = [];
  if (!plainObject(input)) return Object.freeze({ ok: false, errors: ['subject-not-object'], normalized: null });
  const allowedKeys = new Set(['repository', 'prNumber', 'mergeCommit', 'deploymentHead', 'deploymentRequestId', 'featureId']);
  for (const key of Object.keys(input)) if (!allowedKeys.has(key)) errors.push('unsupported-subject-field:' + key);
  for (const key of allowedKeys) if (!Object.hasOwn(input, key)) errors.push('missing-subject-field:' + key);

  const repository = typeof input.repository === 'string' ? input.repository : '';
  const prNumber = normalizePrNumber(input.prNumber);
  const mergeCommit = typeof input.mergeCommit === 'string' ? input.mergeCommit.toLowerCase() : '';
  const deploymentHead = typeof input.deploymentHead === 'string' ? input.deploymentHead.toLowerCase() : '';
  const deploymentRequestId = typeof input.deploymentRequestId === 'string' ? safeId(input.deploymentRequestId) : '';
  const featureId = typeof input.featureId === 'string' ? safeId(input.featureId) : '';

  if (repository !== FIXED_REPOSITORY) errors.push('repository-not-allowlisted');
  if (!prNumber) errors.push('invalid-pr-number');
  if (mergeCommit.length !== 40 || !FULL_SHA.test(mergeCommit)) errors.push('invalid-merge-commit');
  if (deploymentHead.length !== 40 || !FULL_SHA.test(deploymentHead)) errors.push('invalid-deployment-head');
  if (!deploymentRequestId || deploymentRequestId !== input.deploymentRequestId) errors.push('invalid-deployment-request-id');
  if (!featureId || featureId !== input.featureId) errors.push('invalid-feature-id');

  return Object.freeze({
    ok: errors.length === 0,
    errors,
    normalized: errors.length ? null : Object.freeze({
      repository,
      prNumber,
      mergeCommit,
      deploymentHead,
      deploymentRequestId,
      featureId,
    }),
  });
}

export function buildScopedDeliveryStatusProjection({
  subject: subjectInput,
  records = [],
  timestampUtc = new Date(0).toISOString(),
  nowMs = Date.parse(timestampUtc),
  staleAfterMs = SHARED_WORKSPACE_SCOPED_DELIVERY_DEFAULT_STALE_AFTER_MS,
  loadStatus = null,
} = {}) {
  const validated = validateDeliveryStatusSubject(subjectInput);
  if (!validated.ok) {
    return Object.freeze({
      schemaVersion: SHARED_WORKSPACE_SCOPED_DELIVERY_STATUS_SCHEMA,
      projectionKind: 'scoped-delivery-status',
      aggregationOk: false,
      aggregationReason: 'DELIVERY_STATUS_SUBJECT_INVALID',
      overallStatus: 'BLOCKED',
      live: false,
      blocker: validated.errors[0] || 'invalid-subject',
      subject: null,
      stages: null,
      matchedRecordCount: 0,
      evidence: [],
      proofRefs: [],
      freshnessUtc: timestampUtc,
      arbitraryFilesystemAccess: false,
      commandExecutionAccess: false,
      sourceMutationAccess: false,
    });
  }

  const subject = validated.normalized;
  let identityIncomplete = false;
  let identityContradictory = false;
  const matching = (Array.isArray(records) ? records : [])
    .filter((record) => {
      if (!plainObject(record)) return false;
      const result = assessIdentity(record, subject);
      if (result.uncertain) identityIncomplete = true;
      if (result.contradictory) identityContradictory = true;
      return result.matches;
    })
    .sort(newestFirst);
  // A complete contradictory row alone remains NO_MATCHING evidence, as
  // before. It cannot be silently ignored to validate other matching history.
  if (identityContradictory && matching.length) identityIncomplete = true;

  const requestEvidence = matching.filter((record) => /(?:^|\W)(ACCEPTED|REQUEST_ACCEPTED)(?:$|\W)/.test(statusText(record)));
  const syncEvidence = matching.filter((record) => trustedStatusStageHead(
    record,
    HEAD_KEYS.synced,
    subject.deploymentHead,
    /SYNC_FAST_FORWARD_APPLIED|SYNC_NO_CHANGE|SOURCE_SYNC_PASS|SOURCE_AND_RUNTIME_EXACT_HEAD/,
  ));
  const consistentHead = (record) => !hasConflictingStageHead(record, subject.deploymentHead);
  const buildEvidence = matching.filter((record) => consistentHead(record)
    && exactHeadForKeys(record, HEAD_KEYS.built, subject.deploymentHead));
  const servedStatusPattern = /SOURCE_AND_RUNTIME_EXACT_HEAD|SERVED_EXACT_HEAD|RUNTIME_EXACT_HEAD/;
  const serveEvidence = matching.filter((record) => trustedStatusStageHead(
    record, HEAD_KEYS.served, subject.deploymentHead, servedStatusPattern,
  ));
  const featureEvidence = (keys) => matching.filter((record) => consistentHead(record) && booleanForKeys(record, keys));
  const updatedEvidence = featureEvidence(FEATURE_KEYS.updatedMusicTileServed);
  const playbackEvidence = featureEvidence(FEATURE_KEYS.playbackContinuedAfterRating);
  const artworkEvidence = featureEvidence(FEATURE_KEYS.autoUrlAndArtworkRuntimeProof);

  const latest = matching[0] || null;
  const latestEvidenceAt = text(recordTimestamp(latest));
  const validClock = Number.isFinite(nowMs) && Math.abs(nowMs) <= 8_640_000_000_000_000
    && Number.isFinite(staleAfterMs) && staleAfterMs >= 0;
  const freshnessFor = (record) => {
    const observed = timestampMs(recordTimestamp(record));
    if (!validClock || observed === null || observed > nowMs) return 'UNKNOWN';
    return nowMs - observed > staleAfterMs ? 'STALE' : 'CURRENT';
  };
  const latestFreshness = latest ? freshnessFor(latest) : 'UNKNOWN';
  const current = (record) => freshnessFor(record) === 'CURRENT';
  const aggregationOk = !identityIncomplete
    && (loadStatus === null || loadStatus === undefined || loadStatus?.ok === true);
  const aggregationReason = identityIncomplete ? 'SCOPED_DELIVERY_EVIDENCE_IDENTITY_INCOMPLETE'
    : text(loadStatus?.reason, matching.length ? 'SCOPED_DELIVERY_EVIDENCE_MATCHED' : 'NO_MATCHING_RUNTIME_EVIDENCE');
  const blockedRecord = latestBlockedRecord(matching);

  const requestAccepted = requestEvidence.length > 0;
  const synced = syncEvidence.length > 0;
  const built = buildEvidence.length > 0;
  const served = serveEvidence.length > 0;
  const updatedMusicTileServed = updatedEvidence.length > 0;
  const playbackContinuedAfterRating = playbackEvidence.length > 0;
  const autoUrlAndArtworkRuntimeProof = artworkEvidence.length > 0;
  const featureProven = updatedMusicTileServed && playbackContinuedAfterRating && autoUrlAndArtworkRuntimeProof;
  const requiredEvidence = [serveEvidence, updatedEvidence, playbackEvidence, artworkEvidence];
  // Order only records that actually speak to this stage. A fresh unrelated
  // receipt cannot renew it, and a newer explicit regression (or a tied or
  // unorderable contradiction) cannot borrow an older positive observation.
  const latestPositive = (positiveRows, relevant) => {
    const positives = new Set(positiveRows);
    const rows = matching.filter(relevant);
    if (rows.some((row) => freshnessFor(row) === 'UNKNOWN' && !positives.has(row))) return false;
    const fresh = rows.filter(current);
    if (!fresh.length) return false;
    const newest = timestampMs(recordTimestamp(fresh[0]));
    return fresh.filter((row) => timestampMs(recordTimestamp(row)) === newest)
      .every((row) => positives.has(row));
  };
  const currentComplete = latestPositive(serveEvidence, (record) => valueForKeys(record, HEAD_KEYS.served).length > 0
    || servedStatusPattern.test(statusText(record)))
    && latestPositive(updatedEvidence, (record) => valueForKeys(record, FEATURE_KEYS.updatedMusicTileServed).length > 0)
    && latestPositive(playbackEvidence, (record) => valueForKeys(record, FEATURE_KEYS.playbackContinuedAfterRating).length > 0)
    && latestPositive(artworkEvidence, (record) => valueForKeys(record, FEATURE_KEYS.autoUrlAndArtworkRuntimeProof).length > 0);
  const historicalComplete = served && featureProven;
  const historicalStale = historicalComplete && !currentComplete
    && requiredEvidence.some((rows) => !rows.some(current)
      && rows.some((record) => freshnessFor(record) === 'STALE'));
  const freshness = !aggregationOk || latestFreshness === 'UNKNOWN' ? 'UNKNOWN'
    : historicalStale ? 'STALE'
      : historicalComplete && !currentComplete ? 'UNKNOWN' : latestFreshness;
  // Historical stage evidence remains visible, but cannot prove current LIVE.
  const live = aggregationOk && latestFreshness === 'CURRENT' && currentComplete && !blockedRecord;

  let overallStatus = 'NO_MATCHING_RUNTIME_EVIDENCE';
  if (!aggregationOk || blockedRecord) overallStatus = 'BLOCKED';
  else if (freshness === 'STALE' || (historicalComplete && !live)) overallStatus = 'STALE_OR_REGRESSED';
  else if (live) overallStatus = 'LIVE';
  else if (served) overallStatus = 'SERVED_NOT_FEATURE_PROVEN';
  else if (built) overallStatus = 'BUILT_NOT_SERVED';
  else if (synced) overallStatus = 'ON_BATTLE_BRIDGE_DISK';
  else if (requestAccepted || matching.length) overallStatus = 'MERGED_NOT_SYNCED';

  const proofRefs = [...new Set(matching.flatMap((record) => safeProofRefs(record)))].slice(0, 30);
  return Object.freeze({
    schemaVersion: SHARED_WORKSPACE_SCOPED_DELIVERY_STATUS_SCHEMA,
    projectionKind: 'scoped-delivery-status',
    aggregationOk,
    aggregationReason,
    subject,
    overallStatus,
    live,
    blocker: !aggregationOk ? (identityIncomplete ? aggregationReason
      : text(loadStatus?.reason, 'SCOPED_DELIVERY_EVIDENCE_INCOMPLETE'))
      : blockedRecord ? safeSummary(blockedRecord) || statusText(blockedRecord) : '',
    latestEvidenceAt,
    freshness,
    matchedRecordCount: matching.length,
    stages: Object.freeze({
      githubMerge: Object.freeze({
        status: 'EXTERNAL_GITHUB_AUTHORITY',
        mergeCommit: subject.mergeCommit,
        deploymentHead: subject.deploymentHead,
      }),
      deploymentRequest: stageResult(requestAccepted, requestEvidence),
      sourceSync: stageResult(synced, syncEvidence),
      build: stageResult(built, buildEvidence),
      servedRuntime: stageResult(served, serveEvidence),
      featureProof: Object.freeze({
        status: featureProven ? 'PASS' : 'UNKNOWN',
        reason: featureProven ? 'ALL_REQUIRED_FEATURE_PROOFS_MATCHED' : 'FEATURE_PROOF_INCOMPLETE',
        updatedMusicTileServed,
        playbackContinuedAfterRating,
        autoUrlAndArtworkRuntimeProof,
        proofRefs: [...new Set([
          ...updatedEvidence,
          ...playbackEvidence,
          ...artworkEvidence,
        ].flatMap((record) => safeProofRefs(record)))].slice(0, 20),
      }),
    }),
    evidence: matching.slice(0, 12).map(evidenceRecord),
    proofRefs,
    freshnessUtc: timestampUtc,
    arbitraryFilesystemAccess: false,
    commandExecutionAccess: false,
    sourceMutationAccess: false,
  });
}

export async function loadScopedDeliveryStatusEvidence({
  workspaceRoot,
  repoRoot,
  subject,
  nowMs = Date.now(),
  readdirFn = readdir,
  readFileFn = readFile,
} = {}) {
  const validated = validateDeliveryStatusSubject(subject);
  if (!validated.ok) return Object.freeze({ ok: false, reason: 'DELIVERY_STATUS_SUBJECT_INVALID', records: [], errors: validated.errors });
  const records = [];
  let scannedFileCount = 0;
  let incomplete = false;

  for (const segments of SHARED_WORKSPACE_SCOPED_DELIVERY_STATUS_DIRECTORIES) {
    const resolved = resolveSharedWorkspacePath({ root: workspaceRoot, repoRoot, segments });
    if (!resolved.ok) { incomplete = true; continue; }
    let names = [];
    try {
      names = await readdirFn(resolved.path);
    } catch (error) {
      // Individual allowlisted directories can be absent by design.
      if (error?.code !== 'ENOENT') incomplete = true;
      continue;
    }
    if (!Array.isArray(names) || names.some((name) => typeof name !== 'string')) {
      incomplete = true;
      continue;
    }
    const eligibleNames = names.filter((name) => /^[a-z0-9][a-z0-9._-]{0,160}\.json$/i.test(name));
    if (eligibleNames.length > SHARED_WORKSPACE_SCOPED_DELIVERY_MAX_FILES_PER_DIRECTORY) incomplete = true;
    const boundedNames = eligibleNames.sort().reverse()
      .slice(0, SHARED_WORKSPACE_SCOPED_DELIVERY_MAX_FILES_PER_DIRECTORY);
    for (const name of boundedNames) {
      scannedFileCount += 1;
      if (records.length >= SHARED_WORKSPACE_SCOPED_DELIVERY_MAX_RECORDS) { incomplete = true; break; }
      let raw;
      try {
        raw = await readFileFn(join(resolved.path, name), 'utf8');
      } catch {
        incomplete = true;
        continue;
      }
      if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > SHARED_WORKSPACE_SCOPED_DELIVERY_MAX_FILE_BYTES) {
        incomplete = true;
        continue;
      }
      try {
        const record = JSON.parse(raw);
        if (!plainObject(record)) { incomplete = true; continue; }
        const validation = validateSharedWorkspaceRecord(record, { nowMs });
        if (!validation.valid && !text(record.schemaVersion).startsWith('stephanos.')) {
          incomplete = true;
          continue;
        }
        records.push(record);
      } catch {
        // An eligible malformed sibling could carry contrary evidence.
        // Keep readable historical rows, but do not claim completeness.
        incomplete = true;
      }
    }
    if (records.length >= SHARED_WORKSPACE_SCOPED_DELIVERY_MAX_RECORDS) { incomplete = true; break; }
  }

  records.sort(newestFirst);
  return Object.freeze({
    ok: !incomplete,
    reason: incomplete ? 'SCOPED_DELIVERY_EVIDENCE_INCOMPLETE'
      : records.length ? 'SCOPED_DELIVERY_EVIDENCE_LOADED' : 'NO_SCOPED_DELIVERY_EVIDENCE_FILES',
    records: records.slice(0, SHARED_WORKSPACE_SCOPED_DELIVERY_MAX_RECORDS),
    scannedFileCount,
  });
}
