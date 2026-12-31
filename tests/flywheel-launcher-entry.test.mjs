import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

test('apps index includes launcher-discoverable flywheel app', () => {
  const appIndex = readJson(new URL('../apps/index.json', import.meta.url));
  assert.equal(appIndex.includes('flywheel'), true);
});

test('Flywheel landing tile opens the existing canonical Flywheel workspace surface', () => {
  const appManifest = readJson(new URL('../apps/flywheel/app.json', import.meta.url));
  const html = readFileSync(new URL('../apps/flywheel/index.html', import.meta.url), 'utf8');
  const flywheelPanel = readFileSync(new URL('../stephanos-ui/src/components/FlywheelPanel.jsx', import.meta.url), 'utf8');

  assert.equal(appManifest.name, 'Flywheel');
  assert.equal(appManifest.entry, 'index.html');
  assert.equal(appManifest.role, 'FLYWHEEL_LANDING_TILE');
  assert.match(html, /\.\.\/stephanos\/dist\/index\.html/);
  assert.match(html, /searchParams\.set\('surface', 'flywheel'\)/);
  assert.match(html, /stephanosLauncherShellUrl/);
  assert.match(html, /window\.location\.replace\(destination\.href\)/);
  assert.doesNotMatch(html, /createRoot|ReactDOM|BrowserRouter|HashRouter/);
  assert.match(flywheelPanel, /panelId="flywheelPanel"/);
});

test('Flywheel browser-local iframe resolves to shipped static assets without changing canonical wiring', () => {
  const launcher = readFileSync(new URL('../apps/flywheel/index.html', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../stephanos-ui/src/components/FlywheelPanel.jsx', import.meta.url), 'utf8');
  const src = /<iframe title="OpenClaw Flywheel Learning Panel" src="([^"]+)"/.exec(panel)?.[1];
  assert.equal(new URL(src, 'http://127.0.0.1:4173/apps/stephanos/dist/index.html?surface=flywheel').pathname, '/apps/flywheel/learning-panel-v1.html');
  assert.equal(new URL(src, 'https://example.invalid/stephan-os/apps/stephanos/dist/index.html?surface=flywheel').pathname, '/stephan-os/apps/flywheel/learning-panel-v1.html');
  const frame = readFileSync(new URL('../apps/flywheel/learning-panel-v1.html', import.meta.url), 'utf8');
  assert.match(frame, /type="module" src="\.\/learning-panel-v1\.mjs"/);
  assert.match(launcher, /searchParams\.set\('surface', 'flywheel'\)/);
  assert.match(panel, /data-testid="flywheel-pane-dashboard"/);
});

test('browser learning projection reads the engine key and bounds output without storage writes', async () => {
  const { readBrowserLearningView } = await import('../apps/flywheel/learning-panel-v1.mjs');
  const engine = readFileSync(new URL('../shared/runtime/flywheelLearningEngine.mjs', import.meta.url), 'utf8');
  const key = /FLYWHEEL_STORE_KEY = '([^']+)'/.exec(engine)?.[1];
  const data = { observations: { private: ['must not be projected'] }, patterns: Array.from({ length: 10 }, () => ({ description: 'saved pattern', items: ['private file names'] })), suggestions: [{ title: 'saved suggestion', implemented: true }] };
  const v = readBrowserLearningView({
    getItem(name) { assert.equal(name, key); return JSON.stringify(data); },
    setItem() { assert.fail('panel must not write storage'); },
  });
  assert.equal(v.state, 'saved');
  assert.equal(v.patternCount, 10);
  assert.equal(v.patterns.length, 8);
  assert.deepEqual(v.suggestions, ['saved suggestion (marked implemented locally)']);
  assert.doesNotMatch(JSON.stringify(v), /private file names|must not be projected/);
});

test('browser learning distinguishes an empty profile from unreadable local evidence', async () => {
  const { readBrowserLearningView } = await import('../apps/flywheel/learning-panel-v1.mjs');
  assert.deepEqual(readBrowserLearningView({ getItem: () => null }), { state: 'empty' });
  assert.deepEqual(readBrowserLearningView({ getItem: () => 'broken JSON' }), { state: 'unavailable' });
  assert.deepEqual(readBrowserLearningView({ getItem: () => 'x'.repeat(1024 * 1024 + 1) }), { state: 'unavailable' });
  assert.deepEqual(readBrowserLearningView({ getItem() { throw Error('storage denied'); } }), { state: 'unavailable' });
});