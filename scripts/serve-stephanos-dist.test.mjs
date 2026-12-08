import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

import {
  canReuseStephanosServer,
  createStephanosDistServer,
  resolveContentType,
  shutdownServerForRestart,
  startFreshServerAfterPortClose,
} from './serve-stephanos-dist.mjs';
import { repoRoot } from './stephanos-build-utils.mjs';
import { createStephanosLocalUrls } from '../shared/runtime/stephanosLocalUrls.mjs';
import { OPENCLAW_READONLY_VALIDATION_ENDPOINT } from '../shared/agents/openClawReadonlyValidationEndpoint.mjs';


const { distMountPath } = createStephanosLocalUrls({
  port: Number(process.env.STEPHANOS_SERVE_PORT || 4173),
});


function currentBuildSnapshot() {
  const head='a'.repeat(40), fingerprint='b'.repeat(64);
  const metadata={gitCommit:head,sourceFingerprint:fingerprint,runtimeMarker:'antifriction-live-v3::'+head+'::'+fingerprint.slice(0,12)};
  return {expectedHead:head,observedHead:head,metadata,embeddedMetadata:{...metadata}};
}

function createHealthyReuseProbe(overrides = {}) {
  return {
    payload: {
      service: 'stephanos-dist-server',
      distMountPath,
      staticRootPath: repoRoot,
    },
    runtimeReady: true,
    runtimeStatusReady: true,
    moduleMimeReady: true,
    sourceTruthReady: true,
    scriptEntryMatchesExpected: true,
    markerMatchesExpected: true,
    ...overrides,
  };
}

test('resolveContentType serves JavaScript MIME for .mjs and .js files', () => {
  assert.equal(resolveContentType('/launcher/index.mjs'), 'text/javascript; charset=utf-8');
  assert.equal(resolveContentType('/shared/runtime/runtimeStatusModel.mjs'), 'text/javascript; charset=utf-8');
  assert.equal(resolveContentType('/apps/stephanos/dist/runtimeStatusModel.mjs'), 'text/javascript; charset=utf-8');
  assert.equal(resolveContentType('/apps/stephanos/dist/assets/index.js'), 'text/javascript; charset=utf-8');
  assert.notEqual(resolveContentType('/apps/stephanos/dist/runtimeStatusModel.mjs'), 'application/octet-stream');
  assert.equal(resolveContentType('/apps/stephanos/dist/runtimeStatusModel.mjs?v=dev-cache-bust'), 'text/javascript; charset=utf-8');
});

test('resolveContentType serves expected MIME types for core web assets', () => {
  assert.equal(resolveContentType('/apps/stephanos/dist/index.html'), 'text/html; charset=utf-8');
  assert.equal(resolveContentType('/apps/stephanos/dist/assets/app.css'), 'text/css; charset=utf-8');
  assert.equal(resolveContentType('/apps/stephanos/dist/stephanos-build.json'), 'application/json; charset=utf-8');
});

test('dist server serves shared runtime modules with JavaScript MIME type', async (t) => {
  const server = createStephanosDistServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());

  const { port } = server.address();
  const moduleUrls = [
    '/shared/runtime/runtimeStatusModel.mjs',
    '/shared/runtime/stephanosLocalUrls.mjs',
    '/shared/runtime/runtimeStatusModel.mjs?v=dev-cache-bust',
    '/shared/runtime/stephanosLocalUrls.mjs?v=dev-cache-bust',
  ];

  for (const moduleUrl of moduleUrls) {
    const response = await fetch(`http://127.0.0.1:${port}${moduleUrl}`);
    assert.equal(response.status, 200, `${moduleUrl} should be served`);

    const contentType = response.headers.get('content-type');
    assert.equal(contentType, 'text/javascript; charset=utf-8');
    assert.notEqual(contentType, 'application/octet-stream');
    const body = await response.text();
    assert.equal(Number(response.headers.get('content-length')), Buffer.byteLength(body));
  }
});


