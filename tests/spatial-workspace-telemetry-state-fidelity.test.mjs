import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SPATIAL_WORKSPACE_TELEMETRY_FEED_SCHEMA_V1,
  SPATIAL_WORKSPACE_TELEMETRY_SCHEMA_V1,
  sanitizeSpatialWorkspaceTelemetryV1,
} from '../shared/vr/spatialWorkspaceTelemetryContractV1.mjs';
import {
  projectSpatialWorkspaceTelemetryForConsumersV1,
  buildSpatialWorkspaceTelemetryLandingLinesV1,
} from '../shared/vr/spatialWorkspaceTelemetryProjectionV1.mjs';

const HEAD = 'a'.repeat(40);
const latest = Object.freeze({
  evidence: Object.freeze({
    schemaVersion: SPATIAL_WORKSPACE_TELEMETRY_SCHEMA_V1,
    runId: 'spatial-state-regression',
    phase: 'end',
    observedAtUtc: '2026-10-21T12:00:00.000Z',
    sourceHead: HEAD,
    rendererSourceHead: HEAD,
    device: 'browser',
    frame: { count: 120, poseFrames: 120, estimatedFps: 72 },
    input: { selectCount: 1, squeezeCount: 0 },
  }),
});
function canonical(state, evidence = latest) {
  return {
    schemaVersion: SPATIAL_WORKSPACE_TELEMETRY_FEED_SCHEMA_V1,
    readOnly: true,
    state,
    latest: evidence,
  };
}
for (const state of ['ready', 'stale', 'waiting', 'unavailable']) {
  test(`Spatial evidence state ${state} survives canonical projection and re-projection`, () => {
    const once = projectSpatialWorkspaceTelemetryForConsumersV1(canonical(state));
    const twice = projectSpatialWorkspaceTelemetryForConsumersV1(once);
    assert.equal(once.state, state);
    assert.equal(twice.state, state);
    assert.equal(once.available, true, 'cached evidence is still present');
    assert.equal(twice.runId, 'spatial-state-regression');
    assert.equal(twice.sourceHead, HEAD);
    assert.equal(twice.operatorAcceptance, false);
    assert.match(buildSpatialWorkspaceTelemetryLandingLinesV1(once)[0], new RegExp(state));
  });
}
test('missing cached evidence is waiting, never ready', () => {
  const projection = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready', null));
  assert.equal(projection.available, false);
  assert.equal(projection.state, 'waiting');
});
test('unavailable with no evidence is reported unavailable', () => {
  const projection = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('unavailable', null));
  assert.equal(projection.available, false);
  assert.equal(projection.state, 'unavailable');
});
test('unknown input is never treated as fresh telemetry', () => {
  const projection = projectSpatialWorkspaceTelemetryForConsumersV1({
    schemaVersion: 'untrusted.telemetry', readOnly: true, state: 'ready', latest,
  });
  assert.equal(projection.available, false);
  assert.equal(projection.state, 'waiting');
  assert.equal(projection.operatorAcceptance, false);
});

test('invalid canonical feed state fails closed with cached evidence', () => {
  const result = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('rogue-state'));
  assert.equal(result.state, 'waiting');
  assert.equal(result.available, true);
  assert.equal(result.runId, 'spatial-state-regression');
  assert.equal(result.operatorAcceptance, false);
});

test('invalid consumer projection state fails closed on reprojection', () => {
  const valid = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready'));
  const once = projectSpatialWorkspaceTelemetryForConsumersV1({ ...valid, state: 'rogue-state' });
  const twice = projectSpatialWorkspaceTelemetryForConsumersV1(once);
  assert.equal(once.state, 'waiting');
  assert.equal(twice.state, 'waiting');
  assert.equal(twice.available, true);
  assert.equal(twice.runId, 'spatial-state-regression');
  assert.equal(twice.operatorAcceptance, false);
});


