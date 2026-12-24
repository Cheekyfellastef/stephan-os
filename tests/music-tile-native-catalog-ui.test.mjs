import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { getEventListeners } from 'node:events';
import { STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL } from '../shared/runtime/stephanosHomeNode.mjs';
import { AI_CANDIDATE_STATUSES, getCandidateVerificationStatus, isVerifiedCandidateTrack, hasVerifiedCatalogSpotifyTrack } from '../apps/music-tile/engine/candidateVerification.js';
import { resolveSpotifyReference, buildSpotifySearchUrl, buildYouTubeSearchUrl } from '../apps/music-tile/utils/spotifyEmbed.js';
import {
  catalogResultActionKey,
  catalogResultToMusicTileTrack,
  DEFAULT_BROWSER_TIMEOUT_MS,
  DEFAULT_PROVIDER_ATTEMPT_TIMEOUT_MS,
  findExistingCatalogTrack,
  requestNativeCatalogSearch,
} from '../apps/music-tile/engine/nativeCatalogSearch.js';

const html = await readFile(new URL('../apps/music-tile/index.html', import.meta.url), 'utf8');
const main = await readFile(new URL('../apps/music-tile/main.js', import.meta.url), 'utf8');

test('native search is in the primary experience and hides provider/setup choices', () => {
  assert.match(html, /id="native-music-search-form"/);
  assert.match(html, /Find a song, artist or sound/);
  const primaryExperience = html.slice(0, html.indexOf('<details class="advanced-studio"'));
  assert.doesNotMatch(primaryExperience, /SPOTIFY_CLIENT_SECRET|\.env|OAuth|provider selector/i);
});

test('catalog results become stable universal cards and deduplicate', () => {
  const result = { universalId: 'musicbrainz:recording:one', provider: 'musicbrainz', providerItemId: 'one', providerLabel: 'MusicBrainz', title: 'Track', artist: 'Artist' };
  const track = catalogResultToMusicTileTrack(result);
  assert.equal(track.id, 'musicbrainz:recording:one');
  assert.equal(track.candidateVerificationStatus, 'search-only');
  assert.equal(findExistingCatalogTrack([track], result), track);
  assert.equal(findExistingCatalogTrack([track], { universalId: 'spotify:track:different', provider: 'spotify', providerItemId: 'different', title: 'Track', artist: 'Artist' }), track);
});

test('catalogue action rows keep provider-specific identity when universal IDs match', () => {
  const first = { universalId: 'isrc:SAME', provider: 'spotify', providerItemId: 'track-one' };
  const second = { universalId: 'isrc:SAME', provider: 'spotify', providerItemId: 'track-two' };
  assert.notEqual(catalogResultActionKey(first), catalogResultActionKey(second));
  assert.match(main, /catalogResultActionKey\(item\) === String\(button\.dataset\.resultKey\)/);
  assert.match(main, /data-result-key="\$\{escapeHtml\(catalogResultActionKey\(result\)\)\}"/);
});

test('catalogue identity never claims browser playback verification', () => {
  const track = catalogResultToMusicTileTrack({
    universalId: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC',
    provider: 'spotify',
    providerItemId: '4uLU6hMCjMI75M1A2tKUQC',
    title: 'Enjoy the Silence',
    artist: 'Depeche Mode',
    spotifyUrl: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
    verificationStatus: 'metadata_verified',
    playbackAvailability: 'playback_unverified',
  });
  assert.equal(track.candidateVerificationStatus, 'search-only');
  assert.equal(track.verificationStatus, 'catalogue_identity_only');
  assert.equal(track.catalogVerificationStatus, 'metadata_verified');
  assert.equal(track.catalogPlaybackAvailability, 'playback_unverified');
});

test('catalogue metadata is escaped at persistent card and presence HTML sinks', () => {
  assert.match(main, /escapeHtml\(track\.artist \|\| 'Unknown Artist'\)/);
  assert.match(main, /escapeHtml\(track\.verificationNote\)/);
  assert.match(main, /escapeHtml\(item\.summary \|\| item\.kind\)/);
  assert.match(main, /escapeHtml\(item\.impact \|\| ''\)/);
});

test('browser request is bounded and uses one provider-neutral endpoint', async () => {
  let requestedUrl = '';
  const response = await requestNativeCatalogSearch('  Enjoy   the Silence  ', {
    limit: 99,
    fetchImpl: async (url) => {
      requestedUrl = url;
      return new Response(JSON.stringify({ ok: true, results: [] }));
    },
    runtimeContext: { frontendOrigin: 'http://127.0.0.1:4173' },
  });
  assert.equal(response.ok, true);
  assert.match(requestedUrl, /^http:\/\/127\.0\.0\.1:8787\/api\/music\/catalog\/search\?/);
  assert.match(requestedUrl, /limit=10/);
  assert.doesNotMatch(requestedUrl, /spotify|musicbrainz/);
});

test('browser catalogue deadline bounds both transport and response body', async () => {
  let transportSignal, bodySignal;
  const transport = await requestNativeCatalogSearch('stalled transport', {
    timeoutMs: 5,
    fetchImpl: async (_url, { signal }) => { transportSignal = signal; return new Promise(() => {}); },
  });
  assert.equal(transport.ok, false);
  assert.match(transport.error, /timed out/i);
  assert.equal(transportSignal.aborted, true);
  const body = await requestNativeCatalogSearch('stalled body', {
    timeoutMs: 5,
    fetchImpl: async (_url, { signal }) => { bodySignal = signal; return { ok: true, text: async () => new Promise(() => {}) }; },
  });
  assert.equal(body.ok, false);
  assert.match(body.error, /timed out/i);
  assert.equal(bodySignal.aborted, true);
});

