import { request as httpRequest } from 'node:http';
import path from 'node:path';
import { TextDecoder, types } from 'node:util';
import { performance } from 'node:perf_hooks';

export const UI_HEALTH_SNAPSHOT_ACTION = 'ui-health-snapshot';
export const UI_HEALTH_SNAPSHOT_SCHEMA = 'stephanos.ui-health-snapshot.v1';
const REQUEST_TIMEOUT_MS = 3_000;
const HEALTH_BODY_BYTES = 64 * 1024;
const FRESHNESS = new Set(['CURRENT', 'STALE', 'UNKNOWN']);
const BLOCKERS = new Set(['NONE', 'SERVED_SOURCE_HEAD_UNPROVEN', 'SERVED_BUILD_IDENTITY_UNPROVEN', 'SERVED_BUILD_SOURCE_MISMATCH', 'UNRECOGNIZED']);
const BODY_BOOLEAN_FIELDS = Object.freeze([
  'canonicalService', 'canonicalRoot', 'canonicalMount', 'canonicalIdentity',
  'reportedOk', 'reportedRuntimeBuildCurrent', 'distEntryExists', 'distMetadataExists',
  'gitCommitPresent', 'runtimeMarkerPresent', 'buildTimestampPresent', 'sourceFingerprintPresent',
]);
const DENIED_FLAGS = Object.freeze([
  'runtimeMutationAllowed', 'arbitraryTargetAllowed', 'privateBodyReturned',
  'rawPathsReturned', 'secretMaterialIncluded', 'runtimeCustodyProven', 'readinessProven',
  'unknownMeansGreen',
]);
const ownData = (value) => {
  try {
    if (!value || typeof value !== 'object' || types.isProxy(value) || Array.isArray(value)) return null;
    const properties = Object.getOwnPropertyDescriptors(value);
    if (Object.values(properties).some((entry) => !Object.hasOwn(entry, 'value'))) return null;
    return Object.fromEntries(Object.entries(properties).map(([key, entry]) => [key, entry.value]));
  } catch { return null; }
};
const httpStatus = (value) => Number.isInteger(value) && value >= 100 && value <= 599;
const identity = (values) => values.every((value) => value === true)
  ? true : values.some((value) => value === false) ? false : null;
const emptyBody = () => Object.fromEntries([
  ...BODY_BOOLEAN_FIELDS.map((name) => [name, null]), ['buildFreshness', null], ['blocker', null],
]);
const safeRoot = (value) => {
  if (typeof value !== 'string' || value.length < 1 || value.length > 4096
    || /[\0\r\n]/.test(value) || !path.isAbsolute(value)) return null;
  const normalized = path.resolve(value);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
};

// This is a source-defined loopback response comparison, never OS process custody.
function healthBodyProjection(bytes, repositoryRoot) {
  let parsed;
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { return { outcome: 'MALFORMED', ...emptyBody() }; }
  const body = ownData(parsed);
  if (!body) return { outcome: 'MALFORMED', ...emptyBody() };
  const canonicalService = typeof body.service === 'string' && typeof body.port === 'number'
    ? body.service === 'stephanos-dist-server' && body.port === 4173 : null;
  const observedRoot = safeRoot(body.staticRootPath);
  const expectedRoot = safeRoot(repositoryRoot);
  const canonicalRoot = observedRoot && expectedRoot ? observedRoot === expectedRoot : null;
  const canonicalMount = ['distMountPath', 'runtimeUrl', 'runtimeIndexUrl', 'launcherShellUrl', 'healthUrl']
    .every((name) => typeof body[name] === 'string')
    ? body.distMountPath === '/apps/stephanos/dist/'
      && body.runtimeUrl === 'http://127.0.0.1:4173/apps/stephanos/dist/'
      && body.runtimeIndexUrl === 'http://127.0.0.1:4173/apps/stephanos/dist/index.html'
      && body.launcherShellUrl === 'http://127.0.0.1:4173/'
      && body.healthUrl === 'http://127.0.0.1:4173/__stephanos/health'
    : null;
  const canonicalIdentity = identity([canonicalService, canonicalRoot, canonicalMount]);
  const boolean = (name) => typeof body[name] === 'boolean' ? body[name] : null;
  const present = (name) => typeof body[name] === 'string' && body[name].length > 0;
  return {
    outcome: canonicalIdentity === true ? 'OBSERVED' : 'NONCANONICAL',
    canonicalService, canonicalRoot, canonicalMount, canonicalIdentity,
    reportedOk: boolean('ok'), reportedRuntimeBuildCurrent: boolean('runtimeBuildCurrent'),
    buildFreshness: FRESHNESS.has(body.buildFreshness) ? body.buildFreshness : null,
    blocker: body.blocker === '' ? 'NONE'
      : BLOCKERS.has(body.blocker) && body.blocker !== 'NONE' ? body.blocker
        : typeof body.blocker === 'string' ? 'UNRECOGNIZED' : null,
    distEntryExists: boolean('distEntryExists'), distMetadataExists: boolean('distMetadataExists'),
    gitCommitPresent: present('gitCommit'), runtimeMarkerPresent: present('runtimeMarker'),
    buildTimestampPresent: present('buildTimestamp'), sourceFingerprintPresent: present('sourceFingerprint'),
  };
}

