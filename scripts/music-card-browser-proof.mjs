import { createHash } from 'node:crypto';
import { types } from 'node:util';

export const MUSIC_CARD_PROOF_SCENARIO = 'MUSIC_CARDS_ARTWORK_EXACT_LINKS';
export const MUSIC_CARD_PROOF_SCHEMA = 'stephanos.browser-scenario-evidence.music-cards.v1';
const SOURCE_BINDING = 'playwright-scenario-source-responses-git-blob-v2';
const SHA = /^[0-9a-f]{40}$/;
const HASH = /^[0-9a-f]{64}$/;
const MAX_CARDS = 20;
const MAX_IFRAMES = MAX_CARDS * 2;

// These are browser observations, not a new native-context admission contract.
// Read only own data fields so malformed evidence cannot supply inherited facts,
// run accessors or coerce objects into an accepted observation.
function observationRecord(value) {
  if (!value || typeof value !== 'object' || types.isProxy(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null ? value : null;
}

function ownData(record, key) {
  if (!record) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
}

function observationList(value, maximum) {
  if (!value || typeof value !== 'object' || types.isProxy(value) || !Array.isArray(value)) return null;
  const length = ownData(value, 'length');
  if (!Number.isSafeInteger(length) || length < 0 || length > maximum) return null;
  const rows = [];
  for (let index = 0; index < length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) return null;
    rows.push(descriptor.value);
  }
  return rows;
}

function cardObservation(value) {
  const record = observationRecord(value);
  if (!record) return null;
  const links = observationList(ownData(record, 'links'), 8);
  if (!links) return null;
  const fields = ['id', 'eligible', 'spotify', 'youtube', 'present', 'artwork', 'artworkLoaded', 'iframeCount'];
  const result = Object.fromEntries(fields.map((key) => [key, ownData(record, key)]));
  if (['id', 'spotify', 'youtube', 'artwork'].some((key) => typeof result[key] !== 'string')
    || ['eligible', 'present', 'artworkLoaded'].some((key) => typeof result[key] !== 'boolean')) return null;
  result.links = links.map((link) => {
    const item = observationRecord(link);
    return { label: ownData(item, 'label'), href: ownData(item, 'href') };
  });
  for (const [key, names] of [
    ['overlay', ['trackId', 'spotifyTrackId', 'source', 'artworkUrl']],
    ['catalogArtwork', ['provider', 'id', 'status', 'source', 'url', 'linkSource']],
  ]) {
    const item = observationRecord(ownData(record, key));
    result[key] = Object.fromEntries(names.map((name) => [name, ownData(item, name)]));
  }
  return result;
}

// Runs in the page against retained DOM handles. A missing or oversized sample
// is UNKNOWN; never clip a sample and promote the clipped portion to proof.
export function observeMusicCardIframeIdentity(original) {
  const unknown = { state: 'UNKNOWN', originalCount: null, currentCount: null,
    connectedOriginalCount: 0, sameReferenceCount: 0 };
  const nodes = document.querySelectorAll('#listening-deck iframe');
  if (!Array.isArray(original) || original.length > 40 || nodes.length > 40) return unknown;
  const originalCount = original.length;
  const currentCount = nodes.length;
  let connectedOriginalCount = 0;
  let sameReferenceCount = 0;
  for (let index = 0; index < originalCount; index += 1) {
    if (original[index]?.isConnected === true) connectedOriginalCount += 1;
    if (original[index] === nodes[index]) sameReferenceCount += 1;
  }
  const preserved = originalCount > 0 && originalCount === currentCount
    && connectedOriginalCount === originalCount && sameReferenceCount === originalCount;
  return { state: originalCount === 0 ? 'UNKNOWN' : preserved ? 'PRESERVED' : 'CHANGED',
    originalCount, currentCount, connectedOriginalCount, sameReferenceCount };
}

function inspectIframeIdentityObservation(value) {
  const record = observationRecord(value);
  const state = ownData(record, 'state');
  const originalCount = ownData(record, 'originalCount');
  const currentCount = ownData(record, 'currentCount');
  const connectedOriginalCount = ownData(record, 'connectedOriginalCount');
  const sameReferenceCount = ownData(record, 'sameReferenceCount');
  const counts = [originalCount, currentCount, connectedOriginalCount, sameReferenceCount];
  if (!record || counts.some((count) => !Number.isSafeInteger(count) || count < 0 || count > MAX_IFRAMES)
    || connectedOriginalCount > originalCount || sameReferenceCount > Math.min(originalCount, currentCount)) {
    return { valid: false, preserved: false, blocker: 'MUSIC_CARD_IFRAME_OBSERVATION_INVALID' };
  }
  const preserved = originalCount > 0 && originalCount === currentCount
    && connectedOriginalCount === originalCount && sameReferenceCount === originalCount;
  const expectedState = originalCount === 0 ? 'UNKNOWN' : preserved ? 'PRESERVED' : 'CHANGED';
  if (state !== expectedState) return { valid: false, preserved: false, blocker: 'MUSIC_CARD_IFRAME_OBSERVATION_INVALID' };
  return { valid: true, preserved, originalCount, currentCount,
    blocker: originalCount === 0 ? 'MUSIC_CARD_IFRAME_OBSERVATION_UNAVAILABLE'
      : preserved ? '' : 'MUSIC_CARD_IFRAME_IDENTITY_CHANGED' };
}

function spotifyId(value) {
  const uri = /^spotify:track:([A-Za-z0-9]{22})$/.exec(String(value || ''));
  if (uri) return uri[1];
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com' || url.username || url.password || url.port) return '';
    return /^\/track\/([A-Za-z0-9]{22})\/?$/.exec(url.pathname)?.[1] || '';
  } catch { return ''; }
}