test('dist server serves launcher runtime-status endpoint with shared toggle registry payload', async (t) => {
  const server = createStephanosDistServer({readRuntimeSnapshot:currentBuildSnapshot});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());

  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/apps/stephanos/runtime-status.json`);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.systemPanel.toggleRegistrySource, 'shared/runtime/systemPanelToggleRegistry.mjs');
  assert.equal(Array.isArray(payload.systemPanel.toggleDefinitions), true);
  assert.equal(payload.systemPanel.toggleDefinitions.some((entry) => entry.id === 'self-healing-panel'), true);
  assert.equal(payload.systemPanel.toggleDefinitions.some((entry) => entry.id === 'app-installer-panel'), true);
});

test('dist server routes runtime-status before static 404 handling (query-string safe)', async (t) => {
  const server = createStephanosDistServer({readRuntimeSnapshot:currentBuildSnapshot});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());

  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/apps/stephanos/runtime-status.json?source=launcher`);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(typeof payload.runtimeMarker, 'string');
});

test('existing server reuse requires runtime marker parity and not just health', () => {
  assert.equal(
    canReuseStephanosServer(createHealthyReuseProbe({ markerMatchesExpected: true })),
    true,
  );

  assert.equal(
    canReuseStephanosServer(createHealthyReuseProbe({ markerMatchesExpected: false })),
    false,
  );
});

test('existing server reuse rejects stale responses when served index marker diverges from local dist marker', () => {
  assert.equal(
    canReuseStephanosServer({
      ...createHealthyReuseProbe({
        markerMatchesExpected: false,
      }),
    }),
    false,
  );
});

test('existing server reuse rejects module MIME mismatches even when marker parity would otherwise pass', () => {
  assert.equal(
    canReuseStephanosServer({
      ...createHealthyReuseProbe({
        moduleMimeReady: false,
      }),
    }),
    false,
  );
});

test('existing server reuse rejects missing runtime-status route even when health/runtime probes pass', () => {
  assert.equal(
    canReuseStephanosServer({
      ...createHealthyReuseProbe({
        runtimeStatusReady: false,
      }),
    }),
    false,
  );
});

test('existing server reuse rejects stale served script entry references even when marker parity passes', () => {
  assert.equal(
    canReuseStephanosServer({
      ...createHealthyReuseProbe({
        scriptEntryMatchesExpected: false,
      }),
    }),
    false,
  );
});


test('fresh restart helper starts a replacement only after the stale listener closes', async () => {
  const calls = [];
  const result = await startFreshServerAfterPortClose({
    targetPort: 4173,
    targetHost: '127.0.0.1',
    staleServerClosed: true,
    createServerFn: () => ({ id: 'fresh-server' }),
    listenFn: (server) => calls.push(server.id),
  });

  assert.equal(result.started, true);
  assert.equal(result.blocked, false);
  assert.deepEqual(calls, ['fresh-server']);
});

test('fresh restart helper waits for replacement listener before reporting handoff success', async () => {
  const calls = [];
  const result = await startFreshServerAfterPortClose({
    targetPort: 4173,
    targetHost: '127.0.0.1',
    staleServerClosed: true,
    createServerFn: () => {
      const listeners = new Map();
      return {
        once(event, handler) {
          listeners.set(event, handler);
        },
        off(event) {
          listeners.delete(event);
        },
        emit(event, payload) {
          listeners.get(event)?.(payload);
        },
      };
    },
    listenFn: (server) => {
      calls.push('listen');
      setImmediate(() => server.emit('listening'));
    },
  });

  assert.equal(result.started, true);
  assert.deepEqual(calls, ['listen']);
});

test('fresh restart helper blocks without double-starting when stale listener remains open', async () => {
  const calls = [];
  const result = await startFreshServerAfterPortClose({
    staleServerClosed: false,
    createServerFn: () => {
      throw new Error('should not create replacement while stale listener remains');
    },
    listenFn: () => calls.push('listen'),
  });

  assert.equal(result.started, false);
  assert.equal(result.blocked, true);
  assert.equal(result.reason, 'stale-server-did-not-exit');
  assert.deepEqual(calls, []);
});

test('dist server restart endpoint accepts handoff and closes listener without double-close', async (t) => {
  process.env.STEPHANOS_TEST_DISABLE_EXIT = '1';
  const server = createStephanosDistServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    delete process.env.STEPHANOS_TEST_DISABLE_EXIT;
    if (server.listening) server.close();
  });

  const { port } = server.address();
  const restartResponse = await fetch(`http://127.0.0.1:${port}/__stephanos/restart`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      source: 'test',
      reason: 'integration-test',
    }),
  });

  assert.equal(restartResponse.status, 202);
  const restartPayload = await restartResponse.json();
  assert.equal(restartPayload.accepted, true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(server.listening, false);
});

