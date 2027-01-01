import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { buildStarfieldVrProjectPerformanceLoop } from './starfield-vr-project-performance-loop.mjs';
import { buildStarfieldVrPerformanceRecommendations } from './starfield-vr-performance-recommendations.mjs';

const repoRoot = new URL('..', import.meta.url).pathname;
const identity = {
  status: 'VERIFIED_PROVIDER',
  provider: 'mutar-openxr',
  profileSha256: 'abc',
  launchSessionId: 'launch-1',
  sourceHead: '1'.repeat(40),
  telemetrySessionId: 'starfield-vr-performance-test',
};

test('project performance loop pulls MutaR, Air Link, quad-view, RDR2/Cyberpunk and Skyrim guidance into one packet', async () => {
  const loop = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot,
    runIdentity: identity,
    diagnosis: { focus: 'VRAM_PRESSURE', signals: ['vram-pressure-high'] },
    metrics: { avgGpuUtilPct: 85, maxGpuMemoryPct: 98, avgSystemCpuPct: 50, minGameDriveFreePct: 20 },
  });
  assert.equal(loop.generatedFromProject, true);
  assert.equal(loop.runIdentity.provider, 'mutar-openxr');
  assert.ok(loop.telemetryRequirements.some((item) => item.id === 'application-frame-time'));
  assert.ok(loop.telemetryRequirements.some((item) => item.id === 'air-link-latency-chain'));
  assert.ok(loop.candidateTechniques.some((item) => item.id === 'mutar-openxr-resolution-scaling'));
  assert.ok(loop.candidateTechniques.some((item) => item.id === 'quad-view-foveation-compatibility'));
  assert.ok(loop.candidateTechniques.some((item) => item.id === 'rdr2-layer-cost-isolation'));
  assert.ok(loop.candidateTechniques.some((item) => item.id === 'cyberpunk-stage-instrumentation'));
  assert.ok(loop.candidateTechniques.some((item) => item.id === 'skyrim-vr-quality-guardrail'));
  assert.equal(loop.benchmarkProtocol.oneChangeAtATime, true);
  assert.equal(loop.benchmarkProtocol.rollbackRequired, true);
  assert.equal(loop.authority.automaticRuntimeMutation, false);
});

test('missing project-required frame timing becomes the next loop action', async () => {
  const loop = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot,
    runIdentity: identity,
    diagnosis: { focus: 'FRAME_TIME_PROOF', signals: ['frame-time-source-not-yet-captured'] },
    metrics: { avgGpuUtilPct: 70, maxGpuMemoryPct: 80 },
  });
  assert.equal(loop.nextExperiment.id, 'close-frame-timing-telemetry-gap');
  assert.ok(loop.telemetryGapCount > 0);
});

test('unverified provider identity blocks tuning before project experiments', async () => {
  const loop = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot,
    runIdentity: { status: 'UNKNOWN_PROVIDER', provider: 'UNKNOWN' },
    diagnosis: { focus: 'VRAM_PRESSURE', signals: ['vram-pressure-high'] },
    metrics: { avgGpuUtilPct: 99, maxGpuMemoryPct: 99 },
  });
  assert.equal(loop.nextExperiment.id, 'prove-run-provider-identity');
  assert.equal(loop.loopState, 'UNKNOWN_PROVIDER');
});

test('telemetry reporter publishes the project loop into shared workspace', async () => {
  const report = await readFile(new URL('./report-starfield-vr-telemetry.mjs', import.meta.url), 'utf8');
  assert.match(report, /buildStarfieldVrProjectPerformanceLoop/);
  assert.match(report, /projectPerformanceLoop/);
  assert.match(report, /loop-current\.json/);
  assert.match(report, /projectTelemetryGapCount/);
  assert.match(report, /projectNextExperiment/);
});

