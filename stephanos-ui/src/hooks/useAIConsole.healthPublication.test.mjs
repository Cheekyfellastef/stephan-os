import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { applyDetectedOllamaConnection, createSearchingOllamaHealth, shouldAutoSyncOllama } from '../ai/ollamaRuntimeSync.js';
const source = readFileSync(new URL('./useAIConsole.js', import.meta.url), 'utf8');
const start = source.indexOf('  const refreshHealth = useCallback(') + '  const refreshHealth = useCallback('.length;
const body = source.slice(start, source.indexOf('\n  }, [runtimeConfig, setApiStatus', start) + 4);
function fixture(telemetry) {
  const statuses = [];
  const context = {
    Date, Boolean, String, Object, console,
    recordPerfCounter() {}, recordPerfEvent() {},
    runtimeGovernorStateRef: { current: { mode: 'active' } },
    healthRefreshBackoffUntilMsRef: { current: 0 }, healthRefreshInFlightRef: { current: false },
    providerHealthRef: { current: {} }, runtimeConfig: { baseUrl: 'http://127.0.0.1:8787' },
    resolveRuntimeConfig: async () => ({ runtimeConfig: {} }),
    checkApiHealth: async () => ({ ok: true, status: 200, data: { service: 'stephanos-server' } }),
    buildRuntimeContextFromHealth: () => ({}), finalizeRuntimeContext: () => ({ runtimeContext: {}, runtimeStatus: {} }),
    reconcileBackendHealthTruth: () => ({ lastBackendHealthProbeResult: 'ok:true' }),
    setApiStatus: status => statuses.push(status), lastExecutionMetadata: {},
    getProviderHealth: telemetry, provider: 'mock', routeMode: 'local', effectiveProviderConfigs: {}, fallbackEnabled: false, fallbackOrder: [], devMode: false,
    setProviderHealth() {}, setHostedCloudCognitionHealth() {}, hostedCloudLastHealthRef: { current: {} },
    transportErrorToUi: () => ({ output: 'error' }),
  };
  return { run: vm.runInNewContext(`(${body})`, context), statuses };
}
test('real refreshHealth publishes successful backend evidence while optional provider health is pending', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const f = fixture(() => pending);
  const run = f.run({ force: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.statuses.length, 1);
  assert.equal(f.statuses[0].backendReachable, true);
  release({ data: {} }); await run;
  assert.equal(f.statuses.length, 1);
});
test('provider telemetry failure preserves a successful backend receipt', async () => {
  const f = fixture(async () => { throw new Error('provider unavailable'); });
  await f.run({ force: true });
  assert.equal(f.statuses.length, 1);
  assert.equal(f.statuses[0].backendReachable, true);
});

const startupSource = source.replace(/\r\n/g, '\n');
const startupStart = startupSource.indexOf('  useEffect(() => {\n    if (startupOllamaSyncAttemptedRef.current) return;');
assert.ok(startupStart >= 0);
const startupEnd = startupSource.indexOf('\n  }, [\n    apiStatus,', startupStart);
assert.ok(startupEnd > startupStart);
const startupBody = startupSource.slice(startupStart + '  useEffect('.length, startupEnd) + '\n  }';
const discovered = {
  success: true, baseURL: 'http://localhost:11434', host: 'localhost',
  models: ['installed-first', 'preferred'], attempts: [],
};
function startupFixture({ discover, telemetry, model = 'preferred', backendReachable = true } = {}) {
  const events = [], discoveries = [], telemetryRequests = [], configUpdates = [], remembered = [];
  let health = { ollama: { ok: false, state: 'OFFLINE' }, groq: { ok: false, state: 'UNKNOWN_ERROR' } };
  const context = {
    console: { debug() {} }, Object,
    startupOllamaSyncAttemptedRef: { current: false },
    apiStatus: { backendReachable, frontendOrigin: 'http://127.0.0.1:4173' },
    runtimeConfig: { frontendOrigin: 'http://127.0.0.1:4173', baseUrl: 'http://127.0.0.1:8787' },
    ollamaHealth: health.ollama, ollamaDraftConfig: { model, timeoutMs: 4321 },
    ollamaConnection: { lastSelectedModel: 'previous-intent' },
    effectiveProviderConfigs: { ollama: { model, timeoutMs: 4321 }, groq: { model: 'unchanged' } },
    providerHealthRef: { current: health },
    shouldAutoSyncOllama, createSearchingOllamaHealth, applyDetectedOllamaConnection,
    getDraftProviderConfig: () => ({ model, baseURL: '', temperature: 0.2 }),
    updateDraftProviderConfig: (providerKey, patch) => configUpdates.push({ providerKey, patch }),
    rememberSuccessfulOllamaConnection: value => remembered.push(value),
    setProviderHealth: value => {
      health = typeof value === 'function' ? value(health) : value;
      context.providerHealthRef.current = health;
      context.ollamaHealth = health.ollama;
    },
    runOllamaDiscovery: async input => {
      discoveries.push(input);
      return discover ? discover(input) : { result: discovered, searchingState: { attempts: [] } };
    },
    resolveRuntimeConfig: async () => ({ runtimeConfig: context.runtimeConfig }),
    getProviderHealth: async (input, runtime) => {
      telemetryRequests.push({ input, runtime });
      return telemetry ? telemetry(input, runtime) : { data: { ollama: { ok: true, state: 'CONNECTED' } } };
    },
    recordPerfEvent: (...event) => events.push(event),
    provider: 'ollama', routeMode: 'local-first', fallbackEnabled: false, fallbackOrder: [], devMode: false,
  };
  const run = vm.runInNewContext(`(${startupBody})`, context);
  return {
    run, context, events, discoveries, telemetryRequests, configUpdates, remembered,
    health: () => health,
    replaceHealth(value) { health = value; context.providerHealthRef.current = value; context.ollamaHealth = value.ollama; },
    async turns(count = 100) { for (let i = 0; i < count; i++) { run(); await new Promise(resolve => setImmediate(resolve)); } },
  };
}

