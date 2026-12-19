import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { discoverApps } from '../system/apps/app_discovery.js';
import { launchProject } from '../modules/command-deck/command-deck.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const catalogue = JSON.parse(read('../apps/index.json'));
const manifest = JSON.parse(read('../apps/vr-youtube/app.json'));
const html = read('../apps/vr-youtube/index.html');

test('the canonical launcher discovers and opens the same-origin VR YouTube tile', async (t) => {
  const ids = catalogue.filter((id) => id === 'vr-youtube');
  assert.equal(ids.length, 1);
  assert.equal(manifest.packaging, 'classic-static');
  const origin = 'https://example.invalid/stephan-os/';
  const entry = new URL('apps/vr-youtube/index.html', origin);
  const probed = [];
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    if (input === './apps/index.json') return Response.json(ids);
    if (input === './apps/vr-youtube/app.json') return Response.json(manifest);
    if (options.method === 'HEAD' && new URL(input, origin).href === entry.href) {
      probed.push(input);
      return new Response(null, { status: 200 });
    }
    assert.fail(`unexpected discovery request: ${input}`);
  });
  const { apps } = await discoverApps();
  const [app] = apps.filter((candidate) => candidate.id === 'vr-youtube');
  assert.equal(app.name, 'VR YouTube');
  assert.equal(app.launchStrategy, 'navigate');
  assert.equal(app.disabled, false);
  assert.ok(probed.length);

  const oldWindow = globalThis.window;
  t.after(() => {
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  });
  const assigned = [];
  globalThis.window = {
    location: { href: origin, origin: new URL(origin).origin, pathname: '/stephan-os/', assign: (value) => assigned.push(value) },
    document: { querySelector: () => null },
  };
  launchProject(app, { workspace: { open: () => assert.fail('expected standalone navigation') } }, { type: 'user-click' });
  assert.equal(assigned.length, 1);
  assert.equal(new URL(assigned[0]).pathname, entry.pathname);
});

test('formats are distinct, playback is outbound-only, and no prototype is advertised', () => {
  assert.match(html, /Flat · 2D[\s\S]+WhWc3b3KhnY/);
  assert.match(html, /VR180 · Uploader-reported stereo[\s\S]+Quest playback has not been checked[\s\S]+74F6lAOLtyA/);
  assert.match(html, /Prototype · Not ready to watch[\s\S]+No Stephanos-produced 3D screenings are ready for Quest yet/);
  assert.match(html, /official YouTube app[\s\S]+search the video title and select the VR180 filter/);
  assert.match(html, /href="\.\.\/\.\.\/index\.html"/);
  assert.doesNotMatch(html, /<(?:iframe|video|audio|script)\b|autoplay|rel="(?:preconnect|prefetch)"/i);
  const external = [...html.matchAll(/<a\b[^>]+href="(https:\/\/[^"]+)"[^>]*>/g)];
  assert.deepEqual(external.map((match) => new URL(match[1]).hostname), [
    'www.youtube.com', 'www.youtube.com', 'www.meta.com', 'support.google.com',
  ]);
  external.forEach(([link]) => assert.match(link, /target="_blank" rel="noopener noreferrer"/));
});
