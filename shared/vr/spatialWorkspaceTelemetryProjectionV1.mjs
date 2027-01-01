import {
  SPATIAL_WORKSPACE_TELEMETRY_FEED_SCHEMA_V1,
  SPATIAL_WORKSPACE_TELEMETRY_SCHEMA_V1,
} from './spatialWorkspaceTelemetryContractV1.mjs';

export const SPATIAL_WORKSPACE_TELEMETRY_CONSUMER_SCHEMA_V1 =
  'stephanos.spatial-workspace-telemetry-consumer.v1';

const SHA40 = /^[0-9a-f]{40}$/i;
const SAFE_STATES = new Set(['ready', 'stale', 'waiting', 'unavailable']);
const SAFE_RUN_ID = /^[a-z0-9][a-z0-9._-]{0,80}$/i;
const SAFE_PHASES = new Set(['start', 'sample', 'end', 'error']);

// Both feed and consumer forms must carry real run identity before showing cached evidence.
function hasProvenance(evidence) {
  const stamp = evidence?.observedAtUtc;
  const time = typeof stamp === 'string' ? Date.parse(stamp) : NaN;
  const sourceHead = evidence?.sourceHead;
  const rendererHead = evidence?.rendererSourceHead;
  // When both identities are supplied, a renderer built from a different
  // source head must not be represented as current immersive telemetry.
  // Older packets with no renderer identity remain readable as before.
  // Only genuinely omitted renderer identity is legacy-compatible.
  // A supplied blank/invalid SHA cannot become READY through normalization.
  const rendererMatches = !Object.hasOwn(evidence ?? {}, 'rendererSourceHead')
    || (typeof sourceHead === 'string' && typeof rendererHead === 'string'
      && SHA40.test(rendererHead) && rendererHead.toLowerCase() === sourceHead.toLowerCase());
  return typeof evidence?.runId === 'string'
    && SAFE_RUN_ID.test(evidence.runId)
    && SAFE_PHASES.has(evidence?.phase)
    && Number.isFinite(time)
    && new Date(time).toISOString() === stamp
    && typeof sourceHead === 'string'
    && SHA40.test(sourceHead)
    && rendererMatches;
}

function text(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const output = String(value).trim();
  return output || fallback;
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

// Already-sanitized producer evidence is numeric. Do not turn coercible
// legacy or forged consumer data into measured frame timing.
function boundedFrameNumber(value, max) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(max, value)) : 0;
}

function boundedFrameCount(value, max) {
  return Number.isInteger(value) ? boundedFrameNumber(value, max) : 0;
}

function head(value) {
  const candidate = text(value).toLowerCase();
  return SHA40.test(candidate) ? candidate : '';
}

function shortHead(value) {
  const valueHead = head(value);
  return valueHead ? valueHead.slice(0, 8) : 'unknown';
}

function state(value, fallback = 'waiting') {
  const candidate = text(value, fallback).toLowerCase();
  return SAFE_STATES.has(candidate) ? candidate : fallback;
}

function sourceRecord(input = {}) {
  const canonicalFeed = input?.schemaVersion === SPATIAL_WORKSPACE_TELEMETRY_FEED_SCHEMA_V1
    && input?.readOnly === true;
  const canonicalEvidence = canonicalFeed
    && input?.latest?.evidence?.schemaVersion === SPATIAL_WORKSPACE_TELEMETRY_SCHEMA_V1
    && hasProvenance(input.latest.evidence)
    ? input.latest.evidence
    : null;
  if (canonicalEvidence) {
    return {
      kind: 'canonical-feed',
      evidence: canonicalEvidence,
      feedState: state(input.state, 'waiting'),
      learningCandidate: input?.latest?.learningCandidate === true,
      ...(input.latest.spatialTrust ? { recordedAttestation: input.latest.spatialTrust.recordedAttestation === 'attested-exact-head'
        ? 'attested-exact-head' : 'observation-only' } : {}),
      sourceSchemaVersion: input.schemaVersion,
    };
  }

  const boundedProjection = input?.schemaVersion === SPATIAL_WORKSPACE_TELEMETRY_CONSUMER_SCHEMA_V1
    && input?.readOnly === true;
  if (boundedProjection && input?.available === true && hasProvenance(input)) {
    return {
      kind: 'consumer-projection',
      evidence: input,
      feedState: state(input.state, 'waiting'),
      learningCandidate: input?.learningCandidate === true,
      ...(input.spatialTrust ? { recordedAttestation: input.spatialTrust.recordedAttestation === 'attested-exact-head'
        ? 'attested-exact-head' : 'observation-only' } : {}),
      sourceSchemaVersion: text(input.sourceSchemaVersion),
    };
  }

  return {
    kind: canonicalFeed ? 'canonical-feed-empty' : 'invalid-or-empty',
    evidence: null,
    feedState: state(input?.state, canonicalFeed ? 'waiting' : 'unavailable'),
    learningCandidate: false,
    sourceSchemaVersion: canonicalFeed ? input.schemaVersion : '',
  };
}

