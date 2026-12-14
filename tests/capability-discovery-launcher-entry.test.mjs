import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { discoverApps } from '../system/apps/app_discovery.js';
import { launchProject } from '../modules/command-deck/command-deck.js';

test('Capability Discovery is registered once and launches its existing workspace surface', async (t) => {
  const catalogue = JSON.parse(readFileSync(new URL('../apps/index.json', import.meta.url), 'utf8'));
  const manifest = JSON.parse(readFileSync(new URL('../apps/capability-radar/app.json', import.meta.url), 'utf8'));
  const registered = catalogue.filter((id) => id === 'capability-radar');
  assert.equal(registered.length, 1, 'the root launcher must discover the existing app exactly once');
  assert.equal(manifest.name, 'Capability Discovery');
  assert.equal(manifest.launcherActionLabel, 'Open Discovery');

  const origin = 'http://127.0.0.1:4173/';
  const requested = [];
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    requested.push({ input, method: options.method || 'GET' });
    if (input === './apps/index.json') return new Response(JSON.stringify(registered));
    if (input === './apps/capability-radar/app.json') return new Response(JSON.stringify(manifest));
    const entry = new URL(input, origin);
    if (options.method === 'HEAD'
      && entry.pathname === '/apps/stephanos/dist/index.html'
      && entry.searchParams.get('surface') === 'capability-radar'
      && entry.searchParams.get('destination') === 'capability-radar') {
      return new Response(null, { status: 200 });
    }
    assert.fail(`Unexpected discovery request: ${input}`);
  });

  const { apps } = await discoverApps();
  const discovered = apps.filter((app) => app.id === 'capability-radar');
  assert.equal(discovered.length, 1);
  const app = discovered[0];
  assert.equal(app.name, 'Capability Discovery');
  assert.equal(app.launcherActionLabel, 'Open Discovery');
  assert.equal(app.launchStrategy, 'workspace');
  assert.equal(app.disabled, false);
  assert.equal(app.discoveryDisabled, false);
  assert.ok(requested.some((request) => request.method === 'HEAD'));
  assert.ok(requested.every((request) => new URL(request.input, origin).origin === new URL(origin).origin),
    'discovering the tile must not probe or adopt an external capability');

  const previousWindow = globalThis.window;
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
  globalThis.window = {
    location: {
      href: origin,
      origin: new URL(origin).origin,
      pathname: '/',
      assign: () => assert.fail('Capability Discovery must open the existing workspace, not navigate the root'),
    },
    document: { querySelector: () => null },
  };
  const opened = [];
  launchProject(app, { workspace: { open: (project) => opened.push(project) } }, { type: 'user-click' });
  assert.deepEqual(opened, [app]);
  const destination = new URL(opened[0].entry, origin);
  assert.equal(destination.pathname, '/apps/stephanos/dist/index.html');
  assert.equal(destination.searchParams.get('surface'), 'capability-radar');
  assert.equal(destination.searchParams.get('destination'), 'capability-radar');
});