function youtubeId(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    if (url.hostname === 'youtu.be') return /^\/([A-Za-z0-9_-]{11})$/.exec(url.pathname)?.[1] || '';
    if (['www.youtube.com', 'youtube.com'].includes(url.hostname) && url.pathname === '/watch') {
      const id = url.searchParams.get('v') || '';
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
    }
  } catch {}
  return '';
}

function trustedArtwork(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && ['scdn.co', 'spotifycdn.com'].some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch { return false; }
}

function validSearch(link) {
  if (!link.label.startsWith('Find on ')) return true;
  try {
    const url = new URL(link.href);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    return link.label === 'Find on Spotify'
      ? url.hostname === 'open.spotify.com' && /^\/search\/.+/.test(url.pathname)
      : ['www.youtube.com', 'youtube.com'].includes(url.hostname) && url.pathname === '/results' && Boolean(url.searchParams.get('search_query'));
  } catch { return false; }
}

// Runs in the page. Read existing cards only: never seed songs, write storage,
// change ratings, start playback, or inject a provider response to obtain PASS.
export async function readMusicCardDom() {
  const { getCandidateVerificationStatus, isVerifiedCandidateTrack } = await import('/apps/music-tile/engine/candidateVerification.js');
  let state;
  let overlay;
  try {
    state = JSON.parse(localStorage.getItem('stephanos.musicTile.dashboardState.v1') || 'null');
    overlay = JSON.parse(localStorage.getItem('stephanos.musicTile.spotifyOembedArtwork.v1') || '{}');
  } catch { return { stateValid: false, cards: [] }; }
  if (!Array.isArray(state?.listeningDeck) || state.listeningDeck.length > 20) {
    return { stateValid: false, cards: [], cardCount: state?.listeningDeck?.length || 0 };
  }
  const inputs = [...document.querySelectorAll('#listening-deck [data-link-input]')];
  const cards = state.listeningDeck.map((track) => {
    const card = inputs.find((input) => input.getAttribute('data-link-input') === `spotify-${track.id}`)?.closest('.player-deck-card');
    const image = card?.querySelector('[data-catalog-artwork] img');
    const status = getCandidateVerificationStatus(track);
    const eligible = !['not-found', 'likely-hallucinated'].includes(status)
      && (isVerifiedCandidateTrack(track) || (track.sourceKind === 'native-catalog' && track.catalogVerificationStatus === 'metadata_verified'));
    return {
      id: String(track.id || ''), eligible, spotify: String(track.spotifyUrl || track.spotifyUri || ''),
      youtube: String(track.youtubeUrl || ''), present: Boolean(card),
      links: [...(card?.querySelectorAll('.media-controls a') || [])].map((link) => ({ label: link.textContent.trim(), href: link.href })),
      artwork: image?.currentSrc || image?.getAttribute('src') || '',
      artworkLoaded: Boolean(image?.complete && image.naturalWidth > 0 && image.naturalHeight > 0),
      overlay: overlay?.entries?.[String(track.id)] || null,
      catalogArtwork: { provider: track.catalogProvider, id: track.catalogProviderItemId,
        status: track.catalogVerificationStatus, source: track.artworkSource, url: track.artworkUrl,
        linkSource: track.catalogLinkSource },
      iframeCount: card?.querySelectorAll('iframe').length || 0,
    };
  });
  return { stateValid: true, cards, renderedCount: document.querySelectorAll('#listening-deck .player-deck-card').length };
}

