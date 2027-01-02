// Local-only evidence shape for the existing YouTube Discovery research panel.
// A digest is a caller-declared SHA-256 fingerprint of sampled, downscaled RGBA
// pixels. Equality is not a semantic pose, frame count, playback loop or licence.
export const VISUAL_OBSERVATION_LIMITS = Object.freeze({
  maxDurationMs: 21600000, maxSamples: 256, maxWidth: 320, maxHeight: 180, maxNoteLength: 160,
});
const SOURCE_KIND = 'USER_PROVIDED_LOCAL_VIDEO';
const SHA256 = /^[a-f0-9]{64}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_REPEAT_SAMPLES = 32;
const MAX_REPEAT_GAP_MS = 1000;
const fail = () => { throw new TypeError('Invalid local visual observation'); };
const positiveInt = (value, maximum) => Number.isSafeInteger(value) && value >= 1 && value <= maximum;
const rowKeys = ['timestampMs', 'frameSha256', 'width', 'height', 'note'];
const inputKeys = ['videoId', 'durationMs', 'consent', 'sourceKind', 'observations'];

// Ordinary own-data inputs only; no invoking field getters or coercing values.
// A JavaScript Proxy cannot in general be detected by browser JavaScript;
// the shape is deliberately not an authenticity boundary.
function exactRecord(value, keys) {
  if (!value || typeof value !== 'object') fail();
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) fail();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const actual = Reflect.ownKeys(descriptors);
  if (actual.length !== keys.length || actual.some(key => !keys.includes(key))) fail();
  const out = Object.create(null);
  for (const key of keys) {
    const descriptor = descriptors[key];
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true) fail();
    out[key] = descriptor.value;
  }
  return out;
}

function denseRows(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) fail();
  const length = Object.getOwnPropertyDescriptor(value, 'length')?.value;
  if (!positiveInt(length, VISUAL_OBSERVATION_LIMITS.maxSamples)) fail();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== length + 1) fail();
  const rows = [];
  for (let i = 0; i < length; i++) {
    const descriptor = descriptors[String(i)];
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true) fail();
    rows.push(descriptor.value);
  }
  return rows;
}

function wellFormedNote(note) {
  if (typeof note !== 'string' || note.length > VISUAL_OBSERVATION_LIMITS.maxNoteLength
      || note !== note.trim() || /[\u0000-\u001f\u007f-\u009f]/u.test(note)) return false;
  for (let i = 0; i < note.length; i++) {
    const code = note.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = note.charCodeAt(++i);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}

// At most two exact repetitions plus the opening boundary of a third, at
// exactly equal elapsed sample times, with >=3 distinct fingerprints and
// no gap >1s inside this witness. A witness never confirms a playback loop.
function sampledRepeat(rows) {
  for (let size = 3; size <= MAX_REPEAT_SAMPLES && size * 2 < rows.length; size++) {
    for (let start = 0; start + size * 2 < rows.length; start++) {
      const periodMs = rows[start + size].timestampMs - rows[start].timestampMs;
      const distinct = new Set(rows.slice(start, start + size).map(row => row.frameSha256)).size;
      if (distinct < 3) continue;
      let match = true;
      for (let j = 0; j <= size; j++) {
        const a = rows[start + j], b = rows[start + size + j];
        if (a.frameSha256 !== b.frameSha256 || b.timestampMs - a.timestampMs !== periodMs) {
          match = false; break;
        }
      }
      for (let j = 1; match && j <= size * 2; j++) {
        if (rows[start + j].timestampMs - rows[start + j - 1].timestampMs > MAX_REPEAT_GAP_MS) match = false;
      }
      if (match) return Object.freeze({
        classification: 'EXACT_SAMPLED_DIGEST_PATTERN_ONLY',
        firstTimestampMs: rows[start].timestampMs,
        lastTimestampMs: rows[start + size * 2].timestampMs,
        observedPeriodMs: periodMs, samplesPerPeriod: size,
        distinctSampledFrameDigestCount: distinct,
        matchingCompleteSamplePeriods: 2, thirdOpeningBoundaryObserved: true,
        confirmedPlaybackLoop: false,
      });
    }
  }
  return null;
}

export function prepareVisualObservationPacket(input) {
  try {
    const { videoId, durationMs, consent, sourceKind, observations } = exactRecord(input, inputKeys);
    if (typeof videoId !== 'string' || !VIDEO_ID.test(videoId) || consent !== true
      || sourceKind !== SOURCE_KIND || !positiveInt(durationMs, VISUAL_OBSERVATION_LIMITS.maxDurationMs)) fail();
    let previous = -1, width = null, height = null;
    const rows = denseRows(observations).map(value => {
      const row = exactRecord(value, rowKeys);
      const { timestampMs, frameSha256, note } = row;
      if (!Number.isSafeInteger(timestampMs) || timestampMs < 0 || timestampMs > durationMs || timestampMs <= previous
        || typeof frameSha256 !== 'string' || !SHA256.test(frameSha256)
        || !positiveInt(row.width, VISUAL_OBSERVATION_LIMITS.maxWidth)
        || !positiveInt(row.height, VISUAL_OBSERVATION_LIMITS.maxHeight) || !wellFormedNote(note)) fail();
      if (width !== null && (width !== row.width || height !== row.height)) fail();
      previous = timestampMs; width = row.width; height = row.height;
      return Object.freeze({ timestampMs, frameSha256, width, height, note });
    });
    const sampledFrameCount = rows.length;
    const distinctSampledFrameDigestCount = new Set(rows.map(row => row.frameSha256)).size;
    const gapsMs = rows.slice(1).map((row, i) => row.timestampMs - rows[i].timestampMs);
    const firstTimestampMs = rows[0].timestampMs, lastTimestampMs = rows.at(-1).timestampMs;
    return Object.freeze({
      schemaVersion: 'stephanos.youtube-local-visual-observation.v1',
      videoId, durationMs, sourceKind, observations: Object.freeze(rows),
      sampledFrameCount, distinctSampledFrameDigestCount,
      repeatedSampledFrameCount: sampledFrameCount - distinctSampledFrameDigestCount,
      firstTimestampMs, lastTimestampMs, sampledSpanMs: lastTimestampMs - firstTimestampMs,
      maxGapMs: gapsMs.length ? Math.max(...gapsMs) : null, gapsMs: Object.freeze(gapsMs),
      staticSampleClassification: sampledFrameCount < 2 ? 'INSUFFICIENT_SAMPLES'
        : distinctSampledFrameDigestCount === 1 ? 'IDENTICAL_SAMPLED_DIGESTS' : 'MULTIPLE_SAMPLED_DIGESTS',
      repeatedSamplePattern: sampledRepeat(rows),
      manualObservationCount: rows.filter(row => row.note !== '').length,
      sampleDigestAlgorithm: 'SHA256_DOWNSAMPLED_RGBA8_DECLARED',
      coverageComplete: false, coverageKind: 'DISCRETE_SAMPLES_ONLY',
      decodedFrameTotal: null, distinctObservedPoseCount: null, semanticActionCount: null,
      nativeAnimationAssetIdentified: false, sourceAuthenticated: false,
      frameDigestsAuthenticated: false, analysisPerformed: false, transmitted: false, persisted: false,
    });
  } catch {
    // Never expose arbitrary exception text or partial packet on malformed input.
    fail();
  }
}
