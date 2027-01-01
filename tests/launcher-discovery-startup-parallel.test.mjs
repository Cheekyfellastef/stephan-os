import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { discoverApps, loadLauncherDefinitionImports } from '../system/apps/app_discovery.js';
import { createStartupTimingObserver, renderStartupTimingSummary, renderStartupTimingDataAttribute } from '../shared/runtime/startupLaunchDiagnostics.mjs';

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

// Deterministic virtual fetch clock: no actual network or wall-clock speed claim.
function virtualFixture(index, plan = {}, emitFailure = '') {
  const calls = [], events = [], queue = [];
  let now = 0, active = 0, maxActive = 0;
  const response = (status, body) => ({ ok: status >= 200 && status < 300, status, statusText: '', text: async () => JSON.stringify(body) });
  async function flush() { for (let i = 0; i < 30; i++) await Promise.resolve(); }
  const fetch = (path, options = {}) => {
    calls.push({ path, options, start: now });
    if (path === './apps/index.json') return Promise.resolve(response(200, index));
    const [, folder, leaf] = path.match(/^\.\/apps\/([^/]+)\/(.*)$/) || [];
    assert.ok(folder, path);
    const config = plan[folder] || {};
    const duration = config.delay ?? 1;
    active++;
    maxActive = Math.max(maxActive, active);
    return new Promise((resolve, reject) => {
      queue.push({ due: now + duration, settle() {
        active--;
        if (leaf === 'app.json' && config.error) reject(new Error(config.error));
        else if (leaf === 'app.json') resolve(response(200, { ...appManifest(folder), ...(config.manifest || {}) }));
        else if (config.missingEntry && leaf === 'index.html') resolve(response(404, {}));
        else resolve(response(200, {}));
      } });
    });
  };
  async function advance() {
    await flush();
    if (!queue.length) return false;
    const next = Math.min(...queue.map(row => row.due));
    now = next;
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].due === next) queue.splice(i, 1)[0].settle();
    }
    await flush();
    return true;
  }
  async function run() {
    const oldFetch = globalThis.fetch, oldLog = console.log;
    globalThis.fetch = fetch; console.log = () => {};
    let result;
    try {
      const task = discoverApps({ eventBus: { emit: (kind, payload) => {
        events.push([kind, payload]);
        if (kind === emitFailure) throw new Error('fixture diagnostic sink failure');
      } } })
        .then(value => { result = { value, elapsed: now }; }, error => { result = { error, elapsed: now }; });
      for (let i = 0; i < 100 && !result; i++) {
        await advance();
      }
      assert.ok(result, 'virtual discovery completed');
      await task;
      // Let already-admitted independent reads settle before restoring globals.
      for (let i = 0; i < 100 && (active || queue.length); i++) await advance();
      assert.equal(active, 0);
      return result;
    } finally {
      // Never restore real fetch while this fixture may still own unsettled reads.
      for (let i = 0; i < 100 && (active || queue.length); i++) await advance();
      await flush();
      if (result && active === 0 && queue.length === 0) globalThis.fetch = oldFetch;
      else globalThis.fetch = async () => { throw new Error('unsettled virtual discovery fixture'); };
      console.log = oldLog;
    }
  }
  return { run, calls, events, maxActive: () => maxActive };
}

