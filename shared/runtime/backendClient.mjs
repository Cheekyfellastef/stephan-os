import {
  readPersistedStephanosHomeNode,
  resolveStephanosHostedExecutionBridgeUrl,
  readPersistedStephanosLastKnownNode,
  resolveStephanosBackendBaseUrl,
  validateStephanosBackendTargetUrl,
} from './stephanosHomeNode.mjs';

const DEFAULT_BACKEND_TIMEOUT_MS = 5000;

function safeString(value = '') {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveFrontendOrigin(runtimeContext = {}) {
  if (safeString(runtimeContext.frontendOrigin)) {
    return safeString(runtimeContext.frontendOrigin);
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  return '';
}

function resolveLocalLoopbackBackendOrigin(frontendOrigin = '') {
  const raw = safeString(frontendOrigin);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const hostname = String(parsed.hostname || '').toLowerCase();
    if (!['localhost', '127.0.0.1', '0.0.0.0'].includes(hostname)) return '';
    parsed.port = '8787';
    return parsed.origin;
  } catch {
    return '';
  }
}

function normalizeHostedExecutionOrigin(value = '', frontendOrigin = '') {
  const raw = safeString(value);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const frontend = frontendOrigin ? new URL(frontendOrigin) : null;
    const hostname = String(parsed.hostname || '').toLowerCase();
    const loopback = ['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(hostname);
    if (parsed.protocol !== 'https:' || loopback) return '';
    if (frontend?.origin && frontend.origin === parsed.origin) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

function diagnosticOrigin(value = '') {
  try {
    const url = new URL(safeString(value));
    return ['http:', 'https:'].includes(url.protocol) ? url.origin : '';
  } catch { return ''; }
}

// One selection supplies both the transport and its diagnostic projection.
// Selection never means that fetch ran, a response arrived, or a service passed.
export function resolveStephanosBackendClientTarget(runtimeContext = {}) {
  const storage = runtimeContext.storage || globalThis?.localStorage;
  const frontendOrigin = resolveFrontendOrigin(runtimeContext);
  const manualNode = runtimeContext.manualNode || readPersistedStephanosHomeNode(storage);
  const lastKnownNode = runtimeContext.lastKnownNode || readPersistedStephanosLastKnownNode(storage);
  const explicitBaseUrl = safeString(runtimeContext.baseUrl);
  const requestedBaseUrl = diagnosticOrigin(explicitBaseUrl);
  const selected = (resolvedBaseUrl, resolutionSource, resolutionFallbackUsed = false) => Object.freeze({
    requestedBaseUrl, resolvedBaseUrl, resolutionSource, resolutionFallbackUsed,
    // Hosted policy replacement is selection, not an executed failover.
    policyReplacementUsed: resolutionSource === 'hosted-https-execution-bridge'
      && Boolean(explicitBaseUrl) && requestedBaseUrl !== resolvedBaseUrl,
  });
  let hostedSession = false;
  try {
    const frontend = new URL(frontendOrigin);
    hostedSession = frontend.protocol === 'https:' && !['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(frontend.hostname.toLowerCase());
  } catch { hostedSession = false; }
  const directBridgeUrl = runtimeContext.homeNodeBridge?.backendUrl || runtimeContext.bridgeUrl || '';
  const hostedExecutionBridgeUrl = resolveStephanosHostedExecutionBridgeUrl({
    frontendOrigin, storage,
    candidates: [runtimeContext.hostedExecutionBridgeUrl, runtimeContext.homeNodeBridge?.executionUrl, directBridgeUrl],
  });
  if (hostedSession) {
    const baseUrl = normalizeHostedExecutionOrigin(hostedExecutionBridgeUrl || directBridgeUrl, frontendOrigin);
    return selected(baseUrl, baseUrl ? 'hosted-https-execution-bridge' : 'hosted-route-unavailable');
  }
  if (explicitBaseUrl) {
    const explicit = validateStephanosBackendTargetUrl(explicitBaseUrl, { allowLoopback: true });
    if (explicit.ok && explicit.normalizedUrl) return selected(explicit.normalizedUrl, 'explicit-backend');
  }
  const loopback = resolveLocalLoopbackBackendOrigin(frontendOrigin);
  if (loopback) return selected(loopback, 'local-loopback-default', Boolean(explicitBaseUrl));
  return selected(resolveStephanosBackendBaseUrl({
    currentOrigin: frontendOrigin, manualNode, lastKnownNode, explicitBaseUrl: '', bridgeUrl: directBridgeUrl,
  }), 'shared-home-node-resolution', Boolean(explicitBaseUrl));
}
function resolveBackendBaseUrl(runtimeContext = {}) {
  return resolveStephanosBackendClientTarget(runtimeContext).resolvedBaseUrl;
}
// Bounded diagnostics only: no route/provider/health decision consumes this.
// Causal stages cannot be promoted by a merely selected URL.
export function projectStephanosBackendTransport(value = {}) {
  value = value && typeof value === 'object' ? value : {};
  const resolvedBaseUrl = diagnosticOrigin(value.resolvedBaseUrl);
  // Preserve the exact existing request identity, including whitespace/long paths.
  // Display formatting must never be fed back into this causal projection.
  const method = String(value.method || '');
  const path = String(value.path || '');
  const expectedUrl = resolvedBaseUrl ? joinBackendUrl(resolvedBaseUrl, path) : '';
  const requestAttempted = Boolean(resolvedBaseUrl && value.requestAttempted === true && value.attemptedUrl === expectedUrl);
  const responseObserved = requestAttempted && value.responseObserved === true;
  const status = responseObserved && Number.isInteger(value.status) && value.status >= 100 && value.status <= 599 ? value.status : 0;
  const requestSucceeded = responseObserved && status >= 200 && status < 300 && value.requestSucceeded === true;
  return Object.freeze({
    requestedBaseUrl: diagnosticOrigin(value.requestedBaseUrl), resolvedBaseUrl,
    resolutionSource: safeString(value.resolutionSource).slice(0, 80) || 'unknown',
    resolutionFallbackUsed: value.resolutionFallbackUsed === true,
    policyReplacementUsed: value.policyReplacementUsed === true,
    method, path, requestAttempted, attemptedUrl: requestAttempted ? expectedUrl : '',
    responseObserved, status, requestSucceeded, successfulBaseUrl: requestSucceeded ? resolvedBaseUrl : '',
  });
}
function createAbortController(timeoutMs, externalSignal) {
  const controller = new AbortController();
  const resolvedTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_BACKEND_TIMEOUT_MS;
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, resolvedTimeout);

  const onAbort = () => controller.abort(externalSignal.reason);
  externalSignal?.addEventListener('abort', onAbort, { once: true });
  if (externalSignal?.aborted) onAbort();
  const cleanup = () => {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onAbort);
  };
  return { controller, cleanup };
}

function joinBackendUrl(baseUrl, path) {
  const normalizedBase = safeString(baseUrl).replace(/\/$/, '');
  const normalizedPath = String(path || '').startsWith('/') ? String(path || '') : `/${String(path || '')}`;
  return `${normalizedBase}${normalizedPath}`;
}

export async function requestStephanosBackend({
  path = '/', method = 'GET', body, headers = {}, runtimeContext = {},
  fetchImpl = globalThis?.fetch, timeoutMs = DEFAULT_BACKEND_TIMEOUT_MS, signal, diagnostics,
  requireExactResponseUrl = false,
} = {}) {
  const selection = resolveStephanosBackendClientTarget(runtimeContext);
  const baseUrl = selection.resolvedBaseUrl;
  const url = baseUrl ? joinBackendUrl(baseUrl, path) : '';
  let requestAttempted = false, responseObserved = false, status = 0, requestSucceeded = false;
  const transport = () => projectStephanosBackendTransport({
    ...selection, method, path, requestAttempted, attemptedUrl: requestAttempted ? url : '',
    responseObserved, status, requestSucceeded,
  });
  const report = (ok, error = '') => {
    // A diagnostic observer cannot change the actual transport result.
    try { diagnostics?.({ ok, method, path, baseUrl, url: requestAttempted ? url : '', status, error, transport: transport() }); } catch {}
  };
  const decorate = (error) => {
    // Preserve upstream exception identity, including caller cancellation.
    if (error && (typeof error === 'object' || typeof error === 'function')) {
      try { Object.assign(error, { baseUrl, path, url: requestAttempted ? url : '', transport: transport() }); } catch {}
    }
    return error;
  };
  if (!baseUrl) {
    const error = Object.assign(new Error('No hosted Stephanos HTTPS execution bridge is configured for this surface.'), { code: 'hosted-backend-route-unavailable' });
    report(false, error.code); throw decorate(error);
  }
  if (typeof fetchImpl !== 'function') {
    const error = new Error('Fetch is unavailable; cannot contact Stephanos backend.');
    report(false, 'fetch-unavailable'); throw decorate(error);
  }
  if (signal?.aborted) {
    report(false, 'caller-cancelled');
    try { signal.throwIfAborted(); } catch (error) { throw decorate(error); }
  }
  const requestHeaders = { Accept: 'application/json', 'Cache-Control': 'no-cache', ...headers };
  const hasJsonBody = body !== undefined;
  if (hasJsonBody && !requestHeaders['Content-Type']) requestHeaders['Content-Type'] = 'application/json';
  const { controller, cleanup } = createAbortController(timeoutMs, signal);
  try {
    const serializedBody = hasJsonBody ? JSON.stringify(body) : undefined;
    requestAttempted = true;
    const response = await fetchImpl(url, {
      method, cache: 'no-store', headers: requestHeaders, body: serializedBody, signal: controller.signal,
      ...(requireExactResponseUrl === true ? { redirect: 'error' } : {}),
    });
    responseObserved = true;
    status = response.status;
    if (requireExactResponseUrl === true) {
      // This opt-in read may not consume a body served from a redirected or
      // different origin/path/query. The caller's existing destination policy
      // is untouched, and other requests retain the browser's default behavior.
      let exact = false;
      try { exact = response.redirected === false && new URL(response.url).href === new URL(url).href; }
      catch { /* missing or malformed observation remains unverified */ }
      if (!exact) throw Object.assign(new Error('Backend response URL did not match the requested destination.'), { code: 'backend-response-url-mismatch' });
    }
    const text = await response.text();
    let json = null;
    if (text) {
      try { json = JSON.parse(text); }
      catch { throw new Error('Stephanos backend returned malformed JSON from ' + path + '.'); }
    }
    if (!response.ok) {
      throw Object.assign(new Error((json && json.error) || 'Stephanos backend request failed with HTTP ' + response.status + '.'), { status: response.status, payload: json });
    }
    requestSucceeded = true;
    report(true);
    return { ok: true, status: response.status, text, json: json || {}, baseUrl, path, url, transport: transport() };
  } catch (error) {
    if (signal?.aborted) {
      report(false, 'caller-cancelled');
      try { signal.throwIfAborted(); } catch (cancelled) { throw decorate(cancelled); }
    }
    report(false, error?.message || 'unknown-error');
    if (error?.name === 'AbortError') {
      throw decorate(Object.assign(new Error('Stephanos backend request timed out after ' + timeoutMs + 'ms for ' + path + '.'), { code: 'backend-timeout' }));
    }
    throw decorate(error);
  } finally { cleanup(); }
}

export { resolveBackendBaseUrl as resolveStephanosBackendClientBaseUrl };