test('actual startup callback completes once and uses canonical discovered-model/config selection', async () => {
  for (const [model, expected] of [['preferred', 'preferred'], ['uninstalled-intent', 'installed-first']]) {
    const f = startupFixture({ model });
    await f.turns();
    assert.equal(f.discoveries.length, 1);
    assert.equal(f.telemetryRequests.length, 1);
    const config = f.telemetryRequests[0].input.providerConfigs;
    assert.equal(config.ollama.model, expected);
    assert.equal(config.ollama.timeoutMs, 4321);
    assert.equal(config.ollama.temperature, 0.2);
    assert.equal(config.ollama.baseURL, discovered.baseURL);
    assert.equal(config.groq.model, 'unchanged');
    assert.equal(f.configUpdates[0].patch.model, expected);
    assert.equal(f.remembered[0].model, expected);
    assert.equal(f.health().ollama.ok, true);
  }
});

test('actual startup discovery exception is finite, terminal and emits only a bounded stage diagnostic', async () => {
  const f = startupFixture({ discover: async () => { throw new Error('PRIVATE_TEST_ONLY_TEXT'); } });
  await f.turns();
  assert.equal(f.discoveries.length, 1);
  assert.equal(f.telemetryRequests.length, 0);
  assert.equal(f.health().ollama.ok, false);
  assert.equal(f.health().ollama.state, 'UNKNOWN_ERROR');
  assert.equal(f.health().ollama.failureType, 'startup_discovery_failed');
  assert.equal(f.context.startupOllamaSyncAttemptedRef.current, true);
  assert.ok(f.events.some(event => event[1] === 'startupOllamaSync.error' && event[2] === 'discovery'));
  assert.equal(JSON.stringify([f.events, f.health()]).includes('PRIVATE_TEST_ONLY_TEXT'), false);
});

test('actual startup optional telemetry exception preserves found configuration without retrying or claiming readiness', async () => {
  const f = startupFixture({ telemetry: async () => { throw new Error('PRIVATE_TEST_ONLY_TEXT'); } });
  await f.turns();
  assert.equal(f.discoveries.length, 1);
  assert.equal(f.telemetryRequests.length, 1);
  assert.equal(f.configUpdates[0].patch.baseURL, discovered.baseURL);
  assert.equal(f.health().ollama.ok, false);
  assert.equal(f.health().ollama.state, 'UNKNOWN_ERROR');
  assert.equal(f.health().ollama.failureType, 'startup_provider_health_failed');
  assert.ok(f.health().ollama.detail.includes('endpoint'));
  assert.ok(f.events.some(event => event[1] === 'startupOllamaSync.error' && event[2] === 'provider-health'));
  assert.equal(JSON.stringify([f.events, f.health()]).includes('PRIVATE_TEST_ONLY_TEXT'), false);
});