export function projectSpatialWorkspaceTelemetryForConsumersV1(input = {}) {
  const source = sourceRecord(input);
  const evidence = source.evidence;
  // Cached evidence must not promote a waiting/unavailable feed to READY.
  // Keep the last observed provenance while preserving live transport state.
  const projectedState = evidence
    ? source.feedState
    : (source.feedState === 'unavailable' ? 'unavailable' : 'waiting');
  // These are cumulative app callback intervals, not the cube's recent
  // successful-render cadence, physical headset refresh, or CPU/GPU timings.
  const frameCount = boundedFrameCount(evidence?.frame?.count, 100000000);
  const hasFrameIntervals = frameCount >= 2;
  const fps = hasFrameIntervals ? boundedFrameNumber(evidence?.frame?.estimatedFps, 1000) : 0;
  const averageFrameMs = hasFrameIntervals ? boundedFrameNumber(evidence?.frame?.averageFrameMs, 1000) : 0;
  const maxFrameMs = hasFrameIntervals ? boundedFrameNumber(evidence?.frame?.maxFrameMs, 10000) : 0;

  return Object.freeze({
    schemaVersion: SPATIAL_WORKSPACE_TELEMETRY_CONSUMER_SCHEMA_V1,
    readOnly: true,
    sourceSchemaVersion: source.sourceSchemaVersion,
    sourceKind: source.kind,
    state: projectedState,
    available: Boolean(evidence),
    runId: text(evidence?.runId).slice(0, 81),
    phase: text(evidence?.phase, 'unknown').slice(0, 24),
    observedAtUtc: text(evidence?.observedAtUtc).slice(0, 40),
    sourceHead: head(evidence?.sourceHead),
    ...(evidence && Object.hasOwn(evidence, 'rendererSourceHead')
      ? { rendererSourceHead: head(evidence.rendererSourceHead) } : {}),
    device: text(evidence?.device, 'Spatial Workspace').slice(0, 80),
    room: text(evidence?.room, 'holodeck-starting-chamber').slice(0, 80),
    frame: Object.freeze({
      count: frameCount,
      poseFrames: number(evidence?.frame?.poseFrames),
      missingPoseFrames: number(evidence?.frame?.missingPoseFrames),
      trackingLossCount: number(evidence?.frame?.trackingLossCount),
      estimatedFps: fps,
      averageFrameMs,
      maxFrameMs,
      maxViewCount: frameCount > 0 ? boundedFrameCount(evidence?.frame?.maxViewCount, 16) : 0,
      timingBasis: 'cumulative-app-callback-intervals',
    }),
    input: Object.freeze({
      sourceCountMax: number(evidence?.input?.sourceCountMax),
      handTrackedSourceCountMax: number(evidence?.input?.handTrackedSourceCountMax),
      selectCount: number(evidence?.input?.selectCount),
      squeezeCount: number(evidence?.input?.squeezeCount),
    }),
    errorCount: number(evidence?.errorCount),
    learningCandidate: source.learningCandidate,
    ...(source.recordedAttestation ? { spatialTrust: Object.freeze({
      recordedAttestation: source.recordedAttestation,
      independentlyReverified: false,
      observationOnlyForConsumer: true,
      physicalHeadsetTimingMeasured: false,
      dispatchAuthority: false,
    }) } : {}),
    operatorAcceptance: false,
    summary: evidence
      ? `${text(evidence.device, 'Spatial Workspace').slice(0, 80)} · ${text(evidence.phase, 'sample').slice(0, 24).toUpperCase()} · ${frameCount} frames · ${fps > 0 ? `${fps.toFixed(1)} estimated app fps` : 'estimated app fps pending'}`
      : projectedState === 'unavailable'
        ? 'Spatial telemetry unavailable'
        : 'Spatial telemetry waiting for an immersive run',
  });
}

export function buildSpatialWorkspaceTelemetryLandingLinesV1(feedOrProjection = {}) {
  const projection = projectSpatialWorkspaceTelemetryForConsumersV1(feedOrProjection);
  if (!projection.available) {
    return Object.freeze([
      projection.summary,
      projection.state === 'unavailable'
        ? 'Shared Workspace telemetry route unavailable'
        : 'No provenance-bound immersive telemetry received yet',
    ]);
  }
  const actionCount = projection.input.selectCount + projection.input.squeezeCount;
  return Object.freeze([
    `Spatial telemetry ${projection.state} · ${projection.device}`,
    `${projection.frame.count} frames · ${projection.frame.estimatedFps > 0 ? `${projection.frame.estimatedFps.toFixed(1)} estimated app fps` : 'estimated app fps pending'} · pose ${projection.frame.poseFrames}`,
    `tracking losses ${projection.frame.trackingLossCount} · interactions ${actionCount} · run ${projection.runId || 'unknown'} · head ${shortHead(projection.sourceHead)}`,
  ]);
}
