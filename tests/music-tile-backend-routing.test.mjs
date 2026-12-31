import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { requestStephanosBackend } from '../shared/runtime/backendClient.mjs';
import { STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL } from '../shared/runtime/stephanosHomeNode.mjs';
import { runCatalogLinkContinuityPass } from '../apps/music-tile/engine/nativeCatalogLinkContinuity.js';
import { runSpotifyOembedArtworkPass } from '../apps/music-tile/engine/catalogArtworkContinuity.js';
import { resolveUnlinkedDeckTracks } from '../apps/music-tile/engine/nativeCatalogAutoApply.js';
import { DEFAULT_BROWSER_TIMEOUT_MS, DEFAULT_PROVIDER_ATTEMPT_TIMEOUT_MS } from '../apps/music-tile/engine/nativeCatalogSearch.js';

const main = await readFile(new URL('../apps/music-tile/main.js', import.meta.url), 'utf8');

// Execute the actual request-bearing handlers without booting the unrelated
// Music DOM, memory bridge, timers and playback surfaces.
function mainHandler(name, context) {
  const start = main.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `Missing handler ${name}`);
  const tail = main.slice(start);
  const next = tail.slice(1).search(/\n(?:async )?function /);
  assert.ok(next >= 0, `Missing handler boundary ${name}`);
  return new Script(`(${tail.slice(0, next + 1)})`).runInNewContext(context);
}

function harness(runtimeContext, fetchImpl, onRequest = () => {}) {
  const events = [], writes = [];
  const context = {
    ui: { status: {}, assistedSetupStatus: {}, assistedSetupPlan: {} },
    integrationSetupSnapshot: null,
    state: { appliedSpotifyLinkRequestIds: [], linkMessages: {} },
    musicOperationGeneration: 0,
    DEFAULT_BROWSER_TIMEOUT_MS,
    isCurrentMusicOperation: generation => generation === context.musicOperationGeneration,
    emitPresenceEvent: event => events.push(event),
    saveState: () => writes.push(true),
    requestStephanosBackend: options => { onRequest(options); return requestStephanosBackend({ ...options, runtimeContext, fetchImpl }); },
  };
  return { context, events, writes, call: name => mainHandler(name, context) };
}

const operations = ['refreshIntegrationSetupStatus', 'testSpotifyCatalogSetup', 'searchSpotifyCatalogForTrack', 'refreshVerifiedSpotifyLinks'];
const searchTrack = { artist: 'Artist & Name', title: 'Track / Name' };

for (const [label, runtimeContext, expectedOrigin] of [
  ['local 4173 frontend', { frontendOrigin: 'http://127.0.0.1:4173', bridgeUrl: 'http://192.168.0.198:8787' }, 'http://127.0.0.1:8787'],
  ['hosted frontend', { frontendOrigin: 'https://cheekyfellastef.github.io', hostedExecutionBridgeUrl: 'https://battle-bridge.tail.example.ts.net' }, 'https://battle-bridge.tail.example.ts.net'],
]) test(`Music setup, Spotify search and verified link handlers use the canonical route from ${label}`, async () => {
  const calls = [];
  const h = harness(runtimeContext, async (url, options) => {
    calls.push({ url: new URL(url), options });
    const payload = new URL(url).pathname === '/api/setup/integrations'
      ? { integrations: [{ id: 'spotify-catalog', configured: true, status: 'configured', requiredSecretPresence: {} }] }
      : new URL(url).pathname === '/api/music/spotify/verified-links'
        ? { candidates: [] } : { configured: true, results: [] };
    return new Response(JSON.stringify(payload));
  });
  await h.call(operations[0])();
  await h.call(operations[1])();
  const search = await h.call(operations[2])(searchTrack);
  await h.call(operations[3])();
  assert.deepEqual(calls.map(({ url }) => url.origin), Array(4).fill(expectedOrigin));
  assert.deepEqual(calls.map(({ url }) => url.pathname), ['/api/setup/integrations', '/api/music/spotify/search', '/api/music/spotify/search', '/api/music/spotify/verified-links']);
  assert.equal(calls[1].url.searchParams.get('q'), 'Sevdaliza Save Me');
  assert.equal(calls[1].url.searchParams.get('limit'), '1');
  assert.equal(calls[2].url.searchParams.get('q'), 'Artist & Name Track / Name');
  assert.equal(calls[2].url.searchParams.get('limit'), '10');
  assert.equal(search.payload.configured, true);
  assert.equal(h.context.ui.status.textContent, 'Spotify resolver test passed.');
  assert.ok(h.events.some(event => event.kind === 'setup.spotify_catalog_test_passed'));
  assert.equal(h.writes.length, 1);
  for (const { options } of calls) {
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.Accept, 'application/json');
  }
});

