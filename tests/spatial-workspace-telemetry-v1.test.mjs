import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { ensureSharedWorkspaceLayout } from '../shared/agents/sharedAgentWorkspaceStore.mjs';
import {
  sanitizeSpatialWorkspaceTelemetryV1,
  SPATIAL_WORKSPACE_TELEMETRY_SCHEMA_V1,
  spatialTelemetryHasPhysicalInteractionProof,
  spatialTelemetryHasRuntimeProof,
} from '../shared/vr/spatialWorkspaceTelemetryContractV1.mjs';
import {
  createSpatialWorkspaceTelemetryAttestationV1,
  publishSpatialWorkspaceTelemetry,
  readSpatialWorkspaceTelemetryFeed,
} from '../stephanos-server/services/spatialWorkspaceTelemetryService.js';
import { readVrCapabilityFeed } from '../stephanos-server/services/vrCapabilityFeedService.js';
import { readVrPlaytestFeed } from '../stephanos-server/services/vrPlaytestFeedService.js';

const REPO_ROOT = process.cwd();
const NOW = Date.parse('2026-09-28T18:30:00+01:00');
const OBSERVED = new Date(NOW).toISOString();
const HEAD = 'a'.repeat(40);
const OTHER_HEAD = 'b'.repeat(40);
const ATTESTATION_KEY = 'spatial-telemetry-test-key-0123456789abcdef';

function telemetryPacket(overrides = {}) {
  return {
    schemaVersion: SPATIAL_WORKSPACE_TELEMETRY_SCHEMA_V1,
    runId: 'quest-proof-001',
    phase: 'end',
    sequence: 3,
    observedAtUtc: OBSERVED,
    sourceHead: HEAD,
    rendererSourceHead: HEAD,
    device: 'Quest/browser',
    route: 'Stephanos Spatial Workspace / WebXR',
    room: 'holodeck-starting-chamber',
    durationMs: 120000,
    frame: {
      count: 7200,
      poseFrames: 7188,
      missingPoseFrames: 12,
      trackingLossCount: 1,
      averageFrameMs: 13.9,
      maxFrameMs: 58.4,
      estimatedFps: 71.9,
      maxViewCount: 2,
    },
    input: {
      sourceCountMax: 2,
      handTrackedSourceCountMax: 0,
      inputSourceChangeCount: 1,
      selectCount: 4,
      squeezeCount: 2,
    },
    webxr: {
      immersiveSupported: true,
      referenceSpace: 'local-floor',
    },
    errors: [],
    ...overrides,
  };
}

function attestedTelemetryPacket(overrides = {}) {
  const payload = telemetryPacket(overrides);
  return {
    ...payload,
    attestation: createSpatialWorkspaceTelemetryAttestationV1(payload, ATTESTATION_KEY),
  };
}

test('Spatial telemetry sanitizes bounded aggregate evidence without raw pose data', () => {
  const packet = sanitizeSpatialWorkspaceTelemetryV1(telemetryPacket());
  assert.equal(packet.runId, 'quest-proof-001');
  assert.equal(packet.frame.poseFrames, 7188);
  assert.equal(packet.frame.maxViewCount, 2);
  assert.equal(packet.input.selectCount, 4);
  assert.equal(Object.hasOwn(packet.frame, 'position'), false);
  assert.equal(Object.hasOwn(packet.frame, 'orientation'), false);
  assert.equal(spatialTelemetryHasRuntimeProof(packet), true);
  assert.equal(spatialTelemetryHasPhysicalInteractionProof(packet), true);
});

