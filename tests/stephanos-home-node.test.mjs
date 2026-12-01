import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildStephanosHomeNodeCandidates,
  createStephanosHomeNodeUrls,
  discoverStephanosHomeNode,
  normalizeStephanosHomeNode,
  probeStephanosHomeNode,
  resolveStephanosBackendBaseUrl,
  validateStephanosHomeBridgeUrl,
  STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL,
} from '../shared/runtime/stephanosHomeNode.mjs';
import { STEPHANOS_SESSION_MEMORY_STORAGE_KEY } from '../shared/runtime/stephanosSessionMemory.mjs';
import { validateStephanosRuntime } from '../system/apps/app_validator.js';

test('createStephanosHomeNodeUrls builds LAN-friendly UI and backend URLs', () => {
  const urls = createStephanosHomeNodeUrls({ host: '192.168.1.42' });

  assert.equal(urls.uiUrl, 'http://192.168.1.42:5173/');
  assert.equal(urls.backendUrl, 'http://192.168.1.42:8787');
  assert.equal(urls.backendHealthUrl, 'http://192.168.1.42:8787/api/health');
});

test('createStephanosHomeNodeUrls rejects malformed hosts and never emits empty-host backend URLs', () => {
  const malformed = createStephanosHomeNodeUrls({ host: '.' });
  const empty = createStephanosHomeNodeUrls({ host: '' });

  assert.equal(malformed.backendUrl, '');
  assert.equal(malformed.backendHealthUrl, '');
  assert.equal(empty.backendUrl, '');
  assert.equal(empty.backendHealthUrl, '');
});

test('normalizeStephanosHomeNode(null) returns a safe empty structure', () => {
  const normalized = normalizeStephanosHomeNode(null, { source: 'manual' });

  assert.deepEqual(normalized, {
    host: '',
    ip: '',
    uiPort: 5173,
    backendPort: 8787,
    distPort: 4173,
    uiUrl: '',
    backendUrl: '',
    backendHealthUrl: '',
    distUrl: '',
    lastSeenAt: '',
    source: 'manual',
    reachable: false,
    configured: false,
  });
});

test('normalizeStephanosHomeNode(undefined) returns a safe empty structure', () => {
  const normalized = normalizeStephanosHomeNode(undefined, { source: 'lastKnown', backendPort: 9000 });

  assert.equal(normalized.host, '');
  assert.equal(normalized.backendPort, 9000);
  assert.equal(normalized.source, 'lastKnown');
  assert.equal(normalized.configured, false);
});

test('buildStephanosHomeNodeCandidates skips empty candidates and missing hosts', () => {
  const candidates = buildStephanosHomeNodeCandidates({
    manualNode: null,
    lastKnownNode: '',
    recentHosts: ['', '   '],
  });

  assert.deepEqual(candidates, []);
});

test('buildStephanosHomeNodeCandidates prefers manual, last-known, and current-origin hints without subnet scanning', () => {
  const candidates = buildStephanosHomeNodeCandidates({
    currentOrigin: 'http://192.168.1.42:5173',
    manualNode: { host: 'stephanos-pc.local', uiPort: 5173, backendPort: 8787 },
    lastKnownNode: { host: '192.168.1.10', uiPort: 5173, backendPort: 8787 },
    recentHosts: ['192.168.1.11', '192.168.1.12'],
  });

  assert.deepEqual(
    [...new Set(candidates.map((candidate) => candidate.host))],
    ['stephanos-pc.local', '192.168.1.10', '192.168.1.42', '192.168.1.11', '192.168.1.12'],
  );
  assert.ok(candidates.length <= 8);
});

test('buildStephanosHomeNodeCandidates drops partial objects without a host', () => {
  const candidates = buildStephanosHomeNodeCandidates({
    manualNode: { backendPort: 8787 },
    lastKnownNode: { uiPort: 5173 },
    recentHosts: ['192.168.1.42'],
  });

  assert.deepEqual(candidates.map((candidate) => candidate.host), ['192.168.1.42']);
});

test('buildStephanosHomeNodeCandidates rejects malformed numeric manual hosts', () => {
  const candidates = buildStephanosHomeNodeCandidates({
    currentOrigin: 'https://cheekyfellastef.github.io',
    manualNode: { host: '1', source: 'manual' },
    lastKnownNode: { host: '192.168.1.42', source: 'lastKnown' },
  });

  assert.ok(candidates.every((candidate) => candidate.host !== '1'));
  assert.deepEqual([...new Set(candidates.map((candidate) => candidate.host))], ['192.168.1.42', 'cheekyfellastef.github.io']);
});