for (const [label, invalidRunId] of [['numeric', 123], ['boolean', true]]) {
  test(`Spatial canonical READY rejects ${label} run identity despite valid string coercion`, () => {
    const malformed = { ...latest.evidence, runId: invalidRunId };
    const result = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready', { evidence: malformed }));
    assert.equal(result.available, false);
    assert.equal(result.state, 'waiting');
    assert.equal(result.operatorAcceptance, false);
  });
  test(`Spatial consumer READY cannot requalify ${label} run identity`, () => {
    const valid = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready'));
    const result = projectSpatialWorkspaceTelemetryForConsumersV1({ ...valid, runId: invalidRunId });
    assert.equal(result.available, false);
    assert.equal(result.state, 'waiting');
    assert.equal(result.operatorAcceptance, false);
  });
}

for (const property of ['runId', 'phase', 'observedAtUtc', 'sourceHead']) {
  test(`canonical READY requires provenance ${property}`, () => {
    const malformed = { ...latest.evidence, [property]: '' };
    const result = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready', { evidence: malformed }));
    assert.equal(result.state, 'waiting');
    assert.equal(result.available, false);
    assert.equal(result.operatorAcceptance, false);
  });
  test(`consumer READY re-projection requires provenance ${property}`, () => {
    const valid = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready'));
    const result = projectSpatialWorkspaceTelemetryForConsumersV1({ ...valid, [property]: '' });
    assert.equal(result.state, 'waiting');
    assert.equal(result.available, false);
    assert.equal(result.operatorAcceptance, false);
  });
}

for (const [label, rendererHead] of [
  ['different-commit', 'b'.repeat(40)],
  ['invalid-identity', 'not-a-commit'],
]) {
  test(`Spatial canonical READY fails closed on ${label} renderer/source drift`, () => {
    const evidence = { ...latest.evidence, rendererSourceHead: rendererHead };
    const result = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready', { evidence }));
    assert.equal(result.available, false);
    assert.equal(result.state, 'waiting');
    assert.equal(result.operatorAcceptance, false);
  });
  test(`Spatial consumer READY reprojection fails closed on ${label} renderer/source drift`, () => {
    const valid = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready'));
    const result = projectSpatialWorkspaceTelemetryForConsumersV1({
      ...valid, rendererSourceHead: rendererHead,
    });
    assert.equal(result.available, false);
    assert.equal(result.state, 'waiting');
    assert.equal(result.operatorAcceptance, false);
  });
}
test('matching uppercase renderer identity preserves valid cached telemetry', () => {
  const evidence = { ...latest.evidence, rendererSourceHead: HEAD.toUpperCase() };
  const result = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready', { evidence }));
  assert.equal(result.available, true);
  assert.equal(result.state, 'ready');
  assert.equal(result.sourceHead, HEAD);
});

test('supplied invalid renderer identity fails closed after real telemetry sanitization', () => {
  for (const rendererSourceHead of ['not-a-commit', '', null]) {
    const packet = sanitizeSpatialWorkspaceTelemetryV1({ ...latest.evidence, rendererSourceHead });
    assert.equal(Object.hasOwn(packet, 'rendererSourceHead'), true);
    assert.equal(packet.rendererSourceHead, '');
    const once = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready', { evidence: packet }));
    const twice = projectSpatialWorkspaceTelemetryForConsumersV1(once);
    assert.equal(once.state, 'waiting');
    assert.equal(once.available, false);
    assert.equal(twice.state, 'waiting');
    assert.equal(twice.operatorAcceptance, false);
  }
});

test('genuinely omitted legacy renderer identity survives sanitizer and consumer re-projection', () => {
  const legacy = { ...latest.evidence };
  delete legacy.rendererSourceHead;
  const packet = sanitizeSpatialWorkspaceTelemetryV1(legacy);
  assert.equal(Object.hasOwn(packet, 'rendererSourceHead'), false);
  const once = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready', { evidence: packet }));
  const twice = projectSpatialWorkspaceTelemetryForConsumersV1(once);
  assert.equal(once.available, true);
  assert.equal(once.state, 'ready');
  assert.equal(Object.hasOwn(once, 'rendererSourceHead'), false);
  assert.equal(twice.available, true);
  assert.equal(twice.state, 'ready');
  assert.equal(twice.operatorAcceptance, false);
});

