import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { evaluateMusicCardEvidence, inspectMusicCardSnapshot, collectMusicCardEvidence,
  observeMusicCardIframeIdentity, MUSIC_CARD_PROOF_SCHEMA, MUSIC_CARD_PROOF_SCENARIO } from './music-card-browser-proof.mjs';
import { evaluateBrowserProofResult, parseBrowserProofArguments } from './browser-proof-runner.mjs';

const head = 'a'.repeat(40);
const id = '4uLU6hMCjMI75M1A2tKUQC';
const url = `https://open.spotify.com/track/${id}`;
const artwork = 'https://i.scdn.co/image/known-artwork';
function row(overrides = {}) {
  return { id: 'stored-track', eligible: true, spotify: url, youtube: '', present: true,
    links: [{ label: 'Open in Spotify', href: url }], artwork, artworkLoaded: true,
    overlay: { trackId: 'stored-track', spotifyTrackId: id, artworkUrl: artwork, source: 'spotify-oembed' },
    catalogArtwork: {}, iframeCount: 1, ...overrides };
}
function snapshot(rows = [row()]) { return { stateValid: true, cards: rows, renderedCount: rows.length }; }
function evidence() {
  const before = inspectMusicCardSnapshot(snapshot());
  const binding = { exact: true, sourceHead: head, fingerprint: 'b'.repeat(64), fileCount: 3,
    responseBinding: 'playwright-scenario-source-responses-git-blob-v2' };
  return { schemaVersion: MUSIC_CARD_PROOF_SCHEMA, collector: 'playwright-existing-music-cards-v1',
    fixtureInjected: false, realCardContextAdmitted: true, sourceHead: head, proofTarget: 'MERGED_MAIN', sourceBefore: binding,
    sourceAfter: { ...binding }, before, after: { ...before }, iframeIdentityPreserved: true,
    iframeIdentityObservation: { state: 'PRESERVED', originalCount: 1, currentCount: 1,
      connectedOriginalCount: 1, sameReferenceCount: 1 },
    consoleErrorCount: 0, pageErrorCount: 0, blocker: '' };
}
const evaluate = (value) => evaluateMusicCardEvidence(value, { expectedHead: head, proofTarget: 'MERGED_MAIN' });

test('existing verified card requires loaded artwork bound to the same exact song', () => {
  assert.equal(inspectMusicCardSnapshot(snapshot()).ok, true);
  assert.equal(evaluate(evidence()).accepted, true);
});

for (const [label, override, blocker] of [
  ['generic Spotify landing page', { links: [{ label: 'Open in Spotify', href: 'https://open.spotify.com/' }] }, 'MUSIC_EXACT_TRACK_ACTION_MISMATCH'],
  ['wrong song', { links: [{ label: 'Open in Spotify', href: `https://open.spotify.com/track/${'x'.repeat(22)}` }] }, 'MUSIC_EXACT_TRACK_ACTION_MISMATCH'],
  ['spoofed host', { links: [{ label: 'Open in Spotify', href: `${url.replace('open.spotify.com', 'open.spotify.com.attacker.test')}` }] }, 'MUSIC_EXACT_TRACK_ACTION_MISMATCH'],
  ['embedded credentials', { links: [{ label: 'Open in Spotify', href: url.replace('https://', 'https://user:pass@') }] }, 'MUSIC_EXACT_TRACK_ACTION_MISMATCH'],
  ['redundant generic search', { links: [row().links[0], { label: 'Find on Spotify', href: 'https://open.spotify.com/search/test' }] }, 'MUSIC_REDUNDANT_SEARCH_ACTION'],
  ['unloaded artwork', { artworkLoaded: false }, 'MUSIC_ARTWORK_MISSING_UNLOADED_OR_IDENTITY_UNBOUND'],
  ['missing artwork panel', { artwork: '', artworkLoaded: false }, 'MUSIC_ARTWORK_MISSING_UNLOADED_OR_IDENTITY_UNBOUND'],
  ['untrusted artwork', { artwork: 'https://i.scdn.co.attacker.test/cover' }, 'MUSIC_ARTWORK_MISSING_UNLOADED_OR_IDENTITY_UNBOUND'],
  ['stale overlay', { overlay: { ...row().overlay, spotifyTrackId: 'x'.repeat(22) } }, 'MUSIC_ARTWORK_MISSING_UNLOADED_OR_IDENTITY_UNBOUND'],
  ['identity-mismatched overlay', { overlay: { ...row().overlay, trackId: 'other-card' } }, 'MUSIC_ARTWORK_MISSING_UNLOADED_OR_IDENTITY_UNBOUND'],
  ['missing card DOM', { present: false }, 'MUSIC_CARD_DOM_INCOMPLETE'],
  ['unverified exact action', { eligible: false }, 'MUSIC_EXACT_TRACK_ACTION_MISMATCH'],
  ['unverified artwork', { eligible: false, links: [{ label: 'Find on Spotify', href: 'https://open.spotify.com/search/test' }] }, 'MUSIC_UNVERIFIED_SPOTIFY_ARTWORK_VISIBLE'],
]) test(`rejects ${label}`, () => {
  assert.equal(inspectMusicCardSnapshot(snapshot([row(override)])).blocker, blocker);
});

