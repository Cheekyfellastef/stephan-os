import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { discoverApps } from '../system/apps/app_discovery.js';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const appManifest = folder => ({ name: folder, entry: 'index.html', icon: '🧩' });
function fixture(index, overrides = {}) {
  const calls = [], events = [], logs = [];
  let active = 0, maxActive = 0;
  const response = (status, body) => ({ ok: status >= 200 && status < 300, status, statusText: '', text: async () => JSON.stringify(body) });
  const fetch = async (path, options = {}) => {
    calls.push([path, options]);
    active += 1;
    maxActive = Math.max(maxActive, active);
    try {
      if (path === './apps/index.json') return response(200, index);
      const [, folder, leaf] = path.match(/^\.\/apps\/([^/]+)\/(.*)$/) || [];
      assert.ok(folder, path);
      await delay(folder === index[0] ? 5 : 1);
      const override = overrides[path];
      if (override instanceof Error) throw override;
      if (override) return override;
      if (leaf === 'app.json') return response(200, appManifest(folder));
      return response(200, {});
    } finally { active -= 1; }
  };
  const run = async (discovery = discoverApps) => {
    const oldFetch = globalThis.fetch, oldLog = console.log;
    globalThis.fetch = fetch; console.log = value => logs.push(value);
    try { return await discovery({ eventBus: { emit: (kind, payload) => events.push([kind, payload]) } }); }
    finally { globalThis.fetch = oldFetch; console.log = oldLog; }
  };
  return { run, calls, events, logs, maxActive: () => maxActive, response };
}

test('23 indexed app registrations preserve order, all probes, and at most four concurrent requests', async () => {
  const index = ['stephanos', ...Array.from({ length: 22 }, (_, i) => `app-${i}`)];
  const h = fixture(index); const result = await h.run();
  assert.deepEqual(result.apps.map(app => app.folder), index);
  assert.deepEqual(result.validationReport, { total: 23, loaded: 23, invalid: 0, issues: [] });
  assert.equal(h.calls.length, 47); assert.equal(h.maxActive(), 4);
  for (const folder of index) {
    const manifestPath = `./apps/${folder}/app.json`, entryPath = `./apps/${folder}/index.html`;
    const manifest = h.calls.find(([path]) => path === manifestPath), entry = h.calls.find(([path]) => path === entryPath);
    assert.ok(h.calls.indexOf(manifest) < h.calls.indexOf(entry));
    assert.equal(manifest[1].cache, 'no-store'); assert.equal(manifest[1].headers['Cache-Control'], 'no-cache');
    assert.equal(entry[1].method, 'HEAD'); assert.equal(entry[1].cache, 'no-store');
  }
  assert.deepEqual(h.events.map(([kind]) => kind), ['app:diagnostic', 'app:discovery_complete']);
});

test('malformed index entry, missing manifest, missing entry, invalid packaging and canonical fallback remain ordered', async () => {
  const h = fixture(['bad-folder', '../invalid', 'missing-entry', 'bad-packaging', 'stephanos'], {
    './apps/bad-folder/app.json': { ok: false, status: 404 },
    './apps/bad-folder/': { ok: false, status: 404 },
    './apps/missing-entry/index.html': { ok: false, status: 404 },
    './apps/bad-packaging/app.json': { ok: true, text: async () => JSON.stringify({ ...appManifest('bad-packaging'), packaging: 'broken' }) },
    './apps/stephanos/index.html': { ok: false, status: 404 },
  });
  const result = await h.run();
  assert.deepEqual(result.apps.map(app => app.folder), ['bad-folder', 'missing-entry', 'bad-packaging', 'stephanos']);
  assert.deepEqual(result.validationReport.issues, ['bad-folder: app folder not found', '../invalid: skipped, not an app folder', 'missing-entry: entry file index.html not found', "bad-packaging: unsupported app packaging 'broken'"]);
  assert.equal(result.apps.at(-1).disabled, false);
  assert.equal(h.events.at(-1)[0], 'app:discovery_complete');
  assert.equal(h.logs.length, 2);
  assert.ok(h.events.findIndex(([kind, data]) => kind === 'app:validation_failed' && data.folder === 'bad-folder') < h.events.findIndex(([kind, data]) => kind === 'app:discovery_issue' && data.issue.includes('../invalid')));
});

test('existing index fallback and ordered network rejection retain fail behavior', async () => {
  const empty = fixture(null); const fallback = await empty.run();
  assert.equal(fallback.apps.length, 1); assert.equal(fallback.apps[0].folder, 'stephanos');
  assert.equal(fallback.validationReport.total, 0);
  const failing = fixture(['a','b','c','d','e'], { './apps/b/app.json': new Error('original transport rejection') });
  await assert.rejects(failing.run(), /original transport rejection/);
  assert.ok(!failing.events.some(([kind]) => kind === 'app:discovery_complete'));
  assert.ok(!failing.calls.some(([path]) => path.includes('/e/')));
});

test('an earlier indexed rejection is not held hostage by a later never-settling read', async () => {
  const originalFetch = globalThis.fetch;
  const index = ['a', 'b', 'c', 'd', 'e'];
  const calls = [];
  let releaseLater;
  const later = new Promise(resolve => { releaseLater = resolve; });
  const ok = body => ({ ok: true, text: async () => JSON.stringify(body) });
  let timer;
  globalThis.fetch = async path => {
    calls.push(path);
    if (path === './apps/index.json') return ok(index);
    if (path === './apps/a/app.json') throw new Error('first indexed rejection');
    if (path === './apps/b/app.json') return later;
    if (path.endsWith('app.json')) return ok(appManifest(path.split('/')[2]));
    return ok({});
  };
  try {
    await assert.rejects(Promise.race([
      discoverApps(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('later read blocked earlier failure')), 250); })
    ]), /first indexed rejection/);
    assert.ok(calls.includes('./apps/b/app.json'));
    assert.ok(!calls.includes('./apps/e/app.json'));
  } finally {
    clearTimeout(timer);
    // Allow the already admitted read to settle before restoring the stub.
    releaseLater(ok(appManifest('b')));
    await new Promise(resolve => setImmediate(resolve));
    globalThis.fetch = originalFetch;
  }
});
test('decorative delay removed only after existing startup completion; tile fallback and module/validation gates retained', () => {
  const main = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
  assert.match(main, /markStartupSettled\(\);\s*startupTimingObservation\.observe\("settledAtMs"\);\s*if \(typeof disposeStartupInteractionListeners === "function"\) \{\s*disposeStartupInteractionListeners\(\);\s*\}\s*const boot = document\.getElementById\("boot-screen"\);\s*if \(boot\) \{\s*boot\.style\.display = "none";\s*\}\s*startupTimingObservation\.finish\(\{ mode: startupObservationMode, bootHidden: boot\?\.style\.display === "none", visible: document\.visibilityState === "visible" \}\);/);
  assert.match(main, /await discoverApps\(\{ eventBus \}\)[\s\S]*renderTileFirstLauncher\(projects, fallbackTileContext\)/);
  assert.match(main, /await validateApps\(projects, validationContext\)[\s\S]*await loadModules\(context\)[\s\S]*markStartupSettled\(\)/);
  assert.doesNotMatch(main, /boot\.style\.display = "none";\s*\}, 1200\)/);
});