test('discoverStephanosHomeNode reports not-configured when no valid candidates exist', async () => {
  const discovery = await discoverStephanosHomeNode({
    manualNode: null,
    lastKnownNode: undefined,
    recentHosts: ['', null],
    fetchImpl: async () => {
      throw new Error('fetch should not run without candidates');
    },
  });

  assert.equal(discovery.reachable, false);
  assert.equal(discovery.preferredNode, null);
  assert.equal(discovery.node, null);
  assert.equal(discovery.status, 'not-configured');
  assert.equal(discovery.attempts.length, 0);
});

test('resolveStephanosBackendBaseUrl uses the current LAN host before falling back to localhost', () => {
  assert.equal(
    resolveStephanosBackendBaseUrl({ currentOrigin: 'http://192.168.1.42:5173' }),
    'http://192.168.1.42:8787',
  );
  assert.equal(
    resolveStephanosBackendBaseUrl({ currentOrigin: 'http://localhost:5173', manualNode: normalizeStephanosHomeNode({ host: '192.168.1.42' }) }),
    'http://192.168.1.42:8787',
  );
  assert.equal(
    resolveStephanosBackendBaseUrl({ currentOrigin: 'https://cheekyfellastef.github.io', manualNode: normalizeStephanosHomeNode({ host: '192.168.1.42' }) }),
    'http://192.168.1.42:8787',
  );
});

test('resolveStephanosBackendBaseUrl avoids static GitHub Pages origin fallback when no home node is configured', () => {
  assert.equal(
    resolveStephanosBackendBaseUrl({ currentOrigin: 'https://cheekyfellastef.github.io' }),
    'http://localhost:8787',
  );
  assert.notEqual(
    resolveStephanosBackendBaseUrl({ currentOrigin: 'https://cheekyfellastef.github.io' }),
    'https://cheekyfellastef.github.io',
  );
});

test('validateStephanosHomeBridgeUrl accepts a secure remote bridge URL and rejects malformed/loopback/frontend targets', () => {
  const valid = validateStephanosHomeBridgeUrl('https://bridge.example.com', {
    frontendOrigin: 'https://cheekyfellastef.github.io',
  });
  const loopback = validateStephanosHomeBridgeUrl('https://localhost:8787', {
    frontendOrigin: 'https://cheekyfellastef.github.io',
  });
  const sameOrigin = validateStephanosHomeBridgeUrl('https://cheekyfellastef.github.io', {
    frontendOrigin: 'https://cheekyfellastef.github.io',
  });

  assert.equal(valid.ok, true);
  assert.equal(valid.normalizedUrl, 'https://bridge.example.com');
  assert.equal(loopback.ok, false);
  assert.match(loopback.reason, /loopback/i);
  assert.equal(sameOrigin.ok, false);
  assert.match(sameOrigin.reason, /frontend shell origin/i);
});

test('resolveStephanosBackendBaseUrl prioritizes valid home-node bridge URL for hosted sessions', () => {
  const resolved = resolveStephanosBackendBaseUrl({
    currentOrigin: 'https://cheekyfellastef.github.io',
    manualNode: normalizeStephanosHomeNode({ host: '192.168.1.42' }),
    bridgeUrl: 'https://bridge.example.com',
  });

  assert.equal(resolved, 'https://bridge.example.com');
});

test('resolveStephanosBackendBaseUrl ignores malformed manual backend URL and falls back safely', () => {
  const resolved = resolveStephanosBackendBaseUrl({
    currentOrigin: 'http://localhost:5173',
    manualNode: {
      host: '.',
      backendUrl: 'http://.:8787',
      source: 'manual',
    },
  });

  assert.equal(resolved, 'http://localhost:8787');
  assert.notEqual(resolved, 'http://.:8787');
});

test('probeStephanosHomeNode keeps the candidate LAN backend when health still publishes localhost', async () => {
  const probe = await probeStephanosHomeNode(
    { host: '192.168.0.198', source: 'manual' },
    {
      fetchImpl: async () => ({
        ok: true,
        text: async () => JSON.stringify({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          backend_target_endpoint: 'http://localhost:8787/api/ai/chat',
        }),
        json: async () => ({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          backend_target_endpoint: 'http://localhost:8787/api/ai/chat',
        }),
      }),
    },
  );

  assert.equal(probe.ok, true);
  assert.equal(probe.node.backendUrl, 'http://192.168.0.198:8787');
  assert.equal(probe.node.backendHealthUrl, 'http://192.168.0.198:8787/api/health');
  assert.equal(probe.health.backend_base_url, 'http://localhost:8787');
});