test('observed system CPU pressure requests canonical Starfield CPU samples when the session pair is incomplete', async () => {
  const loop = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot,
    runIdentity: identity,
    diagnosis: { focus: 'CPU_LOAD', signals: ['system-cpu-load-high'] },
    metrics: { avgSystemCpuPct: 100, avgStarfieldCpuPct: 36.7, avgGpuUtilPct: 28.8 },
  });
  assert.equal(loop.nextExperiment.id, 'capture-canonical-starfield-cpu-attribution');
  assert.match(loop.nextExperiment.rationale, /canonical sample count/i);
  assert.ok(loop.missingTelemetry.some((entry) => entry.id === 'starfield-cpu-attribution'));
  assert.equal(loop.authority.automaticRuntimeMutation, false);
});

test('canonical Starfield and system CPU evidence chooses safe coarse isolation before graphics tuning', async () => {
  const loop = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot,
    runIdentity: identity,
    diagnosis: { focus: 'CPU_LOAD', signals: ['system-cpu-load-high'] },
    metrics: {
      sampleCount: 4, avgSystemCpuPct: 100, avgStarfieldCpuPct: 36.7,
      avgApplicationFrameTimeMs: 44.9, p95ApplicationFrameTimeMs: 52.0,
      avgDeliveredCadenceHz: 71.6, headsetRefreshRateHz: 72,
      avgGpuUtilPct: 28.8, maxGpuMemoryPct: 40,
    },
  });
  assert.equal(loop.nextExperiment.id, 'starfield-cpu-stage-isolation');
  const requirement = loop.telemetryRequirements.find((entry) => entry.id === 'starfield-cpu-attribution');
  assert.equal(requirement.available, true);
  assert.deepEqual(requirement.metricKeys, ['sampleCount', 'avgSystemCpuPct', 'avgStarfieldCpuPct']);
  assert.match(loop.nextExperiment.rationale, /unattributed remainder/i);
  assert.equal(loop.nextExperiment.authority.automaticMutation, false);
});

test('motion and stereo skew prioritise AER isolation without silently enabling the experimental DLL', async () => {
  const loop = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot,
    runIdentity: identity,
    diagnosis: { focus: 'RENDERING_OR_STEREO', signals: ['stereo-eye-timing-skew-observed'] },
    metrics: {
      avgApplicationFrameTimeMs: 15, p95ApplicationFrameTimeMs: 18, avgDeliveredCadenceHz: 72, headsetRefreshRateHz: 72,
      avgGpuUtilPct: 40, maxGpuMemoryPct: 42,
    },
  });
  assert.equal(loop.nextExperiment.id, 'starfield-aer-motion-isolation');
  assert.equal(loop.nextExperiment.authority.automaticMutation, false);
  assert.equal(loop.nextExperiment.authority.rollbackRequired, true);
  assert.equal(loop.authority.operatorAcceptancePreserved, true);
});

test('pose-latency focus alone cannot masquerade as evidence of AER stereo faults', async () => {
  const loop = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot,
    runIdentity: identity,
    diagnosis: { focus: 'RENDERING_OR_STEREO', signals: ['pose-age-high'] },
    metrics: {
      avgApplicationFrameTimeMs: 15, p95ApplicationFrameTimeMs: 18, avgDeliveredCadenceHz: 72, headsetRefreshRateHz: 72,
      avgGpuUtilPct: 40, maxGpuMemoryPct: 42,
    },
  });
  assert.notEqual(loop.nextExperiment.id, 'starfield-aer-motion-isolation');
  assert.equal(loop.candidateTechniques.some((item) => item.id === 'starfield-aer-motion-isolation'), false);
  assert.equal(loop.authority.automaticRuntimeMutation, false);
});