// Independent checks on the browser observation. Never return song identities,
// provider URLs, local storage, console text or private profile data publicly.
export function inspectMusicCardSnapshot(snapshot = {}) {
  const record = observationRecord(snapshot);
  const inputRows = observationList(ownData(record, 'cards'), MAX_CARDS);
  const rows = inputRows?.map(cardObservation);
  if (ownData(record, 'stateValid') !== true || !rows || rows.length < 1 || rows.some((row) => !row)
    || ownData(record, 'renderedCount') !== rows.length || new Set(rows.map((row) => row.id)).size !== rows.length) {
    return { ok: false, blocker: 'MUSIC_REAL_CARDS_UNAVAILABLE_OR_OUT_OF_BOUNDS', count: 0, spotifyCount: 0, iframeCount: 0, fingerprint: '' };
  }
  let spotifyCount = 0;
  let iframeCount = 0;
  const signatures = [];
  for (const row of rows) {
    if (typeof row.id !== 'string' || !row.id || row.present !== true || !Array.isArray(row.links)
      || row.links.length > 8 || row.links.some((link) => !link || typeof link.label !== 'string' || typeof link.href !== 'string'
        || link.href.length > 2048 || !['Open in Spotify', 'Open in YouTube', 'Find on Spotify', 'Find on YouTube'].includes(link.label))
      || !Number.isSafeInteger(row.iframeCount) || row.iframeCount < 0 || row.iframeCount > 2) {
      return { ok: false, blocker: 'MUSIC_CARD_DOM_INCOMPLETE' };
    }
    iframeCount += row.iframeCount;
    const expectedSpotify = row.eligible === true ? spotifyId(row.spotify) : '';
    if (row.links.some((link) => !validSearch(link))) return { ok: false, blocker: 'MUSIC_SEARCH_ACTION_INVALID' };
    const expectedYoutube = youtubeId(row.youtube);
    const spotifyLinks = row.links.filter((link) => link.label === 'Open in Spotify');
    const youtubeLinks = row.links.filter((link) => link.label === 'Open in YouTube');
    if (spotifyLinks.length !== (expectedSpotify ? 1 : 0)
      || spotifyLinks.some((link) => spotifyId(link.href) !== expectedSpotify)
      || youtubeLinks.length !== (expectedYoutube ? 1 : 0)
      || youtubeLinks.some((link) => youtubeId(link.href) !== expectedYoutube)) {
      return { ok: false, blocker: 'MUSIC_EXACT_TRACK_ACTION_MISMATCH' };
    }
    if ((expectedSpotify || expectedYoutube) && row.links.some((link) => /^Find on (Spotify|YouTube)$/.test(link.label))) {
      return { ok: false, blocker: 'MUSIC_REDUNDANT_SEARCH_ACTION' };
    }
    if (!expectedSpotify && !expectedYoutube && !row.links.some((link) => /^Find on (Spotify|YouTube)$/.test(link.label))) {
      return { ok: false, blocker: 'MUSIC_UNRESOLVED_CARD_NOT_IDENTIFIED' };
    }
    if (expectedSpotify) {
      spotifyCount += 1;
      const overlay = row.overlay;
      const catalog = row.catalogArtwork || {};
      const overlayBound = overlay?.trackId === row.id && overlay?.spotifyTrackId === expectedSpotify
        && overlay?.source === 'spotify-oembed' && overlay?.artworkUrl === row.artwork;
      const catalogBound = catalog.provider === 'spotify' && catalog.id === expectedSpotify
        && catalog.status === 'metadata_verified' && catalog.source === 'spotify-catalogue' && catalog.url === row.artwork
        && catalog.linkSource === 'native-catalog-search';
      if (row.artworkLoaded !== true || !trustedArtwork(row.artwork) || (!overlayBound && !catalogBound)) {
        return { ok: false, blocker: 'MUSIC_ARTWORK_MISSING_UNLOADED_OR_IDENTITY_UNBOUND' };
      }
    } else if (row.eligible !== true && row.artwork && trustedArtwork(row.artwork)) {
      return { ok: false, blocker: 'MUSIC_UNVERIFIED_SPOTIFY_ARTWORK_VISIBLE' };
    }
    signatures.push([row.id, expectedSpotify, expectedYoutube, row.artwork, row.iframeCount]);
  }
  if (spotifyCount < 1) return { ok: false, blocker: 'MUSIC_VERIFIED_SPOTIFY_SAMPLE_MISSING' };
  signatures.sort((a, b) => a[0].localeCompare(b[0]));
  return { ok: true, blocker: '', count: rows.length, spotifyCount, iframeCount,
    fingerprint: createHash('sha256').update(JSON.stringify(signatures)).digest('hex') };
}