test('validateStephanosRuntime boot path does not throw when no home node is configured', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;

  globalThis.window = { location: { origin: 'http://localhost:5173' } };
  globalThis.localStorage = {
    getItem() {
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      if (url === 'http://192.168.0.198:5173/') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.state, 'error');
    assert.equal(status.runtimeStatusModel.runtimeContext.homeNode.configured, false);
    assert.equal(status.runtimeStatusModel.runtimeContext.homeNode.host, '');
    assert.equal(status.runtimeTargets.some((target) => target.kind === 'home-node'), false);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});

test('validateStephanosRuntime rejects malformed published home-node backendUrl before runtimeContext publication', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const manualNode = {
    host: '192.168.0.198',
    uiPort: 5173,
    backendPort: 8787,
    backendUrl: 'http://1:8787',
    source: 'manual',
  };

  globalThis.window = { location: { origin: 'https://cheekyfellastef.github.io' } };
  globalThis.localStorage = {
    getItem(key) {
      if (key === 'stephanos_home_node_manual') {
        return JSON.stringify(manualNode);
      }
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      if (url === 'http://192.168.0.198:5173/') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === 'http://192.168.0.198:8787/api/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://1:8787',
        }),
        json: async () => ({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://1:8787',
        }),
      };
    }

    if (url === 'http://192.168.0.198:8787/api/ai/providers/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: {} }),
        json: async () => ({ success: true, data: {} }),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.runtimeStatusModel.runtimeContext.homeNode.backendUrl, 'http://192.168.0.198:8787');
    assert.equal(
      status.runtimeStatusModel.runtimeContext.routeDiagnostics['home-node'].publication.backendUrlAccepted,
      true,
    );
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});

test('validateStephanosRuntime treats a reachable home node as reachable even when published client routes are misconfigured', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const manualNode = {
    host: '192.168.0.198',
    uiPort: 5173,
    backendPort: 8787,
    distPort: 4173,
    source: 'manual',
  };

  globalThis.window = { location: { origin: 'https://cheekyfellastef.github.io' } };
  globalThis.localStorage = {
    getItem(key) {
      if (key === 'stephanos_home_node_manual') {
        return JSON.stringify(manualNode);
      }
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  const fetchCalls = [];
  globalThis.fetch = async (url, options = {}) => {
    fetchCalls.push({ url, method: options.method || 'GET' });
    if (options.method === 'HEAD') {
      if (url === 'http://192.168.0.198:5173/') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === 'http://192.168.0.198:8787/api/health'
      || url === STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL + '/api/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          backend_target_endpoint: 'http://localhost:8787/api/ai/chat',
          client_route_state: 'misconfigured',
        }),
        json: async () => ({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          backend_target_endpoint: 'http://localhost:8787/api/ai/chat',
          client_route_state: 'misconfigured',
        }),
      };
    }

    if (url === STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL + '/api/ai/providers/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: {} }),
        json: async () => ({ success: true, data: {} }),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.state, 'healthy');
    const transport = status.runtimeStatusModel.runtimeContext.backendTransport;
    assert.equal(transport.requestedBaseUrl, 'http://192.168.0.198:8787');
    assert.equal(transport.resolvedBaseUrl, STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL);
    assert.equal(transport.attemptedUrl, STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL + '/api/health');
    assert.equal(transport.requestAttempted, true);
    assert.equal(transport.responseObserved, true);
    assert.equal(transport.requestSucceeded, true);
    assert.equal(transport.policyReplacementUsed, true);
    assert.equal(transport.resolutionFallbackUsed, false);
    assert.ok(fetchCalls.some(call => call.method === 'GET' && call.url === transport.attemptedUrl));
    assert.equal(status.runtimeStatusModel.routeKind, 'home-node');
    assert.equal(status.runtimeStatusModel.homeNodeReachable, true);
    assert.equal(status.runtimeStatusModel.runtimeContext.homeNode.backendUrl, 'http://192.168.0.198:8787');
    assert.equal(status.runtimeStatusModel.runtimeContext.publishedClientRouteState, 'misconfigured');
    assert.match(status.message, /published client route misconfigured/i);
    assert.doesNotMatch(status.message, /no reachable stephanos route/i);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});


