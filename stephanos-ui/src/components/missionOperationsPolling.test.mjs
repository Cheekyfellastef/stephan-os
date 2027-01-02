import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createMissionOperationsPoller } from './missionOperationsPolling.mjs';
const settle = () => new Promise(resolve => setImmediate(resolve));
function harness() {
  const context = { key: 'mission-A@base-A', open: true, visible: true };
  const reads = [], states = [], timers = new Map(), deadlines = new Map(); let serial = 0;
  const poller = createMissionOperationsPoller({ getContext: () => ({ ...context }),
    read: (c, signal) => new Promise((resolve, reject) => reads.push({ c, signal, resolve, reject })),
    onState: event => states.push(event), schedule: (fn, ms) => { assert.ok([5000, 30000].includes(ms)); const id = ++serial; (ms === 5000 ? timers : deadlines).set(id, fn); return id; },
    cancel: id => { timers.delete(id); deadlines.delete(id); } });
  const fire = () => { assert.equal(timers.size, 1); const [id, fn] = timers.entries().next().value; timers.delete(id); fn(); };
  const timeout = () => { assert.equal(deadlines.size, 1); const [id, fn] = deadlines.entries().next().value; deadlines.delete(id); fn(); };
  return { context, reads, states, timers, deadlines, fire, timeout, poller };
}

test('visible open reads settle before scheduling; manual reads coalesce per panel', async () => {
  const h = harness(); h.poller.resume(); await settle();
  assert.equal(h.reads.length, 1); assert.equal(h.timers.size, 0);
  h.poller.refresh(); h.poller.refresh(); await settle(); assert.equal(h.reads.length, 1);
  h.reads[0].resolve('A'); await settle(); h.fire(); await settle();
  assert.equal(h.reads.length, 2); assert.equal(h.timers.size, 0);
  h.reads[1].resolve('B'); await settle(); assert.equal(h.timers.size, 1);
  h.poller.suspend(); assert.equal(h.timers.size, 0);
});

test('hide/collapse suppresses old result and no automatic reads; explicit collapsed visible refresh allowed', async () => {
  const h = harness(); h.poller.resume(); await settle(); h.context.visible = false; h.poller.sync();
  h.poller.refresh(); h.reads[0].resolve('hidden'); await settle();
  assert.equal(h.states.filter(s => s.type === 'result').length, 0); assert.equal(h.timers.size, 0);
  h.context.visible = true; h.context.open = false; h.poller.sync(); await settle(); assert.equal(h.reads.length, 1);
  h.poller.refresh(); await settle(); assert.equal(h.reads.length, 2); h.reads[1].resolve('manual'); await settle(); assert.equal(h.timers.size, 0);
  h.context.open = true; h.poller.sync(); await settle(); assert.equal(h.reads.length, 3);
  h.reads[2].resolve('reopened'); await settle(); assert.equal(h.timers.size, 1); h.poller.suspend();
});

test('scope changes while pending discard old results and start one new scope read after settlement', async () => {
  const h = harness(); h.poller.resume(); await settle();
  h.context.key = 'mission-A@base-B'; h.poller.sync(); h.poller.sync();
  assert.equal(h.reads.length, 1);
  h.reads[0].resolve('stale A'); await settle(); assert.equal(h.reads.length, 2);
  assert.equal(h.reads[1].c.key, 'mission-A@base-B'); assert.equal(h.states.filter(s => s.type === 'result').length, 0);
  h.reads[1].resolve('B'); await settle(); assert.equal(h.states.filter(s => s.type === 'result')[0].result, 'B');
  h.context.key = 'mission-B@base-B'; h.fire(); await settle(); assert.equal(h.reads[2].c.key, 'mission-B@base-B');
  h.reads[2].resolve('mission B'); await settle(); h.poller.suspend();
});

test('post-action refresh waits for current read and does not issue a stale scope callback', async () => {
  const h = harness(); h.poller.resume(); await settle();
  h.poller.refresh({ afterCurrent: true, expectedKey: h.context.key });
  assert.equal(h.reads.length, 1); h.reads[0].resolve('before action'); await settle();
  assert.equal(h.reads.length, 2); assert.equal(h.states.filter(s => s.type === 'result').length, 0);
  h.reads[1].resolve('after action'); await settle(); assert.equal(h.states.filter(s => s.type === 'result')[0].result, 'after action');
  h.context.key = 'mission-B@base-A'; h.poller.sync(); await settle();
  h.poller.refresh({ afterCurrent: true, expectedKey: 'mission-A@base-A' });
  h.reads[2].resolve('B'); await settle(); assert.equal(h.reads.length, 3); h.poller.suspend();
});