export function evaluateMusicCardEvidence(evidence = {}, { expectedHead = '', proofTarget = 'PULL_REQUEST_HEAD' } = {}) {
  const record = observationRecord(evidence);
  const before = observationRecord(ownData(record, 'before'));
  const after = observationRecord(ownData(record, 'after'));
  const sourceBefore = observationRecord(ownData(record, 'sourceBefore'));
  const sourceAfter = observationRecord(ownData(record, 'sourceAfter'));
  const blocking = [];
  const require = (condition, blocker) => { if (!condition) blocking.push(blocker); };
  require(ownData(record, 'schemaVersion') === MUSIC_CARD_PROOF_SCHEMA, 'MUSIC_CARD_EVIDENCE_SCHEMA_INVALID');
  require(ownData(record, 'collector') === 'playwright-existing-music-cards-v1' && ownData(record, 'fixtureInjected') === false,
    'MUSIC_REAL_CARD_OBSERVATION_REQUIRED');
  require(ownData(record, 'realCardContextAdmitted') === true, 'MUSIC_REAL_CARD_CONTEXT_NOT_ADMITTED');
  require(typeof expectedHead === 'string' && SHA.test(expectedHead)
    && ownData(record, 'sourceHead') === expectedHead && ownData(record, 'proofTarget') === proofTarget,
    'MUSIC_CARD_HEAD_OR_TARGET_MISMATCH');
  require(['PULL_REQUEST_HEAD', 'MERGED_MAIN'].includes(proofTarget), 'MUSIC_CARD_TARGET_INVALID');
  for (const binding of [sourceBefore, sourceAfter]) {
    const fingerprint = ownData(binding, 'fingerprint');
    const fileCount = ownData(binding, 'fileCount');
    require(ownData(binding, 'exact') === true && ownData(binding, 'sourceHead') === expectedHead
      && typeof fingerprint === 'string' && HASH.test(fingerprint)
      && ownData(binding, 'responseBinding') === SOURCE_BINDING && Number.isSafeInteger(fileCount) && fileCount >= 2,
    'MUSIC_CARD_SERVED_SOURCE_UNPROVEN');
  }
  require(ownData(sourceBefore, 'fingerprint') === ownData(sourceAfter, 'fingerprint'), 'MUSIC_CARD_SOURCE_CHANGED_ON_RELOAD');
  const count = ownData(before, 'count');
  const spotifyCount = ownData(before, 'spotifyCount');
  const iframeCount = ownData(before, 'iframeCount');
  require(ownData(before, 'ok') === true && ownData(after, 'ok') === true
    && Number.isSafeInteger(count) && count >= 1 && count <= MAX_CARDS
    && Number.isSafeInteger(spotifyCount) && spotifyCount >= 1 && spotifyCount <= count
    && Number.isSafeInteger(iframeCount) && iframeCount >= 0 && iframeCount <= count * 2
    && ownData(after, 'count') === count && ownData(after, 'spotifyCount') === spotifyCount
    && ownData(after, 'iframeCount') === iframeCount,
  'MUSIC_CARD_ACCEPTANCE_FAILED');
  const fingerprint = ownData(before, 'fingerprint');
  require(typeof fingerprint === 'string' && HASH.test(fingerprint) && fingerprint === ownData(after, 'fingerprint'),
    'MUSIC_CARD_RELOAD_PERSISTENCE_FAILED');
  const identity = inspectIframeIdentityObservation(ownData(record, 'iframeIdentityObservation'));
  require(identity.valid && identity.preserved, identity.blocker || 'MUSIC_CARD_IFRAME_IDENTITY_CHANGED');
  require(identity.valid && identity.originalCount === iframeCount && identity.currentCount === iframeCount,
    'MUSIC_CARD_IFRAME_SAMPLE_MISMATCH');
  require(ownData(record, 'iframeIdentityPreserved') === identity.preserved, 'MUSIC_CARD_IFRAME_EVIDENCE_CONFLICT');
  require(ownData(record, 'consoleErrorCount') === 0 && ownData(record, 'pageErrorCount') === 0, 'MUSIC_CARD_BROWSER_ERRORS');
  const blocker = ownData(record, 'blocker');
  if (typeof blocker === 'string' && /^MUSIC_[A-Z_]{1,100}$/.test(blocker)) blocking.push(blocker);
  else require(blocker === undefined || blocker === '', 'MUSIC_CARD_BLOCKER_INVALID');
  return { accepted: blocking.length === 0, blocking: [...new Set(blocking)] };
}