test('validateStephanosRuntime prefers local-desktop on PC when backend is online and home-node is unavailable', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const manualNode = {
    host: '192.168.0.198',
    uiPort: 5173,
    backendPort: 8787,
    distPort: 4173,
    source: 'manual',
  };

  globalThis.window = { location: { origin: 'http://localhost:4173' } };
  globalThis.localStorage = {
    getItem(key) {
      if (key === 'stephanos_home_node_manual') {
        return JSON.stringify(manualNode);
      }
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      if (url === 'http://localhost:5173/' || url === 'http://127.0.0.1:5173/' || url === 'http://127.0.0.1:4173/apps/stephanos/dist/') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === './apps/stephanos/runtime-status.json' || url === 'http://127.0.0.1:4173/__stephanos/health') {
      return {
        ok: false,
        status: 404,
        text: async () => '',
        json: async () => ({}),
      };
    }

    if (url === 'http://192.168.0.198:8787/api/health') {
      return {
        ok: false,
        status: 503,
        text: async () => '',
        json: async () => ({}),
      };
    }

    if (url === 'http://localhost:8787/api/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
        json: async () => ({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
      };
    }

    if (url === 'http://localhost:8787/api/ai/providers/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: { groq: { ok: true }, ollama: { ok: false } } }),
        json: async () => ({ success: true, data: { groq: { ok: true }, ollama: { ok: false } } }),
      };
    }

    if (url === 'http://localhost:5173/' || url === 'http://127.0.0.1:5173/') {
      return {
        ok: true,
        status: 200,
        text: async () => '<html><body>Stephanos UI</body></html>',
        json: async () => ({}),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.state, 'healthy');
    assert.equal(status.runtimeStatusModel.routeKind, 'local-desktop');
    assert.equal(status.runtimeStatusModel.preferredRoute, 'local-desktop');
    assert.equal(status.runtimeStatusModel.routeEvaluations['local-desktop'].available, true);
    assert.equal(status.runtimeStatusModel.routeEvaluations['home-node'].available, false);
    assert.match(status.message, /optional home-node is unavailable/i);
    assert.doesNotMatch(status.message, /source unknown/i);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});

test('validateStephanosRuntime does not promote localhost backend to local-desktop from the hosted launcher', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;

  globalThis.window = { location: { origin: 'https://cheekyfellastef.github.io' } };
  globalThis.localStorage = {
    getItem() {
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      if (url === './apps/stephanos/dist/index.html') {
        return { ok: true, status: 200, text: async () => '' };
      }
      if (url === 'http://192.168.0.198:5173/') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === './apps/stephanos/runtime-status.json' || url === 'http://127.0.0.1:4173/__stephanos/health') {
      return {
        ok: false,
        status: 404,
        text: async () => '',
        json: async () => ({}),
      };
    }

    if (url === 'http://localhost:8787/api/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
        json: async () => ({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
      };
    }

    if (url === 'http://localhost:8787/api/ai/providers/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: { groq: { ok: true } } }),
        json: async () => ({ success: true, data: { groq: { ok: true } } }),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.state, 'healthy');
    assert.equal(status.runtimeStatusModel.routeKind, 'dist');
    assert.equal(status.runtimeStatusModel.preferredRoute, 'dist');
    assert.equal(status.runtimeStatusModel.runtimeContext.deviceContext, 'off-network');
    assert.notEqual(status.runtimeStatusModel.preferredTarget, 'http://localhost:8787');
    assert.notEqual(status.runtimeStatusModel.actualTargetUsed, 'http://localhost:8787');
    assert.notEqual(status.runtimeStatusModel.nodeAddressSource, 'local-backend-session');
    assert.equal(status.runtimeStatusModel.cloudRouteReachable, false);
    assert.equal(status.runtimeStatusModel.routeEvaluations['local-desktop'].available, false);
    assert.equal(status.runtimeStatusModel.routeEvaluations.dist.available, true);
    assert.equal(status.runtimeStatusModel.routeEvaluations.dist.target, './apps/stephanos/dist/index.html');
    assert.equal(status.runtimeStatusModel.routeEvaluations.dist.source, 'dist-entry');
    assert.match(status.runtimeStatusModel.routeEvaluations['local-desktop'].blockedReason, /not a local desktop session/i);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});


test('validateStephanosRuntime prefers reachable home-node over dist fallback on LAN devices', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const manualNode = {
    host: '192.168.0.198',
    uiPort: 5173,
    backendPort: 8787,
    distPort: 4173,
    source: 'manual',
  };

  globalThis.window = { location: { origin: 'http://192.168.0.55:4173' } };
  globalThis.localStorage = {
    getItem(key) {
      if (key === 'stephanos_home_node_manual') {
        return JSON.stringify(manualNode);
      }
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      if (url === './apps/stephanos/dist/index.html' || url === 'http://127.0.0.1:4173/apps/stephanos/dist/') {
        return { ok: true, status: 200, text: async () => '' };
      }
      if (url === 'http://192.168.0.198:5173/') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === 'http://192.168.0.198:8787/api/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
        json: async () => ({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
      };
    }

    if (url === 'http://192.168.0.198:8787/api/ai/providers/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: { groq: { ok: true } } }),
        json: async () => ({ success: true, data: { groq: { ok: true } } }),
      };
    }

    if (url === './apps/stephanos/runtime-status.json' || url === 'http://127.0.0.1:4173/__stephanos/health') {
      return {
        ok: false,
        status: 404,
        text: async () => '',
        json: async () => ({}),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.state, 'healthy');
    assert.equal(status.runtimeStatusModel.routeKind, 'home-node');
    assert.equal(status.runtimeStatusModel.preferredRoute, 'home-node');
    assert.equal(status.launchUrl, 'http://192.168.0.198:5173/');
    assert.equal(status.launchStrategy, 'navigate');
    assert.equal(status.runtimeStatusModel.routeEvaluations['home-node'].available, true);
    assert.equal(status.runtimeStatusModel.preferredTarget, 'http://192.168.0.198:8787');
    assert.equal(status.runtimeStatusModel.actualTargetUsed, 'http://192.168.0.198:8787');
    assert.equal(status.runtimeStatusModel.nodeAddressSource, 'manual');
    assert.equal(status.runtimeStatusModel.routeEvaluations.dist.available, true);
    assert.match(status.message, /home pc node is reachable on the lan/i);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});

test('validateStephanosRuntime prefers reachable home-node over dist from the hosted launcher on LAN devices', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const manualNode = {
    host: '192.168.0.198',
    uiPort: 5173,
    backendPort: 8787,
    distPort: 4173,
    source: 'manual',
  };

  globalThis.window = { location: { origin: 'https://cheekyfellastef.github.io' } };
  globalThis.localStorage = {
    getItem(key) {
      if (key === 'stephanos_home_node_manual') {
        return JSON.stringify(manualNode);
      }
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      if (url === './apps/stephanos/dist/index.html') {
        return { ok: true, status: 200, text: async () => '' };
      }
      if (url === 'http://192.168.0.198:5173/') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === 'http://192.168.0.198:8787/api/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
        json: async () => ({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
      };
    }

    if (url === 'http://192.168.0.198:8787/api/ai/providers/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: { groq: { ok: true } } }),
        json: async () => ({ success: true, data: { groq: { ok: true } } }),
      };
    }

    if (url === './apps/stephanos/runtime-status.json' || url === 'http://127.0.0.1:4173/__stephanos/health') {
      return {
        ok: false,
        status: 404,
        text: async () => '',
        json: async () => ({}),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.state, 'healthy');
    assert.equal(status.runtimeStatusModel.routeKind, 'home-node');
    assert.equal(status.runtimeStatusModel.preferredRoute, 'home-node');
    assert.equal(status.runtimeStatusModel.runtimeContext.deviceContext, 'lan-companion');
    assert.equal(status.launchUrl, 'http://192.168.0.198:5173/');
    assert.equal(status.runtimeStatusModel.preferredTarget, 'http://192.168.0.198:8787');
    assert.equal(status.runtimeStatusModel.actualTargetUsed, 'http://192.168.0.198:8787');
    assert.equal(status.runtimeStatusModel.nodeAddressSource, 'manual');
    assert.match(status.runtimeStatusModel.routeEvaluations['home-node'].reason, /published client route is misconfigured|reachable on the lan/i);
    assert.match(status.runtimeStatusModel.routeEvaluations.dist.blockedReason, /home-node is a valid live route and outranks dist/i);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});

test('validateStephanosRuntime keeps Ollama selected on PC local-desktop when backend and Ollama are both reachable', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;

  globalThis.window = { location: { origin: 'http://localhost:4173' } };
  globalThis.localStorage = {
    getItem() {
      return JSON.stringify({
        session: {
          providerPreferences: {
            provider: 'ollama',
            routeMode: 'auto',
            fallbackEnabled: true,
            fallbackOrder: ['groq', 'mock'],
          },
        },
      });
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      if (url === './apps/stephanos/dist/index.html') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === './apps/stephanos/runtime-status.json' || url === 'http://127.0.0.1:4173/__stephanos/health') {
      return {
        ok: false,
        status: 404,
        text: async () => '',
        json: async () => ({}),
      };
    }

    if (url === 'http://localhost:8787/api/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
        json: async () => ({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
      };
    }

    if (url === 'http://localhost:8787/api/ai/providers/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: { ollama: { ok: true, reason: '' }, groq: { ok: true } } }),
        json: async () => ({ success: true, data: { ollama: { ok: true, reason: '' }, groq: { ok: true } } }),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.state, 'healthy');
    assert.equal(status.runtimeStatusModel.routeKind, 'local-desktop');
    assert.equal(status.runtimeStatusModel.activeProvider, 'ollama');
    assert.equal(status.runtimeStatusModel.routeSelectedProvider, 'ollama');
    assert.equal(status.runtimeStatusModel.preferredTarget, 'http://localhost:8787');
    assert.match(status.message, /Local Ollama ready/i);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});

test('validateStephanosRuntime keeps dist as fallback only when no live route is valid and preserves explicit reasons', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const manualNode = {
    host: '192.168.0.198',
    uiPort: 5173,
    backendPort: 8787,
    distPort: 4173,
    source: 'manual',
  };

  globalThis.window = { location: { origin: 'http://192.168.0.55:4173' } };
  globalThis.localStorage = {
    getItem(key) {
      if (key === 'stephanos_home_node_manual') {
        return JSON.stringify(manualNode);
      }
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      if (url === './apps/stephanos/dist/index.html') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === 'http://192.168.0.198:8787/api/health') {
      return {
        ok: false,
        status: 503,
        text: async () => '',
        json: async () => ({}),
      };
    }

    if (url === './apps/stephanos/runtime-status.json' || url === 'http://127.0.0.1:4173/__stephanos/health') {
      return {
        ok: false,
        status: 404,
        text: async () => '',
        json: async () => ({}),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.state, 'healthy');
    assert.equal(status.runtimeStatusModel.routeKind, 'dist');
    assert.equal(status.runtimeStatusModel.preferredRoute, 'dist');
    assert.equal(status.launchUrl, './apps/stephanos/dist/index.html');
    assert.equal(status.runtimeStatusModel.routeEvaluations['home-node'].available, false);
    assert.match(status.runtimeStatusModel.routeEvaluations['home-node'].blockedReason, /configured but currently unreachable|health probe could not confirm|unreachable host/i);
    assert.match(status.runtimeStatusModel.routeEvaluations.dist.reason, /fallback route/i);
    assert.match(status.message, /bundled dist entry exists and can be used as a fallback route/i);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});

test('validateStephanosRuntime falls back to hosted dist when home-node backend is reachable but home-node UI target is unreachable', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const manualNode = {
    host: '192.168.0.198',
    uiPort: 5173,
    backendPort: 8787,
    distPort: 4173,
    source: 'manual',
  };

  globalThis.window = { location: { origin: 'https://cheekyfellastef.github.io' } };
  globalThis.localStorage = {
    getItem(key) {
      if (key === 'stephanos_home_node_manual') {
        return JSON.stringify(manualNode);
      }
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      if (url === './apps/stephanos/dist/index.html') {
        return { ok: true, status: 200, text: async () => '' };
      }
      if (url === 'http://192.168.0.198:5173/') {
        return { ok: false, status: 404, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === 'http://192.168.0.198:8787/api/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
        json: async () => ({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
          published_backend_base_url: 'http://localhost:8787',
          client_route_state: 'ready',
        }),
      };
    }

    if (url === 'http://192.168.0.198:8787/api/ai/providers/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: { groq: { ok: true } } }),
        json: async () => ({ success: true, data: { groq: { ok: true } } }),
      };
    }

    if (url === './apps/stephanos/runtime-status.json' || url === 'http://127.0.0.1:4173/__stephanos/health') {
      return {
        ok: false,
        status: 404,
        text: async () => '',
        json: async () => ({}),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.state, 'healthy');
    assert.equal(status.runtimeStatusModel.routeKind, 'dist');
    assert.equal(status.runtimeStatusModel.routeEvaluations['home-node'].configured, true);
    assert.equal(status.runtimeStatusModel.routeEvaluations['home-node'].available, false);
    assert.match(status.runtimeStatusModel.routeEvaluations['home-node'].blockedReason, /home-node ui target is unreachable/i);
    assert.equal(status.launchUrl, './apps/stephanos/dist/index.html');
    assert.equal(status.launchStrategy, 'workspace');
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});

test('validateStephanosRuntime counts backend-published routes for hosted forensics when launcher runtime-status is unavailable', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const manualNode = {
    host: '192.168.0.198',
    uiPort: 5173,
    backendPort: 8787,
    distPort: 4173,
    source: 'manual',
  };

  globalThis.window = { location: { origin: 'https://cheekyfellastef.github.io' } };
  globalThis.localStorage = {
    getItem(key) {
      if (key === 'stephanos_home_node_manual') {
        return JSON.stringify(manualNode);
      }
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  const fetchCalls = [];
  globalThis.fetch = async (url, options = {}) => {
    fetchCalls.push({ url, method: options.method || 'GET' });
    if (options.method === 'HEAD') {
      if (url === 'http://192.168.0.198:5173/') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === 'http://192.168.0.198:8787/api/health'
      || url === STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL + '/api/health') {
      const payload = {
        service: 'stephanos-server',
        published_backend_base_url: 'http://192.168.0.198:8787',
        backend_base_url: 'http://192.168.0.198:8787',
        client_route_state: 'ready',
      };
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(payload),
        json: async () => payload,
      };
    }

    if (url === './apps/stephanos/runtime-status.json' || url === 'http://127.0.0.1:4173/__stephanos/health') {
      return {
        ok: false,
        status: 404,
        text: async () => '',
        json: async () => ({}),
      };
    }

    if (url === STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL + '/api/ai/providers/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ data: {} }),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    const transport = status.runtimeStatusModel.runtimeContext.backendTransport;
    assert.equal(transport.requestedBaseUrl, 'http://192.168.0.198:8787');
    assert.equal(transport.resolvedBaseUrl, STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL);
    assert.equal(transport.attemptedUrl, STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL + '/api/health');
    assert.equal(transport.requestAttempted, true);
    assert.equal(transport.responseObserved, true);
    assert.equal(transport.requestSucceeded, true);
    assert.equal(transport.policyReplacementUsed, true);
    assert.equal(transport.resolutionFallbackUsed, false);
    assert.ok(fetchCalls.some(call => call.method === 'GET' && call.url === transport.attemptedUrl));
    assert.equal(status.runtimeStatusModel.routeForensics.runtimeRoutePublished, true);
    assert.equal(status.runtimeStatusModel.routeForensics.firstBadTransition, '');
    assert.equal(status.runtimeStatusModel.routeForensics.evidence.backendRoutePublished, true);
    assert.equal(status.runtimeStatusModel.routeForensics.evidence.statusProbeOk, false);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});


test('buildStephanosHomeNodeCandidates ignores loopback manual nodes for non-local sessions', () => {
  const candidates = buildStephanosHomeNodeCandidates({
    currentOrigin: 'https://cheekyfellastef.github.io',
    manualNode: { host: 'localhost', source: 'manual' },
    lastKnownNode: { host: '192.168.0.198', source: 'lastKnown' },
  });

  assert.ok(candidates.every((candidate) => candidate.host !== 'localhost'));
  assert.ok(candidates.some((candidate) => candidate.host === '192.168.0.198'));
});

test('discoverStephanosHomeNode reports an explicit timeout for unreachable manual home-node probes', async () => {
  const discovery = await discoverStephanosHomeNode({
    currentOrigin: 'https://cheekyfellastef.github.io',
    manualNode: { host: '192.168.0.198', source: 'manual' },
    fetchImpl: async () => {
      const error = new Error('timed out');
      error.name = 'AbortError';
      throw error;
    },
  });

  assert.equal(discovery.reachable, false);
  assert.equal(discovery.source, 'manual');
  assert.equal(discovery.failureCode, 'probe-timeout');
  assert.equal(discovery.failureReason, 'probe timeout');
  assert.match(discovery.message, /probe timeout/i);
  assert.equal(discovery.attempts[0].source, 'manual');
});

test('validateStephanosRuntime restores manual home-node from portable session memory when local storage is empty', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const manualNode = {
    host: '192.168.0.198',
    uiPort: 5173,
    backendPort: 8787,
    distPort: 4173,
    source: 'manual',
  };

  globalThis.window = { location: { origin: 'https://cheekyfellastef.github.io' } };
  globalThis.localStorage = {
    getItem(key) {
      if (key === STEPHANOS_SESSION_MEMORY_STORAGE_KEY) {
        return JSON.stringify({
          session: {
            homeNodePreference: manualNode,
          },
        });
      }
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      if (url === 'http://192.168.0.198:5173/') {
        return { ok: true, status: 200, text: async () => '' };
      }
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === 'http://192.168.0.198:8787/api/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
        }),
        json: async () => ({
          ok: true,
          service: 'stephanos-server',
          backend_base_url: 'http://localhost:8787',
        }),
      };
    }

    if (url === 'http://192.168.0.198:8787/api/ai/providers/health') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: {} }),
        json: async () => ({ success: true, data: {} }),
      };
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.runtimeStatusModel.routeKind, 'home-node');
    assert.equal(status.runtimeStatusModel.nodeAddressSource, 'manual');
    assert.equal(status.runtimeStatusModel.runtimeContext.homeNode.host, '192.168.0.198');
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});

test('validateStephanosRuntime surfaces explicit manual home-node failure reasons when the node is unreachable', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const manualNode = {
    host: '192.168.0.198',
    uiPort: 5173,
    backendPort: 8787,
    distPort: 4173,
    source: 'manual',
  };

  globalThis.window = { location: { origin: 'https://cheekyfellastef.github.io' } };
  globalThis.localStorage = {
    getItem(key) {
      if (key === 'stephanos_home_node_manual') {
        return JSON.stringify(manualNode);
      }
      return null;
    },
    setItem() {},
    removeItem() {},
  };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'HEAD') {
      return { ok: false, status: 404, text: async () => '' };
    }

    if (url === 'http://192.168.0.198:8787/api/health') {
      throw new TypeError('Failed to fetch');
    }

    return {
      ok: false,
      status: 404,
      text: async () => '',
      json: async () => ({}),
    };
  };

  try {
    const status = await validateStephanosRuntime('apps/stephanos/dist/index.html', {}, { previousValidationState: 'unknown' });

    assert.equal(status.runtimeStatusModel.nodeAddressSource, 'manual');
    assert.match(status.runtimeStatusModel.routeEvaluations['home-node'].blockedReason, /cORS\/network failure/i);
    assert.match(status.runtimeStatusModel.dependencySummary, /home pc node unavailable/i);
    assert.doesNotMatch(status.runtimeStatusModel.dependencySummary, /unknown source/i);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
  }
});


