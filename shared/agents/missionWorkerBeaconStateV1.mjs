export const MISSION_WORKER_BEACON_STATE_SCHEMA = 'stephanos.mission-worker-beacon-state.v1';

const CANONICAL_HEARTBEAT_SCHEMA = 'stephanos.mission-orchestrator-worker-heartbeat.v1';
const SHA = /^[0-9a-f]{40}$/i;
const SAFE_ID = /^[a-z0-9][a-z0-9._:-]{0,127}$/i;
const SAFE_PHASE = /^[a-z0-9][a-z0-9._:/ -]{0,159}$/i;
const STATE_BY_TICK_VERDICT = Object.freeze({
  MISSION_WORKER_RUNNING: 'RUNNING',
  MISSION_WORKER_TICK_RUNNING: 'RUNNING',
  MISSION_WORKER_TICK_PASS: 'IDLE',
  MISSION_WORKER_TICK_FAILED: 'BLOCKED',
  RUNNING: 'RUNNING',
  IDLE: 'IDLE',
  BLOCKED: 'BLOCKED',
});

function text(value, limit = 180) {
  const normalized = String(value ?? '').trim();
  return normalized.length > limit ? normalized.slice(0, limit) : normalized;
}

function safeSha(value) {
  // Validate the complete supplied identity before bounding presentation.
  // Truncating to 40 first silently accepts a spoofed SHA prefix.
  if (typeof value !== 'string') return '';
  if (value.length !== 40 || !SHA.test(value)) return '';
  return value.toLowerCase();
}

function safeId(value) {
  // Validate the complete normalized execution identity before any presentation limit.
  // Prefix truncation can turn an unsafe receipt/task into false BUILDING proof.
  if (typeof value !== 'string') return '';
  const normalized = value.trim();
  return SAFE_ID.test(normalized) ? normalized : '';
}

function safePhase(value) {
  // The bounded SAFE_PHASE expression already enforces the full length contract.
  if (typeof value !== 'string') return '';
  const normalized = value.trim();
  return SAFE_PHASE.test(normalized) ? normalized : '';
}

// A desired head is never an observation. Legacy aliases remain eligible
// only when the producer supplied an actual value and no competing field
// disagrees or explicitly reports missing evidence.
function ownAlias(record, key) {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    return descriptor ? { present: true, data: Object.hasOwn(descriptor, 'value'),
      value: Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined } : { present: false };
  } catch { return { present: true, data: false, value: undefined }; }
}
function exactObservedAlias(record, keys, normalize, requirePrimary = false) {
  if (requirePrimary && !ownAlias(record, keys[0]).present) return '';
  let accepted = '';
  for (const key of keys) {
    const field = ownAlias(record, key);
    if (!field.present) continue;
    const value = normalize(field.value);
    if (!value || (accepted && value !== accepted)) return '';
    accepted = value;
  }
  return accepted;
}

function exactObservedHead(record, canonical) {
  const primary = ownAlias(record, 'headSha');
  if (canonical && (!primary.present || !primary.data || !safeSha(primary.value))) return '';
  let accepted = '';
  for (const field of [primary, ownAlias(record, 'sourceHead')]) {
    if (!field.present) continue;
    if (!field.data) return '';
    // Existing schema-less status records include empty placeholders for the
    // unused observed alias. No actual source identity can be made from one.
    if (field.value === '' || field.value === null || field.value === undefined) continue;
    const value = safeSha(field.value);
    if (!value || (accepted && accepted !== value)) return '';
    accepted = value;
  }
  return accepted;
}

function normalizedObservedTime(value) {
  if (typeof value !== 'string') return '';
  const timestamp = value.trim();
  // Match the canonical heartbeat writer's explicit timezone requirement.
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(timestamp)) return '';
  const parsed = Date.parse(timestamp);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : '';
}
function observedAt(record, canonical) {
  const primary = ownAlias(record, 'timestampUtc');
  if (canonical && (!primary.present || !primary.data || !normalizedObservedTime(primary.value))) return '';
  let accepted = '';
  for (const field of [primary, ...['observedAtUtc','heartbeatAt','updatedAtUtc'].map(key => ownAlias(record,key))]) {
    if (!field.present) continue;
    if (!field.data) return '';
    if (field.value === '' || field.value === null || field.value === undefined) continue;
    const value = normalizedObservedTime(field.value);
    if (!value || (accepted && accepted !== value)) return '';
    accepted = value;
  }
  return accepted;
}