test('Spatial telemetry publishes to Shared Workspace, Flywheel, VR Lab feed, and Atlas proofs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'stephanos-spatial-telemetry-'));
  try {
    const layout = await ensureSharedWorkspaceLayout({ root, repoRoot: REPO_ROOT });
    assert.equal(layout.ok, true);
    const env = {
      STEPHANOS_SHARED_AGENT_WORKSPACE: root,
      STEPHANOS_SPATIAL_TELEMETRY_HMAC_KEY: ATTESTATION_KEY,
    };

    const result = await publishSpatialWorkspaceTelemetry({
      env,
      repoRoot: REPO_ROOT,
      nowMs: NOW,
      backendSourceHead: HEAD,
      payload: attestedTelemetryPacket(),
    });
    assert.equal(result.ok, true);
    assert.equal(result.proofEligibility.ok, true);
    assert.equal(result.proofEligibility.authenticated, true);
    assert.equal(result.proofEligibility.exactHeadBound, true);
    assert.match(result.eventId, /^spatial-vr-quest-proof-001-end-/);
    assert.ok(result.proofRefs.includes('proofs/vr-capability/spatial-bridge/implementation'));
    assert.ok(result.proofRefs.includes('proofs/vr-capability/spatial-bridge/runtimeProof'));
    assert.ok(result.proofRefs.includes('proofs/vr-capability/embodied-exploration/runtimeProof'));
    assert.ok(result.proofRefs.includes('proofs/vr-capability/physical-interaction/runtimeProof'));
    assert.equal(result.proofRefs.some((ref) => ref.endsWith('/operatorAcceptance')), false);

    const feed = await readSpatialWorkspaceTelemetryFeed({
      env,
      repoRoot: REPO_ROOT,
      nowMs: NOW + 1000,
    });
    assert.equal(feed.state, 'ready');
    assert.equal(feed.latest.evidence.runId, 'quest-proof-001');
    assert.equal(feed.latest.evidence.device, 'Quest/browser');
    assert.equal(feed.latest.evidence.frame.trackingLossCount, 1);
    assert.equal(feed.latest.evidence.input.selectCount, 4);
    assert.equal(feed.latest.learningCandidate, true);

    const atlas = await readVrCapabilityFeed({
      env,
      repoRoot: REPO_ROOT,
      nowMs: NOW + 1000,
    });
    const byId = new Map(atlas.ledger.capabilities.map((entry) => [entry.id, entry]));
    assert.equal(byId.get('spatial-bridge').stages.implementation.status, 'proven');
    assert.equal(byId.get('spatial-bridge').stages.runtimeProof.status, 'proven');
    assert.equal(byId.get('spatial-bridge').stages.operatorAcceptance.status, 'pending');
    assert.equal(byId.get('embodied-exploration').stages.runtimeProof.status, 'proven');
    assert.equal(byId.get('physical-interaction').stages.runtimeProof.status, 'proven');

    const lessons = await readdir(join(root, 'lessons'));
    assert.ok(lessons.some((name) => name.startsWith('vr-spatial-quest-proof-001-quality')));
    const lessonName = lessons.find((name) => name.startsWith('vr-spatial-quest-proof-001-quality'));
    const lesson = JSON.parse(await readFile(join(root, 'lessons', lessonName), 'utf8'));
    assert.equal(lesson.participantId, 'spatial-workspace');
    assert.equal(lesson.engineeringRecord.privacyAndSensitivity, 'INTERNAL_BOUNDED');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Unsigned Spatial telemetry is durable observation only and cannot mint canonical proofs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'stephanos-spatial-observation-'));
  try {
    const layout = await ensureSharedWorkspaceLayout({ root, repoRoot: REPO_ROOT });
    assert.equal(layout.ok, true);
    const env = {
      STEPHANOS_SHARED_AGENT_WORKSPACE: root,
      STEPHANOS_SPATIAL_TELEMETRY_HMAC_KEY: ATTESTATION_KEY,
    };
    const result = await publishSpatialWorkspaceTelemetry({
      env,
      repoRoot: REPO_ROOT,
      nowMs: NOW,
      backendSourceHead: HEAD,
      payload: telemetryPacket(),
    });
    assert.equal(result.ok, true);
    assert.equal(result.reason, 'SPATIAL_WORKSPACE_TELEMETRY_OBSERVATION_PUBLISHED');
    assert.equal(result.proofEligibility.ok, false);
    assert.equal(result.proofEligibility.reason, 'SPATIAL_TELEMETRY_ATTESTATION_REQUIRED');
    assert.deepEqual(result.proofRefs, []);
    assert.equal(result.flywheel, null);
    const feed = await readSpatialWorkspaceTelemetryFeed({ env, repoRoot: REPO_ROOT, nowMs: NOW + 1000 });
    assert.equal(feed.latest.evidence.runId, 'quest-proof-001');
    assert.equal(feed.latest.learningCandidate, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Authenticated telemetry with a stale renderer head remains observation only', async () => {
  const root = await mkdtemp(join(tmpdir(), 'stephanos-spatial-stale-renderer-'));
  try {
    const layout = await ensureSharedWorkspaceLayout({ root, repoRoot: REPO_ROOT });
    assert.equal(layout.ok, true);
    const env = {
      STEPHANOS_SHARED_AGENT_WORKSPACE: root,
      STEPHANOS_SPATIAL_TELEMETRY_HMAC_KEY: ATTESTATION_KEY,
    };
    const result = await publishSpatialWorkspaceTelemetry({
      env,
      repoRoot: REPO_ROOT,
      nowMs: NOW,
      backendSourceHead: HEAD,
      payload: attestedTelemetryPacket({ rendererSourceHead: OTHER_HEAD }),
    });
    assert.equal(result.ok, true);
    assert.equal(result.proofEligibility.ok, false);
    assert.equal(result.proofEligibility.authenticated, true);
    assert.equal(result.proofEligibility.exactHeadBound, false);
    assert.equal(result.proofEligibility.reason, 'SPATIAL_TELEMETRY_RENDERER_HEAD_MISMATCH');
    assert.deepEqual(result.proofRefs, []);
    assert.equal(result.flywheel, null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Spatial runtime proof remains withheld when immersive pose evidence is insufficient', () => {
  const packet = sanitizeSpatialWorkspaceTelemetryV1(telemetryPacket({
    frame: {
      count: 10,
      poseFrames: 2,
      missingPoseFrames: 8,
      trackingLossCount: 1,
      averageFrameMs: 20,
      maxFrameMs: 60,
      estimatedFps: 50,
      maxViewCount: 2,
    },
    input: {
      sourceCountMax: 1,
      handTrackedSourceCountMax: 0,
      inputSourceChangeCount: 0,
      selectCount: 1,
      squeezeCount: 0,
    },
  }));
  assert.equal(spatialTelemetryHasRuntimeProof(packet), false);
  assert.equal(spatialTelemetryHasPhysicalInteractionProof(packet), false);
});


test('Spatial telemetry wiring stays connected across Quest, backend, VR Lab, and Atlas', async () => {
  const [questEntry, baseline, recorder, contract, routes, labHtml, labFeed, atlasClient, appManifest, serviceWorker] = await Promise.all([
    readFile(join(REPO_ROOT, 'apps/spatial-bridge/quest-entry.html'), 'utf8'),
    readFile(join(REPO_ROOT, 'apps/spatial-bridge/holodeck-baseline-v0.mjs'), 'utf8'),
    readFile(join(REPO_ROOT, 'apps/spatial-bridge/spatial-telemetry-client.mjs'), 'utf8'),
    readFile(join(REPO_ROOT, 'shared/vr/spatialWorkspaceTelemetryContractV1.mjs'), 'utf8'),
    readFile(join(REPO_ROOT, 'stephanos-server/routes/shared-workspace.js'), 'utf8'),
    readFile(join(REPO_ROOT, 'apps/vr-research-lab/index.html'), 'utf8'),
    readFile(join(REPO_ROOT, 'apps/vr-research-lab/spatial-workspace-telemetry-feed.js'), 'utf8'),
    readFile(join(REPO_ROOT, 'apps/vr-capability-atlas/atlas-live-capability-feed.mjs'), 'utf8'),
    readFile(join(REPO_ROOT, 'apps/spatial-bridge/app.json'), 'utf8'),
    readFile(join(REPO_ROOT, 'apps/spatial-bridge/service-worker.js'), 'utf8'),
  ]);
  assert.match(questEntry, /spatial-telemetry-client\.mjs/);
  assert.match(questEntry, /telemetry-status/);
  assert.match(questEntry, /createHolodeckEntryLifecycle/);
  assert.match(questEntry, /createTelemetry: createSpatialWorkspaceTelemetryRecorderV1/);
  assert.match(baseline, /run\.telemetry\?\.recordFrame\(frame\)/);
  assert.match(recorder, /SPATIAL_WORKSPACE_TELEMETRY_ROUTE/);
  assert.match(recorder, /rendererSourceHead/);
  assert.match(contract, /rendererSourceHead/);
  assert.match(contract, /\/api\/shared-workspace\/spatial-telemetry/);
  assert.match(contract, /\/api\/shared-workspace\/spatial-telemetry-feed/);
  assert.match(recorder, /inputsourceschange/);
  assert.match(recorder, /selectCount/);
  assert.match(recorder, /squeezeCount/);
  assert.match(routes, /\/spatial-telemetry/);
  assert.match(routes, /\/spatial-telemetry-feed/);
  assert.match(labHtml, /spatial-workspace-telemetry-feed\.js/);
  assert.match(labFeed, /SPATIAL_WORKSPACE_TELEMETRY_FEED_ROUTE/);
  assert.match(atlasClient, /\/api\/shared-workspace\/vr-capability-feed/);
  assert.match(serviceWorker, /spatial-telemetry-client\.mjs/);
  assert.match(serviceWorker, /shared\/runtime\/backendClient\.mjs/);
  assert.match(serviceWorker, /shared\/runtime\/stephanosHomeNode\.mjs/);
  assert.match(serviceWorker, /shared\/vr\/spatialWorkspaceTelemetryContractV1\.mjs/);
  const manifest = JSON.parse(appManifest);
  assert.ok(manifest.capabilities.includes('shared-workspace-vr-telemetry-v1'));
  assert.ok(manifest.capabilities.includes('vr-lab-live-telemetry-feed'));
  assert.ok(manifest.capabilities.includes('vr-atlas-capability-proof-publisher'));
});


test('normal VR playtest planner consumes existing Spatial feed as read-only observation only', async () => {
  const root = await mkdtemp(join(tmpdir(), 'stephanos-spatial-vr-consumer-'));
  try {
    assert.equal((await ensureSharedWorkspaceLayout({ root, repoRoot: REPO_ROOT })).ok, true);
    const env = { STEPHANOS_SHARED_AGENT_WORKSPACE: root, STEPHANOS_SPATIAL_TELEMETRY_HMAC_KEY: ATTESTATION_KEY };
    const agentAt = async (nowMs) => (await readVrPlaytestFeed({ env, repoRoot: REPO_ROOT, nowMs })).intelligence.vrResearchAgent;
    const empty = await agentAt(NOW);
    assert.equal(Object.hasOwn(empty, 'spatialTelemetry'), false);
    const withoutTelemetry = ({ spatialTelemetry, ...rest }) => rest;

    // No attestation on an ordinary browser POST. The existing recorder event
    // is visible diagnostically without claiming proof or changing the proposal.
    const observed = await publishSpatialWorkspaceTelemetry({ env, repoRoot: REPO_ROOT,
      nowMs: NOW, backendSourceHead: HEAD, payload: telemetryPacket({ runId: 'ordinary-browser' }) });
    assert.equal(observed.proofEligibility.ok, false);
    assert.deepEqual(observed.proofRefs, []);
    const normal = await agentAt(NOW + 1000);
    assert.deepEqual(withoutTelemetry(normal), empty);
    assert.equal(normal.spatialTelemetry.runId, 'ordinary-browser');
    assert.equal(normal.spatialTelemetry.sourceHead, HEAD);
    assert.equal(normal.spatialTelemetry.rendererSourceHead, HEAD);
    assert.equal(normal.spatialTelemetry.frame.count, 7200);
    assert.equal(normal.spatialTelemetry.frame.maxViewCount, 2);
    assert.equal(normal.spatialTelemetry.frame.estimatedFps, 71.9);
    assert.equal(normal.spatialTelemetry.frame.timingBasis, 'cumulative-app-callback-intervals');
    assert.equal(normal.spatialTelemetry.state, 'ready');
    assert.equal(normal.spatialTelemetry.operatorAcceptance, false);
    assert.deepEqual(normal.spatialTelemetry.spatialTrust, {
      recordedAttestation: 'observation-only', independentlyReverified: false,
      observationOnlyForConsumer: true, physicalHeadsetTimingMeasured: false, dispatchAuthority: false,
    });
    const stale = await agentAt(NOW + 2 * 60 * 60 * 1000);
    assert.equal(stale.spatialTelemetry.state, 'stale');
    assert.equal(stale.spatialTelemetry.runId, 'ordinary-browser');
    assert.equal(stale.spatialTelemetry.spatialTrust.dispatchAuthority, false);

    const attested = await publishSpatialWorkspaceTelemetry({ env, repoRoot: REPO_ROOT,
      nowMs: NOW + 2000, backendSourceHead: HEAD, payload: attestedTelemetryPacket({
        runId: 'fixture-attested', observedAtUtc: new Date(NOW + 2000).toISOString(),
      }) });
    assert.equal(attested.proofEligibility.ok, true);
    const recorded = await agentAt(NOW + 3000);
    assert.equal(recorded.spatialTelemetry.runId, 'fixture-attested');
    assert.equal(recorded.spatialTelemetry.spatialTrust.recordedAttestation, 'attested-exact-head');
    assert.equal(recorded.spatialTelemetry.spatialTrust.independentlyReverified, false);
    assert.equal(recorded.spatialTelemetry.spatialTrust.dispatchAuthority, false);
    assert.equal(recorded.spatialTelemetry.operatorAcceptance, false);
    assert.deepEqual(withoutTelemetry(recorded), empty);

    // The actual read service receives a corrupted existing event. No valid
    // provenance means the normal agent output cannot advertise a current run.
    const path = join(root, 'events', `${attested.eventId}.json`);
    const event = JSON.parse(await readFile(path, 'utf8'));
    event.spatialEvidence.rendererSourceHead = 'not-a-head';
    await writeFile(path, JSON.stringify(event), 'utf8');
    const malformed = await agentAt(NOW + 4000);
    assert.equal(Object.hasOwn(malformed, 'spatialTelemetry'), false);
    assert.deepEqual(malformed, empty);
  } finally { await rm(root, { recursive: true, force: true }); }
});


test('canonical Spatial subscriber cancellation is fail-closed and leaves existing VR planner available', async () => {
  const root = await mkdtemp(join(tmpdir(), 'stephanos-spatial-abort-consumer-'));
  try {
    assert.equal((await ensureSharedWorkspaceLayout({ root, repoRoot: REPO_ROOT })).ok, true);
    const env = { STEPHANOS_SHARED_AGENT_WORKSPACE: root };
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(readSpatialWorkspaceTelemetryFeed({ env, root, repoRoot: REPO_ROOT, nowMs: NOW,
      signal: controller.signal }), { name: 'AbortError' });
    const before = await readVrPlaytestFeed({ env, root, repoRoot: REPO_ROOT, nowMs: NOW });
    assert.equal(Object.hasOwn(before.intelligence.vrResearchAgent, 'spatialTelemetry'), false);
    // Cancellation must not poison the canonical reader for another subscriber.
    const after = await readSpatialWorkspaceTelemetryFeed({ env, root, repoRoot: REPO_ROOT, nowMs: NOW });
    assert.equal(after.state, 'ready'); assert.equal(after.latest, null);
  } finally { await rm(root, { recursive: true, force: true }); }
});
