import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL } from './stephanosHomeNode.mjs';
import { requestStephanosBackend, resolveStephanosBackendClientBaseUrl, resolveStephanosBackendClientTarget, projectStephanosBackendTransport } from './backendClient.mjs';

test('caller cancellation aborts actual fetch without relabelling it as a backend timeout', async () => {
  const controller = new AbortController();
  let began, observed;
  const started = new Promise(resolve => { began = resolve; });
  const request = requestStephanosBackend({
    runtimeContext: { frontendOrigin: 'http://127.0.0.1:4173' }, signal: controller.signal,
    fetchImpl: (_url, { signal }) => { observed = signal; began(); return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })); },
  });
  await started; controller.abort();
  await assert.rejects(request, { name: 'AbortError' });
  assert.equal(observed.aborted, true);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
});

test('completed polls remove external abort listeners and pre-aborted requests never fetch', async () => {
  const controller = new AbortController();
  let calls = 0;
  const options = {
    runtimeContext: { frontendOrigin: 'http://127.0.0.1:4173' }, signal: controller.signal,
    fetchImpl: async () => { calls++; return { ok: true, status: 200, text: async () => '{}' }; },
  };
  for (let i = 0; i < 25; i++) {
    await requestStephanosBackend(options);
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  }
  controller.abort();
  await assert.rejects(requestStephanosBackend(options), { name: 'AbortError' });
  assert.equal(calls, 25);
});

test('resolveStephanosBackendClientBaseUrl reuses shared resolver defaults', () => {
  const baseUrl = resolveStephanosBackendClientBaseUrl({
    frontendOrigin: 'http://192.168.0.55:5173',
  });

  assert.equal(baseUrl, 'http://192.168.0.55:8787');
});

test('requestStephanosBackend performs JSON transport through resolved base URL', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({ ok: true, service: 'stephanos-server' });
      },
    };
  };

  const response = await requestStephanosBackend({
    path: '/api/health',
    runtimeContext: {
      baseUrl: 'http://127.0.0.1:8787',
    },
    fetchImpl,
  });

  assert.equal(calls[0].url, 'http://127.0.0.1:8787/api/health');
  assert.equal(response.baseUrl, 'http://127.0.0.1:8787');
  assert.equal(response.path, '/api/health');
  assert.equal(response.json.service, 'stephanos-server');
});

test('requestStephanosBackend throws structured HTTP errors', async () => {
  const fetchImpl = async () => ({
    ok: false,
    status: 503,
    async text() {
      return JSON.stringify({ error: 'offline' });
    },
  });

  await assert.rejects(
    () => requestStephanosBackend({
      path: '/api/health',
      runtimeContext: { baseUrl: 'http://127.0.0.1:8787' },
      fetchImpl,
    }),
    /offline/,
  );
});


test('loopback Battle Bridge surface prefers same-machine backend over stale remembered bridge', () => {
  const baseUrl = resolveStephanosBackendClientBaseUrl({
    frontendOrigin: 'http://127.0.0.1:4173',
    bridgeUrl: 'http://192.168.0.198:8787',
    homeNodeBridge: { backendUrl: 'http://192.168.0.198:8787' },
  });

  assert.equal(baseUrl, 'http://127.0.0.1:8787');
});

test('localhost Battle Bridge surface prefers localhost backend over stale remote bridge', () => {
  const baseUrl = resolveStephanosBackendClientBaseUrl({
    frontendOrigin: 'http://localhost:4173',
    bridgeUrl: 'http://100.88.0.2:8787',
  });

  assert.equal(baseUrl, 'http://localhost:8787');
});

test('explicit backend override remains authoritative on a loopback surface', () => {
  const baseUrl = resolveStephanosBackendClientBaseUrl({
    frontendOrigin: 'http://127.0.0.1:4173',
    baseUrl: 'http://192.168.0.50:8787',
    bridgeUrl: 'http://192.168.0.198:8787',
  });

  assert.equal(baseUrl, 'http://192.168.0.50:8787');
});


const hostedTransportFixture = () => ({
  frontendOrigin: 'https://launcher.example',
  baseUrl: 'http://192.168.0.198:8787',
  hostedExecutionBridgeUrl: 'https://accepted-backend.example',
  storage: { getItem() { return null; } },
});

test('one hosted resolution supplies the actual fetch target and separate transport stages', async () => {
  const context = hostedTransportFixture();
  const selected = resolveStephanosBackendClientTarget(context);
  assert.equal(selected.resolvedBaseUrl, 'https://accepted-backend.example');
  assert.equal(selected.policyReplacementUsed, true);
  assert.equal(selected.resolutionFallbackUsed, false);
  assert.equal('requestAttempted' in selected, false);
  let invoked;
  const response = await requestStephanosBackend({
    path: '/api/health', runtimeContext: context,
    fetchImpl: async url => {
      invoked = url;
      context.hostedExecutionBridgeUrl = 'https://later-config.example';
      return { ok: true, status: 200, text: async () => '{"service":"stephanos-server"}' };
    },
  });
  assert.equal(invoked, 'https://accepted-backend.example/api/health');
  assert.equal(response.baseUrl, 'https://accepted-backend.example');
  assert.equal(response.transport.requestedBaseUrl, 'http://192.168.0.198:8787');
  assert.equal(response.transport.resolvedBaseUrl, response.baseUrl);
  assert.equal(response.transport.attemptedUrl, invoked);
  assert.equal(response.transport.responseObserved, true);
  assert.equal(response.transport.requestSucceeded, true);
  assert.equal(response.transport.successfulBaseUrl, response.baseUrl);
});