export async function collectMusicCardEvidence(page, runtimeUrl, {
  capturedResponses = [], consoleErrors = [], pageErrors = [], expectedHead = '',
  proofTarget = 'PULL_REQUEST_HEAD', repoRoot = process.cwd(), bindSourceResponses,
  realCardContextAdmitted = false,
} = {}) {
  const evidence = { schemaVersion: MUSIC_CARD_PROOF_SCHEMA, collector: 'playwright-existing-music-cards-v1',
    fixtureInjected: false, realCardContextAdmitted, sourceHead: expectedHead, proofTarget, iframeIdentityPreserved: false };
  let refs;
  try {
    const runtime = new URL(runtimeUrl);
    if (runtime.protocol !== 'http:' || runtime.hostname !== '127.0.0.1' || runtime.port !== '4173'
      || runtime.username || runtime.password || typeof bindSourceResponses !== 'function') {
      throw new Error('MUSIC_CARD_FIXED_LOCAL_ROUTE_REQUIRED');
    }
    const scenarioUrl = new URL('/apps/music-tile/index.html', runtime.origin).href;
    // This is an internal caller contract, never a public mailbox flag. The
    // generic runner's fresh context cannot establish operator-profile truth.
    if (realCardContextAdmitted !== true) throw new Error('MUSIC_REAL_CARD_CONTEXT_NOT_ADMITTED');
    await page.route('**/apps/music-tile/**', (route) => route.continue({
      headers: { ...route.request().headers(), 'cache-control': 'no-store', pragma: 'no-cache' },
    }));
    let captureStart = capturedResponses.length;
    const navigation = await page.goto(scenarioUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    if (navigation?.status() !== 200 || page.url() !== scenarioUrl) throw new Error('MUSIC_CARD_ROUTE_MISMATCH');
    await page.locator('#listening-deck').waitFor({ state: 'attached', timeout: 10000 });
    await page.waitForFunction(() => document.querySelector('#listening-deck .player-deck-card, #listening-deck .music-empty-state'), null, { timeout: 10000 });
    refs = await page.evaluateHandle(() => {
      const frames = document.querySelectorAll('#listening-deck iframe');
      return frames.length <= 40 ? [...frames] : null;
    });
    // Let the existing bounded artwork enrichment settle; do not replace DOM.
    let snapshot;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      snapshot = await page.evaluate(readMusicCardDom);
      if (inspectMusicCardSnapshot(snapshot).ok || snapshot.stateValid !== true || !snapshot.cards?.length) break;
      await page.waitForTimeout(1000);
    }
    evidence.before = inspectMusicCardSnapshot(snapshot);
    await page.waitForTimeout(1000);
    evidence.iframeIdentityObservation = await page.evaluate(observeMusicCardIframeIdentity, refs);
    evidence.iframeIdentityPreserved = inspectIframeIdentityObservation(evidence.iframeIdentityObservation).preserved;
    evidence.sourceBefore = await bindSourceResponses(capturedResponses.slice(captureStart), { scenarioUrl, repoRoot, expectedHead });
    if (!evidence.before.ok) throw new Error(evidence.before.blocker);
    captureStart = capturedResponses.length;
    const reload = await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
    if (reload?.status() !== 200 || page.url() !== scenarioUrl) throw new Error('MUSIC_CARD_ROUTE_MISMATCH');
    await page.locator('#listening-deck').waitFor({ state: 'attached', timeout: 10000 });
    for (let attempt = 0; attempt < 10; attempt += 1) {
      snapshot = await page.evaluate(readMusicCardDom);
      if (inspectMusicCardSnapshot(snapshot).ok) break;
      await page.waitForTimeout(1000);
    }
    evidence.after = inspectMusicCardSnapshot(snapshot);
    evidence.sourceAfter = await bindSourceResponses(capturedResponses.slice(captureStart), { scenarioUrl, repoRoot, expectedHead });
    evidence.blocker = evidence.after.ok ? '' : evidence.after.blocker;
  } catch (error) {
    const code = String(error?.message || '');
    evidence.blocker = /^MUSIC_[A-Z_]+$/.test(code) ? code : 'MUSIC_CARD_BROWSER_EXECUTION_FAILED';
  } finally { await refs?.dispose?.(); }
  evidence.consoleErrorCount = consoleErrors.length;
  evidence.pageErrorCount = pageErrors.length;
  return Object.freeze(evidence);
}
