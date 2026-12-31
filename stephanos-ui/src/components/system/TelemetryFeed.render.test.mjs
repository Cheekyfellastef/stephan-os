import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { importBundledModule, srcRoot } from '../../test/renderHarness.mjs';

const storeModulePath = path.join(srcRoot, 'test/mockAIStore.js');

function createStore(overrides = {}) {
  return {
    uiLayout: {
      telemetryFeedPanel: true,
    },
    devMode: false,
    togglePanel: () => {},
    ...overrides,
  };
}

const runtimeTruth = {
  finalRouteTruth: {
    routeKind: 'local-desktop',
    backendReachable: true,
    fallbackActive: false,
    providerExecution: { executableProvider: 'ollama' },
    memoryMode: 'shared',
  },
};

test('TelemetryFeed renders no mission trace message when runtime truth is unavailable', async () => {
  const { renderTelemetryFeed } = await importBundledModule(
    path.join(srcRoot, 'test/renderTelemetryFeedEntry.jsx'),
    { '../../state/aiStore': storeModulePath },
    'telemetry-feed-no-truth',
  );

  globalThis.__STEPHANOS_TEST_AI_STORE__ = createStore();
  const rendered = renderTelemetryFeed(null);
  assert.match(rendered, /No mission trace yet\. Start by capturing an operator intent\./);
});

test('TelemetryFeed renders mission trace with required chain entries by default', async () => {
  const { renderTelemetryFeed } = await importBundledModule(
    path.join(srcRoot, 'test/renderTelemetryFeedEntry.jsx'),
    { '../../state/aiStore': storeModulePath },
    'telemetry-feed-trace-default',
  );

  globalThis.__STEPHANOS_TEST_AI_STORE__ = createStore();
  const rendered = renderTelemetryFeed(runtimeTruth, []);
  assert.match(rendered, /Mission Trace \/ Execution Telemetry/);
  assert.match(rendered, /Intent captured/);
  assert.match(rendered, /Complete \/ blocked \/ needs revision/);
  assert.match(rendered, /pending/);
});

test('TelemetryFeed projects mission trace owner and status from telemetry entries', async () => {
  const { renderTelemetryFeed } = await importBundledModule(
    path.join(srcRoot, 'test/renderTelemetryFeedEntry.jsx'),
    { '../../state/aiStore': storeModulePath },
    'telemetry-feed-owner-status',
  );

  globalThis.__STEPHANOS_TEST_AI_STORE__ = createStore();
  const rendered = renderTelemetryFeed(runtimeTruth, [
    {
      id: 'evt-1',
      timestamp: '2026-04-23T00:00:00.000Z',
      subsystem: 'MISSION',
      change: 'Intent captured from operator prompt',
      status: 'passed',
    },
    {
      id: 'evt-2',
      timestamp: '2026-04-23T00:02:00.000Z',
      subsystem: 'OPENCLAW',
      change: 'OpenClaw handoff blocked awaiting approval',
    },
  ]);

  assert.match(rendered, /Intent captured/);
  assert.match(rendered, /passed/);
  assert.match(rendered, /Stephanos/);
  assert.match(rendered, /OpenClaw action prepared/);
  assert.match(rendered, /blocked/);
  assert.match(rendered, /OpenClaw/);
  assert.match(rendered, /Blocked\/failure detected in mission trace/);
});

test('TelemetryFeed keeps newest matching input order across duplicate and overlapping missions', async () => {
  const { renderTelemetryFeed } = await importBundledModule(
    path.join(srcRoot, 'test/renderTelemetryFeedEntry.jsx'),
    { '../../state/aiStore': storeModulePath },
    'telemetry-feed-newest-matching-input',
  );
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createStore();
  const entries = Object.freeze([
    Object.freeze({ id: 'evt-repeat', timestamp: '2026-04-23T00:05:00.000Z', change: 'Intent captured', owner: 'Earlier input', status: 'passed' }),
    Object.freeze({ id: 'evt-plan', timestamp: '2026-04-23T00:04:00.000Z', change: 'Plan generated', owner: 'Agent' }),
    Object.freeze({ id: 'evt-repeat', timestamp: '2026-04-23T00:03:00.000Z', change: 'Intent captured; OpenClaw handoff blocked', owner: 'Later input', status: 'blocked' }),
  ]);
  const rendered = renderTelemetryFeed(runtimeTruth, entries);
  const rows = rendered.match(/<li class="telemetry-trace-entry [^"]+">[\s\S]*?<\/li>/g) || [];
  assert.equal(rows.length, 10);
  assert.match(rows[0], /telemetry-trace-entry blocked/);
  assert.match(rows[0], /Later input/);
  assert.match(rows[0], /2026-04-23T00:03:00\.000Z/);
  assert.doesNotMatch(rows[0], /Earlier input/);
  assert.match(rows[5], /OpenClaw action prepared[\s\S]*?Later input/);
  assert.deepEqual(entries.map(event => event.owner), ['Earlier input', 'Agent', 'Later input']);
});
