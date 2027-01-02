import test from 'node:test';
import assert from 'node:assert/strict';
import { validateApps } from '../system/apps/app_validator.js';

const ok = body => ({ ok: true, text: async () => body });
const missing = { ok: false, status: 404 };
const manifest = (name, packaging, extra = {}) => JSON.stringify({ name, entry: 'index.html', packaging, ...extra });

function fixture() {
  const calls = [], events = [], reports = [], pending = [];
  let now = 0, active = 0, maxActive = 0;
  const app = folder => ({ folder, name: folder });
  const apps = [app('classic'), app('vite'), app('broken'), { ...app('disabled'), discoveryDisabled: true }];
  const classicHtml = '<script src="a.js"></script><script src="b.js"></script><script src="a.js"></script><link href="c.css"><img src="d.png"><img src="e.png"><img src="https://example.invalid/x"><img src="data:image/png;base64,x">';
  const viteHtml = '<script src="bundle.js"></script><link href="style.css">';
  const responses = {
    'apps/classic/app.json': [0, ok(manifest('classic', 'classic-static', { requiredPaths: ['slow', 'missing', 'normal', 'error', 'last', '', 4] }))],
    'apps/classic/index.html': [0, ok(classicHtml)],
    'apps/classic/slow': [19, ok('')], 'apps/classic/missing': [2, missing], 'apps/classic/normal': [3, ok('')], 'apps/classic/error': [4, new Error('HEAD failed')], 'apps/classic/last': [7, ok('')],
    'apps/classic/a.js': [17, missing], 'apps/classic/b.js': [2, ok('')], 'apps/classic/c.css': [4, missing], 'apps/classic/d.png': [3, ok('')], 'apps/classic/e.png': [9, missing],
    'apps/vite/app.json': [0, ok(manifest('vite', 'vite'))], 'apps/vite/index.html': [0, ok(viteHtml)],
    'apps/vite/bundle.js': [14, ok('')], 'apps/vite/style.css': [2, missing],
    'apps/broken/app.json': [0, missing],
  };
  const fetch = (path, options = {}) => {
    calls.push([path, options, now]);
    assert.ok(Object.hasOwn(responses, path), 'unexpected fixture request: ' + path);
    const [duration, response] = responses[path];
    active++; maxActive = Math.max(maxActive, active);
    return new Promise((resolve, reject) => pending.push({
      due: now + duration,
      settle() { active--; response instanceof Error ? reject(response) : resolve(response); },
    }));
  };
  const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  const run = async () => {
    const prior = globalThis.fetch;
    globalThis.fetch = fetch;
    try {
      let settled = false, failure, result;
      validateApps(apps, {
        eventBus: { emit: (kind, payload) => events.push([kind, structuredClone(payload)]) },
        systemState: { set: (key, value) => reports.push([key, structuredClone(value)]) },
      }).then(value => { result = value; settled = true; }, error => { failure = error; settled = true; });
      for (let step = 0; step < 100 && !settled; step++) {
        await flush();
        if (settled) break;
        assert.ok(pending.length, 'fixture stalled without outstanding work');
        pending.sort((a,b) => a.due - b.due);
        const { due, settle } = pending.shift();
        now = due; settle();
      }
      assert.ok(settled, 'fixture did not settle');
      if (failure) throw failure;
      return { result, calls, events, reports, apps, maxActive, now };
    } finally { globalThis.fetch = prior; }
  };
  return { run };
}