test('CPU stage isolation requires the canonical measured session count and finite Starfield/system percentages', async () => {
  const producer = await readFile(new URL('./windows/read-starfield-vr-performance-diagnosis.ps1', import.meta.url), 'utf8');
  for (const key of ['sampleCount', 'avgSystemCpuPct', 'avgStarfieldCpuPct']) {
    assert.match(producer, new RegExp('\\b' + key + '\\s*='));
  }
  for (const unproduced of ['maxStarfieldBusiestThreadCpuPct', 'avgChatGptCpuPct', 'avgMetaVrCpuPct']) {
    assert.doesNotMatch(producer, new RegExp('\\b' + unproduced + '\\s*='));
  }

  const base = {
    sampleCount: 4, avgSystemCpuPct: 100, avgStarfieldCpuPct: 36.7,
    avgApplicationFrameTimeMs: 44.9, p95ApplicationFrameTimeMs: 52.0,
    avgDeliveredCadenceHz: 71.6, headsetRefreshRateHz: 72,
  };
  const missingOrInvalid = [
    { sampleCount: 0 },
    { sampleCount: -1 },
    { sampleCount: '4' },
    { avgSystemCpuPct: undefined },
    { avgSystemCpuPct: Number.NaN },
    { avgStarfieldCpuPct: undefined },
    { avgStarfieldCpuPct: -1 },
    { avgStarfieldCpuPct: '36.7' },
  ];
  for (const caseFields of missingOrInvalid) {
    const loop = await buildStarfieldVrProjectPerformanceLoop({
      repoRoot, runIdentity: identity,
      diagnosis: { focus: 'CPU_LOAD', signals: ['system-cpu-load-high'] },
      metrics: { ...base, ...caseFields },
    });
    assert.equal(loop.nextExperiment.id, 'capture-canonical-starfield-cpu-attribution');
    assert.equal(loop.telemetryRequirements.find((item) => item.id === 'starfield-cpu-attribution').available, false);
    assert.equal(loop.authority.automaticRuntimeMutation, false);
  }
  const measured = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot, runIdentity: identity,
    diagnosis: { focus: 'CPU_LOAD', signals: ['system-cpu-load-high'] },
    metrics: base,
  });
  assert.equal(measured.nextExperiment.id, 'starfield-cpu-stage-isolation');
  assert.equal(measured.telemetryRequirements.find((item) => item.id === 'starfield-cpu-attribution').available, true);
});


test('resource-pressure availability requires complete measured percent evidence', async () => {
  const complete = {
    avgGpuUtilPct: 48,
    maxGpuMemoryPct: 61,
    avgSystemCpuPct: 72,
    minGameDriveFreePct: 16,
  };
  const cases = [
    { avgGpuUtilPct: 48, maxGpuMemoryPct: 61 },
    { ...complete, avgSystemCpuPct: undefined },
    { ...complete, minGameDriveFreePct: null },
    { ...complete, avgSystemCpuPct: '72' },
    { ...complete, maxGpuMemoryPct: Infinity },
    { ...complete, minGameDriveFreePct: -2 },
  ];
  const project = async (metrics) => buildStarfieldVrProjectPerformanceLoop({
    repoRoot,
    runIdentity: identity,
    diagnosis: { focus: 'VRAM_PRESSURE', signals: ['vram-pressure-high'] },
    metrics,
  });
  for (const metrics of cases) {
    const loop = await project(metrics);
    const required = loop.telemetryRequirements.find((item) => item.id === 'resource-pressure');
    assert.equal(required.available, false);
    assert.ok(loop.missingTelemetry.some((item) => item.id === 'resource-pressure'));
    assert.equal(loop.authority.automaticRuntimeMutation, false);
  }
  const valid = await project(complete);
  assert.equal(valid.telemetryRequirements.find((item) => item.id === 'resource-pressure').available, true);
});


