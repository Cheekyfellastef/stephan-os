import { evaluateServedBuildIdentity } from '../shared/runtime/buildParity.mjs';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { resolveBattleBridgeGitExecution } from '../shared/agents/battleBridgeExecutionBoundaryV1.mjs';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import net from 'node:net';
import { extname, join, normalize, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  repoRoot,
  stephanosDistIndexPath,
  readDistMetadataJson,
  extractEmbeddedHtmlMetadata,
  stephanosDistMetadataPath,
  resolveSpatialBridgeDistIconPath,
} from './stephanos-build-utils.mjs';
import { createStephanosLocalUrls } from '../shared/runtime/stephanosLocalUrls.mjs';
import { getSystemPanelToggleDefinitions } from '../shared/runtime/systemPanelToggleRegistry.mjs';
import { OPENCLAW_READONLY_VALIDATION_ENDPOINT } from '../shared/agents/openClawReadonlyValidationEndpoint.mjs';

const host = process.env.STEPHANOS_SERVE_HOST || '0.0.0.0';
const port = Number(process.env.STEPHANOS_SERVE_PORT || 4173);
const ignitionMode = process.env.STEPHANOS_IGNITION_MODE || 'launcher-root';
const {
  distMountPath,
  runtimeUrl,
  runtimeIndexUrl,
  launcherShellUrl,
  healthUrl,
  distEntryPath,
} = createStephanosLocalUrls({ port });
const runtimeStatusPath = resolve(repoRoot, 'apps', 'stephanos', 'runtime-status.json');
const staticRootPath = repoRoot;
const LAUNCHER_CRITICAL_SOURCE_PATHS = Object.freeze([
  'main.js',
  'modules/command-deck/command-deck.js',
  'system/module_loader.js',
  'system/workspace.js',
]);

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

const baseHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS, POST',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};
const OPENCLAW_ALLOWED_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const OPENCLAW_ALLOWED_PROBE_TYPES = new Set(['health_only', 'handshake_only', 'health_and_handshake']);
const OPENCLAW_SECRET_PATTERNS = [/\bapi[_-]?key\b/i, /\btoken\b/i, /\bsecret\b/i, /\bpassword\b/i, /\bauthorization\b/i, /\bbearer\b/i, /\baccess_token\b/i, /:\/\/[^\s/@]+:[^\s/@]+@/i, /@[^@\s]+:[^@\s]+@/i];
const OPENCLAW_TIMEOUT_MS = 1200;
const OPENCLAW_HEALTH_PATH = '/health';
const OPENCLAW_HANDSHAKE_PATH = '/handshake';
const mimeDebugEnabled = process.env.STEPHANOS_SERVE_DEBUG_MIME === '1';
const restartWindowMs = Number(process.env.STEPHANOS_RESTART_WINDOW_MS || 20_000);
const ignitionRestartState = {
  supported: true,
  requested: false,
  requestedAt: '',
  lastResult: 'none',
  source: 'none',
  reason: '',
};

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

function sendNotFound(response) {
  response.writeHead(404, {
    ...baseHeaders,
    'Content-Type': 'text/plain; charset=utf-8',
  });
  response.end('Not found');
}

function sendRedirect(response, location) {
  response.writeHead(301, {
    ...baseHeaders,
    Location: location,
  });
  response.end();
}

function hasSecretLikeContent(value = '') {
  return OPENCLAW_SECRET_PATTERNS.some((pattern) => pattern.test(String(value || '')));
}

function buildOpenClawValidationPayload(payload = {}) {
  const endpointScope = String(payload.endpointScope || '').trim().toLowerCase();
  const endpointHost = String(payload.endpointHost || '').trim().toLowerCase();
  const endpointPort = Number(payload.endpointPort);
  const expectedProtocolVersion = String(payload.expectedProtocolVersion || '').trim();
  const expectedAdapterIdentity = String(payload.expectedAdapterIdentity || '').trim();
  const allowedProbeTypes = String(payload.allowedProbeTypes || '').trim().toLowerCase();
  const blockers = [];
  const warnings = [];
  if (endpointScope !== 'local_only') blockers.push('Endpoint scope must be local_only for readonly validation.');
  if (!OPENCLAW_ALLOWED_LOOPBACK_HOSTS.has(endpointHost)) blockers.push('Endpoint host must be loopback-only (127.0.0.1, localhost, ::1).');
  if (!Number.isInteger(endpointPort) || endpointPort < 1 || endpointPort > 65535) blockers.push('Endpoint port must be a valid numeric port.');
  if (!OPENCLAW_ALLOWED_PROBE_TYPES.has(allowedProbeTypes)) blockers.push('Allowed probe type must be health_only, handshake_only, or health_and_handshake.');
  if (hasSecretLikeContent(JSON.stringify(payload))) blockers.push('Credential/token-bearing input is not accepted.');
  return { endpointHost, endpointPort, expectedProtocolVersion, expectedAdapterIdentity, allowedProbeTypes, blockers, warnings };
}

async function fetchReadonlyProbe(url) {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OPENCLAW_TIMEOUT_MS);
  try {
    const response = await fetch(url, { method: 'GET', signal: controller.signal, headers: { Accept: 'application/json' } });
    const text = await response.text();
    let body = {};
    try { body = JSON.parse(text || '{}'); } catch { body = {}; }
    return { ok: response.ok, status: response.status, latencyMs: Date.now() - startedAt, body };
  } catch (error) {
    return { ok: false, status: 0, latencyMs: Date.now() - startedAt, error: String(error?.message || error || 'probe-failed') };
  } finally {
    clearTimeout(timeout);
  }
}

function readRuntimeStatus() {
  if (!existsSync(runtimeStatusPath)) {
    return null;
  }

  try {
    return JSON.parse(readFileSync(runtimeStatusPath, 'utf8'));
  } catch (error) {
    return {
      state: 'error',
      message: `Invalid runtime status file: ${error.message}`,
    };
  }
}

