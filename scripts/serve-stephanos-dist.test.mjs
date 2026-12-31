import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';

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

// These fixtures run the actual CLI on an ephemeral loopback port. They exercise
// the existing EADDRINUSE/accepted-restart/port-close path, not a replacement
// implementation of its guards. Only fixture-owned listeners and children stop.
async function withinFixtureDeadline(promise, label, timeoutMs = 8_000) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`fixture timeout: ${label}`)), timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}

async function listenForHandoffFixture(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections?.();
    if (server.listening) await new Promise(resolve => server.close(resolve));
  });
  return server.address().port;
}

function runActualDistCli(t, targetPort, restartWindowMs = 20_000) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./serve-stephanos-dist.mjs', import.meta.url))], {
    cwd: repoRoot,
    env: { ...process.env, STEPHANOS_SERVE_HOST: '127.0.0.1', STEPHANOS_SERVE_PORT: String(targetPort),
      STEPHANOS_RESTART_WINDOW_MS: String(restartWindowMs) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let output = '', exited = false;
  const capture = chunk => {
    output += chunk.toString();
    if (output.length > 32_768) child.kill();
  };
  child.stdout.on('data', capture);
  child.stderr.on('data', capture);
  const completion = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => { exited = true; resolve({ code, signal }); });
  });
  t.after(async () => {
    if (!exited) child.kill();
    await withinFixtureDeadline(completion, 'fixture child cleanup');
  });
  return { child, completion, output: () => output, exited: () => exited };
}

function canonicalUnavailablePayload(overrides = {}) {
  return {
    service: 'stephanos-dist-server', staticRootPath: repoRoot, distMountPath,
    ok: false, runtimeBuildCurrent: false, buildFreshness: 'UNKNOWN',
    blocker: 'SERVED_BUILD_IDENTITY_UNPROVEN', ignitionRestart: { supported: true },
    ...overrides,
  };
}

async function scriptedHandoffListener(t, { status = 503, payload = canonicalUnavailablePayload(), rawBody,
  restartStatus = 409, accepted = false, healthWriter } = {}) {
  const requests = [];
  const server = createHttpServer((request, response) => {
    const record = { method: request.method, path: request.url, responseClosed: false };
    requests.push(record);
    response.once('close', () => { record.responseClosed = true; });
    if (request.url === '/__stephanos/restart') {
      const chunks = [];
      request.on('data', chunk => chunks.push(chunk));
      request.on('end', () => {
        record.body = JSON.parse(Buffer.concat(chunks).toString());
        response.writeHead(restartStatus, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ accepted }));
      });
      return;
    }
    if (request.url === '/__stephanos/health' && healthWriter) {
      healthWriter(response);
      return;
    }
    response.writeHead(status, { 'Content-Type': 'application/json', 'X-Handoff-Fixture': 'incumbent' });
    response.end(rawBody ?? JSON.stringify({ ...payload,
      runtimeUrl: `http://127.0.0.1:${server.address().port}/must-not-follow-untrusted-runtime` }));
  });
  const targetPort = await listenForHandoffFixture(t, server);
  return { server, targetPort, requests };
}

test('canonical 503 listener handoff uses actual wire shapes and closes before replacement', async t => {
  const snapshots = [
    ['source head unproven', () => ({})],
    ['build identity unproven', () => ({ expectedHead: 'a'.repeat(40), observedHead: 'a'.repeat(40) })],
    ['build source mismatch', () => ({ ...currentBuildSnapshot(), expectedHead: 'c'.repeat(40), observedHead: 'c'.repeat(40) })],
    ['snapshot catch', () => { throw new Error('fixture snapshot unavailable'); }],
  ];
  for (const [name, readRuntimeSnapshot] of snapshots) {
    await t.test(name, async t => {
      const events = [];
      const server = createStephanosDistServer({ readRuntimeSnapshot,
        shutdownForRestart: async old => {
          events.push('shutdown');
          const result = await shutdownServerForRestart(old, { exitProcess: false });
          events.push('closed');
          return result;
        },
      });
      server.on('request', (request, response) => {
        response.setHeader('X-Handoff-Fixture', 'incumbent');
        if (request.url === '/__stephanos/restart') events.push('restart-request');
      });
      const targetPort = await listenForHandoffFixture(t, server);
      const before = await fetch(`http://127.0.0.1:${targetPort}/__stephanos/health`);
      assert.equal(before.status, 503);
      const originalText = await before.text();
      const wireBytes = Buffer.byteLength(originalText);
      assert.ok(wireBytes <= 64 * 1024, 'actual canonical health wire must fit the bounded reader');
      t.diagnostic(`actual canonical health body bytes=${wireBytes}; reader capacity=65536`);
      const original = JSON.parse(originalText);
      assert.equal(original.service, 'stephanos-dist-server');
      assert.equal(original.staticRootPath, repoRoot);
      assert.equal(original.distMountPath, distMountPath);
      const run = runActualDistCli(t, targetPort);
      const replacement = await withinFixtureDeadline((async () => {
        while (!run.exited()) {
          if (events.includes('closed')) {
            try {
              const response = await fetch(`http://127.0.0.1:${targetPort}/__stephanos/health`, {
                signal: AbortSignal.timeout(500),
              });
              const body = await response.json();
              if (response.headers.get('X-Handoff-Fixture') !== 'incumbent') {
                events.push('replacement-response');
                return body;
              }
            } catch { /* the bounded handoff may still be between listeners */ }
          }
          await delay(10);
        }
        throw new Error(`actual CLI exited before guarded handoff: ${run.output()}`);
      })(), 'actual canonical 503 handoff');
      assert.equal(replacement.service, 'stephanos-dist-server');
      assert.deepEqual(events, ['restart-request', 'shutdown', 'closed', 'replacement-response']);
      assert.equal(server.listening, false);
      assert.equal(run.exited(), false);
      assert.doesNotMatch(run.output(), /reusing current process/);
    });
  }
});