test('rolling registrations fill idle slots before an unrelated slow registration completes', async () => {
  const index = ['slow-a','b','c','d','slow-e','f','g','h'];
  const h = virtualFixture(index, { 'slow-a': { delay: 20 }, 'slow-e': { delay: 20 } });
  const result = await h.run();
  assert.ok(result.value);
  const folders = result.value.apps.filter(app => app.folder !== 'stephanos').map(app => app.folder);
  assert.deepEqual(folders, index);
  assert.equal(h.maxActive(), 4);
  assert.equal(h.calls.length, 17, 'one index plus manifest and entry per app; no extra requests');
  assert.equal(h.calls.find(call => call.path === './apps/slow-e/app.json').start, 2);
  // Two long registrations would occupy separate 40-tick batches under the
  // previous fixed barrier (80 ticks). The rolling pool overlaps them.
  assert.equal(result.elapsed, 42);
  assert.deepEqual(result.value.validationReport, { total: 8, loaded: 9, invalid: 0, issues: [] });
  for (const folder of index) {
    const manifest = h.calls.find(call => call.path === `./apps/${folder}/app.json`);
    const entry = h.calls.find(call => call.path === `./apps/${folder}/index.html`);
    assert.equal(manifest.options.cache, 'no-store');
    assert.equal(manifest.options.headers['Cache-Control'], 'no-cache');
    assert.equal(entry.options.method, 'HEAD');
    assert.equal(entry.options.cache, 'no-store');
  }
});

test('observed later rejection stops new admissions but preserves the first indexed fatal error', async () => {
  const index = ['first-error','later-error','c','d','slow-e','slow-f','never-g','never-h'];
  const h = virtualFixture(index, {
    'first-error': { delay: 10, error: 'first indexed error' },
    'later-error': { delay: 5, error: 'later observed first' },
    'slow-e': { delay: 20 }, 'slow-f': { delay: 20 },
  });
  const result = await h.run();
  assert.match(result.error?.message || '', /first indexed error/);
  assert.equal(result.elapsed, 10);
  assert.ok(h.calls.some(call => call.path === './apps/slow-e/app.json'));
  assert.ok(!h.calls.some(call => call.path.includes('/never-')));
  assert.ok(!h.events.some(([kind]) => kind === 'app:discovery_complete'));
  assert.ok(h.maxActive() <= 4);
});

test('ordered diagnostic sink failure stops subsequent registration admission and preserves the original error', async () => {
  const index = ['bad','slow-b','slow-c','slow-d','slow-e','never-f','never-g'];
  const h = virtualFixture(index, {
    bad: { missingEntry: true }, 'slow-b': { delay: 20 }, 'slow-c': { delay: 20 },
    'slow-d': { delay: 20 }, 'slow-e': { delay: 20 },
  }, 'app:diagnostic');
  const result = await h.run();
  assert.match(result.error?.message || '', /fixture diagnostic sink failure/);
  assert.ok(!h.calls.some(call => call.path.includes('/never-')));
  assert.ok(!h.events.some(([kind]) => kind === 'app:discovery_complete'));
});

/** Synthetic monotonic marks only; no device-latency or visible-tile claim. */
function observedTimingRow({ moduleAt, firstTileAt, bootHidden = true, visible = true, mode = 'ADVANCED', validClock = true }) {
  let now = 20;
  const observer = createStartupTimingObserver({
    timeOrigin: validClock ? 1 : 0,
    getEntriesByType: () => [{ startTime: 0, responseEnd: 10 }],
    now: () => now,
  });
  const at = (phase, timestamp) => {
    if (timestamp === undefined) return;
    now = timestamp;
    observer.observe(phase);
  };
  at('moduleEvaluatedAtMs', moduleAt);
  at('discoveryStartedAtMs', 120);
  at('discoveryFinishedAtMs', 160);
  at('firstTileRenderAtMs', firstTileAt);
  at('settledAtMs', 600);
  now = 610;
  observer.finish({ mode, bootHidden, visible });
  const summary = observer.snapshot();
  const node = { textContent: '' };
  renderStartupTimingSummary(node, summary);
  return { summary, text: node.textContent };
}