// The target is closed here. No URL, port, path, credentials or redirects come from a command.
function fixedGet(requestFn, endpoint, readBody) {
  return new Promise((resolve) => {
    const started = performance.now();
    const deadline = started + REQUEST_TIMEOUT_MS;
    const withinDeadline = () => {
      const now = performance.now();
      return Number.isFinite(now) && now >= started && now < deadline;
    };
    let request, response, settled = false, status = null, bytes = 0;
    const chunks = [];
    const finish = (outcome, body = null) => {
      if (settled) return;
      if (outcome !== 'TIMEOUT' && !withinDeadline()) { outcome = 'TIMEOUT'; body = null; }
      settled = true;
      clearTimeout(timer);
      try { response?.destroy(); } catch {}
      try { request?.destroy(); } catch {}
      if (outcome !== 'TIMEOUT' && !withinDeadline()) { outcome = 'TIMEOUT'; body = null; }
      resolve({ outcome, status, body });
    };
    const timer = setTimeout(() => finish('TIMEOUT'), REQUEST_TIMEOUT_MS);
    if (!withinDeadline()) { finish('TIMEOUT'); return; }
    try {
      request = requestFn({
        hostname: '127.0.0.1', port: 4173, path: endpoint, method: 'GET',
        agent: false, maxHeaderSize: 8192, insecureHTTPParser: false,
        headers: { accept: readBody ? 'application/json' : 'text/html', connection: 'close' },
      }, (incoming) => {
        if (settled) { try { incoming.destroy(); } catch {} return; }
        response = incoming;
        incoming.on('error', () => finish('NETWORK_ERROR'));
        incoming.on('aborted', () => finish('NETWORK_ERROR'));
        if (!withinDeadline()) { finish('TIMEOUT'); return; }
        status = httpStatus(incoming.statusCode) ? incoming.statusCode : null;
        if (status === null) { finish('UNEXPECTED_PROTOCOL'); return; }
        if (status >= 300 && status <= 399) { finish('REDIRECT_REFUSED'); return; }
        const encoding = incoming.headers?.['content-encoding'];
        if (encoding !== undefined && (typeof encoding !== 'string'
          || encoding.trim().toLowerCase() !== 'identity')) { finish('UNEXPECTED_PROTOCOL'); return; }
        if (!readBody) { finish('OBSERVED'); return; }
        const declared = incoming.headers?.['content-length'];
        if (typeof declared === 'string' && /^\d+$/.test(declared)
          && Number(declared) > HEALTH_BODY_BYTES) { finish('BODY_LIMIT_EXCEEDED'); return; }
        incoming.on('data', (chunk) => {
          if (settled) return;
          if (!withinDeadline()) { finish('TIMEOUT'); return; }
          if (!Buffer.isBuffer(chunk)) { finish('NETWORK_ERROR'); return; }
          bytes += chunk.length;
          if (bytes > HEALTH_BODY_BYTES) { finish('BODY_LIMIT_EXCEEDED'); return; }
          chunks.push(chunk);
        });
        incoming.on('end', () => {
          if (settled) return;
          if (!withinDeadline()) { finish('TIMEOUT'); return; }
          finish('OBSERVED', Buffer.concat(chunks, bytes));
        });
        incoming.on('close', () => { if (!settled) finish('NETWORK_ERROR'); });
      });
      request.on('error', () => finish('NETWORK_ERROR'));
      request.on('upgrade', (incoming, socket) => {
        const timely = !settled && withinDeadline();
        if (timely) status = httpStatus(incoming?.statusCode) ? incoming.statusCode : null;
        try { socket.destroy(); } catch {}
        finish(timely ? 'UNEXPECTED_PROTOCOL' : 'TIMEOUT');
      });
      if (settled) { try { request.destroy(); } catch {} }
      else request.end();
    } catch { finish('NETWORK_ERROR'); }
  });
}

export async function collectUiHealthSnapshotV1({ requestFn = httpRequest, repositoryRoot = process.cwd() } = {}) {
  if (!safeRoot(repositoryRoot) || typeof requestFn !== 'function') throw new Error('UI_HEALTH_OBSERVATION_CONTEXT_INVALID');
  const [health, dist] = await Promise.all([
    fixedGet(requestFn, '/__stephanos/health', true),
    fixedGet(requestFn, '/apps/stephanos/dist/', false),
  ]);
  const projected = health.outcome === 'OBSERVED'
    ? healthBodyProjection(health.body, repositoryRoot)
    : { outcome: health.outcome, ...emptyBody() };
  const { outcome: healthOutcome, ...facts } = projected;
  return Object.freeze({
    schemaVersion: UI_HEALTH_SNAPSHOT_SCHEMA, capturedAtUtc: new Date().toISOString(),
    healthHttpStatus: health.status, healthOutcome, ...facts,
    distHttpStatus: dist.status, distOutcome: dist.outcome, readOnly: true,
    ...Object.fromEntries(DENIED_FLAGS.map((name) => [name, false])),
    finalVerdict: 'UI_HEALTH_OBSERVATION_COMPLETE',
  });
}