test('validator records actual failed or non-service HTTPS probes without promoting backend health', async () => {
  const original = { fetch: globalThis.fetch, window: globalThis.window, localStorage: globalThis.localStorage };
  try {
    for (const outcome of ['network-error', 'other-service', 'empty-response']) {
      const calls = [];
      globalThis.window = { location: { origin: 'https://operator.github.io' } };
      globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
      const upstream = Object.freeze(Object.assign(new Error('controlled network failure'), { baseUrl: 'https://forged.example' }));
      globalThis.fetch = async (url, options = {}) => {
        calls.push({ url, method: options.method || 'GET' });
        if (url === STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL + '/api/health') {
          if (outcome === 'network-error') throw upstream;
          return { ok: true, status: 200, text: async () => outcome === 'empty-response' ? '' : '{"service":"unrelated-service"}' };
        }
        return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
      };
      const result = await validateStephanosRuntime('apps/stephanos/dist/index.html');
      const transport = result.runtimeStatusModel.runtimeContext.backendTransport;
      assert.equal(transport.resolvedBaseUrl, STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL);
      assert.equal(transport.attemptedUrl, STEPHANOS_PROJECT_HOSTED_EXECUTION_BRIDGE_URL + '/api/health');
      assert.equal(transport.requestAttempted, true);
      assert.equal(transport.responseObserved, outcome !== 'network-error');
      assert.equal(transport.requestSucceeded, outcome !== 'network-error');
      assert.equal(result.runtimeStatusModel.backendAvailable, false);
      assert.doesNotMatch(result.runtimeStatusModel.runtimeContext.backendTargetInvalidReason, /Same-origin static-host/);
      assert.match(result.runtimeStatusModel.runtimeContext.backendTargetInvalidReason, outcome === 'network-error' ? /no response was observed/ : /did not verify a Stephanos service/);
      assert.notEqual(result.runtimeStatusModel.runtimeContext.actualTargetUsed, 'https://forged.example');
      assert.equal(result.runtimeStatusModel.runtimeContext.backendTargetResolvedUrl, '');
      assert.equal(calls.some(call => call.method === 'POST'), false);
    }
  } finally {
    globalThis.fetch = original.fetch; globalThis.window = original.window; globalThis.localStorage = original.localStorage;
  }
});