test('actual startup connection-update exception retains the discovered stage without claiming a provider-health attempt', async () => {
  const f = startupFixture();
  f.context.updateDraftProviderConfig = () => { throw new Error('PRIVATE_TEST_ONLY_TEXT'); };
  await f.turns();
  assert.equal(f.discoveries.length, 1);
  assert.equal(f.telemetryRequests.length, 0);
  assert.equal(f.health().ollama.ok, false);
  assert.equal(f.health().ollama.state, 'UNKNOWN_ERROR');
  assert.equal(f.health().ollama.failureType, 'startup_connection_update_failed');
  assert.ok(f.events.some(event => event[2] === 'connection-update'));
  assert.equal(JSON.stringify([f.events, f.health()]).includes('PRIVATE_TEST_ONLY_TEXT'), false);
});

test('actual startup empty telemetry leaves finite unverified health after finding an endpoint', async () => {
  const f = startupFixture({ telemetry: async () => ({ data: {} }) });
  await f.turns();
  assert.equal(f.discoveries.length, 1);
  assert.equal(f.telemetryRequests.length, 1);
  assert.equal(f.health().ollama.ok, false);
  assert.equal(f.health().ollama.state, 'UNKNOWN_ERROR');
  assert.equal(f.health().ollama.failureType, 'provider_health_unverified');
});

test('actual startup negative endpoint result remains offline and never reopens discovery admission', async () => {
  const f = startupFixture({ discover: async () => ({
    result: { success: false, reason: 'No endpoint answered.', failureBucket: 'not_running', attempts: [] },
    searchingState: { attempts: [] },
  }) });
  await f.turns();
  assert.equal(f.discoveries.length, 1);
  assert.equal(f.telemetryRequests.length, 0);
  assert.equal(f.health().ollama.state, 'OFFLINE');
  assert.equal(f.health().ollama.ok, false);
  assert.equal(f.configUpdates.length, 0);
});

test('actual startup waits for backend evidence and admits only one in-flight attempt across render churn', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const f = startupFixture({ backendReachable: false, discover: () => pending });
  await f.turns(5);
  assert.equal(f.discoveries.length, 0);
  f.context.apiStatus = { ...f.context.apiStatus, backendReachable: true };
  await f.turns();
  assert.equal(f.discoveries.length, 1);
  assert.equal(f.telemetryRequests.length, 0);
  release({ result: discovered, searchingState: { attempts: [] } });
  await f.turns();
  assert.equal(f.discoveries.length, 1);
  assert.equal(f.telemetryRequests.length, 1);
});

test('startup failure cannot overwrite a newer canonical provider-health observation', async () => {
  let reject;
  const pending = new Promise((_resolve, rejectPromise) => { reject = rejectPromise; });
  const f = startupFixture({ telemetry: () => pending });
  f.run(); await new Promise(resolve => setImmediate(resolve));
  const newer = { ollama: { ok: true, state: 'CONNECTED', observation: 'newer-canonical' } };
  f.replaceHealth(newer);
  reject(new Error('late optional telemetry failure'));
  await f.turns();
  assert.equal(f.health(), newer);
  assert.equal(f.discoveries.length, 1);
});

test('late startup telemetry cannot replace newer per-provider canonical observations', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const f = startupFixture({ telemetry: () => pending });
  f.run(); await new Promise(resolve => setImmediate(resolve));
  const newer = { ollama: { ok: true, state: 'CONNECTED', observation: 'newer-canonical' }, groq: { ok: true, observation: 'newer-groq' } };
  f.replaceHealth(newer);
  release({ data: { ollama: { ok: false, state: 'OFFLINE' }, groq: { ok: false } } });
  await f.turns();
  assert.equal(f.health(), newer);
  assert.equal(f.discoveries.length, 1);
});

test('startup telemetry retains safe own-property merge semantics for provider keys', async () => {
  const data = JSON.parse('{"__proto__":{"polluted":true},"ollama":{"ok":true,"state":"CONNECTED"}}');
  const f = startupFixture({ telemetry: async () => ({ data }) });
  await f.turns();
  assert.equal(Object.hasOwn(f.health(), '__proto__'), true);
  assert.equal(Object.getPrototypeOf(f.health()).polluted, undefined);
  assert.equal(f.health().ollama.ok, true);
});