test('Music hosted handlers do not fall back to frontend API paths when no execution bridge exists', async () => {
  let fetches = 0;
  const h = harness({ frontendOrigin: STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL }, async () => { fetches++; throw Error('Must not fetch'); });
  await h.call(operations[0])();
  await h.call(operations[1])();
  await assert.rejects(h.call(operations[2])(searchTrack), { code: 'hosted-backend-route-unavailable' });
  await h.call(operations[3])();
  assert.equal(fetches, 0);
  assert.match(h.context.ui.assistedSetupStatus.textContent, /Assisted Setup unavailable/);
  assert.ok(h.events.some(event => event.kind === 'setup.spotify_catalog_test_failed' && /No hosted Stephanos HTTPS execution bridge/.test(event.impact)));
  assert.equal(h.writes.length, 0);
});

test('Music handlers retain actual HTTP failures and cannot report a setup error as a successful test', async () => {
  const h = harness({ frontendOrigin: 'http://127.0.0.1:4173' }, async () => new Response('{"error":"Spotify credentials expired"}', { status: 503 }));
  await h.call('testSpotifyCatalogSetup')();
  await assert.rejects(h.call('searchSpotifyCatalogForTrack')(searchTrack), error => error.status === 503 && error.message === 'Spotify credentials expired');
  await h.call('refreshVerifiedSpotifyLinks')();
  assert.equal(h.events.length, 1);
  assert.equal(h.events[0].kind, 'setup.spotify_catalog_test_failed');
  assert.equal(h.events[0].impact, 'Spotify credentials expired');
  assert.equal(h.writes.length, 0);
});

test('foreground Spotify search and setup allow both provider stages and complete beyond the generic five-second budget', async () => {
  const budgets = [], signals = [];
  const h = harness({ frontendOrigin: 'http://127.0.0.1:4173' }, (_url, { signal }) => {
    signals.push(signal);
    return new Promise((resolve, reject) => {
      const abort = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort);
        resolve(new Response('{"configured":true,"results":[]}'));
      }, 5500);
      signal.addEventListener('abort', abort, { once: true });
    });
  }, options => budgets.push(options.timeoutMs));
  const [search] = await Promise.all([
    h.call('searchSpotifyCatalogForTrack')(searchTrack),
    h.call('testSpotifyCatalogSetup')(),
  ]);
  assert.equal(search.payload.configured, true);
  assert.equal(h.context.ui.status.textContent, 'Spotify resolver test passed.');
  assert.equal(budgets.length, 2);
  // Spotify may acquire a fresh token before its separate search stage.
  assert.ok(budgets.every(ms => Number.isFinite(ms) && ms >= DEFAULT_PROVIDER_ATTEMPT_TIMEOUT_MS * 2));
  assert.ok(signals.every(signal => !signal.aborted));
});

test('verified link readback cannot mutate Music state after its operation generation changes', async () => {
  let finish;
  const h = harness({ frontendOrigin: 'http://127.0.0.1:4173' }, () => new Promise(resolve => { finish = resolve; }));
  const pending = h.call('refreshVerifiedSpotifyLinks')();
  h.context.musicOperationGeneration++;
  finish(new Response('{"candidates":[]}'));
  await pending;
  assert.equal(h.writes.length, 0);
});