test('numeric telemetry requirements reject placeholders instead of claiming measured input', async () => {
  const measured = {
    avgApplicationFrameTimeMs: 15,
    p95ApplicationFrameTimeMs: 18,
    avgDeliveredCadenceHz: 72,
    headsetRefreshRateHz: 72,
    droppedFrames: 0,
    reprojectionState: 'REPROJECTING',
    avgEncodeLatencyMs: 5,
    avgNetworkLatencyMs: 20,
    avgDecodeLatencyMs: 8,
    avgAirLinkBitrateMbps: 80,
    maxPacketLossPct: 0,
    maxJitterMs: 0,
    renderScalePct: 100,
  };
  const project = async (metrics) => buildStarfieldVrProjectPerformanceLoop({
    repoRoot,
    runIdentity: identity,
    diagnosis: { focus: 'FRAME_TIME_PROOF', signals: [] },
    metrics,
  });
  const valid = await project(measured);
  const expectedPresent = [
    'application-frame-time-sampled-diagnostic', 'delivered-cadence', 'headset-refresh',
    'dropped-frames-reprojection-reported-diagnostic', 'air-link-latency-chain',
    'air-link-network-quality', 'render-resolution',
  ];
  for (const id of expectedPresent) {
    assert.equal(valid.telemetryRequirements.find((entry) => entry.id === id).available, true, id);
  }
  const malformed = [
    ['application-frame-time-sampled-diagnostic', 'avgApplicationFrameTimeMs', '15'],
    ['application-frame-time-sampled-diagnostic', 'avgApplicationFrameTimeMs', 0],
    ['delivered-cadence', 'avgDeliveredCadenceHz', Number.NaN],
    ['headset-refresh', 'headsetRefreshRateHz', Infinity],
    ['dropped-frames-reprojection-reported-diagnostic', 'droppedFrames', -1],
    ['air-link-latency-chain', 'avgNetworkLatencyMs', -1],
    ['air-link-network-quality', 'maxPacketLossPct', 101],
    ['render-resolution', 'renderScalePct', '100'],
  ];
  for (const [requirementId, metric, invalid] of malformed) {
    const loop = await project({ ...measured, [metric]: invalid });
    assert.equal(
      loop.telemetryRequirements.find((entry) => entry.id === requirementId).available,
      false,
      requirementId + ':' + metric,
    );
    assert.ok(loop.missingTelemetry.some((entry) => entry.id === requirementId));
    assert.equal(loop.authority.automaticRuntimeMutation, false);
  }
});


test('Air Link qualification uses fields emitted by the canonical session diagnosis, not raw CSV aliases', async () => {
  const producer = await readFile(new URL('./windows/read-starfield-vr-performance-diagnosis.ps1', import.meta.url), 'utf8');
  const canonicalKeys = [
    'avgEncodeLatencyMs', 'avgNetworkLatencyMs', 'avgDecodeLatencyMs',
    'avgAirLinkBitrateMbps', 'maxPacketLossPct', 'maxJitterMs',
  ];
  for (const key of canonicalKeys) {
    assert.match(producer, new RegExp('\\b' + key + '\\s*='), 'real diagnosis emits ' + key);
  }
  const actualSessionMetrics = {
    avgEncodeLatencyMs: 5, avgNetworkLatencyMs: 20, avgDecodeLatencyMs: 8,
    avgAirLinkBitrateMbps: 80, maxPacketLossPct: 0, maxJitterMs: 0,
  };
  const project = (metrics) => buildStarfieldVrProjectPerformanceLoop({
    repoRoot, runIdentity: identity,
    diagnosis: { focus: 'FRAME_TIME_PROOF', signals: [] }, metrics,
  });
  const real = await project(actualSessionMetrics);
  assert.equal(real.telemetryRequirements.find((item) => item.id === 'air-link-latency-chain').available, true);
  assert.equal(real.telemetryRequirements.find((item) => item.id === 'air-link-network-quality').available, true);
  const rawOnly = await project({
    encodeLatencyMs: 5, networkLatencyMs: 20, decodeLatencyMs: 8,
    airLinkBitrateMbps: 80, packetLossPct: 0, jitterMs: 0,
  });
  for (const id of ['air-link-latency-chain', 'air-link-network-quality']) {
    assert.equal(rawOnly.telemetryRequirements.find((item) => item.id === id).available, false);
  }
  const malformed = await project({ ...actualSessionMetrics, maxPacketLossPct: 101 });
  assert.equal(malformed.telemetryRequirements.find((item) => item.id === 'air-link-network-quality').available, false);
  assert.equal(malformed.authority.automaticRuntimeMutation, false);
});