test('canonical 503 listener handoff refuses unknown and malformed listener identity', async t => {
  const cases = [
    ['wrong service', { payload: canonicalUnavailablePayload({ service: 'unowned-listener' }) }],
    ['wrong root', { payload: canonicalUnavailablePayload({ staticRootPath: '/different/source/root' }) }],
    ['wrong mount', { payload: canonicalUnavailablePayload({ distMountPath: '/different/runtime/' }) }],
    ['missing restart capability', { payload: canonicalUnavailablePayload({ ignitionRestart: {} }) }],
    ['contradictory health', { payload: canonicalUnavailablePayload({ ok: true }) }],
    ['contradictory current identity', { payload: canonicalUnavailablePayload({ runtimeBuildCurrent: true }) }],
    ['unrecognized blocker', { payload: canonicalUnavailablePayload({ blocker: 'CALLER_SUPPLIED_RESTART' }) }],
    ['mismatched freshness pair', { payload: canonicalUnavailablePayload({ buildFreshness: 'STALE' }) }],
    ['non-503 status', { status: 401 }],
    ['malformed JSON', { rawBody: '{' }],
    ['array payload', { rawBody: '[]' }],
    ['null payload', { rawBody: 'null' }],
  ];
  for (const [name, options] of cases) {
    await t.test(name, async t => {
      const fixture = await scriptedHandoffListener(t, options);
      const run = runActualDistCli(t, fixture.targetPort);
      assert.deepEqual(await withinFixtureDeadline(run.completion, 'unknown-listener refusal'), { code: 1, signal: null });
      assert.equal(fixture.server.listening, true);
      assert.deepEqual(fixture.requests.map(row => row.path).sort(), ['/__stephanos/health', '/apps/stephanos/runtime-status.json'].sort());
      assert.equal(fixture.requests.some(row => row.method === 'POST'), false);
      assert.match(run.output(), /occupied by a non-Stephanos process/);
    });
  }
});

test('canonical 503 listener handoff retains restart acceptance and fixed request destination', async t => {
  const fixture = await scriptedHandoffListener(t);
  const run = runActualDistCli(t, fixture.targetPort);
  assert.deepEqual(await withinFixtureDeadline(run.completion, 'restart refusal'), { code: 1, signal: null });
  const posts = fixture.requests.filter(row => row.method === 'POST');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].path, '/__stephanos/restart');
  assert.equal(posts[0].body.reason, 'runtime-marker-mismatch');
  assert.equal(posts[0].body.source, 'auto-restart-handoff');
  assert.equal(fixture.server.listening, true);
  assert.equal(fixture.requests.some(row => row.path.includes('must-not-follow')), false);
  assert.match(run.output(), /Refusing process reuse/);
});

test('canonical 503 listener handoff cannot replace an accepted listener until its port closes', async t => {
  const fixture = await scriptedHandoffListener(t, { restartStatus: 202, accepted: true });
  const run = runActualDistCli(t, fixture.targetPort, 150);
  assert.deepEqual(await withinFixtureDeadline(run.completion, 'retained listener refusal'), { code: 1, signal: null });
  assert.equal(fixture.requests.filter(row => row.method === 'POST').length, 1);
  assert.equal(fixture.server.listening, true);
  assert.equal(fixture.requests.some(row => row.path.includes('must-not-follow')), false);
  assert.match(run.output(), /stale server did not exit in time/);
});