const STORAGE_KEY = 'stephanos.musicTile.dashboardState.v1';
const OVERLAY_KEY = 'stephanos.musicTile.spotifyOembedArtwork.v1';
const SPOTIFY_ID = '4uLU6hMCjMI75M1A2tKUQC';
const ARTWORK = 'https://i.scdn.co/image/ab67616d00001e02ccdd';
let sequence = 0;
function continuityState({ linked = false } = {}) {
  const track = { id: `backend-routing-${++sequence}`, artist: 'Depeche Mode', title: 'Enjoy the Silence',
    ...(linked ? { spotifyUrl: `https://open.spotify.com/track/${SPOTIFY_ID}`, candidateVerificationStatus: 'verified' } : {}) };
  const values = new Map([[STORAGE_KEY, JSON.stringify({ listeningDeck: [track], ratings: { [track.id]: 2 }, tags: {} })]]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  // An already mounted artwork slot is sufficient; no document or player is booted.
  const image = { src: '', alt: '', getAttribute(name) { return this[name] || ''; } }, title = {};
  const panel = { dataset: {}, querySelector: selector => selector === 'img' ? image : title };
  const card = { querySelector: () => panel };
  const input = { getAttribute: () => `spotify-${track.id}`, closest: () => card };
  const root = { querySelectorAll: selector => selector === '[data-link-input]' ? [input] : [] };
  return { track, storage, root, image, values };
}
function catalogPayload(track) {
  return { ok: true, results: [{ provider: 'spotify', providerItemId: SPOTIFY_ID, verificationStatus: 'metadata_verified',
    artist: track.artist, title: track.title, spotifyUrl: `https://open.spotify.com/track/${SPOTIFY_ID}`, artworkUrl: ARTWORK }] };
}

for (const [label, runtimeContext, origin] of [
  ['local', { frontendOrigin: 'http://127.0.0.1:4173' }, 'http://127.0.0.1:8787'],
  ['hosted', { frontendOrigin: 'https://cheekyfellastef.github.io', hostedExecutionBridgeUrl: 'https://battle-bridge.tail.example.ts.net' }, 'https://battle-bridge.tail.example.ts.net'],
]) test(`all background Music consumers use the canonical ${label} backend and retain verified evidence`, async () => {
  const requests = [];
  const youtube = continuityState(), automatic = continuityState(), artwork = continuityState({ linked: true });
  const youtubeResult = { provider: 'youtube', providerItemId: 'dQw4w9WgXcQ', verificationStatus: 'metadata_verified', youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' };
  const fetchImpl = async (url, options) => {
    const request = new URL(url); requests.push({ request, options });
    const payload = request.pathname.endsWith('/oembed-artwork') ? { ok: true, trackId: SPOTIFY_ID, artworkUrl: ARTWORK }
      : request.pathname.endsWith('/resolve-track') ? { ok: true, result: youtubeResult }
        : request.searchParams.get('q').includes(automatic.track.artist) && requests.length > 2 ? catalogPayload(automatic.track) : { ok: true, results: [] };
    return new Response(JSON.stringify(payload));
  };
  let youtubeApplied;
  const link = await runCatalogLinkContinuityPass({ storage: youtube.storage, runtimeContext, fetchImpl,
    applyYouTubeEnrichment: detail => { youtubeApplied = detail; return { ok: true, changed: true }; }, retryDelays: [0] });
  assert.equal(link.resolvedCount, 1);
  assert.equal(youtubeApplied.youtubeUrl, youtubeResult.youtubeUrl);
  const auto = await resolveUnlinkedDeckTracks({ storage: automatic.storage, runtimeContext, fetchImpl });
  assert.equal(auto.resolvedCount, 1);
  assert.equal(JSON.parse(automatic.storage.getItem(STORAGE_KEY)).listeningDeck[0].spotifyUrl, `https://open.spotify.com/track/${SPOTIFY_ID}`);
  const art = await runSpotifyOembedArtworkPass({ ...artwork, runtimeContext, fetchImpl });
  assert.equal(art.hydratedCount, 1);
  assert.equal(artwork.image.src, ARTWORK);
  assert.equal(JSON.parse(artwork.storage.getItem(OVERLAY_KEY)).entries[artwork.track.id].spotifyTrackId, SPOTIFY_ID);
  assert.deepEqual(requests.map(({ request }) => request.origin), Array(4).fill(origin));
  assert.deepEqual(requests.map(({ request }) => request.pathname), ['/api/music/catalog/search', '/api/music/youtube/resolve-track', '/api/music/catalog/search', '/api/music/spotify/oembed-artwork']);
  assert.equal(requests[1].request.searchParams.get('artist'), youtube.track.artist);
  assert.equal(requests[1].request.searchParams.get('title'), youtube.track.title);
  assert.equal(requests[3].request.searchParams.get('trackId'), SPOTIFY_ID);
});

test('background Music consumers keep missing-route and HTTP failures soft without applying unproven evidence', async () => {
  for (const runtimeContext of [{ frontendOrigin: STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL }, { frontendOrigin: 'http://127.0.0.1:4173' }]) {
    let calls = 0, applied = 0;
    const fetchImpl = async () => { calls++; return new Response('{"error":"provider unavailable"}', { status: 503 }); };
    const youtube = continuityState(), automatic = continuityState(), artwork = continuityState({ linked: true });
    const link = await runCatalogLinkContinuityPass({ storage: youtube.storage, runtimeContext, fetchImpl,
      applyEnrichment: () => { applied++; }, applyYouTubeEnrichment: () => { applied++; } });
    const auto = await resolveUnlinkedDeckTracks({ storage: automatic.storage, runtimeContext, fetchImpl });
    const art = await runSpotifyOembedArtworkPass({ ...artwork, runtimeContext, fetchImpl });
    assert.equal(link.resolvedCount + auto.resolvedCount + art.hydratedCount, 0);
    assert.equal(applied, 0);
    assert.equal(artwork.storage.getItem(OVERLAY_KEY), null);
    assert.equal(calls, runtimeContext.frontendOrigin === STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL ? 0 : 4);
  }
});

test('background consumers abort actual transport or body reads at their existing deadlines', async () => {
  const runtimeContext = { frontendOrigin: 'http://127.0.0.1:4173' };
  for (const stage of ['transport', 'body']) {
    let observedSignal;
    const fetchImpl = async (_url, { signal }) => {
      observedSignal = signal;
      const stalled = () => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      return stage === 'transport' ? stalled() : { ok: true, text: stalled };
    };
    const automatic = continuityState();
    assert.equal((await resolveUnlinkedDeckTracks({ storage: automatic.storage, runtimeContext, fetchImpl, timeoutMs: 5 })).resolvedCount, 0);
    assert.equal(observedSignal.aborted, true);
    const artwork = continuityState({ linked: true });
    assert.equal((await runSpotifyOembedArtworkPass({ ...artwork, runtimeContext, fetchImpl, timeoutMs: 5 })).hydratedCount, 0);
    assert.equal(observedSignal.aborted, true);
  }
  const youtube = continuityState(); let youtubeSignal;
  const link = await runCatalogLinkContinuityPass({ storage: youtube.storage, runtimeContext, timeoutMs: 1,
    fetchImpl: async (url, { signal }) => {
      if (new URL(url).pathname.endsWith('/catalog/search')) return new Response('{"ok":true,"results":[]}');
      youtubeSignal = signal;
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    } });
  assert.equal(link.resolvedCount, 0);
  assert.equal(youtubeSignal.aborted, true);
});

test('successful responses cannot apply mismatched artwork, unverified video or a rejected concurrent identity', async () => {
  const runtimeContext = { frontendOrigin: 'http://127.0.0.1:4173' };
  const artwork = continuityState({ linked: true });
  const art = await runSpotifyOembedArtworkPass({ ...artwork, runtimeContext,
    fetchImpl: async () => new Response(JSON.stringify({ ok: true, trackId: 'wrong-track', artworkUrl: ARTWORK })) });
  assert.equal(art.hydratedCount, 0);
  assert.equal(artwork.storage.getItem(OVERLAY_KEY), null);
  const changedArtwork = continuityState({ linked: true });
  const changedArt = await runSpotifyOembedArtworkPass({ ...changedArtwork, runtimeContext, fetchImpl: async () => {
    const snapshot = JSON.parse(changedArtwork.storage.getItem(STORAGE_KEY));
    snapshot.listeningDeck[0].spotifyUrl = 'https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b';
    changedArtwork.storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    return new Response(JSON.stringify({ ok: true, trackId: SPOTIFY_ID, artworkUrl: ARTWORK }));
  } });
  assert.equal(changedArt.hydratedCount, 0);
  assert.equal(changedArtwork.storage.getItem(OVERLAY_KEY), null);
  const youtube = continuityState(); let applied = 0;
  const link = await runCatalogLinkContinuityPass({ storage: youtube.storage, runtimeContext,
    fetchImpl: async url => new Response(JSON.stringify(new URL(url).pathname.endsWith('/catalog/search') ? { ok: true, results: [] }
      : { ok: true, result: { provider: 'youtube', verificationStatus: 'unverified', youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } })),
    applyYouTubeEnrichment: () => { applied++; } });
  assert.equal(link.resolvedCount, 0);
  assert.equal(applied, 0);
  const automatic = continuityState();
  const auto = await resolveUnlinkedDeckTracks({ storage: automatic.storage, runtimeContext, fetchImpl: async () => {
    const snapshot = JSON.parse(automatic.storage.getItem(STORAGE_KEY));
    snapshot.listeningDeck[0].candidateVerificationStatus = 'not-found';
    automatic.storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    return new Response(JSON.stringify(catalogPayload(automatic.track)));
  } });
  assert.equal(auto.resolvedCount, 0);
  assert.equal(JSON.parse(automatic.storage.getItem(STORAGE_KEY)).listeningDeck[0].spotifyUrl, undefined);
});