test('reprojection readiness distinguishes measured activity from ambiguous NONE_OBSERVED', async () => {
  const producer = await readFile(
    new URL('./windows/starfield-vr-runtime-metrics-producer.ps1', import.meta.url), 'utf8',
  );
  assert.match(producer, /reprojectionState = if \(\$null -ne \$reprojections/);
  const project = (metrics) => buildStarfieldVrProjectPerformanceLoop({
    repoRoot, runIdentity: identity,
    diagnosis: { focus: 'RENDERING_OR_STEREO', signals: [] }, metrics,
  });
  for (const [reprojectionState, reprojectionObservedSampleCount, expected] of [
    ['REPROJECTING', undefined, true],
    ['NONE_OBSERVED', undefined, false],
    ['NONE_OBSERVED', 0, false],
    ['NONE_OBSERVED', 3, true],
    ['UNKNOWN', 3, false],
    ['OFF', 3, false],
    ['REPROJECTING ', 3, false],
    ['', 3, false],
  ]) {
    const loop = await project({
      droppedFrames: 0, reprojectionState, reprojectionObservedSampleCount,
    });
    const requirement = loop.telemetryRequirements.find((entry) => entry.id === 'dropped-frames-reprojection-reported-diagnostic');
    assert.equal(requirement.available, expected, String(reprojectionState));
    assert.equal(loop.authority.automaticRuntimeMutation, false);
    if (!expected) assert.ok(loop.missingTelemetry.some((entry) => entry.id === requirement.id));
  }
});

test('sampled application timing diagnostics require numeric average and p95 from the canonical diagnosis', async () => {
  const producer = await readFile(new URL('./windows/read-starfield-vr-performance-diagnosis.ps1', import.meta.url), 'utf8');
  assert.match(producer, /p95ApplicationFrameTimeMs\s*=/);
  const base = {
    avgApplicationFrameTimeMs: 15, p95ApplicationFrameTimeMs: 18,
    avgDeliveredCadenceHz: 72, headsetRefreshRateHz: 72,
  };
  const project = (metrics) => buildStarfieldVrProjectPerformanceLoop({
    repoRoot, runIdentity: identity,
    diagnosis: { focus: 'FRAME_TIME_PROOF', signals: [] },
    metrics,
  });
  for (const invalid of [undefined, null, 0, '18', NaN, Infinity]) {
    const loop = await project({ ...base, p95ApplicationFrameTimeMs: invalid });
    assert.equal(loop.telemetryRequirements.find((entry) => entry.id === 'application-frame-time-sampled-diagnostic').available, false);
    assert.equal(loop.nextExperiment.id, 'close-frame-timing-telemetry-gap');
    assert.equal(loop.authority.automaticRuntimeMutation, false);
  }
  const measured = await project(base);
  assert.equal(measured.telemetryRequirements.find((entry) => entry.id === 'application-frame-time-sampled-diagnostic').available, true);
});

test('long-session drift stays unavailable until the canonical diagnosis producer owns its fields', async () => {
  const producer = await readFile(new URL('./windows/read-starfield-vr-performance-diagnosis.ps1', import.meta.url), 'utf8');
  assert.doesNotMatch(producer, /runtimeSeconds\s*=/);
  assert.doesNotMatch(producer, /longSessionDriftVerdict\s*=/);

  const project = (metrics) => buildStarfieldVrProjectPerformanceLoop({
    repoRoot, runIdentity: identity, diagnosis: { focus: 'FRAME_TIME_PROOF', signals: [] }, metrics,
  });
  const callerInputs = [
    {},
    { runtimeSeconds: 1800 },
    { longSessionDriftVerdict: 'STABLE' },
    { runtimeSeconds: 0, longSessionDriftVerdict: 'STABLE' },
    { runtimeSeconds: -1, longSessionDriftVerdict: 'STABLE' },
    { runtimeSeconds: '1800', longSessionDriftVerdict: 'STABLE' },
    { runtimeSeconds: Number.NaN, longSessionDriftVerdict: 'STABLE' },
    { runtimeSeconds: Number.POSITIVE_INFINITY, longSessionDriftVerdict: 'STABLE' },
    { runtimeSeconds: 1800, longSessionDriftVerdict: 'UNKNOWN' },
    { runtimeSeconds: 1800, longSessionDriftVerdict: 'UNAVAILABLE' },
    { runtimeSeconds: 1800, longSessionDriftVerdict: 'PENDING' },
    { runtimeSeconds: 1800, longSessionDriftVerdict: {} },
    { runtimeSeconds: 1800, longSessionDriftVerdict: 'STABLE' },
  ];
  for (const metrics of callerInputs) {
    const loop = await project(metrics);
    const entry = loop.telemetryRequirements.find((item) => item.id === 'long-session-drift');
    assert.equal(entry.available, false, JSON.stringify(metrics));
    assert.ok(loop.missingTelemetry.some((item) => item.id === 'long-session-drift'));
    assert.equal(loop.authority.automaticRuntimeMutation, false);
  }
});

test('measured low game-drive capacity takes canonical advisory storage priority over generic VR techniques', async () => {
  const diagnosis = { focus: 'STORAGE_PRESSURE', signals: ['drive-space-pressure-high'] };
  const recommendationPlan = await buildStarfieldVrPerformanceRecommendations({
    repoRoot, diagnosis, runIdentity: identity,
  });
  assert.equal(recommendationPlan.nextExperiment?.id, 'storage-pressure-first');
  const metrics = {
    minGameDriveFreePct: 6,
    avgApplicationFrameTimeMs: 15,
    p95ApplicationFrameTimeMs: 18,
    avgDeliveredCadenceHz: 72,
    headsetRefreshRateHz: 72,
  };
  const loop = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot, runIdentity: identity, diagnosis, metrics, recommendationPlan,
  });
  assert.equal(loop.nextExperiment.id, 'storage-pressure-first');
  assert.equal(loop.nextExperiment.authority.advisoryOnly, true);
  assert.equal(loop.nextExperiment.authority.automaticMutation, false);
  assert.equal(loop.authority.automaticRuntimeMutation, false);
  assert.equal(loop.authority.operatorAcceptancePreserved, true);
});