test('optional timing row distinguishes existing module-entry and first-tile-renderer marks', () => {
  const a = observedTimingRow({ moduleAt: 35, firstTileAt: 190 });
  const b = observedTimingRow({ moduleAt: 95, firstTileAt: 510 });
  for (const { summary, text } of [a, b]) {
    assert.equal(summary.htmlResponseMs, 10);
    assert.equal(summary.discoveryMs, 40);
    assert.equal(summary.settledMs, 600);
    assert.equal(summary.visibleBootGateMs, 610);
    assert.equal(summary.actualInteractionProven, false);
    assert.equal(summary.repairAuthority, false);
    assert.equal(summary.route, 'UNKNOWN');
    assert.equal(summary.surface, 'UNKNOWN');
    assert.match(text, /HTML response 10 ms ·.*discovery 40 ms ·.*settled 600 ms · visible settle gate 610 ms · ADVANCED\. Not interaction proof\./);
  }
  assert.notEqual(a.text, b.text);
  assert.match(a.text, /module entry observed 35 ms.*first tile renderer completed 190 ms/);
  assert.match(b.text, /module entry observed 95 ms.*first tile renderer completed 510 ms/);
});

test('optional timing row preserves missing and invalid marks, fallback and unobserved gate semantics', () => {
  const missing = observedTimingRow({ bootHidden: true, visible: false, mode: 'FALLBACK' });
  assert.equal(missing.summary.gateObserved, false);
  assert.equal(missing.summary.moduleEvaluatedMs, null);
  assert.equal(missing.summary.firstTileRenderMs, null);
  assert.match(missing.text, /module entry observed unknown.*first tile renderer completed unknown.*visible settle gate unknown · FALLBACK\. Not interaction proof\./);
  for (const invalid of [
    observedTimingRow({ moduleAt: 35, firstTileAt: 190, validClock: false }),
    observedTimingRow({ moduleAt: 140, firstTileAt: 190 }),
  ]) {
    assert.equal(invalid.summary.gateObserved, false);
    assert.equal(invalid.summary.actualInteractionProven, false);
    assert.equal(invalid.summary.repairAuthority, false);
    assert.match(invalid.text, /HTML response unknown · module entry observed unknown · discovery unknown · first tile renderer completed unknown · settled unknown · visible settle gate unknown · UNKNOWN\. Not interaction proof\./);
  }
});