test('network rejection preserves original error and actual attempt without inventing a response', async () => {
  const original = Object.assign(new Error('network denied'), { baseUrl: 'https://forged.example' });
  let observed;
  await assert.rejects(requestStephanosBackend({
    path: '/api/health', runtimeContext: hostedTransportFixture(),
    diagnostics: event => { observed = event.transport; },
    fetchImpl: async () => { throw original; },
  }), error => error === original);
  assert.equal(observed.resolvedBaseUrl, 'https://accepted-backend.example');
  assert.equal(observed.requestAttempted, true);
  assert.equal(observed.responseObserved, false);
  assert.equal(observed.requestSucceeded, false);
  assert.equal(observed.successfulBaseUrl, '');
  assert.equal(original.baseUrl, observed.resolvedBaseUrl);
});

test('observed HTTP, parse and body-read failures retain response truth without exchange success', async () => {
  for (const response of [
    { ok: false, status: 503, text: async () => '{"error":"unavailable"}' },
    { ok: true, status: 200, text: async () => 'not json' },
    { ok: true, status: 200, text: async () => { throw new Error('body failed'); } },
  ]) {
    let observed;
    await assert.rejects(requestStephanosBackend({
      path: '/api/health', runtimeContext: hostedTransportFixture(),
      diagnostics: event => { observed = event.transport; }, fetchImpl: async () => response,
    }));
    assert.equal(observed.requestAttempted, true);
    assert.equal(observed.responseObserved, true);
    assert.equal(observed.status, response.status);
    assert.equal(observed.requestSucceeded, false);
    assert.equal(observed.successfulBaseUrl, '');
  }
});

test('missing route, pre-cancellation and serialization failure never claim invocation', async () => {
  let calls = 0;
  const controller = new AbortController(); controller.abort();
  const circular = {}; circular.self = circular;
  for (const extra of [
    { runtimeContext: { frontendOrigin: STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL, storage: { getItem() { return null; } } } },
    { signal: controller.signal },
    { body: circular },
  ]) {
    let observed;
    await assert.rejects(requestStephanosBackend({
      path: '/api/health', runtimeContext: hostedTransportFixture(), ...extra,
      diagnostics: event => { observed = event.transport; },
      fetchImpl: async () => { calls++; throw Error('must not fetch'); },
    }));
    assert.equal(observed.requestAttempted, false);
    assert.equal(observed.attemptedUrl, '');
    assert.equal(observed.responseObserved, false);
    assert.equal(observed.requestSucceeded, false);
  }
  assert.equal(calls, 0);
});

test('optional diagnostics cannot relabel successful transport or leak unrelated fields', async () => {
  const response = await requestStephanosBackend({
    runtimeContext: hostedTransportFixture(),
    diagnostics() { throw Error('observer failed'); },
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => '{}' }),
  });
  assert.equal(response.ok, true);
  assert.equal(response.transport.requestSucceeded, true);
  const projected = projectStephanosBackendTransport({
    ...response.transport, secret: 'must not project', requestAttempted: false, requestSucceeded: true,
  });
  assert.equal(projected.requestSucceeded, false);
  assert.equal(projected.responseObserved, false);
  assert.equal(projected.successfulBaseUrl, '');
  assert.equal('secret' in projected, false);
  const wrongTarget = projectStephanosBackendTransport({ ...response.transport, attemptedUrl: 'https://other.example/' });
  assert.equal(wrongTarget.requestAttempted, false);
  assert.equal(wrongTarget.requestSucceeded, false);
});


test('exact long and whitespace request identities remain causal and projection is idempotent', async () => {
  for (const path of ['/api/' + 'x'.repeat(2043), '/api/' + 'x'.repeat(2044), ' /api/health ']) {
    let invoked;
    const response = await requestStephanosBackend({
      path, runtimeContext: hostedTransportFixture(),
      fetchImpl: async url => { invoked = url; return { ok: true, status: 200, text: async () => '{}' }; },
    });
    assert.equal(response.transport.path, path);
    assert.equal(response.transport.attemptedUrl, invoked);
    assert.equal(response.transport.requestAttempted, true);
    assert.equal(response.transport.responseObserved, true);
    assert.equal(response.transport.requestSucceeded, true);
    assert.deepEqual(projectStephanosBackendTransport(response.transport), response.transport);
  }
  for (const value of [null, false, 1, 'not evidence']) {
    assert.equal(projectStephanosBackendTransport(value).requestAttempted, false);
  }
  assert.equal(resolveStephanosBackendClientTarget({ frontendOrigin: 'http://localhost:4173', baseUrl: 'file:///not-a-backend' }).resolutionFallbackUsed, true);
});

test('missing fetch is not an attempt and caller cancellation after response retains response evidence', async () => {
  let noFetch;
  await assert.rejects(requestStephanosBackend({ runtimeContext: hostedTransportFixture(), fetchImpl: null, diagnostics: event => { noFetch = event.transport; } }));
  assert.equal(noFetch.requestAttempted, false);
  const controller = new AbortController();
  let bodyBegan, observed;
  const began = new Promise(resolve => { bodyBegan = resolve; });
  const request = requestStephanosBackend({
    runtimeContext: hostedTransportFixture(), signal: controller.signal,
    diagnostics: event => { observed = event.transport; },
    fetchImpl: async (_url, { signal }) => ({
      ok: true, status: 200, text: () => { bodyBegan(); return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })); },
    }),
  });
  await began; const reason = new Error('caller cancelled after response'); controller.abort(reason);
  await assert.rejects(request, error => error === reason);
  assert.equal(observed.requestAttempted, true);
  assert.equal(observed.responseObserved, true);
  assert.equal(observed.status, 200);
  assert.equal(observed.requestSucceeded, false);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
});