test('asset HEAD groups keep phase and outcome order including missing and rejected requests', async () => {
  const { result, calls, events, reports, apps, maxActive } = await fixture().run();
  const classicIssues = ['Missing required path: missing', 'Missing required path: error', 'Classic app missing referenced asset: a.js', 'Classic app missing referenced asset: c.css', 'Classic app missing referenced asset: e.png'];
  const viteIssues = ['Vite app missing referenced asset: style.css'];
  assert.deepEqual(result, [{ app: 'classic', issues: classicIssues }, { app: 'vite', issues: viteIssues }, { app: 'broken', issues: ['Missing app.json'] }]);
  assert.deepEqual(apps[0].validationIssues, classicIssues);
  assert.deepEqual(apps[1].validationIssues, viteIssues);
  assert.deepEqual(events.map(([kind]) => kind), ['app:status_changed','app:validation_failed','app:diagnostic','app:status_changed','app:validation_failed','app:diagnostic','app:validation_report_updated']);
  assert.deepEqual(reports, [['appValidationReport', { total: 4, loaded: 3, invalid: 3, launching: 0, issues: [classicIssues[0], viteIssues[0]] }]]);
  assert.deepEqual(calls.map(([path]) => path), [
    'apps/classic/app.json','apps/classic/index.html','apps/classic/slow','apps/classic/missing','apps/classic/normal','apps/classic/error','apps/classic/last','apps/classic/index.html',
    'apps/classic/a.js','apps/classic/b.js','apps/classic/c.css','apps/classic/d.png','apps/classic/e.png',
    'apps/vite/app.json','apps/vite/index.html','apps/vite/index.html','apps/vite/bundle.js','apps/vite/style.css','apps/broken/app.json',
  ]);
  const expectedMethods = [
    'GET','HEAD','HEAD','HEAD','HEAD','HEAD','HEAD','GET',
    'HEAD','HEAD','HEAD','HEAD','HEAD',
    'GET','HEAD','GET','HEAD','HEAD','GET',
  ];
  assert.deepEqual(calls.map(([, options]) => options.method || 'GET'), expectedMethods);
  for (const [index, [path, options]] of calls.entries()) {
    if (expectedMethods[index] === 'HEAD' || path.endsWith('app.json')) {
      assert.equal(options.cache, 'no-store'); assert.equal(options.headers['Cache-Control'], 'no-cache');
    }
  }
  assert.equal(maxActive, 4);
});

test('fixed virtual delayed asset fixture completes without the sequential wait', async () => {
  const { now, calls, maxActive } = await fixture().run();
  assert.equal(calls.length, 19);
  assert.equal(maxActive, 4);
  assert.equal(now, 50);
  const started = Object.fromEntries(calls.map(([path, , at]) => [path, at]));
  assert.equal(started['apps/classic/slow'], 0);
  assert.equal(started['apps/classic/last'], 2); // refill while 19ms slow read remains active
  assert.equal(started['apps/classic/a.js'], 19);
  assert.equal(started['apps/classic/e.png'], 21); // refill while 17ms slow read remains active
  assert.equal(started['apps/vite/app.json'], 36); // preserve phase and app ordering
});


test('empty asset groups leave the existing app validation state and event order intact', async () => {
  const app = { folder: 'empty', name: 'empty' };
  const calls = [], events = [], reports = [];
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (path, options = {}) => {
    calls.push([path, options.method || 'GET']);
    if (path === 'apps/empty/app.json') return ok(manifest('empty', 'classic-static', { requiredPaths: [] }));
    if (path === 'apps/empty/index.html') return ok('<html><body>Empty asset groups</body></html>');
    throw new Error('Unexpected fixture request: ' + path);
  };
  try {
    assert.deepEqual(await validateApps([app], {
      eventBus: { emit: (kind, payload) => events.push([kind, structuredClone(payload)]) },
      systemState: { set: (key, value) => reports.push([key, structuredClone(value)]) },
    }), []);
    assert.deepEqual(calls, [
      ['apps/empty/app.json', 'GET'],
      ['apps/empty/index.html', 'HEAD'],
      ['apps/empty/index.html', 'GET'],
    ]);
    assert.equal(app.validationState, 'healthy');
    assert.deepEqual(app.validationIssues, []);
    assert.deepEqual(events.map(([kind]) => kind), [
      'app:status_changed', 'app:validation_passed', 'app:diagnostic', 'app:validation_report_updated',
    ]);
    assert.deepEqual(reports, [['appValidationReport', { total: 1, loaded: 1, invalid: 0, launching: 0, issues: [] }]]);
  } finally {
    globalThis.fetch = oldFetch;
  }
});
