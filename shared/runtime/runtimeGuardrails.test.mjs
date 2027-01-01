import './seedCanopyLlamaGovernorEvidenceV1.test.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createRuntimeStatusModel } from './runtimeStatusModel.mjs';
import { deriveExpectedProviderEligibility, evaluateRuntimeGuardrails } from './runtimeGuardrails.mjs';
// Include read-only Windows process census adversarial tests in hosted guardrail CI.
import './seedCanopyLlamaWindowsCensusV1.test.mjs';

// Keep these browser-global and temporary-project fixtures in their own test
// processes while exercising them from the existing runtime guardrail CI entry.
test('launcher memory, learning, recovery and spatial regressions run in isolated processes', (t) => {
  const files = [
    'shared/runtime/conversationMemory.test.mjs',
    'shared/runtime/flywheelLearningEngine.test.mjs',
    'shared/runtime/launcherInsightsDisplay.test.mjs',
    'shared/runtime/intelligenceDashboardDisplay.test.mjs',
    'tests/regression-protection-test.js',
    'tests/phase2-functional-test.mjs',
    'scripts/validate-landing-page.test.mjs',
    'tests/spatial-workspace-chamber-v2.test.mjs',
    'shared/agents/mainMovementTolerantProtectedMergeIntegrationV1.test.mjs',
  ];
  // The fixed list excludes this entry; start a new runner rather than inherit
  // the parent's internal worker context, which suppresses nested --test runs.
  const launcherTestEnv = { ...process.env };
  delete launcherTestEnv.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=tap', ...files], {
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    encoding: 'utf8',
    timeout: 60_000,
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
    env: launcherTestEnv,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^# tests [1-9]\d*$/m, 'isolated test runner must actually execute tests');
  for (const line of result.stdout.split(/\r?\n/)) {
    if (/^# (tests|pass|fail|skipped) /.test(line)) t.diagnostic(`isolated launcher regressions: ${line.slice(2)}`);
  }
});

test('deriveExpectedProviderEligibility keeps provider truth derived from finalRoute semantics', () => {
  const eligibility = deriveExpectedProviderEligibility({
    routeKind: 'home-node',
    routeEvaluations: {
      'home-node': { available: true },
    },
    backendAvailable: true,
    localAvailable: true,
    cloudAvailable: true,
  });

  assert.deepEqual(eligibility, {
    truthfulBackendRoute: true,
    backendMediatedProviders: true,
    localProviders: true,
    cloudProviders: true,
    distFallbackOnly: false,
    mockFallbackOnly: false,
    selectedRouteAvailable: true,
  });
});

test('createRuntimeStatusModel allows cloud to win when hosted home-node execution is unproven', () => {
  const status = createRuntimeStatusModel({
    selectedProvider: 'ollama',
    routeMode: 'auto',
    providerHealth: {
      ollama: { ok: true },
      groq: { ok: true },
    },
    backendAvailable: true,
    runtimeContext: {
      sessionKind: 'hosted-web',
      frontendOrigin: 'https://stephanos.example',
      apiBaseUrl: 'http://192.168.0.198:8787',
      preferredTarget: 'http://192.168.0.198:8787',
      actualTargetUsed: 'http://192.168.0.198:8787',
      nodeAddressSource: 'manual',
      homeNode: {
        host: '192.168.0.198',
        backendPort: 8787,
        source: 'manual',
        reachable: true,
      },
      routeDiagnostics: {
        'home-node': {
          configured: true,
          available: true,
          usable: false,
          target: 'http://192.168.0.198:8787',
          actualTarget: 'http://192.168.0.198:8787',
          source: 'manual',
          blockedReason: 'home-node execution proof unavailable in hosted session',
        },
      },
    },
  });

  assert.equal(status.routeKind, 'cloud');
  assert.equal(status.finalRoute.routeKind, 'cloud');
  assert.equal(status.guardrails.ok, true);
  assert.equal(status.guardrails.summary.errors, 0);
  assert.equal(status.guardrails.summary.warnings, 0);
});

test('guardrails catch loopback contamination in non-local sessions', () => {
  const report = evaluateRuntimeGuardrails({
    appLaunchState: 'ready',
    backendAvailable: true,
    localAvailable: false,
    cloudAvailable: true,
    routeKind: 'home-node',
    preferredTarget: 'http://localhost:8787',
    actualTargetUsed: 'http://localhost:8787',
    nodeAddressSource: 'manual',
    runtimeContext: {
      sessionKind: 'hosted-web',
      finalRoute: {
        routeKind: 'home-node',
        source: 'manual',
        preferredTarget: 'http://localhost:8787',
        actualTarget: 'http://localhost:8787',
      },
    },
    finalRoute: {
      routeKind: 'home-node',
      source: 'manual',
      preferredTarget: 'http://localhost:8787',
      actualTarget: 'http://localhost:8787',
      reachability: { selectedRouteReachable: true },
      providerEligibility: {
        truthfulBackendRoute: true,
        backendMediatedProviders: true,
        localProviders: false,
        cloudProviders: true,
        distFallbackOnly: false,
        mockFallbackOnly: false,
        selectedRouteAvailable: true,
      },
    },
    routeEvaluations: {
      'home-node': {
        available: true,
        actualTarget: 'http://localhost:8787',
        target: 'http://localhost:8787',
      },
    },
  });

  assert.equal(report.hasErrors, true);
  assert.ok(report.errors.some((issue) => issue.id === 'loopback-contamination'));
  assert.ok(report.errors.some((issue) => issue.id === 'home-node-loopback-target'));
});

test('guardrails catch truth fragmentation when top-level route fields diverge from finalRoute', () => {
  const report = evaluateRuntimeGuardrails({
    appLaunchState: 'ready',
    backendAvailable: true,
    localAvailable: true,
    cloudAvailable: false,
    routeKind: 'cloud',
    preferredTarget: 'https://stephanos.example',
    actualTargetUsed: 'https://api.stephanos.example',
    nodeAddressSource: 'backend-cloud-session',
    runtimeContext: {
      sessionKind: 'hosted-web',
      finalRoute: {
        routeKind: 'cloud',
        source: 'backend-cloud-session',
        preferredTarget: 'https://stephanos.example',
        actualTarget: 'https://api.stephanos.example',
      },
    },
    finalRoute: {
      routeKind: 'home-node',
      source: 'manual',
      preferredTarget: 'http://192.168.0.198:8787',
      actualTarget: 'http://192.168.0.198:8787',
      reachability: { selectedRouteReachable: true },
      providerEligibility: {
        truthfulBackendRoute: true,
        backendMediatedProviders: true,
        localProviders: true,
        cloudProviders: false,
        distFallbackOnly: false,
        mockFallbackOnly: false,
        selectedRouteAvailable: true,
      },
    },
    routeEvaluations: {
      'home-node': { available: true },
    },
  });

  assert.equal(report.hasErrors, true);
  assert.ok(report.errors.some((issue) => issue.id === 'single-route-truth-authority'));
  assert.ok(report.errors.some((issue) => issue.id === 'single-route-truth-projection'));
});

test('guardrails catch fallback-only masking when dist is active despite a reachable live route', () => {
  const report = evaluateRuntimeGuardrails({
    appLaunchState: 'ready',
    backendAvailable: true,
    localAvailable: true,
    cloudAvailable: true,
    routeKind: 'dist',
    preferredTarget: 'https://stephanos.example/apps/stephanos/dist/',
    actualTargetUsed: 'https://stephanos.example/apps/stephanos/dist/',
    runtimeContext: {
      sessionKind: 'hosted-web',
      finalRoute: {
        routeKind: 'dist',
        source: 'dist-entry',
        preferredTarget: 'https://stephanos.example/apps/stephanos/dist/',
        actualTarget: 'https://stephanos.example/apps/stephanos/dist/',
      },
    },
    finalRoute: {
      routeKind: 'dist',
      source: 'dist-entry',
      preferredTarget: 'https://stephanos.example/apps/stephanos/dist/',
      actualTarget: 'https://stephanos.example/apps/stephanos/dist/',
      reachability: { selectedRouteReachable: true },
      providerEligibility: {
        truthfulBackendRoute: false,
        backendMediatedProviders: false,
        localProviders: false,
        cloudProviders: false,
        distFallbackOnly: true,
        mockFallbackOnly: true,
        selectedRouteAvailable: true,
      },
    },
    routeEvaluations: {
      'home-node': { available: true },
      dist: { available: true },
    },
  });

  assert.equal(report.hasErrors, true);
  assert.ok(report.errors.some((issue) => issue.id === 'fallback-only-discipline'));
});

test('guardrails do not warn when local-desktop truth points at a LAN target', () => {
  const report = evaluateRuntimeGuardrails({
    appLaunchState: 'ready',
    backendAvailable: true,
    localAvailable: true,
    cloudAvailable: false,
    routeKind: 'local-desktop',
    preferredTarget: 'http://192.168.0.198:8787',
    actualTargetUsed: 'http://192.168.0.198:8787',
    nodeAddressSource: 'local-backend-session',
    runtimeContext: {
      sessionKind: 'local-desktop',
      finalRoute: {
        routeKind: 'local-desktop',
        source: 'local-backend-session',
        preferredTarget: 'http://192.168.0.198:8787',
        actualTarget: 'http://192.168.0.198:8787',
      },
    },
    finalRoute: {
      routeKind: 'local-desktop',
      source: 'local-backend-session',
      preferredTarget: 'http://192.168.0.198:8787',
      actualTarget: 'http://192.168.0.198:8787',
      reachability: { selectedRouteReachable: true },
      providerEligibility: {
        truthfulBackendRoute: true,
        backendMediatedProviders: true,
        localProviders: true,
        cloudProviders: false,
        distFallbackOnly: false,
        mockFallbackOnly: false,
        selectedRouteAvailable: true,
      },
    },
    routeEvaluations: {
      'local-desktop': { available: true },
    },
  });

  assert.equal(report.hasErrors, false);
  assert.equal(report.hasWarnings, false);
  assert.equal(report.warnings.some((issue) => issue.id === 'local-desktop-non-loopback-suspicious'), false);
});

test('guardrails warn when local-desktop truth points at a public non-loopback target', () => {
  const report = evaluateRuntimeGuardrails({
    appLaunchState: 'ready',
    backendAvailable: true,
    localAvailable: true,
    cloudAvailable: false,
    routeKind: 'local-desktop',
    preferredTarget: 'https://example.com',
    actualTargetUsed: 'https://example.com',
    nodeAddressSource: 'local-backend-session',
    runtimeContext: {
      sessionKind: 'local-desktop',
      finalRoute: {
        routeKind: 'local-desktop',
        source: 'local-backend-session',
        preferredTarget: 'https://example.com',
        actualTarget: 'https://example.com',
      },
    },
    finalRoute: {
      routeKind: 'local-desktop',
      source: 'local-backend-session',
      preferredTarget: 'https://example.com',
      actualTarget: 'https://example.com',
      reachability: { selectedRouteReachable: true },
      providerEligibility: {
        truthfulBackendRoute: true,
        backendMediatedProviders: true,
        localProviders: true,
        cloudProviders: false,
        distFallbackOnly: false,
        mockFallbackOnly: false,
        selectedRouteAvailable: true,
      },
    },
    routeEvaluations: {
      'local-desktop': { available: true },
    },
  });

  assert.equal(report.hasErrors, false);
  assert.equal(report.hasWarnings, true);
  assert.ok(report.warnings.some((issue) => issue.id === 'local-desktop-non-loopback-suspicious'));
});

test('guardrails catch finalRouteTruth projection drift across route and provider fields', () => {
  const report = evaluateRuntimeGuardrails({
    appLaunchState: 'ready',
    backendAvailable: true,
    localAvailable: true,
    cloudAvailable: true,
    selectedProvider: 'ollama',
    routeSelectedProvider: 'groq',
    activeProvider: 'groq',
    runtimeContext: {
      sessionKind: 'hosted-web',
      finalRoute: {
        routeKind: 'cloud',
        source: 'backend-cloud-session',
        preferredTarget: 'https://stephanos.example',
        actualTarget: 'https://api.stephanos.example',
      },
    },
    finalRoute: {
      routeKind: 'cloud',
      source: 'backend-cloud-session',
      preferredTarget: 'https://stephanos.example',
      actualTarget: 'https://api.stephanos.example',
      reachability: { selectedRouteReachable: true },
      providerEligibility: deriveExpectedProviderEligibility({
        routeKind: 'cloud',
        backendAvailable: true,
        localAvailable: true,
        cloudAvailable: true,
      }),
    },
    finalRouteTruth: {
      routeKind: 'home-node',
      preferredTarget: 'http://192.168.0.198:8787',
      actualTarget: 'http://192.168.0.198:8787',
      source: 'manual',
      requestedProvider: 'mock',
      selectedProvider: 'mock',
      executedProvider: 'mock',
    },
    routeEvaluations: {
      cloud: { available: true },
    },
  });

  assert.equal(report.hasErrors, true);
  assert.ok(report.errors.some((issue) => issue.id === 'final-route-truth-projection'));
});

test('guardrails reject backend-only home-node claims when uiReachabilityState is unreachable but routeUsable is true', () => {
  const report = evaluateRuntimeGuardrails({
    appLaunchState: 'ready',
    backendAvailable: true,
    localAvailable: true,
    cloudAvailable: false,
    selectedProvider: 'ollama',
    routeSelectedProvider: 'ollama',
    activeProvider: 'ollama',
    runtimeContext: {
      sessionKind: 'hosted-web',
      finalRoute: {
        routeKind: 'home-node',
        source: 'manual',
        preferredTarget: 'http://192.168.0.198:8787',
        actualTarget: 'http://192.168.0.198:8787',
      },
    },
    finalRoute: {
      routeKind: 'home-node',
      source: 'manual',
      preferredTarget: 'http://192.168.0.198:8787',
      actualTarget: 'http://192.168.0.198:8787',
      reachability: { selectedRouteReachable: true },
      providerEligibility: deriveExpectedProviderEligibility({
        routeKind: 'home-node',
        backendAvailable: true,
        localAvailable: true,
        cloudAvailable: false,
      }),
    },
    finalRouteTruth: {
      routeKind: 'home-node',
      preferredTarget: 'http://192.168.0.198:8787',
      actualTarget: 'http://192.168.0.198:8787',
      source: 'manual',
      requestedProvider: 'ollama',
      selectedProvider: 'ollama',
      executedProvider: 'ollama',
      uiReachabilityState: 'unreachable',
      routeUsable: true,
    },
    routeEvaluations: {
      'home-node': { available: true },
    },
  });

  assert.equal(report.hasErrors, true);
  assert.ok(report.errors.some((issue) => issue.id === 'backend-only-home-node-not-usable'));
});