test('consumer projection with supplied blank renderer cannot regain READY', () => {
  const clean = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready'));
  const once = projectSpatialWorkspaceTelemetryForConsumersV1({ ...clean, rendererSourceHead: '' });
  const twice = projectSpatialWorkspaceTelemetryForConsumersV1(once);
  assert.equal(once.available, false);
  assert.equal(once.state, 'waiting');
  assert.equal(twice.state, 'waiting');
  assert.equal(twice.operatorAcceptance, false);
});

test('real telemetry sanitizer rejects coerced run identities before canonical feed persistence', () => {
  for (const runId of [123, true]) {
    assert.throws(
      () => sanitizeSpatialWorkspaceTelemetryV1({ ...latest.evidence, runId }),
      /SPATIAL_TELEMETRY_RUN_ID_INVALID/,
    );
  }
  // Numeric-looking and boolean-looking STRING ids remain legitimate legacy ids.
  for (const runId of ['123', 'true', 'spatial-state-regression']) {
    const packet = sanitizeSpatialWorkspaceTelemetryV1({ ...latest.evidence, runId });
    const projection = projectSpatialWorkspaceTelemetryForConsumersV1(
      canonical('ready', { evidence: packet }),
    );
    assert.equal(projection.available, true);
    assert.equal(projection.state, 'ready');
    assert.equal(projection.runId, runId);
    assert.equal(projection.operatorAcceptance, false);
  }
});

test('consumer retains bounded mean interval and observed view count, not headset timing', () => {
  const evidence = { ...latest.evidence, frame: {
    count: 2697, poseFrames: 2491, missingPoseFrames: 206,
    estimatedFps: 1000 / 44.26, averageFrameMs: 44.26, maxFrameMs: 91,
    maxViewCount: 2,
  } };
  // Synthetic packet with representative software-IWER mean; not the historical
  // intercepted POST body or a physical headset observation.
  const packet = sanitizeSpatialWorkspaceTelemetryV1(evidence);
  const once = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('stale', { evidence: packet }));
  const twice = projectSpatialWorkspaceTelemetryForConsumersV1(once);
  for (const result of [once, twice]) {
    assert.equal(result.available, true);
    assert.equal(result.state, 'stale');
    assert.equal(result.frame.averageFrameMs, 44.26);
    assert.equal(result.frame.maxFrameMs, 91);
    assert.equal(result.frame.maxViewCount, 2);
    assert.equal(result.frame.timingBasis, 'cumulative-app-callback-intervals');
    assert.match(result.summary, /22\.6 estimated app fps/);
    assert.match(buildSpatialWorkspaceTelemetryLandingLinesV1(result)[1], /22\.6 estimated app fps/);
    assert.equal(result.operatorAcceptance, false);
    assert.equal(Object.hasOwn(result.frame, 'headsetFps'), false);
  }
});

test('one callback cannot become a measured interval; legacy omissions are pending', () => {
  const evidence = { ...latest.evidence, frame: {
    count: 1, estimatedFps: 90, averageFrameMs: 1000 / 90, maxFrameMs: 12,
    maxViewCount: 2,
  } };
  const once = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready', { evidence }));
  const twice = projectSpatialWorkspaceTelemetryForConsumersV1(once);
  for (const result of [once, twice]) {
    assert.equal(result.frame.estimatedFps, 0);
    assert.equal(result.frame.averageFrameMs, 0);
    assert.equal(result.frame.maxFrameMs, 0);
    assert.equal(result.frame.maxViewCount, 2);
    assert.match(result.summary, /estimated app fps pending/);
  }
  const old = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready'));
  assert.equal(old.frame.averageFrameMs, 0);
  assert.equal(old.frame.maxViewCount, 0);
  assert.equal(old.frame.estimatedFps, 72);
});