function buildRuntimeStatusPayload(snapshot) {
  const launcherStatus = readRuntimeStatus();
  const buildMetadata = snapshot ? snapshot.metadata || null : (existsSync(stephanosDistMetadataPath) ? readDistMetadataJson() : null);
  const toggleRegistry = getSystemPanelToggleDefinitions();

  return {
    state: launcherStatus?.state || 'ready',
    runtimeMarker: launcherStatus?.runtimeMarker || buildMetadata?.runtimeMarker || null,
    gitCommit: launcherStatus?.gitCommit || buildMetadata?.gitCommit || null,
    buildTimestamp: launcherStatus?.buildTimestamp || buildMetadata?.buildTimestamp || null,
    launcherStatus,
    systemPanel: {
      toggleRegistrySource: 'shared/runtime/systemPanelToggleRegistry.mjs',
      toggleDefinitions: toggleRegistry,
      generatedAt: new Date().toISOString(),
      fallbackApplied: launcherStatus == null,
    },
  };
}

function buildHealthPayload(snapshot) {
  const distEntryExists = existsSync(stephanosDistIndexPath);
  const distMetadataExists = existsSync(stephanosDistMetadataPath);
  const buildMetadata = snapshot ? snapshot.metadata || null : (distMetadataExists ? readDistMetadataJson() : null);

  return {
    ok: distEntryExists,
    service: 'stephanos-dist-server',
    intendedMode: ignitionMode,
    port,
    staticRootPath,
    runtimeUrl,
    runtimeIndexUrl,
    launcherShellUrl,
    distMountPath,
    healthUrl,
    distEntryPath,
    distEntryExists,
    distMetadataPath: 'apps/stephanos/dist/stephanos-build.json',
    distMetadataExists,
    runtimeMarker: buildMetadata?.runtimeMarker || null,
    gitCommit: buildMetadata?.gitCommit || null,
    buildTimestamp: buildMetadata?.buildTimestamp || null,
    sourceFingerprint: buildMetadata?.sourceFingerprint || null,
    launcherStatus: readRuntimeStatus(),
    ignitionRestart: {
      supported: ignitionRestartState.supported,
      requested: ignitionRestartState.requested,
      lastRequestedAt: ignitionRestartState.requestedAt || null,
      lastResult: ignitionRestartState.lastResult || 'none',
      source: ignitionRestartState.source || 'none',
      reason: ignitionRestartState.reason || '',
    },
    launcherSourceTruth: getLauncherCriticalSourceTruth(),
    checkedAt: new Date().toISOString(),
  };
}

function hashText(value) {
  return createHash('sha256').update(value).digest('hex');
}

function getLauncherCriticalSourceTruth() {
  return LAUNCHER_CRITICAL_SOURCE_PATHS.map((relativePath) => {
    const absolutePath = resolve(staticRootPath, relativePath);
    if (!existsSync(absolutePath)) {
      return {
        path: relativePath,
        exists: false,
        sha256: null,
      };
    }

    const source = readFileSync(absolutePath, 'utf8');
    return {
      path: relativePath,
      exists: true,
      sha256: hashText(source),
      size: Buffer.byteLength(source),
    };
  });
}

function probePortListening(portToProbe, hostToProbe = '127.0.0.1', timeoutMs = 350) {
  return new Promise((resolveProbe) => {
    const socket = net.connect({ host: hostToProbe, port: portToProbe });
    let settled = false;
    const finish = (isListening) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolveProbe(isListening);
    };

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => finish(true));
    socket.on('timeout', () => finish(false));
    socket.on('error', () => finish(false));
  });
}