test('metadata-verified catalogue artwork can supply the same identity-bound image', () => {
  const catalogArtwork = { provider: 'spotify', id, status: 'metadata_verified', source: 'spotify-catalogue', url: artwork,
    linkSource: 'native-catalog-search' };
  assert.equal(inspectMusicCardSnapshot(snapshot([row({ overlay: null, catalogArtwork })])).ok, true);
});

test('unresolved cards may retain honest searches alongside a verified sample', () => {
  const unresolved = row({ id: 'unresolved', spotify: '', eligible: false, artwork: '', artworkLoaded: false,
    iframeCount: 0, links: [{ label: 'Find on Spotify', href: 'https://open.spotify.com/search/test' }] });
  assert.equal(inspectMusicCardSnapshot(snapshot([row(), unresolved])).ok, true);
  assert.equal(inspectMusicCardSnapshot(snapshot([row(), { ...unresolved, links: [] }])).ok, false);
});

test('unresolved search controls cannot masquerade as links to arbitrary sites', () => {
  const unresolved = row({ id: 'unresolved', spotify: '', eligible: false, artwork: '', artworkLoaded: false,
    iframeCount: 0, links: [{ label: 'Find on Spotify', href: 'https://attacker.test/search/test' }] });
  assert.equal(inspectMusicCardSnapshot(snapshot([row(), unresolved])).blocker, 'MUSIC_SEARCH_ACTION_INVALID');
});

test('empty, oversized, duplicate, missing and malformed observations never pass vacuously', () => {
  for (const value of [null, {}, snapshot([]), snapshot([null]), snapshot([row(), row()]),
    snapshot(Array.from({ length: 21 }, (_, i) => row({ id: String(i) }))),
    snapshot([row({ links: [null] })]), { ...snapshot(), renderedCount: 0 }]) {
    assert.equal(inspectMusicCardSnapshot(value).ok, false);
  }
});

test('sanitized snapshot evidence contains only counts and a digest', () => {
  const result = inspectMusicCardSnapshot(snapshot());
  const serialized = JSON.stringify(result);
  for (const secret of [url, artwork, 'stored-track', id]) assert.equal(serialized.includes(secret), false);
  assert.match(result.fingerprint, /^[0-9a-f]{64}$/);
});

test('rejects stale heads, fixture proof, source drift, reload drift, replaced frames and browser errors', () => {
  const cases = [
    { sourceHead: 'c'.repeat(40) }, { fixtureInjected: true }, { realCardContextAdmitted: false }, { proofTarget: 'PULL_REQUEST_HEAD' },
    { sourceBefore: null }, { sourceAfter: { ...evidence().sourceAfter, exact: false } },
    { sourceAfter: { ...evidence().sourceAfter, fingerprint: 'c'.repeat(64) } },
    { after: { ...evidence().after, fingerprint: 'c'.repeat(64) } },
    { iframeIdentityPreserved: false }, { consoleErrorCount: 1 }, { pageErrorCount: 1 },
    { before: { ...evidence().before, count: 0 } }, { blocker: 'MUSIC_REAL_CARDS_UNAVAILABLE_OR_OUT_OF_BOUNDS' },
  ];
  for (const changes of cases) assert.equal(evaluate({ ...evidence(), ...changes }).accepted, false);
  assert.equal(evaluate(null).accepted, false);
});

test('new scenario is admitted by the runner but cannot pass with missing evidence', () => {
  assert.equal(parseBrowserProofArguments(['--expected-head', head, '--proof-scenario', MUSIC_CARD_PROOF_SCENARIO]).ok, true);
  const result = evaluateBrowserProofResult({ browserAutomationAvailable: true,
    checks: { runtimeReachable: true, runtimeSourceHead: head } }, {
    expectedHead: head, proofScenario: MUSIC_CARD_PROOF_SCENARIO, proofTarget: 'MERGED_MAIN',
  });
  assert.equal(result.scenarioEvidenceAccepted, false);
  assert.equal(result.mergeReady, false);
});