test('restart shutdown closes the listener without forcing process exit in tests', async () => {
  const server = createStephanosDistServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const result = await shutdownServerForRestart(server, { exitProcess: false });

  assert.equal(result.closed, true);
  assert.equal(result.exited, false);
  assert.equal(server.listening, false);
});

test('readonly validation endpoint rejects non-loopback host', async (t) => {
  const server = createStephanosDistServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}${OPENCLAW_READONLY_VALIDATION_ENDPOINT.path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpointHost: '192.168.1.20', endpointPort: 8787, endpointScope: 'local_only', allowedProbeTypes: 'health_and_handshake' }),
  });
  assert.equal(response.status, 400);
  const payload = await response.json();
  assert.equal(payload.validationStatus, 'blocked');
});

test('readonly validation endpoint rejects non-local scope and credential-bearing payloads', async (t) => {
  const server = createStephanosDistServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}${OPENCLAW_READONLY_VALIDATION_ENDPOINT.path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpointHost: '127.0.0.1',
      endpointPort: 8787,
      endpointScope: 'remote',
      allowedProbeTypes: 'health_and_handshake',
      authorization: 'Bearer should-be-rejected',
    }),
  });
  assert.equal(response.status, 400);
  const payload = await response.json();
  assert.equal(payload.executionAllowed, false);
  assert.equal(payload.validationStatus, 'blocked');
  assert.equal(payload.validationBlockers.some((entry) => entry.includes('local_only')), true);
  assert.equal(payload.validationBlockers.some((entry) => entry.includes('Credential/token-bearing input')), true);
});

test('readonly validation endpoint rejects unsupported probe types (no arbitrary path proxy)', async (t) => {
  const server = createStephanosDistServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}${OPENCLAW_READONLY_VALIDATION_ENDPOINT.path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpointHost: '127.0.0.1',
      endpointPort: 8787,
      endpointScope: 'local_only',
      allowedProbeTypes: '/arbitrary/path',
    }),
  });
  assert.equal(response.status, 400);
  const payload = await response.json();
  assert.equal(payload.validationStatus, 'blocked');
  assert.equal(payload.validationBlockers.some((entry) => entry.includes('Allowed probe type')), true);
});

test('readonly validation endpoint returns unavailable/failing safely when local adapter is offline', async (t) => {
  const server = createStephanosDistServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}${OPENCLAW_READONLY_VALIDATION_ENDPOINT.path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpointHost: '127.0.0.1', endpointPort: 65534, endpointScope: 'local_only', expectedProtocolVersion: 'v1', allowedProbeTypes: 'health_and_handshake' }),
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.executionAllowed, false);
  assert.match(payload.validationStatus, /failed|succeeded/);
  assert.ok(['unavailable', 'failing', 'passing', 'not_run'].includes(payload.healthResult.state));
  assert.deepEqual(payload.healthResult.evidence, ['probe:/health']);
  assert.deepEqual(payload.handshakeResult.evidence, ['probe:/handshake']);
  assert.equal(payload.executionAllowed, false);
});

test('legacy launcher bookmark redirects to the working launcher and preserves its query', async (t) => {
  const server = createStephanosDistServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());

  const origin = `http://127.0.0.1:${server.address().port}`;
  const query = '?surface=cockpit&selected=a%2Fb';
  const redirect = await fetch(origin + '/index.html/' + query, { redirect: 'manual' });
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.get('location'), '/index.html' + query);
  await redirect.text();

  const page = await fetch(origin + '/index.html/' + query);
  assert.equal(page.status, 200);
  assert.equal(page.url, origin + '/index.html' + query);
  assert.match(await page.text(), /src="main\.js/);
  const script = await fetch(new URL('main.js', page.url));
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /^text\/javascript/);
  await script.text();

  for (const path of ['/', '/index.html']) {
    const existingRoute = await fetch(origin + path, { redirect: 'manual' });
    assert.equal(existingRoute.status, 200, path);
    assert.equal(existingRoute.headers.get('location'), null, path);
    await existingRoute.text();
  }
});