test('suspend/reopen and errors preserve single flight', async () => {
  const h = harness(); h.poller.resume(); await settle(); h.poller.suspend(); h.poller.resume();
  h.reads[0].reject(new Error('old error')); await settle(); assert.equal(h.states.filter(s => s.type === 'error').length, 0);
  assert.equal(h.reads.length, 2); h.reads[1].reject(new Error('current error')); await settle();
  assert.equal(h.states.filter(s => s.type === 'error').length, 1); assert.equal(h.timers.size, 1); h.poller.suspend();
});

test('actual panel wiring uses existing resolver and feed scope, preserves original action callback', () => {
  const source = readFileSync(new URL('./MissionOperationsPanel.jsx', import.meta.url), 'utf8');
  assert.match(source, /const scopeKey = JSON.stringify\(\[missionId, renderedConfig.baseUrl\]\)/);
  assert.match(source, /observation\?\.key === scopeKey \? observation : null/);
  assert.match(source, /fetchMissionOperations\(\{ missionId: selectedMissionId, runtimeConfig, signal \}\)/);
  assert.match(source, /document.visibilityState !== 'hidden'/);
  assert.match(source, /afterCurrent: true, expectedKey: scopeKey/);
  assert.match(source, /mission=\{mission\} onChanged=\{afterAction\}/);
  assert.match(source, /MissionActionControls mission=\{mission\} onChanged=\{onChanged\}/);
  assert.doesNotMatch(source, /setInterval\(|\.abort\(/);
  assert.match(source, /Loading first observation/);
  assert.match(source, /Backend work is unknown/);
});
test('unsettled timeout exits loading, aborts only browser signal, holds through focus/scope/manual without another read', async () => {
  const h = harness(); h.poller.resume(); await settle();
  assert.equal(h.deadlines.size, 1); assert.equal(h.reads[0].signal.aborted, false);
  h.timeout(); assert.equal(h.reads[0].signal.aborted, true);
  assert.deepEqual(h.states.at(-1), { type: 'hold', key: h.context.key, waiting: true });
  h.poller.refresh(); h.poller.sync(); h.context.key = 'mission-B@base-B'; h.poller.sync();
  h.context.open = false; h.poller.sync(); h.context.open = true; h.poller.sync(); await settle();
  assert.equal(h.reads.length, 1); assert.equal(h.timers.size, 0);
  h.reads[0].resolve('late, unqualified'); await settle();
  assert.equal(h.states.filter(s => s.type === 'result').length, 0);
  assert.deepEqual(h.states.at(-1), { type: 'hold', key: h.context.key, waiting: false });
  h.poller.sync(); h.poller.refresh({ afterCurrent: true }); await settle(); assert.equal(h.reads.length, 1);
  h.poller.refresh({ expectedKey: h.context.key }); await settle(); assert.equal(h.reads.length, 2);
  h.reads[1].resolve('new observation'); await settle(); assert.equal(h.states.at(-1).result, 'new observation');
  assert.equal(h.timers.size, 1); h.poller.suspend();
});

test('browser abort rejection settles but does not auto-retry; deliberate close/reopen resumes once', async () => {
  const h = harness(); h.poller.resume(); await settle();
  h.reads[0].signal.addEventListener('abort', () => h.reads[0].reject(new Error('browser abort')));
  h.timeout(); await settle(); assert.equal(h.states.at(-1).waiting, false);
  h.context.visible = false; h.poller.sync(); h.context.visible = true; h.poller.sync(); await settle();
  assert.equal(h.reads.length, 1); assert.equal(h.timers.size, 0);
  h.context.open = false; h.poller.sync(); h.context.open = true; h.poller.sync(); await settle();
  assert.equal(h.reads.length, 2); h.reads[1].resolve('fresh deliberate reopen'); await settle(); h.poller.suspend();
});