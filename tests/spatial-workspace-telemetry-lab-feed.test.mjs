
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { SPATIAL_WORKSPACE_TELEMETRY_FEED_ROUTE, SPATIAL_WORKSPACE_TELEMETRY_FEED_SCHEMA_V1 } from '../shared/vr/spatialWorkspaceTelemetryContractV1.mjs';

class Element {
  constructor(tag) { this.tag = tag; this.dataset = {}; this.children = []; this.textContent = ''; }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.append(child); }
  replaceChildren(...children) { this.children = children; }
  insertBefore(child, before) { this.children.splice(this.children.indexOf(before), 0, child); }
  querySelector(selector) {
    const role = selector.match(/^\[data-role="([^"]+)"\]$/)?.[1];
    for (const child of this.children) {
      if (role ? child.dataset.role === role : child.tag === selector) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }
  byId(id) {
    if (this.id === id) return this;
    for (const child of this.children) {
      const found = child.byId(id);
      if (found) return found;
    }
    return null;
  }
}

const report = (state, evidence = null) => ({
  schemaVersion: SPATIAL_WORKSPACE_TELEMETRY_FEED_SCHEMA_V1, readOnly: true,
  state, latest: evidence ? { evidence } : null,
});

function sample(runId, estimatedFps) {
  return {
    runId, device: 'Quest', phase: 'sample', sourceHead: 'a'.repeat(40),
    observedAtUtc: '2026-12-19T16:00:00Z',
    frame: {
      count: 100, estimatedFps, poseFrames: 98, missingPoseFrames: 2,
      trackingLossCount: 0, maxFrameMs: 16.1, averageFrameMs: 14,
    },
    input: {
      sourceCountMax: 2, handTrackedSourceCountMax: 0, selectCount: 1,
      squeezeCount: 0, inputSourceChangeCount: 0,
    },
  };
}

test('the VR Research Lab entry clears old evidence when waiting or offline and can recover', async (t) => {
  const entry = await readFile(new URL('../apps/vr-research-lab/index.html', import.meta.url), 'utf8');
  const script = entry.match(/<script type="module" src="(\.\/spatial-workspace-telemetry-feed\.js)"><\/script>/)?.[1];
  assert.ok(script, 'the normal lab page loads this module');
  const body = new Element('body');
  const main = new Element('main');
  body.append(main);
  let tick;
  let callCount = 0;
  let mode = report('ready', sample('first-run', 89.5));
  const expected = 'http://127.0.0.1:8787' + SPATIAL_WORKSPACE_TELEMETRY_FEED_ROUTE;
  const prior = new Map();
  function override(key, value) {
    prior.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  t.after(() => {
    for (const [key, descriptor] of prior) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    delete globalThis.__STEPHANOS_SPATIAL_WORKSPACE_TELEMETRY__;
  });
  override('window', { location: { origin: 'http://127.0.0.1:4173' } });
  override('document', {
    body, createElement: (tag) => new Element(tag), querySelector: (selector) => body.querySelector(selector),
    getElementById: (id) => body.byId(id),
  });
  override('setInterval', (fn, delay) => { assert.equal(delay, 15_000); tick = fn; return 1; });
  override('fetch', async (url) => {
    assert.equal(url, expected);
    callCount++;
    if (mode instanceof Error) throw mode;
    return new Response(JSON.stringify(mode), { headers: { 'Content-Type': 'application/json' } });
  });
  await import(new URL(script, new URL('../apps/vr-research-lab/index.html', import.meta.url)));
  await new Promise(setImmediate);
  const panel = body.byId('spatial-workspace-telemetry-panel');
  const node = (role) => panel.querySelector('[data-role="' + role + '"]');
  const show = (summaryRegex, badge, provenanceRegex) => {
    assert.equal(node('state').textContent, badge);
    assert.match(node('summary').textContent, summaryRegex);
    assert.match(node('provenance').textContent, provenanceRegex);
  };
  const metricLines = () => node('metrics').children.map((child) => child.textContent);
  const evidenceLimits = [
    'Headset refresh rate and delivered FPS: not measured by this feed.',
    'Compositor drops and reprojection: not measured by this feed.',
    'CPU vs GPU bottleneck: unclassified (no matched CPU and GPU timings).',
  ];
  const assertSampleMetrics = ({ historical = false } = {}) => {
    const lines = metricLines();
    assert.equal(lines.length, 9);
    assert.equal(lines[1], 'App frame intervals: longest 16.10 ms; average 14.00 ms.');
    assert.match(lines[2], historical
      ? /^Historical app pacing: no frame gap of 50 ms or more.*does not rule out headset stutter/
      : /^App pacing: no frame gap of 50 ms or more.*does not rule out headset stutter/);
    assert.deepEqual(lines.slice(3, 6), evidenceLimits);
    assert.match(lines[0], /Pose frames: 98; missing pose: 2/);
    assert.match(lines[6], /XR input sources: 2/);
    assert.match(lines[7], /Select events: 1/);
    assert.match(lines[8], /Bounded runtime errors: 0/);
  };

  show(/89\.5.*estimated app fps/i, 'READY', /first-run/);
  assertSampleMetrics();

  mode = report('ready');
  await tick();
  show(/waiting for a quest/i, 'WAITING', /^$/);
  assert.equal(panel.dataset.spatialTelemetry, 'waiting');
  assert.deepEqual(metricLines(), ['No immersive telemetry yet.', ...evidenceLimits]);

  mode = report('stale', sample('historical-run', 72));
  await tick();
  show(/historical.*72\.0.*estimated app fps/i, 'STALE', /historical-run/);
  assertSampleMetrics({ historical: true });

  mode = new Error('offline fixture');
  await tick();
  show(/telemetry unavailable/i, 'OFFLINE', /^$/);
  assert.equal(panel.dataset.spatialTelemetry, 'unavailable');
  assert.deepEqual(metricLines(), ['No immersive telemetry yet.', ...evidenceLimits]);
  assert.equal(globalThis.__STEPHANOS_SPATIAL_WORKSPACE_TELEMETRY__, undefined);

  mode = report('ready', sample('recovery-run', 85));
  await tick();
  show(/85\.0.*estimated app fps/i, 'READY', /recovery-run/);
  assertSampleMetrics();
  assert.doesNotMatch(node('provenance').textContent, /first-run|historical-run/);
  assert.equal(callCount, 5);
});