test('native catalogue uses the canonical hosted bridge and rejects an absent bridge without fetching', async () => {
  let requestedUrl = '', calls = 0;
  const fetchImpl = async url => { calls++; requestedUrl = url; return new Response('{"ok":true,"results":[]}'); };
  const runtimeContext = { frontendOrigin: 'https://cheekyfellastef.github.io', hostedExecutionBridgeUrl: 'https://battle-bridge.tail.example.ts.net' };
  assert.equal((await requestNativeCatalogSearch('A song', { runtimeContext, fetchImpl })).ok, true);
  assert.equal(new URL(requestedUrl).origin, 'https://battle-bridge.tail.example.ts.net');
  await assert.rejects(requestNativeCatalogSearch('A song', {
    // The project's default bridge is this frontend itself, so there is no
    // usable separate HTTPS execution route under the canonical policy.
    fetchImpl, runtimeContext: { frontendOrigin: STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL },
  }), { code: 'hosted-backend-route-unavailable' });
  assert.equal(calls, 1);
});

test('native catalogue preserves HTTP payload errors and actual transport failures', async () => {
  const unavailable = await requestNativeCatalogSearch('A song', {
    fetchImpl: async () => new Response('{"error":"catalog provider unavailable"}', { status: 503 }),
  });
  assert.deepEqual(unavailable, { ok: false, error: 'catalog provider unavailable', results: [] });
  const emptyError = await requestNativeCatalogSearch('A song', { fetchImpl: async () => new Response('{}', { status: 500 }) });
  assert.equal(emptyError.error, 'Music search is temporarily unavailable.');
  const failure = new TypeError('actual network failure');
  await assert.rejects(requestNativeCatalogSearch('A song', { fetchImpl: async () => { throw failure; } }), error => error === failure);
});

test('native catalogue propagates caller cancellation and prevents a pre-aborted fetch', async () => {
  const controller = new AbortController(), reason = new Error('operator cancelled search');
  let began, observedSignal, calls = 0;
  const started = new Promise(resolve => { began = resolve; });
  const fetchImpl = async (_url, { signal }) => {
    calls++; observedSignal = signal; began();
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  };
  const pending = requestNativeCatalogSearch('A song', { fetchImpl, signal: controller.signal });
  await started;
  controller.abort(reason);
  await assert.rejects(pending, error => error === reason);
  assert.equal(observedSignal.aborted, true);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  await assert.rejects(requestNativeCatalogSearch('A song', { fetchImpl, signal: controller.signal }), error => error === reason);
  assert.equal(calls, 1);
});

test('default browser deadline covers Spotify and fallback provider attempts', () => {
  assert.ok(DEFAULT_BROWSER_TIMEOUT_MS > DEFAULT_PROVIDER_ATTEMPT_TIMEOUT_MS * 2);
});

test('catalogue Spotify links remain reachable without claiming browser playback', () => {
  const start = main.indexOf('function listeningCardMarkup(');
  const end = main.indexOf('\nfunction ', start + 1);
  const renderCard = new Script(`(${main.slice(start, end)})`).runInNewContext({
    resolveSpotifyReference, buildSpotifySearchUrl, buildYouTubeSearchUrl,
    AI_CANDIDATE_STATUSES, getCandidateVerificationStatus, isVerifiedCandidateTrack, hasVerifiedCatalogSpotifyTrack,
    state: { ratings: {}, tags: {}, linkMessages: {}, trackFeedback: {} },
    normalizeYouTubeUrl: () => '', escapeHtml: value => String(value ?? ''), getDisplayTrackTitle: track => track.title,
    RATING_VALUES: [], DEFAULT_POSITIVE_TRAITS: [], DEFAULT_NEGATIVE_TRAITS: [],
  });
  const track = catalogResultToMusicTileTrack({ provider: 'spotify', providerItemId: '4uLU6hMCjMI75M1A2tKUQC', title: 'Enjoy the Silence', artist: 'Depeche Mode', verificationStatus: 'metadata_verified', spotifyUrl: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' });
  const card = renderCard(track);
  assert.match(card, /href="https:\/\/open\.spotify\.com\/track\/4uLU6hMCjMI75M1A2tKUQC"/);
  assert.doesNotMatch(card, /<iframe/);
  const rejected = renderCard({ ...track, candidateVerificationStatus: AI_CANDIDATE_STATUSES.notFound });
  assert.doesNotMatch(rejected, /href="https:\/\/open\.spotify\.com\/track\//);
});

test('card insertion preserves existing player DOM instead of rebuilding playback', () => {
  const start = main.indexOf('function addNativeCatalogResultToListeningRoom');
  const end = main.indexOf('\n\nfunction insertListeningDeckCardWithoutPlaybackReset', start);
  const implementation = main.slice(start, end);
  assert.match(implementation, /insertListeningDeckCardWithoutPlaybackReset\(track\)/);
  assert.doesNotMatch(implementation, /renderListeningDeck\(\)/);
  assert.doesNotMatch(implementation, /renderAll\(/);
  const insertionStart = main.indexOf('function insertListeningDeckCardWithoutPlaybackReset');
  const insertionEnd = main.indexOf('\n\nfunction renderNativeCatalogResults', insertionStart);
  const insertion = main.slice(insertionStart, insertionEnd);
  assert.match(insertion, /document\.createElement\('div'\)/);
  assert.match(insertion, /liveDeck\.prepend\(newCard\)/);
  assert.doesNotMatch(insertion, /liveDeck\.innerHTML|replaceWith\(/);
});