function rawWorkerState(record = {}, canonical = false) {
  // The canonical tick verdict is the writer's current result. A legacy
  // display alias must not hide a failed tick or invent affirmative progress.
  const tick = ownAlias(record, 'lastTickVerdict');
  const worker = ownAlias(record, 'workerState');
  if (canonical && !tick.present) return { rawState: 'UNKNOWN', conflict: true };
  const fields = [tick, worker, ...['status','state','phase'].map(key => ownAlias(record, key))];
  // Keep the incumbent empty generic status/state placeholders compatible
  // with a real legacy phase, but never skip a supplied canonical tick.
  const selected = fields.find((field,index) => field.present
    && (index < 2 || !field.data || (field.value !== '' && field.value !== null && field.value !== undefined)));
  const normalize = field => typeof field?.value === 'string' && field.value.trim()
    ? text(field.value, 120).toUpperCase() : 'UNKNOWN';
  const rawState = normalize(selected);
  const mapped = STATE_BY_TICK_VERDICT[rawState] || 'UNKNOWN';
  // Only the recognized state aliases participate in conflict detection.
  // Generic phase/status fields can carry non-state descriptive text.
  const relevant = fields.slice(0, 4);
  const conflict = relevant.some(field => {
    if (!field.present || field === selected) return false;
    const other = STATE_BY_TICK_VERDICT[normalize(field)];
    return (field === tick || field === worker) ? !other || other !== mapped
      : Boolean(other && other !== mapped);
  });
  return { rawState, conflict };
}

export function projectMissionWorkerBeaconState(record = {}, {
  nowMs = Date.now(),
  staleAfterMs = 180_000,
  expectedHead = '',
} = {}) {
  record = record && typeof record === 'object' && !Array.isArray(record) ? record : {};
  const schema = ownAlias(record, 'schemaVersion');
  const canonical = schema.value === CANONICAL_HEARTBEAT_SCHEMA;
  const { rawState, conflict: aliasConflict } = rawWorkerState(record, canonical);
  const stateConflict = aliasConflict || (schema.present && !canonical);
  const mappedState = STATE_BY_TICK_VERDICT[rawState] || 'UNKNOWN';
  const timestampUtc = observedAt(record, canonical);
  const timestampMs = Date.parse(timestampUtc);
  const ageMs = Number.isFinite(timestampMs) && Number.isFinite(nowMs) ? Math.max(0, nowMs - timestampMs) : null;
  // A future heartbeat must never become current merely because age was
  // clamped to zero. Permit only bounded five-second cross-clock skew.
  const futureDated = Number.isFinite(timestampMs) && Number.isFinite(nowMs) && timestampMs > nowMs + 5_000;
  const stale = ageMs === null || !Number.isFinite(staleAfterMs) || staleAfterMs <= 0 || ageMs > staleAfterMs;
  const head = exactObservedHead(record, canonical);
  const normalizedExpectedHead = safeSha(expectedHead);
  const exactHeadMatch = Boolean(normalizedExpectedHead && head === normalizedExpectedHead);
  const activeTaskId = exactObservedAlias(record, ['activeTaskId','taskId','executionId'], safeId, canonical);
  const activeReceiptId = exactObservedAlias(record, ['activeReceiptId','receiptId'], safeId, canonical);
  const executionPhase = exactObservedAlias(record, ['executionPhase','activeExecutionPhase'], safePhase, canonical);
  const activeExecutionIdentityComplete = Boolean(activeTaskId && activeReceiptId && executionPhase);

  const state = futureDated
    ? 'BLOCKED'
    : stale
      ? 'STALE'
    : !exactHeadMatch
      ? 'BLOCKED'
      : stateConflict ? 'BLOCKED' : mappedState;
  // The canonical writer emits active execution only on its TICK_RUNNING
  // verdict. A startup RUNNING heartbeat is liveness, not a material pickup.
  const buildingProven = state === 'RUNNING' && activeExecutionIdentityComplete
    && (!canonical || rawState === 'MISSION_WORKER_TICK_RUNNING');

  let blocker = '';
  if (futureDated) blocker = 'MISSION_WORKER_HEARTBEAT_FUTURE_DATED';
  else if (stale) blocker = 'MISSION_WORKER_HEARTBEAT_STALE';
  else if (!exactHeadMatch) blocker = 'MISSION_WORKER_HEAD_MISMATCH';
  else if (stateConflict) blocker = 'MISSION_WORKER_STATE_CONFLICT';
  else if (state === 'UNKNOWN') blocker = 'MISSION_WORKER_STATE_UNKNOWN';
  else if (state === 'BLOCKED') blocker = text(record.blocker || rawState, 180);
  else if (state === 'RUNNING' && !buildingProven) blocker = 'MISSION_WORKER_ACTIVE_RECEIPT_UNPROVEN';

  return Object.freeze({
    schemaVersion: MISSION_WORKER_BEACON_STATE_SCHEMA,
    state,
    rawState,
    observedAtUtc: timestampUtc,
    ageMs,
    futureDated,
    head,
    expectedHead: normalizedExpectedHead,
    exactHeadMatch,
    activeTaskId,
    activeReceiptId,
    executionPhase,
    activeExecutionIdentityComplete,
    buildingProven,
    blocker,
    falseBuildingRejected: state !== 'RUNNING' || !buildingProven,
  });
}