/** Inert module-read controls for the actual root import block; no runtime startup. */
const independentDefinitionPaths = [
  './system/core/system_state.js', './system/core/service_registry.js',
  './system/ui_renderer.js', './system/tasks/task_queue.js',
  './system/tasks/task_scheduler.js', './system/agents/agent_registry.js',
  './system/agents/agent_runtime.js', './system/agents/sample_agent.js',
];
const independentDefinitionNames = [
  'createSystemState', 'createServiceRegistry', 'createUIRenderer',
  'createTaskQueue', 'createTaskScheduler', 'createAgentRegistry',
  'createAgentRuntime', 'sampleAgent',
];
const independentDefinitionLoaderKeys = [
  'systemState', 'serviceRegistry', 'uiRenderer', 'taskQueue',
  'taskScheduler', 'agentRegistry', 'agentRuntime', 'sampleAgent',
];
async function executeLauncherDefinitionImports(load) {
  const loaders = Object.fromEntries(independentDefinitionLoaderKeys.map((key, index) => [
    key, () => load(independentDefinitionPaths[index]),
  ]));
  const definitions = await loadLauncherDefinitionImports(loaders);
  return Object.fromEntries(independentDefinitionNames.map((name, index) => [name, definitions[index][name]]));
}
function independentDefinitionFixture() {
  const calls = [], controls = new Map();
  let active = 0, maxActive = 0;
  const load = path => {
    const index = independentDefinitionPaths.indexOf(path);
    assert.ok(index >= 0);
    calls.push(path);
    active++;
    maxActive = Math.max(maxActive, active);
    return new Promise((resolve, reject) => {
      controls.set(path, {
        resolve: () => { active--; resolve({ [independentDefinitionNames[index]]: path }); },
        reject: error => { active--; reject(error); },
      });
    });
  };
  return { load, calls, controls, maxActive: () => maxActive };
}
const flushDefinitionMicrotasks = async () => {
  for (let n = 0; n < 20; n++) await Promise.resolve();
};
test('pure definition imports overlap within bounds without crossing the UI import barrier', async () => {
  const h = independentDefinitionFixture();
  const result = executeLauncherDefinitionImports(h.load);
  await flushDefinitionMicrotasks();
  const [state, service, ui, ...leaves] = independentDefinitionPaths;
  assert.deepEqual(h.calls, [state, service]);
  h.controls.get(service).resolve();
  await flushDefinitionMicrotasks();
  assert.deepEqual(h.calls, [state, service]);
  h.controls.get(state).resolve();
  await flushDefinitionMicrotasks();
  assert.deepEqual(h.calls, [state, service, ui]);
  h.controls.get(ui).resolve();
  await flushDefinitionMicrotasks();
  assert.deepEqual(h.calls, independentDefinitionPaths);
  assert.equal(h.maxActive(), 5);
  for (const path of leaves.reverse()) h.controls.get(path).resolve();
  assert.deepEqual(await result, Object.fromEntries(independentDefinitionNames.map((name, index) => [
    name, independentDefinitionPaths[index],
  ])));
});
test('pure definition import failure preserves first indexed rejection and does not cross the UI barrier', async () => {
  const [state, service] = independentDefinitionPaths;
  const first = new Error('first state failure');
  const later = new Error('later service failure');
  const h = independentDefinitionFixture();
  const result = executeLauncherDefinitionImports(h.load).then(() => null, error => error);
  await flushDefinitionMicrotasks();
  assert.deepEqual(h.calls, [state, service]);
  h.controls.get(service).reject(later);
  await flushDefinitionMicrotasks();
  assert.deepEqual(h.calls, [state, service]);
  h.controls.get(state).reject(first);
  assert.equal(await result, first);
  assert.deepEqual(h.calls, [state, service]);
});
test('first pure definition rejection settles without waiting for an already-admitted slow peer', async () => {
  const [state, service] = independentDefinitionPaths;
  const first = new Error('first immediately');
  const h = independentDefinitionFixture();
  let observed = null;
  const result = executeLauncherDefinitionImports(h.load).then(() => null, error => {
    observed = error;
    return error;
  });
  await flushDefinitionMicrotasks();
  assert.deepEqual(h.calls, [state, service]);
  h.controls.get(state).reject(first);
  await flushDefinitionMicrotasks();
  assert.equal(observed, first);
  h.controls.get(service).reject(new Error('late already-admitted failure'));
  await flushDefinitionMicrotasks();
  assert.equal(await result, first);
  assert.deepEqual(h.calls, [state, service]);
});