test('collector refuses arbitrary URL or missing binding without touching the browser', async () => {
  let touched = false;
  const page = { route() { touched = true; } };
  for (const runtime of ['https://example.com', 'http://127.0.0.1:8787', 'http://user:pass@127.0.0.1:4173']) {
    const result = await collectMusicCardEvidence(page, runtime, { expectedHead: head, bindSourceResponses() {} });
    assert.equal(result.blocker, 'MUSIC_CARD_FIXED_LOCAL_ROUTE_REQUIRED');
  }
  assert.equal(touched, false);
});

test('fresh or unqualified contexts cannot become real-profile proof even when populated', async () => {
  let touched = false;
  const page = { route() { touched = true; } };
  const result = await collectMusicCardEvidence(page, 'http://127.0.0.1:4173/apps/stephanos/dist/index.html', {
    expectedHead: head, bindSourceResponses() {},
  });
  assert.equal(result.blocker, 'MUSIC_REAL_CARD_CONTEXT_NOT_ADMITTED');
  assert.equal(evaluate(result).accepted, false);
  assert.equal(touched, false);
});

// These are deterministic callback inputs, not an actual DOM/native acceptance
// claim. The same exported production function is also exercised in real DOM
// fixtures during the source-bound browser proof.
function observe(original, current) {
  return vm.runInNewContext('(' + observeMusicCardIframeIdentity.toString() + ')', {
    document: { querySelectorAll(selector) { assert.equal(selector, '#listening-deck iframe'); return current; } },
  })(original);
}

test('iframe callback never promotes absent, zero or oversized observations', () => {
  for (const [original, current] of [[null, []], [undefined, []], [[], []], [[], [{ isConnected: true }]],
    [Array.from({ length: 41 }, () => ({ isConnected: true })), []],
    [[], Array.from({ length: 41 }, () => ({ isConnected: true }))]]) {
    assert.equal(observe(original, current).state, 'UNKNOWN');
  }
});

test('iframe callback distinguishes positive exact nodes from changed or disconnected nodes', () => {
  const first = { isConnected: true }, second = { isConnected: true };
  const same = observe([first, second], [first, second]);
  assert.deepEqual({ ...same }, { state: 'PRESERVED', originalCount: 2, currentCount: 2,
    connectedOriginalCount: 2, sameReferenceCount: 2 });
  for (const current of [[], [first], [second, first], [first, { isConnected: true }], [first, second, {}]]) {
    assert.equal(observe([first, second], current).state, 'CHANGED');
  }
  first.isConnected = false;
  assert.equal(observe([first, second], [first, second]).state, 'CHANGED');
});

test('metadata-only cards remain valid card samples but cannot establish iframe preservation', () => {
  const before = inspectMusicCardSnapshot(snapshot([row({ iframeCount: 0 })]));
  assert.equal(before.ok, true);
  assert.equal(before.iframeCount, 0);
  const value = { ...evidence(), before, after: { ...before },
    iframeIdentityObservation: { state: 'UNKNOWN', originalCount: 0, currentCount: 0,
      connectedOriginalCount: 0, sameReferenceCount: 0 } };
  for (const iframeIdentityPreserved of [true, false]) {
    const result = evaluate({ ...value, iframeIdentityPreserved });
    assert.equal(result.accepted, false);
    assert.ok(result.blocking.includes('MUSIC_CARD_IFRAME_OBSERVATION_UNAVAILABLE'));
  }
});

test('boolean true without a positive consistent own-data witness cannot prove iframe identity', () => {
  const valid = evidence().iframeIdentityObservation;
  const malformed = [undefined, null, {}, [], Object.create(valid), Object.assign([], valid),
    { ...valid, state: 'UNKNOWN' }, { ...valid, state: 'CHANGED' },
    { ...valid, originalCount: 0 }, { ...valid, currentCount: 0 },
    { ...valid, connectedOriginalCount: 0 }, { ...valid, sameReferenceCount: 0 },
    { ...valid, sameReferenceCount: 2 }, { ...valid, connectedOriginalCount: 2 }];
  for (const key of ['originalCount', 'currentCount', 'connectedOriginalCount', 'sameReferenceCount']) {
    for (const value of [-1, 41, 1.5, NaN, Infinity, '1', true, null, undefined]) malformed.push({ ...valid, [key]: value });
  }
  for (const iframeIdentityObservation of malformed) {
    assert.equal(evaluate({ ...evidence(), iframeIdentityObservation }).accepted, false);
  }
  const wrongSample = { ...valid, originalCount: 2, currentCount: 2, connectedOriginalCount: 2, sameReferenceCount: 2 };
  assert.ok(evaluate({ ...evidence(), iframeIdentityObservation: wrongSample }).blocking.includes('MUSIC_CARD_IFRAME_SAMPLE_MISMATCH'));
  assert.equal(evaluate({ ...evidence(), iframeIdentityPreserved: false }).accepted, false);
});