test('storage-priority advice refuses unknown measurements, foreign providers and expanded runtime authority', async () => {
  const diagnosis = { focus: 'STORAGE_PRESSURE', signals: ['drive-space-pressure-high'] };
  const plan = await buildStarfieldVrPerformanceRecommendations({
    repoRoot, diagnosis, runIdentity: identity,
  });
  assert.equal(plan.nextExperiment?.id, 'storage-pressure-first');
  const metrics = {
    minGameDriveFreePct: 6,
    avgApplicationFrameTimeMs: 15,
    p95ApplicationFrameTimeMs: 18,
    avgDeliveredCadenceHz: 72,
    headsetRefreshRateHz: 72,
  };
  const cases = [
    { metrics: { ...metrics, minGameDriveFreePct: undefined }, plan },
    { metrics: { ...metrics, minGameDriveFreePct: '6' }, plan },
    { metrics: { ...metrics, minGameDriveFreePct: 94 }, plan },
    { metrics, plan: { ...plan, currentProvider: 'vorpx' } },
    { metrics, plan: { ...plan, diagnosisFocus: 'CPU_LOAD' } },
    { metrics, plan: { ...plan, boundaries: { ...plan.boundaries, automaticRuntimeMutation: true } } },
    { metrics, plan: { ...plan, nextExperiment: { ...plan.nextExperiment,
      authority: { ...plan.nextExperiment.authority, launchesGame: true } } } },
    { metrics, plan: { ...plan, nextExperiment: { ...plan.nextExperiment,
      id: 'untrusted-experiment' } } },
  ];
  for (const [index, item] of cases.entries()) {
    const loop = await buildStarfieldVrProjectPerformanceLoop({
      repoRoot, runIdentity: identity, diagnosis, metrics: item.metrics,
      recommendationPlan: item.plan,
    });
    assert.notEqual(loop.nextExperiment.id, 'storage-pressure-first', 'case ' + index);
    assert.equal(loop.authority.automaticRuntimeMutation, false);
  }
  const noSource = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot, runIdentity: identity, metrics, recommendationPlan: plan,
    diagnosis: { focus: 'STORAGE_PRESSURE', signals: [] },
  });
  assert.notEqual(noSource.nextExperiment.id, 'storage-pressure-first');
  const cpuFirst = await buildStarfieldVrProjectPerformanceLoop({
    repoRoot, runIdentity: identity, metrics, recommendationPlan: plan,
    diagnosis: { focus: 'STORAGE_PRESSURE',
      signals: ['drive-space-pressure-high', 'system-cpu-load-high'] },
  });
  assert.equal(cpuFirst.nextExperiment.id, 'capture-canonical-starfield-cpu-attribution');
});