test('root uses exact explicit loader mapping and preserves existing initialization barrier', () => {
  const source = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
  assert.match(source, /import \{ discoverApps, loadLauncherDefinitionImports \} from "\.\/system\/apps\/app_discovery\.js"/);
  const blockStart = source.indexOf('      await loadLauncherDefinitionImports({');
  const blockEnd = source.indexOf('    const systemState = createSystemState();', blockStart);
  assert.ok(blockStart > source.indexOf('} = await import("./system/module_loader.js")') && blockEnd > blockStart);
  const block = source.slice(blockStart, blockEnd);
  const mappings = [...block.matchAll(/(\w+): \(\) => import\("([^"]+)"\)/g)].map(match => [match[1], match[2]]);
  assert.deepEqual(mappings, independentDefinitionLoaderKeys.map((key, index) => [key, independentDefinitionPaths[index]]));
});

/** The ordinary landing publishes a fixed timing-only attribute on its existing mount. */
function timingAttributeFixture(summary) {
  const writes=[],mount={innerHTML:'',setAttribute(name,value){writes.push([name,value]);}};
  renderStartupTimingDataAttribute(mount,summary);
  assert.equal(mount.innerHTML,'','no visible panel or nodes');
  assert.equal(writes.length,1);
  assert.equal(writes[0][0],'data-stephanos-startup-timing');
  assert.ok(writes[0][1].length<=220,'bounded fixed row');
  return JSON.parse(writes[0][1]);
}
test('normal timing attribute exposes only six existing measurements and finite mode without diagnostic UI',()=>{
  const {summary}=observedTimingRow({moduleAt:35.25,firstTileAt:190.75});
  const row=timingAttributeFixture({...summary,url:'fixture-private-url',storage:'fixture-private-storage',route:'fixture-private-route',arbitraryPayload:{hidden:'fixture'}});
  assert.deepEqual(row,{schemaVersion:1,mode:'ADVANCED',htmlResponseMs:10,moduleEvaluatedMs:35,discoveryMs:40,firstTileRenderMs:191,settledMs:600,visibleBootGateMs:610});
  const fallback=observedTimingRow({moduleAt:35,firstTileAt:190,mode:'FALLBACK',bootHidden:true,visible:false});
  assert.deepEqual(timingAttributeFixture(fallback.summary),{...row,mode:'FALLBACK',firstTileRenderMs:190,visibleBootGateMs:null});
});
test('normal timing attribute retains unknown values and cannot fabricate visible gate or leak malformed fields',()=>{
  const unknown={schemaVersion:1,mode:'UNKNOWN',htmlResponseMs:null,moduleEvaluatedMs:null,discoveryMs:null,firstTileRenderMs:null,settledMs:null,visibleBootGateMs:null};
  for(const summary of [null,{},observedTimingRow({moduleAt:140,firstTileAt:190}).summary,observedTimingRow({validClock:false}).summary]){
    assert.deepEqual(timingAttributeFixture(summary),unknown);
  }
  const bad={status:'SETTLED_GATE_NOT_OBSERVED',mode:'fixture-private-mode',htmlResponseMs:-1,moduleEvaluatedMs:Infinity,discoveryMs:600001,firstTileRenderMs:'fixture-private-value',settledMs:600,visibleBootGateMs:610,gateObserved:true};
  Object.defineProperty(bad,'url',{get(){throw new Error('must not read unrelated field');}});
  assert.deepEqual(timingAttributeFixture(bad),{...unknown,settledMs:600});
  assert.equal(timingAttributeFixture({...bad,status:'VISIBLE_SETTLE_GATE_OBSERVED',visibleBootGateMs:599}).visibleBootGateMs,null);
  assert.equal(timingAttributeFixture({...bad,status:'VISIBLE_SETTLE_GATE_OBSERVED',gateObserved:false}).visibleBootGateMs,null);
  assert.doesNotThrow(()=>renderStartupTimingDataAttribute(null,bad));
  assert.doesNotThrow(()=>renderStartupTimingDataAttribute({setAttribute(){throw new Error('fixture unavailable');}},bad));
});
test('root writes final timing attribute once on its existing diagnostics mount, after the original settle gate',()=>{
  const source=readFileSync(new URL('../main.js',import.meta.url),'utf8');
  const call='renderStartupTimingDataAttribute(document.getElementById("launcher-diagnostics-mount"), finalStartupTiming);';
  assert.equal(source.split(call).length,2);
  assert.ok(source.indexOf(call)>source.indexOf('startupTimingObservation.finish({ mode: startupObservationMode'));
  assert.ok(source.indexOf(call)>source.indexOf('markStartupSettled();'));
  assert.ok(source.indexOf(call)>source.indexOf('boot.style.display = "none";'));
  assert.match(source,/const finalStartupTiming = startupTimingObservation\.snapshot\(\);\s*renderStartupTimingSummary\(document\.getElementById\("launcher-startup-timing-summary"\), finalStartupTiming\);/);
  assert.match(source,/function ensureLauncherDiagnosticsMount\(\)[\s\S]*?mount\.innerHTML = "";/);
});