test('own-data evidence accepts JSON/null-prototype records and rejects inherited/accessor/coercion facts without execution', () => {
  assert.equal(evaluate(JSON.parse(JSON.stringify(evidence()))).accepted, true);
  const nullRecord = (value) => Object.assign(Object.create(null), value);
  const positive = evidence();
  for (const key of ['before', 'after', 'sourceBefore', 'sourceAfter', 'iframeIdentityObservation']) positive[key] = nullRecord(positive[key]);
  assert.equal(evaluate(nullRecord(positive)).accepted, true);
  assert.equal(evaluate(Object.create(evidence())).accepted, false);
  assert.equal(evaluate(Object.assign([], evidence())).accepted, false);
  let invoked = 0;
  for (const [parent, key] of [['iframeIdentityObservation', 'originalCount'], ['before', 'iframeCount'],
    ['sourceBefore', 'exact']]) {
    const value = evidence();
    Object.defineProperty(value[parent], key, { get() { invoked += 1; return 1; } });
    assert.equal(evaluate(value).accepted, false);
  }
  const value = evidence();
  Object.defineProperty(value, 'realCardContextAdmitted', { get() { invoked += 1; return true; } });
  assert.equal(evaluate(value).accepted, false);
  const coercion = { toString() { invoked += 1; return 'b'.repeat(64); } };
  assert.equal(evaluate({ ...evidence(), sourceBefore: { ...evidence().sourceBefore, fingerprint: coercion } }).accepted, false);
  assert.equal(evaluate({ ...evidence(), blocker: coercion }).accepted, false);
  assert.equal(invoked, 0);
});

test('snapshot observation rejects inherited/accessor facts and sparse arrays without reading them', () => {
  let invoked = 0;
  const accessorRow = row();
  Object.defineProperty(accessorRow, 'iframeCount', { get() { invoked += 1; return 1; } });
  const coercionRow = row({ spotify: { toString() { invoked += 1; return url; } } });
  const accessorRows = [];
  Object.defineProperty(accessorRows, '0', { get() { invoked += 1; return row(); } });
  const sparseRows = new Array(1);
  for (const value of [Object.create(snapshot()), snapshot([Object.create(row())]), snapshot([accessorRow]),
    snapshot([coercionRow]), { ...snapshot(), cards: accessorRows }, { ...snapshot(), cards: sparseRows }]) {
    assert.equal(inspectMusicCardSnapshot(value).ok, false);
  }
  assert.equal(invoked, 0);
});

test('proxy observations including revoked proxies fail closed without invoking traps', () => {
  let invoked = 0;
  const proxy = new Proxy({}, { get() { invoked += 1; }, getPrototypeOf() { invoked += 1; },
    getOwnPropertyDescriptor() { invoked += 1; } });
  const revoked = Proxy.revocable([], {}); revoked.revoke();
  for (const value of [proxy, revoked.proxy]) {
    assert.equal(evaluate(value).accepted, false);
    assert.equal(evaluate({ ...evidence(), iframeIdentityObservation: value }).accepted, false);
    assert.equal(inspectMusicCardSnapshot(value).ok, false);
    assert.equal(inspectMusicCardSnapshot({ ...snapshot(), cards: value }).ok, false);
  }
  assert.equal(invoked, 0);
});

test('bounded witness property: preservation requires positive complete connected same-reference observations', () => {
  for (let originalCount = 0; originalCount <= 5; originalCount += 1) {
    for (let currentCount = 0; currentCount <= 5; currentCount += 1) {
      for (let connectedOriginalCount = 0; connectedOriginalCount <= originalCount; connectedOriginalCount += 1) {
        for (let sameReferenceCount = 0; sameReferenceCount <= Math.min(originalCount, currentCount); sameReferenceCount += 1) {
          const preserved = originalCount > 0 && originalCount === currentCount
            && connectedOriginalCount === originalCount && sameReferenceCount === originalCount;
          const state = originalCount === 0 ? 'UNKNOWN' : preserved ? 'PRESERVED' : 'CHANGED';
          const value = evidence();
          value.before = { ...value.before, count: 20, iframeCount: originalCount };
          value.after = { ...value.before };
          value.iframeIdentityObservation = { state, originalCount, currentCount, connectedOriginalCount, sameReferenceCount };
          value.iframeIdentityPreserved = preserved;
          assert.equal(evaluate(value).accepted, preserved);
        }
      }
    }
  }
  const boundary = evidence();
  boundary.before = { ...boundary.before, count: 20, iframeCount: 40 };
  boundary.after = { ...boundary.before };
  boundary.iframeIdentityObservation = { state: 'PRESERVED', originalCount: 40, currentCount: 40,
    connectedOriginalCount: 40, sameReferenceCount: 40 };
  assert.equal(evaluate(boundary).accepted, true);
});