test('consumer re-projection does not trust forged new timing metadata or unbounded values', () => {
  const original = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready'));
  const forged = { ...original, frame: {
    ...original.frame,
    averageFrameMs: 1e9, maxViewCount: 1e9,
    timingBasis: 'physical-headset-fps',
  } };
  const normalized = projectSpatialWorkspaceTelemetryForConsumersV1(forged);
  assert.equal(normalized.frame.averageFrameMs, 1000);
  assert.equal(normalized.frame.maxViewCount, 16);
  assert.equal(normalized.frame.timingBasis, 'cumulative-app-callback-intervals');
  assert.equal(normalized.operatorAcceptance, false);
});

test('consumer rejects nonnumeric timing and view values on both input forms', () => {
  for (const invalid of [true, false, '90', [90], {}, null, undefined, NaN, Infinity, -Infinity]) {
    const frame = { count: 2, estimatedFps: invalid, averageFrameMs: invalid, maxFrameMs: invalid, maxViewCount: invalid };
    const evidence = { ...latest.evidence, frame };
    const once = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready', { evidence }));
    const projected = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready'));
    const fromConsumer = projectSpatialWorkspaceTelemetryForConsumersV1({ ...projected, frame });
    for (const result of [once, fromConsumer, projectSpatialWorkspaceTelemetryForConsumersV1(once), projectSpatialWorkspaceTelemetryForConsumersV1(fromConsumer)]) {
      assert.equal(result.frame.estimatedFps, 0);
      assert.equal(result.frame.averageFrameMs, 0);
      assert.equal(result.frame.maxFrameMs, 0);
      assert.equal(result.frame.maxViewCount, 0);
      assert.match(result.summary, /estimated app fps pending/);
      assert.equal(result.available, true);
      assert.equal(result.operatorAcceptance, false);
    }
  }
});

test('zero, malformed and fractional callback counts cannot establish observed views or timing', () => {
  for (const count of [0, -5, true, '2', [2], 2.9, undefined, null, NaN, Infinity]) {
    const frame = { count, estimatedFps: 90, averageFrameMs: 1000/90, maxFrameMs: 14, maxViewCount: 2 };
    const once = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('ready', { evidence: { ...latest.evidence, frame } }));
    const twice = projectSpatialWorkspaceTelemetryForConsumersV1(once);
    for (const result of [once, twice]) {
      assert.equal(result.frame.count, 0);
      assert.equal(result.frame.estimatedFps, 0);
      assert.equal(result.frame.averageFrameMs, 0);
      assert.equal(result.frame.maxFrameMs, 0);
      assert.equal(result.frame.maxViewCount, 0);
    }
  }
});

test('finite numeric pacing and callback bounds match the production contract and remain idempotent', () => {
  const frame = { count: 1e9, estimatedFps: 99999, averageFrameMs: 1e9, maxFrameMs: 1e9, maxViewCount: 1e9 };
  const evidence = { ...latest.evidence, frame };
  const sanitized = sanitizeSpatialWorkspaceTelemetryV1(evidence).frame;
  const once = projectSpatialWorkspaceTelemetryForConsumersV1(canonical('stale', { evidence }));
  const twice = projectSpatialWorkspaceTelemetryForConsumersV1(once);
  for (const result of [once, twice]) {
    for (const key of ['count','estimatedFps','averageFrameMs','maxFrameMs','maxViewCount']) {
      assert.equal(result.frame[key], sanitized[key], key);
    }
    assert.equal(result.state, 'stale');
    assert.equal(result.operatorAcceptance, false);
  }
  assert.deepEqual(twice.frame, once.frame);
  assert.equal(twice.summary, once.summary);
});
