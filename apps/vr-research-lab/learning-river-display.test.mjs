import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('./visual-knowledge-cockpit.js', import.meta.url), 'utf8');
function slice(start, end) {
  const first = source.indexOf(start), last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, 'actual source section exists');
  return source.slice(first, last);
}
const displaySource = slice('function el(', 'function statusClass(')
  + slice('function mode(', 'function button(')
  + slice('const learningRiverRenderState', 'function renderKpis(');

function fixture() {
  let clears = 0, appends = 0;
  class Element {
    constructor(tag) { this.tag = tag; this.className = ''; this.textContent = ''; this.children = []; }
    append(...nodes) { appends += nodes.length; this.children.push(...nodes); }
    replaceChildren() { clears++; this.children = []; }
    get innerHTML() { return this.children.map(node => '<' + node.tag + ' class="' + node.className + '">' + node.textContent + node.innerHTML + '</' + node.tag + '>').join(''); }
  }
  let river = new Element('div');
  const classes = new Set();
  const document = {
    visibilityState: 'visible',
    body: { classList: { contains: name => classes.has(name), remove: (...names) => names.forEach(name => classes.delete(name)), add: name => classes.add(name) } },
    querySelector: () => river,
    querySelectorAll: () => [],
    createElement: tag => new Element(tag),
  };
  const context = { document };
  vm.runInNewContext(displaySource, context);
  return { context, document, get river() { return river; }, remount() { river = new Element('div'); }, counters: () => ({ clears, appends }) };
}
const evidence = {
  vrResearchLab: { latest: { game:'Starfield', mode:'Full Stereo', sequenceFaultCount:0, rollback:'none', reusableFindings:['fixture observation'], techniqueCandidate:'fixture candidate' } },
};

test('60 unchanged visible display ticks retain the original learning river nodes', () => {
  const h = fixture();
  h.context.renderLearningRiver();
  assert.equal(h.river.children.length, 4);
  const children = [...h.river.children], before = h.counters();
  for (let i = 0; i < 60; i++) h.context.renderLearningRiver();
  assert.deepEqual(h.counters(), before);
  assert.ok(h.river.children.every((node, index) => node === children[index]));
});

test('hidden and Deep Evidence mode suppress display rebuilding; visible mode immediately shows retained evidence', () => {
  const h = fixture();
  h.context.renderLearningRiver();
  const before = h.counters();
  h.context.__STEPHANOS_VR_PLAYTEST_LIVE_FEED__ = evidence;
  h.document.visibilityState = 'hidden';
  h.context.renderLearningRiver();
  assert.deepEqual(h.counters(), before);
  h.document.visibilityState = 'visible';
  h.context.mode('deep');
  h.context.renderLearningRiver();
  assert.deepEqual(h.counters(), before);
  h.context.mode('visual');
  assert.equal(h.counters().clears, before.clears + 1);
  assert.match(h.river.innerHTML, /Starfield \/ Full Stereo/);
  const current = h.counters();
  h.context.mode('both');
  assert.deepEqual(h.counters(), current);
});

test('changed evidence, external modification and remount render exactly once each', () => {
  const h = fixture();
  h.context.renderLearningRiver();
  const initial = h.counters().clears;
  h.context.__STEPHANOS_VR_PLAYTEST_LIVE_FEED__ = evidence;
  h.context.renderLearningRiver();
  assert.equal(h.counters().clears, initial + 1);
  h.river.children[0].children[1].textContent = 'damaged';
  h.context.renderLearningRiver();
  assert.equal(h.counters().clears, initial + 2);
  assert.doesNotMatch(h.river.innerHTML, /damaged/);
  h.remount();
  h.context.renderLearningRiver();
  assert.equal(h.counters().clears, initial + 3);
  h.context.renderLearningRiver();
  assert.equal(h.counters().clears, initial + 3);
});