function paddedUnavailableBody(byteLength) {
  const payload = canonicalUnavailablePayload({ padding: '' });
  const extraBytes = byteLength - Buffer.byteLength(JSON.stringify(payload));
  assert.ok(extraBytes >= 0);
  payload.padding = 'é'.repeat(Math.floor(extraBytes / 2)) + 'x'.repeat(extraBytes % 2);
  const body = Buffer.from(JSON.stringify(payload));
  assert.equal(body.length, byteLength);
  return body;
}

function writeChunkedFixtureBody(response, body) {
  response.writeHead(503, { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' });
  response.write(body.subarray(0, 16 * 1024));
  setImmediate(() => {
    if (response.destroyed) return;
    response.write(body.subarray(16 * 1024, 48 * 1024));
    setImmediate(() => { if (!response.destroyed) response.end(body.subarray(48 * 1024)); });
  });
}

test('canonical 503 body bounds reject oversized or invalid encoded bodies before restart', async t => {
  const oversized = paddedUnavailableBody(64 * 1024 + 2);
  const compressed = gzipSync(oversized);
  assert.ok(compressed.length < 64 * 1024);
  const malformedUtf8 = Buffer.concat([
    Buffer.from(JSON.stringify(canonicalUnavailablePayload()).slice(0, -1) + ',"padding":"'),
    Buffer.from([0xff]), Buffer.from('"}'),
  ]);
  const cases = [
    ['chunked UTF-8 byte overflow without Content-Length', response => writeChunkedFixtureBody(response, oversized)],
    ['decompressed overflow despite small declared Content-Length', response => {
      response.writeHead(503, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', 'Content-Length': compressed.length });
      response.end(compressed);
    }],
    ['malformed UTF-8 in an otherwise valid identity', response => {
      response.writeHead(503, { 'Content-Type': 'application/json' });
      response.end(malformedUtf8);
    }],
  ];
  for (const [name, healthWriter] of cases) {
    await t.test(name, async t => {
      const fixture = await scriptedHandoffListener(t, { healthWriter });
      const run = runActualDistCli(t, fixture.targetPort);
      assert.deepEqual(await withinFixtureDeadline(run.completion, 'bounded encoded-body refusal'), { code: 1, signal: null });
      assert.equal(fixture.requests.some(row => row.method === 'POST'), false);
      assert.equal(fixture.requests.some(row => row.path.includes('must-not-follow')), false);
      assert.equal(fixture.server.listening, true);
      assert.equal(fixture.requests.find(row => row.path === '/__stephanos/health').responseClosed, true);
    });
  }
});

test('canonical 503 body bounds cancel stalled complete-JSON prefixes without partial acceptance', async t => {
  const body = Buffer.from(JSON.stringify(canonicalUnavailablePayload()));
  for (const declaredLength of [null, body.length + 100]) {
    await t.test(declaredLength === null ? 'absent Content-Length' : 'false Content-Length', async t => {
      const fixture = await scriptedHandoffListener(t, { healthWriter: response => {
        response.writeHead(503, { 'Content-Type': 'application/json',
          ...(declaredLength === null ? { 'Transfer-Encoding': 'chunked' } : { 'Content-Length': declaredLength }) });
        response.write(body); // Complete JSON is not a complete HTTP response.
      } });
      const run = runActualDistCli(t, fixture.targetPort);
      assert.deepEqual(await withinFixtureDeadline(run.completion, 'stalled body refusal'), { code: 1, signal: null });
      assert.equal(fixture.requests.some(row => row.method === 'POST'), false);
      assert.equal(fixture.server.listening, true);
      assert.equal(fixture.requests.find(row => row.path === '/__stephanos/health').responseClosed, true);
    });
  }
});

test('canonical 503 body bounds accept the complete inclusive byte limit through the same guard', async t => {
  const body = paddedUnavailableBody(64 * 1024);
  const fixture = await scriptedHandoffListener(t, { healthWriter: response => writeChunkedFixtureBody(response, body) });
  const run = runActualDistCli(t, fixture.targetPort);
  assert.deepEqual(await withinFixtureDeadline(run.completion, 'inclusive bounded-body handoff'), { code: 1, signal: null });
  const posts = fixture.requests.filter(row => row.method === 'POST');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].path, '/__stephanos/restart');
  assert.equal(posts[0].body.reason, 'runtime-marker-mismatch');
  assert.equal(fixture.server.listening, true);
});
