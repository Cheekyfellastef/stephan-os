import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../apps/vr-research-lab/spatial-workspace-telemetry-feed.js', import.meta.url), 'utf8');
const script = source.slice(source.indexOf('const PANEL_ID'));
const schema = 'test-spatial-feed';
class Node {
  constructor(tag) { this.tag = tag; this.dataset = {}; this.children = []; this.textContent = ''; }
  append(...nodes) { this.children.push(...nodes); }
  appendChild(node) { this.append(node); }
  replaceChildren(...nodes) { this.children = nodes; }
  querySelector(selector) {
    const role = /^\[data-role="([^"]+)"\]$/.exec(selector)?.[1];
    return this.find(n => role ? n.dataset.role === role : n.tag === selector);
  }
  find(predicate) {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const match = child.find(predicate);
      if (match) return match;
    }
    return null;
  }
}

const sample = (state = 'ready', frame = {}) => ({
  schemaVersion: schema, readOnly: true, state,
  latest: { evidence: { device: 'Quest/browser', phase: 'end',
    frame: { count: 300, estimatedFps: 53, averageFrameMs: 18.87, maxFrameMs: 53.1, ...frame },
    input: {}, errorCount: 0, sourceHead: 'abcdef0123456789', runId: 'mock-run', observedAtUtc: '2026-12-22T12:00:00Z',
  } },
});
function harness(initial) {
  let next = initial, refresh;
  const body = new Node('body');
  const document = {
    body, createElement: tag => new Node(tag), querySelector: () => null,
    getElementById: id => body.find(n => n.id === id),
  };
  const context = vm.createContext({
    document, setInterval: fn => { refresh = fn; },
    SPATIAL_WORKSPACE_TELEMETRY_FEED_SCHEMA_V1: schema,
    SPATIAL_WORKSPACE_TELEMETRY_FEED_ROUTE: '/mock',
    requestStephanosBackend: async () => {
      if (next instanceof Error) throw next;
      return { json: next };
    },
  });
  vm.runInContext(script, context);
  const panel = () => document.getElementById('spatial-workspace-telemetry-panel');
  const role = name => panel().find(n => n.dataset.role === name);
  return { role, lines: () => role('metrics').children.map(n => n.textContent),
    update: async feed => { next = feed; await refresh(); } };
}

test('app timing is an estimate; refresh, headset FPS, compositor and CPU/GPU remain unavailable', async () => {
  const mock = harness(sample());
  await mock.update(sample());
  assert.match(mock.role('summary').textContent, /53\.0 estimated app fps/);
  assert.match(mock.lines().join('\n'), /Headset refresh rate and delivered FPS: not measured/);
  assert.match(mock.lines().join('\n'), /Compositor drops and reprojection: not measured/);
  assert.match(mock.lines().join('\n'), /CPU vs GPU bottleneck: unclassified/);
  assert.match(mock.lines().join('\n'), /long frame gap.*not a headset drop count/);
});
test('historical short gaps neither imply smooth headset pacing nor claim current data', async () => {
  const mock = harness(sample('stale', { maxFrameMs: 49.9 }));
  await mock.update(sample('stale', { maxFrameMs: 49.9 }));
  assert.equal(mock.role('state').textContent, 'STALE');
  assert.match(mock.role('summary').textContent, /Historical sample/);
  assert.match(mock.lines().join('\n'), /Historical app pacing: no frame gap of 50 ms or more.*does not rule out headset stutter/);
});
test('zero/missing or too few intervals are not measurements; offline/waiting clear historic provenance', async () => {
  const mock = harness(sample());
  await mock.update(sample('ready', { count: 1 }));
  assert.match(mock.role('summary').textContent, /estimated app fps unavailable/);
  assert.match(mock.lines().join('\n'), /longest not measured; average not measured/);
  await mock.update(sample('ready', { estimatedFps: 0, maxFrameMs: 0, averageFrameMs: null }));
  assert.match(mock.lines().join('\n'), /not enough measured frame intervals/);
  await mock.update(new Error('mock offline'));
  assert.equal(mock.role('state').textContent, 'OFFLINE');
  assert.equal(mock.role('provenance').textContent, '');
  assert.match(mock.lines().join('\n'), /Headset refresh rate and delivered FPS: not measured/);
  await mock.update({ schemaVersion: schema, readOnly: true, state: 'waiting' });
  assert.equal(mock.role('state').textContent, 'WAITING');
  assert.equal(mock.role('provenance').textContent, '');
});