test('legacy medians and ambiguous counters never certify individual frame percentiles or session drops',async()=>{
 const metrics={avgApplicationFrameTimeMs:10,p95ApplicationFrameTimeMs:10,p99ApplicationFrameTimeMs:15,
  avgDeliveredCadenceHz:90,headsetRefreshRateHz:90,droppedFrames:0,
  reprojectionState:'NONE_OBSERVED',reprojectionObservedSampleCount:1,
  rawFrameTimeDistribution:'PROVED',droppedFrameCounterScope:'SESSION_TOTAL'};
 const loop=await buildStarfieldVrProjectPerformanceLoop({repoRoot,runIdentity:identity,metrics});
 const get=id=>loop.telemetryRequirements.find(x=>x.id===id);
 assert.equal(get('application-frame-time').available,false);
 assert.equal(get('application-frame-time-sampled-diagnostic').available,true);
 assert.deepEqual(get('application-frame-time-sampled-diagnostic').observation,{scope:'LEGACY_INTERVAL_MEDIAN_SUMMARY',averageOfSampledIntervalMediansMs:10,p95OfSampledIntervalMediansMs:10,p99OfSampledIntervalMediansMs:15,perFrameDistributionProven:false});
 assert.equal(get('dropped-frames-reprojection').available,false);
 assert.equal(get('dropped-frames-reprojection-reported-diagnostic').available,true);
 assert.deepEqual(get('dropped-frames-reprojection-reported-diagnostic').observation,{counterScope:'UNKNOWN_INTERVAL_OR_CUMULATIVE',reportedLostPresentedCounter:0,reprojectionState:'NONE_OBSERVED',sessionDroppedFrameTotal:null});
 assert.ok(loop.missingTelemetry.some(x=>x.id==='application-frame-time'));
 assert.ok(loop.missingTelemetry.some(x=>x.id==='dropped-frames-reprojection'));
 assert.notEqual(loop.nextExperiment.id,'close-frame-timing-telemetry-gap');
 assert.equal(loop.authority.automaticGraphicsMutation,false);
 assert.equal(loop.authority.automaticRuntimeMutation,false);
});

test('missing or malformed observations stay null and do not manufacture counts',async()=>{
 const loop=await buildStarfieldVrProjectPerformanceLoop({repoRoot,runIdentity:identity,metrics:{avgApplicationFrameTimeMs:'10',p95ApplicationFrameTimeMs:NaN,p99ApplicationFrameTimeMs:Infinity,droppedFrames:0.5,reprojectionState:'NONE_OBSERVED'}});
 const get=id=>loop.telemetryRequirements.find(x=>x.id===id);
 assert.equal(get('application-frame-time-sampled-diagnostic').available,false);
 assert.deepEqual(get('application-frame-time-sampled-diagnostic').observation,{scope:'LEGACY_INTERVAL_MEDIAN_SUMMARY',averageOfSampledIntervalMediansMs:null,p95OfSampledIntervalMediansMs:null,p99OfSampledIntervalMediansMs:null,perFrameDistributionProven:false});
 assert.deepEqual(get('dropped-frames-reprojection-reported-diagnostic').observation,{counterScope:'UNKNOWN_INTERVAL_OR_CUMULATIVE',reportedLostPresentedCounter:null,reprojectionState:null,sessionDroppedFrameTotal:null});
 assert.equal(loop.nextExperiment.id,'close-frame-timing-telemetry-gap');
});