async function probeHttp200(url) {
  try {
    const response = await fetch(url, {
      headers: {
        'Cache-Control': 'no-cache',
        Connection: 'close',
      },
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function probeServedRuntimeMarker(url) {
  try {
    const response = await fetch(url, {
      headers: {
        'Cache-Control': 'no-cache',
        Connection: 'close',
      },
    });
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        runtimeMarker: null,
      };
    }

    const html = await response.text();
    const runtimeMarkerMatch =
      html.match(/<meta\b[^>]*\bname=["']stephanos-build-runtime-marker["'][^>]*\bcontent=["']([^"']+)["'][^>]*>/i) ||
      html.match(/<meta\b[^>]*\bcontent=["']([^"']+)["'][^>]*\bname=["']stephanos-build-runtime-marker["'][^>]*>/i);
    const scriptEntryMatch =
      html.match(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*\btype=["']module["'][^>]*>/i) ||
      html.match(/<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']([^"']+)["'][^>]*>/i);
    return {
      ok: Boolean(runtimeMarkerMatch?.[1]),
      status: response.status,
      runtimeMarker: runtimeMarkerMatch?.[1] || null,
      scriptEntry: scriptEntryMatch?.[1] || null,
    };
  } catch {
    return {
      ok: false,
      status: null,
      runtimeMarker: null,
      scriptEntry: null,
    };
  }
}

function extractModuleScriptEntryFromHtml(html) {
  if (typeof html !== 'string' || html.length === 0) {
    return null;
  }

  const scriptEntryMatch =
    html.match(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*\btype=["']module["'][^>]*>/i) ||
    html.match(/<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']([^"']+)["'][^>]*>/i);
  return scriptEntryMatch?.[1] || null;
}

async function probeJavaScriptMime(url) {
  try {
    const response = await fetch(url, {
      headers: {
        'Cache-Control': 'no-cache',
        Connection: 'close',
      },
    });
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    return {
      ok: response.ok && contentType === 'text/javascript; charset=utf-8',
      status: response.status,
      contentType,
    };
  } catch {
    return {
      ok: false,
      status: null,
      contentType: null,
    };
  }
}

async function verifyServedRuntime(url) {
  const [healthOk, runtimeOk] = await Promise.all([
    probeHttp200(healthUrl),
    probeHttp200(url),
  ]);

  return {
    healthOk,
    runtimeOk,
    ready: healthOk && runtimeOk,
  };
}

async function waitForPortToClose(targetPort, timeoutMs = restartWindowMs) {
  const startedAt = Date.now();
  while ((Date.now() - startedAt) < timeoutMs) {
    const listening = await probePortListening(targetPort);
    if (!listening) {
      return true;
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  return false;
}

async function requestExistingServerRestart({
  expectedRuntimeMarker = null,
  reason = 'stale-runtime-marker',
  source = 'auto-restart-handoff',
} = {}) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/__stephanos/restart`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Connection: 'close',
      },
      body: JSON.stringify({
        expectedRuntimeMarker,
        reason,
        source,
      }),
    });
    if (!response.ok) {
      return { ok: false, status: response.status };
    }
    const payload = await response.json();
    return {
      ok: payload?.accepted === true,
      status: response.status,
      payload,
    };
  } catch {
    return { ok: false, status: null };
  }
}

// The new unavailable-listener path consumes untrusted bytes before it can
// establish canonical identity. Bound actual decoded bytes and the entire body
// read; Content-Length and a complete JSON prefix are not completion evidence.
const UNAVAILABLE_HEALTH_MAX_BYTES = 64 * 1024;
const UNAVAILABLE_HEALTH_READ_MS = 4_000;
async function readUnavailableHealthPayload(response) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const deadline = performance.now() + UNAVAILABLE_HEALTH_READ_MS;
  let timer;
  const expired = new Promise(resolve => {
    timer = setTimeout(() => resolve(null), UNAVAILABLE_HEALTH_READ_MS);
  });
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      if (performance.now() >= deadline) return null;
      const part = await Promise.race([reader.read(), expired]);
      if (!part || performance.now() >= deadline) return null;
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > UNAVAILABLE_HEALTH_MAX_BYTES) return null;
      chunks.push(Buffer.from(part.value));
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes));
    if (performance.now() >= deadline) return null;
    const payload = JSON.parse(text);
    return performance.now() < deadline ? payload : null;
  } finally {
    clearTimeout(timer);
    // Cancellation itself must not become another unbounded wait on failure.
    try { void reader.cancel().catch(() => {}); } catch {}
    reader.releaseLock();
  }
}

async function probeExistingStephanosServer(expectedRuntimeMarker) {
  try {
    const probeOrigin = new URL(healthUrl).origin;
    const [healthResponse, runtimeStatusResponse] = await Promise.all([
      fetch(healthUrl, {
        headers: {
          Accept: 'application/json',
          Connection: 'close',
        },
      }),
      fetch(`${probeOrigin}/apps/stephanos/runtime-status.json`, {
        headers: {
          Accept: 'application/json',
          Connection: 'close',
        },
      }),
    ]);

    if (!healthResponse.ok) {
      // A canonical not-current response can identify a listener for the
      // existing guarded restart, but can never qualify healthy process reuse.
      // Do not follow its runtimeUrl or retain arbitrary response fields.
      if (healthResponse.status !== 503) return { reusable: false };
      const payload = await readUnavailableHealthPayload(healthResponse);
      const knownFreshnessFailure =
        (payload?.buildFreshness === 'UNKNOWN' && ['SERVED_SOURCE_HEAD_UNPROVEN', 'SERVED_BUILD_IDENTITY_UNPROVEN'].includes(payload?.blocker)) ||
        (payload?.buildFreshness === 'STALE' && payload?.blocker === 'SERVED_BUILD_SOURCE_MISMATCH');
      if (payload?.service !== 'stephanos-dist-server' || payload?.staticRootPath !== staticRootPath ||
        payload?.distMountPath !== distMountPath || payload?.ok !== false || payload?.runtimeBuildCurrent !== false ||
        payload?.ignitionRestart?.supported !== true || !knownFreshnessFailure) return { reusable: false };
      return { reusable: false, healthStatusCode: healthResponse.status,
        payload: { service: payload.service, staticRootPath: payload.staticRootPath, distMountPath: payload.distMountPath } };
    }

    const payload = await healthResponse.json();
    const runtimeStatusReady = runtimeStatusResponse.ok;
    const resolvedRuntimeUrl = payload?.runtimeUrl || runtimeUrl;
    const [runtimeReady, servedRuntimeMarkerProbe] = await Promise.all([
      probeHttp200(resolvedRuntimeUrl),
      probeServedRuntimeMarker(resolvedRuntimeUrl),
    ]);
    const [runtimeStatusModuleMime, localUrlsModuleMime, sourceTruthProbe] = await Promise.all([
      probeJavaScriptMime(`${probeOrigin}/shared/runtime/runtimeStatusModel.mjs`),
      probeJavaScriptMime(`${probeOrigin}/shared/runtime/stephanosLocalUrls.mjs?v=live-mime-probe`),
      probeLauncherCriticalSourceTruth(probeOrigin),
    ]);
    const moduleMimeReady = runtimeStatusModuleMime.ok && localUrlsModuleMime.ok;
    const sourceTruthReady = sourceTruthProbe.ok;
    const healthRuntimeMarker = payload?.runtimeMarker || null;
    const servedRuntimeMarker = servedRuntimeMarkerProbe.runtimeMarker || null;
    const expectedScriptEntry = existsSync(stephanosDistIndexPath)
      ? extractModuleScriptEntryFromHtml(readFileSync(stephanosDistIndexPath, 'utf8'))
      : null;
    const servedScriptEntry = servedRuntimeMarkerProbe.scriptEntry || null;
    const markerMatchesExpected =
      Boolean(expectedRuntimeMarker) &&
      expectedRuntimeMarker === healthRuntimeMarker &&
      expectedRuntimeMarker === servedRuntimeMarker;
    const scriptEntryMatchesExpected =
      Boolean(expectedScriptEntry) &&
      expectedScriptEntry === servedScriptEntry;

    return {
      reusable: canReuseStephanosServer({
        payload,
        runtimeReady,
        runtimeStatusReady,
        moduleMimeReady,
        sourceTruthReady,
        markerMatchesExpected,
        scriptEntryMatchesExpected,
      }),
      runtimeReady,
      runtimeStatusReady,
      moduleMimeReady,
      sourceTruthReady,
      markerMatchesExpected,
      scriptEntryMatchesExpected,
      expectedRuntimeMarker: expectedRuntimeMarker || null,
      observedRuntimeMarkers: {
        health: healthRuntimeMarker,
        servedIndex: servedRuntimeMarker,
      },
      expectedScriptEntry,
      observedScriptEntry: servedScriptEntry,
      servedRuntimeMarkerProbe,
      moduleMimeChecks: {
        runtimeStatusModel: runtimeStatusModuleMime,
        stephanosLocalUrls: localUrlsModuleMime,
      },
      sourceTruthProbe,
      runtimeUrl: resolvedRuntimeUrl,
      payload,
    };
  } catch {
    return { reusable: false };
  }
}

export function canReuseStephanosServer({
  payload,
  runtimeReady,
  runtimeStatusReady,
  moduleMimeReady,
  sourceTruthReady,
  markerMatchesExpected,
  scriptEntryMatchesExpected,
}) {
  return (
    payload?.service === 'stephanos-dist-server' &&
    payload?.distMountPath === distMountPath &&
    payload?.staticRootPath === staticRootPath &&
    runtimeReady &&
    runtimeStatusReady &&
    moduleMimeReady &&
    sourceTruthReady &&
    markerMatchesExpected &&
    scriptEntryMatchesExpected
  );
}

async function probeLauncherCriticalSourceTruth(origin) {
  const expected = getLauncherCriticalSourceTruth();
  const expectedMap = new Map(expected.map((entry) => [entry.path, entry.sha256]));

  try {
    const response = await fetch(`${origin}/__stephanos/source-truth`, {
      headers: {
        Accept: 'application/json',
        Connection: 'close',
      },
    });
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        mismatches: ['endpoint unavailable'],
      };
    }

    const payload = await response.json();
    const servedEntries = Array.isArray(payload?.launcherCriticalSourceTruth)
      ? payload.launcherCriticalSourceTruth
      : [];
    const servedMap = new Map(servedEntries.map((entry) => [entry.path, entry.sha256]));
    const mismatches = [];

    for (const filePath of LAUNCHER_CRITICAL_SOURCE_PATHS) {
      if (expectedMap.get(filePath) !== servedMap.get(filePath)) {
        mismatches.push(filePath);
      }
    }

    return {
      ok: mismatches.length === 0,
      status: response.status,
      mismatches,
      servedEntries,
    };
  } catch {
    return {
      ok: false,
      status: null,
      mismatches: ['request failed'],
    };
  }
}

function resolveRequestFile(requestPath) {
  const generatedIconPath = resolveSpatialBridgeDistIconPath(requestPath);
  if (generatedIconPath) return { filePath: generatedIconPath };

  if (requestPath === '/apps/stephanos/dist') {
    return { redirectTo: distMountPath };
  }

  const normalizedPath = normalize(requestPath);
  const safeRelativePath = normalizedPath.replace(/^([.][.][/\\])+/, '');
  const candidatePath = resolve(staticRootPath, `.${safeRelativePath}`);

  if (!candidatePath.startsWith(staticRootPath)) {
    return { filePath: null };
  }

  let filePath = candidatePath;
  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    filePath = join(filePath, 'index.html');
  }

  return { filePath };
}

export function resolveContentType(filePath) {
  const filePathWithoutQuery = filePath.split('#', 1)[0].split('?', 1)[0];
  return mimeTypes[extname(filePathWithoutQuery).toLowerCase()] || 'application/octet-stream';
}

function resolveRequestExtension(requestPathname, filePath) {
  const requestExtension = extname(requestPathname).toLowerCase();
  if (requestExtension) {
    return requestExtension;
  }
  const filePathWithoutQuery = filePath.split('#', 1)[0].split('?', 1)[0];
  return extname(filePathWithoutQuery).toLowerCase();
}

function shouldLogLiveMimeDebug(pathname) {
  return (
    pathname === '/shared/runtime/runtimeStatusModel.mjs' ||
    pathname === '/shared/runtime/stephanosLocalUrls.mjs'
  );
}

async function finishWithSuccessWithoutForcedExit(server) {
  process.exitCode = 0;
  if (server?.listening) {
    await new Promise((resolveClose) => {
      server.close(() => resolveClose());
    });
  }
  await new Promise((resolveTick) => setImmediate(resolveTick));
}

async function closeServerHandle(server) {
  if (!server || !server.listening) {
    await new Promise((resolveTick) => setImmediate(resolveTick));
    return { closed: false };
  }

  await new Promise((resolveClose, rejectClose) => {
    server.close((error) => {
      if (error) {
        rejectClose(error);
        return;
      }
      resolveClose();
    });
  });
  await new Promise((resolveTick) => setImmediate(resolveTick));
  return { closed: true };
}

export async function shutdownServerForRestart(server, {
  exitProcess = process.env.STEPHANOS_TEST_DISABLE_EXIT !== '1',
  exitFn = (code) => process.exit(code),
  delayMs = 120,
} = {}) {
  await closeServerHandle(server);
  if (!exitProcess) {
    return { closed: true, exited: false };
  }
  setTimeout(() => {
    exitFn(0);
  }, delayMs);
  return { closed: true, exited: true };
}

// No authority cache: overlapping requests share only an in-flight capture.
// A wedged Git reader cannot block the event loop, restart route or health
// response indefinitely. The fixed Git boundary cannot launch repo helpers.
export function readServedRuntimeHead({ execFileImpl = execFile } = {}) {
  return new Promise(resolveHead => {
    let child, settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      resolveHead(value);
    };
    const deadline = setTimeout(() => {
      finish('');
      try { child?.kill(); child?.unref(); } catch { /* identity stays unknown */ }
    }, 1000);
    try {
      const git = resolveBattleBridgeGitExecution();
      child = execFileImpl(git.executable, [...git.fixedConfigArgs, 'rev-parse', 'HEAD'], {
        cwd: repoRoot, env: git.environment, shell: false, windowsHide: true,
        encoding: 'utf8', timeout: 1000, maxBuffer: 4096,
      }, (error, stdout) => {
        const value = String(stdout || '').trim();
        finish(!error && /^[a-f0-9]{40}$/.test(value) ? value : '');
      });
    } catch { finish(''); }
  });
}

export async function readServedRuntimeBuildSnapshot({
  readHead = readServedRuntimeHead,
  readMetadata = readDistMetadataJson,
  readIndex = () => readFileSync(stephanosDistIndexPath),
} = {}) {
  try {
    const expectedHead=await readHead();
    if (!/^[a-f0-9]{40}$/.test(expectedHead || '')) return {};
    const metadata=readMetadata();
    const indexBytes=readIndex();
    const embeddedMetadata=extractEmbeddedHtmlMetadata(indexBytes.toString('utf8'));
    return {expectedHead, observedHead:await readHead(), metadata, embeddedMetadata, indexBytes};
  } catch { return {}; }
}

export function createStephanosDistServer({
  shutdownForRestart = shutdownServerForRestart,
  visibilitySnapshot = null,
  readRuntimeSnapshot = readServedRuntimeBuildSnapshot,
} = {}) {
  let server;
  let captureInFlight = null;
  server = createServer(async (request, response) => {
    if (visibilitySnapshot) {
      return serveVisibilitySnapshot(request, response, visibilitySnapshot);
    }
    if (request.method === 'OPTIONS') {
      response.writeHead(204, baseHeaders);
      response.end();
      return;
    }

    const runtimeSnapshot = () => {
      if (!captureInFlight) {
        captureInFlight = Promise.resolve().then(readRuntimeSnapshot)
          .then(snapshot => ({ ...snapshot, freshness: evaluateServedBuildIdentity(snapshot) }))
          .catch(() => ({ freshness: { current: false, state: 'UNKNOWN', blocker: 'SERVED_BUILD_IDENTITY_UNPROVEN' } }))
          .finally(() => { captureInFlight = null; });
      }
      return captureInFlight;
    };
    if ((request.url || '').startsWith('/__stephanos/health')) {
      const snapshot=await runtimeSnapshot();
      response.writeHead(snapshot.freshness.current ? 200 : 503, {
        ...baseHeaders,
        'Content-Type': 'application/json; charset=utf-8',
      });
      response.end(`${JSON.stringify({...buildHealthPayload(snapshot), ok:snapshot.freshness.current, runtimeBuildCurrent:snapshot.freshness.current, buildFreshness:snapshot.freshness.state, blocker:snapshot.freshness.blocker}, null, 2)}\n`);
      return;
    }
    if ((request.url || '').startsWith('/__stephanos/restart')) {
      if (request.method !== 'POST') {
        response.writeHead(405, {
          ...baseHeaders,
          'Content-Type': 'application/json; charset=utf-8',
        });
        response.end(`${JSON.stringify({ accepted: false, message: 'POST required' })}\n`);
        return;
      }

      const bodyParts = [];
      request.on('data', (chunk) => {
        bodyParts.push(chunk);
      });
      request.on('end', () => {
        let payload = {};
        try {
          payload = JSON.parse(Buffer.concat(bodyParts).toString('utf8') || '{}');
        } catch {
          payload = {};
        }
        ignitionRestartState.requested = true;
        ignitionRestartState.requestedAt = new Date().toISOString();
        ignitionRestartState.lastResult = 'accepted';
        ignitionRestartState.source = String(payload?.source || 'operator');
        ignitionRestartState.reason = String(payload?.reason || 'manual-restart-request');
        response.writeHead(202, {
          ...baseHeaders,
          'Content-Type': 'application/json; charset=utf-8',
        });
        response.end(`${JSON.stringify({
          accepted: true,
          message: 'Ignition restart accepted; process shutting down for restart handoff.',
          requestedAt: ignitionRestartState.requestedAt,
        })}\n`);

        setImmediate(() => {
          shutdownForRestart(server).catch((error) => {
            ignitionRestartState.lastResult = 'shutdown-failed';
            console.error(`[DIST SERVER LIVE] Restart shutdown failed: ${error.message}`);
            if (process.env.STEPHANOS_TEST_DISABLE_EXIT !== '1') {
              process.exit(1);
            }
          });
        });
      });
      return;
    }
    if ((request.url || '').startsWith('/__stephanos/source-truth')) {
      const sourceSnapshot=await runtimeSnapshot();
      response.writeHead(200, {
        ...baseHeaders,
        'Content-Type': 'application/json; charset=utf-8',
      });
      const healthPayload = buildHealthPayload(sourceSnapshot);
      const launcherCriticalSourceTruth = getLauncherCriticalSourceTruth();
      response.end(`${JSON.stringify({
        runtimeMarker: healthPayload.runtimeMarker || null,
        buildTimestamp: healthPayload.buildTimestamp || null,
        sourceTruthAvailable: sourceSnapshot.freshness.current && launcherCriticalSourceTruth.every((entry) => entry.exists === true),
        sourceDistParityOk: sourceSnapshot.freshness.current ? null : false,
        buildFreshness:sourceSnapshot.freshness.state,
        blocker:sourceSnapshot.freshness.blocker,
        launcherCriticalSourceTruth,
        checkedAt: new Date().toISOString(),
      }, null, 2)}\n`);
      return;
    }
    if ((request.url || '').startsWith(OPENCLAW_READONLY_VALIDATION_ENDPOINT.path)) {
      if (request.method !== 'POST') {
        response.writeHead(405, { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8' });
        response.end(`${JSON.stringify({ validationStatus: 'blocked', executionAllowed: false, validationBlockers: ['POST required'] })}\n`);
        return;
      }
      const bodyParts = [];
      request.on('data', (chunk) => bodyParts.push(chunk));
      request.on('end', async () => {
        let payload = {};
        try { payload = JSON.parse(Buffer.concat(bodyParts).toString('utf8') || '{}'); } catch { payload = {}; }
        const validated = buildOpenClawValidationPayload(payload);
        const checkedAt = new Date().toISOString();
        if (validated.blockers.length > 0) {
          response.writeHead(400, { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8' });
          response.end(`${JSON.stringify({ validationStatus: 'blocked', validationSource: 'backend_readonly_probe', validationBlockers: validated.blockers, validationWarnings: validated.warnings, executionAllowed: false })}\n`);
          return;
        }
        const baseUrl = `http://${validated.endpointHost}:${validated.endpointPort}`;
        const healthProbe = validated.allowedProbeTypes === 'handshake_only' ? null : await fetchReadonlyProbe(`${baseUrl}${OPENCLAW_HEALTH_PATH}`);
        const handshakeProbe = validated.allowedProbeTypes === 'health_only' ? null : await fetchReadonlyProbe(`${baseUrl}${OPENCLAW_HANDSHAKE_PATH}`);
        const healthState = !healthProbe ? 'not_run' : (healthProbe.ok ? 'passing' : (healthProbe.status === 0 ? 'unavailable' : 'failing'));
        const handshakeState = !handshakeProbe ? 'not_run' : (handshakeProbe.ok ? 'compatible' : (handshakeProbe.status === 0 ? 'unavailable' : 'incompatible'));
        const capabilityDeclaration = handshakeProbe?.body?.capabilityDeclaration && typeof handshakeProbe.body.capabilityDeclaration === 'object' ? handshakeProbe.body.capabilityDeclaration : {};
        const validationWarnings = [];
        const executionClaimKeys = ['canExecuteActions', 'canEditFiles', 'canRunCommands', 'canUseBrowser', 'canUseGit', 'canAccessNetwork'].filter((key) => capabilityDeclaration[key] === true);
        if (executionClaimKeys.length > 0) validationWarnings.push(`Execution-like claims remain unapproved: ${executionClaimKeys.join(', ')}`);
        const validationStatus = (healthState === 'passing' || healthState === 'not_run') && (handshakeState === 'compatible' || handshakeState === 'not_run') ? 'succeeded' : 'failed';
        response.writeHead(200, { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8' });
        response.end(`${JSON.stringify({
          validationStatus,
          validationSource: 'backend_readonly_probe',
          healthResult: { state: healthState, message: healthProbe?.error || '', latencyMs: healthProbe?.latencyMs ?? null, checkedAt, evidence: [`probe:${OPENCLAW_HEALTH_PATH}`] },
          handshakeResult: { state: handshakeState, adapterIdentity: handshakeProbe?.body?.adapterIdentity || validated.expectedAdapterIdentity || '', protocolVersion: handshakeProbe?.body?.protocolVersion || '', expectedProtocolVersion: validated.expectedProtocolVersion || '', protocolCompatible: handshakeState === 'compatible', protocolMismatchReason: handshakeState === 'incompatible' ? 'Readonly handshake probe did not satisfy expected compatibility.' : '', capabilityDeclaration, readonlyAssurance: { readonlyOnly: true, executionDisabled: true, writeAccessDisabled: true, commandExecutionDisabled: true, browserControlDisabled: true, gitWriteDisabled: true, networkActionDisabled: true }, checkedAt, evidence: [`probe:${OPENCLAW_HANDSHAKE_PATH}`] },
          validationBlockers: [],
          validationWarnings,
          validationEvidence: ['safe-probe-path:available', `probe-type:${validated.allowedProbeTypes}`],
          executionAllowed: false,
        })}\n`);
      });
      return;
    }

    const requestUrl = new URL(request.url || '/', `http://${host}:${port}`);

    if (requestUrl.pathname === '/apps/stephanos/runtime-status.json') {
      const snapshot=await runtimeSnapshot();
      response.writeHead(snapshot.freshness.current ? 200 : 503, {
        ...baseHeaders,
        'Content-Type': 'application/json; charset=utf-8',
      });
      const runtimeStatus = buildRuntimeStatusPayload(snapshot);
      response.end(`${JSON.stringify({...runtimeStatus, state:snapshot.freshness.current ? (runtimeStatus.state || 'ready') : 'stale', runtimeMarker:snapshot.metadata?.runtimeMarker || null, gitCommit:snapshot.metadata?.gitCommit || null, runtimeBuildCurrent:snapshot.freshness.current, blocker:snapshot.freshness.blocker}, null, 2)}
`);
      return;
    }

    // A slash on the legacy launcher filename breaks its relative module URL.
    if (requestUrl.pathname === '/index.html/') {
      sendRedirect(response, '/index.html' + requestUrl.search);
      return;
    }

    const { redirectTo, filePath } = resolveRequestFile(requestUrl.pathname);
    if (filePath && (filePath.toLowerCase() === stephanosDistIndexPath.toLowerCase() || filePath.toLowerCase().startsWith(resolve(repoRoot, 'apps', 'stephanos', 'dist').toLowerCase() + normalize('/')))) {
      const snapshot=await runtimeSnapshot();
      if(!snapshot.freshness.current) {
        response.writeHead(503,{...baseHeaders,'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
        response.end('Stephanos UI rebuild required: '+snapshot.freshness.blocker+'. Use the existing guarded Ignition repair.');
        return;
      }
      if(filePath.toLowerCase()===stephanosDistIndexPath.toLowerCase() && snapshot.indexBytes) {
        response.writeHead(200,{...baseHeaders,'Content-Type':'text/html; charset=utf-8','Content-Length':snapshot.indexBytes.length});
        response.end(snapshot.indexBytes);
        return;
      }
    }



    if (redirectTo) {
      sendRedirect(response, redirectTo);
      return;
    }

    if (!filePath || !existsSync(filePath)) {
      sendNotFound(response);
      return;
    }

    const fileSize = statSync(filePath).size;
    const extension = resolveRequestExtension(requestUrl.pathname, filePath);
    const contentType = mimeTypes[extension] || resolveContentType(filePath);
    if (mimeDebugEnabled) {
      console.log(
        `[DIST SERVER MIME DEBUG] requestedUrl="${request.url || '/'}" pathname="${requestUrl.pathname}" filePath="${filePath}" contentType="${contentType}"`,
      );
    }
    if (shouldLogLiveMimeDebug(requestUrl.pathname)) {
      console.log(
        `[DIST SERVER LIVE MIME] requestedUrl="${request.url || '/'}" pathname="${requestUrl.pathname}" filePath="${filePath}" extension="${extension || '(none)'}" contentType="${contentType}"`,
      );
    }
    response.writeHead(200, {
      ...baseHeaders,
      'Content-Type': contentType,
      'Content-Length': fileSize,
    });
    if (shouldLogLiveMimeDebug(requestUrl.pathname)) {
      console.log(
        `[DIST SERVER LIVE MIME] writeHead path="${requestUrl.pathname}" contentType="${contentType}"`,
      );
    }
    createReadStream(filePath).pipe(response);
  });
  return server;
}

// A separately admitted start-only profile of this existing server. It has no
// filesystem fallback, proxy, restart endpoint or network-probe/control route.
// Bytes are captured and verified before binding, so later disk edits cannot
// silently change the approved static surface.
export function serveVisibilitySnapshot(request, response, snapshot) {
  const headers = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    // Historical visibility must not execute the previous build in the current
    // room's storage origin. This is a static network response only, not an
    // interactive application or proof about an already-installed service worker.
    'Content-Security-Policy': "default-src 'none'; script-src 'none'; script-src-elem 'none'; script-src-attr 'none'; worker-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  };
  const reply = (status, type, bytes) => {
    response.writeHead(status, { ...headers, 'Content-Type': type, 'Content-Length': Buffer.byteLength(bytes) });
    response.end(request.method === 'HEAD' ? undefined : bytes);
  };
  if (!['GET', 'HEAD'].includes(request.method))
    return reply(405, 'application/json', JSON.stringify({ ok: false, blocker: 'FRONTEND_VISIBILITY_CONTROLS_DISABLED' }));
  let pathname;
  try { pathname = new URL(request.url, 'http://127.0.0.1:4173').pathname; }
  catch { return reply(400, 'text/plain', 'Invalid path'); }
  if (pathname === '/__stephanos/health')
    return reply(200, 'application/json', JSON.stringify(snapshot.receipt));
  if (pathname === '/__stephanos/source-truth')
    return reply(200, 'application/json', JSON.stringify({
      sourceTruthAvailable: snapshot.receipt.launcherCriticalSourceTruth?.length === 4
        && snapshot.receipt.launcherCriticalSourceTruth.every(entry => entry.exists === true), sourceDistParityOk: null,
      launcherCriticalSourceTruth: snapshot.receipt.launcherCriticalSourceTruth,
      mode: 'visibility-only',
    }));
  if (pathname === '/apps/stephanos/runtime-status.json')
    return reply(200, 'application/json', JSON.stringify({
      state: 'degraded', mode: 'visibility-only',
      runtimeMarker: snapshot.receipt.runtimeMarker, gitCommit: snapshot.receipt.existingBuildHead,
      buildTimestamp: snapshot.receipt.buildTimestamp,
      message: 'Static visibility only. Controls disabled; repair custody and service health remain unverified.',
    }));
  const key = pathname === '/' ? 'index.html' : pathname.slice(1);
  const bytes = snapshot.files.get(key) || (pathname.endsWith('/') ? snapshot.files.get(key + 'index.html') : null);
  if (!bytes) return reply(404, 'text/plain', 'Not found');
  // Keep captured bytes unchanged for integrity and visibility diagnostics,
  // but never grant a historical JS asset executable MIME on this endpoint.
  const type = resolveContentType(key.endsWith('/') ? key + 'index.html' : key);
  return reply(200, type.startsWith('text/javascript') ? 'text/plain; charset=utf-8' : type, bytes);
}

export async function startFreshServerAfterPortClose({
  targetPort = port,
  targetHost = host,
  staleServerClosed,
  createServerFn = createStephanosDistServer,
  listenFn = (freshServer) => freshServer.listen(targetPort, targetHost),
} = {}) {
  if (!staleServerClosed) {
    return { started: false, blocked: true, reason: 'stale-server-did-not-exit' };
  }
  const freshServer = createServerFn();
  await new Promise((resolveListen, rejectListen) => {
    const onError = (error) => {
      freshServer.off?.('listening', onListening);
      rejectListen(error);
    };
    const onListening = () => {
      freshServer.off?.('error', onError);
      resolveListen();
    };
    freshServer.once?.('error', onError);
    freshServer.once?.('listening', onListening);
    listenFn(freshServer);
    if (!freshServer.once) {
      resolveListen();
    }
  });
  return { started: true, blocked: false, freshServer };
}

async function replaceStaleServerAfterAcceptedRestart(server, restartResponse, reasonLabel) {
  if (!restartResponse.ok) {
    return { started: false, blocked: true, reason: 'restart-request-refused' };
  }

  await closeServerHandle(server);
  const staleServerClosed = await waitForPortToClose(port);
  const freshStart = await startFreshServerAfterPortClose({ staleServerClosed });
  if (!freshStart.started) {
    console.error(`[DIST SERVER LIVE] Restart request accepted for ${reasonLabel} but stale server did not exit in time.`);
  }
  return freshStart;
}

if (isMainModule) {
  const [port4173Listening, port5173Listening] = await Promise.all([
    probePortListening(4173),
    probePortListening(5173),
  ]);
  console.log(`[DIST SERVER LIVE] Intended mode: ${ignitionMode}`);
  console.log(`[DIST SERVER LIVE] Intended final URL: ${launcherShellUrl}`);
  console.log(`[DIST SERVER LIVE] 4173 already listening: ${port4173Listening ? 'yes' : 'no'}`);
  console.log(`[DIST SERVER LIVE] 5173 already listening: ${port5173Listening ? 'yes' : 'no'}`);

  const server = createStephanosDistServer();

  server.on('error', async (error) => {
    if (error?.code !== 'EADDRINUSE') {
      console.error('[DIST SERVER LIVE] Failed to start static server.');
      console.error(error);
      process.exit(1);
      return;
    }

    const expectedBuildMetadata = existsSync(stephanosDistMetadataPath) ? readDistMetadataJson() : null;
    const expectedRuntimeMarker = expectedBuildMetadata?.runtimeMarker || null;
    const existingServer = await probeExistingStephanosServer(expectedRuntimeMarker);
    console.log(`[DIST SERVER LIVE] Expected runtime marker from local dist metadata: ${expectedRuntimeMarker || 'unavailable'}`);
    console.log(`[DIST SERVER LIVE] Existing server marker (health): ${existingServer.observedRuntimeMarkers?.health || 'unavailable'}`);
    console.log(`[DIST SERVER LIVE] Existing server marker (served index): ${existingServer.observedRuntimeMarkers?.servedIndex || 'unavailable'}`);
    console.log(`[DIST SERVER LIVE] Expected served script entry: ${existingServer.expectedScriptEntry || 'unavailable'}`);
    console.log(`[DIST SERVER LIVE] Existing server script entry: ${existingServer.observedScriptEntry || 'unavailable'}`);
    if (existingServer.reusable) {
      console.log(`[DIST SERVER LIVE] Stephanos dist server already running on ${port}, reusing current process`);
      console.log(`[DIST SERVER LIVE] Stephanos static root: ${relative(repoRoot, staticRootPath) || '.'}`);
      console.log(`[DIST SERVER LIVE] Open the built runtime at ${existingServer.runtimeUrl}`);
      console.log(`[DIST SERVER LIVE] Open the launcher shell at ${launcherShellUrl}`);
      await finishWithSuccessWithoutForcedExit(server);
      return;
    }

    if (existingServer.payload?.service === 'stephanos-dist-server' && existingServer.runtimeReady && !existingServer.scriptEntryMatchesExpected) {
      console.error(`[DIST SERVER LIVE] Existing Stephanos server on port ${port} is stale; dist index script entry mismatch.`);
      console.error(`[DIST SERVER LIVE] expected script entry=${existingServer.expectedScriptEntry || 'unavailable'}`);
      console.error(`[DIST SERVER LIVE] observed script entry=${existingServer.observedScriptEntry || 'unavailable'}`);
      const restartResponse = await requestExistingServerRestart({
        expectedRuntimeMarker,
        reason: 'dist-script-entry-mismatch',
      });
      const freshStart = await replaceStaleServerAfterAcceptedRestart(server, restartResponse, 'dist-script-entry-mismatch');
      if (freshStart.reason === 'restart-request-refused') {
        console.error(`[DIST SERVER LIVE] Stop the stale process on port ${port} and restart to serve current dist index.`);
        process.exit(1);
        return;
      }
      if (!freshStart.started) {
        process.exit(1);
        return;
      }
      return;
    }

    if (existingServer.payload?.service === 'stephanos-dist-server' && !existingServer.markerMatchesExpected) {
      console.error(`[DIST SERVER LIVE] Existing Stephanos server on port ${port} is stale; runtime marker mismatch.`);
      console.error(`[DIST SERVER LIVE] expected marker=${existingServer.expectedRuntimeMarker || 'unavailable'}`);
      console.error(`[DIST SERVER LIVE] observed marker from health=${existingServer.observedRuntimeMarkers?.health || 'unavailable'}`);
      console.error(`[DIST SERVER LIVE] observed marker from served index=${existingServer.observedRuntimeMarkers?.servedIndex || 'unavailable'}`);
      const restartResponse = await requestExistingServerRestart({
        expectedRuntimeMarker,
        reason: 'runtime-marker-mismatch',
      });
      const freshStart = await replaceStaleServerAfterAcceptedRestart(server, restartResponse, 'runtime-marker-mismatch');
      if (freshStart.reason === 'restart-request-refused') {
        console.error(`[DIST SERVER LIVE] Refusing process reuse. Stop the stale process on port ${port} and restart.`);
        process.exit(1);
        return;
      }
      if (!freshStart.started) {
        process.exit(1);
        return;
      }
      return;
    }

    if (existingServer.payload?.service === 'stephanos-dist-server' && existingServer.runtimeReady && !existingServer.moduleMimeReady) {
      console.error(`[DIST SERVER LIVE] Existing Stephanos server on port ${port} failed module MIME checks; refusing reuse.`);
      console.error(`[DIST SERVER LIVE] runtimeStatusModel.mjs -> status=${existingServer.moduleMimeChecks?.runtimeStatusModel?.status ?? 'n/a'}, content-type=${existingServer.moduleMimeChecks?.runtimeStatusModel?.contentType ?? 'n/a'}`);
      console.error(`[DIST SERVER LIVE] stephanosLocalUrls.mjs?v=live-mime-probe -> status=${existingServer.moduleMimeChecks?.stephanosLocalUrls?.status ?? 'n/a'}, content-type=${existingServer.moduleMimeChecks?.stephanosLocalUrls?.contentType ?? 'n/a'}`);
      const restartResponse = await requestExistingServerRestart({
        expectedRuntimeMarker,
        reason: 'module-mime-mismatch',
      });
      const freshStart = await replaceStaleServerAfterAcceptedRestart(server, restartResponse, 'module-mime-mismatch');
      if (freshStart.reason === 'restart-request-refused') {
        console.error(`[DIST SERVER LIVE] Stop the stale process on port ${port} and restart to launch a fresh server.`);
        process.exit(1);
        return;
      }
      if (!freshStart.started) {
        process.exit(1);
        return;
      }
      return;
    }

    if (existingServer.payload?.service === 'stephanos-dist-server' && existingServer.runtimeReady && !existingServer.runtimeStatusReady) {
      console.error(`[DIST SERVER LIVE] Existing Stephanos server on port ${port} is missing /apps/stephanos/runtime-status.json; refusing reuse.`);
      const restartResponse = await requestExistingServerRestart({
        expectedRuntimeMarker,
        reason: 'runtime-status-route-missing',
      });
      const freshStart = await replaceStaleServerAfterAcceptedRestart(server, restartResponse, 'runtime-status-route-missing');
      if (freshStart.reason === 'restart-request-refused') {
        console.error(`[DIST SERVER LIVE] Stop the stale process on port ${port} and restart to serve runtime-status route.`);
        process.exit(1);
        return;
      }
      if (!freshStart.started) {
        process.exit(1);
        return;
      }
      return;
    }

    if (existingServer.payload?.service === 'stephanos-dist-server' && existingServer.runtimeReady && !existingServer.sourceTruthReady) {
      console.error(`[DIST SERVER LIVE] Existing Stephanos server on port ${port} failed launcher source parity checks; refusing reuse.`);
      console.error(`[DIST SERVER LIVE] mismatched launcher-critical files: ${(existingServer.sourceTruthProbe?.mismatches || []).join(', ') || 'unknown'}`);
      const restartResponse = await requestExistingServerRestart({
        expectedRuntimeMarker,
        reason: 'launcher-source-parity-mismatch',
      });
      const freshStart = await replaceStaleServerAfterAcceptedRestart(server, restartResponse, 'launcher-source-parity-mismatch');
      if (freshStart.reason === 'restart-request-refused') {
        console.error(`[DIST SERVER LIVE] Stop the stale process on port ${port} and restart to serve current launcher source.`);
        process.exit(1);
        return;
      }
      if (!freshStart.started) {
        process.exit(1);
        return;
      }
      return;
    }

    console.error(`[DIST SERVER LIVE] Port ${port} is occupied by a non-Stephanos process, cannot continue.`);
    process.exit(1);
  });

  server.listen(port, host, async () => {
    const readiness = await verifyServedRuntime(runtimeUrl);
    if (!readiness.ready) {
      console.error('[DIST SERVER LIVE] Static server started but the declared runtime URL did not return HTTP 200.');
      console.error(`[DIST SERVER LIVE] Health URL ready: ${readiness.healthOk}`);
      console.error(`[DIST SERVER LIVE] Runtime URL ready: ${readiness.runtimeOk}`);
      process.exit(1);
      return;
    }

    const buildMetadata = existsSync(stephanosDistMetadataPath) ? readDistMetadataJson() : null;
    console.log(`[DIST SERVER LIVE] Stephanos static server running at http://${host}:${port}/`);
    console.log(`[DIST SERVER LIVE] Stephanos static root: ${relative(repoRoot, staticRootPath) || '.'}`);
    console.log(`[DIST SERVER LIVE] Stephanos health endpoint: ${healthUrl}`);
    console.log(`[DIST SERVER LIVE] Built runtime URL: ${runtimeUrl}`);
    console.log(`[DIST SERVER LIVE] Launcher shell URL: ${launcherShellUrl}`);
    if (buildMetadata) {
      console.log(`[DIST SERVER LIVE] Runtime marker: ${buildMetadata.runtimeMarker}`);
      console.log(`[DIST SERVER LIVE] Git commit: ${buildMetadata.gitCommit}`);
      console.log(`[DIST SERVER LIVE] Build timestamp: ${buildMetadata.buildTimestamp}`);
    }
  });
}

// Fixed frontend source admission requires canonical LF deployment bytes.