test('existing five-second display cadence remains; visible return is event-driven', () => {
  assert.match(source, /const REFRESH_MS = 5000;/);
  assert.equal((source.match(/\bsetInterval\s*\(/g) || []).length, 1);
  assert.match(source, /document\.addEventListener\('visibilitychange', \(\) => \{\s*if \(document\.visibilityState !== 'hidden'\) renderLearningRiver\(\);/);
});

test('Iterate distinguishes valid estimated app cadence from historical cadence', () => {
  const h = fixture();
  const packet = frame => ({ latest: { evidence: { frame } } });
  h.context.__STEPHANOS_SPATIAL_WORKSPACE_TELEMETRY__ = { state: 'ready', ...packet({ count: 10, estimatedFps: 58 }) };
  h.context.renderLearningRiver();
  assert.match(h.river.innerHTML, /Spatial telemetry present · 58\.0 estimated app fps/);
  assert.doesNotMatch(h.river.innerHTML, /fps observed/);
  const ready = h.counters();
  h.context.renderLearningRiver();
  assert.deepEqual(h.counters(), ready);

  h.context.__STEPHANOS_SPATIAL_WORKSPACE_TELEMETRY__ = { state: 'stale', ...packet({ count: 10, estimatedFps: 58 }) };
  h.context.renderLearningRiver();
  assert.match(h.river.innerHTML, /Historical Spatial telemetry · 58\.0 estimated app fps/);
  assert.equal(h.counters().clears, ready.clears + 1);
});

test('Iterate never promotes missing, zero, single-frame, corrupt or unready FPS to measurement', () => {
  const h = fixture();
  function render(state, frame) {
    h.context.__STEPHANOS_SPATIAL_WORKSPACE_TELEMETRY__ = { state, latest: { evidence: { frame } } };
    h.context.renderLearningRiver();
    assert.match(h.river.innerHTML, /estimated app fps unavailable/);
    assert.doesNotMatch(h.river.innerHTML, /(?:0\.0|58\.0|Infinity|NaN) (?:estimated app fps|fps observed)/);
  }
  for (const frame of [undefined, {}, { count: 0, estimatedFps: 0 }, { count: 2, estimatedFps: 0 },
    { count: 2, estimatedFps: null }, { count: 1, estimatedFps: 58 }, { count: 2, estimatedFps: Infinity },
    { count: 2, estimatedFps: NaN }, { count: '2', estimatedFps: 58 }, { count: 2, estimatedFps: '58' },
    { count: 2.5, estimatedFps: 58 }, { count: 2, estimatedFps: -1 }]) render('ready', frame);
  render('stale', { count: 1, estimatedFps: 58 });
  assert.match(h.river.innerHTML, /Historical Spatial telemetry/);
  for (const state of [undefined, 'waiting', 'unavailable', 'unknown']) {
    render(state, { count: 10, estimatedFps: 58 });
    assert.match(h.river.innerHTML, /Spatial telemetry unavailable/);
  }
  h.context.__STEPHANOS_SPATIAL_WORKSPACE_TELEMETRY__ = { state: 'ready' };
  h.context.renderLearningRiver();
  assert.match(h.river.innerHTML, /Stephanos compares the result/);
  assert.doesNotMatch(h.river.innerHTML, /estimated app fps|fps observed/);
});

test('real VR Research Agent action still takes precedence over Spatial fallback', () => {
  const h = fixture();
  h.context.__STEPHANOS_SPATIAL_WORKSPACE_TELEMETRY__ = { state: 'ready', latest: { evidence: { frame: { count: 10, estimatedFps: 58 } } } };
  h.context.__STEPHANOS_VR_PLAYTEST_LIVE_FEED__ = { ...evidence, intelligence: { vrResearchAgent: { action: 'fixture action' }, correlationCandidates: ['one', 'two'] } };
  h.context.renderLearningRiver();
  assert.match(h.river.innerHTML, /VR Research Agent: fixture action · corpus correlations 2/);
  assert.doesNotMatch(h.river.innerHTML, /estimated app fps|fps observed/);
});