test('explicit Meta window successor uses only exact scoped window medians and never certifies raw frames',async()=>{
 const legacy={avgApplicationFrameTimeMs:99,p95ApplicationFrameTimeMs:100,p99ApplicationFrameTimeMs:101,
   frameTimeTelemetryAvailable:true,avgDeliveredCadenceHz:90,headsetRefreshRateHz:90};
 const successor={...legacy,frameTimeTelemetryAvailable:false,
   metaRenderWindowTimingBasis:'META_XRS_WINDOW_MEDIANS_NOT_POOLED_FRAMES',metaRenderWindowCount:12,
   avgMetaRenderWindowMedianMs:8.5,p95MetaRenderWindowMedianMs:9};
 const project=metrics=>buildStarfieldVrProjectPerformanceLoop({repoRoot,runIdentity:identity,metrics});
 const get=(loop,id)=>loop.telemetryRequirements.find(x=>x.id===id);
 const exact=await project(successor);
 assert.equal(get(exact,'application-frame-time').available,false);
 const diagnostic=get(exact,'application-frame-time-sampled-diagnostic');
 assert.equal(diagnostic.available,true);
 assert.deepEqual(diagnostic.observation,{scope:'META_XRS_WINDOW_MEDIANS_NOT_POOLED_FRAMES',averageOfSampledIntervalMediansMs:8.5,p95OfSampledIntervalMediansMs:9,p99OfSampledIntervalMediansMs:null,perFrameDistributionProven:false,observedWindowCount:12});
 assert.notEqual(exact.nextExperiment.id,'close-frame-timing-telemetry-gap');
 for(const patch of [{metaRenderWindowTimingBasis:null},{metaRenderWindowTimingBasis:'meta_xrs_window_medians_not_pooled_frames'},{metaRenderWindowCount:0},{metaRenderWindowCount:1.5},{metaRenderWindowCount:'12'},{metaRenderWindowCount:10000001},{avgMetaRenderWindowMedianMs:'8.5'},{p95MetaRenderWindowMedianMs:0},{p95MetaRenderWindowMedianMs:Infinity},{p95MetaRenderWindowMedianMs:60001}]){
  const loop=await project({...successor,...patch,frameTimeTelemetryAvailable:true});
  assert.equal(get(loop,'application-frame-time').available,false);
  const d=get(loop,'application-frame-time-sampled-diagnostic');assert.equal(d.available,false);
  assert.notEqual(d.observation.averageOfSampledIntervalMediansMs,99);
  assert.notEqual(d.observation.p95OfSampledIntervalMediansMs,100);
  assert.equal(d.observation.p99OfSampledIntervalMediansMs,null);
  assert.equal(loop.nextExperiment.id,'close-frame-timing-telemetry-gap');
 }
 const partial=await project({...legacy,metaRenderWindowCount:null});
 assert.equal(get(partial,'application-frame-time-sampled-diagnostic').observation.scope,'EXPLICIT_META_WINDOW_SCOPE_UNPROVEN');
 assert.equal(get(partial,'application-frame-time-sampled-diagnostic').available,false);
 assert.equal(get(await project({...legacy,frameTimeTelemetryAvailable:false}),'application-frame-time-sampled-diagnostic').available,false);
 let reads=0;const accessor={...successor};
 Object.defineProperty(accessor,'metaRenderWindowTimingBasis',{enumerable:true,get(){reads++;return 'META_XRS_WINDOW_MEDIANS_NOT_POOLED_FRAMES'}});
 const invalid=await project(accessor);assert.equal(get(invalid,'application-frame-time-sampled-diagnostic').available,false);assert.equal(reads,0);
 assert.equal(exact.authority.automaticRuntimeMutation,false);
});
