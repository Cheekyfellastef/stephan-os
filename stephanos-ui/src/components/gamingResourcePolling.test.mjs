import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGamingResourcePoller } from './gamingResourcePolling.mjs';

const settle = () => new Promise(resolve => setImmediate(resolve));
function harness() {
  const requests = [], results = [], errors = [], starts = [], timers = new Map();
  let serial = 0;
  const poll = createGamingResourcePoller({
    read: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    onStart: () => starts.push(requests.length),
    onResult: value => results.push(value),
    onError: error => errors.push(error.message),
    schedule: (fn, delay) => {
      assert.equal(delay, 5000);
      const id = ++serial;
      timers.set(id, fn);
      return id;
    },
    cancel: id => timers.delete(id),
  });
  const fire = () => {
    assert.equal(timers.size, 1);
    const [id, fn] = timers.entries().next().value;
    timers.delete(id);
    fn();
  };
  return { poll, requests, results, errors, starts, timers, fire };
}

test('normal visible polling and manual reads are single-flight; five seconds starts after settlement', async () => {
  const h = harness();
  await settle();
  assert.equal(h.requests.length, 0);
  assert.deepEqual(h.starts, []);
  h.poll.setViewActive(true);
  await settle();
  assert.equal(h.requests.length, 1);
  void h.poll.refresh();
  void h.poll.refresh();
  assert.equal(h.timers.size, 0);
  assert.equal(h.requests.length, 1);
  h.requests[0].resolve('current');
  await settle();
  assert.deepEqual(h.results, ['current']);
  assert.deepEqual(h.starts, [0]);
  h.fire();
  await settle();
  assert.equal(h.requests.length, 2);
  assert.deepEqual(h.starts, [0, 1]);
  assert.equal(h.timers.size, 0);
  h.poll.setViewActive(false);
  h.requests[1].resolve('late');
  await settle();
  assert.deepEqual(h.results, ['current']);
  assert.equal(h.timers.size, 0);
});

test('collapsed or hidden view sleeps and reopening waits for old request then refreshes once', async () => {
  const h = harness();
  h.poll.setViewActive(true);
  await settle();
  h.poll.setViewActive(false);
  await h.poll.refresh();
  h.poll.setViewActive(true);
  h.poll.setViewActive(true);
  await settle();
  assert.equal(h.requests.length, 1);
  h.requests[0].resolve('old-generation');
  await settle();
  assert.deepEqual(h.results, []);
  assert.equal(h.requests.length, 2);
  h.requests[1].resolve('new-generation');
  await settle();
  assert.deepEqual(h.results, ['new-generation']);
  assert.equal(h.timers.size, 1);
  h.poll.setViewActive(false);
  assert.equal(h.timers.size, 0);
});

test('mode or acceptance action prevents polling; acceptance refresh is single and stale read cannot overwrite action', async () => {
  const h = harness();
  h.poll.setViewActive(true);
  await settle();
  assert.equal(h.poll.beginAction(), true);
  assert.equal(h.poll.beginAction(), false);
  await h.poll.refresh();
  assert.equal(h.requests.length, 1);
  h.poll.endAction({ refreshImmediately: true });
  h.requests[0].resolve('stale-before-action');
  await settle();
  assert.deepEqual(h.results, []);
  assert.equal(h.requests.length, 2);
  h.requests[1].resolve('after-action');
  await settle();
  assert.deepEqual(h.results, ['after-action']);
  assert.equal(h.poll.beginAction(), true);
  assert.equal(h.timers.size, 0);
  h.poll.endAction();
  assert.equal(h.requests.length, 2);
  assert.equal(h.timers.size, 1);
  h.poll.setViewActive(false);
});

test('cleanup before request admission skips the read; current failure is reported, hidden failures are ignored', async () => {
  const h = harness();
  h.poll.setViewActive(true);
  h.poll.setViewActive(false);
  await settle();
  assert.equal(h.requests.length, 0);
  assert.deepEqual(h.starts, []);
  h.poll.setViewActive(true);
  await settle();
  h.requests[0].reject(new Error('unavailable'));
  await settle();
  assert.deepEqual(h.errors, ['unavailable']);
  h.fire();
  await settle();
  h.poll.setViewActive(false);
  h.requests[1].reject(new Error('old error'));
  await settle();
  assert.deepEqual(h.errors, ['unavailable']);
  assert.equal(h.timers.size, 0);
});

test('actual tile integrates lifecycle and honest unknown display while preserving existing operator actions', () => {
  const tile = readFileSync(new URL('./GamingResourceTile.jsx', import.meta.url), 'utf8');
  assert.match(tile, /panelOpen && document\.visibilityState !== 'hidden'/);
  assert.match(tile, /document\.addEventListener\('visibilitychange', syncView\)/);
  assert.match(tile, /poller\.setViewActive\(false\)/);
  assert.doesNotMatch(tile, /setInterval\(/);
  assert.equal((tile.match(/read: getGamingResourceState/g) || []).length, 1);
  assert.equal((tile.match(/await setGamingResourceMode\(mode\)/g) || []).length, 1);
  assert.equal((tile.match(/await runGamingResourceAcceptance\(\)/g) || []).length, 1);
  assert.match(tile, /poller\.endAction\(\{ refreshImmediately \}\)/);
  assert.match(tile, /setState\(null\);\s*setFeedback\(result\?\.data\?\.blocker/);
  assert.match(tile, /onStart: \(\) => \{\s*setState\(null\);\s*setFeedback\('Refreshing gaming resource state\.'\)/);
  assert.match(tile, /const tone = !state \? 'UNKNOWN'/);
  assert.match(tile, /const currentMode = state\?\.overrideMode \|\| 'UNKNOWN'/);
  assert.doesNotMatch(tile, /AbortController|AbortSignal/);
});

test('two visible tiles have independent pending reads and each avoids duplicate reads', async () => {
  const first = harness();
  const second = harness();
  first.poll.setViewActive(true);
  second.poll.setViewActive(true);
  await settle();
  void first.poll.refresh();
  void second.poll.refresh();
  assert.equal(first.requests.length, 1);
  assert.equal(second.requests.length, 1);
  assert.deepEqual(first.starts, [0]);
  assert.deepEqual(second.starts, [0]);
  first.requests[0].resolve('first');
  second.requests[0].resolve('second');
  await settle();
  first.poll.setViewActive(false);
  second.fire();
  await settle();
  assert.equal(first.requests.length, 1);
  assert.equal(second.requests.length, 2);
  second.requests[1].resolve('second-refresh');
  await settle();
  second.poll.setViewActive(false);
});